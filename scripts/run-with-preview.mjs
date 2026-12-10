import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";

const mode = process.argv[2] === "dev" ? "dev" : "start";
const extraArgs = process.argv.slice(3);

function parsePortFromArgs(args) {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if ((arg === "-p" || arg === "--port") && args[i + 1]) {
      const p = Number.parseInt(args[i + 1], 10);
      if (Number.isFinite(p) && p > 0) return p;
    }
    if (arg.startsWith("--port=")) {
      const p = Number.parseInt(arg.slice("--port=".length), 10);
      if (Number.isFinite(p) && p > 0) return p;
    }
  }
  const envPort = Number.parseInt(process.env.PORT || "3000", 10);
  return Number.isFinite(envPort) && envPort > 0 ? envPort : 3000;
}

function resolveLocalPreviewPort(editorPort) {
  const configured = process.env.PREVIEW_ORIGIN?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      const isLocal =
        url.hostname === "localhost" ||
        url.hostname === "127.0.0.1" ||
        url.hostname === "0.0.0.0";
      if (!isLocal) return null; // External preview server is managed separately
      if (url.port) return Number.parseInt(url.port, 10);
      return url.protocol === "https:" ? 443 : 80;
    } catch {
      return null;
    }
  }
  const envPreviewPort = Number.parseInt(process.env.PREVIEW_PORT || "3001", 10);
  if (envPreviewPort === editorPort) return editorPort + 1;
  return envPreviewPort;
}

function isServerHealthy(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/healthz`, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(800, () => {
      req.destroy();
      resolve(false);
    });
  });
}

const editorPort = parsePortFromArgs(extraArgs);
const previewPort = resolveLocalPreviewPort(editorPort);

let previewChild = null;
const nextBin = path.resolve(process.cwd(), "node_modules/next/dist/bin/next");

async function main() {
  if (previewPort && !(await isServerHealthy(previewPort))) {
    const previewScript = path.resolve(process.cwd(), "scripts/preview-server.mjs");
    previewChild = spawn(process.execPath, [previewScript], {
      stdio: "inherit",
      env: {
        ...process.env,
        PREVIEW_PORT: String(previewPort),
        EDITOR_PORT: String(editorPort),
      },
    });
    previewChild.on("exit", (code) => {
      if (code && code !== 0) {
        console.error(`[kanvas-preview] preview-server exited with code ${code}`);
      }
    });
  }

  const nextChild = spawn(process.execPath, [nextBin, mode, ...extraArgs], {
    stdio: "inherit",
    env: process.env,
  });

  const shutdown = (signal) => {
    if (previewChild && !previewChild.killed) previewChild.kill(signal);
    if (!nextChild.killed) nextChild.kill(signal);
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  nextChild.on("exit", (code, signal) => {
    if (previewChild && !previewChild.killed) {
      previewChild.kill("SIGTERM");
    }
    if (signal) {
      process.kill(process.pid, signal);
    } else {
      process.exit(code ?? 0);
    }
  });
}

void main();
