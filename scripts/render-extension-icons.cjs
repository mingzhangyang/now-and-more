#!/usr/bin/env node
/* Render favicon.svg to the PNG icon sizes a Chrome extension needs
   (16/32/48/128), using the bundled Noto Serif SC so the 时 glyph matches
   the site. Run once after changing favicon.svg; the PNGs are committed.
   Usage: node scripts/render-extension-icons.cjs   (needs Playwright) */
"use strict";
const path = require("path");
const { pathToFileURL } = require("url");
const fs = require("fs");
const os = require("os");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "extension", "icons");
const SIZES = [16, 32, 48, 128];

(async () => {
    const svg = fs.readFileSync(path.join(ROOT, "favicon.svg"), "utf8");
  const fontsCss = pathToFileURL(path.join(ROOT, "assets", "fonts", "fonts.css")).href;
  const browser = await chromium.launch();
  try {
    for (const size of SIZES) {
      const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
      const html = path.join(os.tmpdir(), `nam-icon-${size}.html`);
      fs.writeFileSync(html, `<!doctype html><html><head><link rel="stylesheet" href="${fontsCss}">
        <style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>
        </head><body>${svg}</body></html>`);
      // A file: page may load the file: font sheet; about:blank may not.
      await page.goto(pathToFileURL(html).href);
      await page.evaluate(() => document.fonts.load("900 56px 'Noto Serif SC'", "时"));
      await page.evaluate(() => document.fonts.ready);
      const ok = await page.evaluate(() => document.fonts.check("900 56px 'Noto Serif SC'", "时"));
      if (!ok) throw new Error("Noto Serif SC 900 did not load");
      await page.screenshot({ path: path.join(OUT, `icon-${size}.png`), omitBackground: true });
      await page.close();
      fs.unlinkSync(html);
    }
  } finally {
    await browser.close();
  }
  console.log("Wrote", SIZES.map(s => `extension/icons/icon-${s}.png`).join(", "));
})().catch(err => { console.error(err); process.exit(1); });
