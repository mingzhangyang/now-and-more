/* The Chrome extension build: MV3-safe pages, no service worker, complete package. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "dist", "extension");
const PAGES = ["index.html", "library.html", "about.html", "privacy.html", "support.html"];

test("extension builds into a Manifest V3 new-tab package", () => {
  execFileSync(process.execPath, [path.join(ROOT, "scripts", "build-extension.mjs")], { cwd: ROOT, stdio: "pipe" });
  const manifest = JSON.parse(fs.readFileSync(path.join(OUT, "manifest.json"), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.chrome_url_overrides.newtab, "index.html");
  assert.match(manifest.version, /^\d+(\.\d+){0,3}$/);
  // No permissions: news is CORS-open, everything else is local.
  assert.equal(manifest.permissions, undefined);
  assert.equal(manifest.host_permissions, undefined);
  for (const icon of Object.values(manifest.icons)) assert.ok(fs.existsSync(path.join(OUT, icon)), icon);

  for (const name of PAGES) {
    const html = fs.readFileSync(path.join(OUT, name), "utf8");
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, `${name}: inline script`);
    assert.doesNotMatch(html, /<[a-z][^>]*\son[a-z]+\s*=/i, `${name}: inline handler`);
    assert.doesNotMatch(html, /pwa-update|manifest\.webmanifest/, `${name}: site-only reference`);
  }
  // The theme is still applied before first paint, from a file in <head>.
  const index = fs.readFileSync(path.join(OUT, "index.html"), "utf8");
  const head = index.slice(0, index.indexOf("</head>"));
  assert.match(head, /<script src="js\/ext\/index-1\.js"><\/script>/);
  assert.match(fs.readFileSync(path.join(OUT, "js", "ext", "index-1.js"), "utf8"), /nam-theme/);

  // Exactly one manifest.json: the Web Store rejects a package with more.
  const manifests = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === "manifest.json") manifests.push(path.relative(OUT, p));
    }
  })(OUT);
  assert.deepEqual(manifests, ["manifest.json"]);

  assert.ok(!fs.existsSync(path.join(OUT, "sw.js")));
  assert.ok(!fs.existsSync(path.join(OUT, "js", "pwa-update.js")));
  assert.ok(!fs.existsSync(path.join(OUT, "tests")));
  assert.ok(!fs.existsSync(path.join(OUT, "gossip-service", "worker.js")));
});
