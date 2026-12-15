#!/usr/bin/env node
/* Build the Chrome extension (Manifest V3, new-tab override) from the site.

   The site stays the single source: this script copies what the pages need
   at run time into dist/extension/ and adapts the copy for the extension:
   - every inline <script> moves to its own file (MV3's page CSP allows only
     script-src 'self'), and the build fails if any inline script or inline
     event handler is left;
   - the service worker and its update notice are dropped (the Chrome Web
     Store updates an extension; there is no sw.js in the package);
   - the web-app manifest and remote icon links are dropped, and root-relative
     links become relative to the package.

   Usage:
     node scripts/build-extension.mjs          # dist/extension/
     node scripts/build-extension.mjs --zip    # also dist/now-and-more-extension-<version>.zip
   Then: chrome://extensions → Developer mode → Load unpacked → dist/extension */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const OUT = join(DIST, "extension");

const PAGES = ["index.html", "library.html", "about.html", "privacy.html", "support.html"];
const SKY_ENGINE_VERSION = readFileSync(join(ROOT, "js", "sky-engine-adapter.js"), "utf8")
  .match(/BASE = "vendor\/sky-engine\/([^/"]+)\/"/)[1];

/* Files and folders copied as they are (relative to the repo root). */
const COPY = [
  "css/style.css",
  "js",
  "gossip-service/news-id.js",
  "vendor/astronomy-engine",
  `vendor/sky-engine/${SKY_ENGINE_VERSION}`,
  "assets",
  "favicon.svg",
];
/* Site-only files that must not ship in the package. The vendored Sky Engine
   release metadata is named manifest.json, and the Chrome Web Store rejects a
   package with more than one manifest.json; nothing reads it at run time. */
const SKIP = new Set(["js/pwa-update.js", `vendor/sky-engine/${SKY_ENGINE_VERSION}/manifest.json`]);

function fail(msg) {
  console.error(`build-extension: ${msg}`);
  process.exit(1);
}

function copyEntry(rel) {
  const from = join(ROOT, rel);
  if (!existsSync(from)) fail(`missing ${rel}`);
  cpSync(from, join(OUT, rel), {
    recursive: true,
    filter: src => {
      const r = relative(ROOT, src).split("\\").join("/");
      return !SKIP.has(r) && !r.endsWith(".DS_Store");
    },
  });
}

/* Turn one site page into its extension form. Returns the new HTML and the
   inline scripts it moved out, as [{ file, code }]. */
