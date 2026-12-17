"use strict";
/* The page as the Chrome extension's new tab: opened dozens of times a
   day, with the focus in the address bar. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const app = read("js/app.js");

test("the new-tab page drops the Space hint; the website keeps it", () => {
  const data = read("js/data.js");
  assert.match(app, /const IS_EXTENSION = location\.protocol === "chrome-extension:";/);
  assert.match(app, /\$\("hint"\)\.textContent = IS_EXTENSION \? s\.hintNewTab : s\.hint;/);
  const tabHints = [...data.matchAll(/hintNewTab: "([^"]+)"/g)].map(m => m[1]);
  assert.equal(tabHints.length, 2);
  for (const h of tabHints) assert.doesNotMatch(h, /Space|空格/);
});

test("the first card renders at once, hidden until it fades in", () => {
  assert.match(read("index.html"), /<section id="card" class="card leaving"/,
    "the card starts hidden, so no empty box shows before the first draw");
  const init = app.slice(app.indexOf("function initialDraw()"));
  assert.match(init.slice(0, 200), /drawCard\(true\);/);
  assert.match(app, /function drawCard\(immediate\) \{[\s\S]{0,400}\(immediate === true \? drawGate\.run : drawGate\.request\)/,
    "only an explicit true skips the leave delay; listeners pass an Event");
});
