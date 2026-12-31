#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

import changelogUtils from "./changelog.cjs";

const {
  chooseAnchor,
  entryVersion,
  normalizeVersion,
  parseChangelog,
  localizedNotes,
  changelogEntriesSince,
} = changelogUtils;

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

function gitShow(root, spec) {
  try {
    return execFileSync("git", ["show", spec], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

function gitHeadCommit(root) {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

function bundleChangelog(liveSource, anchor) {
  if (!anchor.version) {
    return {
      anchor: null,
      matched: false,
      count: 0,
      entries: [],
      warning: "没有可用锚点版本，未对比 changelog；可用 --since vX.Y.Z 指定",
    };
  }
  try {
    const changelog = parseChangelog(liveSource);
    const { matched, entries } = changelogEntriesSince(changelog, anchor.version);
    return {
      anchor: anchor.version,
      matched,
      count: entries.length,
      entries,
      warning: matched ? null : `锚点 v${anchor.version} 不在 CHANGELOG 中，无法确定对比范围；可用 --since 指定`,
    };
  } catch (error) {
    return {
      anchor: anchor.version,
      matched: false,
      count: 0,
      entries: [],
      warning: `无法解析客户端 CHANGELOG：${error.message}`,
    };
  }
}

async function diffChangelog(liveSource, anchor, boot, origin) {
  const embedded = bundleChangelog(liveSource, anchor);
  const notesPath = /\bNOTES_AT\s*=\s*["']([^"']+)["']/.exec(boot)?.[1];
  if (!notesPath || !anchor.version) return embedded;
  try {
    const notes = new URL(notesPath, origin);
    if (notes.origin !== new URL(origin).origin || !notes.pathname.endsWith("/")) {
      throw new Error("无效的官方公告地址");
    }
    async function releasePage(older = false) {
      const read = async (lang) => {
        const route = new URL(lang + (older ? "-old" : "") + ".json", notes);
        const entries = JSON.parse(Buffer.from(await fetchBytes(route)).toString("utf8"));
        if (!Array.isArray(entries) || !entries.every(entry =>
          typeof entry?.date === "string" && typeof entry.title === "string" && typeof entry.md === "string")) {
          throw new Error(`无效的 ${lang} 官方公告`);
        }
        return entries;
      };
      const [english, chinese] = await Promise.all([read("en"), read("zh-Hans").catch(() => [])]);
      return localizedNotes(english, chinese);
    }
    const recent = await releasePage();
    const liveVersion = versionOf(liveSource);
    if (liveVersion && !recent.some(entry => entryVersion(entry) === liveVersion)) {
      throw new Error(`官方公告尚未包含客户端 v${liveVersion}`);
    }
    const recentRange = changelogEntriesSince(recent, anchor.version);
    const { matched, entries } = recentRange.matched ? recentRange
      : changelogEntriesSince(recent.concat(await releasePage(true)), anchor.version);
    return { anchor: anchor.version, matched, count: entries.length, entries, source: notes.href,
      warning: matched ? null : `锚点 v${anchor.version} 不在官方公告中，无法确定对比范围` };
  } catch (error) {
    if (embedded.matched) return embedded;
    return { ...embedded, warning: `${embedded.warning}；读取官方公告失败：${error.message}` };
  }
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
      since: { type: "string" },
    },
  });
  const root = resolve(values.root);
  const origin = values.origin.replace(/\/+$/, "");
  const since = values.since === undefined ? null : normalizeVersion(values.since);
  if (values.since !== undefined && !since) {
    throw new Error("--since 需要形如 v0.6.251 的版本号");
  }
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
  const [localAppBytes, localLangBytes, workingReadmeBytes, workingDevReadmeBytes] = await Promise.all([
    readOptional(localAppPath),
    readOptional(localLangPath),
    readOptional(join(root, "README.md")),
    readOptional(join(root, "dev", "README.md")),
  ]);
  const localAppSha = localAppBytes ? sha256(localAppBytes) : null;
  const localLangSha = localLangBytes ? sha256(localLangBytes) : null;
  const liveSource = Buffer.from(liveAppBytes).toString("utf8");
  const liveVersion = versionOf(liveSource);
  const localVersion = localAppBytes ? versionOf(localAppBytes.toString("utf8")) : null;
  const status = !localAppBytes ? "missing-local"
    : localAppSha === liveAppSha && localLangSha === liveLangSha ? "up-to-date"
      : "update-available";

  const commit = gitHeadCommit(root);
  let anchor;
  if (since) {
    anchor = { version: since, source: "--since", commit, warning: null };
  } else {
    anchor = chooseAnchor({
      headReadme: gitShow(root, "HEAD:README.md"),
      headDevReadme: gitShow(root, "HEAD:dev/README.md"),
      workingReadme: workingReadmeBytes?.toString("utf8") ?? null,
      workingDevReadme: workingDevReadmeBytes?.toString("utf8") ?? null,
      commit,
    });
  }
  const changelog = await diffChangelog(liveSource, anchor, boot, origin);

  const report = {
    status,
    origin,
    build,
    anchor,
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
    changelog,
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
      + `language: local=${localLangSha ?? "missing"} live=${liveLangSha}\n`
      + `anchor: ${anchor.version ? `v${anchor.version} (${anchor.source}${anchor.commit ? ` @ ${anchor.commit}` : ""})` : "unknown"}\n`,
    );
    if (anchor.warning) process.stdout.write(`anchor warning: ${anchor.warning}\n`);
    if (changelog.warning) process.stdout.write(`changelog warning: ${changelog.warning}\n`);
    else {
      process.stdout.write(
        `changelog: ${changelog.count} new ${changelog.count === 1 ? "entry" : "entries"} since v${anchor.version}\n`,
      );
      for (const entry of changelog.entries) {
        const version = entry.version ? ` v${entry.version}` : "";
        process.stdout.write(`- ${entry.date ?? "?"}${version} | ${entry.titleEn}\n`);
      }
    }
    if (status === "update-available" && !values.write) {
      process.stdout.write("run with --write to update dev/local, then regenerate generated data.\n");
    }
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
