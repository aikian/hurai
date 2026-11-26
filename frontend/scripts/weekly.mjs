import { cp, mkdir } from "node:fs/promises";
const root = new URL("../../", import.meta.url),
  dir = new URL("../public/weekly/", import.meta.url);
await mkdir(dir, { recursive: true });
for (const path of [
  "index.html",
  "app.js",
  "sync.js",
  "engine.js",
  "style.css",
  "solver",
])
  await cp(new URL(path, root), new URL(path, dir), { recursive: true });
