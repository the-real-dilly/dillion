import { readFile } from "node:fs/promises";
import { extname } from "node:path";
const types = {
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".html": "text/html",
  ".css": "text/css",
  ".webp": "image/webp",
};
export async function serve(req, res) {
  const path = req.url.split("?")[0];
  if (path === "/") {
    res.writeHead(302, { Location: "https://dillion.dillonmay.com/#/games" });
    res.end();
    return;
  }
  const src = path === "/fpv-front-line/" ? path + "index.html" : path;
  if (
    !/^\/fpv-front-line\/(engine\/)?[\w.-]+\.(m?js|css|webp|html)$/.test(src) &&
    !["/media/barlow.woff", "/dilly-ai/assets/space.woff2", "/fpv-front-line/engine/LICENSE"].includes(src)
  ) {
    res.writeHead(404);
    res.end();
    return;
  }
  let data;
  try {
    data = await readFile(new URL("../.." + src, import.meta.url));
  } catch {
    res.writeHead(404);
    res.end();
    return;
  }
  res.setHeader("Content-Type", types[extname(src)] || "text/plain");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  );
  res.end(data);
}
