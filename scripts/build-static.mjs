// Builds the app as plain static files (no server) into dist/client. Works the same on Windows and Linux.
import { spawnSync } from "node:child_process";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";

const result = spawnSync("npx", ["vite", "build"], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, FARDA_STATIC: "1" },
});
if (result.status !== 0) process.exit(result.status ?? 1);

// The web manifest ("install app") is made by a server middleware in the normal build, so a static build
// writes the same file itself.
const manifest = {
  name: "فردا",
  short_name: "فردا",
  lang: "fa",
  dir: "rtl",
  id: "/",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: "#f3eee6",
  theme_color: "#f3eee6",
  // 192 and 512 are what Chrome needs to offer "Install app"; the maskable one fills the round or squircle icon shape.
  icons: [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    { src: "/__grok/icon-180.png", sizes: "180x180", type: "image/png" },
  ],
};
writeFileSync("dist/client/manifest.webmanifest", JSON.stringify(manifest, null, 2));
const shellPath = "dist/client/_shell.html";
const shell = readFileSync(shellPath, "utf8").replaceAll("/__grok/manifest.webmanifest", "/manifest.webmanifest");
writeFileSync(shellPath, shell);

// Static hosts open index.html for "/" and 404.html for unknown paths: both get the app shell.
copyFileSync("dist/client/_shell.html", "dist/client/index.html");
copyFileSync("dist/client/_shell.html", "dist/client/404.html");
console.log("Static files are in dist/client");
