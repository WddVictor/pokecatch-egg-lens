import { readFileSync } from "node:fs";
import wire from "../save-wire.js";
import requestShape from "../underground-request.js";
import { loadEngine } from "./engine.mjs";
import { normalizeRequest, solve } from "./solver.mjs";

const emit = message => process.stdout.write(JSON.stringify(message) + "\n");
let lastProgress = 0;
const report = process.argv[3] === "--progress" ? progress => {
  const now = performance.now();
  if (progress.completed > 0 && progress.completed < progress.total && now - lastProgress < 250) return;
  lastProgress = now;
  emit({ type: "progress", progress });
} : undefined;

try {
  report?.({ stage: "loading" });
  const input = JSON.parse(readFileSync(0, "utf8"));
  const request = normalizeRequest(input, wire, requestShape);
  process.env.TZ = request.timeZone;
  const source = readFileSync(process.argv[2], "utf8");
  const result = await solve(request, loadEngine(source, request), report);
  emit({ ok: true, result });
} catch (error) {
  emit({ ok: false, error: error.message || "地下通道模拟失败" });
}
