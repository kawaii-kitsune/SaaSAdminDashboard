import { prisma } from "../db/prisma.js";
import { getIo } from "../lib/socket.js";
import { getFlag } from "../lib/flags.js";

export async function logAudit({ actorId, action, targetId, metadata }) {
  const log = await prisma.auditLog.create({
    data: {
      actorId,
      action,
      targetId,
      metadata
    },
    include: {
      actor: { select: { id: true, email: true, role: true } }
    }
  });
  const io = getIo();
  if (io && (await getFlag("realtimeAudit"))) {
    io.emit("audit:new", log);
  }
  return log;
}
