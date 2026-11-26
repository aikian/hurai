// Serve the exported Next.js frontend and both revisioned snapshot APIs on one origin.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const root = new URL("../", import.meta.url),
  out = new URL("frontend/out/", root);
const types = {
  html: "text/html; charset=utf-8",
  js: "text/javascript",
  mjs: "text/javascript",
  txt: "text/plain",
  css: "text/css",
  wasm: "application/wasm",
  json: "application/json",
  svg: "image/svg+xml",
  woff2: "font/woff2",
  png: "image/png",
};
const assets = {};
function collect(dir, prefix = "") {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = prefix + item.name,
      url = new URL(item.name + (item.isDirectory() ? "/" : ""), dir);
    if (item.isDirectory()) {
      collect(url, path + "/");
      continue;
    }
    const mime =
      types[item.name.split(".").pop()] || "application/octet-stream";
    assets[path] = [mime, gzipSync(readFileSync(url)).toString("base64")];
  }
}
collect(out);
const source = (name) => readFileSync(new URL("backend/" + name, root), "utf8");
const code =
  source("monthly.mjs") +
  "\n" +
  source("workspace.mjs").replace(/^import .*monthly\.mjs["'];?\s*/m, "") +
  "\nconst assets=" +
  JSON.stringify(assets) +
  ";\n" +
  `
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(["/api/workspace","/api/workspace-v2"].includes(url.pathname)){
   try{return await workspace(request,env.DB)}catch{return Response.json({error:"storage"},{status:503,headers:{"Cache-Control":"no-store"}})}
 }
 if(!["GET","HEAD"].includes(request.method))return new Response(null,{status:405});
 let path=url.pathname.slice(1);
 if(!path||path.endsWith("/"))path+="index.html";
 if(!Object.hasOwn(assets,path))return new Response(null,{status:404});
 const [mime,packed]=assets[path],headers={"Content-Type":mime,"X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin","Cache-Control":path.startsWith("_next/static/")?"public, max-age=31536000, immutable":"no-cache"};
 if(request.method==="HEAD")return new Response(null,{headers});
 const bytes=Uint8Array.from(atob(packed),v=>v.charCodeAt(0));
 return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),{headers});
}};
`;
mkdirSync(new URL("dist/server/", root), { recursive: true });
writeFileSync(new URL("dist/server/index.js", root), code);
