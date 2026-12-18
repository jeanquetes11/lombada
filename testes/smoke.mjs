// testes/smoke.mjs
// ---------------------------------------------------------------------------
// ATUALIZADO para a nova navegação: "Adicionar livro" leva ao catálogo; o
// cadastro manual fica num botão dentro do catálogo; audiolivro tem formulário
// próprio com campos separados. Também cobre o envio de foto de capa e lombada.
// ---------------------------------------------------------------------------

const BASE = process.env.BASE || "http://localhost:5173";
let chromium;
try { ({ chromium } = await import("playwright")); }
catch { console.error("Playwright ausente. Rode: npm i -D playwright && npx playwright install chromium"); process.exit(1); }

const erros = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
page.setDefaultTimeout(12000);
page.on("console", (m) => { if (m.type() === "error") erros.push(m.text()); });
page.on("pageerror", (e) => erros.push("pageerror: " + e.message));

await page.route(/covers\.openlibrary\.org|openlibrary\.org\/search|googleapis\.com\/books|api2\.isbndb\.com|cdn\.jsdelivr\.net/, (r) => r.abort());

let falhou = false;
const LIVRO = "Livro de Teste CI";
const AUTOR = "Autora de Teste";
const AUDIO = "Audio de Teste CI";
const NOTA = "Anotacao de persistencia CI";

// PNG 1x1 válido, para testar o envio de imagem sem arquivo externo.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64"
);

async function diagnostico() {
  try {
    const info = await page.evaluate(() => {
      const v = document.getElementById("view");
      const val = (id) => { const e = document.getElementById(id); return e ? e.value : "(ausente)"; };
      return {
        tela: location.hash || "(sem hash)",
        campoFocado: document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : "(nenhum)",
        modalAberto: document.getElementById("modal")?.classList.contains("on") || false,
        lombadas: document.querySelectorAll(".sp").length,
        capas: document.querySelectorAll(".bk").length,
        notas: document.querySelectorAll(".nt").length,
        avisos: (document.getElementById("toasts")?.innerText || "").replace(/\s+/g, " ").trim(),
        campos: { titulo: val("fTitle"), autor: val("fAuthor"), aTitulo: val("aTitle"), aAutor: val("aAuthor"), horas: val("aHoras") },
        textoVisivel: (v?.innerText || "").replace(/\s+/g, " ").slice(0, 240),
      };
    });
    console.log("  --- diagnostico ---");
    for (const [k, val] of Object.entries(info)) console.log("  " + k + ": " + JSON.stringify(val));
  } catch (e) { console.log("  (diagnostico indisponivel: " + e.message + ")"); }
}

async function etapa(nome, fn) {
  try { await fn(); console.log("OK - " + nome); }
  catch (e) {
    falhou = true;
    console.log("FALHOU - " + nome);
    console.log("  motivo: " + String(e.message).split("\n")[0]);
    await diagnostico();
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(250);
  }
}

const irPara = async (v) => { await page.locator(`.tab[data-v="${v}"]`).click(); await page.waitForTimeout(300); };
const semAvisos = () => page.evaluate(() => { const t = document.getElementById("toasts"); if (t) t.innerHTML = ""; });
const tem = async (sel) => (await page.locator(sel).count()) > 0;
const fecharModal = async () => { if (await tem("#modal.on")) { await page.keyboard.press("Escape"); await page.waitForTimeout(250); } };
const modo = async (m) => { await page.locator(`[data-a="mode"][data-k="${m}"]`).first().click(); await page.waitForTimeout(350); };

async function preencher(sel, valor, nome) {
  await page.locator(sel).click();
  await page.locator(sel).fill(valor);
  await page.waitForTimeout(60);
  const got = await page.locator(sel).inputValue();
  if (got !== valor) throw new Error(nome + " recebeu " + JSON.stringify(got) + " em vez de " + JSON.stringify(valor));
}

async function abrirManual() {
  await fecharModal();
  await irPara("catalogo");
  await page.locator('[data-a="manualBook"]').first().click();
  await page.waitForSelector("#fTitle", { state: "visible" });
  await page.waitForTimeout(200);
}

