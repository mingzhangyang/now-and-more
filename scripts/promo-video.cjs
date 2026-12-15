#!/usr/bin/env node
/* Promo video for the Chrome Web Store (which takes a YouTube link),
   recorded from the built extension itself: CDP screencast frames per scene,
   joined with crossfades by ffmpeg. About 43 s, 1920×1080, 30 fps, silent.

   Usage: node scripts/build-extension.mjs && node scripts/promo-video.cjs
   Output: dist/store/promo-1080p.mp4 (not committed; needs Playwright with
   Chromium, and ffmpeg/ffprobe on PATH). Intermediate frames go to a temp
   folder that is removed afterwards.

   Cards in each scene are chosen (see the storyboard below) but their items
   are drawn at random, so each run differs. Captions are overlaid on the
   real page only in the recording; the page itself is unchanged. */
"use strict";
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { pathToFileURL } = require("url");
const os = require("os");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), "nam-promo-"));
const EXT = path.join(ROOT, "dist", "extension");
const OUT = path.join(ROOT, "dist", "store", "promo-1080p.mp4");
const W = 1280, H = 720, SCALE = 1.5; // → 1920×1080
const FPS = 30;
const FONTS = pathToFileURL(path.join(ROOT, "assets", "fonts", "fonts.css")).href;
const ICON = fs.readFileSync(path.join(ROOT, "favicon.svg"), "utf8");

