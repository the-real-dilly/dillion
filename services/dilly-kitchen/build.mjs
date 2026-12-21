import { build } from "esbuild";
import { readFile, readdir, cp, mkdir, access } from "node:fs/promises";
import { extname } from "node:path";
const assets = Object.create(null);
const types = {
  ".css": "text/css",
  ".js": "application/javascript",
  ".html": "text/html",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};
for (const dir of ["client", "shared", "shared/media", "shared/fonts"]) {
  for (const f of await readdir(dir, { withFileTypes: true })) {
    const type = types[extname(f.name)];
    if (!type || !f.isFile()) continue;
    const base64 = type.startsWith("image") || type.startsWith("font");
    const path =
      (dir === "client" ? "" : dir.slice(6)) + "/" + (f.name === "index.html" ? "editor.html" : f.name);
    assets[path] = {
      type,
      base64,
      content: await readFile(dir + "/" + f.name, base64 ? "base64" : "utf8"),
    };
  }
}
await build({
  entryPoints: ["worker.js"],
  bundle: true,
  format: "esm",
  platform: "browser",
  outfile: "dist/server/index.js",
  target: "es2022",
  plugins: [
    {
      name: "assets",
      setup(b) {
        b.onResolve({ filter: /^kitchen:assets$/ }, () => ({ path: "assets", namespace: "kitchen" }));
        b.onLoad({ filter: /.*/, namespace: "kitchen" }, () => ({
          contents: JSON.stringify(assets),
          loader: "json",
        }));
      },
    },
  ],
});
await cp("drizzle", "dist/server/drizzle", { recursive: true });
const hosted = await access(".openai/hosting.json").then(
  () => true,
  () => false,
);
if (hosted) {
  await mkdir("dist/server/.openai", { recursive: true });
  await cp(".openai/hosting.json", "dist/server/.openai/hosting.json");
}
