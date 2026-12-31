#!/usr/bin/env node
import { spawn } from "node:child_process";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { endianness } from "node:os";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { bundlePath, checkBundle, prepareBundle } from "./bundle-cache.mjs";
import { openTeamStores, openTrialStore } from "./trial-store.mjs";

const MAX_INPUT = 8 * 1024 * 1024;
const MAX_OUTPUT = 1024 * 1024;
const SIMULATION_WORKERS = 6;
const PROGRESS_TIMEOUT_MS = 120000;
const WORKER = fileURLToPath(new URL("worker.mjs", import.meta.url));
const READABLE = [
  "worker.mjs", "engine.mjs", "battle-fast.mjs", "battle-shape.mjs",
  "vendor/acorn.mjs", "ranked-training.mjs", "under-training.mjs", "../training.js",
  "tower-fast.mjs", "tower-sim.mjs", "tower-pool.mjs", "legend-sim.mjs",
  "league-sim.mjs", "legend-pool.mjs", "worker-group.mjs", "solver.mjs",
  "simulation-pool.mjs", "trial-cache.mjs", "team-cache.mjs", "../battle-data.js",
  "../save-wire.js", "../save-signature.js", "../team-rules.js", "../underground-request.js", "../underground-progress.js",
].map(file => fileURLToPath(new URL(file, import.meta.url)));

async function predict(input, bundle, onProgress, trialDirectory, cancelOnDisconnect = false) {
  if (process.platform !== "darwin") throw new Error("本地模拟器当前仅支持 macOS");
  if (!bundle) throw new Error("请用 --bundle 指定本地官方游戏脚本");
  const bundlePath = realpathSync(bundle);
  const request = trialDirectory ? JSON.parse(input) : null;
  if (request?.mode === "tower" || request?.mode === "training") trialDirectory = null;
  const ranked = request?.mode === "legend" || request?.mode === "league";
  const trials = trialDirectory && !ranked ? openTrialStore(trialDirectory) : null;
  const teamStores = trialDirectory ? openTeamStores(trialDirectory, { ranked }) : null;
  const payload = teamStores ? JSON.stringify({ request, trials: trials?.entries,
    teams: { candidates: teamStores.candidates.entries, battles: teamStores.battles?.entries },
  }) : input;
  return await new Promise((resolve, reject) => {
    const env = { PATH: "/usr/bin:/bin", TZ: Intl.DateTimeFormat().resolvedOptions().timeZone, POKECATCH_HOST_PID: String(process.pid) };
    const child = spawn("/usr/bin/sandbox-exec", ["-p", "(version 1) (allow default) (deny network*) (deny file-write*)",
      process.execPath, "--experimental-permission", "--allow-worker", ...[...READABLE, bundlePath].map(file => `--allow-fs-read=${file}`),
      WORKER, bundlePath, String(SIMULATION_WORKERS), ...(teamStores ? ["--cache"] : [])], { env, stdio: ["pipe", "pipe", "pipe"] });
    const killWorker = () => child.kill("SIGKILL");
    const terminate = () => process.exit(1);
    process.once("exit", killWorker);
    const signals = ["SIGTERM", "SIGHUP", "SIGINT"];
    for (const signal of signals) process.once(signal, terminate);
    if (cancelOnDisconnect) {
      process.stdin.once("end", terminate);
      process.stdin.resume();
      if (process.stdin.readableEnded) terminate();
    }
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("模拟超时：连续 120 秒没有收到新进度，请重试"));
    }, PROGRESS_TIMEOUT_MS);
    let output = "";
    let response;
    function outputTooLarge() {
      child.kill("SIGKILL");
      reject(new Error("模拟输出超过上限"));
    }
    function consume(line) {
      const message = JSON.parse(line);
      if (message.type === "progress") {
        timer.refresh();
        onProgress?.(message);
      } else if (message.type === "trials") trials?.persist(message.runs);
      else if (message.type === "candidates" || message.type === "battles") teamStores?.[message.type]?.persist(message.runs);
      else response = message;
    }
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", part => {
      output += part;
      try {
        for (let end; (end = output.indexOf("\n")) !== -1;) {
          const line = output.slice(0, end);
          if (Buffer.byteLength(line) > MAX_OUTPUT) return outputTooLarge();
          consume(line);
          output = output.slice(end + 1);
        }
        if (Buffer.byteLength(output) > MAX_OUTPUT) outputTooLarge();
      } catch {
        child.kill("SIGKILL");
        reject(new Error("隔离模拟进程返回了无效结果"));
      }
    });
    child.stderr.resume();
    child.on("error", error => {
      clearTimeout(timer);
      reject(new Error(`无法启动隔离模拟进程（${error.code || "启动失败"}）`));
    });
    child.on("close", code => {
      clearTimeout(timer);
      process.off("exit", killWorker);
      for (const signal of signals) process.off(signal, terminate);
      if (cancelOnDisconnect) {
        process.stdin.off("end", terminate);
        process.stdin.pause();
      }
      if (code !== 0) return reject(new Error("隔离模拟进程退出，请检查 Node.js 版本和本地脚本"));
      try {
        if (output) consume(output);
        if (!response) throw new Error();
        resolve(response);
      }
      catch { reject(new Error("隔离模拟进程返回了无效结果")); }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(payload);
  });
}