const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- screencast recorder: frames + timestamps → one mp4 clip ---------- */
async function record(page, name, script) {
  const dir = path.join(WORK, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  let writing = Promise.resolve();
  cdp.on("Page.screencastFrame", f => {
    const file = path.join(dir, `f${String(frames.length).padStart(5, "0")}.jpg`);
    frames.push({ file, t: f.metadata.timestamp });
    writing = writing.then(() => fs.promises.writeFile(file, Buffer.from(f.data, "base64")));
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  // Force a repaint every frame so static stretches still produce frames.
  await page.evaluate(() => {
    const d = document.createElement("div");
    d.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.01;pointer-events:none;z-index:2147483647";
    document.documentElement.appendChild(d);
    let on = false;
    (function spin() { on = !on; d.style.transform = on ? "translateX(0.1px)" : "none"; requestAnimationFrame(spin); })();
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: W * SCALE, maxHeight: H * SCALE, everyNthFrame: 1 });
  const start = Date.now();
  await script();
  const total = (Date.now() - start) / 1000;
  await cdp.send("Page.stopScreencast");
  await writing;
  await cdp.detach();
  if (frames.length < 2) throw new Error(`${name}: no frames`);
  // concat list with real durations
  const t0 = frames[0].t;
  const lines = [];
  for (let i = 0; i < frames.length; i++) {
    const end = i + 1 < frames.length ? frames[i + 1].t : t0 + total;
    lines.push(`file '${frames[i].file}'`, `duration ${Math.max(0.001, end - frames[i].t).toFixed(4)}`);
  }
  lines.push(`file '${frames[frames.length - 1].file}'`);
  const list = path.join(dir, "list.txt");
  fs.writeFileSync(list, lines.join("\n") + "\n");
  const clip = path.join(WORK, `${name}.mp4`);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list,
    "-vf", `scale=${W * SCALE}:${H * SCALE}:flags=lanczos,fps=${FPS},format=yuv420p`,
    "-c:v", "libx264", "-preset", "slow", "-crf", "16", clip]);
  const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", clip]).toString());
  console.log(`${name}: ${frames.length} frames, ${dur.toFixed(2)} s`);
  return { clip, dur };
}

/* ---------- captions injected over the real page ---------- */
const CAPTION_CSS = `
  #promo-cap{position:fixed;left:50%;top:10px;transform:translate(-50%,-12px);white-space:nowrap;opacity:0;
    transition:opacity .6s ease, transform .6s ease;z-index:2147483646;pointer-events:none;
    text-align:center;font-family:'Noto Serif SC',serif;padding:9px 26px 8px;border-radius:14px;
    background:rgba(43,38,32,.86);color:#f5efe2;box-shadow:0 10px 30px rgba(0,0,0,.18)}
  #promo-cap.on{opacity:1;transform:translate(-50%,0)}
  #promo-cap .zh{font-size:24px;letter-spacing:.08em;font-weight:600}
  #promo-cap .en{font-size:15px;letter-spacing:.04em;color:#d9cfbf;margin-top:4px}
`;
async function caption(page, zh, en) {
  await page.evaluate(([zh, en, css]) => {
    let c = document.getElementById("promo-cap");
    if (!c) {
      const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
      c = document.createElement("div"); c.id = "promo-cap"; document.body.appendChild(c);
    }
    c.classList.remove("on");
    setTimeout(() => {
      c.innerHTML = `<div class="zh">${zh}</div><div class="en">${en}</div>`;
      c.classList.add("on");
    }, c.innerHTML ? 450 : 0);
  }, [zh, en, CAPTION_CSS]);
}

/* ---------- extension page helpers ---------- */
async function openExtension(opts) {
  const ctx = await chromium.launchPersistentContext("", {
    headless: true, channel: "chromium",
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    viewport: { width: W, height: H }, deviceScaleFactor: SCALE,
    colorScheme: opts.scheme, timezoneId: opts.tz, locale: opts.lang === "zh" ? "zh-CN" : "en-US",
  });
  await ctx.clock.install({ time: new Date(opts.at) });
  const page = await ctx.newPage();
  page.on("pageerror", e => console.warn("pageerror:", String(e)));
  await page.goto("chrome://newtab/");
  await page.evaluate(s => {
    localStorage.setItem("nam-lang", s.lang);
    localStorage.setItem("nam-clock-style", s.style);
  }, opts);
  await page.reload();
  await page.waitForFunction(() => typeof deckState !== "undefined" && initialDrawDone &&
    currentSelection && !drawGate.pending);
  // Every draw from here on is the category the storyboard asks for.
  await page.evaluate(() => {
    window.__forced = null;
    const orig = window.nextSelection;
    window.nextSelection = function (...a) {
      return window.__forced ? makeSelection(window.__forced) : orig.apply(this, a);
    };
  });
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(W - 1, H / 2);
  return { ctx, page };
}
/* Draw a chosen card through the page's own animated drawCard(). */
async function draw(page, cat) {
  await page.waitForFunction(() => !drawGate.pending);
  await page.evaluate(c => { window.__forced = c; drawCard(); }, cat);
  await page.waitForFunction(() => !drawGate.pending);
  await page.evaluate(() => { window.__forced = null; document.activeElement && document.activeElement.blur(); });
}
/* Set the first card without animation, before recording starts. */
async function setCard(page, cat) {
  await page.evaluate(async c => {
    currentSelection = await deckState.withLock(() => deckState.transact(() => {
      const s = makeSelection(c); renderSelection(s); return s;
    }));
  }, cat);
}

/* ---------- title / end cards ---------- */
function cardHtml(kind) {
  const end = kind === "end";
  return `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${FONTS}">
<style>
  html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden}
  body{background:#f5efe2;color:#2b2620;font-family:'Noto Serif SC',serif;display:flex;align-items:center;justify-content:center;
       background-image:radial-gradient(circle at 30% 35%, rgba(178,58,42,.08), transparent 55%)}
  .wrap{display:flex;flex-direction:column;align-items:center;gap:22px;text-align:center}
  .brand{display:flex;align-items:center;gap:22px}
  .brand svg{width:96px;height:96px}
  .name{font-weight:900;font-size:64px;letter-spacing:.06em;line-height:1.1;text-align:left}
  .sub{font-size:28px;color:#6f655a;letter-spacing:.08em;text-align:left}
  .tag{font-size:28px;color:#4a4239;line-height:1.5;margin-top:10px}
  .tag span{display:block;font-size:20px;color:#7d7266}
  .pills{font-size:22px;color:#4a4239;letter-spacing:.06em;margin-top:6px}
  .pills span{display:block;font-size:17px;color:#7d7266;margin-top:4px}
  .cta{margin-top:18px;font-size:22px;color:#f5efe2;background:#b23a2a;border-radius:999px;padding:12px 30px;letter-spacing:.06em}
  .cta span{font-size:16px;opacity:.85;margin-left:10px}
  .url{font-size:18px;color:#7d7266;letter-spacing:.06em}
  .a{opacity:0;transform:translateY(14px);animation:in .9s ease forwards}
  .d1{animation-delay:.2s}.d2{animation-delay:.9s}.d3{animation-delay:1.6s}.d4{animation-delay:2.2s}
  @keyframes in{to{opacity:1;transform:none}}
</style></head><body><div class="wrap">
  <div class="brand a d1">${ICON}<div><div class="name">此时，还有</div><div class="sub">Now, and More</div></div></div>
  ${end ? `
  <div class="pills a d2">不需要账号 · 不做统计 · 不申请任何权限<span>No account · No analytics · No permissions</span></div>
  <div class="cta a d3">Chrome 应用商店 · 免费<span>Free on the Chrome Web Store</span></div>
  <div class="url a d4">now.orangely.xyz</div>` : `
  <div class="tag a d2">时间是确定的，下一块是什么，不确定。<span>The time is certain. What comes next is not.</span></div>`}
</div></body></html>`;
}
async function titleCard(browser, kind, seconds) {
  const html = path.join(WORK, `${kind}.html`);
  fs.writeFileSync(html, cardHtml(kind));
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE });
  await page.goto(pathToFileURL(html).href + "?wait");
  await page.evaluate(() => Promise.all([
    document.fonts.load("900 64px 'Noto Serif SC'", "此时还有"),
    document.fonts.load("400 28px 'Noto Serif SC'", "时间是确定的，下一块是什么，不确定。不需要账号做统计申请任何权限应用商店免费"),
  ]));
  // restart the animations now that fonts are in
  await page.evaluate(() => document.querySelectorAll(".a").forEach(e => { e.style.animation = "none"; e.offsetHeight; e.style.animation = ""; }));
  const r = await record(page, kind, () => sleep(seconds * 1000));
  await page.close();
  return r;
}