function adaptPage(name, html) {
  const base = name.replace(/\.html$/, "");
  const moved = [];
  let out = html;

  // Site-only head links: the web-app manifest, remote PNG icons.
  out = out.replace(/^[ \t]*<link rel="manifest"[^>]*>\r?\n/gm, "");
  out = out.replace(/^[ \t]*<link rel="(?:icon|apple-touch-icon)"[^>]*href="https?:\/\/[^"]*"[^>]*>\r?\n/gm, "");
  // Service-worker update notice (script + style).
  out = out.replace(/^[ \t]*<script src="js\/pwa-update\.js[^"]*"><\/script>\r?\n/gm, "");
  out = out.replace(/^[ \t]*<link rel="stylesheet" href="css\/pwa-update\.css[^"]*">\r?\n/gm, "");
  // Root-relative URLs would point at the extension root anyway, but keep
  // them relative like the rest of the pages.
  out = out.replace(/(href|src)="\/(?!\/)/g, '$1="');

  // Inline scripts → files under js/ext/.
  out = out.replace(/<script>([\s\S]*?)<\/script>/g, (_, code) => {
    const file = `js/ext/${base}-${moved.length + 1}.js`;
    moved.push({ file, code: code.replace(/^\r?\n/, "").replace(/\s+$/, "") + "\n" });
    return `<script src="${file}"></script>`;
  });

  // Guards: MV3 refuses inline code; catch anything the rules above missed.
  if (/<[a-z][^>]*\son[a-z]+\s*=/i.test(out)) fail(`${name}: inline event handler`);
  if (/javascript:/i.test(out)) fail(`${name}: javascript: URL`);
  if (/pwa-update|sw\.js|manifest\.webmanifest/.test(out)) fail(`${name}: site-only reference left`);
  return { html: out, moved };
}

/* Script URLs are different from navigation links: MV3 permits only code
   packaged with the extension. The source pages are static HTML; accept
   ordinary attribute syntax and fail closed on ambiguous script tags/paths. */
function validateScriptSources(name, html) {
  if (/<base(?=[\t\n\f\r />])/i.test(html)) fail(`${name}: <base> can change script URL resolution`);
  for (const match of html.matchAll(/<script(?=[\t\n\f\r />])/gi)) {
    const tag = /^<script((?:[^"'<>]|"[^"]*"|'[^']*')*)>/i.exec(html.slice(match.index));
    if (!tag) fail(`${name}: malformed <script> tag`);
    const attrs = tag[1];
    const attribute = /[\t\n\f\r ]+([^\t\n\f\r "'<>/=]+)(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"([^"]*)"|'([^']*)'|([^\t\n\f\r "'`=<>]+)))?/gy;
    let pos = 0;
    let src;
    while (!/^[\t\n\f\r ]*$/.test(attrs.slice(pos))) {
      attribute.lastIndex = pos;
      const attr = attribute.exec(attrs);
      if (!attr) fail(`${name}: malformed <script> attribute`);
      pos = attribute.lastIndex;
      if (attr[1].toLowerCase() !== "src") continue;
      if (src !== undefined) fail(`${name}: duplicate script src`);
      src = attr[2] ?? attr[3] ?? attr[4] ?? "";
    }
    if (src === undefined) fail(`${name}: inline <script> left`);

    // Restrict the path to literal package filenames. Reject schemes, //,
    // traversal, entities, percent escapes and backslashes rather than trying
    // to guess how the HTML and URL parsers might decode them.
    const local = /^(\/?[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*)(?:[?#][^\s"'<>\\]*)?$/i.exec(src);
    if (!local || local[1].split("/").includes("..")) {
      fail(`${name}: script src must be a packaged local path: ${src}`);
    }
    const file = join(OUT, local[1].replace(/^\//, ""));
    if (!existsSync(file) || !statSync(file).isFile()) {
      fail(`${name}: script src is not a packaged file: ${src}`);
    }
  }
}

function folderSize(dir) {
  let total = 0;
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    const s = statSync(p);
    total += s.isDirectory() ? folderSize(p) : s.size;
  }
  return total;
}

/* ---------------- build ---------------- */
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

for (const rel of COPY) copyEntry(rel);
cpSync(join(ROOT, "extension", "icons"), join(OUT, "icons"), { recursive: true });

mkdirSync(join(OUT, "js", "ext"), { recursive: true });
for (const name of PAGES) {
  const { html, moved } = adaptPage(name, readFileSync(join(ROOT, name), "utf8"));
  for (const { file, code } of moved) writeFileSync(join(OUT, file), code);
  writeFileSync(join(OUT, name), html);
}

// Every local script/style/image the pages name must be in the package.
for (const name of PAGES) {
  const html = readFileSync(join(OUT, name), "utf8");
  validateScriptSources(name, html);
  for (const [, url] of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    if (/^[a-z]+:/i.test(url) || url.startsWith("//")) continue;
    const path = url.split("?")[0];
    if (!existsSync(join(OUT, path))) fail(`${name} refers to ${path}, which is not in the package`);
  }
}

const manifest = JSON.parse(readFileSync(join(ROOT, "extension", "manifest.json"), "utf8"));
if (manifest.description.length > 132) fail("manifest description is longer than 132 characters");
for (const icon of Object.values(manifest.icons)) {
  if (!existsSync(join(OUT, icon))) fail(`manifest icon ${icon} missing`);
}
if (!existsSync(join(OUT, manifest.chrome_url_overrides.newtab))) fail("new-tab page missing");
writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

// The Web Store refuses a package with more than one manifest.json.
(function findManifests(dir) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) findManifests(p);
    else if (e === "manifest.json" && p !== join(OUT, "manifest.json")) {
      fail(`extra manifest.json in the package: ${relative(OUT, p)}`);
    }
  }
})(OUT);

const mb = (folderSize(OUT) / 1048576).toFixed(1);
console.log(`Built ${relative(ROOT, OUT)}/ (v${manifest.version}, ${mb} MB)`);

if (process.argv.includes("--zip")) {
  const zip = join(DIST, `now-and-more-extension-${manifest.version}.zip`);
  rmSync(zip, { force: true });
  execFileSync("zip", ["-qr", "-X", zip, "."], { cwd: OUT, stdio: "inherit" });
  console.log(`Packed ${relative(ROOT, zip)} (${(statSync(zip).size / 1048576).toFixed(1)} MB)`);
}