async function abrirAudio() {
  await fecharModal();
  await page.locator('[data-a="audioForm"]').first().click();
  await page.waitForSelector("#aTitle", { state: "visible" });
  await page.waitForTimeout(200);
}

async function abrirAjustes() {
  if (await tem("#bCfg")) { await page.locator("#bCfg").click(); return true; }
  if (await tem("#bUser")) {
    await page.locator("#bUser").click(); await page.waitForTimeout(300);
    if (await tem('[data-a="cfg"]')) { await page.locator('[data-a="cfg"]').first().click(); return true; }
  }
  return false;
}

await page.goto(BASE, { waitUntil: "domcontentloaded" });

await etapa("tela de entrada aparece", async () => { await page.waitForSelector("#auth", { state: "visible" }); });

await etapa("entrar como convidado", async () => {
  await page.getByRole("button", { name: /Explorar sem conta/i }).click();
  await page.waitForSelector("#view .hero", { state: "visible" });
  await page.waitForSelector("#nav", { state: "visible" });
});

try {
  const abriu = await abrirAjustes();
  if (abriu) {
    await page.waitForSelector('[data-a="tgAuto"]', { state: "visible", timeout: 5000 });
    const ligado = await page.locator('[data-a="tgAuto"]').evaluate((e) => e.classList.contains("on"));
    if (ligado) await page.locator('[data-a="tgAuto"]').click();
    await fecharModal();
    console.log("OK - busca automatica de capas silenciada para o teste");
  } else console.log("AVISO - nao achei Ajustes; seguindo com a busca ligada");
} catch (e) {
  console.log("AVISO - nao deu para silenciar as capas (" + String(e.message).split("\n")[0] + "); seguindo");
  await page.keyboard.press("Escape").catch(() => {});
}
await semAvisos();
await page.waitForTimeout(2500);

await etapa("estante abre em lombadas por padrao", async () => {
  await irPara("estante");
  await page.waitForSelector(".sp", { state: "visible" });
  if ((await page.locator(".sp").count()) === 0) throw new Error("nenhuma lombada renderizada");
  const ativo = await page.locator('[data-a="mode"][data-k="lombadas"]').first().getAttribute("aria-pressed");
  if (ativo !== "true") throw new Error("lombadas nao esta como modo ativo");
});

await etapa("botoes de adicionar tem o mesmo tamanho", async () => {
  const livro = page.locator('#view [data-a="go"][data-v="catalogo"]').first();
  const audio = page.locator('#view [data-a="audioForm"]').first();
  const a = await livro.boundingBox(), b = await audio.boundingBox();
  if (!a || !b) throw new Error("nao achei os dois botoes na estante");
  if (Math.abs(a.height - b.height) > 2) throw new Error("alturas diferentes: " + a.height + " vs " + b.height);
});

await etapa("Adicionar livro leva ao catalogo, nao ao formulario", async () => {
  await page.locator("#bNew").click();
  await page.waitForSelector("#cq", { state: "visible" });
  if (await tem("#fTitle")) throw new Error("abriu formulario em vez do catalogo");
  if (!(await tem('[data-a="manualBook"]'))) throw new Error("catalogo sem botao Fora do catalogo");
});

await etapa("Fora do catalogo abre o formulario de livro", async () => {
  await abrirManual();
  if (await tem("#aTitle")) throw new Error("formulario de audio apareceu no lugar do de livro");
  if (await tem('[data-a="bfFmt"]')) throw new Error("a chave livro/audio ainda esta no formulario");
  await fecharModal();
});

