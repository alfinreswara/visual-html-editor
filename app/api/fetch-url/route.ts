import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import {
  assertPublicHostname,
  normalizeFetchOptions,
} from "@/lib/fetch-url";
import { MAX_PROJECT_TOTAL_BYTES } from "@/lib/project-files";

export const runtime = "nodejs";
export const maxDuration = 300;

const RENDER_TIMEOUT_MS = 300_000;
const MAX_CONCURRENT_FETCHES = 2;

let activeFetches = 0;

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function resolveRendererPaths() {
  const rendererDir = path.resolve(
    process.env.URL_RENDERER_DIR || path.resolve(process.cwd(), "../url-renderer"),
  );
  const scriptPath = path.join(rendererDir, "render.js");
  return { rendererDir, scriptPath };
}

function runRendererProcess(
  args: string[],
  cwd: string,
  signal: AbortSignal,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        NODE_ENV: process.env.NODE_ENV || "production",
      },
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const killChild = () => {
      if (child.killed) return;
      child.kill("SIGTERM");
      const forceTimer = setTimeout(() => {
        if (!child.killed) child.kill("SIGKILL");
      }, 2_000);
      forceTimer.unref();
    };

    const cleanupListeners = () => {
      clearTimeout(timeoutId);
      signal.removeEventListener("abort", onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      killChild();
      cleanupListeners();
      reject(new Error("Permintaan dibatalkan oleh pengguna."));
    };

    const timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      killChild();
      cleanupListeners();
      reject(
        new Error(
          "Proses render melebihi batas waktu (5 menit). Coba matikan crawl atau kurangi jumlah halaman.",
        ),
      );
    }, RENDER_TIMEOUT_MS);

    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });

    child.stdout.on("data", (chunk: Buffer) => {
      if (stdout.length < 32_000) stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      if (stderr.length < 32_000) stderr += chunk.toString("utf8");
    });

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      reject(new Error(`Gagal menjalankan renderer: ${err.message}`));
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      cleanupListeners();
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        const lastErrorLine =
          stderr
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(-1)[0] || "Halaman gagal dirender.";
        reject(new Error(lastErrorLine));
      }
    });
  });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Format permintaan tidak valid.", 400);
  }

  let options: ReturnType<typeof normalizeFetchOptions>;
  try {
    options = normalizeFetchOptions(body);
    await assertPublicHostname(options.url.hostname);
  } catch (error) {
    return errorResponse(
      error instanceof Error ? error.message : "URL tidak valid.",
      400,
    );
  }

  const { rendererDir, scriptPath } = resolveRendererPaths();
  try {
    await fs.access(scriptPath);
  } catch {
    return errorResponse(
      "Engine url-renderer belum tersedia di server.",
      503,
    );
  }

  if (activeFetches >= MAX_CONCURRENT_FETCHES) {
    return errorResponse(
      "Sedang ada proses fetch lain yang berjalan. Tunggu beberapa saat lalu coba lagi.",
      429,
    );
  }

  activeFetches += 1;
  let tmpRoot = "";

  try {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "ve-fetch-"));
    const outDir = path.join(tmpRoot, "site");
    const zipPath = `${outDir}.zip`;

    const args = [
      scriptPath,
      options.url.href,
      "--out",
      outDir,
      "--block-private",
      "--with-runtime",
      "--nav-timeout-ms",
      options.crawl ? "15000" : "20000",
    ];
    if (options.crawl) {
      args.push("--crawl", "--max-pages", String(options.maxPages));
    }
    if (options.keepFixed) {
      args.push("--keep-fixed");
    }

    const startedAt = Date.now();
    console.info(`[fetch-url] Mulai render ${options.url.href} (crawl=${options.crawl}, maxPages=${options.maxPages})`);
    await runRendererProcess(args, rendererDir, request.signal);
    console.info(`[fetch-url] Selesai ${options.url.href} dalam ${Date.now() - startedAt}ms`);

    const stat = await fs.stat(zipPath);
    if (stat.size === 0) {
      return errorResponse("Hasil render ZIP kosong.", 502);
    }
    if (stat.size > MAX_PROJECT_TOTAL_BYTES) {
      return errorResponse(
        "Ukuran hasil render terlalu besar (> 40 MB). Coba matikan crawl atau kurangi jumlah halaman.",
        413,
      );
    }

    const zipBuffer = await fs.readFile(zipPath);
    const safeHost =
      options.url.hostname.replace(/[^a-zA-Z0-9.-]/g, "-") || "website";

    return new Response(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${safeHost}.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal mengambil website.";
    return errorResponse(message, 502);
  } finally {
    activeFetches = Math.max(0, activeFetches - 1);
    if (tmpRoot) {
      await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
    }
  }
}
