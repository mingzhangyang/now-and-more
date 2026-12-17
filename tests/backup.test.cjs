"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const B = require("../js/backup.js");
const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const allowed = { styles: ["paper", "flip"], signs: ["aries", "leo"] };
const note = (over = {}) => ({ id: 7, type: "memo", text: "买牛奶", date: null, source: null, lang: "zh", createdAt: 1700000000000, ...over });
const day = (over = {}) => ({ name: "妈妈生日", cal: "lunar", month: 3, day: 5, effect: "petals", ...over });

test("build → parse round trip keeps notes, days and preferences", () => {
  const prefs = { lang: "en", theme: "dark", clockStyle: "flip", sign: "leo", effects: false };
  const file = B.build({ prefs, myDays: [day()], notes: [note(), note({ type: "reflection", text: "x", source: "Ode", date: "2027-01-02" })], now: 1 });
  assert.equal(file.format, B.FORMAT);
  assert.equal(file.version, 1);
  assert.equal(file.exportedAt, 1);
  assert.ok(!("id" in file.notes[0]), "database ids are not exported");
  const back = B.parse(JSON.stringify(file), allowed);
  assert.deepEqual(back.prefs, prefs);
  assert.deepEqual(back.myDays, [day()]);
  assert.equal(back.notes.length, 2);
  assert.equal(back.notes[1].source, "Ode");
  assert.equal(back.notes[1].date, "2027-01-02");
});

test("parse rejects files that are not a backup", () => {
  const code = (text) => { try { B.parse(text, allowed); } catch (e) { return e.code; } return "ok"; };
  assert.equal(code("not json"), "json");
  assert.equal(code("{}"), "format");
  assert.equal(code("null"), "format");
  assert.equal(code(JSON.stringify({ format: B.FORMAT, version: 2 })), "format", "a newer file is refused, not misread");
  assert.equal(code("x".repeat(B.MAX_CHARS + 1)), "size");
  assert.equal(code(JSON.stringify({ format: B.FORMAT, version: 1 })), "ok", "an empty backup is valid");
});

test("parse drops invalid entries and preference values", () => {
  const file = {
    format: B.FORMAT, version: 1,
    prefs: { lang: "fr", theme: "neon", clockStyle: "sundial", sign: "ophiuchus", effects: "yes" },
    myDays: [day(), day({ month: 13 }), day({ cal: "mayan" }), day({ name: " " }), day({ effect: "lasers" }), "junk"],
    notes: [note(), note({ type: "todo" }), note({ text: "" }), note({ createdAt: "today" }), note({ text: "长".repeat(500), date: "tomorrow" }), null],
  };
  const back = B.parse(JSON.stringify(file), allowed);
  assert.deepEqual(back.prefs, {});
  assert.equal(back.myDays.length, 2);
  assert.equal(back.myDays[1].effect, "dress", "unknown effect falls back to the default");
  assert.equal(back.notes.length, 2);
  assert.equal([...back.notes[1].text].length, 120, "notes are capped like the editor caps them");
  assert.equal(back.notes[1].date, null);
  assert.deepEqual(B.parse(JSON.stringify({ ...file, prefs: { sign: "" } }), allowed).prefs, { sign: "" }, "an empty sign means automatic");
});

test("merging adds only what is not already here, so a second import changes nothing", () => {
  const here = [note({ id: 1 })];
  const incoming = [note(), note({ text: "新的" }), note({ text: "新的" })];
  assert.deepEqual(B.newNotes(here, incoming).map(n => n.text), ["新的"]);
  assert.deepEqual(B.newNotes([...here, note({ text: "新的" })], incoming), []);
  assert.deepEqual(B.newDays([day()], [day({ effect: "snow" }), day({ day: 6 })]).map(d => d.day), [6],
    "a day is the same day whatever its effect");
});

test("a large library round-trips whole: nothing is dropped past 10,000", () => {
  const notes = Array.from({ length: 10001 }, (_, i) => note({ text: "memo " + i, createdAt: 1600000000000 + i }));
  const days = Array.from({ length: 400 }, (_, i) => day({ name: "d" + i, month: (i % 12) + 1, day: (i % 28) + 1 }));
  const back = B.parse(B.serialize(B.build({ notes, myDays: days })), allowed);
  assert.equal(back.notes.length, 10001);
  assert.equal(back.notes[10000].text, "memo 10000", "the newest note survives");
  assert.equal(back.myDays.length, 400);
});

test("serialize refuses a backup that parse would refuse, instead of writing a file that cannot be imported", () => {
  const huge = { format: B.FORMAT, version: 1, blob: "x".repeat(B.MAX_CHARS) };
  assert.throws(() => B.serialize(huge), e => e.code === "size");
  assert.ok(B.serialize(B.build({ notes: [note()] })).endsWith("\n"));
});

test("file name uses the local date", () => {
  assert.equal(B.fileName(new Date(2026, 0, 5)), "now-and-more-backup-2026-01-05.json");
});

test("the page loads the backup module before app.js and caches it offline", () => {
  const html = read("index.html");
  const at = (s) => html.indexOf(s);
  assert.ok(at('src="js/backup.js?v=') > 0 && at('src="js/backup.js?v=') < at('src="js/app.js?v='));
  assert.match(read("sw.js"), /"\/js\/backup\.js\?v=\d+"/);
  for (const id of ["backup-open", "backup-overlay", "backup-close", "backup-export", "backup-import", "backup-file", "backup-status", "backup-label", "backup-note"]) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
});
