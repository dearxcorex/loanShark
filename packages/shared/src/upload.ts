/** Largest slip (or QR image) accepted: 5 MB. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Every accepted upload type: file extension → MIME type. The one place to add a type (plus its sniff below). */
export const UPLOAD_MIME = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
} as const;

export type UploadExt = keyof typeof UPLOAD_MIME;
export type UploadType = { ext: UploadExt; mime: (typeof UPLOAD_MIME)[UploadExt] };

/** What the file picker should offer. The server still checks the bytes. */
export const UPLOAD_ACCEPT = Object.values(UPLOAD_MIME).join(",");

/** `MAX_UPLOAD_BYTES` in whole MB, for messages. */
export const MAX_UPLOAD_MB = MAX_UPLOAD_BYTES / (1024 * 1024);

const typeOf = (ext: UploadExt): UploadType => ({ ext, mime: UPLOAD_MIME[ext] });

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  bytes.length >= offset + signature.length && signature.every((b, i) => bytes[offset + i] === b);

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/**
 * The file's type from its leading bytes (magic numbers), never its name or claimed MIME type.
 * Only JPEG, PNG, WebP and PDF are recognised; anything else is null.
 */
export function sniffUploadType(bytes: Uint8Array): UploadType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return typeOf("jpg");
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return typeOf("png");
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return typeOf("webp");
  if (startsWith(bytes, ascii("%PDF-"))) return typeOf("pdf");
  return null;
}

export type UploadErrorCode = "invalid_file_type" | "file_too_large";

/** Why an upload is not accepted, or null if it is an allowed type within `MAX_UPLOAD_BYTES`. */
export function uploadError(bytes: Uint8Array): UploadErrorCode | null {
  if (bytes.length > MAX_UPLOAD_BYTES) return "file_too_large";
  return sniffUploadType(bytes) ? null : "invalid_file_type";
}
