import JSZip from "jszip";
import { getExportHtml } from "@/lib/html";
import {
  MOTION_BASE_CSS,
  MOTION_RUNTIME_SCRIPT,
  hasMotionFeatures,
} from "@/lib/motion-runtime";
import { isHtmlPath, type ProjectFiles } from "@/lib/project-files";
import { cleanProjectName, slugify, type Project, type ProjectSource } from "@/lib/projects";

function pickUniqueAssetPath(files: ProjectFiles, preferred: string): string {
  if (!files[preferred]) return preferred;
  const dot = preferred.lastIndexOf(".");
  const base = dot >= 0 ? preferred.slice(0, dot) : preferred;
  const ext = dot >= 0 ? preferred.slice(dot) : "";
  let idx = 1;
  while (files[`${base}-${idx}${ext}`]) idx += 1;
  return `${base}-${idx}${ext}`;
}

function relativeAssetHref(fromHtmlPath: string, assetPath: string): string {
  const parts = fromHtmlPath.split("/").filter(Boolean);
  const depth = Math.max(0, parts.length - 1);
  return depth > 0 ? `${"../".repeat(depth)}${assetPath}` : assetPath;
}

function injectExportMotionAssets(
  html: string,
  cssHref: string,
  jsHref: string,
): string {
  let out = html;
  const linkTag = `<link rel="stylesheet" href="${cssHref}" />`;
  const scriptTag = `<script src="${jsHref}" defer></script>`;
  if (/<\/head>/i.test(out)) {
    out = out.replace(/<\/head>/i, `  ${linkTag}\n</head>`);
  } else {
    out = `${linkTag}\n${out}`;
  }
  if (/<\/body>/i.test(out)) {
    out = out.replace(/<\/body>/i, `  ${scriptTag}\n</body>`);
  } else {
    out = `${out}\n${scriptTag}`;
  }
  return out;
}

export interface ProjectZipResult {
  blob: Blob;
  filename: string;
  entries: string[];
}

/**
 * Builds a standalone ZIP with the original project paths. A project that was
 * created from a single template keeps the old slug-based export name; ZIP and
 * HTML uploads keep their original file paths.
 */
export async function createProjectZip(
  projectName: string,
  files: ProjectFiles,
  source: ProjectSource | undefined,
): Promise<ProjectZipResult> {
  const paths = Object.keys(files).sort((a, b) => a.localeCompare(b));
  if (paths.length === 0) throw new Error("Project tidak memiliki file.");

  const singleFile = paths.length === 1;
  const singleTemplate =
    singleFile &&
    (source === "template" || source === undefined) &&
    isHtmlPath(paths[0]);

  const filename = slugify(cleanProjectName(projectName));
  // Using statically imported JSZip
  const zip = new JSZip();
  const entries: string[] = [];

  const htmlContents = new Map<string, string>();
  let anyMotionHtml = false;
  for (const path of paths) {
    const file = files[path];
    if (file.kind === "text" && isHtmlPath(path)) {
      const exportedHtml = getExportHtml(file.content);
      htmlContents.set(path, exportedHtml);
      if (hasMotionFeatures(exportedHtml)) {
        anyMotionHtml = true;
      }
    }
  }

  const motionCssPath = anyMotionHtml
    ? pickUniqueAssetPath(files, "assets/motion.css")
    : "";
  const motionJsPath = anyMotionHtml
    ? pickUniqueAssetPath(files, "assets/motion.js")
    : "";

  for (const path of paths) {
    const file = files[path];
    const exportPath = singleTemplate ? `${filename}.html` : path;
    entries.push(exportPath);

    if (file.kind === "binary") {
      zip.file(exportPath, file.content, { base64: true });
      continue;
    }

    let content = htmlContents.get(path) ?? file.content;
    if (isHtmlPath(path) && anyMotionHtml && hasMotionFeatures(content)) {
      content = injectExportMotionAssets(
        content,
        relativeAssetHref(exportPath, motionCssPath),
        relativeAssetHref(exportPath, motionJsPath),
      );
    }
    zip.file(exportPath, content);
  }

  if (anyMotionHtml) {
    zip.file(motionCssPath, MOTION_BASE_CSS);
    zip.file(motionJsPath, MOTION_RUNTIME_SCRIPT);
    entries.push(motionCssPath, motionJsPath);
  }

  const blob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  return { blob, filename: `${filename}.zip`, entries };
}

export async function createProjectBackupZip(
  project: Project,
  files: ProjectFiles,
): Promise<ProjectZipResult> {
  const paths = Object.keys(files).sort((a, b) => a.localeCompare(b));
  if (paths.length === 0) throw new Error("Project tidak memiliki file.");

  const filename = `${slugify(cleanProjectName(project.name))}-cadangan`;
  // Using statically imported JSZip
  const zip = new JSZip();
  const entries: string[] = [];

  for (const path of paths) {
    const file = files[path];
    entries.push(path);
    if (file.kind === "binary") {
      zip.file(path, file.content, { base64: true });
    } else {
      zip.file(path, file.content);
    }
  }

  // Attach Kanvas Editor Backup Metadata
  const metadata = {
    id: project.id,
    name: project.name,
    createdAt: project.createdAt,
    updatedAt: Date.now(),
    entry: project.entry,
    activePath: project.activePath,
    versions: project.versions || [],
    pageOrder: project.pageOrder || [],
    globalTheme: project.globalTheme,
    savedSections: project.savedSections || [],
  };
  zip.file(".kanvas/project.json", JSON.stringify(metadata, null, 2));
  entries.push(".kanvas/project.json");

  const blob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  return { blob, filename: `${filename}.zip`, entries };
}
