const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const data = require("../battle-data.js");

test("离线表和战斗数据同源，按 R5 中性基准生成", () => {
  const file = fs.readFileSync(require.resolve("../growth.bin"));
  const meta = JSON.parse(file.subarray(4, 4 + file.readUInt32LE()));
  assert.equal(meta.clientSha, data.generated.sha256.client);
  assert.equal(meta.scorer, "1.4.1");
  assert.equal(meta.reference, "R5-neutral");
  assert.equal(meta.targets.filter(t => t.mode === 1).length, Object.keys(require("../underground-request.js").themes).length);
  assert.equal(meta.forms[382].shiny, true);
  assert.deepEqual(meta.forms[382].taste, ["spa","atk"]);
  assert.deepEqual(meta.forms[250].taste, ["atk","spa"]);
  assert.equal(meta.forms[493].shiny, true);
  assert.equal(meta.forms[49301].shiny, true);
  assert.equal(file.length, 4 + file.readUInt32LE() + meta.rows * meta.targets.length * 4);
});

const growth = require("../box-growth.js");
const rules = require("../team-rules.js");
const sha = "a".repeat(64);
const sample = {
  generated:{sha256:{client:sha}}, config:{teamApart:[[4,[5]]]},
  pokemon:{1:{legendary:true},2:{mythical:true},3:{},4:{},5:{},6:{},7:{},8:{},9:{}},
  forms:{6:{mega:true},7:{mega:true}},
};
const mon = (id, level=100, rank=5, uid=String(id)) => ({id,level,rank,uid});
function fixture() {
  const targets = [{mode:0,region:"johto"},{mode:1},{mode:2}];
  const forms = {}, values = [];
  for(let id=1;id<=9;id++){
    forms[id]={start:values.length/3,shiny:true};
    for(let i=0;i<12;i++) values.push(...targets.map(()=>120-id*10+(i%6)*4+(i>=6?5:0)));
  }
  return growth.create(sample,{clientSha:sha,forms,targets,values},rules);
}

test("主力按规则互斥，空席计零，按地区和个体去重",()=>{
  const run=fixture();
  const save={mons:[mon(1),mon(2),mon(4),mon(5),mon(6),mon(7),mon(7),{...mon(4,100,5,"4s"),shiny:true}]};
  const result=run(save);
  assert.deepEqual(result.modes,[(130+105+80)/6,(130+120+105)/3,(130+120+105+80)/6]);
  assert.deepEqual(result.actions,[]);
  assert.equal(run({...save,link:{to:"johto"}}).modes[0],0);
  assert.equal(run({...save,link:{to:"johto"},mons:[{...mon(1),reg:"kanto2"}]}).modes[0],130/6);
});
test("只评下一步，重复动作保留等级高者，按相关字段失效",()=>{
  const run=fixture(), save={mons:[mon(3,74,2,"low"),mon(3,88,2,"high"),mon(8,100,4),mon(9)]};
  const before=structuredClone(save), result=run(save);
  assert.deepEqual(save,before);
  assert.deepEqual(result.actions.map(a=>[a.uid,a.kind]),[["high","level"],["8","rank"]]);
  assert.equal(run(structuredClone(save)),result);
  save.mons[1].level=100;
  assert.notEqual(run(save),result);
  assert.ok(Math.abs(run(save).score-result.score-result.actions[0].delta)<1e-8);
  assert.match(run(save,"bbbbbbbbbb").error,/版本/);
  assert.match(run({mons:[mon(99)]}).error,/覆盖/);
  assert.equal(run({mons:[mon(99),mon(1)]}).missing,1);
});
test("逐个动作全量重排与增量比较一致",()=>{
  const run=fixture();
  for(let seed=0;seed<16;seed++){
    const mons=Array.from({length:9},(_,i)=>mon(i+1,(seed+i)%4?100:90,(seed*3+i)%6));
    const result=run({mons});
    const all=mons.filter(m=>m.level<100||m.rank<5).map(m=>{
      const replacement={...m,level:100,rank:m.rank+Number(m.level===100)};
      return run({mons:mons.map(x=>x===m?replacement:x)}).score-result.score;
    }).filter(x=>x>1e-8).sort((a,b)=>b-a).slice(0,3);
    assert.deepEqual(result.actions.map(a=>a.delta.toFixed(6)),all.map(x=>x.toFixed(6)));
  }
});

