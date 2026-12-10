import EditorShell from "@/components/editor/editor-shell";

export default async function EditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const configuredPreviewOrigin = process.env.PREVIEW_ORIGIN || "";
  return (
    <EditorShell
      projectId={id}
      configuredPreviewOrigin={configuredPreviewOrigin}
    />
  );
}
