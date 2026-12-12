import {
  buildPreviewDocument,
  injectStandaloneMotionRuntime,
} from "@/lib/html";
import { hasMotionFeatures } from "@/lib/motion-runtime";
import {
  getTextFile,
  isCssPath,
  isHtmlPath,
  resolveProjectReference,
  type ProjectFile,
  type ProjectFiles,
} from "@/lib/project-files";

export interface ProjectPreview {
  srcDoc: string;
  urls: string[];
}

const CSS_URL_PATTERN = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
const CSS_IMPORT_PATTERN =
  /@import\s+(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]+))\s*\)|"([^"]*)"|'([^']*)')([^;]*);/gi;

/**
 * WeakMap cache keyed by immutable ProjectFile instances so repeated preview
 * builds (e.g. during style/text edits) reuse encoded data: URLs in O(1) and
 * release memory automatically once files are replaced or closed.
 */
const DATA_URL_CACHE = new WeakMap<ProjectFile, string>();

function encodeUtf8ToBase64(text: string): string {
  if (typeof TextEncoder !== "undefined" && typeof btoa === "function") {
    const bytes = new TextEncoder().encode(text);
    const chunkSize = 0x8000;
    const chunks: string[] = [];
    for (let i = 0; i < bytes.length; i += chunkSize) {
      chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
    }
    return btoa(chunks.join(""));
  }
  return Buffer.from(text, "utf8").toString("base64");
}

function projectFileToDataUrl(file: ProjectFile): string {
  const cached = DATA_URL_CACHE.get(file);
  if (cached) return cached;

  const cleanMime = (file.mime || "application/octet-stream").split(";")[0].trim();
  const base64 =
    file.kind === "binary" ? file.content : encodeUtf8ToBase64(file.content);
  const dataUrl = `data:${cleanMime};base64,${base64}`;
  DATA_URL_CACHE.set(file, dataUrl);
  return dataUrl;
}

function withHash(url: string, hash: string): string {
  return hash ? `${url}${hash}` : url;
}

function resolveAssetDataUrl(
  fromPath: string,
  reference: string,
  files: ProjectFiles,
): string | null {
  const resolved = resolveProjectReference(fromPath, reference);
  if (!resolved) return null;
  const file = files[resolved.path];
  if (!file || isHtmlPath(resolved.path)) return null;
  return withHash(projectFileToDataUrl(file), resolved.hash);
}

function rewriteCssUrls(
  css: string,
  fromPath: string,
  files: ProjectFiles,
): string {
  return css.replace(CSS_URL_PATTERN, (match, quote: string, raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("#") || /^(data:|blob:)/i.test(trimmed)) {
      return match;
    }
    const url = resolveAssetDataUrl(fromPath, trimmed, files);
    if (!url) return match;
    const wrapper = quote || '"';
    return `url(${wrapper}${url}${wrapper})`;
  });
}

function inlineAndRewriteCss(
  cssPath: string,
  files: ProjectFiles,
  seenCssPaths: Set<string>,
  depth = 0,
): string {
  if (depth > 5 || seenCssPaths.has(cssPath)) return "";
  const file = files[cssPath];
  if (!file || file.kind !== "text") return "";

  seenCssPaths.add(cssPath);
  const inlined = file.content.replace(
    CSS_IMPORT_PATTERN,
    (match, u1, u2, u3, u4, u5, trailing: string) => {
      const rawUrl = (u1 ?? u2 ?? u3 ?? u4 ?? u5 ?? "").trim();
      const resolved = resolveProjectReference(cssPath, rawUrl);
      if (!resolved || !isCssPath(resolved.path) || !files[resolved.path]) {
        return match;
      }
      const imported = inlineAndRewriteCss(
        resolved.path,
        files,
        seenCssPaths,
        depth + 1,
      );
      const media = (trailing || "").trim();
      if (media && !/^layer\b/i.test(media)) {
        return `@media ${media} {\n${imported}\n}`;
      }
      return imported;
    },
  );

  return rewriteCssUrls(inlined, cssPath, files);
}

function escapeStyleText(cssText: string): string {
  return cssText.replace(/<\/style/gi, "\\3c /style");
}

