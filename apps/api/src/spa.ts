import { Elysia, NotFoundError } from "elysia";
import { extname, join, resolve, sep } from "node:path";

type SpaOptions = {
  /** Directory of the built web app. Without it (dev, tests) nothing is registered — Vite serves the web app. */
  webDist: string | undefined;
  /** Path prefix that must never fall back to index.html (the API). */
  excludePrefix: string;
};

/**
 * Serves the built SPA: real files as-is, and any other extension-less path
 * as `index.html` so client-side routes survive a reload.
 */
export function spa({ webDist, excludePrefix }: SpaOptions) {
  const plugin = new Elysia({ name: "spa" });
  if (!webDist) return plugin;

  const root = resolve(webDist);
  const indexHtml = join(root, "index.html");

  const serve = async (rawPath: string) => {
    const path = safeDecode(rawPath);
    if (path === undefined) throw new NotFoundError();
    if (path === excludePrefix || path.startsWith(`${excludePrefix}/`)) throw new NotFoundError();

    const filePath = resolve(root, `.${path}`);
    if (filePath.startsWith(root + sep)) {
      const file = Bun.file(filePath);
      if (await file.exists()) return file;
    }
    // Missing assets should 404, not silently become HTML.
    if (extname(path)) throw new NotFoundError();
    return Bun.file(indexHtml);
  };

  return plugin.get("/", () => Bun.file(indexHtml)).get("/*", ({ path }) => serve(path));
}

function safeDecode(path: string): string | undefined {
  try {
    return decodeURIComponent(path);
  } catch {
    return undefined;
  }
}
