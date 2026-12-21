import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { FastifyPluginAsync } from "fastify";

const execFileAsync = promisify(execFile);
const BG_SCRIPT = path.resolve(process.cwd(), "scripts", "bg_remove.py");
const PYTHON = process.env.PYTHON ?? (process.platform === "win32" ? "python" : "python3");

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
    try {
      await execFileAsync(PYTHON, ["-c", "import rembg"], { timeout: 15000 });
      return { available: true, model: "u2net", license: "Apache-2.0 / MIT" };
    } catch {
      return { available: false, model: null };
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

    const outFormat = ["png", "webp", "jpg", "jpeg"].includes(format) ? format : "png";
    const dir = await mkdtemp(path.join(tmpdir(), "notiva-bg-"));
    const safeFilename = path.basename(filename || "input.png").replace(/[\\/\0]/g, "_");
    const inPath = path.join(dir, safeFilename);
    const outPath = path.join(dir, `output.${outFormat}`);

    try {
      await writeFile(inPath, file);
      await execFileAsync(PYTHON, [BG_SCRIPT, inPath, outPath, outFormat, /^#[0-9a-f]{6}$/i.test(bgColor) ? bgColor : "#ffffff"], {
        timeout: 120000,
      });
      const outBuf = await readFile(outPath);
      const baseName = (filename || "image").replace(/\.[^.]+$/, "");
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
      app.log.error(err, "Background removal failed");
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
