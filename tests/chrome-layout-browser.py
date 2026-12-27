"""Chrome layout in a real Chromium: PDF frame, About version, sidebar modes, ambient
backdrop, and profile onboarding. Shares renderer-smoke.py IPC double."""
from pathlib import Path
import json
import os
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
setup = (root/'tests/renderer-smoke.py').read_text().split('with sync_playwright()')[0]
exec(setup)
# Issue #67: read the version instead of pinning it, or this test rots at the next release.
version = json.loads((root/"package.json").read_text(encoding="utf8"))["version"]
bridge = bridge.replace("getState:async", 'appVersion:"%s",setupProfile:async(id,name)=>window.selection=[id,name],getState:async' % version)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    for scale in (1,1.5):
        page=browser.new_page(viewport={"width":1366,"height":920},device_scale_factor=scale)
        page.add_init_script(bridge)
        page.route("https://**/*",lambda r:r.abort())
        page.goto((root/"src/chrome.html").as_uri())
        page.evaluate("""(VERSION) => {
          Object.assign(ST.settings,{dockItems:[],glass:"translucent",translucentFrostPx:35,translucentTransparency:4,translucentReadability:false,sidebarWidth:285});
          render();
          if(document.body.style.getPropertyValue("--translucent-blur")!=="10px") throw Error("blur");
          // Settings is the only button pinned into every dock now. uBlock and Bitwarden used to
          // be forced here too, back when Argon installed them for you; with nothing
          // auto-installed, pinning them only produced permanently dead buttons.
          if ($("cog").hidden) throw Error("cog");
          if ($("ublockBtn")) throw Error("ublockBtn must be gone - blocking is native now");
          if (!$("bitwardenBtn").hidden) throw Error("bitwardenBtn must not be pinned");
          openCustomizeDockModal();
          if(document.querySelectorAll(".p3-perm-item input:checked:disabled").length < 1) throw Error("locks");
          closeModals();
          ST.pdfTab={srcUrl:"about:blank",pages:["one"]};
          for (pdfMode of ["native","sanai"]) {
            renderPdfViewer();
            if ([$("pdfFrame"),$("pdfSanAi")].filter(el=>getComputedStyle(el).display!=="none").length!==1) throw Error("pdf");
          }
          activeSettingsSection="About";renderSettingsPage();
          if(!document.querySelector(".about-brand-sub")?.textContent.includes(VERSION)) throw Error("version");
          for(const tabDisplay of ["letter","favicon","both"]) {
            Object.assign(ST.settings,{layout:"sidebar",tabDisplay});render();
            if($("sidebar").style.width!==(tabDisplay==="both"?"285px":"80px")) throw Error("width");
            if(tabDisplay==="letter" && visual({title:"Settings",url:"argon://settings"}).textContent!=="S") throw Error("letter");
          }
        }""", version)
        page.evaluate("""async()=>{
          const img=$("ambientWallImg"), canvas=document.createElement("canvas");
          canvas.width=400; canvas.height=200;
          const ctx=canvas.getContext("2d");
          ctx.fillStyle="red";ctx.fillRect(0,0,200,200);
          ctx.fillStyle="blue";ctx.fillRect(200,0,200,200);
          ST.systemWallpaper=img.src=canvas.toDataURL();
          img.hidden=false;await img.decode();
          desktopBounds={left:0,top:0,width:3000,height:1000,scale:devicePixelRatio,fit:"stretch"};
          positionWallpaper();
          const left=$("sidebar").style.getPropertyValue("--desktop-tint");
          desktopBounds.left=-1600;positionWallpaper();
          if(left===$("sidebar").style.getPropertyValue("--desktop-tint"))throw Error("fixed tint");
          for (const fit of ["tile","center","fill","fit","stretch"]) {
            desktopBounds.fit=fit;positionWallpaper();
            if(!$("ambientBackdrop").style.backgroundSize)throw Error(fit);
          }
          ST.systemWallpaper=null;desktopBounds=null;img.hidden=true;
        }""")
        for side in ('left','right'):
            page.evaluate('side=>{Object.assign(ST.settings,{layout:"icons",sidebarSide:side});render()}',side)
            page.wait_for_timeout(450)
            data=page.evaluate("""() => {
              const rail=$("sidebar").getBoundingClientRect();
              return Array.from(document.querySelectorAll("#sidebar :is(.win-btn,.nav-page-btn,#foldedSpacePill,#foldBtn,#profileAvatar,#newTabRow,.tab-item,.dock-btn)"))
                .filter(el=>el.offsetWidth).slice(0,40).map(el=>{
                  const r=el.getBoundingClientRect();return [el.id||el.className,r.width,r.height,r.x+r.width/2-rail.x-rail.width/2];
                });
            }""")
            assert len(data)>=37 and all(w==h==40 and abs(dx)<=1 for _,w,h,dx in data),data
            assert page.evaluate('()=>$("newTabRow").getBoundingClientRect().bottom <= $("tabsCard").getBoundingClientRect().bottom + 1')
            print(scale,side,len(data),"centered targets")
            page.screenshot(path=f"/tmp/rail-{side}-{scale}.png")
        page.evaluate("""async()=>{ST.profiles.push({id:"two",name:"Second"});openOnboarding();
          $("setupChoice").value="two";await $("obNext").onclick();
          if(window.selection[0]!=="two") throw Error("profile");
          $("setupChoice").value="";$("setupName").value="Third";await $("obNext").onclick();
          if(window.selection[1]!=="Third") throw Error("create");
        }""")
        page.close()
    browser.close()
