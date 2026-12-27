const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(require.resolve("../src/main.js"), "utf8");
const sessions = new Map();
const session = {fromPartition(key) {
  if (!sessions.has(key)) sessions.set(key, {key, isPersistent: () => key.startsWith("persist:")});
  return sessions.get(key);
}};
// Issue #50 R5 changed this contract on purpose: an isolated space only gets extensions loaded
// into its session once it actually has a tab, so the fixture now says which spaces are in use.
const extSessions = require("../src/lib/extension-sessions");
const ctx = {REQUIRED_DOCK:["ublock","bitwarden","settings"],state:{spaces:[{id:"x",isolated:true},{id:"y"}],tabs:[{id:1,spaceId:"x"}]}, session, extSessions,
  currentProfileId:"work",sanitizeProfileId:id=>id, views:new Map([[1,{webContents:{
    isDestroyed:()=>false, session: session.fromPartition("private")
  }}]])};
for (const name of ["isolatedExtensionSessions","migrateDockItems"]) {
  vm.runInNewContext(source.match(new RegExp("function "+name+"\\([\\s\\S]*?\\n}"))[0],ctx);
}
assert.deepEqual([...ctx.isolatedExtensionSessions()].map(x=>x.key), ["persist:argon-p-work-space-x"]);
// The other half of the same rule: with no tab in it, that space is skipped.
ctx.state.tabs = [];
assert.deepEqual([...ctx.isolatedExtensionSessions()].map(x=>x.key), []);
ctx.state.tabs = [{id:1,spaceId:"x"}];
assert.deepEqual([...ctx.migrateDockItems(["vpn","shield","adblock","dock","passwords"])],["ublock","dock","bitwarden","settings"]);
assert.deepEqual([...ctx.migrateDockItems([])],["ublock","bitwarden","settings"]);
const html = fs.readFileSync(require.resolve("../src/chrome.html"), "utf8");
assert.doesNotMatch(html,/id="(vpnBtn|shieldBtn|passwordsBtn|tPasswords|tShield)"/);
assert.ok(html.includes('id="bitwardenBtn"'), "the Bitwarden dock button stays, for anyone who installs it");
// uBlock Origin Lite is gone from the markup: ad blocking is native on adblock-rust now, so a
// dock button offering to install a blocker extension is a button that undoes the feature.
assert.ok(!html.includes('id="ublockBtn"'), "the uBlock dock button must be gone");
const hook = fs.readFileSync(require.resolve("../src/preload-page.js"),"utf8").split("// Chrome Web Store compatibility helper")[1];
const location={hostname:"chromewebstore.google.com",pathname:"/detail/one/"+"a".repeat(32)};
const sent=[];
const btn={dataset:{},style:{},textContent:"Add to Chrome",setAttribute(){},removeAttribute(){},addEventListener(k,cb){this.click=cb;}};
vm.runInNewContext(hook.slice(hook.indexOf("(function"),hook.indexOf("})();")+5), {
  location,document:{querySelectorAll:()=>[btn]},ipcRenderer:{send:(key,id)=>sent.push(id)},
  MutationObserver:class {observe(){}}
});
location.pathname="/detail/two/"+"b".repeat(32);
btn.click({preventDefault(){}, stopImmediatePropagation(){}});
assert.deepEqual(sent,["b".repeat(32)]);
ctx.path = require("node:path");
// Issue #41: every session that loads an extension must also get the chrome.* APIs.
const apiSessions = [];
ctx.attachExtensionApis = ses => { apiSessions.push(ses); return {}; };
vm.runInNewContext(source.match(/async function loadExtensionIntoSession\([\s\S]*?\n}/)[0],ctx);
const existing = {path:"example", id:"registered"};
const ses = {getAllExtensions:()=>[existing]};
ctx.loadExtensionIntoSession(ses, "example")
  .then(result=>{
    assert.equal(result,existing);
    assert.deepEqual(apiSessions,[ses],"the session must be given the chrome.* API host");
  }).catch(err=>{console.error(err);process.exitCode=1;});