/* ---------- storyboard ---------- */
(async () => {
  if (!fs.existsSync(path.join(EXT, "manifest.json"))) {
    throw new Error("Build the extension first: node scripts/build-extension.mjs");
  }
  const clips = [];

  const browser = await chromium.launch();
  clips.push(await titleCard(browser, "title", 4.2));

  // 1. Chinese, light, paper clock: the clock, then cards changing.
  {
    const { ctx, page } = await openExtension({ lang: "zh", scheme: "light", style: "paper", tz: "Asia/Shanghai", at: "2026-12-14T08:15:02+08:00" });
    await setCard(page, "poem");
    await sleep(600);
    clips.push(await record(page, "s1-cards", async () => {
      await caption(page, "每个新标签页，一座一秒不差的钟", "A clock that is exactly right, on every new tab");
      await sleep(4200);
      await caption(page, "下面一张卡片，每分钟随机换一次", "Below it, a card that changes every minute");
      await draw(page, "world"); await sleep(3600);
      await draw(page, "pentad"); await sleep(3000);
      await caption(page, "诗、历史、七十二候、黄历……下一张是什么，不确定", "Poems, history, seasons, the almanac — what comes next is not certain");
      await draw(page, "history"); await sleep(3000);
      await draw(page, "almanac"); await sleep(3400);
    }));
    await ctx.close();
  }

  // 2. Five clock styles.
  {
    const { ctx, page } = await openExtension({ lang: "zh", scheme: "light", style: "minimal", tz: "Asia/Shanghai", at: "2026-12-14T14:30:12+08:00" });
    await setCard(page, "thought");
    await sleep(600);
    clips.push(await record(page, "s2-styles", async () => {
      await caption(page, "五种时钟样式", "Five clock styles");
      for (const st of ["minimal", "analog", "flip", "vertical", "paper"]) {
        await page.evaluate(s => setClockStyle(s), st);
        await sleep(1900);
      }
    }));
    await ctx.close();
  }

  // 3. English, dark.
  {
    const { ctx, page } = await openExtension({ lang: "en", scheme: "dark", style: "analog", tz: "America/New_York", at: "2026-12-14T22:08:03-05:00" });
    await setCard(page, "history");
    await sleep(600);
    clips.push(await record(page, "s3-dark-en", async () => {
      await caption(page, "中英双语 · 深浅色跟随系统", "Chinese and English · light and dark, following your system");
      await sleep(3200);
      await draw(page, "world"); await sleep(3800);
    }));
    await ctx.close();
  }

  clips.push(await titleCard(browser, "end", 5.5));
  await browser.close();

  // Join with short crossfades.
  const X = 0.5;
  const args = ["-y", "-loglevel", "error"];
  clips.forEach(c => args.push("-i", c.clip));
  let filter = "", prev = "[0:v]", offset = 0;
  for (let i = 1; i < clips.length; i++) {
    offset += clips[i - 1].dur - X;
    const out = i === clips.length - 1 ? "[v]" : `[x${i}]`;
    filter += `${prev}[${i}:v]xfade=transition=fade:duration=${X}:offset=${offset.toFixed(3)}${out};`;
    prev = out;
  }
  filter = filter.replace(/;$/, ",fade=t=in:st=0:d=0.5[vf]").replace("[v],fade", "[v];[v]fade");
  // final fade out
  const total = clips.reduce((s, c) => s + c.dur, 0) - X * (clips.length - 1);
  filter = filter.replace(/\[vf\]$/, `,fade=t=out:st=${(total - 0.8).toFixed(3)}:d=0.8[vf]`);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  execFileSync("ffmpeg", [...args, "-filter_complex", filter, "-map", "[vf]",
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS),
    "-movflags", "+faststart", OUT]);
  console.log(`Wrote ${OUT} (${total.toFixed(1)} s, ${(fs.statSync(OUT).size / 1048576).toFixed(1)} MB)`);
})().catch(e => { console.error(e); process.exitCode = 1; })
  .finally(() => fs.rmSync(WORK, { recursive: true, force: true }));
