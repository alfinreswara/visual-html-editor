import type { ProjectFiles } from "@/lib/project-files";

export const DEFAULT_PREVIEW_PORT = 3001;
export const MAX_RUNNER_PROJECT_BYTES = 100 * 1024 * 1024; // 100 MB

export type PreviewOriginValidationResult =
  | { ok: true; origin: string }
  | { ok: false; reason: string };

export function resolvePreviewOrigin(
  configuredPreviewOrigin: string | undefined | null,
  editorOrigin: string,
): string {
  const trimmed = configuredPreviewOrigin?.trim();
  if (trimmed) return trimmed;

  try {
    const editorUrl = new URL(editorOrigin);
    if (editorUrl.protocol !== "http:" && editorUrl.protocol !== "https:") {
      return "";
    }
    const port =
      editorUrl.port === String(DEFAULT_PREVIEW_PORT)
        ? String(DEFAULT_PREVIEW_PORT + 1)
        : String(DEFAULT_PREVIEW_PORT);
    // Use a distinct loopback host (localhost <-> 127.0.0.1) in local dev so
    // cookies (which are host-scoped, not port-scoped) are also isolated.
    const previewHost =
      editorUrl.hostname === "127.0.0.1"
        ? "localhost"
        : editorUrl.hostname === "localhost"
          ? "127.0.0.1"
          : editorUrl.hostname;
    return `${editorUrl.protocol}//${previewHost}:${port}`;
  } catch {
    return "";
  }
}

export function validatePreviewOrigin(
  previewOrigin: string,
  editorOrigin: string,
): PreviewOriginValidationResult {
  if (!previewOrigin || !previewOrigin.trim()) {
    return {
      ok: false,
      reason:
        "Origin preview belum dikonfigurasi. Atur environment variable PREVIEW_ORIGIN ke origin yang berbeda dari origin editor.",
    };
  }

  let parsedPreview: URL;
  try {
    parsedPreview = new URL(previewOrigin.trim());
  } catch {
    return {
      ok: false,
      reason: `PREVIEW_ORIGIN tidak valid: "${previewOrigin}".`,
    };
  }

  if (
    parsedPreview.protocol !== "http:" &&
    parsedPreview.protocol !== "https:"
  ) {
    return {
      ok: false,
      reason: `Protokol PREVIEW_ORIGIN harus http: atau https: (diterima "${parsedPreview.protocol}").`,
    };
  }

  if (parsedPreview.origin === "null") {
    return {
      ok: false,
      reason: "Origin preview tidak boleh bernilai opaque (\"null\").",
    };
  }

  let parsedEditor: URL;
  try {
    parsedEditor = new URL(editorOrigin);
  } catch {
    return {
      ok: false,
      reason: "Origin editor tidak dapat ditentukan secara valid.",
    };
  }

  if (parsedPreview.origin === parsedEditor.origin) {
    return {
      ok: false,
      reason: `Mode Jalankan ditolak demi keamanan: origin preview (${parsedPreview.origin}) tidak boleh sama dengan origin editor (${parsedEditor.origin}). Gunakan port atau subdomain terpisah.`,
    };
  }

  return { ok: true, origin: parsedPreview.origin };
}

function decodedBase64Length(base64: string): number {
  const clean = base64.replace(/\s+/g, "");
  if (!clean) return 0;
  let padding = 0;
  if (clean.endsWith("==")) padding = 2;
  else if (clean.endsWith("=")) padding = 1;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

export function calculateProjectBytes(files: ProjectFiles): number {
  const encoder =
    typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
  let total = 0;
  for (const file of Object.values(files)) {
    if (file.kind === "binary") {
      total += decodedBase64Length(file.content);
    } else if (encoder) {
      total += encoder.encode(file.content).byteLength;
    } else {
      total += Buffer.byteLength(file.content, "utf8");
    }
  }
  return total;
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
