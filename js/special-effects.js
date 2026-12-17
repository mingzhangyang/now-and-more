/* Now, and More — special-effect renderer. Owns Canvas, CSS overlay,
   preferences and the single animation loop. No calendar/ephemeris work. */
"use strict";
const NAM_SPECIAL_EFFECTS = (() => {
  function create({ storage, getState, debug, meteorIntervalMs, onVisible, window, document }) {
    const $ = id => document.getElementById(id);
    const RAD = Math.PI / 180;
    const performance = window.performance;
    const requestAnimationFrame = fn => window.requestAnimationFrame(fn);
    const cancelAnimationFrame = id => window.cancelAnimationFrame(id);
    /* ---------- Micro-animation engine ----------
       One fixed canvas, one rAF loop, slow and faint. Falling particles
       (snow / petals / leaves / confetti) share one drift system parameterized by
       size, speed and paint; meteors are lone streaks on a slow timer. */
    const LS_FX = "nam-effects";
    let fxEnabled = storage.getItem(LS_FX) !== "off";
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let fxMode = null;
    let fxParts = [];
    let fxStreaks = [];
    let fxNextStreakAt = 0;
    let fxRafId = null;
    let fxLastTs = 0;

    const FALL_CONF = {
      snow:   { count: 70, vyMin: 13, vyMax: 32, sizeMin: 1.1, sizeMax: 2.7 },
      petals: { count: 24, vyMin: 10, vyMax: 22, sizeMin: 5.0, sizeMax: 9.0 },
      leaves: { count: 20, vyMin: 12, vyMax: 26, sizeMin: 5.0, sizeMax: 9.0 },
      confetti: { count: 26, vyMin: 8, vyMax: 18, sizeMin: 4.5, sizeMax: 8.0 },
    };
    /* Birthday-confetti palette: festive, but in the site's own register —
       vermillion and gold first, then teal, plum, apricot and a muted
       indigo. No neon. Stored as "r, g, b" so the per-piece alpha rides
       along at paint time. */
    const CONFETTI_COLORS = ["198, 58, 40", "206, 152, 52", "43, 122, 112", "126, 70, 108", "230, 144, 84", "82, 98, 152"];
    /* July 11 celebration: blossoms drifting down, balloons rising, paper
       streamers curling as they fall. Same palette family as the confetti,
       and as slow and sparse as the other effects. */
    const BLOSSOM_COLORS = ["226, 120, 146", "232, 152, 96", "176, 128, 190", "236, 168, 180"];
    const CELEBRATION_CONF = { blossoms: 12, balloons: 7, streamers: 10 };
    function fxIsDark() {
      const dt = document.documentElement.dataset.theme;
      if (dt === "dark") return true;
      if (dt === "light") return false;
      return window.matchMedia("(prefers-color-scheme: dark)").matches;
    }
    function fxAllowed() { return fxEnabled && !reducedMotionQuery.matches; }
    const STATIC = new Set(["solar-eclipse", "lunar-eclipse", "supermoon", "blue-moon", "frost"]);
    const played = new Set();
    let fireworkStart = 0, fireworkYear = null;
    function fireworkKey(year) { return "nam-fireworks-" + year; }
    function wasPlayed(year) {
      try { return played.has(year) || !!storage.getItem(fireworkKey(year)); }
      catch (_) { return played.has(year); }
    }
    function markPlayed(year) {
      played.add(year);
      try { storage.setItem(fireworkKey(year), "1"); } catch (_) {}
    }
    function desiredFxMode() {
      const state = getState();
      if (!fxAllowed() || !state) return null;
      if (state.anim === "fireworks") {
        if (document.hidden || !state.fireworkYear) return null;
        if (fxMode === "fireworks" && fireworkYear === state.fireworkYear) return "fireworks";
        if (wasPlayed(state.fireworkYear)) return null;
      }
      return state.anim;
    }
    function syncOverlay(mode) {
      const style = document.body.style;
      const event = getState()?.event;
      if (STATIC.has(mode)) {
        document.body.dataset.event = mode;
        style.setProperty("--event-strength", String(event ? Math.max(0, Math.min(1, event.strength)) : 1));
        if (event?.super && event?.blue) document.body.dataset.eventSuper = "true";
        else delete document.body.dataset.eventSuper;
      } else {
        delete document.body.dataset.event;
        delete document.body.dataset.eventSuper;
        style.removeProperty("--event-strength");
      }
    }

    function fxResize() {
      const c = $("fx-canvas");
      if (!c) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = Math.round(window.innerWidth * dpr);
      c.height = Math.round(window.innerHeight * dpr);
      c.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function fxSpawnFalling(mode) {
      const conf = FALL_CONF[mode];
      const area = window.innerWidth * window.innerHeight;
      const n = Math.max(8, Math.round(conf.count * Math.min(1.6, Math.max(0.4, area / (1280 * 800)))));
      fxParts = Array.from({ length: n }, () => ({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        s: conf.sizeMin + Math.random() * (conf.sizeMax - conf.sizeMin),
        vy: conf.vyMin + Math.random() * (conf.vyMax - conf.vyMin),
        ph: Math.random() * Math.PI * 2,
        sway: 8 + Math.random() * 18,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.7,
        a: 0.4 + Math.random() * 0.4,
        // Confetti pieces carry a color and a private flutter tempo, and
        // swing and spin harder than petals do; other modes ignore these.
        ...(mode === "confetti" ? {
          col: CONFETTI_COLORS[(Math.random() * CONFETTI_COLORS.length) | 0],
          fl: 2.0 + Math.random() * 2.6,
          sway: 14 + Math.random() * 20,
          vr: (Math.random() - 0.5) * 1.6,
          a: 0.55 + Math.random() * 0.35,
        } : {}),
      }));
    }
    function fxClear() {
      const c = $("fx-canvas");
      if (c) c.getContext("2d").clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
    function fxStartLoop() {
      if (fxRafId == null) {
        fxLastTs = performance.now();
        fxRafId = requestAnimationFrame(fxFrame);
      }
    }
    function fxStopLoop() {
      if (fxRafId != null) {
        cancelAnimationFrame(fxRafId);
        fxRafId = null;
      }
    }
    function syncFxEngine() {
      const want = desiredFxMode();
      syncOverlay(want);
      if (want !== fxMode || (want === "fireworks" && fireworkYear !== getState().fireworkYear)) {
        fxMode = want;
        fxParts = [];
        fxStreaks = [];
        if (fxMode && FALL_CONF[fxMode]) fxSpawnFalling(fxMode);
        if (fxMode === "meteors") fxNextStreakAt = performance.now() + 1200 + Math.random() * 3000;
        if (fxMode === "thunder") fxNextStreakAt = performance.now() + 2000 + Math.random() * 3000;
        if (fxMode === "fireworks") {
          fireworkYear = getState().fireworkYear;
          markPlayed(fireworkYear);
          fireworkStart = performance.now();
        }
        if (fxMode === "dew") spawnDew();
        if (fxMode === "celebration") spawnCelebration();
        fxClear();
      }
      debug.animMode = fxMode;
      debug.fxEnabled = fxEnabled;
      if (fxMode && !STATIC.has(fxMode) && !document.hidden) fxStartLoop();
      else fxStopLoop();
      if (!fxMode || STATIC.has(fxMode)) {
        debug.particleCount = 0;
        fxClear();
      }
    }
    function fxFrame(ts) {
      fxRafId = null;
      if (!fxMode || document.hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (ts - fxLastTs) / 1000));
      fxLastTs = ts;
      fxDraw(ts, dt);
      if (fxMode && !STATIC.has(fxMode)) fxRafId = requestAnimationFrame(fxFrame);
    }
    function fxDraw(ts, dt) {
      const c = $("fx-canvas");
      if (!c) return;
      const ctx = c.getContext("2d");
      const W = window.innerWidth, H = window.innerHeight;
      const dark = fxIsDark();
      ctx.clearRect(0, 0, W, H);

      if (fxMode === "fireworks") {
        const elapsed = (ts - fireworkStart) / 1000;
        if (elapsed >= 5.5) {
          fxMode = null;
          debug.animMode = null;
          debug.particleCount = 0;
          fxClear();
          return;
        }
        drawFireworks(ctx, W, H, elapsed, dark);
        return;
      }
      if (fxMode === "thunder") {
        // An occasional soft horizon shimmer, never a full-screen strobe.
        if (ts >= fxNextStreakAt + 1800) fxNextStreakAt = ts + 15000 + Math.random() * 15000;
        const phase = (ts - fxNextStreakAt) / 1800;
        if (phase >= 0 && phase <= 1) {
          const a = Math.sin(Math.PI * phase) * (dark ? 0.10 : 0.055);
          const g = ctx.createRadialGradient(W * .78, H * .12, 0, W * .78, H * .12, Math.min(W,H) * .42);
          g.addColorStop(0, "rgba(164,185,223," + a + ")");
          g.addColorStop(1, "rgba(164,185,223,0)");
          ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
          // A tiny distant fork is visible only in the middle of the slow glow.
          ctx.strokeStyle = "rgba(166,187,220," + (a * 1.45) + ")";
          ctx.lineWidth = .9; ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(W*.79,H*.055); ctx.lineTo(W*.775,H*.092);
          ctx.lineTo(W*.80,H*.115); ctx.lineTo(W*.785,H*.147);
          ctx.moveTo(W*.80,H*.115); ctx.lineTo(W*.823,H*.137);
          ctx.stroke();
        }
        debug.particleCount = 0;
        return;
      }
      if (fxMode === "dew") {
        for (const p of fxParts) {
          const alpha = .35 * (.5 + .5 * Math.sin(ts / 2300 + p.ph));
          const x = p.x * W, y = p.y * H;
          ctx.fillStyle = "rgba(" + (dark ? "215,238,250" : "114,151,168") + "," + alpha + ")";
          ctx.beginPath(); ctx.ellipse(x,y,p.s*.72,p.s,0,0,Math.PI*2); ctx.fill();
          ctx.fillStyle = "rgba(255,255,255," + alpha + ")";
          ctx.beginPath(); ctx.arc(x-p.s*.2,y-p.s*.3,Math.max(.6,p.s*.2),0,Math.PI*2); ctx.fill();
        }
        debug.particleCount = fxParts.length;
        return;
      }

      if (fxMode === "celebration") {
        drawCelebration(ctx, W, H, ts, dt);
        debug.particleCount = fxParts.length;
        return;
      }

      if (fxMode === "meteors") {
        if (ts >= fxNextStreakAt) {
          const ang = (205 + Math.random() * 35) * RAD; // down-left, steep-ish
          const speed = 520 + Math.random() * 320;
          fxStreaks.push({
            x: W * (0.25 + Math.random() * 0.7),
            y: H * Math.random() * 0.3,
            vx: Math.cos(ang) * speed,
            vy: -Math.sin(ang) * speed,
            life: 0,
            maxLife: 0.7 + Math.random() * 0.4,
            len: 90 + Math.random() * 70,
          });
          const shower = getState() && !getState().personal ? getState().meteorShower : null;
          fxNextStreakAt = ts + meteorIntervalMs(shower);
        }
        const rgb = dark ? "255, 250, 235" : "150, 128, 84";
        fxStreaks = fxStreaks.filter((s) => s.life < s.maxLife);
        for (const s of fxStreaks) {
          s.life += dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          const fade = Math.sin(Math.PI * Math.min(1, s.life / s.maxLife));
          const mag = Math.hypot(s.vx, s.vy) || 1;
          const tx = s.x - (s.vx / mag) * s.len;
          const ty = s.y - (s.vy / mag) * s.len;
          const grad = ctx.createLinearGradient(s.x, s.y, tx, ty);
          grad.addColorStop(0, `rgba(${rgb}, ${(0.75 * fade).toFixed(3)})`);
          grad.addColorStop(1, `rgba(${rgb}, 0)`);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(tx, ty);
          ctx.stroke();
        }
        debug.particleCount = fxStreaks.length;
        return;
      }

      if (!FALL_CONF[fxMode]) return;
      for (const p of fxParts) {
        p.y += p.vy * dt;
        p.x += Math.sin(ts / 1400 + p.ph) * p.sway * dt;
        p.rot += p.vr * dt;
        if (p.y > H + 14) { p.y = -14; p.x = Math.random() * W; }
        if (p.x > W + 20) p.x = -20;
        if (p.x < -20) p.x = W + 20;
        if (fxMode === "snow") {
          ctx.fillStyle = dark ? `rgba(255, 255, 255, ${p.a.toFixed(3)})` : `rgba(128, 152, 188, ${p.a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.s, 0, Math.PI * 2);
          ctx.fill();
        } else if (fxMode === "confetti") {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          // Fake the 3D tumble of a paper scrap: it flips edge-on and back
          // (vertical squash through zero) while its width breathes a
          // little out of phase, so no two pieces turn alike.
          const flip = Math.cos(ts * 0.001 * p.fl + p.ph * 2.3);
          ctx.scale(0.7 + 0.3 * Math.sin(ts * 0.001 * p.fl * 0.9 + p.ph), flip);
          ctx.fillStyle = `rgba(${p.col}, ${p.a.toFixed(3)})`;
          ctx.fillRect(-p.s * 0.8, -p.s * 0.45, p.s * 1.6, p.s * 0.9);
          ctx.restore();
        } else {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = fxMode === "petals"
            ? `rgba(243, 183, 196, ${p.a.toFixed(3)})`
            : `rgba(204, 140, 60, ${p.a.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.s, p.s * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      debug.particleCount = fxParts.length;
    }
    function spawnDew() {
      // Place tiny stationary droplets near the outside edges; their
      // highlights breathe slowly instead of looking like falling rain.
      fxParts = Array.from({ length: 22 }, (_, i) => ({
        x: i % 2 ? .02 + Math.random() * .09 : .89 + Math.random() * .09,
        y: .12 + Math.random() * .76, s: 1.6 + Math.random() * 2.6, ph: Math.random() * Math.PI * 2,
      }));
    }
    function spawnCelebration() {
      const W = window.innerWidth, H = window.innerHeight;
      const scale = Math.min(1.6, Math.max(0.5, (W * H) / (1280 * 800)));
      const n = k => Math.max(3, Math.round(CELEBRATION_CONF[k] * scale));
      const pick = list => list[(Math.random() * list.length) | 0];
      const parts = [];
      for (let i = 0; i < n("blossoms"); i++) parts.push({
        kind: "blossom", x: Math.random() * W, y: Math.random() * H,
        s: 4.5 + Math.random() * 3.5, vy: 9 + Math.random() * 12,
        ph: Math.random() * Math.PI * 2, sway: 10 + Math.random() * 16,
        rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 0.8,
        a: 0.55 + Math.random() * 0.3, col: pick(BLOSSOM_COLORS),
      });
      for (let i = 0; i < n("balloons"); i++) parts.push({
        kind: "balloon", x: W * (0.05 + Math.random() * 0.9),
        // Spread through the height so they do not rise as one row.
        y: H * (0.25 + Math.random() * 0.95),
        s: 11 + Math.random() * 8, vy: -(14 + Math.random() * 12),
        ph: Math.random() * Math.PI * 2, sway: 6 + Math.random() * 8,
        a: 0.5 + Math.random() * 0.25, col: pick(CONFETTI_COLORS),
      });
      for (let i = 0; i < n("streamers"); i++) parts.push({
        kind: "streamer", x: Math.random() * W, y: Math.random() * H,
        len: 26 + Math.random() * 22, vy: 12 + Math.random() * 14,
        ph: Math.random() * Math.PI * 2, sway: 12 + Math.random() * 16,
        rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 0.9,
        fl: 2 + Math.random() * 2, a: 0.55 + Math.random() * 0.3,
        col: pick(CONFETTI_COLORS),
      });
      fxParts = parts;
    }
    function drawCelebration(ctx, W, H, ts, dt) {
      for (const p of fxParts) {
        p.y += p.vy * dt;
        p.x += Math.sin(ts / 1500 + p.ph) * p.sway * dt;
        if (p.vr) p.rot += p.vr * dt;
        if (p.kind === "balloon") {
          // Rise, leave through the top (string included), come back below.
          if (p.y < -p.s * 5) { p.y = H + p.s * 2; p.x = W * (0.05 + Math.random() * 0.9); }
        } else if (p.y > H + 30) { p.y = -30; p.x = Math.random() * W; }
        if (p.x > W + 30) p.x = -30;
        if (p.x < -30) p.x = W + 30;
        const a = p.a.toFixed(3);
        if (p.kind === "blossom") {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = `rgba(${p.col}, ${a})`;
          for (let k = 0; k < 5; k++) {
            ctx.rotate((Math.PI * 2) / 5);
            ctx.beginPath();
            ctx.ellipse(0, -p.s * 0.62, p.s * 0.36, p.s * 0.58, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = `rgba(214, 167, 72, ${a})`;
          ctx.beginPath();
          ctx.arc(0, 0, p.s * 0.24, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (p.kind === "balloon") {
          const tilt = Math.sin(ts / 1700 + p.ph) * 0.12;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(tilt);
          // String: a loose curve hanging from the knot.
          ctx.strokeStyle = `rgba(150, 132, 110, ${(p.a * 0.7).toFixed(3)})`;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(0, p.s * 1.22);
          const wave = Math.sin(ts / 900 + p.ph) * p.s * 0.35;
          ctx.bezierCurveTo(wave, p.s * 2.2, -wave, p.s * 3.1, wave * 0.5, p.s * 4);
          ctx.stroke();
          ctx.fillStyle = `rgba(${p.col}, ${a})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.s * 0.86, p.s * 1.1, 0, 0, Math.PI * 2);
          ctx.fill();
          // Knot, then a soft highlight on the upper left.
          ctx.beginPath();
          ctx.moveTo(-p.s * 0.16, p.s * 1.24);
          ctx.lineTo(p.s * 0.16, p.s * 1.24);
          ctx.lineTo(0, p.s * 1.05);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = `rgba(255, 255, 255, ${(p.a * 0.45).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(-p.s * 0.32, -p.s * 0.42, p.s * 0.16, p.s * 0.3, -0.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          // A paper ribbon: a short wave whose curl travels along it.
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.strokeStyle = `rgba(${p.col}, ${a})`;
          ctx.lineWidth = 2.2;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          const steps = 12;
          for (let k = 0; k <= steps; k++) {
            const u = k / steps;
            const yy = (u - 0.5) * p.len;
            const xx = Math.sin(u * Math.PI * 2.2 + ts * 0.001 * p.fl + p.ph) * p.len * 0.13;
            if (k === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
          }
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    function drawFireworks(ctx, W, H, elapsed, dark) {
      // Three understated bursts in the upper sky, then silence.
      const bursts = [[.27,.22,.25],[.72,.18,1.25],[.5,.12,2.25]];
      let count = 0;
      for (let b = 0; b < bursts.length; b++) {
        const [x,y,start] = bursts[b], t = elapsed - start;
        if (t < 0 || t > 3) continue;
        const alpha = Math.sin(Math.PI * Math.min(1,t/3)) * (dark ? .75 : .48);
        const r = Math.min(W,H) * .17 * (1 - Math.exp(-t * 1.6));
        for (let i = 0; i < 26; i++) {
          const angle = (i / 26) * 2 * Math.PI + b * .3;
          const length = r * (.65 + ((i*17)%11)/25);
          const xx = W*x + Math.cos(angle)*length;
          const yy = H*y + Math.sin(angle)*length + t*t*2;
          ctx.strokeStyle = "rgba(" + (b === 1 ? "196,105,91" : "214,167,91") + "," + alpha + ")";
          ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(xx, yy);
          ctx.lineTo(xx - Math.cos(angle)*Math.min(10,length*.25), yy - Math.sin(angle)*Math.min(10,length*.25));
          ctx.stroke(); count++;
        }
      }
      debug.particleCount = count;
    }
    function setFxEnabled(on) {
      if (fxEnabled === on) { syncFxEngine(); return; }
      fxEnabled = on;
      try { storage.setItem(LS_FX, on ? "on" : "off"); } catch (e) { /* ignore */ }
      $("fx-on").classList.toggle("active", on);
      $("fx-off").classList.toggle("active", !on);
      syncFxEngine();
    }
    $("fx-on").addEventListener("click", () => setFxEnabled(true));
    $("fx-off").addEventListener("click", () => setFxEnabled(false));
    if (typeof reducedMotionQuery.addEventListener === "function") {
      reducedMotionQuery.addEventListener("change", syncFxEngine);
    }
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        fxStopLoop();
        if (fxMode === "fireworks") { fxMode = null; debug.animMode = null; debug.particleCount = 0; fxClear(); }
      } else if (onVisible) onVisible();
      else syncFxEngine();
    });
    window.addEventListener("resize", fxResize);


    return { sync: syncFxEngine, resize: fxResize, enabled: () => fxEnabled, setEnabled: setFxEnabled };
  }
  return { create };
})();
if (typeof module === "object" && module.exports) module.exports = NAM_SPECIAL_EFFECTS;
