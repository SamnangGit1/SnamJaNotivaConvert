import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { FastifyPluginAsync } from "fastify";
import { recordUsage } from "./usage.js";
import { z } from "zod";

const execFileAsync = promisify(execFile);
const PYTHON = process.env.PYTHON ?? (process.platform === "win32" ? "python" : "python3");

const STT_SCRIPT = path.resolve(process.cwd(), "scripts", "stt.py");
const TTS_SCRIPT = path.resolve(process.cwd(), "scripts", "tts.py");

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
    await execFileAsync(PYTHON, ["-c", `import ${mod}`], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

const voiceRoutes: FastifyPluginAsync = async (app) => {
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

    const dir = await mkdtemp(path.join(tmpdir(), "notiva-stt-"));
    const audioPath = path.join(dir, "input.audio");
    try {
      await writeFile(audioPath, audioBuffer);
      const { stdout } = await execFileAsync(PYTHON, [STT_SCRIPT, audioPath, lang], {
        timeout: 120000,
      });
      const parsed = JSON.parse(stdout.trim()) as { text?: string; language?: string; error?: string };
      if (parsed.error) {
        return reply.code(500).send({ error: parsed.error });
      }
      recordUsage("voiceTranscriptions");
      return { text: parsed.text ?? "", language: parsed.language ?? lang };
    } catch (err) {
      app.log.error(err, "STT failed");
      const timedOut = err instanceof Error && /timed out|SIGTERM|killed/i.test(err.message);
      return reply.code(timedOut ? 504 : 500).send({
        error: timedOut
          ? "Speech transcription took too long. Please try a shorter recording."
          : "Speech transcription could not process this audio. Please try recording again.",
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

    const dir = await mkdtemp(path.join(tmpdir(), "notiva-tts-"));
    const textPath = path.join(dir, "input.txt");
    const outPath = path.join(dir, "output.mp3");

    try {
      await writeFile(textPath, body.data.text, "utf8");
      await execFileAsync(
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
      );
      const mp3Buffer = await readFile(outPath);
      recordUsage("voiceGenerations");
      return reply
        .header("Content-Type", "audio/mpeg")
        .header("Content-Disposition", `attachment; filename="notiva-voice-${body.data.language}.mp3"`)
        .send(mp3Buffer);
    } catch (err) {
      app.log.error(err, "TTS failed");
      return reply.code(500).send({
        error: err instanceof Error ? err.message : "Text-to-Speech failed",
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
};

export default voiceRoutes;