await etapa("criar livro com foto de capa e lombada", async () => {
  await abrirManual();
  await preencher("#fTitle", LIVRO, "titulo");
  await preencher("#fAuthor", AUTOR, "autor");
  await preencher("#fPages", "120", "paginas");
  await page.locator('[data-a="upPick"][data-k="cover"]').click();
  await page.setInputFiles("#fImg", { name: "capa.png", mimeType: "image/png", buffer: PNG });
  await page.waitForTimeout(700);
  await page.locator('[data-a="upPick"][data-k="spine"]').click();
  await page.setInputFiles("#fImg", { name: "lombada.png", mimeType: "image/png", buffer: PNG });
  await page.waitForTimeout(700);
  const previews = await page.locator("#uplBox .pv img").count();
  if (previews !== 2) throw new Error("esperadas 2 pre-visualizacoes, vieram " + previews);
  await semAvisos();
  await page.locator('[data-a="saveBook"]').click();
  await page.waitForTimeout(900);
  if (await tem("#modal.on")) {
    const est = await page.evaluate(() => ({
      titulo: document.getElementById("fTitle")?.value,
      autor: document.getElementById("fAuthor")?.value,
      aviso: (document.getElementById("toasts")?.innerText || "").replace(/\s+/g, " ").trim(),
    }));
    throw new Error("formulario nao fechou. " + JSON.stringify(est));
  }
  await irPara("estante"); await modo("capas");
  await page.locator("#q").fill(LIVRO);
  await page.waitForTimeout(450);
  if ((await page.locator(".bk").count()) !== 1) throw new Error("busca pelo livro novo nao retornou 1");
  const src = await page.locator(".bk .cov img").first().getAttribute("src");
  if (!/^data:image/.test(src || "")) throw new Error("a capa enviada nao foi usada no card");
  await page.locator("#q").fill("");
  await modo("lombadas");
  const comFoto = await page.locator(".sp .ph").count();
  if (comFoto === 0) throw new Error("nenhuma lombada usando imagem");
  await modo("capas");
});

await etapa("criar audiolivro pelos campos separados", async () => {
  await abrirAudio();
  await preencher("#aTitle", AUDIO, "audiolivro");
  await preencher("#aAuthor", "Narrador de Teste", "autor");
  await preencher("#aHoras", "9", "horas");
  await preencher("#aMins", "42", "minutos");
  await page.locator("#aPlat").selectOption("Skeelo");
  await semAvisos();
  await page.locator('[data-a="saveAudio"]').click();
  await page.waitForTimeout(900);
  if (await tem("#modal.on")) throw new Error("formulario de audio nao fechou");
  await irPara("estante");
  await page.locator('[data-a="fFmt"][data-k="audio"]').click();
  await page.waitForTimeout(350);
  await page.locator("#q").fill(AUDIO);
  await page.waitForTimeout(450);
  if ((await page.locator(".bk").count()) !== 1) throw new Error("audiolivro nao apareceu no filtro de audio");
  const pé = await page.locator(".bk .ft").first().innerText();
  if (!/9h42/.test(pé)) throw new Error("duracao total nao apareceu no card: " + pé);
  await page.locator("#q").fill("");
  await page.locator('[data-a="fFmt"][data-k="todos"]').click();
  await page.waitForTimeout(350);
});

await etapa("audiolivro sem tempo total e recusado", async () => {
  await abrirAudio();
  await preencher("#aTitle", "Sem Duracao CI", "audiolivro");
  await preencher("#aAuthor", "Alguem", "autor");
  await semAvisos();
  await page.locator('[data-a="saveAudio"]').click();
  await page.waitForTimeout(500);
  if (!(await tem("#modal.on"))) throw new Error("salvou audiolivro sem tempo total");
  const aviso = await page.evaluate(() => (document.getElementById("toasts")?.innerText || ""));
  if (!/tempo total/i.test(aviso)) throw new Error("aviso inesperado: " + aviso);
  await fecharModal();
});

await etapa("busca filtra ao vivo e limpa", async () => {
  await irPara("estante"); await modo("capas");
  const total = await page.locator(".bk").count();
  await page.locator("#q").fill("zzz-nao-existe");
  await page.waitForTimeout(400);
  if ((await page.locator(".bk").count()) !== 0) throw new Error("filtro inexistente ainda mostra itens");
  await page.locator("#q").fill("");
  await page.waitForTimeout(400);
  if ((await page.locator(".bk").count()) !== total) throw new Error("limpar a busca nao restaurou");
});

