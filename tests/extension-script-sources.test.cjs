/* Exercise the actual extension builder against isolated synthetic site pages. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

function build(t, markup) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nam-extension-src-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  function write(rel, contents = "") {
    const target = path.join(root, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, contents);
  }
  write("scripts/build-extension.mjs", fs.readFileSync(path.join(__dirname, "../scripts/build-extension.mjs")));
  write("js/sky-engine-adapter.js", 'const BASE = "vendor/sky-engine/test/";');
  for (const file of ["css/style.css", "js/local.js", "gossip-service/news-id.js",
    "vendor/astronomy-engine/test.js", "vendor/sky-engine/test/test.js", "assets/test.txt",
    "favicon.svg", "extension/icons/icon.png"]) write(file);
  write("extension/manifest.json", JSON.stringify({
    manifest_version: 3, version: "1.0.0", description: "Fixture",
    icons: { 16: "icons/icon.png" }, chrome_url_overrides: { newtab: "index.html" },
  }));
  for (const page of ["index.html", "library.html", "about.html", "privacy.html", "support.html"]) {
    write(page, "<!doctype html><html><head></head><body>" +
      (page === "privacy.html" ? markup : "") + "</body></html>");
  }
  const result = spawnSync(process.execPath, [path.join(root, "scripts/build-extension.mjs")], { encoding: "utf8" });
  assert.ifError(result.error);
  return { ...result, root };
}

test("extension script sources: packaged scripts and external navigation are allowed", t => {
  const result = build(t, [
    '<script src="js/local.js?v=78"></script>',
    "<script defer SRC = '/js/local.js#fragment'></script>",
    '<script src=./js/local.js></script>',
    '<script data-label="x > y" src="js/local.js"></script>',
    '<script>window.fixture = true;</script>',
    '<a href="https://example.invalid/">External link</a>',
  ].join("\n"));
  assert.equal(result.status, 0, result.stderr);
  assert.ok(fs.existsSync(path.join(result.root, "dist/extension/js/ext/privacy-1.js")));
});

const rejected = [
  ["HTTPS", '<script src="https://cdn.example.invalid/widget.js"></script>'],
  ["protocol-relative", "<script src='//cdn.example.invalid/widget.js'></script>"],
  ["unquoted", '<script src=https://cdn.example.invalid/widget.js></script>'],
  ["mixed-case attribute", '<SCRIPT SRC = "https://cdn.example.invalid/widget.js"></SCRIPT>'],
  ["data URL", '<script src="data:text/plain,example"></script>'],
  ["blob URL", '<script src="blob:https://example.invalid/id"></script>'],
  ["entity-encoded URL", '<script src="&#47;&#47;cdn.example.invalid/widget.js"></script>'],
  ["percent escape", '<script src="js/%2e%2e/local.js"></script>'],
  ["backslashes", String.raw`<script src="\\cdn.example.invalid\widget.js"></script>`],
  ["leading whitespace", '<script src=" https://cdn.example.invalid/widget.js"></script>'],
  ["traversal", '<script src="../js/local.js"></script>'],
  ["missing local file", "<script src='js/missing.js'></script>"],
  ["directory", '<script src="js"></script>'],
  ["empty src", '<script src=""></script>'],
  ["data-src instead of src", '<script data-src="js/local.js">window.fixture = true;</script>'],
  ["src inside another attribute", '<script data-label="src=js/local.js">window.fixture = true;</script>'],
  ["duplicate src", '<script src="https://example.invalid/a.js" src="js/local.js"></script>'],
  ["base URL", '<base href="https://example.invalid/"><script src="js/local.js"></script>'],
];
for (const [name, markup] of rejected) {
  test(`extension script sources: rejects ${name}`, t => {
    const result = build(t, markup);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /build-extension: privacy\.html: (?:script src|inline <script>|duplicate script src|<base>)/);
    assert.ok(!fs.existsSync(path.join(result.root, "dist/extension/manifest.json")));
  });
}
