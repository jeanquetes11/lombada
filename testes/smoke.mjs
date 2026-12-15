// testes/smoke.mjs
// ---------------------------------------------------------------------------
// CORREÇÃO desta versão: o teste procurava "#histTiles .tile", um id que existia
// nas versões antigas do app (HTML estático) e deixou de existir quando o app
// passou a desenhar as telas por roteador. O app estava certo; o teste é que
// estava desatualizado. Agora os seletores usam o markup que o app realmente
// gera, e cada etapa imprime diagnóstico quando falha.
//
// Cobre o fluxo real: entrar, criar livro, buscar, abrir ficha, ver histórico,
// cronometrar e finalizar sessão, anotar, desfazer, trocar tema e recarregar.
// ---------------------------------------------------------------------------

const BASE = process.env.BASE || "http://localhost:5173";
let chromium;
try { ({ chromium } = await import("playwright")); }
catch { console.error("Playwright ausente. Rode: npm i -D playwright && npx playwright install chromium"); process.exit(1); }

const erros = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.setDefaultTimeout(10000);
page.on("console", (m) => { if (m.type() === "error") erros.push(m.text()); });
page.on("pageerror", (e) => erros.push("pageerror: " + e.message));

let falhou = false;
const MARCA = "Livro de Teste CI";
const NOTA = "Anotação de teste criada pelo smoke.";

async function diagnostico() {
  try {
    const info = await page.evaluate(() => {
      const v = document.getElementById("view");
      return {
        telaAtual: location.hash || "(sem hash)",
        authVisivel: !document.getElementById("auth")?.classList.contains("off"),
        tiles: document.querySelectorAll("#view .tiles .tile").length,
        livros: document.querySelectorAll(".bk").length,
        notas: document.querySelectorAll(".nt").length,
        modalAberto: document.getElementById("modal")?.classList.contains("on") || false,
        idsNaTela: [...document.querySelectorAll("#view [id]")].slice(0, 30).map((e) => e.id),
        textoVisivel: (v?.innerText || "").replace(/\s+/g, " ").slice(0, 500),
      };
    });
    console.log("  --- diagnóstico ---");
    for (const [k, val] of Object.entries(info)) console.log("  " + k + ": " + JSON.stringify(val));
  } catch (e) { console.log("  (diagnóstico indisponível: " + e.message + ")"); }
}

async function etapa(nome, fn) {
  try { await fn(); console.log("OK - " + nome); }
  catch (e) {
    falhou = true;
    console.log("FALHOU - " + nome);
    console.log("  motivo: " + String(e.message).split("\n")[0]);
    await diagnostico();
    await page.keyboard.press("Escape").catch(() => {});
  }
}

async function irPara(v) {
  await page.locator(`.tab[data-v="${v}"]`).click();
  await page.waitForTimeout(250);
}

await page.goto(BASE, { waitUntil: "domcontentloaded" });

await etapa("tela de entrada aparece", async () => {
  await page.waitForSelector("#auth", { state: "visible" });
});

await etapa("entrar como convidado", async () => {
  await page.getByRole("button", { name: /Explorar sem conta/i }).click();
  await page.waitForSelector("#view .hero", { state: "visible" });
  await page.waitForSelector("#nav", { state: "visible" });
});

await etapa("estante mostra livros", async () => {
  await irPara("estante");
  await page.waitForSelector(".bk", { state: "visible" });
  if ((await page.locator(".bk").count()) === 0) throw new Error("nenhum livro renderizado");
});

await etapa("botao Novo livro abre o formulario", async () => {
  await page.locator("#bNew").click();
  await page.waitForSelector("#fTitle", { state: "visible" });
});

await etapa("criar livro de ponta a ponta", async () => {
  await page.locator("#fTitle").fill(MARCA);
  await page.locator("#fAuthor").fill("Autora de Teste");
  await page.locator("#fPages").fill("120");
  await page.locator('[data-a="saveBook"]').click();
  await page.waitForSelector("#modal.on", { state: "detached" });
  await irPara("estante");
  await page.locator("#q").fill(MARCA);
  await page.waitForTimeout(400);
  const n = await page.locator(".bk").count();
  if (n !== 1) throw new Error("busca pelo livro novo retornou " + n + " resultados, esperado 1");
});

