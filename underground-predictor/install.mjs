import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HOST = "com.pokecatch_egg_lens.underground";
const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";

function checkoutExtensionId() {
  const root = realpathSync(fileURLToPath(new URL("..", import.meta.url)));
  const { key } = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  return createHash("sha256").update(key ? Buffer.from(key, "base64") : root).digest("hex").slice(0, 32)
    .replace(/[0-9a-f]/g, digit => String.fromCharCode(97 + Number.parseInt(digit, 16)));
}

function install() {
  if (process.platform !== "darwin") throw new Error("本地模拟器当前仅支持 macOS");
  if (Number(process.versions.node.split(".")[0]) < 22) throw new Error("本地模拟器需要 Node.js 22 或更新版本");
  const { values } = parseArgs({ options: {
    "extension-id": { type: "string" }, help: { type: "boolean", short: "h" },
  } });
  if (values.help) {
    process.stdout.write("用法: node underground-predictor/install.mjs [--extension-id <Chrome 扩展 ID>]\n");
    return;
  }
  const extensionId = values["extension-id"] ?? checkoutExtensionId();
  if (!/^[a-p]{32}$/.test(extensionId)) throw new Error("Chrome 扩展 ID 无效");

  const applicationSupport = join(homedir(), "Library", "Application Support");
  const app = join(applicationSupport, "PokeCatch Egg Lens");
  const registry = join(applicationSupport, "Google", "Chrome", "NativeMessagingHosts");
  mkdirSync(app, { recursive: true, mode: 0o700 });
  mkdirSync(registry, { recursive: true });
  const launcher = join(app, "underground-host");
  const cli = realpathSync(fileURLToPath(new URL("predict.mjs", import.meta.url)));
  const cache = join(app, "Simulator", "bundles");
  const command = [realpathSync(process.execPath), cli, "--native", "--cache", cache];
  const launchScript = `#!/bin/sh\nexec /usr/bin/env -i PATH=/usr/bin:/bin ${command.map(quote).join(" ")} "$@"\n`;
  const manifest = { name: HOST, description: "PokeCatch Egg Lens underground simulator", path: launcher,
    type: "stdio", allowed_origins: [`chrome-extension://${extensionId}/`] };
  writeFileSync(`${launcher}.${process.pid}`, launchScript, { mode: 0o700, flag: "wx" });
  renameSync(`${launcher}.${process.pid}`, launcher);
  chmodSync(launcher, 0o700);
  const registration = join(registry, `${HOST}.json`);
  writeFileSync(`${registration}.${process.pid}`, JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  renameSync(`${registration}.${process.pid}`, registration);
  process.stdout.write(`已注册 Chrome 本地模拟器（${extensionId}）\n回到地下通道，点击「检测安装并准备」。\n`);
}

try { install(); }
catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
