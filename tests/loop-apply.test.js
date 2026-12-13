const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const content = fs.readFileSync(path.join(__dirname, "..", "content.js"), "utf8");
const chapters = [
  { name: "灰色徽章", region: "kanto" },
  { name: "四天王：科拿", region: "kanto" },
  { name: "联盟冠军", region: "kanto" },
  { name: "虫虫徽章", region: "unova" },
  { name: "四天王：婉龙", region: "unova" },
  { name: "联盟冠军", region: "unova" },
];
const wildChapters = [{}, { league: true }, { league: true }, {}, { league: true }, { league: true }];
const regionNames = { kanto: "关都", unova: "合众" };

function harness(loops, input) {
  const loopModel = require("../loop-chapters.js").create({ chapters, wildChapters, regionNames });
  const save = { adv: { unlocked: 5, loops: [...loops] } };
  const controlClicks = [];
  const regionClicks = [];
  const copied = [];
  let mapActive = false;

  const controlFor = (key) => ({
    getAttribute(name) {
      return name === "aria-checked" ? String(save.adv.loops.map(String).includes(key)) : null;
    },
    click() {
      controlClicks.push(key);
      const present = save.adv.loops.map(String).includes(key);
      if (present) save.adv.loops = save.adv.loops.filter((value) => String(value) !== key);
      else save.adv.loops.push(/^\d+$/.test(key) ? Number(key) : key);
    },
  });
  const controls = new Map();
  for (let index = 0; index < chapters.length; index++) {
    const key = loopModel.loopKeyOf(index);
    const selector = key.startsWith("L")
      ? `.mp-row[data-ch="L"] .pg-loop[data-loop="${key}"]`
      : `.mp-row[data-ch="${index}"] .pg-loop[data-loop="${index}"]`;
    controls.set(selector, controlFor(key));
  }

  const elements = {
    current: { innerHTML: "" },
    currentCount: { textContent: "" },
    input: { value: input },
    preview: { innerHTML: "" },
    previewCount: { textContent: "" },
    errors: { innerHTML: "", hidden: true },
    apply: { disabled: false },
    copy: { textContent: "复制", disabled: false },
  };
  const shadow = {
    querySelector(selector) {
      return {
        ".loop-current": elements.current,
        ".loop-current-count": elements.currentCount,
        ".loop-input": elements.input,
        ".loop-preview": elements.preview,
        ".loop-preview-count": elements.previewCount,
        ".loop-errors": elements.errors,
        ".loop-apply": elements.apply,
        ".loop-copy": elements.copy,
      }[selector] || null;
    },
  };
  const document = {
    querySelector(selector) {
      if (selector === '#tabs [data-screen="map"]') {
        return {
          classList: { contains: () => false },
          click() { mapActive = true; },
        };
      }
      if (selector === "#screen-map.active") return mapActive ? {} : null;
      if (selector.startsWith(".rg.open[data-rg=")) {
        return { click() { regionClicks.push(selector); } };
      }
      return controls.get(selector) || null;
    },
  };
  const context = vm.createContext({
    chapters,
    wildChapters,
    regionNames,
    loopModel,
    loopInput: input,
    loopBusy: false,
    loopError: "",
    loopCopyTimer: 0,
    readSave: () => save,
    waitFor: async (fn) => fn(),
    setTimeout: () => 1,
    clearTimeout: () => {},
    navigator: { clipboard: { writeText: async (text) => { copied.push(text); } } },
    document,
    shadow,
    components: {
      loopCurrent: () => "current",
      loopPreview: () => "preview",
      loopErrors: () => "errors",
    },
    showDexToast: () => {},
  });
  const start = content.indexOf("function renderLoop(");
  const end = content.indexOf("function startRoam", start);
  assert.ok(start >= 0 && end > start);
  vm.runInContext(content.slice(start, end), context);
  return { context, save, elements, controlClicks, regionClicks, copied };
}

test("loopApply：清空当前循环并设置目标，不会把同键目标误判为失败", async () => {
  const h = harness(["L"], "0|灰色徽章\n3|虫虫徽章");
  await h.context.applyLoops();
  assert.deepEqual(h.save.adv.loops.map(String), ["0", "3"]);
  assert.ok(h.controlClicks.includes("L"));
  assert.ok(h.controlClicks.includes("0"));
  assert.ok(h.controlClicks.includes("3"));
  assert.equal(h.context.loopBusy, false);
  assert.equal(h.context.loopError, "");
});

test("loopApply：目标与当前键相同时先关后开，最终仍算成功", async () => {
  const h = harness([0], "0|灰色徽章");
  await h.context.applyLoops();
  assert.deepEqual(h.save.adv.loops.map(String), ["0"]);
  assert.deepEqual(h.controlClicks, ["0", "0"]);
  assert.equal(h.context.loopError, "");
});

test("loopApply：联盟章节映射到 L:地区 并点击联盟行开关", async () => {
  const h = harness([], "4|四天王：婉龙");
  await h.context.applyLoops();
  assert.deepEqual(h.save.adv.loops, ["L:unova"]);
  assert.deepEqual(h.controlClicks, ["L:unova"]);
  assert.equal(h.context.loopError, "");
});

test("loopApply：校验失败时不打开地图也不点击开关", async () => {
  const h = harness([1], "3|错误名字");
  const before = JSON.stringify(h.save);
  await h.context.applyLoops();
  assert.equal(JSON.stringify(h.save), before);
  assert.deepEqual(h.controlClicks, []);
  assert.deepEqual(h.regionClicks, []);
});

test("loopApply：当前循环有未知键时阻止清空并显示错误", async () => {
  const h = harness(["bogus"], "0|灰色徽章");
  const before = JSON.stringify(h.save);
  await h.context.applyLoops();
  assert.equal(JSON.stringify(h.save), before);
  assert.deepEqual(h.controlClicks, []);
  assert.match(h.context.loopError, /无法识别/);
});

test("loopApply：复制当前循环时输出可再次粘贴的列表", async () => {
  const h = harness([3, "L:unova"], "");
  await h.context.copyCurrentLoops();
  assert.deepEqual(h.copied, ["3|虫虫徽章\n4|四天王：婉龙"]);
  assert.equal(h.elements.copy.textContent, "已复制");
});
