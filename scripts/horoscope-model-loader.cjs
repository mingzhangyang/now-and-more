"use strict";
const HORO_BASELINE_SHA = "74519fb4f70ef4a0ba1b71b13948e7c173e9e494";
function loadHoroscope(astro, app, data = "", advice = "") {
  const start = app.indexOf("const TERM_VSOP_L0 =");
  const end = app.indexOf("function angDiffDeg(", start);
  // Historical pinned commits keep their original source; current
  // builds use the extracted production module, not a copied algorithm.
  const legacy = start >= 0 && end > start;
  if (!legacy && !app.includes("NAM_EPHEMERIS")) throw Error("Missing solar ephemeris");
  const ephemeris = legacy ? null : require("../js/ephemeris.js");
  const solarSource = legacy
    ? "const RAD=Math.PI/180,DAY_MS=86400000;\n" + app.slice(start,end)
    : "const { RAD, DAY_MS, sunApparentLongitudeDeg } = ephemeris;";
  return new Function("ephemeris", data+"\n"+advice+"\n"+solarSource+"\n"+astro+
    "\nreturn {scoreHoroscope,scoreHoroscopeSamples,scoreHoroscopeDay,horoscopeSky,planetPositions,horoscopeAspect,horoscopeAspectValue,horoscopeStars,HORO_DOMAINS,HORO_RULERS,HORO_BODIES,HORO_FACTORS,makeHoroscope,horoscopeFullText,horoscopeDomainCopy,"+
    (astro.includes("const HORO_V32") ? "HORO_V32,HORO_V31,HORO_ROLE_WEIGHTS,HORO_PAIR_WEIGHTS,horoscopePairRecords,horoscopeHouseRulers,horoscopeRoleWeight,horoscopeCombinationWeight,horoscopeRulerCopy,horoscopeCombinationCopy," : "")+
    (astro.includes("const HORO_V33") ? "HORO_V33,HORO_TIME_LAYERS,HORO_TIME_NEUTRAL,horoscopeTimeLayer,horoscopeTimeAdjust,horoscopeTimeTotals,horoscopeTimeChanges,horoscopeTimeSummaryCopy,horoscopeTimeDriver," : "")+
    "};")(ephemeris);
}

module.exports={loadHoroscope,HORO_BASELINE_SHA};
