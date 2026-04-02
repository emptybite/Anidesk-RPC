import net from "node:net";
import path from "node:path";

const DISCORD_RPC_VERSION = 1;
const DISCORD_ACTIVITY_OP = 1;
const DISCORD_HANDSHAKE_OP = 0;
const DISCORD_CONNECT_TIMEOUT_MS = 1500;
const DISCORD_RATE_LIMIT_MS = 4000;
const DISCORD_RETRY_COOLDOWN_MS = 60000;

function getDiscordIpcPaths() {
  if (process.platform === "win32") {
    return Array.from({ length: 10 }, (_, index) => `\\\\?\\pipe\\discord-ipc-${index}`);
  }

  const runtimeDir = process.env.XDG_RUNTIME_DIR || "";
  return [
    ...Array.from({ length: 10 }, (_, index) => runtimeDir ? path.join(runtimeDir, `discord-ipc-${index}`) : ""),
    ...Array.from({ length: 10 }, (_, index) => path.join("/tmp", `discord-ipc-${index}`))
  ].filter(Boolean);
}

function encodeDiscordPacket(op: number, payload: any) {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  const header = Buffer.alloc(8);
  header.writeInt32LE(op, 0);
  header.writeInt32LE(body.length, 4);
  return Buffer.concat([header, body]);
}

