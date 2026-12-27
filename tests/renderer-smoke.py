"""Standalone Chromium smoke and synthetic timing checks. No external requests or real accounts."""
import os
import re
import itertools
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(os.environ.get("ARGON_SOURCE",Path(__file__).resolve().parents[1]))
main = (root/"src/main.js").read_text(encoding="utf8")
defaults = main[main.index("const DEFAULT_SPACES"):main.index("const STRIP_PARAMS")]
state = main[main.index("function makeFreshState"):].split("\n}")[0]+"\n}"
# main.js DEFAULT_SETTINGS references constants it imports from src/lib/sidebar-layout.js
# (issue #38). This harness evaluates that source text directly, with no module loader, so it
# must supply them - read from that same file, so there is still one source of truth.
layout = (root/"src/lib/sidebar-layout.js").read_text(encoding="utf8")
needed = sorted(set(re.findall(r"\b(EXPANDED_[A-Z]+|TOP_BAR_H|RAIL_W|TITLE_STRIP_H)\b", defaults)))
missing = [n for n in needed if not re.search(n + r" = (\d+)", layout)]
assert not missing, "sidebar-layout.js no longer defines: " + ", ".join(missing)
consts = "".join("const %s=%s;" % (n, re.search(n + r" = (\d+)", layout).group(1)) for n in needed)

