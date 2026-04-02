import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import { DiscordPresenceManager } from "../src/services/discordPresenceManager.ts";

dotenv.config();

const app = express();
const port = Number(process.env.DISCORD_RPC_PORT || 37891);
const host = process.env.DISCORD_RPC_HOST || "127.0.0.1";
const clientId = process.env.DISCORD_CLIENT_ID || "1487778915589034104";
const manager = new DiscordPresenceManager(clientId);
const server = app.listen(port, host, () => {
  console.log(`[discord-rpc-companion] listening on http://${host}:${port}`);
});

app.use(cors());
app.use(express.json());

app.get("/api/rpc/health", async (_req, res) => {
  console.log("[discord-rpc-companion] health check");
  res.json({
    ok: true,
    service: "discord-rpc-companion",
    host,
    port,
  });
});

app.post("/api/rpc/update", async (req, res) => {
  try {
    const { title, name, details, state, largeImageKey, largeImageText, startTimestamp, endTimestamp, url, type } = req.body;
    console.log(`[discord-rpc-companion] update: ${details || title || "Unknown"} :: ${state || ""}`);
    const result = await manager.setPresence({
      title,
      name,
      details,
      state,
      largeImageKey,
      largeImageText,
      startTimestamp,
      endTimestamp,
      url,
      type: type !== undefined ? Number(type) : 3,
    });

    res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("[discord-rpc-companion] update failed:", error?.message || error);
    res.status(500).json({ success: false, error: error?.message || "discord_rpc_update_failed" });
  }
});

app.post("/api/rpc/clear", async (_req, res) => {
  try {
    console.log("[discord-rpc-companion] clear");
    const result = await manager.clearPresence();
    res.json({ success: true, ...result });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || "discord_rpc_clear_failed" });
  }
});

server.on("error", (error: any) => {
  if (error?.code === "EADDRINUSE") {
    console.log(`[discord-rpc-companion] already running on http://${host}:${port}`);
    process.exit(0);
  }

  console.error("[discord-rpc-companion] server error:", error?.message || error);
  process.exit(1);
});
