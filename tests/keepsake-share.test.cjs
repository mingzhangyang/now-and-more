"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const app = fs.readFileSync(path.join(__dirname, "../js/app.js"), "utf8");
const start = app.indexOf("const KEEPSAKE_SITE_URL =");
const end = app.indexOf("function capturePalette()", start);
assert.ok(start >= 0 && end > start);
const helpers = new Function("lang", "PC_INK_SOFT", "setLetterSpacing",
  app.slice(start, end) + "\nreturn { keepsakeBrand, keepsakeFooter, drawPictureSignature, captureShareData, shareCapture };");
const api = helpers("zh", "#756b5d", () => {});
const url = "https://now.orangely.xyz/";
const file = { name: "now-and-more.png", type: "image/png" };
const title = "此时，还有 · Now, and More";

test("share includes the original file, application title and canonical URL", async () => {
  const calls = [];
  const nav = { canShare: () => true, share: async data => calls.push(data) };
  assert.deepEqual(api.captureShareData(file, nav, title), { files: [file], title, url });
  await api.shareCapture(file, nav, title);
  assert.deepEqual(calls, [{ files: [file], title, url }]);
});

test("share preflight preserves the title when only the URL is unsupported or throws", async () => {
  for (const throws of [false, true]) {
    const calls = [];
    const nav = {
      canShare(data) {
        if (!data.url) return true;
        if (throws) throw new TypeError("unsupported");
        return false;
      },
      share: async data => calls.push(data),
    };
    await api.shareCapture(file, nav, title);
    assert.deepEqual(calls, [{ files: [file], title }]);
  }
});

test("share preflight falls back to files only when title and URL are unsupported", async () => {
  for (const throws of [false, true]) {
    const calls = [];
    const nav = {
      canShare(data) {
        if (!data.title && !data.url) return true;
        if (throws) throw new TypeError("unsupported");
        return false;
      },
      share: async data => calls.push(data),
    };
    await api.shareCapture(file, nav, title);
    assert.deepEqual(calls, [{ files: [file] }]);
  }
});

test("unsupported file sharing does not open a native share sheet", async () => {
  let count = 0;
  for (const nav of [{}, { canShare: () => false, share: () => count++ },
    { canShare: () => { throw Error("unavailable"); }, share: () => count++ }]) {
    assert.equal(api.captureShareData(file, nav, title), null);
    await api.shareCapture(file, nav, title);
  }
  assert.equal(count, 0);
});

test("mixed-payload rejection retries only with live activation, never after cancellation", async () => {
  for (const [name, active, expected] of [
    ["TypeError", true, 2], ["NotSupportedError", true, 2],
    ["TypeError", false, 1], ["AbortError", true, 1], ["NotAllowedError", true, 1],
  ]) {
    const calls = [];
    const nav = {
      canShare: () => true, userActivation: { isActive: active },
      share: async data => {
        calls.push(data);
        if (calls.length === 1) throw Object.assign(new Error(name), { name });
      },
    };
    await api.shareCapture(file, nav, title);
    assert.equal(calls.length, expected, name);
    if (expected === 2) assert.deepEqual(calls[1], { files: [file], title });
  }
});

test("runtime fallback probes legacy payloads and skips retry if none is supported", async () => {
  for (const mode of ["file-only", "throws", "unsupported"]) {
    const calls = [];
    const nav = {
      canShare(data) {
        if (data.url) return true;
        if (data.title && mode === "throws") throw new TypeError("unsupported");
        return !data.title && mode !== "unsupported";
      },
      userActivation: { isActive: true },
      share: async data => {
        calls.push(data);
        if (calls.length === 1) throw new TypeError("unsupported URL");
      },
    };
    await api.shareCapture(file, nav, title);
    assert.deepEqual(calls, mode === "unsupported" ? [{ files: [file], title, url }] :
      [{ files: [file], title, url }, { files: [file] }]);
  }
});

test("all picture renderers share the bilingual signature and ordinary footer", () => {
  assert.equal(api.keepsakeFooter(""), "now.orangely.xyz");
  assert.equal(api.keepsakeFooter("encounter"), "encounter · now.orangely.xyz");
  for (const language of ["zh", "en"]) {
    const local = helpers(language, "#756b5d", () => {});
    const calls = [];
    const ctx = { measureText: () => ({ width: 1200 }), fillText: (...args) => calls.push(args) };
    local.drawPictureSignature(ctx, "serif", 1024, 1420, 923);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], local.keepsakeBrand() + " · now.orangely.xyz");
    assert.deepEqual(calls[0].slice(1), [1024, 1420, 923]);
    assert.equal(ctx.textAlign, "right");
  }
  for (const [from, to] of [
    ["function renderPostcardKeepsake(", "async function renderSkyArtKeepsake("],
    ["async function renderSkyArtKeepsake(", "function renderAstronomyPicture("],
    ["function renderAstronomyPicture(", "async function ensureCaptureFonts("],
  ]) {
    const section = app.slice(app.indexOf(from), app.indexOf(to));
    assert.match(section, /drawPictureSignature\(ctx,/);
  }
  assert.match(app, /footer: keepsakeFooter\(enc\)/);
  assert.match(app, /footer: keepsakeFooter\(encounter > 0/);
  assert.match(app, /captureShareData\(captureFile\)/);
  assert.match(app, /shareCapture\(captureFile\)/);
});
