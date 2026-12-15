const BASE = process.env.BASE || "http://localhost:5173";
let chromium;
try { ({ chromium } = await import("playwright")); }
catch { console.error("Playwright ausente"); process.exit(1); }

const erros = [];
const browser = await chromium.launch();
const page = await browser.newPage();
page.on("console", (m) => { if (m.type() === "error") erros.push(m.text()); });
page.on("pageerror", (e) => erros.push("pageerror: " + e.message));

let falhou = false;
const passo = (ok, nome) => { console.log(`${ok ? "OK" : "FALHOU"} - ${nome}`); if (!ok) falhou = true; };

await page.goto(BASE, { waitUntil: "domcontentloaded" });
passo(await page.locator("#auth").isVisible(), "tela de entrada aparece");

await page.getByRole("button", { name: /Explorar sem conta/i }).click();
await page.waitForSelector("#view .hero", { timeout: 8000 });
passo(await page.locator("#nav").isVisible(), "entrou como convidado");

await page.locator('.tab[data-v="estante"]').click();
await page.waitForSelector(".bk", { timeout: 8000 });
passo((await page.locator(".bk").count()) > 0, "estante mostra livros");

await page.locator("#bNew").click();
await page.waitForSelector("#fTitle", { timeout: 4000 });
passo(await page.locator("#fTitle").isVisible(), "botao Novo livro abre o formulario");
await page.keyboard.press("Escape");

await page.locator('.tab[data-v="historico"]').click();
await page.waitForSelector("#histTiles .tile", { timeout: 8000 });
passo((await page.locator("#histTiles .tile").count()) === 6, "historico carrega");

await page.locator('.tab[data-v="sessao"]').click();
await page.locator("#runBtn").click();
await page.waitForTimeout(1500);
passo((await page.locator("#clockT").textContent()) !== "00:00", "cronometro anda");

const reais = erros.filter((e) => !/openlibrary|googleapis|net::ERR|Failed to load resource/i.test(e));
passo(reais.length === 0, "sem erro de codigo no console" + (reais.length ? ": " + reais.join(" | ") : ""));

await browser.close();
console.log(falhou ? "RESULTADO: FALHOU" : "RESULTADO: TUDO VERDE");
process.exit(falhou ? 1 : 0);
