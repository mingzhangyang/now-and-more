"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const app = fs.readFileSync(path.join(__dirname, "../js/app.js"), "utf8");
const section = (start, end) => {
  const a = app.indexOf(start), b = app.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, start);
  return app.slice(a, b);
};
const api = new Function(
  section("/* ================= Solar calculation", "/* ================= Moon phase") +
  section("/* ================= Precise solar terms", "/* [angle, rough day-of-year]") +
  section("/* Annual visual showers:", "const TERM_ANIM") +
  section("const TERM_ANIM", "/* Lunar (month, day, leap)") +
  `let personal = null, festival = null, term = null;
    const seasonOf = () => "winter";
    const solarTermInfo = () => ({ today: term ? { name: term, instant: new Date() } : null });
    const lunarFestivalOn = () => festival;
    const matchPersonalDay = () => personal;
    const localHM = () => "12:00";
    const termDisplayInstant = x => x;
    const SOLAR_TERMS_EN = [], SOLAR_TERMS = [];
  ` +
  section("function computeSpecialDay(", "let currentSpecial") +
  `return { METEOR_SHOWERS, METEOR_FORECASTS, meteorSolarLongitude, meteorComputedPeak,
    meteorPeaksForYear, meteorIsNight, meteorNightAnchor, meteorShowerForNight,
    meteorIntervalMs, computeSpecialDay,
    setPersonal: v => { personal = v; }, setFestival: v => { festival = v; },
    setTerm: v => { term = v; } };`
)();
const hour = 3600000;
const at = s => new Date(s);
const peak = (year, id) => api.meteorPeaksForYear(year).find(s => s.id === id);

test("nine showers, published annual overrides, cached fallback after 2027", () => {
  assert.equal(api.METEOR_SHOWERS.length, 9);
  assert.equal(new Set(api.METEOR_SHOWERS.map(s => s.id)).size, 9);
  assert.equal(peak(2026, "GEM").peakMs, Date.parse("2026-12-14T14:00:00Z"));
  assert.equal(peak(2026, "GEM").source, "imo-2026");
  assert.equal(peak(2027, "QUA").peakMs, Date.parse("2027-01-04T03:25:00Z"));
  assert.equal(peak(2027, "PER").zhr, 110);
  assert.equal(peak(2027, "ETA").source, "solar-longitude");
  assert.equal(peak(2028, "GEM").source, "solar-longitude");
  assert.strictEqual(api.meteorPeaksForYear(2028), api.meteorPeaksForYear(2028));
});
test("geometric J2000 solver independently agrees with IMO nominal maxima", () => {
  for (const year of [2026, 2027]) {
    for (const shower of api.METEOR_SHOWERS) {
      const forecast = api.METEOR_FORECASTS[year][shower.id];
      if (!forecast) continue;
      const ms = api.meteorComputedPeak(year, shower);
      assert.ok(Math.abs(ms - Date.parse(forecast.utc)) < (shower.id === "PER" ? 2 : 0.75) * hour,
        year + " " + shower.id + " " + new Date(ms).toISOString());
    }
  }
  for (const year of [2025, 2028, 2029, 2035, 2050]) {
    for (const shower of api.meteorPeaksForYear(year)) {
      const d = new Date(shower.peakMs);
      assert.equal(d.getUTCFullYear(), year);
      assert.ok(Math.abs(api.meteorSolarLongitude(d) - shower.lon) < 0.00001, shower.id);
    }
  }
});
test("local night continues across midnight and ends during daytime", () => {
  const max = new Date(peak(2027, "QUA").peakMs);
  const midnight = api.meteorNightAnchor(max);
  const evening = new Date(midnight); evening.setHours(-2, 0, 0, 0);
  const morning = new Date(midnight); morning.setHours(2, 0, 0, 0);
  assert.equal(api.meteorNightAnchor(evening).getTime(), api.meteorNightAnchor(morning).getTime());
  assert.equal(api.meteorShowerForNight(evening).id, "QUA");
  assert.equal(api.meteorShowerForNight(morning).id, "QUA");
  const day = new Date(midnight); day.setHours(12, 0, 0, 0);
  assert.equal(api.meteorShowerForNight(day), null);
  const away = new Date(midnight); away.setDate(away.getDate() + 4); away.setHours(2);
  assert.equal(api.meteorShowerForNight(away), null);
});
test("actual twilight, polar conditions, and latitude eligibility", () => {
  const maryland = { lat: 39.1, lon: -77.2 };
  assert.ok(api.meteorIsNight(at("2026-12-14T01:30:00Z"), maryland));
  assert.equal(api.meteorIsNight(at("2026-12-14T17:00:00Z"), maryland), false);
  assert.ok(api.meteorIsNight(at("2026-12-14T12:00:00Z"), { lat: 89, lon: 0 }));
  assert.equal(api.meteorIsNight(at("2026-12-14T00:00:00Z"), { lat: -89, lon: 0 }), false);
  assert.equal(api.meteorShowerForNight(at("2026-12-14T01:30:00Z"), maryland).id, "GEM");
  assert.equal(api.meteorShowerForNight(at("2026-12-14T00:00:00Z"), { lat: -65, lon: 0 }), null);
});
test("strong showers keep the old cadence; weaker showers are gentler", () => {
  assert.equal(api.meteorIntervalMs(null, () => 0), 6000);
  assert.equal(api.meteorIntervalMs(peak(2026, "GEM"), () => 0), 6000);
  assert.equal(api.meteorIntervalMs(peak(2026, "ETA"), () => 0), 10000);
  assert.equal(api.meteorIntervalMs(peak(2026, "URS"), () => 0), 14000);
});
test("personal and festival effects take precedence over natural showers", () => {
  const now = at("2026-12-14T01:30:00Z"), loc = { lat: 39.1, lon: -77.2 };
  try {
    let state = api.computeSpecialDay(now, loc);
    assert.equal(state.anim, "meteors");
    assert.equal(state.note.en, "Geminids · near peak");
    api.setPersonal({ name: "Quiet day", effect: "dress" });
    assert.equal(api.computeSpecialDay(now, loc).anim, null);
    api.setPersonal({ name: "Birthday", effect: "confetti" });
    assert.equal(api.computeSpecialDay(now, loc).anim, "confetti");
    api.setPersonal(null);
    api.setFestival({ key: "test", zh: "节日", en: "Festival", dress: "warm", anim: "snow" });
    state = api.computeSpecialDay(now, loc);
    assert.equal(state.anim, "snow");
    assert.equal(state.note.en, "Festival today");
  } finally { api.setPersonal(null); api.setFestival(null); }
});
