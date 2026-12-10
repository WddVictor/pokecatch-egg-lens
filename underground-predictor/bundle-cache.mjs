import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const MAX_BUNDLE = 16 * 1024 * 1024;

export function bundlePath(cache, build) {
  if (typeof build !== "string" || !/^[a-f0-9]{10}$/.test(build)) throw new Error("未识别到游戏版本，请从游戏页打开安装入口");
  return join(cache, `app.${build}.js`);
}

function matches(bytes, build) {
  return bytes.length > 0 && bytes.length <= MAX_BUNDLE && createHash("sha256").update(bytes).digest("hex").startsWith(build);
}

export async function checkBundle(file, build) {
  try {
    return build ? matches(await readFile(file), build) : (await readFile(file)).length > 0;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

export async function prepareBundle(cache, build, download = fetch) {
  const file = bundlePath(cache, build);
  if (await checkBundle(file, build)) return file;
  const response = await download(`https://pokecatch-online.app/bundle/app.${build}.js`, {
    redirect: "error", signal: AbortSignal.timeout(25000),
  });
  if (!response.ok || !response.body) throw new Error("无法下载该版本的官方游戏脚本");
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_BUNDLE) throw new Error("官方脚本超过大小上限");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks, size);
  if (!matches(bytes, build)) throw new Error("下载的脚本与当前游戏指纹不一致");
  await mkdir(cache, { recursive: true, mode: 0o700 });
  const temp = join(cache, `${randomUUID()}.tmp`);
  try {
    await writeFile(temp, bytes, { flag: "wx", mode: 0o600 });
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
  return file;
}
