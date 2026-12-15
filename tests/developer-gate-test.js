const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const main = fs.readFileSync(require.resolve("../src/main.js"), "utf8");
const ui = fs.readFileSync(require.resolve("../src/chrome.js"), "utf8");
assert.match(main, /developerTools: false/);
assert.match(main, /pre\?\.settings\?\.developerTools === true && pre.settings.codingAgents === true/);
for (const name of ["createMcpClient", "toggleMcpServer", "updateMcpClientPerms", "loadExtension"]) {
  assert.match(main.split('ipcMain.handle("argon:' + name + '"')[1].split("\n")[1], /developerTools !== true/);
}
const ST = {settings:{}, spaces:[], tabs:[]};
const COMMAND_REGISTRY = ["devtools","dev.mcp","settings"].map(id => ({id}));
const get = vm.runInNewContext(ui.match(/function getAllCommands\(\)[\s\S]*?\n}/)[0]+"; getAllCommands", {ST,COMMAND_REGISTRY});
assert.deepEqual(get().map(c => c.id), ["settings"]);
ST.settings.developerTools = true;
assert.equal(get().length, 3);
