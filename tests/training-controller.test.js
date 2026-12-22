const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create, keyOf } = require("../training-controller.js");

function inputs(changes = {}) {
  return { tab:"legend", target:"250", tier:2, build:"one", conditions:"battle", tiers:["rare"],
    save:{ mons:[{ uid:"a", id:94, level:67, rank:0, taste:{ up:1 } }] }, ...changes };
}
const result = { level:[], rank:[], base:1, n:10 };

test("养成签名包含未满级成员、个体口味与目标和模拟条件，忽略当前血量", () => {
  const key = keyOf(inputs());
  for (const changes of [{ tier:1 }, { target:"251" },{ tab:"league" }, { tiers:["mega"] }, { build:"two" }, { conditions:"other" }]) {
    assert.notEqual(keyOf(inputs(changes)), key);
  }
  for (const changes of [{ level:68 }, { uid:"b" }, { taste:{ up:2 } },{rank:1},{ban:true}]) {
    const input = inputs();
    Object.assign(input.save.mons[0],changes);
    assert.notEqual(keyOf(input),key);
  }
  const input = inputs();
  input.save.mons[0].hp = 50;
  assert.equal(keyOf(input),key);
});

test("按需开始，命中复用。改变筛选或等级时旧榜失效，不串用其他目标", async () => {
  const controller = create();
  let runs = 0;
  const start = target => controller.run({ target, tier:1, key: tiers => JSON.stringify([target,tiers]), compute:async () => {
    runs++;
    return result;
  } });
  assert.equal(controller.snapshot().status,"idle");
  await start("250");
  assert.equal(controller.snapshot().result,result);
  assert.equal(controller.snapshot(() => "changed").status,"stale");
  assert.equal((await start("250")).cached,true);
  controller.select(["rare"]);
  assert.equal(controller.snapshot().status,"stale");
  await start("250");
  await start("251");
  assert.equal(controller.snapshot().target,"251");
  assert.equal((await start("250")).cached,true);
  assert.equal(runs,3);
  controller.select([]);
  assert.equal((await start("250")).status,"error");
  assert.equal(runs,3);
});

test("养成进度可取消，迟到结果不覆盖重试，错误不缓存", async () => {
  const controller = create();
  const pending = Promise.withResolvers();
  const options = { target:"250",tier:1,key:()=>"one" };
  const run = controller.run({ ...options, compute: ({onProgress}) => {
    onProgress({completed:2,total:3});
    return pending.promise;
  }});
  assert.equal(controller.snapshot().progress.completed,2);
  controller.cancel();
  assert.equal(controller.snapshot().status,"idle");
  const failed = await controller.run({ ...options, compute: () => { throw Error("offline"); } });
  assert.equal(failed.error,"offline");
  await controller.run({ ...options, compute:() => result });
  pending.resolve({ ...result,base:2 });
  await run;
  assert.equal(controller.snapshot().result,result);
});

test("切换地下槽位后不再显示旧槽位的错误",async () => {
  const controller = create();
  await controller.run({ key:()=>"bay0",compute:() => { throw Error("槽位不可用"); } });
  assert.equal(controller.snapshot(()=>"bay0").error,"槽位不可用");
  assert.equal(controller.snapshot(()=>"bay1").error,undefined);
});
