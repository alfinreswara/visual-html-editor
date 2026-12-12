import type { ProjectFiles, ResolvedReference } from "@/lib/project-files";

function isHtmlPathLocal(path: string): boolean {
  return /\.(?:html?)$/i.test(path);
}

function isJsAssetPath(path: string): boolean {
  return /\.(?:js|mjs|cjs|jsx)$/i.test(path);
}

interface FramerAppearTransition {
  duration?: number;
  delay?: number;
}

interface FramerAppearVariant {
  initial?: {
    x?: number;
    y?: number;
    scale?: number;
    rotate?: number;
    opacity?: number;
  };
  animate?: {
    transition?: FramerAppearTransition;
  };
}

type FramerAppearMap = Record<string, Record<string, FramerAppearVariant>>;

const WIDGET_OR_NAV_SELECTOR =
  "html, body, header, nav, .w-nav, .w-dropdown, .w-slider, .w-slide, .w-tab-pane, .w-nav-overlay";

export function unwrapSingleRootDirectory(files: ProjectFiles): ProjectFiles {
  const paths = Object.keys(files);
  if (paths.length === 0) return files;

  const hasRootHtml = paths.some(
    (path) => !path.includes("/") && isHtmlPathLocal(path),
  );
  if (hasRootHtml) return files;

  const firstSlash = paths[0]?.indexOf("/") ?? -1;
  if (firstSlash <= 0) return files;
  const rootPrefix = paths[0].slice(0, firstSlash + 1);

  if (!paths.every((path) => path.startsWith(rootPrefix))) {
    return files;
  }

  const hasInnerHtml = paths.some((path) =>
    isHtmlPathLocal(path.slice(rootPrefix.length)),
  );
  if (!hasInnerHtml) return files;

  const unwrapped: ProjectFiles = {};
  for (const path of paths) {
    const nextPath = path.slice(rootPrefix.length);
    if (nextPath) {
      unwrapped[nextPath] = files[path];
    }
  }
  return unwrapped;
}

export function isFramerUncageHtml(html: string): boolean {
  return (
    /data-framer-hydrate-v2\b/i.test(html) ||
    /<script[^>]*\bdata-uncage-runtime\b/i.test(html) ||
    (/<script[^>]*\bdata-framer-bundle\b/i.test(html) &&
      /__framer__appearAnimationsContent/i.test(html))
  );
}

function parseAppearMap(doc: Document): FramerAppearMap {
  const el = doc.getElementById("__framer__appearAnimationsContent");
  if (!el?.textContent) return {};
  try {
    const parsed = JSON.parse(el.textContent) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as FramerAppearMap;
    }
  } catch {
    // Ignore malformed appear JSON
  }
  return {};
}

function classifyPresetFromAppear(
  variant: FramerAppearVariant | undefined,
): string {
  const init = variant?.initial;
  if (!init) return "fade-in";
  if (typeof init.scale === "number" && init.scale < 0.96) return "spring-scale";
  if (typeof init.y === "number" && init.y > 8) return "spring-up";
  if (typeof init.y === "number" && init.y < -8) return "spring-down";
  if (typeof init.x === "number" && init.x > 8) return "slide-left";
  if (typeof init.x === "number" && init.x < -8) return "slide-right";
  return "fade-in";
}

function buildSpringMetadata(variant: FramerAppearVariant | undefined): string | null {
  const init = variant?.initial;
  if (!init) return null;
  const payload: Record<string, number> = {};
  if (typeof init.x === "number" && init.x !== 0) payload.x = Math.round(init.x);
  if (typeof init.y === "number" && init.y !== 0) payload.y = Math.round(init.y);
  if (typeof init.scale === "number" && init.scale !== 1) payload.scale = Number(init.scale.toFixed(3));
  if (typeof init.rotate === "number" && init.rotate !== 0) payload.rotate = Math.round(init.rotate);
  if (typeof init.opacity === "number") payload.opacity = Number(init.opacity.toFixed(3));
  return Object.keys(payload).length > 0 ? JSON.stringify(payload) : null;
}

