import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import type { FastifyPluginAsync } from "fastify";
import fp from "fastify-plugin";
import pg from "pg";
import { env } from "../config/env.js";

declare module "fastify" {
  interface FastifyInstance {
    prisma: PrismaClient | null;
  }
}

const prismaPlugin: FastifyPluginAsync = async (app) => {
  if (!env.DATABASE_URL) {
    app.log.warn("DATABASE_URL is not set; Prisma client is disabled");
    app.decorate("prisma", null);
    return;
  }

  const pool = new pg.Pool({
    connectionString: env.DATABASE_URL,
    ssl:
      env.NODE_ENV === "production" ? { rejectUnauthorized: false } : { rejectUnauthorized: false },
  });

  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  app.decorate("prisma", prisma);

  app.addHook("onClose", async () => {
    await prisma.$disconnect();
    await pool.end();
  });
};

export default fp(prismaPlugin, {
  name: "prisma",
});