function parseSrcsetEntries(
  srcsetValue: string,
): Array<{ url: string; descriptor: string }> {
  const results: Array<{ url: string; descriptor: string }> = [];
  const input = srcsetValue.trim();
  let i = 0;

  while (i < input.length) {
    while (i < input.length && (input[i] === "," || /\s/.test(input[i]))) i += 1;
    if (i >= input.length) break;

    let urlEnd = i;
    while (urlEnd < input.length && !/\s/.test(input[urlEnd])) urlEnd += 1;
    let url = input.slice(i, urlEnd);
    i = urlEnd;

    if (url.endsWith(",")) {
      url = url.replace(/,+$/, "");
      if (url) results.push({ url, descriptor: "" });
      continue;
    }

    while (i < input.length && /\s/.test(input[i])) i += 1;

    let descEnd = i;
    while (descEnd < input.length && input[descEnd] !== ",") descEnd += 1;
    const descriptor = input.slice(i, descEnd).trim();
    i = descEnd + 1;

    if (url) {
      results.push({ url, descriptor });
    }
  }

  return results;
}

function rewriteSrcset(
  value: string,
  fromPath: string,
  files: ProjectFiles,
): string {
  return parseSrcsetEntries(value)
    .map(({ url, descriptor }) => {
      const resolvedUrl = resolveAssetDataUrl(fromPath, url, files) ?? url;
      return descriptor ? `${resolvedUrl} ${descriptor}` : resolvedUrl;
    })
    .filter(Boolean)
    .join(", ");
}

function rewriteAttribute(
  element: Element,
  attribute: string,
  fromPath: string,
  files: ProjectFiles,
): void {
  const raw = element.getAttribute(attribute);
  if (!raw) return;
  const url = resolveAssetDataUrl(fromPath, raw, files);
  if (url) element.setAttribute(attribute, url);
}

function rewriteHtmlDocument(
  html: string,
  htmlPath: string,
  files: ProjectFiles,
  options?: { disableModuleScripts?: boolean },
): string {
  if (typeof DOMParser === "undefined") {
    return html;
  }
  const doc = new DOMParser().parseFromString(html, "text/html");
  const seenCssPaths = new Set<string>();

  doc.querySelectorAll("link[href]").forEach((element) => {
    const rel = (element.getAttribute("rel") ?? "").toLowerCase();
    const relTokens = rel.split(/\s+/);
    const href = element.getAttribute("href");
    if (!href) return;

    if (relTokens.includes("modulepreload")) {
      if (options?.disableModuleScripts) {
        element.remove();
      } else {
        rewriteAttribute(element, "href", htmlPath, files);
      }
      return;
    }

    if (relTokens.includes("stylesheet")) {
      const resolved = resolveProjectReference(htmlPath, href);
      if (resolved && isCssPath(resolved.path) && files[resolved.path]?.kind === "text") {
        const cssText = inlineAndRewriteCss(resolved.path, files, seenCssPaths);
        const media = (element.getAttribute("media") ?? "").trim();
        const wrappedCss =
          media && media.toLowerCase() !== "all"
            ? `@media ${media} {\n${cssText}\n}`
            : cssText;
        const styleEl = doc.createElement("style");
        styleEl.setAttribute("data-ve-inlined-stylesheet", resolved.path);
        styleEl.textContent = escapeStyleText(wrappedCss);
        element.replaceWith(styleEl);
        return;
      }
    }

    if (
      relTokens.some((part) =>
        ["stylesheet", "icon", "apple-touch-icon", "mask-icon", "preload"].includes(part),
      )
    ) {
      rewriteAttribute(element, "href", htmlPath, files);
    }
  });

  doc.querySelectorAll("script").forEach((element) => {
    const type = (element.getAttribute("type") ?? "").toLowerCase().trim();
    const hasSrc = element.hasAttribute("src");
    if (
      options?.disableModuleScripts &&
      (type === "module" || element.hasAttribute("data-uncage-runtime"))
    ) {
      element.remove();
      return;
    }
    if (hasSrc) {
      rewriteAttribute(element, "src", htmlPath, files);
    }
  });

  doc
    .querySelectorAll(
      "img[src], source[src], video[src], audio[src], track[src], embed[src], input[src]",
    )
    .forEach((element) => {
      if (element.tagName.toLowerCase() === "img") {
        const source = element.getAttribute("src");
        if (source) element.setAttribute("data-ve-source-src", source);
      }
      rewriteAttribute(element, "src", htmlPath, files);
    });

  doc.querySelectorAll("object[data]").forEach((element) => {
    rewriteAttribute(element, "data", htmlPath, files);
  });

  doc.querySelectorAll("video[poster]").forEach((element) => {
    rewriteAttribute(element, "poster", htmlPath, files);
  });

  doc.querySelectorAll("img[srcset], source[srcset]").forEach((element) => {
    const value = element.getAttribute("srcset");
    if (value) {
      element.setAttribute("srcset", rewriteSrcset(value, htmlPath, files));
    }
  });

  doc.querySelectorAll("image, use").forEach((element) => {
    for (const attrName of ["href", "xlink:href"]) {
      const val = element.getAttribute(attrName);
      if (!val || val.trim().startsWith("#")) continue;
      rewriteAttribute(element, attrName, htmlPath, files);
    }
  });

  doc.querySelectorAll("style").forEach((element) => {
    if (element.hasAttribute("data-ve-inlined-stylesheet")) return;
    element.textContent = escapeStyleText(
      rewriteCssUrls(element.textContent ?? "", htmlPath, files),
    );
  });

  doc.querySelectorAll("[style]").forEach((element) => {
    const value = element.getAttribute("style");
    if (value) {
      element.setAttribute("style", rewriteCssUrls(value, htmlPath, files));
    }
  });

  const doctype = doc.doctype
    ? new XMLSerializer().serializeToString(doc.doctype)
    : "<!DOCTYPE html>";
  return `${doctype}\n${doc.documentElement.outerHTML}`;
}