function classifyPresetFromStyle(styleAttr: string, transformStr: string): string {
  if (/blur\(/i.test(styleAttr)) {
    return "blur-in";
  }
  const hasPerspective = /perspective\(/i.test(transformStr);
  if (!transformStr || transformStr === "none" || transformStr.includes("%")) {
    return "fade-in";
  }
  const scaleMatch = transformStr.match(/scale(?:3d)?\(\s*([0-9.]+)/i);
  if (scaleMatch && parseFloat(scaleMatch[1]) < 0.96) {
    return hasPerspective ? "spring-scale" : "scale-in";
  }
  const tyMatch = transformStr.match(/translateY\(\s*(-?[0-9.]+)px/i);
  if (tyMatch) {
    const ty = parseFloat(tyMatch[1]);
    if (ty > 8) return hasPerspective ? "spring-up" : "fade-up";
    if (ty < -8) return hasPerspective ? "spring-down" : "fade-down";
  }
  const txMatch = transformStr.match(/translateX\(\s*(-?[0-9.]+)px/i);
  if (txMatch) {
    const tx = parseFloat(txMatch[1]);
    if (tx > 8) return "slide-left";
    if (tx < -8) return "slide-right";
  }
  const t3dMatch = transformStr.match(
    /translate3d\(\s*(-?[0-9.]+)px\s*,\s*(-?[0-9.]+)px/i,
  );
  if (t3dMatch) {
    const tx = parseFloat(t3dMatch[1]);
    const ty = parseFloat(t3dMatch[2]);
    if (ty > 8) return hasPerspective ? "spring-up" : "fade-up";
    if (ty < -8) return hasPerspective ? "spring-down" : "fade-down";
    if (tx > 8) return "slide-left";
    if (tx < -8) return "slide-right";
  }
  return "fade-in";
}

function detectAndTagFramerMarquees(doc: Document): void {
  doc.querySelectorAll("ul").forEach((ul) => {
    if (ul.getAttribute("data-motion")) return;
    const ulStyle = ul.getAttribute("style") || "";
    if (!/display\s*:\s*flex/i.test(ulStyle) || !/flex-direction\s*:\s*row/i.test(ulStyle)) {
      return;
    }
    const items = Array.from(ul.children).filter(
      (child) => child.tagName.toLowerCase() === "li",
    );
    if (items.length < 2) return;
    const hasHiddenClones = items.some(
      (li) => (li.getAttribute("aria-hidden") || "").toLowerCase() === "true",
    );
    const parentStyle = ul.parentElement?.getAttribute("style") || "";
    const hasMaskedTrack =
      /overflow\s*:\s*hidden/i.test(parentStyle) &&
      (/mask-image/i.test(parentStyle) || hasHiddenClones);
    if (!hasHiddenClones && !hasMaskedTrack) return;

    ul.setAttribute("data-motion", "marquee");
    ul.setAttribute("data-motion-trigger", "load");
    ul.setAttribute("data-motion-duration", items.length >= 6 ? "32000" : "24000");
    ul.setAttribute("data-motion-easing", "linear");
  });
}

function isDecorativeHiddenElement(el: Element): boolean {
  if ((el.getAttribute("aria-hidden") || "").toLowerCase() === "true") {
    return true;
  }
  const framerName = (el.getAttribute("data-framer-name") || "").toLowerCase();
  if (
    framerName === "underline" ||
    framerName === "indicator" ||
    framerName === "cursor" ||
    framerName.includes("hover")
  ) {
    return true;
  }
  const styleAttr = el.getAttribute("style") || "";
  if (
    /(?:^|;)\s*width\s*:\s*1px\b/i.test(styleAttr) &&
    /(?:^|;)\s*height\s*:\s*1px\b/i.test(styleAttr)
  ) {
    return true;
  }
  if (el.closest("nav, a") && !/will-change\s*:\s*transform/i.test(styleAttr)) {
    return true;
  }
  return false;
}

function clearOffsetTransform(el: HTMLElement): void {
  const transform = el.style.transform || "";
  if (!transform || transform.includes("%")) return;
  el.style.removeProperty("transform");
}

function shouldStripFramerScript(el: Element): boolean {
  if (
    el.hasAttribute("data-uncage-runtime") ||
    el.hasAttribute("data-framer-bundle") ||
    el.hasAttribute("data-framer-appear-animation") ||
    el.hasAttribute("data-framer-page-script") ||
    el.hasAttribute("data-fid")
  ) {
    return true;
  }
  const id = el.getAttribute("id") || "";
  if (
    id === "__framer__appearAnimationsContent" ||
    id === "__framer__breakpoints"
  ) {
    return true;
  }
  const src = el.getAttribute("src") || "";
  if (
    src &&
    (/framer\.com\/edit\/init\.mjs/i.test(src) ||
      /assets\/js\/(?:script_main|framer|motion|react|rolldown-runtime|shared-lib)/i.test(
        src,
      ))
  ) {
    return true;
  }
  const code = el.textContent || "";
  if (
    code.includes("__UNCAGE_RUNTIME_LOADED") ||
    code.includes("__framer_force_showing_editorbar_since") ||
    code.includes("framer_variant") ||
    code.includes("var animator=(") ||
    code.includes("this.dataset.hydrated") ||
    code.includes('NODE_ENV:"production"') ||
    code.includes("Date.prototype.toLocaleString")
  ) {
    return true;
  }
  return false;
}

function normalizeFramerHtmlDocument(rawHtml: string): string {
  if (typeof DOMParser === "undefined" || !rawHtml) return rawHtml;

  const doc = new DOMParser().parseFromString(rawHtml, "text/html");
  const appearMap = parseAppearMap(doc);

  doc.querySelectorAll("[data-framer-hydrate-v2]").forEach((el) => {
    el.removeAttribute("data-framer-hydrate-v2");
  });

  doc.querySelectorAll('link[rel="modulepreload"]').forEach((el) => {
    el.remove();
  });

  doc
    .querySelectorAll('iframe[src*="framer.com/edit"], #__framer-editorbar-container')
    .forEach((el) => {
      el.remove();
    });

  doc.querySelectorAll("script").forEach((el) => {
    if (shouldStripFramerScript(el)) {
      el.remove();
    }
  });

  // Reveal Framer appear elements and scroll-reveal containers, converting them into native data-motion
  doc.querySelectorAll("*").forEach((el) => {
    const htmlEl = el as HTMLElement;
    const appearId = el.getAttribute("data-framer-appear-id");
    const opStr = htmlEl.style?.opacity ?? "";
    const opNum = opStr !== "" ? parseFloat(opStr) : NaN;
    const isHiddenOpacity = Number.isFinite(opNum) && opNum <= 0.05;

    if (!appearId && !isHiddenOpacity) return;
    if (isDecorativeHiddenElement(el)) return;

    const isWidgetOrNav = el.matches(WIDGET_OR_NAV_SELECTOR);
    const hasOwnMotion = Boolean(el.getAttribute("data-motion"));
    const insideMotion = Boolean(el.parentElement?.closest("[data-motion]"));

    if (appearId) {
      const variants = appearMap[appearId];
      const variant = variants?.default || (variants ? Object.values(variants)[0] : undefined);
      const preset = classifyPresetFromAppear(variant);
      const durSec = variant?.animate?.transition?.duration;
      const delaySec = variant?.animate?.transition?.delay;
      const durMs =
        typeof durSec === "number" && Number.isFinite(durSec) && durSec > 0
          ? Math.min(2500, Math.max(200, Math.round(durSec * 1000)))
          : 600;
      const delayMs =
        typeof delaySec === "number" && Number.isFinite(delaySec) && delaySec > 0
          ? Math.min(1500, Math.round(delaySec * 1000))
          : 0;

      if (!isWidgetOrNav && !hasOwnMotion && !insideMotion) {
        el.setAttribute("data-motion", preset);
        el.setAttribute("data-motion-trigger", "load");
        el.setAttribute("data-motion-duration", String(durMs));
        if (preset.startsWith("spring-")) {
          el.setAttribute("data-motion-easing", "cubic-bezier(0.22, 1.28, 0.36, 1)");
        }
        const springMeta = buildSpringMetadata(variant);
        if (springMeta) {
          el.setAttribute("data-motion-spring", springMeta);
        }
        if (delayMs > 0) {
          el.setAttribute("data-motion-delay", String(delayMs));
        }
      }
      htmlEl.style.opacity = "1";
      clearOffsetTransform(htmlEl);
      return;
    }

    if (isHiddenOpacity) {
      const styleAttr = el.getAttribute("style") || "";
      const hasTransform = Boolean(htmlEl.style.transform);
      const hasWillChange = /will-change\s*:\s*transform/i.test(styleAttr);
      const hasBlur = /filter\s*:\s*blur/i.test(styleAttr);
      const hasChildren = el.children.length > 0;

      if (!hasTransform && !hasWillChange && !hasBlur && !hasChildren) return;

      if (!isWidgetOrNav && !hasOwnMotion && !insideMotion) {
        const preset = classifyPresetFromStyle(styleAttr, htmlEl.style.transform || "");
        el.setAttribute("data-motion", preset);
        el.setAttribute("data-motion-trigger", "scroll");
        el.setAttribute(
          "data-motion-duration",
          preset.startsWith("spring-") ? "750" : "650",
        );
        if (preset.startsWith("spring-")) {
          el.setAttribute("data-motion-easing", "cubic-bezier(0.22, 1.28, 0.36, 1)");
        }
      }
      htmlEl.style.opacity = "1";
      if (hasBlur) htmlEl.style.removeProperty("filter");
      clearOffsetTransform(htmlEl);
    }
  });

  detectAndTagFramerMarquees(doc);

  const doctype = doc.doctype
    ? new XMLSerializer().serializeToString(doc.doctype)
    : "<!DOCTYPE html>";
  return `${doctype}\n${doc.documentElement.outerHTML}`;
}

function collectReferencedScriptPaths(
  files: ProjectFiles,
  resolveRef: (fromPath: string, ref: string) => ResolvedReference | null,
): Set<string> {
  const referenced = new Set<string>();
  if (typeof DOMParser === "undefined") return referenced;

  for (const [path, file] of Object.entries(files)) {
    if (!isHtmlPathLocal(path) || file.kind !== "text") continue;
    const doc = new DOMParser().parseFromString(file.content, "text/html");
    doc.querySelectorAll("script[src]").forEach((el) => {
      const src = el.getAttribute("src");
      if (!src) return;
      const resolved = resolveRef(path, src);
      if (resolved) referenced.add(resolved.path);
    });
  }
  return referenced;
}

/**
 * Normalizes imported ZIP files (unwrapping single root folders like `site-uncage/`,
 * and converting Framer/uncage hydrated exports into cleanly editable HTML with native `data-motion`).
 */
export function normalizeImportedProjectFiles(
  rawFiles: ProjectFiles,
  resolveRef: (fromPath: string, ref: string) => ResolvedReference | null,
): {
  files: ProjectFiles;
  normalizedUncageFramer: boolean;
} {
  const files = unwrapSingleRootDirectory(rawFiles);
  const htmlEntries = Object.entries(files).filter(
    ([path, file]) => isHtmlPathLocal(path) && file.kind === "text",
  );

  const isFramerUncage = htmlEntries.some(([, file]) =>
    isFramerUncageHtml(file.content),
  );
  if (!isFramerUncage) {
    return { files, normalizedUncageFramer: false };
  }

  const nextFiles: ProjectFiles = { ...files };
  for (const [path, file] of htmlEntries) {
    nextFiles[path] = {
      ...file,
      content: normalizeFramerHtmlDocument(file.content),
    };
  }

  // Prune unreferenced Framer JS/WASM bundle chunks while leaving any custom referenced scripts intact
  const referencedScripts = collectReferencedScriptPaths(nextFiles, resolveRef);
  for (const path of Object.keys(nextFiles)) {
    const isUncageBundleChunk =
      /^assets\/js\//i.test(path) || /^assets\/wasm\//i.test(path);
    if (
      isUncageBundleChunk &&
      (isJsAssetPath(path) || path.toLowerCase().endsWith(".wasm")) &&
      !referencedScripts.has(path)
    ) {
      delete nextFiles[path];
    }
  }

  return { files: nextFiles, normalizedUncageFramer: true };
}

/**
 * Synchronizes visual/code edits made on a normalized HTML document back into
 * the original raw runtime HTML so Framer/Uncage scripts, modulepreloads, and
 * hydration markers remain intact for Run/Viewing mode and ZIP export.
 */
export function syncEditsToRawHtml(rawHtml: string, editedHtml: string): string {
  if (typeof DOMParser === "undefined" || !rawHtml || !editedHtml) {
    return editedHtml || rawHtml;
  }
  const hasRawScripts = /<script\b/i.test(rawHtml);
  if (!isFramerUncageHtml(rawHtml) && !hasRawScripts) {
    return editedHtml;
  }

  const rawDoc = new DOMParser().parseFromString(rawHtml, "text/html");
  const editedDoc = new DOMParser().parseFromString(editedHtml, "text/html");

  const isFramer = isFramerUncageHtml(rawHtml);
  const keepScript = (el: Element): boolean =>
    isFramer ? shouldStripFramerScript(el) : true;

  const rawHeadScripts = Array.from(rawDoc.head.querySelectorAll("script")).filter(keepScript);
  const rawModulePreloads = Array.from(
    rawDoc.head.querySelectorAll('link[rel="modulepreload"]'),
  );
  const rawBodyScripts = Array.from(rawDoc.body.querySelectorAll("script")).filter(keepScript);

  // Preserve root data-wf-* attributes (Webflow IX2) and data-framer-hydrate-v2
  for (const attr of Array.from(rawDoc.documentElement.attributes)) {
    if (/^data-(?:wf-|framer-)/i.test(attr.name) && !editedDoc.documentElement.hasAttribute(attr.name)) {
      editedDoc.documentElement.setAttribute(attr.name, attr.value);
    }
  }
  const hydrateAttrs = new Map<string, string>();
  rawDoc.querySelectorAll("[data-framer-hydrate-v2]").forEach((el) => {
    const id = el.getAttribute("id");
    if (id) {
      hydrateAttrs.set(id, el.getAttribute("data-framer-hydrate-v2") ?? "");
    }
  });

  // Sync head: keep edited head's styles/meta/title, then re-attach raw runtime scripts & modulepreloads
  rawModulePreloads.forEach((link) => {
    const href = link.getAttribute("href");
    if (
      href &&
      !editedDoc.head.querySelector(`link[rel="modulepreload"][href="${href.replace(/"/g, '\\"')}"]`)
    ) {
      editedDoc.head.appendChild(editedDoc.importNode(link, true));
    }
  });
  rawHeadScripts.forEach((script) => {
    const src = script.getAttribute("src");
    if (src && editedDoc.head.querySelector(`script[src="${src.replace(/"/g, '\\"')}"]`)) {
      return;
    }
    editedDoc.head.appendChild(editedDoc.importNode(script, true));
  });

  // Sync body: restore hydration attributes and re-attach raw runtime scripts
  hydrateAttrs.forEach((val, id) => {
    const target = editedDoc.getElementById(id);
    if (target && !target.hasAttribute("data-framer-hydrate-v2")) {
      target.setAttribute("data-framer-hydrate-v2", val);
    }
  });
  rawBodyScripts.forEach((script) => {
    const src = script.getAttribute("src");
    if (src && editedDoc.body.querySelector(`script[src="${src.replace(/"/g, '\\"')}"]`)) {
      return;
    }
    editedDoc.body.appendChild(editedDoc.importNode(script, true));
  });

  const doctype = editedDoc.doctype
    ? new XMLSerializer().serializeToString(editedDoc.doctype)
    : rawDoc.doctype
      ? new XMLSerializer().serializeToString(rawDoc.doctype)
      : "<!DOCTYPE html>";
  return `${doctype}\n${editedDoc.documentElement.outerHTML}`;
}
