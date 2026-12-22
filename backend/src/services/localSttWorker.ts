import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import type { FastifyBaseLogger } from "fastify";

type Transcription = { text: string; language: string; duration: number };
type WorkerMessage = {
  type?: "ready" | "startup_error";
  id?: number;
  text?: string;
  language?: string;
  duration?: number;
  error?: string;
};
type PendingRequest = {
  resolve: (result: Transcription) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
};

export class LocalSttWorker {
  private child: ChildProcessWithoutNullStreams | undefined;
  private startPromise: Promise<void> | undefined;
  private resolveStart: (() => void) | undefined;
  private rejectStart: ((error: Error) => void) | undefined;
  private startupTimer: NodeJS.Timeout | undefined;
  private stopping = false;
  private stdoutBuffer = "";
  private nextId = 1;
  private queue: Promise<void> = Promise.resolve();
  private readonly pending = new Map<number, PendingRequest>();

  constructor(
    private readonly python: string,
    private readonly script: string,
    private readonly logger: FastifyBaseLogger,
  ) {}

  transcribe(audioPath: string, language: string, timeoutMs: number): Promise<Transcription> {
    const enqueuedAt = Date.now();
    const job = this.queue.then(async () => {
      const remainingMs = timeoutMs - (Date.now() - enqueuedAt);
      if (remainingMs <= 0) throw new Error("Speech transcription timed out while waiting for the local model.");
      await this.start();
      return this.send(audioPath, language, timeoutMs - (Date.now() - enqueuedAt));
    });
    this.queue = job.then(() => undefined, () => undefined);
    return job;
  }

  async close(): Promise<void> {
    const child = this.child;
    if (!child) return;
    this.stopping = true;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        child.kill();
        resolve();
      }, 5_000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
      child.kill();
    });
    this.stopping = false;
  }

  private start(): Promise<void> {
    if (this.startPromise) return this.startPromise;

    const child = spawn(this.python, [this.script], { stdio: ["pipe", "pipe", "pipe"] });
    this.child = child;
    this.stdoutBuffer = "";
    this.startPromise = new Promise<void>((resolve, reject) => {
      this.resolveStart = resolve;
      this.rejectStart = reject;
      this.startupTimer = setTimeout(() => this.fail(new Error("Local speech model startup timed out.")), 600_000);
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => this.readStdout(chunk));
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk: string) => {
        const pythonStderr = chunk.trim();
        if (pythonStderr) this.logger.info({ pythonStderr }, "Local STT worker step");
      });
      child.on("error", (error) => this.fail(error));
      child.on("exit", (code, signal) => this.fail(new Error(`Local STT worker exited (code=${code}, signal=${signal}).`)));
    });
    return this.startPromise;
  }

  private readStdout(chunk: string): void {
    this.stdoutBuffer += chunk;
    let newline = this.stdoutBuffer.indexOf("\n");
    while (newline !== -1) {
      const line = this.stdoutBuffer.slice(0, newline).trim();
      this.stdoutBuffer = this.stdoutBuffer.slice(newline + 1);
      if (line) this.readMessage(line);
      newline = this.stdoutBuffer.indexOf("\n");
    }
  }

  private readMessage(line: string): void {
    let message: WorkerMessage;
    try {
      message = JSON.parse(line) as WorkerMessage;
    } catch {
      this.logger.error({ pythonStdout: line.slice(0, 500) }, "Invalid response from local STT worker");
      return;
    }

    if (message.type === "ready") {
      if (this.startupTimer) clearTimeout(this.startupTimer);
      this.startupTimer = undefined;
      this.resolveStart?.();
      this.resolveStart = undefined;
      this.rejectStart = undefined;
      return;
    }
    if (message.type === "startup_error") {
      this.fail(new Error(message.error ?? "The local speech model could not start."));
      return;
    }
    if (message.id === undefined) return;
    const pending = this.pending.get(message.id);
    if (!pending) return;
    clearTimeout(pending.timeout);
    this.pending.delete(message.id);
    if (message.error) {
      pending.reject(new Error(message.error));
      return;
    }
    pending.resolve({ text: message.text ?? "", language: message.language ?? "", duration: message.duration ?? 0 });
  }

  private send(audioPath: string, language: string, timeoutMs: number): Promise<Transcription> {
    const child = this.child;
    if (!child || child.killed || timeoutMs <= 0) return Promise.reject(new Error("The local speech model is not ready."));
    const id = this.nextId++;
    return new Promise<Transcription>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("Local speech transcription timed out."));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timeout });
      child.stdin.write(`${JSON.stringify({ id, audioPath, language })}\n`, (error) => {
        if (!error) return;
        const pending = this.pending.get(id);
        if (!pending) return;
        clearTimeout(pending.timeout);
        this.pending.delete(id);
        pending.reject(error);
      });
    });
  }

  private fail(error: Error): void {
    if (this.startupTimer) clearTimeout(this.startupTimer);
    this.startupTimer = undefined;
    this.rejectStart?.(error);
    this.resolveStart = undefined;
    this.rejectStart = undefined;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout);
      pending.reject(error);
    }
    this.pending.clear();
    this.child = undefined;
    this.startPromise = undefined;
    if (!this.stopping) this.logger.error({ err: error }, "Local STT worker failed");
  }
}
