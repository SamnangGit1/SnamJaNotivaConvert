import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const viteEntrypoint = resolve(rootDir, "frontend/node_modules/vite/bin/vite.js");
const backendEntrypoint = resolve(rootDir, "backend/dist/server.js");
const children = [
  spawn(process.execPath, [backendEntrypoint], {
    env: { ...process.env, PORT: "3001", CORS_ORIGIN: "http://localhost:3000" },
    cwd: resolve(rootDir, "backend"),
    stdio: "inherit",
  }),
  spawn(process.execPath, [viteEntrypoint, "--host", "0.0.0.0", "--port", "3000", "--strictPort"], {
    cwd: resolve(rootDir, "frontend"),
    env: process.env,
    stdio: "inherit",
  }),
];

let stopping = false;
function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.pid && process.platform === "win32") {
      try {
        execFileSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
      } catch {
        // The process may already have exited.
      }
    } else if (!child.killed) {
      child.kill();
    }
  }
  process.exit(code);
}

for (const child of children) {
  child.on("error", (error) => {
    console.error("Unable to start development process:", error);
    stopAll(1);
  });
  child.on("exit", (code) => {
    if (!stopping) stopAll(code ?? 1);
  });
}

process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));
process.on("exit", () => {
  for (const child of children) if (!child.killed) child.kill();
});
