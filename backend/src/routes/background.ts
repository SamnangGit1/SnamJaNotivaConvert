import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { FastifyPluginAsync } from "fastify";
import sharp from "sharp";
import { resolvePython } from "../lib/python.js";
import { withPythonTask } from "../services/pythonTaskQueue.js";
import { recordUsage } from "./usage.js";

const execFileAsync = promisify(execFile);
const ROUTE_DIR = path.dirname(fileURLToPath(import.meta.url));
const BG_SCRIPT = path.resolve(ROUTE_DIR, "../../scripts/bg_remove.py");
const BG_HEALTH_SCRIPT = path.resolve(ROUTE_DIR, "../../scripts/bg_health.py");
const BG_WARM_SCRIPT = path.resolve(ROUTE_DIR, "../../scripts/warm_bg_model.py");
const PYTHON = resolvePython(import.meta.url);
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;

function extractMultipart(
  body: Buffer,
  contentType: string | undefined,
): { file?: Buffer; filename?: string; format?: string; bgColor?: string } {
  if (!contentType) return {};
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  const boundary = boundaryMatch?.[1] ?? boundaryMatch?.[2];
  if (!boundary) return {};

  const delimiter = Buffer.from(`--${boundary}`);
  let start = body.indexOf(delimiter);
  let file: Buffer | undefined;
  let filename: string | undefined;
  let format: string | undefined;
  let bgColor: string | undefined;

  while (start !== -1) {
    const next = body.indexOf(delimiter, start + delimiter.length);
    if (next === -1) break;
    const part = body.subarray(start + delimiter.length + 2, next - 2);
    const headerEnd = part.indexOf("\r\n\r\n");
    if (headerEnd !== -1) {
      const headerStr = part.subarray(0, headerEnd).toString("utf8");
      const content = part.subarray(headerEnd + 4);
      const nameMatch = /name="([^"]+)"/i.exec(headerStr);
      const name = nameMatch?.[1];
      if (name === "file") {
        file = content;
        filename = /filename="([^"]*)"/i.exec(headerStr)?.[1] || "image.png";
      } else if (name === "format") {
        format = content.toString("utf8").trim().toLowerCase();
      } else if (name === "bgColor") {
        bgColor = content.toString("utf8").trim();
      }
    }
    start = next;
  }

  return { file, filename, format, bgColor };
}