await etapa("busca filtra ao vivo e limpa", async () => {
  await page.locator("#q").fill("zzz-nao-existe");
  await page.waitForTimeout(350);
  if ((await page.locator(".bk").count()) !== 0) throw new Error("filtro inexistente ainda mostra livros");
  await page.locator("#q").fill("");
  await page.waitForTimeout(350);
  if ((await page.locator(".bk").count()) < 2) throw new Error("limpar a busca nao restaurou a estante");
});

await etapa("ficha do livro abre e fecha", async () => {
  await page.locator(".bk .meta h3").first().click();
  await page.waitForSelector("#drawer.on", { state: "visible" });
  await page.waitForSelector("#drawer h2", { state: "visible" });
  await page.locator('[data-a="closeDrawer"]').click();
  await page.waitForSelector("#drawer.on", { state: "detached" });
});

await etapa("historico carrega resumo e sessoes", async () => {
  await irPara("historico");
  await page.waitForSelector("#view .tiles .tile", { state: "visible" });
  const t = await page.locator("#view .tiles .tile").count();
  if (t !== 6) throw new Error("esperados 6 blocos de resumo, vieram " + t);
  await page.waitForSelector("#view table tbody tr", { state: "visible" });
});

await etapa("cronometro inicia, corre e finaliza sessao", async () => {
  await irPara("sessao");
  await page.locator("#runBtn").click();
  await page.waitForTimeout(1600);
  const relogio = await page.locator("#clockT").textContent();
  if (relogio === "00:00") throw new Error("cronometro nao andou");
  const de = Number(await page.locator("#pFrom").inputValue()) || 0;
  await page.locator("#pTo").fill(String(de + 4));
  await page.locator("#finBtn").click();
  await page.waitForSelector("#modal.on", { state: "visible" });
  const txt = await page.locator("#modal").innerText();
  if (!/Sess|conclu/i.test(txt)) throw new Error("modal de fim de sessao nao apareceu");
  await page.locator('[data-a="closeModal"]').first().click();
  await page.waitForSelector("#modal.on", { state: "detached" });
});

await etapa("criar anotacao", async () => {
  await irPara("notas");
  await page.locator('[data-a="newNote"]').first().click();
  await page.waitForSelector("#nText", { state: "visible" });
  await page.locator("#nText").fill(NOTA);
  await page.locator('[data-a="saveNote"]').click();
  await page.waitForSelector("#modal.on", { state: "detached" });
  await page.waitForSelector(".nt", { state: "visible" });
  if (!(await page.locator("#view").innerText()).includes(NOTA)) throw new Error("anotacao nao apareceu na lista");
});

await etapa("excluir anotacao e desfazer", async () => {
  const antes = await page.locator(".nt").count();
  await page.locator('.nt [data-a="delNote"]').first().click();
  await page.waitForTimeout(350);
  if ((await page.locator(".nt").count()) !== antes - 1) throw new Error("exclusao nao removeu o cartao");
  await page.locator("[data-ta]").first().click();
  await page.waitForTimeout(400);
  if ((await page.locator(".nt").count()) !== antes) throw new Error("desfazer nao restaurou a anotacao");
});

await etapa("selecao em lote aparece e limpa", async () => {
  await irPara("estante");
  await page.locator(".bk").first().hover();
  await page.locator('.bk [data-a="pick"]').first().click();
  await page.waitForSelector("#view .bulk.on", { state: "visible" });
  await page.locator('[data-a="bulkNone"]').click();
  await page.waitForSelector("#view .bulk.on", { state: "detached" });
});

await etapa("alternar tema", async () => {
  const antes = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.locator("#bTheme").click();
  await page.waitForTimeout(250);
  const depois = await page.evaluate(() => document.documentElement.dataset.theme);
  if (antes === depois) throw new Error("tema nao mudou");
  await page.locator("#bTheme").click();
});

await etapa("dados sobrevivem a recarregar a pagina", async () => {
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#nav", { state: "visible" });
  await irPara("estante");
  await page.locator("#q").fill(MARCA);
  await page.waitForTimeout(450);
  if ((await page.locator(".bk").count()) !== 1) throw new Error("livro criado sumiu apos recarregar");
});

await etapa("sem erro de codigo no console", async () => {
  const reais = erros.filter((e) => !/openlibrary|googleapis|jsdelivr|net::ERR|Failed to load resource|favicon/i.test(e));
  if (reais.length) throw new Error(reais.slice(0, 5).join(" | "));
});

await browser.close();
console.log(falhou ? "\nRESULTADO: FALHOU" : "\nRESULTADO: TUDO VERDE");
process.exit(falhou ? 1 : 0);