export function projectUsesModuleScripts(
  files: ProjectFiles,
  htmlPath: string,
): boolean {
  const html = getTextFile(files, htmlPath);
  if (!html) return false;
  return (
    /<script[^>]*\btype\s*=\s*["']?module["']?/i.test(html) ||
    /<script[^>]*\bdata-uncage-runtime\b/i.test(html) ||
    /<script[^>]*\bdata-framer-bundle\b/i.test(html)
  );
}

/**
 * Returns true when the HTML document contains executable JavaScript
 * (ES modules, Framer/Uncage bundles, external <script src>, or inline scripts
 * excluding non-executable JSON/LD+JSON blocks) that benefit from isolated
 * HTTP preview execution in Mode Lihat / Mode Jalankan.
 */
export function projectHasRuntimeScripts(
  files: ProjectFiles,
  htmlPath: string,
): boolean {
  if (projectUsesModuleScripts(files, htmlPath)) return true;
  const html = getTextFile(files, htmlPath);
  if (!html) return false;
  const scriptTags = html.match(/<script\b[^>]*>/gi) ?? [];
  for (const tag of scriptTags) {
    if (/\bdata-ve-bridge\b|\bid\s*=\s*["']__ve_motion_js__["']/i.test(tag)) {
      continue;
    }
    const typeMatch = tag.match(/\btype\s*=\s*["']?([^"'\s>]+)/i);
    const type = (typeMatch?.[1] ?? "").toLowerCase();
    if (
      type &&
      type !== "text/javascript" &&
      type !== "application/javascript" &&
      type !== "module"
    ) {
      continue;
    }
    return true;
  }
  return false;
}

/**
 * Builds a self-contained preview document with local stylesheets inlined and
 * referenced project assets encoded as cached data: URLs so preview works inside
 * an opaque-origin sandboxed iframe (`sandbox="allow-scripts"` without `allow-same-origin`).
 */
export function buildProjectPreview(
  files: ProjectFiles,
  htmlPath: string,
  options?: { sessionToken?: string; parentOrigin?: string; withBridge?: boolean },
): ProjectPreview {
  const html = getTextFile(files, htmlPath);
  if (!html) {
    throw new Error("Halaman HTML aktif tidak ditemukan.");
  }
  if (!isHtmlPath(htmlPath)) {
    throw new Error("File aktif bukan halaman HTML.");
  }

  const withBridge = options?.withBridge !== false;
  const transformed = rewriteHtmlDocument(html, htmlPath, files, {
    disableModuleScripts: withBridge,
  });
  const srcDoc = withBridge
    ? buildPreviewDocument(transformed, {
        sessionToken: options?.sessionToken,
        parentOrigin: options?.parentOrigin,
      })
    : hasMotionFeatures(transformed)
      ? injectStandaloneMotionRuntime(transformed)
      : transformed;

  return { srcDoc, urls: [] };
}

export function revokePreviewUrls(urls: string[]): void {
  for (const url of urls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // URL mungkin sudah dibersihkan browser.
    }
  }
}
