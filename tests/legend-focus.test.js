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
  const cancel = content.slice(content.indexOf('if (target.closest("[data-legend-cancel]"'), content.indexOf("const legendFill = target.closest"));
  await evaluate(`${source("components.js")}\n${source("legend-controller.js")}
    document.head.innerHTML = '<meta http-equiv="Content-Security-Policy" content="img-src data:">';
    const shadow = document.body.attachShadow({mode: 'open'});
    shadow.innerHTML = '<div class="recommend-slot"></div>';
    const recommendTab = 'legend', dexRegions = {}, legendTiers = {}, save = {};
    const recommendPositions = new Map();
    let legendPending = null, lastRecommendHtml = '', publish, signal;
    const components = PokecatchEggComponents.create({formatClock: () => ''});
    const stopRecommendSpinner = () => {}, updateLegendActivity = () => {}, legendPanelOpen = () => true, renderLegendIfOpen = () => renderRecommend(save);
    const legendController = PokecatchLegendController.create({signature: () => '', onChange: renderLegendIfOpen,
      targets: () => [{zone:250, boss:250, name:'Ho-Oh', nextTier:1}],
      computeScan: (save, settings, progress, options) => { publish = progress; signal = options.signal; return new Promise(() => {}); }});
    ${render}
    shadow.addEventListener('click', ({target}) => { ${cancel} });
    renderRecommend(save); legendController.scan(); publish({done:0,total:5});
    const summary = '[data-rec-disclosure="legend-zone-250"] > summary';
    shadow.querySelector(summary).focus(); publish({done:1});
    const summaryRetained = shadow.activeElement === shadow.querySelector(summary);
    shadow.querySelector('[data-legend-cancel]').focus(); publish({done:2}); publish({done:3}); void 0;`);
  assert.equal(await evaluate("shadow.activeElement?.matches('[data-legend-cancel]')"), true);
  const enter = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 };
  await send("Input.dispatchKeyEvent", { ...enter, type: "keyDown", text: "\r" }, sessionId);
  await send("Input.dispatchKeyEvent", { ...enter, type: "keyUp" }, sessionId);
  assert.deepEqual(await evaluate("[summaryRetained, signal.aborted, legendController.snapshot().status]"), [true, true, "idle"]);
});
