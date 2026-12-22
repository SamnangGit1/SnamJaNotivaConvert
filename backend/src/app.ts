import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import {
  type ZodTypeProvider,
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { z } from "zod";
import { env } from "./config/env.js";
import prismaPlugin from "./plugins/prisma.js";
import authRoutes from "./routes/auth.js";
import { backgroundRoutes } from "./routes/background.js";
import { convertRoutes } from "./routes/convert.js";
import voiceRoutes from "./routes/voice.js";
import { usageRoutes } from "./routes/usage.js";

export async function buildApp(): Promise<FastifyInstance> {
  const isDev = env.NODE_ENV === "development";

  const app = Fastify({
    bodyLimit: 22 * 1024 * 1024,
    logger:
      env.NODE_ENV === "test"
        ? false
        : {
            level: env.LOG_LEVEL,
            ...(isDev
              ? {
                  transport: {
                    target: "pino-pretty",
                    options: {
                      colorize: true,
                      translateTime: "SYS:standard",
                      ignore: "pid,hostname",
                    },
                  },
                }
              : {}),
          },
    genReqId: () => crypto.randomUUID(),
    requestIdHeader: "x-request-id",
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(helmet);

  const allowedOrigins = env.CORS_ORIGIN.split(",").map((origin) => origin.trim());
  await app.register(cors, {
    origin: (origin, callback) => {
      // Permit the production Vercel project and its preview deployments.
      const isVercelDeployment = /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin ?? "");
      callback(null, !origin || allowedOrigins.includes(origin) || isVercelDeployment);
    },
    credentials: true,
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute",
  });
  app.addContentTypeParser(/^multipart\/form-data(?:;.*)?$/, (_request, payload, done) => {
    const chunks: Buffer[] = [];
    payload.on("data", (chunk: Buffer) => chunks.push(chunk));
    payload.on("end", () => done(null, Buffer.concat(chunks)));
    payload.on("error", done);
  });

  await app.register(prismaPlugin);
  await app.register(authRoutes);
  await app.register(backgroundRoutes);
  await app.register(convertRoutes);
  await app.register(voiceRoutes);
  await app.register(usageRoutes);

  app.get(
    "/health",
    {
      schema: {
        response: {
          200: z.object({
            status: z.literal("ok"),
            timestamp: z.string(),
            uptime: z.number(),
            database: z.enum(["connected", "disconnected", "not_configured"]),
          }),
        },
      },
    },
    async () => {
      let database: "connected" | "disconnected" | "not_configured" = "not_configured";

      if (app.prisma) {
        try {
          await app.prisma.$queryRaw`SELECT 1`;
          database = "connected";
        } catch (err) {
          app.log.error(err, "Database health check failed");
          database = "disconnected";
        }
      }

      return {
        status: "ok" as const,
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        database,
      };
    },
  );

  return app;
}
