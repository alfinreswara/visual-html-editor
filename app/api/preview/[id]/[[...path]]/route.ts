import { NextRequest, NextResponse } from "next/server";
import { isHtmlPath } from "@/lib/project-files";
import { getPreviewFile } from "@/lib/preview-store";
import { MOTION_BASE_CSS, MOTION_RUNTIME_SCRIPT, hasMotionFeatures } from "@/lib/motion-runtime";

export const runtime = "nodejs";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
};

function preparePreviewHtml(html: string): string {
  // Strip restrictive CSP meta directives from cloned sites so local preview & sandboxed iframe work
  let output = html.replace(
    /<meta[^>]+http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi,
    "",
  );
  if (hasMotionFeatures(output) && !output.includes("__ve_motion_css__")) {
    const motionStyle = `<style id="__ve_motion_css__">${MOTION_BASE_CSS}</style>`;
    const motionScript = `<script id="__ve_motion_js__">${MOTION_RUNTIME_SCRIPT}</script>`;
    if (/<\/head>/i.test(output)) {
      output = output.replace(/<\/head>/i, `${motionStyle}\n</head>`);
    } else {
      output = `${motionStyle}\n${output}`;
    }
    if (/<\/body>/i.test(output)) {
      output = output.replace(/<\/body>/i, `${motionScript}\n</body>`);
    } else {
      output = `${output}\n${motionScript}`;
    }
  }
  return output;
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string; path?: string[] }> },
) {
  const { id, path } = await context.params;
  const resolved = getPreviewFile(id, path);
  if (!resolved) {
    return NextResponse.json(
      { error: "Preview tidak ditemukan atau sudah kedaluwarsa." },
      { status: 404, headers: CORS_HEADERS },
    );
  }

  const { path: filePath, file } = resolved;
  if (file.kind === "binary") {
    const buffer = Buffer.from(file.content, "base64");
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": file.mime || "application/octet-stream",
      },
    });
  }

  const body = isHtmlPath(filePath) ? preparePreviewHtml(file.content) : file.content;
  const securityHeaders: Record<string, string> = isHtmlPath(filePath)
    ? {
        "Content-Security-Policy":
          "sandbox allow-scripts allow-forms allow-modals; default-src 'self' 'unsafe-inline' data: blob:; object-src 'none';",
        "Referrer-Policy": "no-referrer",
      }
    : {};
  return new NextResponse(body, {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      ...securityHeaders,
      "Content-Type": file.mime || "text/plain;charset=utf-8",
    },
  });
}
