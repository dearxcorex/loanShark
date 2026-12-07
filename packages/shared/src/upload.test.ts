import { describe, expect, test } from "bun:test";
import { MAX_UPLOAD_BYTES, sniffUploadType, uploadError } from "./upload.ts";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

const JPEG = bytes([0xff, 0xd8, 0xff, 0xe0, 0, 0x10], "JFIF");
const PNG = bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d], "IHDR");
const WEBP = bytes("RIFF", [0x24, 0, 0, 0], "WEBPVP8 ");
const PDF = bytes("%PDF-1.7\n");

describe("sniffUploadType", () => {
  test("recognises JPEG, PNG, WebP and PDF by their leading bytes", () => {
    expect(sniffUploadType(JPEG)).toEqual({ ext: "jpg", mime: "image/jpeg" });
    expect(sniffUploadType(PNG)).toEqual({ ext: "png", mime: "image/png" });
    expect(sniffUploadType(WEBP)).toEqual({ ext: "webp", mime: "image/webp" });
    expect(sniffUploadType(PDF)).toEqual({ ext: "pdf", mime: "application/pdf" });
  });

  test("rejects anything else, whatever it is called", () => {
    expect(sniffUploadType(bytes("GIF89a"))).toBeNull();
    expect(sniffUploadType(bytes("<html><script>"))).toBeNull();
    expect(sniffUploadType(bytes("RIFF", [0, 0, 0, 0], "WAVEfmt "))).toBeNull();
    expect(sniffUploadType(bytes([0xff, 0xd8]))).toBeNull();
    expect(sniffUploadType(new Uint8Array())).toBeNull();
  });
});

describe("uploadError", () => {
  test("accepts an allowed type up to 5 MB", () => {
    const max = new Uint8Array(MAX_UPLOAD_BYTES);
    max.set(PNG);
    expect(MAX_UPLOAD_BYTES).toBe(5 * 1024 * 1024);
    expect(uploadError(max)).toBeNull();
  });

  test("rejects an empty or oversized file, or an unknown type", () => {
    const tooBig = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    tooBig.set(PNG);
    expect(uploadError(new Uint8Array())).toBe("invalid_file_type");
    expect(uploadError(tooBig)).toBe("file_too_large");
    expect(uploadError(bytes("GIF89a"))).toBe("invalid_file_type");
  });
});
