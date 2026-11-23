export function isStudioServiceDraft(metadata: unknown): boolean {
  return (
    !!metadata &&
    typeof metadata === "object" &&
    !Array.isArray(metadata) &&
    "studioDraft" in metadata &&
    metadata.studioDraft === true
  );
}
