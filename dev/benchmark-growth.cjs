// Use an isolated browser profile and intercept all HTTP traffic. No game account.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const data = require("../battle-data.js");
// Only read the small index to build valid fixtures. Each extension context
// still fetches and decodes its own packaged score table on first open.
const fs = require("node:fs");
const fd = fs.openSync(path.join(root,"growth.bin"),"r");
const size = Buffer.alloc(4);
fs.readSync(fd,size);
const header = Buffer.alloc(size.readUInt32LE());
fs.readSync(fd,header);
fs.closeSync(fd);
const ids = Object.entries(JSON.parse(header).forms).map(([id,form])=>[Number(id),form.shiny]);
const origin = "https://pokecatch-online.app/";
const build = data.generated.sha256.client.slice(0,10);

async function trial(index) {
  const context = await chromium.launchPersistentContext("", {
    channel:"chromium", executablePath:process.env.CHROMIUM, headless:true,
    args:[`--disable-extensions-except=${root}`,`--load-extension=${root}`],
    viewport:{width:1280,height:900},
  });
  try {
    const page = await context.newPage();
    page.on("pageerror",e=>console.error(e.message));
    page.on("console",msg=>{if(msg.type()==="error")console.error(msg.text());});
    page.on("requestfailed",r=>console.error(r.url(),r.failure()));
    const unexpected = [];
    await context.route(/^https?:/,route => route.request().url() === origin
      ? route.fulfill({contentType:"text/html",body:`<!doctype html><html><head><script type="application/json" src="/bundle/app.${build}.js"></script></head><body></body></html>`})
      : (unexpected.push(route.request().url()),route.abort()));
    await page.goto(origin);
    const measure = async (kind) => {
      await page.locator(".launch").waitFor({state:"attached",timeout:5000});
      return page.evaluate(async ({ids,kind,index})=>{
        const shadow = document.getElementById("pokecatch-egg-lens-root").shadowRoot;
        const find = s => shadow.querySelector(s);
        const view = find(".growth-view");
        const toggle = name => find('[data-act="'+name+'"]').click();
        if (kind!=="warm" && kind!=="changed") find(".launch").click();
        else toggle("back");
        if (kind!=="warm") {
          const m = Array.from({length:1000},(_,i)=>{
            const [id,shiny] = ids[(i*37+index*13)%ids.length];
            const level = (i+index)%3===0 ? 80 : 100;
            const rank = (i*7+Math.floor(i/9))%6;
            return ["fixture-"+i,id,level,0,0,0,0,{rank,shiny:shiny && i%7===0}];
          });
          if (kind==="changed") m[0][7].rank=5;
          if (kind==="duplicates") for(const [i,row] of m.entries()){
            row[1]=1+i%3;
            row[2]=100;
            row[7]={rank:4,shiny:false};
          }
          localStorage.setItem("gachamon-save-v1",JSON.stringify({v:2,fmt:2,trainer:{id:"fixture"},
            mz:{m,r:["kanto"],w:["test"]},items:{},dex:{}}));
        }
        await new Promise(requestAnimationFrame);
        const start=performance.now();
        toggle("show-growth");
        if (!view.querySelector(".growth-item")) await new Promise((resolve,reject)=>{
          const observer=new MutationObserver(()=>{
            if(view.querySelector(".growth-item")) {observer.disconnect();resolve();}
          });
          observer.observe(view,{childList:true});
          setTimeout(()=>reject(Error(view.textContent.slice(0,140))),3000);
        });
        const dom=performance.now()-start;
        const frame=await new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now()-start)));
        await new Promise(requestAnimationFrame);
        const visible=performance.now()-start;
        const items=[...view.querySelectorAll(".growth-item summary")];
        if(view.querySelector(".growth-warn") || items.length!==3 || view.hidden || !items.every(el=>el.getBoundingClientRect().height>0 &&
          el.getBoundingClientRect().bottom<=view.getBoundingClientRect().bottom))
          throw Error("建议未完整显示 "+view.textContent.slice(0,130));
        return {dom:+dom.toFixed(1),frame:+frame.toFixed(1),visible:+visible.toFixed(1)};
      },{ids,kind,index});
    };
    const cold=await measure("cold");
    if (!index) {
      console.log("Browser",context.browser()?.version(),await page.locator(".growth-view").innerText());
      if(process.env.PREVIEW) await page.locator(".panel").screenshot({path:process.env.PREVIEW});
      await page.locator(".growth-item summary").first().click();
      assert(await page.locator(".growth-more").first().isVisible());
      await page.locator(".growth-item summary").first().click();
    }
    const warm=await measure("warm"), changed=await measure("changed");
    await page.reload();
    const reload=await measure("reload");
    await page.reload();
    const duplicates=await measure("duplicates");
    assert.deepEqual(unexpected,[]);
    return {cold,warm,changed,reload,duplicates};
  } finally { await context.close(); }
}
(async()=>{
  const runs=[];
  for(let i=0;i<Number(process.argv[2]||10);i++) {
    const row=await trial(i);
    console.log(i+1,JSON.stringify(row));
    runs.push(row);
  }
  for(const key of Object.keys(runs[0])){
    const times=runs.map(r=>r[key].visible).sort((a,b)=>a-b);
    const p=q=>times[Math.ceil(times.length*q)-1];
    const median=(p(.5)+times[Math.floor(times.length/2)])/2;
    console.log(key,{min:times[0],median:+median.toFixed(2),p95:p(.95),max:p(1)});
    if(p(1)>(key==="warm"?50:200)) process.exitCode=1;
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
