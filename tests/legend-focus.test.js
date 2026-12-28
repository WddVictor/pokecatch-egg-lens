const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const chrome = [process.env.CHROME_BIN, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/chromium", "/usr/bin/google-chrome"].find(file => file && fs.existsSync(file));

test("keyboard Cancel and row summary keep focus across streamed legend frames", { skip: !chrome, timeout: 15000 }, async t => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "legend-focus-"));
  const browser = spawn(chrome, ["--headless", "--disable-gpu", "--no-first-run", "--disable-background-networking",
    `--user-data-dir=${profile}`, "--remote-debugging-pipe", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const exited = once(browser, "exit");
  t.after(async () => {
    browser.kill();
    await exited;
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  });
  let sequence = 0;
  let buffer = "";
  const pending = new Map();
  browser.stdio[4].setEncoding("utf8").on("data", chunk => {
    buffer += chunk;
    const messages = buffer.split("\0");
    buffer = messages.pop();
    for (const message of messages) {
      const response = JSON.parse(message);
      pending.get(response.id)?.(response);
      pending.delete(response.id);
    }
  });
  async function send(method, params, sessionId) {
    const id = ++sequence;
    const response = new Promise(resolve => pending.set(id, resolve));
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
    const { result, error } = await Promise.race([response, exited.then(([code, signal]) => {
      throw new Error(`Chrome exited during ${method} (${code ?? signal})`);
    })]);
    assert.ifError(error);
    return result;
  }
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.bringToFront", {}, sessionId);
  async function evaluate(expression) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true }, sessionId);
    assert.equal(exceptionDetails, undefined, exceptionDetails?.exception?.description);
    return result.value;
  }
  const source = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
  const content = source("content.js");
  const render = content.slice(content.indexOf("function renderRecommend(save,"), content.indexOf("function openGameTab("));
  const cancel = content.slice(content.indexOf('const teamCancel = target.closest'), content.indexOf('const recTab = target.closest'));
  await evaluate(`${source("battle-data.js")}\n${source("team-rules.js")}\n${source("save-signature.js")}\n${source("legend-model.js")}\n${source("components.js")}\n${source("legend-controller.js")}\n${source("team-job-center.js")}
    document.head.innerHTML = '<meta http-equiv="Content-Security-Policy" content="img-src data:">';
    const shadow = document.body.attachShadow({mode: 'open'});
    shadow.innerHTML = '<div class="recommend-slot"></div>';
    const recommendTab = 'legend', dexRegions = {}, legendTiers = {}, save = {};
    const recommendPositions = new Map();
    let lastRecommendHtml = '', publish, signal;
    const components = PokecatchEggComponents.create({formatClock: () => ''});
    const legendModel = PokecatchLegendModel.create({data: PokecatchBattleData});
    const stopRecommendSpinner = () => {}, updateTeamActivity = () => {}, legendPanelOpen = () => true;
    const renderLegendIfOpen = () => renderRecommend(save);
    const legendController = PokecatchLegendController.create({signature: () => '', onChange: renderLegendIfOpen,
      targets: () => [{zone:250, boss:250, name:'Ho-Oh', nextTier:1, open:true, region:'johto'},
        {zone:150, boss:150, name:'超梦', nextTier:1, open:false, region:'kanto'}],
      computeScan: (save, settings, progress, options) => { publish = progress; signal = options.signal; return new Promise(() => {}); }});
    const teamJobCenter = PokecatchTeamJobCenter.create({onChange: updateTeamActivity});
    const renderTeamIfOpen = () => renderRecommend(save);
    teamJobCenter.start({tab:'legend', label:'传说', scope:'全部地区',
      progress: () => legendController.snapshot().progress, cancel: () => legendController.cancel()});
    ${render}
    shadow.addEventListener('click', ({target}) => { ${cancel} });
    renderRecommend(save); legendController.scan(); publish({done:0,total:5});
    const summary = '[data-rec-disclosure="legend-zone-250"] > summary';
    shadow.querySelector(summary).focus(); publish({done:1});
    const summaryRetained = shadow.activeElement === shadow.querySelector(summary);
    const controls = '[data-rec-disclosure="legend-settings"] > summary';
    shadow.querySelector(controls).click(); shadow.querySelector(controls).focus(); publish({done:2});
    const settingsRetained = shadow.activeElement === shadow.querySelector(controls) && shadow.activeElement.parentElement.open;
    const slot = shadow.querySelector('.recommend-slot');
    const find = selector => slot.querySelector(selector);
    const visible = () => [...slot.querySelectorAll('[data-rec-target]:not([hidden])')].map(el => el.dataset.legendZone);
    const query = find('[data-target-query]');
    query.focus(); query.value = 'ho-o'; query.setSelectionRange(2,2);
    filterTeamTargets(slot);
    publish({done:3}); void 0;`);
  assert.deepEqual(await evaluate("[visible(), shadow.activeElement.value, shadow.activeElement.selectionStart]"), [["250"], "ho-o", 2]);
  assert.deepEqual(await evaluate(`
    find('[data-target-query]').value = '超梦';
    find('[data-target-filter]').value = 'open';
    filterTeamTargets(slot);
    [visible(), find('[data-target-empty]').hidden]`), [[], false]);
  assert.deepEqual(await evaluate("filterTeamTargets(slot, true); visible()"), ["250", "150"]);
  await evaluate("find('[data-legend-cancel]').focus(); publish({done:4}); void 0");
  assert.equal(await evaluate("settingsRetained"), true);
  assert.equal(await evaluate("shadow.activeElement?.matches('[data-legend-cancel]')"), true);
  const enter = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 };
  await send("Input.dispatchKeyEvent", { ...enter, type: "keyDown", text: "\r" }, sessionId);
  await send("Input.dispatchKeyEvent", { ...enter, type: "keyUp" }, sessionId);
  assert.deepEqual(await evaluate("[summaryRetained, signal.aborted, legendController.snapshot().status]"), [true, true, "idle"]);
  assert.equal(await evaluate(`
    const completed = teamJobCenter.start({tab:'legend', label:'传说'});
    teamJobCenter.succeed(completed.id);
    renderRecommend(save, true);
    teamJobCenter.get(completed.id).seen`), true);
});
