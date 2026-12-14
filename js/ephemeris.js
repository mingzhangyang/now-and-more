/* Now, and More — NAM_EPHEMERIS. */
"use strict";
const NAM_EPHEMERIS = (() => {
  /* ================= Solar calculation (compact, after SunCalc) ================= */
  const RAD = Math.PI / 180;
  const DAY_MS = 86400000;
  const J1970 = 2440588;
  const J2000 = 2451545;
  const OBLIQUITY = RAD * 23.4397;

  function toDays(date) { return date.valueOf() / DAY_MS - 0.5 + J1970 - J2000; }
  function fromJulian(j) { return new Date((j + 0.5 - J1970) * DAY_MS); }
  function solarMeanAnomaly(d) { return RAD * (357.5291 + 0.98560028 * d); }
  function eclipticLongitude(m) {
    const c = RAD * (1.9148 * Math.sin(m) + 0.02 * Math.sin(2 * m) + 0.0003 * Math.sin(3 * m));
    return m + c + RAD * 102.9372 + Math.PI;
  }
  function declination(l) { return Math.asin(Math.sin(OBLIQUITY) * Math.sin(l)); }
  function siderealTime(d, lw) { return RAD * (280.16 + 360.9856235 * d) - lw; }
  function solarTransitJ(ds, m, l) { return J2000 + ds + 0.0053 * Math.sin(m) - 0.0069 * Math.sin(2 * l); }

  /* The point on Earth where the Sun is overhead at `date`, in degrees
     (lon east-positive, −180…180). Same compact model as sunTimes, so the
     globe's day/night line agrees with the sunrise and sunset on the card. */
  function subsolarPoint(date) {
    const d = toDays(date);
    const l = eclipticLongitude(solarMeanAnomaly(d));
    const ra = Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY), Math.cos(l));
    const lon = (ra - siderealTime(d, 0)) / RAD;
    return { lat: declination(l) / RAD, lon: ((lon % 360) + 540) % 360 - 180 };
  }

  /* Returns { sunrise: Date|null, sunset: Date|null, dayMinutes, polar: null|'day'|'night' } */
  function sunTimes(date, lat, lon) {
    const lw = RAD * -lon;
    const phi = RAD * lat;
    const d = toDays(date);
    const n = Math.round(d - 0.0009 - lw / (2 * Math.PI));
    const ds = 0.0009 + lw / (2 * Math.PI) + n;
    const m = solarMeanAnomaly(ds);
    const l = eclipticLongitude(m);
    const dec = declination(l);
    const jNoon = solarTransitJ(ds, m, l);
    const h0 = RAD * -0.833;
    const cosH = (Math.sin(h0) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    if (cosH > 1) return { sunrise: null, sunset: null, dayMinutes: 0, polar: "night" };
    if (cosH < -1) return { sunrise: null, sunset: null, dayMinutes: 1440, polar: "day" };
    const w = Math.acos(cosH);
    const a = 0.0009 + (w + lw) / (2 * Math.PI) + n;
    const jSet = solarTransitJ(a, m, l);
    const jRise = jNoon - (jSet - jNoon);
    const sunrise = fromJulian(jRise);
    const sunset = fromJulian(jSet);
    return {
      sunrise,
      sunset,
      dayMinutes: Math.round((sunset - sunrise) / 60000),
      polar: null,
    };
  }

  /* ================= Moon phase ================= */
  const MOON_GLYPHS = ["🌑", "🌒", "🌓", "🌔", "🌕", "🌖", "🌗", "🌘"];
  function moonPhase(date) {
    const synodic = 29.530588853;
    const knownNewMoon = Date.UTC(2000, 0, 6, 18, 14) / DAY_MS;
    const days = date.valueOf() / DAY_MS - knownNewMoon;
    const age = ((days % synodic) + synodic) % synodic;
    const illum = Math.round(((1 - Math.cos((2 * Math.PI * age) / synodic)) / 2) * 100);
    const idx = Math.floor(((age / synodic) * 8 + 0.5)) % 8;
    return { age: Math.floor(age), illum, idx, glyph: MOON_GLYPHS[idx] };
  }

  // Use the existing synchronous approximate illumination calculation.
  // At >= 98% (roughly three days around full moon), give the moon
  // four tickets and each other form one; otherwise keep equal odds.
  function chooseSkyForm(date, random = Math.random) {
    const forms = moonPhase(date).illum >= 98
      ? ["chart", "illustration", "moon", "moon", "moon", "moon"]
      : ["chart", "illustration", "moon"];
    return forms[Math.floor(random() * forms.length)];
  }

  /* ================= Precise solar terms （节气交节时刻） =================
     A solar term is an instant, not a date: the moment the Sun's APPARENT
     ecliptic longitude crosses a multiple of 15°. The SunCalc-grade
     longitude used for sunrise/sunset above can misplace a crossing by
     hours (it put the 2026 winter solstice on the wrong day), so terms get
     their own ephemeris: Meeus (Astronomical Algorithms, ch. 25) Keplerian
     core + the 19 largest non-Keplerian VSOP87D perturbation terms for
     longitude (App. III) + the matching R series (for aberration) + the
     four largest nutation terms (ch. 22). Crossings are solved in TT by
     Newton iteration and converted to UTC with a ΔT model. Verified
     against the Hong Kong Observatory's published tables: all 24 terms of
     2026 within 1.3 minutes (mean |dev| ≈ 0.52), and the 2025/2027
     solstices & equinoxes within ~1.1 minutes. */
  /* [A, B, C] triples: A·cos(B + C·τ), A in 1e-8 rad (longitude) or 1e-8 AU
     (distance), τ in Julian millennia of TT from J2000. */
  const TERM_VSOP_L0 = [
    [3497, 2.7441, 5753.3849], [3418, 2.8289, 3.5231], [3136, 3.6277, 77713.7715],
    [2676, 4.4181, 7860.4194], [2343, 6.1352, 3930.2097], [1324, 0.7425, 11506.7698],
    [1273, 2.0371, 529.6910], [1199, 1.1096, 1577.3435], [990, 5.233, 5884.927],
    [902, 2.045, 26.298], [857, 3.508, 398.149], [780, 1.179, 5223.694],
    [753, 2.533, 5507.553], [492, 4.205, 775.523], [357, 2.920, 0.067],
    [317, 5.849, 11790.629], [284, 1.899, 796.298], [271, 0.315, 10977.079],
    [243, 0.345, 5486.778],
  ];
  const TERM_VSOP_R0 = [
    [3084, 5.1985, 77713.7715], [1628, 1.1739, 5753.3849], [1576, 2.8469, 7860.4194],
    [925, 5.453, 11506.770], [542, 4.564, 3930.210], [472, 3.661, 5884.927],
    [346, 0.964, 5507.553], [329, 5.900, 5223.694], [307, 0.299, 5573.143],
  ];
  const ARCSEC_RAD = Math.PI / (180 * 3600);

  /* ΔT = TT − UT, in seconds, for the sky and horoscope positions
     (sunApparentLongitudeDeg): a quadratic through the IERS-observed values
     for 2000/2010/2020 (63.83 / 66.07 / 69.36 s), nearly level since. It is
     pinned by the horoscope regression tests and differs from
     civilDeltaTSeconds by under 0.4 s in 2000–2030. Calendar instants
     (solar terms, new moons) use civilDeltaTSeconds instead. */
  function deltaTSeconds(yearFloat) {
    if (yearFloat <= 2020) {
      const u = (yearFloat - 2010) / 10;
      return 66.07 + 2.76 * u + 0.53 * u * u;
    }
    return 69.36 + 0.03 * (yearFloat - 2020);
  }

  /* TT − UTC (civil time), in seconds: what turns an ephemeris instant (TT)
     into the clock time on which calendar days are decided. Civil time is
     UTC (Beijing time = UTC+8, GB/T 33661-2017), so:
     · from 1972 it is exactly 32.184 s + TAI−UTC (the leap-second table,
       IERS Bulletin C; 69.184 s since 2017-01-01). No leap second has been
       added since, and the 27th CGPM (2022, Resolution 4) decided to stop
       them by 2035, so 69.184 s is held for the future: future civil time
       is UTC as it now runs, the convention JPL Horizons also uses.
     · before 1972 UTC followed UT, so it is ΔT = TT − UT: observed values
       every five years 1900–1970 (Espenak & Meeus, "Polynomial expressions
       for Delta T", NASA 2006), interpolated linearly, joined to 1972.
     Earth's rotation (UT1) will drift from that UTC by a minute or two by
     2100; that drift matters for sunrise, not for which civil day holds a
     new moon or a solar term. Used for the solar terms and the lunar
     calendar's new moons (js/lunar.js); see docs/almanac-rules.md §1a. */
  const DELTA_T_TABLE = [
    -2.79, 3.86, 10.46, 17.20, 21.16, 23.62, 24.02, 23.93, 24.33, 26.77, // 1900 … 1945
    29.07, 31.07, 33.15, 35.73, 40.18,                                   // 1950 … 1970
  ];
  // Decimal years at which TAI − UTC stepped to 11, 12, … 37 s (10 s on 1972-01-01).
  const LEAP_SECOND_YEARS = [
    1972.5, 1973, 1974, 1975, 1976, 1977, 1978, 1979, 1980, 1981.5, 1982.5, 1983.5, 1985.5,
    1988, 1990, 1991, 1992.5, 1993.5, 1994.5, 1996, 1997.5, 1999, 2006, 2009, 2012.5, 2015.5, 2017,
  ];
  function civilDeltaTSeconds(yearFloat) {
    if (yearFloat >= 1972) {
      let leap = 10;
      for (const y of LEAP_SECOND_YEARS) if (yearFloat >= y) leap++;
      return 32.184 + leap;
    }
    if (yearFloat >= 1970) return 40.18 + (42.184 - 40.18) * (yearFloat - 1970) / 2;
    if (yearFloat <= 1900) return DELTA_T_TABLE[0];
    const x = (yearFloat - 1900) / 5, i = Math.floor(x);
    return DELTA_T_TABLE[i] + (DELTA_T_TABLE[i + 1] - DELTA_T_TABLE[i]) * (x - i);
  }

  /* Apparent ecliptic longitude of the Sun (degrees, 0..360) at a UTC
     instant (a JS Date). Includes aberration and nutation in longitude. */
  function sunApparentLongitudeDeg(date) {
    const jdUT = date.valueOf() / DAY_MS + 2440587.5;
    return sunApparentLongitudeTT(jdUT + deltaTSeconds(1970 + (jdUT - 2440587.5) / 365.25) / 86400);
  }
  /* The same at a civil (UTC) instant, with the calendar's TT − UTC. */
  function sunCivilLongitudeDeg(date) {
    const jdUT = date.valueOf() / DAY_MS + 2440587.5;
    return sunApparentLongitudeTT(jdUT + civilDeltaTSeconds(1970 + (jdUT - 2440587.5) / 365.25) / 86400);
  }
  /* …and at a Julian Ephemeris Day (TT). */
  function sunApparentLongitudeTT(jdTT, geometricJ2000 = false) {
    const T = (jdTT - 2451545) / 36525; // Julian centuries of TT from J2000
    const tau = T / 10;                 // Julian millennia
    const L0 = 280.46646 + T * (36000.76983 + 0.0003032 * T);
    const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    const Mr = M * RAD;
    const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mr)
      + (0.019993 - 0.000101 * T) * Math.sin(2 * Mr)
      + 0.000289 * Math.sin(3 * Mr);
    const nu = Mr + C * RAD; // true anomaly
    let R = 1.000001018 * (1 - e * e) / (1 + e * Math.cos(nu));
    let lon = (L0 + C) * RAD;
    for (const t of TERM_VSOP_L0) lon += t[0] * 1e-8 * Math.cos(t[1] + t[2] * tau);
    for (const t of TERM_VSOP_R0) R += t[0] * 1e-8 * Math.cos(t[1] + t[2] * tau);
    if (geometricJ2000) {
      // IMO uses the mean ecliptic/equinox J2000, not the apparent equinox
      // of date. Remove general precession in longitude (Meeus, ch. 21).
      const fixed = lon / RAD - (1.397 * T + 0.00031 * T * T);
      return ((fixed % 360) + 360) % 360;
    }
    lon -= 20.4898 * ARCSEC_RAD / R; // aberration
    // Nutation in longitude: the four largest terms (arcsec).
    const Om = (125.04452 - 1934.136261 * T) * RAD;
    const Ls = (280.4665 + 36000.7698 * T) * RAD;
    const Lm = (218.3165 + 481267.8813 * T) * RAD;
    lon += (-17.20 * Math.sin(Om) - 1.32 * Math.sin(2 * Ls)
      - 0.23 * Math.sin(2 * Lm) + 0.21 * Math.sin(2 * Om)) * ARCSEC_RAD;
    const deg = lon / RAD % 360;
    return deg < 0 ? deg + 360 : deg;
  }

  function angDiffDeg(a, b) {
    let d = (a - b) % 360;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return d;
  }

  /* The UTC instant at which the apparent longitude crosses angleDeg,
     Newton-solved from a guess within a couple of days of the truth.
     Converges to well under a second of time. */
  function solveSolarTermInstant(angleDeg, guessMs, longitude = sunCivilLongitudeDeg) {
    let t = guessMs;
    for (let i = 0; i < 40; i++) {
      const f = angDiffDeg(longitude(new Date(t)), angleDeg);
      if (Math.abs(f) < 1e-9) break;
      const h = 60000;
      const d = angDiffDeg(longitude(new Date(t + h)), longitude(new Date(t - h))) / (2 * h);
      if (!(d > 0)) break;
      const step = f / d;
      t -= step;
      if (Math.abs(step) < 50) break;
    }
    return new Date(t);
  }

  /* [angle, rough day-of-year] for the 24 crossings of a year, in calendar
     order from 小寒. Solved once per year and cached — a page left open
     only re-solves when it rolls into a year it has not seen. */
  const TERM_YEAR_GUESS = [
    [285, 5], [300, 20], [315, 35], [330, 49], [345, 64], [0, 79], [15, 94],
    [30, 110], [45, 125], [60, 141], [75, 156], [90, 172], [105, 188],
    [120, 204], [135, 219], [150, 235], [165, 250], [180, 266], [195, 281],
    [210, 296], [225, 311], [240, 326], [255, 341], [270, 356],
  ];
  const termYearCache = new Map();
  function solarTermInstantsForYear(year) {
    let list = termYearCache.get(year);
    if (list) return list;
    const jan1 = Date.UTC(year, 0, 1);
    list = TERM_YEAR_GUESS.map(([angle, doy]) => ({
      idx: (angle / 15) % 24, // index into SOLAR_TERMS / SOLAR_TERMS_EN
      angle,
      instant: solveSolarTermInstant(angle, jan1 + doy * DAY_MS),
    }));
    termYearCache.set(year, list);
    return list;
  }

  /* All crossings of the UTC years y−1 … y+1 around `date`, in time
     order (a window wide enough for any "last term before / first term
     after" question about a day). Shared by solarTermInfo and the
     almanac's 节月 helper so both read the very same instants. */
  function solarTermsAround(date) {
    const y = date.getUTCFullYear();
    return [
      ...solarTermInstantsForYear(y - 1),
      ...solarTermInstantsForYear(y),
      ...solarTermInstantsForYear(y + 1),
    ].sort((a, b) => a.instant - b.instant);
  }

  /* [dayStart, dayEnd) of the LOCAL civil day containing `date`. Every
     calendar decision in the almanac is made on this half-open interval:
     a crossing belongs to day D when D's local midnight ≤ instant < the
     next local midnight. */
  function localDayBounds(date) {
    return {
      dayStart: new Date(date.getFullYear(), date.getMonth(), date.getDate()),
      dayEnd: new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1),
    };
  }

  /* The term picture for the LOCAL day containing `date`:
     today   — the crossing whose local calendar date is that day, else null;
     next    — the first crossing on/after the next local midnight;
     current — the term in force on that day: today when a crossing
               falls on it, else the last crossing before it.
     Entries carry { idx, angle, instant, name, nameEn }. */
  function solarTermInfo(date, names, namesEn) {
    const all = solarTermsAround(date);
    const { dayStart, dayEnd } = localDayBounds(date);
    let today = null, next = null, current = null;
    for (const t of all) {
      if (t.instant >= dayEnd) { next = t; break; }
      current = t;
      if (t.instant >= dayStart) today = t;
    }
    const named = (t) => (t ? {
      idx: t.idx, angle: t.angle, instant: t.instant,
      name: names[t.idx], nameEn: namesEn[t.idx],
    } : null);
    return { today: named(today), next: named(next), current: named(current) };
  }

  /* The pentad (候) in force at `date`. Pentad i runs from the instant the
     Sun's apparent longitude reaches 5·i° to the instant it reaches 5·(i+1)°,
     solved with the same Newton solver as the solar terms, so a pentad that
     opens a term begins at exactly that term's instant. PENTADS (data.js)
     is indexed the same way, from the first pentad of 春分 at 0°.
     Returns { idx, start, next, nextIdx }. */
  function pentadInfo(date) {
    const lon = sunCivilLongitudeDeg(date);
    const angle = (Math.floor(lon / 5) * 5) % 360;
    const degPerMs = 360 / (365.2422 * DAY_MS);
    let start = solveSolarTermInstant(angle, date.getTime() - angDiffDeg(lon, angle) / degPerMs);
    // Guard the boundary: a longitude a hair past 5° can solve to an instant
    // a hair after `date`; step back one pentad if so.
    let idx = angle / 5;
    if (start > date) {
      idx = (idx + 71) % 72;
      start = solveSolarTermInstant(idx * 5, start.getTime() - 5 / degPerMs);
    }
    const nextIdx = (idx + 1) % 72;
    const next = solveSolarTermInstant(nextIdx * 5, start.getTime() + 5 / degPerMs);
    return { idx, start, next, nextIdx };
  }


  return { RAD, DAY_MS, subsolarPoint, sunTimes, moonPhase, chooseSkyForm, deltaTSeconds, civilDeltaTSeconds, sunApparentLongitudeDeg, sunCivilLongitudeDeg, sunApparentLongitudeTT, angDiffDeg, solveSolarTermInstant, solarTermInstantsForYear, solarTermsAround, localDayBounds, solarTermInfo, pentadInfo };
})();
if (typeof module === "object" && module.exports) module.exports = NAM_EPHEMERIS;
