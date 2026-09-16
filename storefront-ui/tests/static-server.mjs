import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const root = join(process.cwd(), "out");
const types = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

createServer((request, response) => {
  const pathname = decodeURIComponent(
    new URL(request.url ?? "/", "http://localhost").pathname,
  );
  const relative = normalize(pathname).replace(/^([/\\])+/, "");
  const candidates = [
    join(root, relative),
    join(root, `${relative}.html`),
    join(root, relative, "index.html"),
  ];
  const file = candidates.find(
    (candidate) =>
      candidate.startsWith(root) &&
      existsSync(candidate) &&
      statSync(candidate).isFile(),
  );

  if (!file) {
    response.writeHead(404).end("Not found");
    return;
  }

  response.setHeader(
    "Content-Type",
    types[extname(file)] ?? "application/octet-stream",
  );
  createReadStream(file).pipe(response);
}).listen(3000, "127.0.0.1");
