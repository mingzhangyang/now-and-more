/* Now, and More — backup file (export / import).
   Everything the person made lives only in this browser profile: notes in
   IndexedDB, "my days" and preferences in localStorage. The Chrome
   extension and the website keep separate copies, and uninstalling the
   extension erases its copy, so the settings panel offers a plain JSON
   file to carry them across. Pure functions only: the page does the I/O.

   File shape (v1):
     { format: "now-and-more-backup", version: 1, exportedAt: <ms>,
       prefs: { lang, theme, clockStyle, sign, effects },
       myDays: [{ name, cal, month, day, effect }],
       notes: [{ type, text, date, source, lang, createdAt }] }
   Draw history, delivered-gift flags and the location are not exported:
   they are per-device bookkeeping, not something the person made. */
"use strict";

const NAM_BACKUP = (() => {
  const FORMAT = "now-and-more-backup";
  const VERSION = 1;
  /* One limit for both directions, so every file this page exports can be
     imported again whole. Notes are at most 120 characters, so this is
     room for well over 100,000 of them; there is no per-list cap, which
     would drop entries silently. */
  const MAX_CHARS = 64 * 1024 * 1024;
  const MAX_NOTE_CHARS = 120;
  const DAY_EFFECTS = ["dress", "petals", "meteors", "snow", "confetti"];

  const isStr = v => typeof v === "string";
  const dateStr = v => isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);

  function cleanNote(n) {
    if (!n || typeof n !== "object") return null;
    if (n.type !== "reflection" && n.type !== "memo") return null;
    if (!isStr(n.text) || !n.text.trim()) return null;
    if (!Number.isFinite(n.createdAt) || n.createdAt <= 0) return null;
    return {
      type: n.type,
      text: [...n.text].slice(0, MAX_NOTE_CHARS).join(""),
      date: dateStr(n.date) ? n.date : null,
      source: isStr(n.source) && n.source.trim() ? n.source.slice(0, 200) : null,
      lang: n.lang === "en" ? "en" : "zh",
      createdAt: n.createdAt,
    };
  }

  function cleanDay(d) {
    if (!d || typeof d !== "object") return null;
    if (!isStr(d.name) || !d.name.trim()) return null;
    if (d.cal !== "solar" && d.cal !== "lunar") return null;
    if (!Number.isInteger(d.month) || d.month < 1 || d.month > 12) return null;
    if (!Number.isInteger(d.day) || d.day < 1 || d.day > 31) return null;
    return {
      name: d.name.slice(0, 60),
      cal: d.cal,
      month: d.month,
      day: d.day,
      effect: DAY_EFFECTS.includes(d.effect) ? d.effect : "dress",
    };
  }

  /* Only values the page would accept itself survive; anything else is
     left out, so importing never sets a preference to garbage. */
  function cleanPrefs(p, allowed) {
    const out = {};
    if (!p || typeof p !== "object") return out;
    if (p.lang === "zh" || p.lang === "en") out.lang = p.lang;
    if (["auto", "light", "dark"].includes(p.theme)) out.theme = p.theme;
    if ((allowed.styles || []).includes(p.clockStyle)) out.clockStyle = p.clockStyle;
    if (p.sign === "" || (allowed.signs || []).includes(p.sign)) out.sign = p.sign;
    if (typeof p.effects === "boolean") out.effects = p.effects;
    return out;
  }

  function build({ prefs = {}, myDays = [], notes = [], now = Date.now() } = {}) {
    return {
      format: FORMAT,
      version: VERSION,
      exportedAt: now,
      prefs: { ...prefs },
      myDays: myDays.map(cleanDay).filter(Boolean),
      notes: notes.map(cleanNote).filter(Boolean),
    };
  }

  /* The file text. Throws an Error whose .code is "size" when the backup
     would be larger than parse() accepts. */
  function serialize(data) {
    const text = JSON.stringify(data, null, 2) + "\n";
    if (text.length > MAX_CHARS) { const e = new Error("size"); e.code = "size"; throw e; }
    return text;
  }

  /* backup-YYYY-MM-DD.json in local time. */
  function fileName(now = new Date()) {
    const p = n => String(n).padStart(2, "0");
    return `now-and-more-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
  }

  /* Throws an Error whose .code is "size", "json" or "format". */
  function parse(text, allowed = {}) {
    const fail = code => { const e = new Error(code); e.code = code; throw e; };
    if (!isStr(text) || text.length > MAX_CHARS) fail("size");
    let raw;
    try { raw = JSON.parse(text); } catch (e) { fail("json"); }
    if (!raw || raw.format !== FORMAT || !Number.isInteger(raw.version)) fail("format");
    if (raw.version > VERSION) fail("format");
    const list = v => (Array.isArray(v) ? v : []);
    return {
      prefs: cleanPrefs(raw.prefs, allowed),
      myDays: list(raw.myDays).map(cleanDay).filter(Boolean),
      notes: list(raw.notes).map(cleanNote).filter(Boolean),
    };
  }

  /* Importing merges: what is already here stays, and an entry that is
     already here (same content) is not added twice, so importing the same
     file again changes nothing. */
  const noteKey = n => [n.type, n.text, n.createdAt, n.date || ""].join("\u0000");
  const dayKey = d => [d.name, d.cal, d.month, d.day].join("\u0000");
  function newOnly(existing, incoming, key) {
    const seen = new Set(existing.map(key));
    const out = [];
    for (const item of incoming) {
      const k = key(item);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(item);
    }
    return out;
  }
  const newNotes = (existing, incoming) => newOnly(existing, incoming, noteKey);
  const newDays = (existing, incoming) => newOnly(existing, incoming, dayKey);

  return { FORMAT, VERSION, MAX_CHARS, build, serialize, fileName, parse, newNotes, newDays };
})();
if (typeof module === "object" && module.exports) module.exports = NAM_BACKUP;
