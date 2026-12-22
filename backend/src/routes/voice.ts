import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import type { FastifyPluginAsync } from "fastify";
import { resolvePython } from "../lib/python.js";
import { LocalSttWorker } from "../services/localSttWorker.js";
import { withPythonTask } from "../services/pythonTaskQueue.js";
import { recordUsage } from "./usage.js";
import { z } from "zod";

const execFileAsync = promisify(execFile);
const PYTHON = resolvePython(import.meta.url);

const TTS_SCRIPT = path.resolve(process.cwd(), "scripts", "tts.py");
const ROUTE_DIR = path.dirname(fileURLToPath(import.meta.url));
const STT_WORKER_SCRIPT = path.resolve(ROUTE_DIR, "../../scripts/stt_worker.py");
// Local CPU transcription can take several minutes on Render's free instance,
// especially when the Python worker has to load Whisper after a cold start.
const STT_TIMEOUT_MS = 600_000;

const VOICES = [
  { id: "en-US-AriaNeural", name: "Aria (English US)", language: "en", locale: "en-US" },
  { id: "en-US-GuyNeural", name: "Guy (English US)", language: "en", locale: "en-US" },
  { id: "km-KH-PisethNeural", name: "Piseth (Khmer)", language: "km", locale: "km-KH" },
  { id: "km-KH-SreymomNeural", name: "Sreymom (Khmer)", language: "km", locale: "km-KH" },
];

function extractMultipartAudio(body: Buffer, contentType: string | undefined): Buffer | null {
  if (!contentType) return null;
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  const boundary = boundaryMatch?.[1] ?? boundaryMatch?.[2];
  if (!boundary) return null;

  const delimiter = Buffer.from(`--${boundary}`);
  let start = body.indexOf(delimiter);

  while (start !== -1) {
    const next = body.indexOf(delimiter, start + delimiter.length);
    if (next === -1) break;
    const part = body.subarray(start + delimiter.length + 2, next - 2);
    const headerEnd = part.indexOf("\r\n\r\n");
    if (headerEnd !== -1) {
      const headerStr = part.subarray(0, headerEnd).toString("utf8");
      if (/name="file"/i.test(headerStr)) {
        return part.subarray(headerEnd + 4);
      }
    }
    start = next;
  }
  return null;
}

async function checkPythonModule(mod: string): Promise<boolean> {
  try {
    await withPythonTask(() => execFileAsync(PYTHON, ["-c", `import ${mod}`], { timeout: 5000 }));
    return true;
  } catch {
    return false;
  }
}

const voiceRoutes: FastifyPluginAsync = async (app) => {
  const sttWorker = new LocalSttWorker(PYTHON, STT_WORKER_SCRIPT, app.log);
  app.addHook("onClose", async () => sttWorker.close());

  app.get("/api/voice/health", async () => {
    const [whisperInstalled, edgeTtsInstalled] = await Promise.all([
      checkPythonModule("faster_whisper"),
      checkPythonModule("edge_tts"),
    ]);

    return {
      whisperInstalled,
      whisperModelAvailable: whisperInstalled,
      ffmpegAvailable: whisperInstalled,
      englishSttAvailable: whisperInstalled,
      khmerSttAvailable: whisperInstalled,
      englishTtsAvailable: edgeTtsInstalled,
      khmerTtsAvailable: edgeTtsInstalled,
    };
  });

  app.get("/api/voice/languages", async () => ({
    languages: [
      { code: "km", locale: "km-KH", name: "Khmer", stt: true, tts: true },
      { code: "en", locale: "en-US", name: "English", stt: true, tts: true },
    ],
  }));

  app.get("/api/voice/voices", async () => ({
    voices: VOICES,
    providers: { tts: "edge-tts", stt: "faster-whisper" },
  }));

  app.post("/api/voice/transcribe", async (request, reply) => {
    if (!Buffer.isBuffer(request.body)) {
      return reply.code(400).send({ error: "Audio upload is required" });
    }
    const lang = String(request.headers["x-voice-language"] ?? "auto");
    if (!["km", "en", "auto"].includes(lang)) {
      return reply.code(400).send({ error: "Unsupported language" });
    }

    const audioBuffer = extractMultipartAudio(request.body, request.headers["content-type"]);
    if (!audioBuffer || audioBuffer.length === 0) {
      return reply.code(400).send({ error: "No audio file found in upload" });
    }
    recordUsage("voiceTranscriptions");

    const dir = await mkdtemp(path.join(tmpdir(), "notiva-stt-"));
    const audioPath = path.join(dir, "input.audio");
    const processStartedAt = Date.now();
    try {
      await writeFile(audioPath, audioBuffer);
      const result = await withPythonTask(async () => {
        try {
          return await sttWorker.transcribe(audioPath, lang, STT_TIMEOUT_MS);
        } finally {
          await sttWorker.close();
        }
      });
      app.log.info({ durationMs: Date.now() - processStartedAt, language: lang, detectedLanguage: result.language, audioDurationSeconds: result.duration }, "Local STT request completed");
      return { text: result.text, language: result.language || lang };
    } catch (err) {
      app.log.error({ err, durationMs: Date.now() - processStartedAt, language: lang }, "STT failed");
      const timedOut = err instanceof Error && /timed out|SIGTERM|killed/i.test(err.message);
      return reply.code(timedOut ? 504 : 500).send({
        error: timedOut
          ? "Speech transcription took too long. Please try a shorter recording and try again."
          : err instanceof Error ? `Speech transcription failed: ${err.message}` : "Speech transcription could not process this audio. Please try recording again.",
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  app.post("/api/voice/synthesize", async (request, reply) => {
    const body = z
      .object({
        text: z.string().min(1).max(10000),
        language: z.enum(["km", "en"]),
        speed: z.number().min(0.5).max(2).default(1),
        voice: z.string().optional(),
      })
      .safeParse(request.body);

    if (!body.success) {
      return reply.code(400).send({ error: "Invalid synthesis request" });
    }
    recordUsage("voiceGenerations");

    const dir = await mkdtemp(path.join(tmpdir(), "notiva-tts-"));
    const textPath = path.join(dir, "input.txt");
    const outPath = path.join(dir, "output.mp3");
    const processStartedAt = Date.now();

    try {
      await writeFile(textPath, body.data.text, "utf8");
      const { stderr } = await withPythonTask(() => execFileAsync(
        PYTHON,
        [
          TTS_SCRIPT,
          textPath,
          outPath,
          body.data.language,
          String(body.data.speed),
          body.data.voice ?? "",
        ],
        { timeout: 60000 },
      ));
      app.log.info({ durationMs: Date.now() - processStartedAt, pythonStderr: stderr.trim() }, "TTS Python process completed");
      const mp3Buffer = await readFile(outPath);
      return reply
        .header("Content-Type", "audio/mpeg")
        .header("Content-Disposition", `attachment; filename="notiva-voice-${body.data.language}.mp3"`)
        .send(mp3Buffer);
    } catch (err) {
      const details = err as Error & { stderr?: string };
      app.log.error({ err, durationMs: Date.now() - processStartedAt, pythonStderr: details.stderr?.trim() }, "TTS failed");
      return reply.code(500).send({
        error: err instanceof Error ? err.message : "Text-to-Speech failed",
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
};

export default voiceRoutes;
