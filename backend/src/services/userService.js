import bcrypt from "bcryptjs";
import { prisma } from "../db/prisma.js";

export async function createUser({ email, password, role }) {
  const passwordHash = await bcrypt.hash(password, 12);
  return prisma.user.create({
    data: {
      email: email.toLowerCase(),
      passwordHash,
      role
    }
  });
}

export async function updateUser(id, { email, role, isActive }) {
  return prisma.user.update({
    where: { id },
    data: {
      email: email?.toLowerCase(),
      role,
      isActive
    }
  });
}

export async function deactivateUser(id) {
  return prisma.user.update({
    where: { id },
    data: { isActive: false }
  });
}

export async function getUserByEmail(email) {
  return prisma.user.findUnique({ where: { email: email.toLowerCase() } });
}

export async function getUserById(id) {
  return prisma.user.findUnique({ where: { id } });
}
