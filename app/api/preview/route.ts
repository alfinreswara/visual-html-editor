import { NextRequest, NextResponse } from "next/server";
import { storePreviewBundle } from "@/lib/preview-store";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { files?: unknown };
    const result = storePreviewBundle(body?.files);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal menyiapkan preview HTTP.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
