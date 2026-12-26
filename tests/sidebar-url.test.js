// Run with node tests/sidebar-url.test.js. Simulate renderer events without Electron.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../src/chrome.js"), "utf8");
function extract(name) {
  const start = source.indexOf("function " + name + "(");
  assert.ok(start >= 0, name);
  return source.slice(start, source.indexOf("\n}", start) + 2);
}

let focused;
class Element {
  constructor() {
    this.children = [];
    this.style = {};
    this.dataset = {};
  }
  get firstChild() { return this.children[0]; }
  remove() {
    if (this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1);
    this.parentNode = null;
  }
  insertBefore(child, ref) {
    child.remove();
    child.parentNode = this;
    this.children.splice(ref ? this.children.indexOf(ref) : this.children.length, 0, child);
  }
  append(...nodes) {
    for (const node of nodes) {
      if (node.fragment) this.append(...node.children);
      else this.insertBefore(node);
    }
  }
  replaceChildren(...nodes) {
    for (const child of [...this.children]) child.remove();
    this.append(...nodes);
  }
  replaceWith(node) { this.parentNode.insertBefore(node, this); this.remove(); }
  closest() { return this.className?.startsWith("tab-item") ? this : this.parentNode.closest(); }
  querySelector(selector) {
    for (const child of this.children) {
      if (selector.slice(1).split(".").every(cls => child.className?.split(" ").includes(cls))) return child;
      const match = child.querySelector(selector);
      if (match) return match;
    }
  }
  setAttribute(name, value) { this[name] = value; }
  focus() { focused = this; }
  select() { this.selected = this.value; }
}

const calls = [];
const element = () => new Element();
const state = { activeTabId: 1, settings: {} };
const context = vm.createContext({
  ST: state, document: {createElement: element}, visual: element, btn: element,
  isTabProtectedClient: () => false,
  window: {argon: {navigateTab: (...args) => calls.push(args)}}
});
vm.runInContext(["mk", "resolveUrl", "refreshTabRows", "renderTabRow"].map(extract).join("\n"), context);
const list = element(), indicator = element();
function update(ids, title) {
  const rows = element();
  rows.fragment = true;
  ids.forEach((id, i) => rows.append(context.renderTabRow({id, title, url: "https://example.org/" + id}, i)));
  context.refreshTabRows(list, indicator, rows);
}
const event = {preventDefault() {}, stopPropagation() {}};
function edit() {
  list.querySelector(".tab-url-sub").onclick(event);
  return list.querySelector(".tab-url-edit");
}
update([1, 2], "Before");
const input = edit();
assert.equal(input.selected, "https://example.org/1");
assert.equal(input.closest().draggable, false);
input.value = "ગુજરાતી શોધ";
update([2, 1, 3], "After");
assert.equal(list.querySelector(".tab-url-edit"), input);
assert.equal(focused, input);
assert.deepEqual(list.children.slice(1).map(row => row.dataset.id), [2, 1, 3]);
input.onkeydown({...event, key: "Enter", isComposing: true});
assert.equal(calls.length, 0);
input.onkeydown({...event, key: "Enter"});
input.onblur();
assert.deepEqual(calls, [[1, "https://duckduckgo.com/?q=" + encodeURIComponent("ગુજરાતી શોધ")]]);
assert.equal(list.querySelector(".active").draggable, true);
assert.equal(list.querySelector(".active").querySelector(".title").textContent, "After");
edit().onkeydown({...event, key: "Escape"});
edit().onblur();
assert.equal(calls.length, 1);
const url = edit();
url.value = "example.com";
url.onkeydown({...event, key: "Enter"});
assert.deepEqual(calls[1], [1, "https://example.com"]);
edit();
state.activeTabId = 2;
update([1, 2], "Switch");
assert.equal(list.querySelector(".tab-url-edit"), undefined);
assert.equal(calls.length, 2);
console.log("Sidebar address editing checks passed");
