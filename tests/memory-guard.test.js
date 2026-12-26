const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const src = fs.readFileSync(require.resolve("../src/main.js"),"utf8");
const state = {activeTabId:1, splitTabId:2, downloads:[], keepAwakeDomains:[]};
// Issue #68 moved hasActiveDownloadForTab and isTabKeptAwake to src/main/tab-lifecycle.js;
// sleepTab is still in main.js, so that one is still taken from source.
const { createTabLifecycle } = require("../src/main/tab-lifecycle");
const ctx = vm.createContext({state, views:new Map(), downloadItems:new Map(), isInternalUrl:()=>false, isDomainKeptAwake:()=>false, broadcastState(){}});
Object.assign(ctx, createTabLifecycle({
  normalizeHost: h => String(h || ""),
  isInternalUrl: ctx.isInternalUrl,
  getState: () => state,
  getDownloadItems: () => ctx.downloadItems
}));
for (const name of ["sleepTab"]) {
  vm.runInContext(src.match(new RegExp("function "+name+"\\([\\s\\S]*?\\n}"))[0],ctx);
}
for (const props of [{id:1},{id:2},{audible:true},{pipActive:true},{formEdited:true},{mediaActive:true},{neverSleep:true}]) {
  const tab = {id:3,...props};
  ctx.sleepTab(tab);
  assert.ok(!tab.sleeping,JSON.stringify(props));
}
state.downloads.push({id:10,tabId:3,state:"progressing"});
ctx.downloadItems.set(10,{});
assert.equal(ctx.sleepTab({id:3},true),false);
assert.equal(ctx.sleepTab({id:4}),true);
assert.doesNotMatch(src,/max-old-space-size=192/);
