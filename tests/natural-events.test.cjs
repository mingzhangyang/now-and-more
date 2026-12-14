"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const ephemeris = require("../js/ephemeris.js");
const Astronomy = require("../vendor/astronomy-engine/2.1.19/astronomy.browser.min.js");
const { create, validLocation } = require("../js/celestial-events.js");
const special = require("../js/special-days.js");
const api = create(ephemeris, Astronomy);
const at = s => new Date(s);
const dallas = {lat: 32.78, lon: -96.8};
const maryland = {lat: 39.1, lon: -77.2};
const tokyo = {lat: 35.68, lon: 139.69};
const sydney = {lat: -33.87, lon: 151.21};

test("solar eclipse uses local contacts, visible altitude, and previously granted position", () => {
  const t = at("2024-04-08T18:42:00Z");
  const event = api.eventAt(t, dallas, dallas);
  assert.equal(event.id, "solar-eclipse");
  assert.equal(event.kind, "total");
  assert.ok(event.strength > .95 && event.strength <= 1);
  assert.equal(api.eventAt(at("2024-04-08T18:00:00Z"), dallas, dallas).kind, "partial");
  assert.equal(api.eventAt(at("2024-04-08T16:00:00Z"), dallas, dallas), null);
  assert.equal(api.eventAt(at("2024-04-08T21:00:00Z"), dallas, dallas), null);
  assert.equal(api.eventAt(t, tokyo, tokyo), null);
  assert.equal(api.eventAt(t, null, dallas), null);
  assert.equal(api.eventAt(t, {lat: NaN, lon: -96.8}, dallas), null);
  const partial = api.eventAt(at("2026-08-12T17:52:00Z"), maryland, maryland);
  assert.equal(partial.kind, "partial");
  assert.ok(partial.strength > 0 && partial.strength < .1);
});
test("total lunar eclipse is only copper during visible totality", () => {
  const t = at("2025-03-14T06:59:00Z");
  const event = api.eventAt(t, maryland, maryland);
  assert.equal(event.id, "lunar-eclipse");
  assert.equal(event.kind, "total");
  assert.ok(Math.abs(event.peakMs - Date.parse("2025-03-14T06:59:00Z")) < 4 * 60000);
  assert.equal(api.eventAt(t, sydney, sydney), null);
  assert.equal(api.eventAt(t, null, maryland), null);
  assert.equal(api.eventAt(at("2025-03-14T05:30:00Z"), maryland, maryland), null);
  // Partial and penumbral lunar eclipses must not produce a blood moon.
  assert.notEqual(api.eventAt(at("2026-08-28T04:14:00Z"), maryland, maryland)?.id, "lunar-eclipse");
  assert.notEqual(api.eventAt(at("2027-02-20T23:14:00Z"), maryland, maryland)?.id, "lunar-eclipse");
});
test("future eclipse years are solved rather than hard-coded", () => {
  const e = api.eclipsesForYear(2027);
  assert.ok(e.solar.some(x => x.kind === "total" && x.peak.date.toISOString().startsWith("2027-08-02")));
  assert.ok(e.solar.some(x => x.kind === "annular" && x.peak.date.toISOString().startsWith("2027-02-06")));
  assert.equal(e.lunar.length, 0);
  assert.ok(api.eclipsesForYear(2028).lunar.some(x => x.peak.date.toISOString().startsWith("2028-12-31")));
  assert.strictEqual(api.eclipsesForYear(2027), e);
});
test("supermoon uses actual full moon distance and nearest lunar apsides", () => {
  const t = at("2026-12-24T01:28:00Z");
  const result = api.eventAt(t, maryland, maryland);
  assert.equal(result.id, "supermoon");
  assert.ok(Math.abs(result.peakMs - t.getTime()) < 2 * 60000);
  assert.ok(result.distanceKm > 356000 && result.distanceKm < 357500);
  const info = api.superMoonInfo(result.peakMs);
  assert.equal(info.super, true);
  assert.ok(info.distanceKm <= info.thresholdKm);
  const far = api.superMoonInfo(Date.parse("2026-05-31T08:45:48Z"));
  assert.equal(far.super, false);
  assert.ok(far.distanceKm > 405000);
});
test("blue moon is the second full moon of the local Gregorian month", () => {
  const prev = process.env.TZ;
  try {
    process.env.TZ = "America/New_York";
    const may = api.fullMoonsInMonth(new Date(2026, 4, 15));
    assert.equal(may.length, 2);
    assert.equal(may[0].blue, false);
    assert.equal(may[1].blue, true);
    const event = api.eventAt(at("2026-05-31T03:00:00Z"), maryland, maryland);
    assert.equal(event.id, "blue-moon");
    assert.equal(event.blue, true);
    assert.equal(event.super, false);
    process.env.TZ = "UTC";
    const utc = api.fullMoonsInMonth(new Date(2028, 11, 15));
    assert.equal(utc.length, 2);
    assert.equal(utc[1].blue, true);
    process.env.TZ = "Asia/Tokyo";
    const jp = api.fullMoonsInMonth(new Date(2028, 11, 15));
    assert.equal(jp.length, 1);
    assert.equal(jp[0].blue, false);
    const jan = api.fullMoonsInMonth(new Date(2029, 0, 15));
    assert.equal(jan[0].blue, false);
    assert.equal(new Date(jan[0].peakMs).getMonth(), 0);
  } finally {
    if (prev === undefined) delete process.env.TZ; else process.env.TZ = prev;
  }
});
const normalLunar = () => ({ month: 10, day: 7, leap: false });
const none = { meteorShowerForNight: () => null, eventAt: () => null };
const context = (opts = {}) => ({
  ephemeris, celestial: none, lunarDate: normalLunar, termInfo: {today:null}, ...opts
});
test("the three added solar terms activate their own decorations", () => {
  const terms = [[345, "惊蛰", "Jingzhe", "thunder"], [165, "白露", "Bailu", "dew"], [210, "霜降", "Shuangjiang", "frost"]];
  for (const [angle, name, nameEn, anim] of terms) {
    const instant = ephemeris.solarTermInstantsForYear(2027).find(x => x.angle === angle).instant;
    const state = special.computeSpecialDay(instant, context({termInfo:{today:{name,nameEn,instant}}}));
    assert.equal(state.anim, anim);
    assert.ok(state.note.zh.includes(name));
    assert.ok(state.note.en.includes(nameEn));
  }
});
test("scheduler preserves personal and festival precedence and one midnight window", () => {
  const t = new Date(2027, 0, 1, 0, 0, 0);
  const event = {id: "solar-eclipse", strength: 1, note: {zh:"日食",en:"Eclipse"}};
  const celestial = {meteorShowerForNight: () => null, eventAt: () => event};
  const state = special.computeSpecialDay(t, context({celestial}));
  assert.equal(state.anim, "fireworks");
  assert.equal(state.fireworkYear, 2027);
  assert.equal(state.festival.key, "yuandan");
  assert.equal(state.note.en, "New Year's Day today");
  assert.equal(special.newYearWindow(new Date(2027, 0, 1, 0, 0, 9)), true);
  assert.equal(special.newYearWindow(new Date(2027, 0, 1, 0, 0, 10)), false);
  assert.notEqual(special.stamp(t), special.stamp(new Date(2027, 0, 1, 0, 0, 10)));
  assert.equal(special.computeSpecialDay(new Date(2027, 0, 1, 12), context({celestial})).anim, "solar-eclipse");
  const personal = {cal:"solar", month:1, day:1, effect:"dress", name:"Quiet"};
  assert.equal(special.computeSpecialDay(t, context({celestial,myDays:[personal]})).anim, null);
  assert.equal(special.computeSpecialDay(t, context({celestial,myDays:[{...personal,effect:"confetti"}]})).anim, "confetti");
  assert.equal(special.computeSpecialDay(t, context({celestial,lunarDate:()=>({month:9,day:9,leap:false})})).anim, "leaves");
});
test("missing optional astronomy engine leaves the existing meteor calculation available", () => {
  const fallback = create(ephemeris, null);
  assert.equal(fallback.eventAt(at("2024-04-08T18:42:00Z"), dallas, dallas), null);
  assert.equal(fallback.meteorShowerForNight(at("2026-12-14T01:30:00Z"), maryland).id, "GEM");
  assert.equal(validLocation({lat:91,lon:0}), false);
  assert.equal(validLocation({lat:0,lon:0}), true);
});
test("July 11 is a fixed celebration day that yields to a personal day", () => {
  const t = new Date(2026, 6, 11, 10, 20);
  const event = {id: "supermoon", strength: 1, note: {zh:"超级月亮",en:"Supermoon"}};
  const celestial = {meteorShowerForNight: () => null, eventAt: () => event};
  const state = special.computeSpecialDay(t, context({celestial}));
  assert.equal(state.festival.key, "jul11");
  assert.equal(state.anim, "celebration");
  assert.equal(state.dress, "warm");
  assert.deepEqual(state.note, {zh: "今日 · 7月11日", en: "Today · July 11"});
  for (const year of [2027, 2030, 2035]) {
    assert.equal(special.computeSpecialDay(new Date(year, 6, 11, 23, 59), context({celestial})).anim, "celebration");
  }
  assert.equal(special.computeSpecialDay(new Date(2026, 6, 10, 23, 59), context({celestial})).anim, "supermoon");
  assert.equal(special.computeSpecialDay(new Date(2026, 6, 12, 0, 0), context({celestial})).anim, "supermoon");
  const personal = {cal:"solar", month:7, day:11, effect:"snow", name:"Mine"};
  const mine = special.computeSpecialDay(t, context({celestial,myDays:[personal]}));
  assert.equal(mine.anim, "snow");
  assert.equal(mine.note.en, "Today: Mine");
  assert.equal(special.computeSpecialDay(t, context({celestial,myDays:[{...personal,effect:"dress"}]})).anim, null);
});
