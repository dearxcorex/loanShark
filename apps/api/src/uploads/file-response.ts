/**
 * Serves a stored upload (slip or QR) inline. `nosniff` keeps the browser to the sniffed type, and nothing is
 * cached outside this user's browser session.
 */
export const fileResponse = (file: Blob, mime: string) =>
  new Response(file, {
    headers: {
      "content-type": mime,
      "content-disposition": "inline",
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
