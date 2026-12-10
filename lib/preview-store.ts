import crypto from "node:crypto";
import {
  isHtmlPath,
  normalizeProjectPath,
  type ProjectFile,
  type ProjectFiles,
} from "@/lib/project-files";

export interface PreviewBundle {
  files: ProjectFiles;
  createdAt: number;
}

const PREVIEW_TTL_MS = 30 * 60 * 1000;
const MAX_BUNDLES = 24;
const MAX_BUNDLE_BYTES = 80 * 1024 * 1024;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const globalForPreview = globalThis as unknown as {
  __kanvasPreviewStore?: Map<string, PreviewBundle>;
};

function getStore(): Map<string, PreviewBundle> {
  if (!globalForPreview.__kanvasPreviewStore) {
    globalForPreview.__kanvasPreviewStore = new Map();
  }
  return globalForPreview.__kanvasPreviewStore;
}

function pruneExpired(store: Map<string, PreviewBundle>, now: number): void {
  for (const [key, bundle] of store.entries()) {
    if (now - bundle.createdAt > PREVIEW_TTL_MS) {
      store.delete(key);
    }
  }
  while (store.size >= MAX_BUNDLES) {
    const oldestKey = store.keys().next().value;
    if (!oldestKey) break;
    store.delete(oldestKey);
  }
}

function isValidProjectFile(value: unknown): value is ProjectFile {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    (candidate.kind === "text" || candidate.kind === "binary") &&
    typeof candidate.content === "string" &&
    typeof candidate.mime === "string"
  );
}

export function storePreviewBundle(rawFiles: unknown): { id: string } {
  if (!rawFiles || typeof rawFiles !== "object" || Array.isArray(rawFiles)) {
    throw new Error("Payload files tidak valid.");
  }

  const normalizedFiles: ProjectFiles = {};
  let totalBytes = 0;

  for (const [rawPath, rawFile] of Object.entries(
    rawFiles as Record<string, unknown>,
  )) {
    const cleanPath = normalizeProjectPath(rawPath);
    if (!cleanPath || !isValidProjectFile(rawFile)) continue;

    totalBytes += Buffer.byteLength(rawFile.content, "utf8");
    if (totalBytes > MAX_BUNDLE_BYTES) {
      throw new Error("Ukuran preview melebihi batas maksimal 80 MB.");
    }

    normalizedFiles[cleanPath] = {
      kind: rawFile.kind,
      content: rawFile.content,
      mime: rawFile.mime,
    };
  }

  if (Object.keys(normalizedFiles).length === 0) {
    throw new Error("Tidak ada file valid untuk preview.");
  }

  const now = Date.now();
  const store = getStore();
  pruneExpired(store, now);

  const id = crypto.randomUUID();
  store.set(id, { files: normalizedFiles, createdAt: now });
  return { id };
}

export function getPreviewFile(
  id: string,
  segments?: string[],
): { path: string; file: ProjectFile } | null {
  if (!UUID_RE.test(id)) return null;
  const store = getStore();
  const bundle = store.get(id);
  if (!bundle) return null;

  if (Date.now() - bundle.createdAt > PREVIEW_TTL_MS) {
    store.delete(id);
    return null;
  }

  const joined =
    segments && segments.length > 0 ? segments.join("/") : "index.html";
  const cleanPath = normalizeProjectPath(joined);
  if (!cleanPath) return null;

  const direct = bundle.files[cleanPath];
  if (direct) return { path: cleanPath, file: direct };

  if (!isHtmlPath(cleanPath)) {
    const asHtml = bundle.files[`${cleanPath}.html`];
    if (asHtml) return { path: `${cleanPath}.html`, file: asHtml };

    const asDirIndex = bundle.files[`${cleanPath}/index.html`];
    if (asDirIndex) return { path: `${cleanPath}/index.html`, file: asDirIndex };
  }

  return null;
}
