import { env } from "./config/env.js";
import { prisma } from "./db/prisma.js";
import { createApp } from "./app.js";
import http from "http";
import { Server as SocketServer } from "socket.io";
import { setIo } from "./lib/socket.js";

const app = createApp();
const server = http.createServer(app);
const io = new SocketServer(server, {
  cors: {
    origin: env.frontendOrigin,
    credentials: true
  }
});

io.on("connection", (socket) => {
  socket.emit("connected", { ok: true });
});

setIo(io);

server.listen(env.port, () => {
  console.log(`API listening on ${env.port}`);
});

const cleanupIntervalMs = 1000 * 60 * 30;
setInterval(async () => {
  try {
    await prisma.refreshToken.deleteMany({
      where: { expiresAt: { lt: new Date() } }
    });
  } catch (err) {
    console.error("Refresh token cleanup failed", err);
  }
}, cleanupIntervalMs);
