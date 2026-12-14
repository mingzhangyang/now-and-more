"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Exercise the actual app-level globe helpers without booting the entire UI.
// Real canvas drawing and media changes are also covered by globe.browser.py.
const app = fs.readFileSync(path.join(__dirname, "../js/app.js"), "utf8");
const start = app.indexOf("/* ---------- The Meanwhile globe ----------");
const end = app.indexOf("function esc(str)", start);
assert.ok(start >= 0 && end > start, "globe helper block must exist");

function harness() {
  const query = { matches: true };
  const frames = [], spins = [];
  const window = {
    matchMedia(value) {
      assert.equal(value, "(prefers-reduced-motion: reduce)");
      return query;
    },
  };
  const globe = { AXIS: 1.24, draw(ctx, x, y, r, opts) { spins.push(opts.spin); } };
  const paintGlobes = new Function("window", "NAM_GLOBE", "capturePalette",
    "requestAnimationFrame", "performance", "subsolarPoint",
    app.slice(start, end) + "\nreturn paintGlobes;")(
    window, globe, () => ({ ink: "#111111", accent: "#aa2222" }),
    fn => frames.push(fn), { now: () => 0 }, () => ({ lat: 0, lon: 0 }));
  const ctx = { setTransform() {}, clearRect() {} };
  let hover;
  const cv = {
    dataset: { lat: "0", lon: "0", when: "0" }, isConnected: true,
    getContext: () => ctx,
    addEventListener(name, fn) { assert.equal(name, "pointerenter"); hover = fn; },
  };
  const root = { querySelectorAll: () => [cv] };
  return { query, frames, spins, cv, draw: () => paintGlobes(root, { spin: true }),
    hover: () => hover({ pointerType: "mouse" }) };
}

test("globe keeps a live reduced-motion preference after effects extraction", () => {
  const h = harness();
  h.draw();
  assert.deepEqual(h.spins, [0]);
  assert.equal(h.cv.hidden, false);
  h.hover();
  assert.equal(h.frames.length, 0);
  h.query.matches = false;
  h.hover();
  assert.equal(h.cv._spinning, true);
  assert.deepEqual(h.spins, [0, 150]);
  assert.equal(h.frames.length, 1);
  h.query.matches = true;
  h.frames.shift()(16);
  assert.equal(h.cv._spinning, false);
  assert.deepEqual(h.spins, [0, 150, 0]);
  h.hover();
  assert.equal(h.frames.length, 0);
  assert.deepEqual(h.spins, [0, 150, 0]);
});

test("a missing globe context hides only the globe", () => {
  const h = harness();
  h.cv.getContext = () => null;
  assert.doesNotThrow(h.draw);
  assert.equal(h.cv.hidden, true);
  assert.equal(h.frames.length, 0);
});
