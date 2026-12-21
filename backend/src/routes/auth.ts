import { createHmac, timingSafeEqual } from "node:crypto";
import { AuthProvider, Theme } from "@prisma/client";
import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { env } from "../config/env.js";

const telegramBody = z.object({ initData: z.string().min(1).max(8192) });
const telegramUser = z.object({
  id: z.number().int().positive(),
  username: z.string().optional(),
  first_name: z.string().min(1),
  last_name: z.string().optional(),
  photo_url: z.string().url().optional(),
});
const sessionLifetimeSeconds = 60 * 60 * 24 * 7;

function signSession(userId: string): string {
  if (!env.AUTH_SECRET) throw new Error("AUTH_SECRET is not configured");
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, exp: Math.floor(Date.now() / 1000) + sessionLifetimeSeconds }),
  ).toString("base64url");
  const signature = createHmac("sha256", env.AUTH_SECRET).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function verifyTelegramInitData(initData: string): ReturnType<typeof telegramUser.parse> {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error("TELEGRAM_BOT_TOKEN is not configured");
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash || !/^[a-f\d]{64}$/i.test(hash)) throw new Error("Invalid Telegram signature");
  params.delete("hash");
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(env.TELEGRAM_BOT_TOKEN).digest();
  const expected = createHmac("sha256", secretKey).update(dataCheckString).digest();
  const supplied = Buffer.from(hash, "hex");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    throw new Error("Invalid Telegram signature");
  }

  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(authDate) || authDate > now + 60 || now - authDate > 86400) {
    throw new Error("Telegram login data has expired");
  }
  const rawUser = params.get("user");
  if (!rawUser) throw new Error("Telegram user is missing");
  return telegramUser.parse(JSON.parse(rawUser));
}

const authRoutes: FastifyPluginAsync = async (app) => {
  app.post("/auth/guest", async (_request, reply) => {
    if (!app.prisma) return reply.code(503).send({ error: "Database is not configured" });
    if (!env.AUTH_SECRET)
      return reply.code(503).send({ error: "Authentication is not configured" });

    const user = await app.prisma.user.create({
      data: {
        authProvider: AuthProvider.GUEST,
        settings: { create: { theme: Theme.SYSTEM } },
        usageStats: { create: {} },
      },
      select: { id: true, authProvider: true },
    });
    return reply.code(201).send({
      user,
      accessToken: signSession(user.id),
      tokenType: "Bearer",
      expiresIn: sessionLifetimeSeconds,
    });
  });

  app.post("/auth/telegram", { schema: { body: telegramBody } }, async (request, reply) => {
    if (!app.prisma) return reply.code(503).send({ error: "Database is not configured" });
    if (!env.AUTH_SECRET || !env.TELEGRAM_BOT_TOKEN) {
      return reply.code(503).send({ error: "Telegram authentication is not configured" });
    }

    let userData: ReturnType<typeof telegramUser.parse>;
    try {
      userData = verifyTelegramInitData(telegramBody.parse(request.body).initData);
    } catch {
      return reply.code(401).send({ error: "Invalid or expired Telegram login data" });
    }

    const user = await app.prisma.user.upsert({
      where: { telegramId: BigInt(userData.id) },
      update: {
        username: userData.username ?? null,
        firstName: userData.first_name,
        lastName: userData.last_name ?? null,
        avatarUrl: userData.photo_url ?? null,
      },
      create: {
        telegramId: BigInt(userData.id),
        username: userData.username ?? null,
        firstName: userData.first_name,
        lastName: userData.last_name ?? null,
        avatarUrl: userData.photo_url ?? null,
        authProvider: AuthProvider.TELEGRAM,
        settings: { create: { theme: Theme.SYSTEM } },
        usageStats: { create: {} },
      },
      select: { id: true, authProvider: true },
    });
    return reply.send({
      user,
      accessToken: signSession(user.id),
      tokenType: "Bearer",
      expiresIn: sessionLifetimeSeconds,
    });
  });
};

export default authRoutes;
