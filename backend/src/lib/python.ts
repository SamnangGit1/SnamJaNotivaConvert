import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function resolvePython(routeUrl: string): string {
  const routeDir = path.dirname(fileURLToPath(routeUrl));
  const backendDir = path.resolve(routeDir, "../..");
  const virtualenvPython = path.join(
    backendDir,
    ".venv",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  const configured = process.env.PYTHON;

  if (configured) {
    if (path.isAbsolute(configured)) return configured;
    if (configured.includes("/") || configured.includes("\\")) {
      const candidates = [path.resolve(backendDir, configured), path.resolve(backendDir, "..", configured)];
      const found = candidates.find((candidate) => existsSync(candidate));
      if (found) return found;
    } else {
      return configured;
    }
  }

  return existsSync(virtualenvPython)
    ? virtualenvPython
    : process.platform === "win32" ? "python" : "python3";
}
