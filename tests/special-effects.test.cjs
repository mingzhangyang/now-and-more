"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../js/special-effects.js");

function fixture(shared = new Map(), initial = {anim:null}, reduced = false, hidden = false) {
  let now = 0, next = 0, state = initial, frames = new Map(), visibleCalls = 0;
  const media = { matches: reduced, handler: null, addEventListener(_, fn) { this.handler = fn; } };
  const calls = [], events = {}, properties = new Map(), gradient = {addColorStop(){}};
  const context = new Proxy({}, {get(_, key) {
    if (key === "createRadialGradient" || key === "createLinearGradient") return () => gradient;
    return (...args) => calls.push([key, ...args]);
  }, set(){return true;}});
  const buttons = {};
  const canvas = {getContext: () => context, width: 0, height: 0};
  const button = id => buttons[id] ||= {classList:{toggle(){}}, handler:null, addEventListener(_,fn){this.handler=fn;}};
  const doc = {
    hidden,
    body: {dataset:{}, style:{setProperty:(k,v)=>properties.set(k,v),removeProperty:k=>properties.delete(k)}},
    documentElement:{dataset:{theme:"dark"}},
    getElementById(id){return id==="fx-canvas"?canvas:button(id);},
    addEventListener(name,fn){events[name]=fn;}
  };
  const win = {
    innerWidth:390,innerHeight:844,devicePixelRatio:3,
    performance:{now:()=>now},matchMedia:()=>media,addEventListener(){},
    requestAnimationFrame(fn){frames.set(++next,fn);return next;},
    cancelAnimationFrame(id){frames.delete(id);}
  };
  const storage = { getItem:k=>shared.get(k)??null,setItem:(k,v)=>shared.set(k,String(v)) };
  const debug = {};
  const controller = create({storage,getState:()=>state,debug,meteorIntervalMs:()=>6000,
    window:win,document:doc,onVisible:()=>{visibleCalls++;controller.sync();}});
  return {controller,doc,debug,calls,properties,shared,canvas,buttons,
    mode:()=>debug.animMode, count:()=>frames.size, visibleCalls:()=>visibleCalls,
    state:s=>{state=s;controller.sync();},
    advance(ms){now+=ms;const pending=[...frames.values()];frames.clear();for(const fn of pending)fn(now);},
    reduced:on=>{media.matches=on;media.handler();},
    hidden:on=>{doc.hidden=on;events.visibilitychange();}
  };
}
test("static effects use no animation loop and follow intensity, preferences and reduced motion", () => {
  const f = fixture();
  f.controller.resize();
  assert.equal(f.canvas.width, 780);
  for(const mode of ["solar-eclipse","lunar-eclipse","supermoon","blue-moon","frost"]) {
    f.state({anim:mode,event:{strength:.5}});
    assert.equal(f.mode(),mode);
    assert.equal(f.doc.body.dataset.event,mode);
    assert.equal(f.properties.get("--event-strength"),"0.5");
    assert.equal(f.count(),0);
  }
  f.reduced(true);
  assert.equal(f.mode(),null);
  assert.equal(f.doc.body.dataset.event,undefined);
  assert.equal(f.properties.has("--event-strength"),false);
  f.reduced(false);
  assert.equal(f.mode(),"frost");
  f.buttons["fx-off"].handler();
  assert.equal(f.controller.enabled(),false);
  assert.equal(f.doc.body.dataset.event,undefined);
  f.buttons["fx-on"].handler();
  assert.equal(f.mode(),"frost");
});
test("one animation loop for existing particles, dew and slow thunder; pause and refresh on foreground", () => {
  const f = fixture();
  for(const mode of ["snow","petals","leaves","confetti","meteors","dew","thunder","celebration"]) {
    f.state({anim:mode});
    f.controller.sync();
    assert.equal(f.count(),1,mode);
    f.advance(16);
    assert.equal(f.count(),1,mode);
    assert.equal(f.doc.body.dataset.event,undefined);
  }
  f.hidden(true);
  assert.equal(f.count(),0);
  f.hidden(false);
  assert.equal(f.visibleCalls(),1);
  assert.equal(f.count(),1);
  f.state({anim:null});
  assert.equal(f.count(),0);
  assert.equal(f.debug.particleCount,0);
});
test("New Year fireworks are one shot, are not recorded while hidden or disabled, and never replay on reload", () => {
  const storage = new Map(), state = {anim:"fireworks",fireworkYear:2027};
  const f = fixture(storage,state,false,true);
  f.controller.sync();
  assert.equal(f.count(),0);
  assert.equal(storage.has("nam-fireworks-2027"),false);
  f.hidden(false);
  assert.equal(f.mode(),"fireworks");
  assert.equal(storage.get("nam-fireworks-2027"),"1");
  f.advance(1000);
  assert.ok(f.debug.particleCount>0);
  f.advance(5000);
  assert.equal(f.count(),0);
  assert.equal(f.mode(),null);
  f.controller.sync();
  assert.equal(f.mode(),null);
  const reload = fixture(storage,state);
  reload.controller.sync();
  assert.equal(reload.mode(),null);
  reload.state({anim:"fireworks",fireworkYear:2028});
  assert.equal(reload.mode(),"fireworks");
  reload.hidden(true);
  reload.hidden(false);
  assert.equal(reload.mode(),null);
  assert.equal(reload.count(),0);
  const disabled = fixture(new Map([["nam-effects","off"]]),state);
  disabled.controller.sync();
  assert.equal(disabled.shared.has("nam-fireworks-2027"),false);
  const reduced = fixture(new Map(),state,true);
  reduced.controller.sync();
  assert.equal(reduced.shared.has("nam-fireworks-2027"),false);
});
test("July 11 celebration mixes blossoms, rising balloons and streamers, and stops when disabled", () => {
  const f = fixture();
  f.state({anim:"celebration"});
  f.advance(16);
  assert.equal(f.mode(),"celebration");
  assert.ok(f.debug.particleCount >= 9);
  assert.ok(f.calls.some(c => c[0] === "bezierCurveTo"), "balloon strings are drawn");
  assert.ok(f.calls.some(c => c[0] === "ellipse"), "blossom petals and balloons are drawn");
  assert.ok(f.calls.some(c => c[0] === "stroke"), "streamers are stroked");
  f.buttons["fx-off"].handler();
  assert.equal(f.mode(),null);
  assert.equal(f.count(),0);
  assert.equal(f.debug.particleCount,0);
});
