const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// Exercise the actual renderer's onboarding functions against a minimal DOM/IPC double.
// This tests state transitions, not Electron's native Windows mouse hit-testing.
const source = fs.readFileSync(require("node:path").join(__dirname, "../src/chrome.js"), "utf8");
const section = source.slice(source.indexOf("let obBusy ="), source.indexOf("/* Drawer Panel */"));
function harness() {
  const nodes = new Map();
  function node(id) {
    if (!nodes.has(id)) {
      const classes = new Set();
      nodes.set(id, { classList: { contains: x => classes.has(x), add: x => classes.add(x), remove: x => classes.delete(x) },
        style: {}, children: [], append(...args) { this.children.push(...args); },
        set innerHTML(value) { this.children = []; for (const match of value.matchAll(/id="([^"]+)"/g)) nodes.delete(match[1]); } });
    }
    return nodes.get(id);
  }
  const settings = { glass: "liquid", theme: "dark", searchEngine: "google", onboarded: false };
  const persisted = { ...settings };
  let reject = false;
  const ctx = vm.createContext({
    ST: { settings }, obStep: 0, $: node,
    mk: (tag, cls, text) => ({tag, className: cls, textContent: text, children: [], append(...args) { this.children.push(...args); }}),
    openModal(id, render) { node(id).classList.add("open"); render(); },
    closeModals() { node("onboardBack").classList.remove("open"); },
    showToast() {},
    window: { argon: {
      async saveSettingsBatch(patch) { if (reject) throw Error("disk failure"); Object.assign(persisted,patch); },
      async saveSetting(k,v) { if (reject) throw Error("disk failure"); persisted[k] = v; },
      async applyPreset() {}, async importBrowser() {}
    }}
  });
  vm.runInContext(section, ctx);
  return {ctx, node, settings, persisted, reject: () => reject = true,
    open: () => vm.runInContext("openOnboarding()", ctx)};
}
(async () => {
  const h = harness();
  h.open(); await h.node("obNext").onclick();
  assert.equal(h.node("obDots").textContent, "2 / 6");
  h.open();
  assert.equal(h.node("obDots").textContent, "2 / 6", "duplicate startup notification must not reset wizard");
  await h.node("obPrev").onclick();
  await h.node("obGlass").children[2].onclick();
  assert.equal(h.persisted.glass, "solid");
  assert.ok(h.node("obGlass").children[2].className.includes("active"), "acknowledged selection must appear even before state event");
  h.reject();
  await h.node("obSkip").onclick();
  assert.ok(h.node("onboardBack").classList.contains("open"), "failed save must not dismiss wizard");
  console.log("Onboarding regression checks passed");
})().catch(e => { console.error(e); process.exitCode = 1; });

// Issue #45: the stage replaces the modal. These cover what that adds: a fade on the last
// step, an instant cut when motion is reduced, Esc that does not abandon setup, and a Tab
// that cannot leave the stage. The step count above changed from 5 to 6 with the new flow.
(async () => {
  // A DOM double rich enough for the reveal and the focus trap.
  const focused = [];
  function el(id) {
    const classes = new Set();
    return { id, hidden: false, disabled: false, focus() { focused.push(id); },
      classList: { contains: x => classes.has(x), add: x => classes.add(x), remove: x => classes.delete(x) } };
  }
  const card = { items: [el("a"), el("b"), el("c")] };
  card.querySelectorAll = () => card.items;
  const h = harness();
  const stage = h.node("onboardBack");
  let listener = null;
  stage.addEventListener = (name, fn) => { if (name === "transitionend") listener = fn; };
  let reduced = false;
  const timers = [];
  Object.assign(h.ctx, {
    document: { activeElement: card.items[2], querySelector: () => card },
    setTimeout: (fn) => { timers.push(fn); return timers.length; }
  });
  h.ctx.window.matchMedia = () => ({ matches: reduced });

  // Walking to the end: the last step offers the reveal, not another Continue.
  h.open();
  for (let i = 0; i < 5; i++) await h.node("obNext").onclick();
  assert.equal(h.node("obDots").textContent, "6 / 6");
  assert.equal(h.node("obNext").textContent, "Start Browsing");

  // Finishing fades the black stage out rather than cutting to the UI.
  await h.node("obNext").onclick();
  assert.equal(h.persisted.onboarded, true, "finishing must persist onboarded");
  assert.ok(stage.classList.contains("fading"), "the stage must fade, not vanish");
  assert.ok(stage.classList.contains("open"), "it is still shown while fading");
  assert.equal(typeof listener, "function", "the fade must wait for the transition to end");
  listener();
  assert.ok(!stage.classList.contains("fading"));
  assert.ok(!stage.classList.contains("open"), "and then it is gone");

  // A missed transitionend must not strand the user behind a black screen.
  const h2 = harness();
  const stage2 = h2.node("onboardBack");
  stage2.addEventListener = () => {};
  const timers2 = [];
  Object.assign(h2.ctx, { document: { activeElement: null, querySelector: () => null }, setTimeout: (fn) => timers2.push(fn) });
  h2.ctx.window.matchMedia = () => ({ matches: false });
  h2.open();
  for (let i = 0; i < 6; i++) await h2.node("obNext").onclick();
  assert.ok(stage2.classList.contains("fading"));
  assert.equal(timers2.length, 1, "a fallback timer must be set");
  timers2[0]();
  assert.ok(!stage2.classList.contains("open"), "the fallback must close the stage");

  // Reduced motion gets an instant cut.
  const h3 = harness();
  const stage3 = h3.node("onboardBack");
  stage3.addEventListener = () => {};
  Object.assign(h3.ctx, { document: { activeElement: null, querySelector: () => null }, setTimeout: () => {} });
  h3.ctx.window.matchMedia = () => ({ matches: true });
  h3.open();
  for (let i = 0; i < 6; i++) await h3.node("obNext").onclick();
  assert.ok(!stage3.classList.contains("fading"), "reduced motion must not animate");
  assert.ok(!stage3.classList.contains("open"), "and must close straight away");

  // Esc must not abandon setup half-finished.
  h.open();
  let prevented = false, stopped = false;
  vm.runInContext("obKeyDown", h.ctx)({ key: "Escape", preventDefault: () => prevented = true, stopPropagation: () => stopped = true });
  assert.ok(prevented && stopped, "Esc must be swallowed while setup is open");
  assert.ok(stage.classList.contains("open"), "Esc must leave the stage open");

  // Tab from the last control wraps to the first: focus cannot leave the stage.
  focused.length = 0;
  let tabPrevented = false;
  vm.runInContext("obKeyDown", h.ctx)({ key: "Tab", shiftKey: false, preventDefault: () => tabPrevented = true });
  assert.ok(tabPrevented, "Tab at the end must be taken over");
  assert.deepEqual(focused, ["a"], "and must wrap to the first control");

  // The trap is only real if it is actually registered, and before the listener that closes
  // every modal on Escape, which means the capture phase.
  assert.match(source, /addEventListener\("keydown", obKeyDown, true\)/,
    "obKeyDown must be registered in the capture phase");

  console.log("Onboarding stage checks passed");
})().catch(e => { console.error(e); process.exitCode = 1; });
