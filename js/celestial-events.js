/* Now, and More — meteor and lunar/solar event calculations.
   The existing J2000 meteor model is preserved; the pinned MIT Astronomy
   Engine computes eclipses, true full moons and lunar apsides offline. */
"use strict";
const NAM_CELESTIAL = (() => {
  function validLocation(p) {
    return !!p && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 &&
      Number.isFinite(p.lon) && Math.abs(p.lon) <= 180;
  }
  function create(ephemeris, astronomy) {
    const { DAY_MS, RAD, subsolarPoint, sunApparentLongitudeTT, civilDeltaTSeconds,
      solveSolarTermInstant } = ephemeris;
    /* Annual visual showers: nominal peak solar longitude (J2000), approximate
       month/day for the numerical solver, typical ZHR, peak radiant declination.
       Source: J. Rendtel (ed.), IMO Meteor Shower Calendars 2026/2027, Table 5.
       These are descriptive parameters, not guarantees of local visibility. */
    const METEOR_SHOWERS = [
      { id: "QUA", zh: "象限仪座流星雨", en: "Quadrantids", lon: 283.15, month: 1, day: 3, zhr: 80, dec: 49 },
      { id: "LYR", zh: "天琴座流星雨", en: "Lyrids", lon: 32.32, month: 4, day: 22, zhr: 18, dec: 34 },
      { id: "ETA", zh: "宝瓶座η流星雨", en: "Eta Aquariids", lon: 45.5, month: 5, day: 6, zhr: 50, dec: -1 },
      { id: "SDA", zh: "南宝瓶座δ流星雨", en: "Southern Delta Aquariids", lon: 128, month: 7, day: 30, zhr: 25, dec: -16 },
      { id: "PER", zh: "英仙座流星雨", en: "Perseids", lon: 140, month: 8, day: 13, zhr: 100, dec: 58 },
      { id: "ORI", zh: "猎户座流星雨", en: "Orionids", lon: 208, month: 10, day: 21, zhr: 20, dec: 16 },
      { id: "LEO", zh: "狮子座流星雨", en: "Leonids", lon: 235.27, month: 11, day: 17, zhr: 15, dec: 22 },
      { id: "GEM", zh: "双子座流星雨", en: "Geminids", lon: 262.2, month: 12, day: 14, zhr: 150, dec: 33 },
      { id: "URS", zh: "小熊座流星雨", en: "Ursids", lon: 270.7, month: 12, day: 22, zhr: 10, dec: 76 },
    ];
    // Published UTC maxima, or midpoints of explicitly published peak ranges.
    // Date-only predictions and future years use the longitude model.
    // Update the small table as new IMO editions appear. See docs/meteor-showers.md.
    const METEOR_FORECASTS = {
      2026: {
        QUA: { utc: "2026-01-03T21:00:00Z" },
        LYR: { utc: "2026-04-22T19:40:00Z" },
        PER: { utc: "2026-08-13T03:00:00Z" }, // 02–04 UT
        LEO: { utc: "2026-11-17T23:45:00Z" },
        GEM: { utc: "2026-12-14T14:00:00Z" },
        URS: { utc: "2026-12-22T22:00:00Z" },
      },
      2027: {
        QUA: { utc: "2027-01-04T03:25:00Z" },
        LYR: { utc: "2027-04-23T01:40:00Z" },
        PER: { utc: "2027-08-13T09:00:00Z", zhr: 110 }, // 08–10 UT; 110+
        LEO: { utc: "2027-11-18T06:00:00Z" },
        GEM: { utc: "2027-12-14T20:00:00Z" },
        URS: { utc: "2027-12-23T04:00:00Z" },
      },
    };
    const meteorYearCache = new Map();
    function meteorSolarLongitude(date) {
      const jd = date.valueOf() / DAY_MS + 2440587.5;
      return sunApparentLongitudeTT(jd + civilDeltaTSeconds(1970 + (jd - 2440587.5) / 365.25) / 86400, true);
    }
    function meteorComputedPeak(year, shower) {
      return solveSolarTermInstant(shower.lon, Date.UTC(year, shower.month - 1, shower.day), meteorSolarLongitude).getTime();
    }
    function meteorPeaksForYear(year) {
      let peaks = meteorYearCache.get(year);
      if (!peaks) {
        peaks = METEOR_SHOWERS.map(shower => {
          const forecast = METEOR_FORECASTS[year]?.[shower.id];
          return { ...shower, peakMs: forecast ? Date.parse(forecast.utc) : meteorComputedPeak(year, shower),
            zhr: forecast?.zhr ?? shower.zhr, source: forecast ? "imo-" + year : "solar-longitude" };
        });
        meteorYearCache.set(year, peaks);
      }
      return peaks;
    }
    function meteorIsNight(date, location) {
      if (!location) return date.getHours() >= 19 || date.getHours() < 5;
      const sun = subsolarPoint(date);
      const lat = location.lat * RAD, dec = sun.lat * RAD;
      const sinAlt = Math.sin(lat) * Math.sin(dec) +
        Math.cos(lat) * Math.cos(dec) * Math.cos((location.lon - sun.lon) * RAD);
      return sinAlt <= Math.sin(-6 * RAD); // end of civil twilight, including polar day/night
    }
    function meteorNightAnchor(date) {
      // A night belongs to its local midnight, not two separate civil dates.
      // Calendar arithmetic (rather than adding 24 hours) also handles DST.
      const anchor = new Date(date);
      anchor.setHours(date.getHours() >= 12 ? 24 : 0, 0, 0, 0);
      return anchor;
    }
    function meteorShowerForNight(date, location = null) {
      if (!meteorIsNight(date, location)) return null;
      const anchor = meteorNightAnchor(date);
      const year = anchor.getUTCFullYear();
      let best = null, distance = DAY_MS;
      // At most two nights around each nominal/published maximum. Compare
      // the entire night to its midpoint so the effect cannot expire at midnight.
      for (const y of [year - 1, year, year + 1]) {
        for (const shower of meteorPeaksForYear(y)) {
          if (location && Math.abs(location.lat - shower.dec) >= 90) continue;
          const delta = Math.abs(shower.peakMs - anchor.getTime());
          if (delta < distance || (best && delta === distance && shower.zhr > best.zhr)) {
            best = shower;
            distance = delta;
          }
        }
      }
      return best;
    }
    function meteorIntervalMs(shower, random = Math.random) {
      // Decorative cadence, never a literal rendering of ZHR.
      if (!shower || shower.zhr >= 80) return 6000 + random() * 8000;
      if (shower.zhr >= 25) return 10000 + random() * 8000;
      return 14000 + random() * 10000;
    }

    const A = astronomy;
    const HOUR = 3600000;
    const AU_KM = 149597870.7;
    const eclipseYears = new Map(), localSolar = new Map(), fullMoonMonths = new Map(), superMoons = new Map();
    function remember(cache, key, value, limit = 8) {
      cache.set(key, value);
      if (cache.size > limit) cache.delete(cache.keys().next().value);
      return value;
    }
    function observer(p) { return new A.Observer(p.lat, p.lon, 0); }
    function altitude(body, date, obs) {
      const eq = A.Equator(body, date, obs, true, true);
      return A.Horizon(date, obs, eq.ra, eq.dec, "normal").altitude;
    }
    function eclipsesForYear(year) {
      if (eclipseYears.has(year)) return eclipseYears.get(year);
      const start = Date.UTC(year, 0, 1) - 2 * DAY_MS;
      const end = Date.UTC(year + 1, 0, 1) + 2 * DAY_MS;
      const result = { solar: [], lunar: [] };
      for (const [key, search] of [["solar", A.SearchGlobalSolarEclipse], ["lunar", A.SearchLunarEclipse]]) {
        let from = start;
        for (let i = 0; i < 8; i++) {
          const e = search(new Date(from));
          const peakMs = e.peak.date.getTime();
          if (peakMs >= end || peakMs < from) break;
          if (key === "solar" || e.kind === "total") result[key].push(e);
          from = peakMs + 2 * DAY_MS;
        }
      }
      return remember(eclipseYears, year, result);
    }
    function clamp(x) { return Math.max(0, Math.min(1, x)); }
    function contactIntensity(now, begin, peak, end) {
      return now <= peak ? clamp((now - begin) / Math.max(1, peak - begin)) :
        clamp((end - now) / Math.max(1, end - peak));
    }
    function solarEclipseAt(date, p, events) {
      const now = date.getTime();
      const global = events.find(e => Math.abs(now - e.peak.date.getTime()) < DAY_MS);
      if (!global) return null;
      const key = [global.peak.date.getTime(), p.lat, p.lon].join("|");
      const obs = observer(p);
      let local;
      if (localSolar.has(key)) local = localSolar.get(key);
      else {
        const found = A.SearchLocalSolarEclipse(new Date(global.peak.date.getTime() - 2 * DAY_MS), obs);
        local = Math.abs(found.peak.time.date.getTime() - global.peak.date.getTime()) < DAY_MS ? found : null;
        remember(localSolar, key, local, 12);
      }
      if (!local) return null;
      const begin = local.partial_begin.time.date.getTime(), end = local.partial_end.time.date.getTime();
      if (now < begin || now >= end || altitude("Sun", date, obs) <= 0) return null;
      const peak = local.peak.time.date.getTime();
      const central = local.total_begin && local.total_end &&
        now >= local.total_begin.time.date.getTime() && now < local.total_end.time.date.getTime();
      return { id: "solar-eclipse", kind: central ? local.kind : "partial", peakMs: peak,
        // The visual dimming envelope is artistic, not an irradiance forecast.
        strength: contactIntensity(now, begin, peak, end) * local.obscuration,
        note: { zh: "日食 · 当地可见", en: "Solar eclipse · locally visible" } };
    }
    function lunarEclipseAt(date, p, events) {
      const now = date.getTime();
      const event = events.find(e => Math.abs(now - e.peak.date.getTime()) < e.sd_total * 60000);
      if (!event || altitude("Moon", date, observer(p)) <= 0) return null;
      return { id: "lunar-eclipse", kind: "total", peakMs: event.peak.date.getTime(),
        strength: 1, note: { zh: "月全食 · 当地可见", en: "Total lunar eclipse · locally visible" } };
    }
    function fullMoonsInMonth(date) {
      // The second full moon is defined by the local Gregorian month,
      // not a UTC month. Key includes the actual start/end instants.
      const start = new Date(date.getFullYear(), date.getMonth(), 1).getTime();
      const end = new Date(date.getFullYear(), date.getMonth() + 1, 1).getTime();
      const key = start + ":" + end;
      if (fullMoonMonths.has(key)) return fullMoonMonths.get(key);
      const list = [];
      let from = start;
      for (let i = 0; i < 3 && from < end; i++) {
        const p = A.SearchMoonPhase(180, new Date(from), (end - from) / DAY_MS + 0.001);
        if (!p || p.date.getTime() >= end) break;
        const peakMs = p.date.getTime();
        if (peakMs < from) break;
        list.push({ peakMs, blue: list.length === 1 });
        from = peakMs + DAY_MS;
      }
      return remember(fullMoonMonths, key, list, 12);
    }
    function superMoonInfo(peakMs) {
      if (superMoons.has(peakMs)) return superMoons.get(peakMs);
      const t = new Date(peakMs);
      const moon = A.GeoMoon(t);
      const distanceKm = Math.hypot(moon.x, moon.y, moon.z) * AU_KM;
      let apsis = A.SearchLunarApsis(new Date(peakMs - 35 * DAY_MS));
      const nearest = [null, null];
      for (let i = 0; i < 8 && apsis.time.date.getTime() <= peakMs + 35 * DAY_MS; i++) {
        const prev = nearest[apsis.kind];
        if (!prev || Math.abs(apsis.time.date.getTime() - peakMs) < Math.abs(prev.time.date.getTime() - peakMs))
          nearest[apsis.kind] = apsis;
        apsis = A.NextLunarApsis(apsis);
      }
      const perigee = nearest[0]?.dist_km, apogee = nearest[1]?.dist_km;
      // No official threshold exists. Use the nearest apsides and the
      // closest 10% of their distance range (a documented 90% convention).
      const thresholdKm = perigee + 0.1 * (apogee - perigee);
      return remember(superMoons, peakMs, { distanceKm, thresholdKm,
        super: Number.isFinite(thresholdKm) && distanceKm <= thresholdKm }, 24);
    }
    function moonEventAt(date, precise, approximate) {
      if (!meteorIsNight(date, approximate)) return null;
      const now = date.getTime(), anchor = meteorNightAnchor(date);
      // Search adjacent months too: a full moon near a month/year boundary
      // must keep the blue-moon identity of the month of the exact phase.
      const moons = [-1, 0, 1].flatMap(i => fullMoonsInMonth(new Date(date.getFullYear(), date.getMonth() + i, 15)));
      const full = moons.find(m => Math.abs(m.peakMs - anchor.getTime()) < DAY_MS &&
        Math.abs(m.peakMs - now) < 36 * HOUR);
      if (!full) return null;
      const info = superMoonInfo(full.peakMs);
      if (!full.blue && !info.super) return null;
      if (validLocation(precise) && altitude("Moon", date, observer(precise)) <= 0) return null;
      return { id: full.blue ? "blue-moon" : "supermoon", peakMs: full.peakMs, strength: 1,
        blue: full.blue, super: info.super, distanceKm: info.distanceKm,
        note: full.blue && info.super ? { zh: "超级蓝月", en: "Super blue moon" } :
          full.blue ? { zh: "蓝月 · 本月第二次满月", en: "Blue moon · second full moon this month" } :
            { zh: "超级月亮 · 近地点满月", en: "Supermoon · near perigee" } };
    }
    function eventAt(date, precise = null, approximate = precise) {
      if (!A || !Number.isFinite(date.getTime())) return null;
      // Never imply local eclipse visibility from a timezone/city guess.
      // A failure in optional calculations must not stop the clock.
      try {
        if (validLocation(precise)) {
          const events = eclipsesForYear(date.getUTCFullYear());
          const solar = solarEclipseAt(date, precise, events.solar);
          if (solar) return solar;
          const lunar = lunarEclipseAt(date, precise, events.lunar);
          if (lunar) return lunar;
        }
        return moonEventAt(date, precise, approximate);
      } catch (_) { return null; }
    }
    return { METEOR_SHOWERS, METEOR_FORECASTS, meteorSolarLongitude, meteorComputedPeak,
      meteorPeaksForYear, meteorIsNight, meteorNightAnchor, meteorShowerForNight, meteorIntervalMs,
      eventAt, fullMoonsInMonth, superMoonInfo, eclipsesForYear };
  }
  return { create, validLocation };
})();
if (typeof module === "object" && module.exports) module.exports = NAM_CELESTIAL;
