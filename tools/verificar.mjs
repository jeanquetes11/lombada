// tools/verificar.mjs
// Monta o site, checa sintaxe, sobe um servidor local e roda o teste de navegador.
// É o mesmo caminho que o GitHub Actions percorre, só que aqui.
// Uso: npm run verificar

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { execFileSync, spawn } from "node:child_process";

const RAIZ = process.cwd();
const PORTA = Number(process.env.PORT || 5173);
const SITE = path.join(RAIZ, "_site");
const falhas = [];

function passo(nome, fn) {
  try { fn(); console.log("OK   " + nome); }
  catch (e) { console.log("FALHA " + nome + "\n      " + String(e.message).split("\n")[0]); falhas.push(nome); }
}

if (!fs.existsSync(path.join(RAIZ, "lombada.html"))) {
  console.error("lombada.html não encontrado na raiz. É o arquivo-fonte do app.");
  process.exit(1);
}

passo("ícones gerados", () => {
  execFileSync(process.execPath, ["tools/icons.mjs"], { stdio: "pipe" });
});

passo("site montado em _site/", () => {
  fs.rmSync(SITE, { recursive: true, force: true });
  fs.mkdirSync(SITE, { recursive: true });
  fs.copyFileSync("lombada.html", path.join(SITE, "index.html"));
  for (const f of ["manifest.webmanifest", "sw.js"]) fs.copyFileSync(f, path.join(SITE, f));
  fs.cpSync("icons", path.join(SITE, "icons"), { recursive: true });
});

passo("sintaxe do código do app", () => {
  const html = fs.readFileSync(path.join(SITE, "index.html"), "utf8");
  const m = html.match(/^<script>\r?\n([\s\S]*?)\r?\n<\/script>/m);
  if (!m) throw new Error("bloco <script> do app não encontrado em linhas próprias");
  const tmp = path.join(RAIZ, ".app-check.js");
  fs.writeFileSync(tmp, m[1]);
  try { execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" }); }
  finally { fs.rmSync(tmp, { force: true }); }
});

if (falhas.length) { console.log("\nParou antes do navegador. Corrija o acima."); process.exit(1); }

const TIPOS = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8", ".png": "image/png",
  ".svg": "image/svg+xml", ".ico": "image/x-icon",
};

const servidor = http.createServer((req, res) => {
  let rel = decodeURIComponent((req.url || "/").split("?")[0]);
  if (rel === "/" || rel.endsWith("/")) rel += "index.html";
  const arquivo = path.join(SITE, path.normalize(rel).replace(/^(\.\.[/\\])+/, ""));
  if (!arquivo.startsWith(SITE) || !fs.existsSync(arquivo) || fs.statSync(arquivo).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("404");
    return;
  }
  res.writeHead(200, {
    "Content-Type": TIPOS[path.extname(arquivo).toLowerCase()] || "application/octet-stream",
    "Cache-Control": "no-store",
  });
  fs.createReadStream(arquivo).pipe(res);
});

await new Promise((ok, erro) => {
  servidor.once("error", erro);
  servidor.listen(PORTA, "127.0.0.1", ok);
});
console.log("OK   servidor local em http://127.0.0.1:" + PORTA);

const base = "http://127.0.0.1:" + PORTA;
for (let i = 0; i < 30; i++) {
  try { const r = await fetch(base); if (r.ok) break; } catch {}
  await new Promise((r) => setTimeout(r, 200));
}

console.log("\n--- teste de navegador ---");
const codigo = await new Promise((ok) => {
  const filho = spawn(process.execPath, ["testes/smoke.mjs"], {
    stdio: "inherit",
    env: { ...process.env, BASE: base },
  });
  filho.on("exit", (c) => ok(c ?? 1));
  filho.on("error", () => ok(1));
});

servidor.close();
console.log("\n" + (codigo === 0 ? "RESULTADO: TUDO VERDE" : "RESULTADO: FALHOU"));
process.exit(codigo === 0 ? 0 : 1);
