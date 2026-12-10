import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HOST = "com.pokecatch_egg_lens.underground";
const PACKAGE = "com.pokecatch.egg-lens.simulator";
const NODE_VERSION = "22.24.0";
const SHA256 = "3c50870c74752340f1413be9b5005f1b1d71dbbe8e1a890a9425568614a75b5b";
const ROOT = realpathSync(fileURLToPath(new URL("..", import.meta.url)));
const SUPPORT = "Library/Application Support";
const INSTALL = `${SUPPORT}/PokeCatch Egg Lens/Simulator`;
const CHROME = `${SUPPORT}/Google/Chrome/NativeMessagingHosts`;
const PROJECT_FILES = ["save-wire.js", "underground-request.js", "underground-progress.js",
  ...["predict", "worker", "engine", "solver", "bundle-cache"].map(name => `underground-predictor/${name}.mjs`)];
const run = (command, args) => execFileSync(command, args, { stdio: "inherit" });
const extensionIdOf = directory => createHash("sha256").update(directory).digest("hex").slice(0, 32)
  .replace(/[0-9a-f]/g, char => String.fromCharCode(97 + parseInt(char, 16)));

function build() {
  if (process.platform !== "darwin" || process.arch !== "arm64") throw new Error("请在 Apple 芯片 Mac 上构建本安装包");
  const { values } = parseArgs({ options: { "extension-id": { type: "string" }, sign: { type: "string" }, output: { type: "string" } } });
  const extensionId = values["extension-id"] ?? extensionIdOf(ROOT);
  if (!/^[a-p]{32}$/.test(extensionId)) throw new Error("Chrome 扩展 ID 无效");
  if (values.sign && !values.sign.startsWith("Developer ID Installer: ")) throw new Error("安装包签名需要 Developer ID Installer 证书");
  const { version } = JSON.parse(readFileSync(join(ROOT, "manifest.json"), "utf8"));
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("扩展版本无效");
  const output = resolve(values.output ?? join(ROOT, "underground-predictor/dist"));
  const work = mkdtempSync(join(tmpdir(), "pokecatch-simulator-pkg-"));
  try {
    const payload = join(work, "payload");
    const simulator = join(payload, INSTALL);
    const registration = join(payload, CHROME);
    const archive = join(work, "node.tar.gz");
    const flavor = `node-v${NODE_VERSION}-darwin-arm64`;
    mkdirSync(simulator, { recursive: true });
    mkdirSync(registration, { recursive: true });
    run("/usr/bin/curl", ["--fail", "--silent", "--show-error", "--proto", "=https", "--max-time", "180", "--output", archive,
      `https://nodejs.org/dist/v${NODE_VERSION}/${flavor}.tar.gz`]);
    if (createHash("sha256").update(readFileSync(archive)).digest("hex") !== SHA256) throw new Error("Node.js 下载校验失败");
    run("/usr/bin/tar", ["-xf", archive, "-C", simulator, "--strip-components", "1", `${flavor}/bin/node`, `${flavor}/LICENSE`]);
    for (const file of PROJECT_FILES) {
      const target = join(simulator, file);
      mkdirSync(resolve(target, ".."), { recursive: true });
      copyFileSync(join(ROOT, file), target);
    }
    writeFileSync(join(simulator, "underground-host"), `#!/bin/sh
set -eu
base=$(CDPATH= cd -- "$(/usr/bin/dirname "$0")" && /bin/pwd)
exec /usr/bin/env -i PATH=/usr/bin:/bin "$base/bin/node" "$base/underground-predictor/predict.mjs" --native --cache "$base/bundles" "$@"
`, { mode: 0o755 });
    writeFileSync(join(registration, `${HOST}.json`), JSON.stringify({ name: HOST, description: "PokeCatch Egg Lens underground simulator",
      path: join(homedir(), INSTALL, "underground-host"), type: "stdio", allowed_origins: [`chrome-extension://${extensionId}/`] }), { mode: 0o600 });
    const component = "simulator-component.pkg";
    run("/usr/bin/pkgbuild", ["--root", payload, "--identifier", PACKAGE, "--version", version, "--install-location", "/", join(work, component)]);
    const distribution = join(work, "Distribution.xml");
    writeFileSync(distribution, `<?xml version="1.0" encoding="UTF-8"?>
<installer-gui-script minSpecVersion="2">
  <title>PokeCatch 本地模拟器</title>
  <options customize="never" hostArchitectures="arm64"/>
  <domains enable_anywhere="false" enable_currentUserHome="true" enable_localSystem="false"/>
  <allowed-os-versions><os-version min="13.5"/></allowed-os-versions>
  <choices-outline><line choice="simulator"/></choices-outline>
  <choice id="simulator" visible="false"><pkg-ref id="${PACKAGE}"/></choice>
  <pkg-ref id="${PACKAGE}" version="${version}">${component}</pkg-ref>
</installer-gui-script>
`);
    const name = `PokeCatch-Simulator-${version}-macos-arm64.pkg`;
    mkdirSync(output, { recursive: true });
    const staging = mkdtempSync(join(output, ".build-"));
    try {
      run("/usr/bin/productbuild", ["--distribution", distribution, "--package-path", work,
        ...(values.sign ? ["--sign", values.sign] : []), join(staging, name)]);
      writeFileSync(join(staging, "installer.json"), JSON.stringify({ extensionId, version, arch: "arm64", signed: Boolean(values.sign) }) + "\n");
      renameSync(join(staging, name), join(output, name));
      renameSync(join(staging, "installer.json"), join(output, "installer.json"));
    } finally {
      rmSync(staging, { recursive: true, force: true });
    }
    process.stdout.write(`${join(output, name)}\nChrome 扩展 ID: ${extensionId}\n`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

try { build(); }
catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