test("仅在打开养成页时读取本地表，等待期间的新存档优先",async()=>{
  const manifest=require("../manifest.json");
  assert.ok(manifest.web_accessible_resources.some(r=>r.resources.includes("growth.bin")));
  const scripts=manifest.content_scripts[0].js;
  assert.ok(scripts.includes("box-growth.js"));
  const content=fs.readFileSync(require.resolve("../content.js"),"utf8");
  assert.match(content,/case "show-growth": showScreen\("growth"\)/);
  let release,loads=0;
  const view={};
  const current={mons:[mon(382,80,3)]};
  let open=true;
  const show=growth.controller({data,rules,view,active:()=>open,build:()=>null,read:()=>current,
    load:()=>{loads++;return new Promise(resolve=>release=resolve);},esc:String,
    pokemonButton:require("../components.js").create(require("../view-model.js")).pokemonButton});
  assert.equal(loads,0);
  const first=show();
  open=false;
  const bytes=fs.readFileSync(require.resolve("../growth.bin"));
  release(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
  await first;
  assert.equal(view.innerHTML,undefined);
  open=true;
  await show();
  assert.match(view.innerHTML,/盖欧卡/);
  assert.match(view.innerHTML, /<summary>.*<button [^>]*data-mon-detail="382"[^>]*data-uid="382"[^>]*>盖欧卡<[/]button>/);
  assert.match(view.innerHTML, /空位 → <button [^>]*data-uid="382"[^>]*>盖欧卡<[/]button>/);
  assert.match(view.innerHTML, /<li><b><button [^>]*data-mon-detail="[0-9]+"[^>]*>[^<]+<[/]button> · /);
  assert.match(view.innerHTML,/练到 100 级/);
  current.mons[0].level=100;
  await show();
  assert.match(view.innerHTML,/R4/);
  assert.equal(loads,1);
});

test("闪光加成与 Scorer 对 v0.6.401 五阶首领中性样本的独立复算相符",()=>{
  const file=fs.readFileSync(require.resolve("../growth.bin"));
  const table=growth.decode(file.buffer.slice(file.byteOffset,file.byteOffset+file.length));
  const first=table.targets.findIndex(t=>t.id===145);
  const offset=(table.forms[382].start+5)*table.targets.length+first;
  assert.ok(Math.abs(table.values[offset]-126.80)<0.01);
  assert.ok(Math.abs(table.values[offset+6*table.targets.length]-145.59)<0.01);
});

test("同种重复个体不应导致每项行动遍历所有候补",()=>{
  let calls=0;
  const countRules={create(opts){
    const team=rules.create(opts);
    return {...team,apart(a,b){calls++;return team.apart(a,b)}};
  }};
  const forms={1:{start:0},2:{start:0},3:{start:0}};
  const targets=[{mode:0},{mode:1},{mode:2}];
  const run=growth.create({...sample,pokemon:{1:{},2:{},3:{}}},{
    clientSha:sha,forms,targets,values:Array.from({length:18},(_,i)=>100+Math.floor(i/3))
  },countRules);
  const mons=Array.from({length:1000},(_,i)=>mon(1+i%3,100,4,"x"+i));
  assert.equal(run({mons}).actions.length,3);
  assert.ok(calls<50000, String(calls));
});

test("明细分差与操作后重新计算一致，包含一对多替换和重复形态",()=>{
  const bytes=fs.readFileSync(require.resolve("../growth.bin"));
  const table=growth.decode(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
  const run=growth.create(data,table,rules);
  const mons=[mon(382),mon(250),mon(3),mon(6),mon(9),mon(25),mon(150,90),mon(94,100,1),
    mon(94,100,1,"repeat"),mon(94,100,1,"third"),mon(149,85),mon(376,75),mon(445,100,2)];
  const result=run({mons});
  assert.equal(result.actions.length,3);
  for(const action of result.actions){
    const next=run({mons:mons.map(m=>m.uid===action.uid?{...m,level:100,rank:m.rank+Number(action.kind==="rank")}:m)});
    const sum=[0,0,0];
    for(const {target,before,after,delta} of action.changes){
      const total=rows=>rows.reduce((acc,m)=>acc+m.points,0);
      assert.ok(Math.abs((total(after)-total(before))/(target.mode===1?3:6)-delta)<1e-6);
      sum[target.mode]+=delta/table.targets.filter(t=>t.mode===target.mode).length;
    }
    assert.ok(Math.abs(next.score-result.score-action.delta)<1e-6);
    assert.ok(sum.every((value,i)=>Math.abs(next.modes[i]-result.modes[i]-value)<1e-6));
  }
});
