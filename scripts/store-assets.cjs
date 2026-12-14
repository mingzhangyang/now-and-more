#!/usr/bin/env node
/* Chrome Web Store images, captured from the built extension itself.

   Screenshots: 1280×800, opaque PNG, the real new-tab page with a chosen card.
   Promo tiles: small 440×280 and marquee 1400×560, composed from the same
   fonts and palette.

   Usage: node scripts/build-extension.mjs && node scripts/store-assets.cjs
   Output: dist/store/ (not committed; needs Playwright with Chromium).
   Listing copy and the privacy answers are in extension/store/listing.md. */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const EXT = path.join(ROOT, "dist", "extension");
const OUT = path.join(ROOT, "dist", "store");

/* One shot per entry: language, scheme, clock style, card, time zone, and
   the moment the clock shows (Date is pinned; timers still run). */
const SHOTS = [
  { file: "1-meanwhile-en.png", lang: "en", scheme: "light", style: "paper", card: "world", tz: "Europe/Paris", at: "2026-12-14T09:41:07+01:00" },
  { file: "2-poem-zh.png", lang: "zh", scheme: "light", style: "paper", card: "poem", tz: "Asia/Shanghai", at: "2026-12-14T08:15:42+08:00" },
  { file: "3-analog-dark-en.png", lang: "en", scheme: "dark", style: "analog", card: "history", tz: "America/New_York", at: "2026-12-14T22:08:36-05:00" },
  { file: "4-pentad-flip-zh.png", lang: "zh", scheme: "light", style: "flip", card: "pentad", tz: "Asia/Shanghai", at: "2026-12-14T14:30:18+08:00" },
  { file: "5-almanac-dark-zh.png", lang: "zh", scheme: "dark", style: "minimal", card: "almanac", tz: "Asia/Shanghai", at: "2026-12-14T21:12:55+08:00" },
];

async function withExtension(opts, fn) {
  const ctx = await chromium.launchPersistentContext("", {
    headless: true, channel: "chromium",
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1,
    colorScheme: opts.scheme, reducedMotion: "reduce",
    timezoneId: opts.tz, locale: opts.lang === "zh" ? "zh-CN" : "en-US",
  });
  try { return await fn(ctx); } finally { await ctx.close(); }
}

async function shoot(shot) {
  await withExtension(shot, async ctx => {
    await ctx.clock.setFixedTime(new Date(shot.at));
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(String(e)));
    await page.goto("chrome://newtab/");
    // Settings live in the extension's own storage: set them, then reload.
    await page.evaluate(s => {
      localStorage.setItem("nam-lang", s.lang);
      localStorage.setItem("nam-clock-style", s.style);
    }, shot);
    await page.reload();
    await page.waitForFunction(() => typeof deckState !== "undefined" && initialDrawDone &&
      currentSelection && !drawGate.pending);
    // Pause timed draws, then draw the chosen card through the real transaction.
    const err = await page.evaluate(async card => {
      drawsReady = false;
      try {
        currentSelection = await deckState.withLock(() => deckState.transact(() => {
          const s = makeSelection(card);
          renderSelection(s);
          return s;
        }));
      } catch (e) { return String(e); }
      document.activeElement && document.activeElement.blur();
      return null;
    }, shot.card);
    if (err) throw new Error(`${shot.file}: ${err}`);
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(1279, 400); // park the pointer away from hover effects
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, shot.file), type: "png" });
    if (errors.length) throw new Error(`${shot.file}: ${errors.join("; ")}`);
    console.log("Wrote", path.relative(ROOT, path.join(OUT, shot.file)));
  });
}

/* Promo tiles: a composed page, rendered from a file: URL so the bundled
   fonts load. */
function tileHtml(w, h) {
  const fonts = pathToFileURL(path.join(ROOT, "assets", "fonts", "fonts.css")).href;
  const icon = fs.readFileSync(path.join(ROOT, "favicon.svg"), "utf8");
  const big = h >= 500;
  const s = big ? 1 : 0.68;
  const px = n => `${Math.round(n * s)}px`;
  return `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${fonts}">
<style>
  html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden}
  body{background:#f5efe2;color:#2b2620;font-family:'Noto Serif SC',serif;
       display:flex;align-items:center;justify-content:center;gap:${px(110)};
       background-image:radial-gradient(circle at 22% 30%, rgba(178,58,42,.07), transparent 55%)}
  .left{display:flex;flex-direction:column;gap:${px(18)}}
  .brand{display:flex;align-items:center;gap:${px(22)}}
  .brand svg{width:${px(92)};height:${px(92)};flex:none}
  .name{font-weight:900;font-size:${px(56)};letter-spacing:.04em;line-height:1.1}
  .sub{font-size:${px(30)};color:#6f655a;letter-spacing:.06em}
  .tag{font-size:${px(30)};color:#4a4239;margin-top:${px(14)};line-height:1.5}
  .tag span{display:block;font-size:${px(24)};color:#7d7266}
  .clock{font-weight:900;font-size:${px(150)};letter-spacing:.02em;font-variant-numeric:tabular-nums;line-height:1}
  .clock b{color:#b23a2a}
  .bar{height:${px(3)};background:#d9cfbf;margin-top:${px(26)};position:relative}
  .bar::before{content:"";position:absolute;left:0;top:0;bottom:0;width:38%;background:#b23a2a}
</style></head><body>
  <div class="left">
    <div class="brand">${icon}<div><div class="name">此时，还有</div><div class="sub">Now, and More</div></div></div>
    <div class="tag">时间是确定的，下一块是什么，不确定。<span>The time is certain. What comes next is not.</span></div>
  </div>
  ${big ? `<div><div class="clock">09<b>:</b>41</div><div class="bar"></div></div>` : ""}
</body></html>`;
}

async function tile(file, w, h) {
  const html = path.join(os.tmpdir(), `nam-tile-${w}x${h}.html`);
  fs.writeFileSync(html, tileHtml(w, h));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(html).href);
    await page.evaluate(() => Promise.all([
      document.fonts.load("900 56px 'Noto Serif SC'", "此时还有0123456789:"),
      document.fonts.load("400 30px 'Noto Serif SC'", "时间是确定的，下一块是什么，不确定。Now, and More"),
    ]));
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(OUT, file), type: "png" });
    console.log("Wrote", path.relative(ROOT, path.join(OUT, file)));
  } finally {
    await browser.close();
    fs.unlinkSync(html);
  }
}

(async () => {
  if (!fs.existsSync(path.join(EXT, "manifest.json"))) {
    throw new Error("Build the extension first: node scripts/build-extension.mjs");
  }
  fs.mkdirSync(OUT, { recursive: true });
  for (const shot of SHOTS) await shoot(shot);
  await tile("promo-small-440x280.png", 440, 280);
  await tile("promo-marquee-1400x560.png", 1400, 560);
})().catch(err => { console.error(err); process.exit(1); });
