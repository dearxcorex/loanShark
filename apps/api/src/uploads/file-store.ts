import { mkdir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { UPLOAD_MIME, type UploadExt } from "@loanshark/shared";

/** Stored names are random hex plus a sniffed extension, so a name from the database can never walk out of `dir`. */
const STORED_NAME = new RegExp(`^[0-9a-f]{32}\\.(${Object.keys(UPLOAD_MIME).join("|")})$`);

/**
 * Uploaded files on disk, in a private directory outside anything served statically. Files get random names and are
 * only ever read back through an authenticated route that checks who may see them.
 */
export function fileStore(dir: string) {

  const pathOf = (name: string) => {
    if (!STORED_NAME.test(name)) throw new Error(`not a stored file name: ${name}`);
    return join(dir, name);
  };

  return {
    /** Writes the bytes under a new random name and returns that name (what goes in the database). */
    async save(bytes: Uint8Array, ext: UploadExt): Promise<string> {
      const name = `${Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("hex")}.${ext}`;
      await mkdir(dir, { recursive: true, mode: 0o700 });
      await Bun.write(pathOf(name), bytes);
      return name;
    },

    /** The stored file and its content type, or null if it is missing. */
    async open(name: string) {
      const file = Bun.file(pathOf(name));
      if (!(await file.exists())) return null;
      return { file, mime: UPLOAD_MIME[name.split(".").pop() as UploadExt] };
    },

    /** Deletes a stored file; a file that is already gone is fine. */
    async remove(name: string) {
      await unlink(pathOf(name)).catch((e: NodeJS.ErrnoException) => {
        if (e.code !== "ENOENT") throw e;
      });
    },
  };
}

export type FileStore = ReturnType<typeof fileStore>;