await etapa("ficha abre e fecha", async () => {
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
  if (t !== 6) throw new Error("esperados 6 blocos, vieram " + t);
  await page.waitForSelector("#view table tbody tr", { state: "visible" });
});

await etapa("cronometro inicia, corre e finaliza", async () => {
  await irPara("sessao");
  await page.locator("#runBtn").click();
  await page.waitForTimeout(1700);
  if ((await page.locator("#clockT").textContent()) === "00:00") throw new Error("cronometro nao andou");
  const de = Number(await page.locator("#pFrom").inputValue()) || 0;
  await page.locator("#pTo").fill(String(de + 4));
  await semAvisos();
  await page.locator("#finBtn").click();
  await page.waitForSelector("#modal.on", { state: "visible" });
  if (!/Sess|conclu/i.test(await page.locator("#modal").innerText())) throw new Error("modal de fim nao apareceu");
  await fecharModal();
});

await etapa("criar anotacao", async () => {
  await irPara("notas");
  await page.locator('[data-a="newNote"]').first().click();
  await page.waitForSelector("#nText", { state: "visible" });
  await page.waitForTimeout(200);
  await preencher("#nText", NOTA, "anotacao");
  await semAvisos();
  await page.locator('[data-a="saveNote"]').click();
  await page.waitForTimeout(700);
  if (await tem("#modal.on")) throw new Error("formulario de anotacao nao fechou");
  await page.waitForSelector(".nt", { state: "visible" });
  if (!(await page.locator("#view").innerText()).includes(NOTA)) throw new Error("anotacao nao apareceu");
});

await etapa("excluir anotacao e desfazer", async () => {
  const antes = await page.locator(".nt").count();
  await page.locator('.nt [data-a="delNote"]').first().click();
  await page.waitForTimeout(450);
  if ((await page.locator(".nt").count()) !== antes - 1) throw new Error("exclusao nao removeu");
  await page.locator("[data-ta]").first().click();
  await page.waitForTimeout(500);
  if ((await page.locator(".nt").count()) !== antes) throw new Error("desfazer nao restaurou");
});

await etapa("selecao em lote aparece e limpa", async () => {
  await irPara("estante"); await modo("capas");
  await page.locator(".bk").first().hover();
  await page.locator('.bk [data-a="pick"]').first().click();
  await page.waitForSelector("#view .bulk.on", { state: "visible" });
  await page.locator('[data-a="bulkNone"]').click();
  await page.waitForSelector("#view .bulk.on", { state: "detached" });
});

await etapa("alternar tema", async () => {
  const antes = await page.evaluate(() => document.documentElement.dataset.theme);
  await page.locator("#bTheme").click();
  await page.waitForTimeout(300);
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) === antes) throw new Error("tema nao mudou");
  await page.locator("#bTheme").click();
  await page.waitForTimeout(200);
});

await etapa("dados e fotos sobrevivem a recarregar", async () => {
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#nav", { state: "visible" });
  await irPara("notas");
  await page.locator("#nq").fill(NOTA);
  await page.waitForTimeout(500);
  if ((await page.locator(".nt").count()) !== 1) throw new Error("anotacao sumiu apos recarregar");
  await page.locator("#nq").fill("");
  await irPara("estante"); await modo("capas");
  await page.locator("#q").fill(LIVRO);
  await page.waitForTimeout(450);
  const src = await page.locator(".bk .cov img").first().getAttribute("src");
  if (!/^data:image/.test(src || "")) throw new Error("foto da capa nao sobreviveu ao recarregar");
  await page.locator("#q").fill("");
  await page.waitForTimeout(300);
});

await etapa("sem erro de codigo no console", async () => {
  const reais = erros.filter((e) => !/openlibrary|googleapis|isbndb|jsdelivr|net::ERR|Failed to load resource|favicon|ERR_FAILED/i.test(e));
  if (reais.length) throw new Error(reais.slice(0, 5).join(" | "));
});

await browser.close();
console.log(falhou ? "\nRESULTADO: FALHOU" : "\nRESULTADO: TUDO VERDE");
process.exit(falhou ? 1 : 0);