# DEFAULT_SETTINGS is lifted out of main.js as source text and evaluated here, so every module
# it references has to exist in this page. If one does not, the bridge throws on that line and
# window.argon is never assigned either - which surfaces as a confusing "appVersion of
# undefined" pointing at renderer code that is fine. memoryPressure arrived with #52.
# tests/renderer-bridge-evaluates.test.js keeps this list honest from `npm test`.
bridge = consts + """
const passkeysSvc={},biometricsSvc={},mcpSvc={},handoffSvc={},e2eeSyncSvc={ALLOWED_CATEGORIES:[]};
const memoryPressure={DEFAULT_SLEEP_MINUTES:15,assess:()=>({level:"normal"}),sleepMinutesFor:()=>15};
""" + defaults + state + """
window.initial=makeFreshState();
initial.settings.onboarded=true;
Object.assign(initial,{profiles:[{id:"one",name:"Work"}],profileId:"one",resolvedTheme:"light",
 activeTabId:1, tabs:Array.from({length:25},(_,i)=>({id:i+1,url:"https://example.org/"+i,title:"Test "+i,spaceId:""}))});
window.argon=new Proxy({
  getState:async()=>initial,getRamUsage:async()=>10,
  onCommand:cb=>window.command=cb,
  navigateTab:(id,url)=>window.visited=[id,url]
},{get:(target,key)=>target[key]||(()=>Promise.resolve({}))});
"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page=browser.new_page(viewport={"width":1366,"height":768})
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.route("https://**/*",lambda route:route.abort())
    page.add_init_script(bridge)
    page.goto((root/"src/chrome.html").as_uri())
    assert not errors,errors
    for layout,glass,theme in itertools.product(["sidebar","icons","top"],["solid","translucent","liquid"],["light","dark"]):
        page.evaluate("""([layout,glass,theme])=>{
          Object.assign(ST.settings,{layout,glass,theme});
          ST.resolvedTheme=theme;
          render();
        }""",[layout,glass,theme])
        if not os.environ.get("ARGON_SOURCE"):
            page.evaluate("command('editAddress')")
            field=page.locator("#pin")
            assert field.input_value()=="https://example.org/0"
            field.fill("example.com")
            field.press("Enter")
            assert page.evaluate("visited")==[1,"https://example.com"]
    print("18 layout, material and theme combinations rendered")
    for scenario in ["progress","switch","resize","group","theme"]:
        result=page.evaluate("""async mode=>{
          ST.settings.layout="sidebar";
          const times=[];
          for (let i=0;i<35;i++) {
            const start=performance.now();
            if (mode==="progress") ST.tabs[0].progress=i;
            if (mode==="switch") ST.activeTabId=i%25+1;
            if (mode==="resize") ST.settings.sidebarWidth=220+i;
            if (mode==="group") ST.tabGroups=[{id:"a",spaceId:"",name:"One",collapsed:!!(i%2)}];
            if (mode==="theme") ST.settings.theme=i%2?"dark":"light";
            render();
            void document.body.offsetHeight;
            if (i>=5) times.push(performance.now()-start);
            await new Promise(requestAnimationFrame);
          }
          return times.sort((a,b)=>a-b)[28];
        }""",scenario)
        print(scenario,"p95 render + layout ms",round(result,2))
    assert not errors,errors
    if os.environ.get("ARGON_FRAMES"):
        page.evaluate("""()=>{
          ST.settings.layout="sidebar";
          ST.settings.theme="light";
          ST.settings.glass="solid";
          ST.activeTabId=1;
          ST.tabs[1].url="argon://settings";
          render();
        }""")
        for name in ["sidebar","tab","settings","scroll","palette"]:
            stats=page.evaluate("""async name=>{
              const intervals=[];
              ST.activeTabId=name==="scroll"?2:1;
              activeSettingsSection="Appearance";
              render();
              const start=await new Promise(requestAnimationFrame);
              let last=start, i=0, toggle=false;
              while(last-start<10000) {
                if(name==="scroll") {
                  const el=document.getElementById("smain");
                  el.scrollTop=(Math.sin(i/18)+1)*(el.scrollHeight-el.clientHeight)/2;
                } else if (i%10===0) {
                  toggle=!toggle;
                  if(name==="sidebar") ST.settings.layout=toggle?"icons":"sidebar";
                  if(name==="tab") ST.activeTabId=toggle?3:1;
                  if(name==="settings") ST.activeTabId=toggle?2:1;
                  if(name==="palette") toggle?openPalette():closeModals();
                  else render();
                }
                const t=await new Promise(requestAnimationFrame);
                intervals.push(t-last);
                last=t;
                i++;
              }
              closeModals();
              ST.settings.layout="sidebar";
              const sorted=intervals.sort((a,b)=>a-b);
              return {samples:i,p95:Math.round(sorted[Math.ceil(i*.95)-1]*10)/10,
                over25:sorted.filter(t=>t>25).length};
            }""", name)
            print(name,stats,flush=True)
    assert not errors,errors
    if not os.environ.get("ARGON_SOURCE"):
        page.evaluate("""()=>{
          ST.settings.layout="sidebar";
          ST.tabs[0].url="argon://settings";
          ST.activeTabId=1;
          for(const enabled of [false,true,false]) {
            ST.settings.developerTools=enabled;
            activeSettingsSection="About";
            render();
            if(!document.querySelector("#smain").innerText.includes("Developer Tools")) throw Error("About toggle missing");
            if(document.querySelector("#snavBtns").innerText.includes("Developer Tools")!==enabled) throw Error("Unexpected navigation");
            if(getAllCommands().some(cmd=>cmd.id==="devtools")!==enabled) throw Error("Unexpected command");
            document.querySelector("#sfilter").value="web inspector";
            renderSettingsPage();
            if(!enabled && document.querySelector("#smain").innerText.includes("Inspect page")) throw Error("Hidden tool searchable");
            document.querySelector("#sfilter").value="";
          }
          for(const name of ["Appearance","Memory","Extensions"]) {
            activeSettingsSection=name;
            renderSettingsPage();
            if(!document.querySelector("#smain").innerText.includes(name)) throw Error("Missing "+name);
          }
          ST.tabs[0].url="https://example.org/0";
          for (const flags of [{pinned:true},{isPrivate:true},{pinned:true,isPrivate:true}]) {
            Object.assign(ST.tabs[0],{pinned:false,isPrivate:false},flags);
            ST.splitTabId=2;
            render();
            command("editAddress");
            if(document.getElementById("pin").value!==ST.tabs[0].url) throw Error("Wrong active URL");
            closeModals();
          }
        }""")
        print("Settings gate, pinned, private and split address checks passed")
    assert not errors,errors
    browser.close()