export const backgroundRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/background/health", async () => {
    const startedAt = Date.now();
    try {
      const { stdout, stderr } = await withPythonTask(() => execFileAsync(PYTHON, [BG_HEALTH_SCRIPT], { timeout: 45000 }));
      app.log.info({ durationMs: Date.now() - startedAt, pythonStderr: stderr.trim() }, "Background health check completed");
      return JSON.parse(stdout.trim()) as {
        available: boolean;
        dependenciesInstalled: boolean;
        model: string;
        modelFileAvailable: boolean;
        modelFileBytes?: number;
        error?: string | null;
      };
    } catch (err) {
      const details = err as Error & { stderr?: string };
      app.log.error({ err, durationMs: Date.now() - startedAt, pythonStderr: details.stderr?.trim() }, "Background model health check failed");
      return {
        available: false,
        dependenciesInstalled: false,
        model: process.env.NOTIVA_BG_MODEL ?? "u2netp",
        modelFileAvailable: false,
        error: "Background removal dependencies could not be loaded by the configured Python runtime.",
      };
    }
  });

  app.post("/api/background/remove", async (request, reply) => {
    if (!Buffer.isBuffer(request.body)) {
      return reply.code(400).send({ error: "Expected multipart/form-data body" });
    }

    const { file, filename, format = "png", bgColor = "#ffffff" } = extractMultipart(
      request.body,
      request.headers["content-type"],
    );

    if (!file || file.length === 0) {
      return reply.code(400).send({ error: "No image uploaded" });
    }
    if (file.length > MAX_UPLOAD_BYTES) {
      return reply.code(413).send({ error: "Image is too large. Please upload an image under 20 MB." });
    }

    recordUsage("backgroundRemovals");
    const requestStartedAt = Date.now();

    try {
      const metadata = await sharp(file, { limitInputPixels: MAX_IMAGE_PIXELS }).metadata();
      if (!metadata.width || !metadata.height || !["png", "jpeg", "webp"].includes(metadata.format ?? "")) {
        return reply.code(422).send({ error: "Please upload a valid PNG, JPG, JPEG, or WEBP image." });
      }
      if (metadata.width * metadata.height > MAX_IMAGE_PIXELS) {
        return reply.code(413).send({ error: "Image dimensions are too large. Please use an image under 40 megapixels." });
      }
    } catch {
      return reply.code(422).send({ error: "The uploaded file is not a readable PNG, JPG, JPEG, or WEBP image." });
    }

    try {
      const healthStartedAt = Date.now();
      const { stdout } = await withPythonTask(() => execFileAsync(PYTHON, [BG_HEALTH_SCRIPT], { timeout: 15000 }));
      app.log.info({ durationMs: Date.now() - healthStartedAt }, "Background health check before removal completed");
      const status = JSON.parse(stdout.trim()) as {
        available: boolean;
        dependenciesInstalled: boolean;
        modelFileAvailable: boolean;
        error?: string;
      };
      if (!status.dependenciesInstalled) {
        return reply.code(503).send({ error: status.error ?? "Background removal dependencies are not installed on the processing server." });
      }
      if (!status.modelFileAvailable) {
        // Keeps local development working and recovers services whose build did
        // not persist the model cache. Render's Blueprint preloads this at build.
        const warmStartedAt = Date.now();
        const warmResult = await withPythonTask(() => execFileAsync(PYTHON, [BG_WARM_SCRIPT], { timeout: 60000 }));
        app.log.info({ durationMs: Date.now() - warmStartedAt, pythonStderr: warmResult.stderr.trim() }, "Background model warm-up completed");
      }
    } catch (err) {
      const details = err as Error & { stderr?: string };
      app.log.error({ err, durationMs: Date.now() - requestStartedAt, pythonStderr: details.stderr?.trim() }, "Background model unavailable");
      const timedOut = err instanceof Error && /timed out|SIGTERM|killed/i.test(err.message);
      return reply.code(timedOut ? 504 : 503).send({
        error: timedOut
          ? "Background model setup took too long on the processing server. Please retry shortly."
          : "Background removal dependencies or model weights are unavailable on the processing server.",
      });
    }

    const outFormat = ["png", "webp", "jpg", "jpeg"].includes(format) ? format : "png";
    const dir = await mkdtemp(path.join(tmpdir(), "notiva-bg-"));
    const safeFilename = path.basename(filename || "input.png").replace(/[\\/\0]/g, "_");
    const inPath = path.join(dir, safeFilename);
    const outPath = path.join(dir, `output.${outFormat}`);

    try {
      await writeFile(inPath, file);
      const processStartedAt = Date.now();
      const processResult = await withPythonTask(() => execFileAsync(PYTHON, [BG_SCRIPT, inPath, outPath, outFormat, /^#[0-9a-f]{6}$/i.test(bgColor) ? bgColor : "#ffffff"], {
        timeout: 120000,
      }));
      app.log.info({ durationMs: Date.now() - processStartedAt, totalDurationMs: Date.now() - requestStartedAt, pythonStderr: processResult.stderr.trim() }, "Background removal completed");
      const outBuf = await readFile(outPath);
      const baseName = path.basename(filename || "image").replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_");
      const mime =
        outFormat === "webp"
          ? "image/webp"
          : outFormat === "jpg" || outFormat === "jpeg"
            ? "image/jpeg"
            : "image/png";

      return reply
        .header("Content-Type", mime)
        .header("Content-Disposition", `attachment; filename="${baseName}-no-bg.${outFormat}"`)
        .send(outBuf);
    } catch (err) {
      const details = err as Error & { stderr?: string };
      app.log.error({ err, durationMs: Date.now() - requestStartedAt, pythonStderr: details.stderr?.trim() }, "Background removal failed");
      const message = err instanceof Error ? err.message : "unknown processing error";
      const unavailable = /ENOENT|No module named|No such file/i.test(message);
      const timedOut = /timed out|SIGTERM|killed/i.test(message);
      return reply.code(unavailable ? 503 : timedOut ? 504 : 500).send({ error: unavailable
        ? "Background removal is not installed on this server. Install backend/requirements.txt and restart the service."
        : timedOut
          ? "Background removal took too long on this server. Please retry with a smaller image."
        : "Background removal failed while processing this image. Please try a PNG, JPG, or WEBP image." });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
};
