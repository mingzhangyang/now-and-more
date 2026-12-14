/* Now, and More — NAM_SPECIAL_DAYS. */
"use strict";
const NAM_SPECIAL_DAYS = (() => {
  const TERM_ANIM = { "立春": "petals", "惊蛰": "thunder", "白露": "dew", "霜降": "frost", "立秋": "leaves", "大雪": "snow", "小寒": "snow", "大寒": "snow" };
  const FESTIVALS = {
    chuxi:     { key: "chuxi",     zh: "除夕",   en: "Chinese New Year's Eve",  dress: "redgold", anim: null },
    chunjie:   { key: "chunjie",   zh: "春节",   en: "Chinese New Year",        dress: "redgold", anim: null },
    yuanxiao:  { key: "yuanxiao",  zh: "元宵节", en: "Lantern Festival",        dress: "redgold", anim: null },
    qingming:  { key: "qingming",  zh: "清明",   en: "Qingming Festival",       dress: "green",   anim: "petals" },
    duanwu:    { key: "duanwu",    zh: "端午",   en: "Dragon Boat Festival",    dress: "green",   anim: null },
    qixi:      { key: "qixi",      zh: "七夕",   en: "Qixi Festival",           dress: "warm",    anim: null },
    zhongqiu:  { key: "zhongqiu",  zh: "中秋",   en: "Mid-Autumn Festival",     dress: "moon",    anim: null },
    chongyang: { key: "chongyang", zh: "重阳",   en: "Double Ninth Festival",   dress: "amber",   anim: "leaves" },
    dongzhi:   { key: "dongzhi",   zh: "冬至",   en: "Dongzhi, the Winter Solstice", dress: null, anim: "snow" },
    yuandan:   { key: "yuandan",   zh: "元旦",   en: "New Year's Day",          dress: "redgold", anim: null },
    // A fixed Gregorian day of flowers, balloons and streamers. No date
    // note: the date line already shows the date, and the day keeps its
    // reason to itself.
    jul11:     { key: "jul11",     zh: "7月11日", en: "July 11",                dress: "warm",    anim: "celebration",
                 note: null },
  };

  /* Lunar (month, day, leap) of the local date — the almanac's own lunar
     calendar (lunarDate, js/lunar.js). */
  function lunarParts(date, lunarDate) {
    const l = lunarDate(date);
    return { month: l.month, day: l.day, leap: l.leap };
  }
  function seasonOf(date, ephemeris) {
    const deg = ephemeris.sunApparentLongitudeDeg(date);
    if (deg >= 315 || deg < 45) return "spring";
    if (deg < 135) return "summer";
    if (deg < 225) return "autumn";
    return "winter";
  }
  function lunarFestivalOn(date, lunarDate) {
    const lp = lunarParts(date, lunarDate);
    if (!lp.leap) {
      if (lp.month === 1 && lp.day === 1) return FESTIVALS.chunjie;
      if (lp.month === 1 && lp.day === 15) return FESTIVALS.yuanxiao;
      if (lp.month === 5 && lp.day === 5) return FESTIVALS.duanwu;
      if (lp.month === 7 && lp.day === 7) return FESTIVALS.qixi;
      if (lp.month === 8 && lp.day === 15) return FESTIVALS.zhongqiu;
      if (lp.month === 9 && lp.day === 9) return FESTIVALS.chongyang;
    }
    if (lp.month === 12) {
      // 除夕： the last day of the lunar year — tomorrow is 正月初一.
      const tm = lunarParts(new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1), lunarDate);
      if (tm.month === 1 && tm.day === 1 && !tm.leap) return FESTIVALS.chuxi;
    }
    return null;
  }

  function matchPersonalDay(date, myDays, lunarDate) {
    let lp = null;
    for (const d of myDays) {
      if (d.cal === "solar") {
        if (date.getMonth() + 1 === d.month && date.getDate() === d.day) return d;
      } else {
        if (!lp) lp = lunarParts(date, lunarDate);
        if (!lp.leap && lp.month === d.month && lp.day === d.day) return d;
      }
    }
    return null;
  }

  function localHM(instant) {
    const d = new Date(Math.round(instant.getTime() / 60000) * 60000);
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }
  function newYearWindow(date) {
    return date.getMonth() === 0 && date.getDate() === 1 && date.getHours() === 0 &&
      date.getMinutes() === 0 && date.getSeconds() < 10;
  }
  function stamp(date) {
    return Math.floor(date.getTime() / 60000) + ":" + date.getTimezoneOffset() + ":" + Number(newYearWindow(date));
  }
  /* Precedence: a personal day outranks a festival, which outranks a bare
     solar-term day — for the note, the dressing and the animation alike.
     A dressing-only personal day also silences a shower that night: it is
     their day, kept calm the way they chose. */
  function computeSpecialDay(date, { ephemeris, celestial, lunarDate, termInfo, myDays = [], location = null, preciseLocation = null }) {
    const season = seasonOf(date, ephemeris);
    const termDay = termInfo.today ? termInfo.today.name : null;
    let festival = lunarFestivalOn(date, lunarDate);
    if (!festival && termDay === "清明") festival = FESTIVALS.qingming;
    if (!festival && termDay === "冬至") festival = FESTIVALS.dongzhi;
    if (!festival && date.getMonth() === 0 && date.getDate() === 1) festival = FESTIVALS.yuandan;
    if (!festival && date.getMonth() === 6 && date.getDate() === 11) festival = FESTIVALS.jul11;
    const personal = matchPersonalDay(date, myDays, lunarDate);
    const meteorShower = celestial.meteorShowerForNight(date, location);
    const showerTonight = !!meteorShower;
    let note = null, dress = null, anim = null;
    if (personal) {
      note = { zh: `今日「${personal.name}」`, en: `Today: ${personal.name}` };
      dress = "warm";
      if (personal.effect !== "dress") anim = personal.effect;
    } else if (festival) {
      note = "note" in festival
        ? (festival.note && { ...festival.note })
        : { zh: `今日${festival.zh}`, en: `${festival.en} today` };
      // 清明 and 冬至 arrive via a term crossing: name its exact moment.
      if ((festival.key === "qingming" || festival.key === "dongzhi") && termInfo.today) {
        const hm = localHM(termInfo.today.instant);
        note = { zh: `${note.zh} · 交节于 ${hm}`, en: `${note.en} · begins ${hm}` };
      }
      dress = festival.dress;
      anim = festival.anim;
    } else if (termDay) {
      const hm = localHM(termInfo.today.instant);
      note = {
        zh: `今日${termDay} · 交节于 ${hm}`,
        en: `${termInfo.today.nameEn} today · begins ${hm}`,
      };
      anim = TERM_ANIM[termDay] || null;
    }
    let event = null, fireworkYear = null;
    if (!anim && !personal) {
      if (newYearWindow(date)) {
        anim = "fireworks";
        fireworkYear = date.getFullYear();
      } else {
        event = celestial.eventAt(date, preciseLocation, location);
        if (event) {
          anim = event.id;
          if (!note) note = event.note;
        } else if (showerTonight) {
          anim = "meteors";
          if (!note) note = { zh: meteorShower.zh + " · 近峰值", en: meteorShower.en + " · near peak" };
        }
      }
    }
    return { season, termDay, festival, personal, showerTonight, meteorShower, note, dress, anim, event, fireworkYear };
  }


  return { TERM_ANIM, FESTIVALS, lunarParts, lunarFestivalOn, matchPersonalDay, seasonOf, newYearWindow, stamp, computeSpecialDay };
})();
if (typeof module === "object" && module.exports) module.exports = NAM_SPECIAL_DAYS;
