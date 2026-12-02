// 本地验收用 HTTPS 服务：把 dev/focus-test.html 暴露在 8443，
// 配合 Chrome 的 --host-resolver-rules 映射到 pokecatch-online.app。
const https = require("node:https");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const CERT_DIR = path.join(os.tmpdir(), "pokecatch-focus-test-cert");
const KEY = path.join(CERT_DIR, "key.pem");
const CERT = path.join(CERT_DIR, "cert.pem");
const PAGE = path.join(__dirname, "focus-test.html");

if (!fs.existsSync(KEY) || !fs.existsSync(CERT)) {
  fs.mkdirSync(CERT_DIR, { recursive: true });
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes",
    "-keyout", KEY, "-out", CERT, "-days", "2",
    "-subj", "/CN=pokecatch-online.app",
    "-addext", "subjectAltName=DNS:pokecatch-online.app",
  ], { stdio: "ignore" });
}

https.createServer(
  { key: fs.readFileSync(KEY), cert: fs.readFileSync(CERT) },
  (req, res) => {
    const pathname = new URL(req.url, "https://local").pathname;
    if (pathname !== "/" && pathname !== "/focus-test.html") {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    fs.createReadStream(PAGE).pipe(res);
  },
).listen(8443, "127.0.0.1", () => {
  console.log("https://pokecatch-online.app/focus-test.html → 127.0.0.1:8443");
});
