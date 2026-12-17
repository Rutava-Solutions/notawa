export interface NoteImageAsset {
  name: string;
  mime: string;
  dataUrl: string;
}

export interface NoteDocument {
  format: "notawa-note";
  version: 1;
  markdown: string;
  images: Record<string, NoteImageAsset>;
}

export function createEmptyNoteDocument(initialMarkdown = ""): NoteDocument {
  return {
    format: "notawa-note",
    version: 1,
    markdown: initialMarkdown,
    images: {},
  };
}

export function parseNoteDocument(raw: string): NoteDocument {
  if (!raw || !raw.trim()) {
    return createEmptyNoteDocument("");
  }
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<NoteDocument>;
      if (parsed && parsed.format === "notawa-note" && typeof parsed.markdown === "string") {
        return {
          format: "notawa-note",
          version: 1,
          markdown: parsed.markdown,
          images: parsed.images && typeof parsed.images === "object" ? parsed.images : {},
        };
      }
    } catch {
      // fall back to treating raw content as plain markdown body
    }
  }
  return createEmptyNoteDocument(raw);
}

export function serializeNoteDocument(doc: NoteDocument): string {
  // Keep referenced assets so active images stay lightweight & intact
  const activeImages: Record<string, NoteImageAsset> = {};
  for (const [id, asset] of Object.entries(doc.images)) {
    if (doc.markdown.includes(`note-img://${id}`)) {
      activeImages[id] = asset;
    }
  }
  return JSON.stringify({
    format: "notawa-note",
    version: 1,
    markdown: doc.markdown,
    images: activeImages,
  });
}

export function isNoteContentEmpty(raw: string): boolean {
  const doc = parseNoteDocument(raw);
  return doc.markdown.trim().length === 0 && Object.keys(doc.images).length === 0;
}

export function extractNoteTextForTitle(raw: string): string {
  const doc = parseNoteDocument(raw);
  if (doc.markdown.trim().length > 0) {
    return doc.markdown;
  }
  const firstImg = Object.values(doc.images)[0];
  return firstImg?.name ?? "";
}

export function generateNoteAssetId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `img_${Date.now().toString(36)}_${rand}`;
}

export function fileToNoteImageAsset(file: File): Promise<NoteImageAsset> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/") && !/\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(file.name)) {
      reject(new Error(`Unsupported image file: ${file.name}`));
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      reject(new Error(`Image "${file.name}" exceeds the 25 MB limit.`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!result.startsWith("data:")) {
        reject(new Error(`Could not read image "${file.name}".`));
        return;
      }
      resolve({
        name: file.name || "image.png",
        mime: file.type || "image/png",
        dataUrl: result,
      });
    };
    reader.onerror = () => reject(new Error(`Failed reading image "${file.name}".`));
    reader.readAsDataURL(file);
  });
}
