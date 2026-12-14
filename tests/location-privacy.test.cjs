"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const policy = fs.readFileSync(path.join(__dirname, "../privacy.html"), "utf8");

function locationSection(lang, heading) {
  const block = policy.split(`<div data-lang="${lang}">`)[1]?.split("</div>")[0];
  assert.ok(block, `Missing ${lang} privacy policy`);
  const section = block.split(`<h2>${heading}</h2>`)[1]?.split("<h2>")[0];
  assert.ok(section, `Missing ${lang} location disclosure`);
  return section;
}

test("Chinese location policy discloses meteor reuse and its privacy boundaries", () => {
  const section = locationSection("zh", "位置（可选，用于「星空」插画与天文特效）");
  assert.match(section, /本次浏览期间此前获准取得的位置/);
  assert.match(section, /即使此刻没有显示「星空」卡片/);
  assert.match(section, /当地暮光与流星雨的可见条件/);
  assert.match(section, /页面内存及浏览器的会话存储（sessionStorage）/);
  assert.match(section, /只在本机计算，绝不发送到任何服务器/);
  assert.match(section, /流星特效不会另外申请定位权限/);
  assert.match(section, /浏览器时区对应的城市.*本地时钟/);
  assert.match(section, /日月食必须有此前获准的位置/);
  assert.match(section, /不会以时区城市代替真实位置/);
  assert.match(section, /所有天文特效均不会另行请求定位/);
});

test("English location policy discloses meteor reuse and its privacy boundaries", () => {
  const section = locationSection("en", "Location (optional, for the “Night Sky” illustration and astronomical effects)");
  assert.match(section, /reuse a position previously obtained with your permission during this browsing session/);
  assert.match(section, /even when no “Night Sky” card is displayed/);
  assert.match(section, /local twilight and meteor shower visibility conditions/);
  assert.match(section, /page memory and browser session storage \(sessionStorage\)/);
  assert.match(section, /calculations on your device, and never sent to any server/);
  assert.match(section, /meteor effects do not request location permission themselves/i);
  assert.match(section, /city matching your browser’s time zone, or your local clock/);
  assert.match(section, /Eclipses require a previously granted position for local visibility/);
  assert.match(section, /a timezone city is never a substitute/);
  assert.match(section, /No astronomical effect requests additional location permission/);
});
