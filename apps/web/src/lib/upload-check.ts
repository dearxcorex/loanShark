import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB, sniffUploadType } from "@loanshark/shared";
import { t } from "@/strings";

/**
 * The same checks the server makes on an upload (slip or QR), so a wrong file is caught before it is sent:
 * size, then type by content. Returns the message to show, or null if the file is fine.
 */
export async function checkUploadFile(file: File): Promise<string | null> {
  if (file.size > MAX_UPLOAD_BYTES) return t.errors.file_too_large(MAX_UPLOAD_MB);
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  return sniffUploadType(head) ? null : t.errors.invalid_file_type;
}
