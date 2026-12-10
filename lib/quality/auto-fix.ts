import { parseHtmlDocument } from "./parser";

export interface AutoFixResult {
  html: string;
  appliedCount: number;
  summary: string[];
}

function humanizeFilename(raw: string): string {
  const base =
    String(raw || "")
      .split(/[/?#]/)
      .filter(Boolean)
      .pop() || "";
  const cleaned = base
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/^[0-9a-f]{16,}[_-]+/i, "")
    .replace(/[-_][0-9a-f]{8,}$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned && cleaned.length >= 2 ? cleaned.slice(0, 60) : "";
}

function inferLinkLabel(el: Element): string {
  const title = (el.getAttribute("title") || "").trim();
  if (title) return title;

  const cls = (el.getAttribute("class") || "").toLowerCase();
  const href = (el.getAttribute("href") || "").trim();

  if (cls.includes("w-dropdown-toggle")) return "Menu dropdown";
  if (cls.includes("w-slider-arrow-left") || cls.includes("prev")) return "Slide sebelumnya";
  if (cls.includes("w-slider-arrow-right") || cls.includes("next")) return "Slide berikutnya";
  if (cls.includes("menu-close") || cls.includes("close")) return "Tutup menu";
  if (cls.includes("w-nav-button") || cls.includes("menu-open")) return "Buka menu";
  if (cls.includes("brand") || cls.includes("logo") || href === "index.html" || href === "/") {
    return "Beranda";
  }

  if (/^https?:\/\//i.test(href)) {
    try {
      return new URL(href).hostname.replace(/^www\./, "").split(".")[0] || "Tautan eksternal";
    } catch {
      return "Tautan";
    }
  }
  if (href && href !== "#") {
    return humanizeFilename(href) || "Tautan halaman";
  }
  return "Tautan";
}

function appendResponsiveMaxWidth(el: Element): boolean {
  const widthAttr = el.getAttribute("width");
  const styleAttr = el.getAttribute("style") || "";
  let declaredWidth = 0;

  if (widthAttr && /^\d+$/.test(widthAttr)) {
    declaredWidth = parseInt(widthAttr, 10);
  } else {
    const match = styleAttr.match(/(?:^|;)\s*width\s*:\s*(\d+)px/i);
    if (match) declaredWidth = parseInt(match[1], 10);
  }

  if (declaredWidth <= 390) return false;
  if (/max-width\s*:\s*(?:100%|none|unset)/i.test(styleAttr)) return false;

  const preservesFluidContainer =
    /(?:^|;)\s*height\s*:\s*(?:100%|100vh|100dvh)/i.test(styleAttr) ||
    /object-fit\s*:\s*(?:cover|fill|contain)/i.test(styleAttr);

  const base = styleAttr.trim().replace(/;+\s*$/, "");
  const suffix = preservesFluidContainer
    ? "max-width: 100%;"
    : "max-width: 100%; height: auto;";
  el.setAttribute("style", base ? `${base}; ${suffix}` : suffix);
  return true;
}

function collectReferencedIds(doc: Document): Set<string> {
  const refs = new Set<string>();
  const attrList = [
    "href",
    "xlink:href",
    "for",
    "aria-labelledby",
    "aria-describedby",
    "aria-controls",
    "aria-owns",
    "list",
    "form",
    "headers",
  ];
  doc.querySelectorAll("*").forEach((el) => {
    for (const attr of attrList) {
      const val = el.getAttribute(attr);
      if (!val) continue;
      if (attr === "href" || attr === "xlink:href") {
        if (val.startsWith("#") && val.length > 1) refs.add(val.slice(1));
      } else if (attr.startsWith("aria-") || attr === "headers") {
        val
          .split(/\s+/)
          .filter(Boolean)
          .forEach((token) => refs.add(token));
      } else {
        refs.add(val.trim());
      }
    }
    const style = el.getAttribute("style") || "";
    const urlMatches = style.matchAll(/url\(\s*['"]?#([^)'"\s]+)['"]?\s*\)/gi);
    for (const match of urlMatches) {
      if (match[1]) refs.add(match[1]);
    }
  });
  return refs;
}

function deduplicateHtmlIds(doc: Document): number {
  const usedIds = new Set<string>();
  const elementsWithId = Array.from(doc.querySelectorAll("[id]"));
  for (const el of elementsWithId) {
    const id = (el.getAttribute("id") || "").trim();
    if (id) usedIds.add(id);
  }

  const referencedIds = collectReferencedIds(doc);
  const seen = new Set<string>();
  let fixed = 0;

  for (const el of elementsWithId) {
    const id = (el.getAttribute("id") || "").trim();
    if (!id) continue;
    if (!seen.has(id)) {
      seen.add(id);
      continue;
    }

    const isSvgShape = /^(path|rect|circle|ellipse|line|polygon|polyline|g)$/i.test(
      el.tagName,
    );
    if (referencedIds.has(id) && !isSvgShape) {
      continue;
    }

    let suffix = 2;
    let candidate = `${id}-${suffix}`;
    while (usedIds.has(candidate)) {
      suffix += 1;
      candidate = `${id}-${suffix}`;
    }
    el.setAttribute("id", candidate);
    usedIds.add(candidate);
    seen.add(candidate);
    fixed += 1;
  }

  return fixed;
}

/**
 * Applies deterministic, non-destructive quality, accessibility, and responsive
 * fixes to an HTML document (safe to undo/redo in editor).
 */
export function autoFixHtmlDocument(html: string): AutoFixResult {
  if (typeof DOMParser === "undefined" || !html) {
    return { html, appliedCount: 0, summary: [] };
  }

  const doc = parseHtmlDocument(html);
  let appliedCount = 0;
  const summary: string[] = [];

  if (!doc.documentElement.getAttribute("lang")?.trim()) {
    doc.documentElement.setAttribute("lang", "id");
    appliedCount += 1;
    summary.push('Menambahkan lang="id" pada <html>');
  }

  if (!doc.querySelector('meta[name="viewport" i]') && doc.head) {
    const meta = doc.createElement("meta");
    meta.setAttribute("name", "viewport");
    meta.setAttribute("content", "width=device-width, initial-scale=1.0");
    doc.head.appendChild(meta);
    appliedCount += 1;
    summary.push("Menambahkan <meta name=\"viewport\">");
  }

  let responsiveFixed = 0;
  doc.querySelectorAll("img, video, canvas").forEach((el) => {
    if (appendResponsiveMaxWidth(el)) responsiveFixed += 1;
  });
  if (responsiveFixed > 0) {
    appliedCount += responsiveFixed;
    summary.push(`Menambahkan max-width: 100% pada ${responsiveFixed} gambar/media lebar tetap`);
  }

  let linksFixed = 0;
  doc.querySelectorAll("a").forEach((a) => {
    const text = a.textContent?.trim() || "";
    const hasImgAlt = Boolean(a.querySelector("img[alt]")?.getAttribute("alt")?.trim());
    const hasAria = Boolean(
      a.getAttribute("aria-label")?.trim() || a.getAttribute("aria-labelledby")?.trim(),
    );
    if (!text && !hasImgAlt && !hasAria) {
      a.setAttribute("aria-label", inferLinkLabel(a));
      linksFixed += 1;
    }
  });
  if (linksFixed > 0) {
    appliedCount += linksFixed;
    summary.push(`Memberi aria-label pada ${linksFixed} tautan ikon kosong`);
  }

  let buttonsFixed = 0;
  doc.querySelectorAll("button").forEach((btn) => {
    const text = btn.textContent?.trim() || "";
    const hasAria = Boolean(
      btn.getAttribute("aria-label")?.trim() ||
        btn.getAttribute("aria-labelledby")?.trim() ||
        btn.getAttribute("title")?.trim(),
    );
    const hasImgAlt = Boolean(
      btn.querySelector("img[alt]")?.getAttribute("alt")?.trim() ||
        btn.querySelector("svg[aria-label]") ||
        btn.querySelector("svg title"),
    );
    if (!text && !hasAria && !hasImgAlt) {
      const cls = (btn.getAttribute("class") || "").toLowerCase();
      btn.setAttribute(
        "aria-label",
        cls.includes("close") ? "Tutup" : cls.includes("menu") ? "Buka menu" : "Tombol",
      );
      buttonsFixed += 1;
    }
  });
  if (buttonsFixed > 0) {
    appliedCount += buttonsFixed;
    summary.push(`Memberi aria-label pada ${buttonsFixed} tombol ikon kosong`);
  }

  let altsFixed = 0;
  doc.querySelectorAll("img").forEach((img) => {
    const role = (img.getAttribute("role") || "").toLowerCase().trim();
    const ariaHidden = (img.getAttribute("aria-hidden") || "").toLowerCase().trim();
    if (role === "presentation" || role === "none" || ariaHidden === "true") return;
    const alt = img.getAttribute("alt");
    if (alt !== null && alt.trim() !== "") return;
    const src = img.getAttribute("src") || "";
    const derived = humanizeFilename(src);
    img.setAttribute("alt", derived || "Gambar halaman");
    altsFixed += 1;
  });
  if (altsFixed > 0) {
    appliedCount += altsFixed;
    summary.push(`Melengkapi teks alt pada ${altsFixed} gambar`);
  }

  const duplicateIdsFixed = deduplicateHtmlIds(doc);
  if (duplicateIdsFixed > 0) {
    appliedCount += duplicateIdsFixed;
    summary.push(`Menjadikan ${duplicateIdsFixed} atribut ID duplikat menjadi unik`);
  }

  if (appliedCount === 0 && html.trim().toLowerCase().startsWith("<!doctype html>")) {
    return { html, appliedCount: 0, summary: [] };
  }

  return {
    html: `<!DOCTYPE html>\n${doc.documentElement.outerHTML}`,
    appliedCount,
    summary,
  };
}
