import type { FastifyPluginAsync } from "fastify";

export type UsageTool = "conversions" | "backgroundRemovals" | "voiceTranscriptions" | "voiceGenerations";

const startedAt = new Date().toISOString();
const counts: Record<UsageTool, number> = {
  conversions: 0,
  backgroundRemovals: 0,
  voiceTranscriptions: 0,
  voiceGenerations: 0,
};

export function recordUsage(tool: UsageTool): void {
  counts[tool] += 1;
}

export const usageRoutes: FastifyPluginAsync = async (app) => {
  app.post("/api/usage/voice-live", async () => {
    recordUsage("voiceTranscriptions");
    return { recorded: true };
  });
  app.get("/api/usage/stats", async () => ({
    counts: { ...counts },
    total: Object.values(counts).reduce((sum, count) => sum + count, 0),
    since: startedAt,
  }));
};
