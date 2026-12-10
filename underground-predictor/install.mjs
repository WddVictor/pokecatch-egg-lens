import { chmodSync, mkdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HOST = "com.pokecatch_egg_lens.underground";
const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";

function install() {
  if (process.platform !== "darwin") throw new Error("本地模拟器当前仅支持 macOS");
  const { values } = parseArgs({ options: {
    bundle: { type: "string" }, "extension-id": { type: "string" },
  } });
  const extensionId = values["extension-id"];
  if (!/^[a-p]{32}$/.test(extensionId || "") || !values.bundle) {
    throw new Error("用法: node underground-predictor/install.mjs --extension-id <Chrome 扩展 ID> --bundle <本地 app.js>");
  }

  const applicationSupport = join(homedir(), "Library", "Application Support");
  const app = join(applicationSupport, "PokeCatch Egg Lens");
  const registry = join(applicationSupport, "Google", "Chrome", "NativeMessagingHosts");
  mkdirSync(app, { recursive: true, mode: 0o700 });
  mkdirSync(registry, { recursive: true });
  const launcher = join(app, "underground-host");
  const cli = realpathSync(fileURLToPath(new URL("predict.mjs", import.meta.url)));
  const command = [realpathSync(process.execPath), cli, "--native", "--bundle", realpathSync(values.bundle)];
  const launchScript = `#!/bin/sh\nexec /usr/bin/env -i PATH=/usr/bin:/bin ${command.map(quote).join(" ")} "$@"\n`;
  const manifest = { name: HOST, description: "PokeCatch Egg Lens underground simulator", path: launcher,
    type: "stdio", allowed_origins: [`chrome-extension://${extensionId}/`] };
  writeFileSync(`${launcher}.${process.pid}`, launchScript, { mode: 0o700, flag: "wx" });
  renameSync(`${launcher}.${process.pid}`, launcher);
  chmodSync(launcher, 0o700);
  const registration = join(registry, `${HOST}.json`);
  writeFileSync(`${registration}.${process.pid}`, JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  renameSync(`${registration}.${process.pid}`, registration);
  process.stdout.write(`已登记 Chrome 本地模拟器\n${registration}\n`);
}

try { install(); }
catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
