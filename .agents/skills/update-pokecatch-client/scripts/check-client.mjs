#!/usr/bin/env node
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const ORIGIN = "https://pokecatch-online.app";
const APP_RE = /bundle\/app\.([a-f0-9]{10})\.js/;
const LANG_RE = /lang-(zh-Hans)\.([a-f0-9]{10})\.js/;
const APP_FILE = "pokecatch-app.js";
const LANG_FILE = "pokecatch-lang-zh.js";
const TIMEOUT = 25_000;

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function versionOf(source) {
  return /CHANGELOG=\[\{[^}]{0,600}?title:"[^"]*?v(\d+(?:\.\d+)+)/.exec(source)?.[1] ?? null;
}

async function fetchBytes(url) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!response.ok) throw new Error(`${url} 返回 HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

async function readOptional(path) {
  try {
    return await readFile(path);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function writeAtomic(path, bytes) {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  try {
    await writeFile(temp, bytes, { flag: "wx", mode: 0o600 });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      json: { type: "boolean" },
      write: { type: "boolean" },
      root: { type: "string", default: process.cwd() },
      origin: { type: "string", default: ORIGIN },
    },
  });
  const root = resolve(values.root);
  const origin = values.origin.replace(/\/+$/, "");
  const boot = Buffer.from(await fetchBytes(`${origin}/boot.js`)).toString("utf8");
  const build = APP_RE.exec(boot)?.[1];
  const langBuild = LANG_RE.exec(boot)?.[2];
  if (!build || !langBuild) {
    throw new Error("boot.js 里找不到 app/lang-zh-Hans 构建指纹");
  }

  const [liveAppBytes, liveLangBytes] = await Promise.all([
    fetchBytes(`${origin}/bundle/app.${build}.js`),
    fetchBytes(`${origin}/bundle/lang-zh-Hans.${langBuild}.js`),
  ]);
  const liveAppSha = sha256(liveAppBytes);
  const liveLangSha = sha256(liveLangBytes);
  if (!liveAppSha.startsWith(build)) throw new Error("app bundle SHA 与 boot.js 指纹不一致");
  if (!liveLangSha.startsWith(langBuild)) throw new Error("语言包 SHA 与 boot.js 指纹不一致");

  const localAppPath = join(root, "dev", "local", APP_FILE);
  const localLangPath = join(root, "dev", "local", LANG_FILE);
  const [localAppBytes, localLangBytes] = await Promise.all([
    readOptional(localAppPath),
    readOptional(localLangPath),
  ]);
  const localAppSha = localAppBytes ? sha256(localAppBytes) : null;
  const localLangSha = localLangBytes ? sha256(localLangBytes) : null;
  const liveVersion = versionOf(Buffer.from(liveAppBytes).toString("utf8"));
  const localVersion = localAppBytes ? versionOf(localAppBytes.toString("utf8")) : null;
  const status = !localAppBytes ? "missing-local"
    : localAppSha === liveAppSha && localLangSha === liveLangSha ? "up-to-date"
      : "update-available";

  const report = {
    status,
    origin,
    build,
    live: {
      version: liveVersion,
      appSha256: liveAppSha,
      languageSha256: liveLangSha,
      appBytes: liveAppBytes.length,
      languageBytes: liveLangBytes.length,
    },
    local: {
      version: localVersion,
      appSha256: localAppSha,
      languageSha256: localLangSha,
      appBytes: localAppBytes?.length ?? null,
      languageBytes: localLangBytes?.length ?? null,
    },
  };

  if (values.write && status === "update-available") {
    await Promise.all([
      writeAtomic(localAppPath, liveAppBytes),
      writeAtomic(localLangPath, liveLangBytes),
    ]);
    report.written = [localAppPath, localLangPath];
    report.status = "written";
  }

  if (values.json) process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  else {
    process.stdout.write(
      `status: ${report.status}\n`
      + `local:  v${localVersion ?? "?"} app=${localAppSha ?? "missing"}\n`
      + `live:   v${liveVersion ?? "?"} app=${liveAppSha}\n`
      + `language: local=${localLangSha ?? "missing"} live=${liveLangSha}\n`,
    );
    if (status === "update-available") {
      process.stdout.write("run with --write to update dev/local, then regenerate generated data.\n");
    }
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