async function readNativeMessage() {
  let data = Buffer.alloc(0);
  for await (const part of process.stdin.iterator({ destroyOnReturn: false })) {
    data = Buffer.concat([data, part]);
    if (data.length < 4) continue;
    const size = endianness() === "LE" ? data.readUInt32LE() : data.readUInt32BE();
    if (!size || size > MAX_INPUT) throw new Error("无效的模拟请求长度");
    if (data.length >= size + 4) return data.subarray(4, size + 4);
  }
  throw new Error("模拟请求不完整");
}

function writeNativeMessage(message) {
  const body = Buffer.from(JSON.stringify(message));
  if (body.length > MAX_OUTPUT) throw new Error("模拟输出超过上限");
  const header = Buffer.alloc(4);
  if (endianness() === "LE") header.writeUInt32LE(body.length);
  else header.writeUInt32BE(body.length);
  process.stdout.write(Buffer.concat([header, body]));
}

async function runNative(input, { bundle, cache }) {
  const { action, build, progress, cancelOnDisconnect } = JSON.parse(input.toString("utf8"));
  const managed = Boolean(cache && !bundle);
  const game = bundle || (managed && build ? bundlePath(cache, build) : null);
  if (action === "status" || action === "prepare") {
    if (build !== undefined && (typeof build !== "string" || !/^[a-f0-9]{10}$/.test(build))) {
      throw new Error("游戏版本指纹无效");
    }
    if (action === "prepare" && managed && build) await prepareBundle(cache, build);
    const ready = Boolean(game && await checkBundle(game, build));
    return { ok: true, ready, managed, progress: true, remainingWorkers: SIMULATION_WORKERS };
  }
  if (managed && (!game || !await checkBundle(game, build))) {
    return { ok: false, code: "bundle-required", error: "请打开本地模拟器安装页，检测并准备当前游戏版本" };
  }
  return predict(input, game, progress === true ? writeNativeMessage : undefined, managed ? cache : null,
    cancelOnDisconnect === true);
}

try {
  const { values: options } = parseArgs({ allowPositionals: true, options: {
    bundle: { type: "string" }, input: { type: "string" }, output: { type: "string" },
    native: { type: "boolean" }, cache: { type: "string" }, help: { type: "boolean", short: "h" },
  } });
  if (options.native) {
    try {
      writeNativeMessage(await runNative(await readNativeMessage(), options));
    } catch (error) {
      writeNativeMessage({ ok: false, error: error.message });
    }
  } else if (options.help) {
    process.stdout.write("用法: node underground-predictor/predict.mjs --bundle app.js --input case.json [--output result.json]\n");
  } else {
    if (!options.input) throw new Error("请用 --input 指定 JSON 输入文件");
    const input = readFileSync(options.input);
    if (input.length > MAX_INPUT) throw new Error("输入文件超过 8 MiB");
    const response = await predict(input, options.bundle);
    if (!response?.ok) throw new Error(response?.error || "地下通道模拟失败");
    const text = JSON.stringify(response.result, null, 2) + "\n";
    if (options.output) writeFileSync(options.output, text, { flag: "wx", mode: 0o600 });
    else process.stdout.write(text);
  }
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
