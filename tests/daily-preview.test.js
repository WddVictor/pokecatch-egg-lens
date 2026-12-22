const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../recommend-controller.js");

test("日常短算不当作完整结果复用，完整结果满足后续预览", async () => {
  const calls = [];
  const controller = create({ signature: ctx => ctx.day, compute: (ctx, { preview }) => {
    calls.push(preview);
    return { day:ctx.day, preview };
  } });
  controller.updateContext({ day:1 });
  assert.equal((await controller.refresh({ preview:true, reuse:true })).preview, true);
  assert.equal((await controller.refresh({ preview:true, reuse:true })).cached, true);
  assert.equal((await controller.refresh({ reuse:true })).preview, false);
  assert.equal((await controller.refresh({ preview:true, reuse:true })).preview, false);
  controller.updateContext({ day:2 });
  assert.equal((await controller.refresh({ preview:true, reuse:true })).result.day, 2);
  assert.deepEqual(calls,[true,false,true]);
});