function safeParseJson(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export class DiscordPresenceManager {
  private socket: net.Socket | null = null;
  private buffer = Buffer.alloc(0);
  private ready = false;
  private connecting: Promise<net.Socket | null> | null = null;
  private pendingPresence: any = null;
  private lastSentSignature = "";
  private lastSentAt = 0;
  private retryCooldownUntil = 0;
  private flushTimer: NodeJS.Timeout | null = null;
  private clientId: string = "";

  constructor(clientId: string) {
    this.clientId = clientId;
  }

  public async setPresence(payload: any) {
    const prepared = this.preparePresence(payload);
    if (!prepared) return { ok: false, reason: "invalid_payload" };

    if (prepared.signature === this.lastSentSignature) {
      return { ok: true, skipped: true, connected: !!(this.socket && this.ready) };
    }

    this.pendingPresence = prepared;
    return this.flushPending();
  }

  public async clearPresence() {
    this.clearFlushTimer();
    this.pendingPresence = null;
    this.lastSentSignature = "";

    if (!this.socket || !this.ready) return { ok: true, cleared: true, connected: false };

    try {
      await this.sendActivity(null);
      this.lastSentAt = Date.now();
      return { ok: true, cleared: true, connected: true };
    } catch {
      this.destroySocket();
      return { ok: false, reason: "clear_failed" };
    }
  }

  private preparePresence(payload: any) {
    const source = payload?.activity || payload;
    const title = String(source.title || source.details || source.name || "Anidesk").trim();
    const explicitName = source.name !== undefined && source.name !== null ? String(source.name) : null;
    const activityName = explicitName !== null ? explicitName : title;
    const details = String(source.details || "").trim();
    const state = String(source.state || "").trim();
    const coverImage = String(source.largeImageKey || source.coverImage || "").trim();
    const startTimestamp = Number(source.startTimestamp);
    const endTimestamp = Number(source.endTimestamp);
    const type = source.type !== undefined ? Number(source.type) : 3;

    const activity: any = {
      type,
      instance: false,
      name: activityName || title,
      details: (details || "Watching").slice(0, 128),
      state: (state || "Anidesk").slice(0, 128)
    };

    if (coverImage) {
      activity.assets = {
        large_image: coverImage,
        large_text: title.slice(0, 128)
      };
    }

    if (startTimestamp > 0 || endTimestamp > 0) {
      activity.timestamps = {};
      if (startTimestamp > 0) activity.timestamps.start = startTimestamp;
      if (endTimestamp > 0) activity.timestamps.end = endTimestamp;
    }

    if (source.url) {
      activity.buttons = [{ label: "Watch on Anidesk", url: source.url.slice(0, 512) }];
    }

    return {
      activity,
      signature: JSON.stringify({ title, activityName, details, state, coverImage, type, startTimestamp, endTimestamp })
    };
  }

  private async flushPending() {
    const prepared = this.pendingPresence;
    if (!prepared) return { ok: true, skipped: true };

    if (!this.socket || !this.ready) {
      await this.connect();
      if (!this.socket || !this.ready) return { ok: false, queued: true, connected: false };
    }

    const elapsed = Date.now() - this.lastSentAt;
    if (elapsed < DISCORD_RATE_LIMIT_MS) {
      this.scheduleFlush(DISCORD_RATE_LIMIT_MS - elapsed);
      return { ok: true, queued: true, connected: true };
    }

    this.clearFlushTimer();
    this.pendingPresence = null;

    try {
      await this.sendActivity(prepared.activity);
      this.lastSentAt = Date.now();
      this.lastSentSignature = prepared.signature;
      return { ok: true, connected: true };
    } catch {
      this.retryCooldownUntil = Date.now() + DISCORD_RETRY_COOLDOWN_MS;
      this.pendingPresence = prepared;
      this.destroySocket();
      return { ok: false, reason: "send_failed" };
    }
  }

  private scheduleFlush(delayMs: number) {
    this.clearFlushTimer();
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flushPending();
    }, delayMs);
  }

  private clearFlushTimer() {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
  }

  private async connect() {
    if (this.connecting) return this.connecting;
    if (Date.now() < this.retryCooldownUntil) return null;

    this.connecting = this.tryConnect().finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  private async tryConnect(): Promise<net.Socket | null> {
    this.destroySocket();

    for (const ipcPath of getDiscordIpcPaths()) {
      const socket = await new Promise<net.Socket | null>((resolve) => {
        const candidate = net.createConnection({ path: ipcPath });
        let settled = false;

        const finish = (result: net.Socket | null) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeoutHandle);
          resolve(result);
        };

        const timeoutHandle = setTimeout(() => {
          candidate.destroy();
          finish(null);
        }, DISCORD_CONNECT_TIMEOUT_MS);

        candidate.once("connect", () => finish(candidate));
        candidate.once("error", () => finish(null));
        candidate.once("close", () => finish(null));
      });

      if (!socket) continue;

      this.attachSocket(socket);
      try {
        socket.write(encodeDiscordPacket(DISCORD_HANDSHAKE_OP, {
          v: DISCORD_RPC_VERSION,
          client_id: this.clientId
        }));
        return socket;
      } catch {
        this.destroySocket();
      }
    }

    this.retryCooldownUntil = Date.now() + DISCORD_RETRY_COOLDOWN_MS;
    return null;
  }

  private attachSocket(socket: net.Socket) {
    this.socket = socket;
    socket.on("data", (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.processBuffer();
    });
    socket.on("close", () => this.destroySocket());
    socket.on("error", () => this.destroySocket());
  }

  private processBuffer() {
    while (this.buffer.length >= 8) {
      const length = this.buffer.readInt32LE(4);
      if (this.buffer.length < 8 + length) return;

      const body = this.buffer.subarray(8, 8 + length).toString("utf8");
      this.buffer = this.buffer.subarray(8 + length);
      const payload = safeParseJson(body);

      if (payload?.evt === "READY" || payload?.cmd === "READY") {
        this.ready = true;
        if (this.pendingPresence) void this.flushPending();
      }
    }
  }

  private async sendActivity(activity: any) {
    if (!this.socket) throw new Error("Discord IPC not connected.");
    const payload = {
      cmd: "SET_ACTIVITY",
      args: { pid: process.pid, activity },
      nonce: `${Date.now()}`
    };
    this.socket.write(encodeDiscordPacket(DISCORD_ACTIVITY_OP, payload));
  }

  private destroySocket() {
    this.socket?.destroy();
    this.socket = null;
    this.ready = false;
    this.buffer = Buffer.alloc(0);
  }
}
