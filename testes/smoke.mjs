// testes/smoke.mjs
// ---------------------------------------------------------------------------
// O QUE A EXECUÇÃO ANTERIOR MOSTROU
//   12 de 14 verificações passaram. Duas falharam, e a segunda é consequência
//   da primeira: o livro novo nunca foi criado. O diagnóstico provou isso —
//   "modalAberto: true" e "livros: 15" depois de clicar em salvar, ou seja, o
//   formulário continuou aberto e a estante não cresceu.
//
//   O motivo exato ainda não está no log: ou os valores não ficaram nos campos,
//   ou o app recusou o salvamento e mostrou um aviso. Esta versão diferencia os
//   dois casos: confere o valor de cada campo depois de preencher, limpa os
//   avisos flutuantes antes de clicar (eles ficam na mesma faixa da tela que o
//   rodapé do formulário) e, se o formulário não fechar, imprime os valores dos
//   campos e o texto do aviso. Assim a próxima execução diz a causa, sem chute.
//
//   Também tornei o teste de persistência independente: ele usa uma anotação
//   (caminho que já passou) em vez de depender do livro que falhou.
//
//   As buscas de capa são bloqueadas de propósito: deixam o teste determinístico
//   e sem redesenho de tela em segundo plano, como se não houvesse internet.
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

// Sem rede externa: capas caem na reserva desenhada, nada redesenha em segundo plano.
await page.route(/covers\.openlibrary\.org|openlibrary\.org\/search|googleapis\.com\/books|cdn\.jsdelivr\.net/, (r) => r.abort());

let falhou = false;
const LIVRO = "Livro de Teste CI";
const NOTA = "Anotacao de persistencia CI";

async function diagnostico() {
  try {
    const info = await page.evaluate(() => {
      const v = document.getElementById("view");
      const val = (id) => { const e = document.getElementById(id); return e ? e.value : "(campo ausente)"; };
      return {
        tela: location.hash || "(sem hash)",
        loginVisivel: !document.getElementById("auth")?.classList.contains("off"),
        modalAberto: document.getElementById("modal")?.classList.contains("on") || false,
        livros: document.querySelectorAll(".bk").length,
        notas: document.querySelectorAll(".nt").length,
        avisos: (document.getElementById("toasts")?.innerText || "").replace(/\s+/g, " ").trim(),
        camposFormulario: {
          titulo: val("fTitle"), autor: val("fAuthor"), paginas: val("fPages"),
          status: val("fStatus"), paginaAtual: val("fCur"),
        },
        textoVisivel: (v?.innerText || "").replace(/\s+/g, " ").slice(0, 300),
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
    await page.waitForTimeout(200);
  }
}

const irPara = async (v) => { await page.locator(`.tab[data-v="${v}"]`).click(); await page.waitForTimeout(300); };
const semAvisos = () => page.evaluate(() => { const t = document.getElementById("toasts"); if (t) t.innerHTML = ""; });
const fecharModal = async () => {
  if (await page.locator("#modal.on").count()) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
  }
};

await page.goto(BASE, { waitUntil: "domcontentloaded" });

await etapa("tela de entrada aparece", async () => {
  await page.waitForSelector("#auth", { state: "visible" });
});

await etapa("entrar como convidado e silenciar busca de capas", async () => {
  await page.getByRole("button", { name: /Explorar sem conta/i }).click();
  await page.waitForSelector("#view .hero", { state: "visible" });
  await page.locator("#bCfg").click();
  await page.waitForSelector('[data-a="tgAuto"]', { state: "visible" });
  const ligado = await page.locator('[data-a="tgAuto"]').evaluate((e) => e.classList.contains("on"));
  if (ligado) await page.locator('[data-a="tgAuto"]').click();
  await fecharModal();
  await semAvisos();
  await page.waitForTimeout(2500); // deixa a fila de capas esvaziar
});

await etapa("estante mostra livros", async () => {
  await irPara("estante");
  await page.waitForSelector(".bk", { state: "visible" });
  if ((await page.locator(".bk").count()) === 0) throw new Error("nenhum livro renderizado");
});

await etapa("botao Novo livro abre o formulario", async () => {
  await page.locator("#bNew").click();
  await page.waitForSelector("#fTitle", { state: "visible" });
  await fecharModal();
});

await etapa("criar livro de ponta a ponta", async () => {
  await fecharModal();
  await page.locator("#bNew").click();
  await page.waitForSelector("#fTitle", { state: "visible" });

  await page.locator("#fTitle").fill(LIVRO);
  if ((await page.locator("#fTitle").inputValue()) !== LIVRO) throw new Error("valor nao ficou no campo titulo");
  await page.locator("#fAuthor").fill("Autora de Teste");
  if ((await page.locator("#fAuthor").inputValue()) !== "Autora de Teste") throw new Error("valor nao ficou no campo autor");
  await page.locator("#fPages").fill("120");
  if ((await page.locator("#fPages").inputValue()) !== "120") throw new Error("valor nao ficou no campo paginas");

  await semAvisos(); // avisos flutuantes cobrem a faixa do rodape do formulario
  const antes = await page.locator(".bk").count();
  const botao = page.locator('[data-a="saveBook"]');
  await botao.scrollIntoViewIfNeeded();
  await botao.click();
  await page.waitForTimeout(900);

  if (await page.locator("#modal.on").count()) {
    const estado = await page.evaluate(() => ({
      titulo: document.getElementById("fTitle")?.value,
      autor: document.getElementById("fAuthor")?.value,
      aviso: (document.getElementById("toasts")?.innerText || "").replace(/\s+/g, " ").trim(),
    }));
    throw new Error("formulario nao fechou. titulo=" + JSON.stringify(estado.titulo) +
      " autor=" + JSON.stringify(estado.autor) + " aviso=" + JSON.stringify(estado.aviso));
  }

  await irPara("estante");
  const depois = await page.locator(".bk").count();
  if (depois !== antes + 1) throw new Error("estante tinha " + antes + " livros e ficou com " + depois);

  await page.locator("#q").fill(LIVRO);
  await page.waitForTimeout(450);
  const achados = await page.locator(".bk").count();
  if (achados !== 1) throw new Error("busca pelo livro novo retornou " + achados + ", esperado 1");
  await page.locator("#q").fill("");
  await page.waitForTimeout(350);
});

await etapa("busca filtra ao vivo e limpa", async () => {
  await irPara("estante");
  const total = await page.locator(".bk").count();
  await page.locator("#q").fill("zzz-nao-existe");
  await page.waitForTimeout(400);
  if ((await page.locator(".bk").count()) !== 0) throw new Error("filtro inexistente ainda mostra livros");
  await page.locator("#q").fill("");
  await page.waitForTimeout(400);
  if ((await page.locator(".bk").count()) !== total) throw new Error("limpar a busca nao restaurou a estante");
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
  await page.waitForTimeout(1700);
  if ((await page.locator("#clockT").textContent()) === "00:00") throw new Error("cronometro nao andou");
  const de = Number(await page.locator("#pFrom").inputValue()) || 0;
  await page.locator("#pTo").fill(String(de + 4));
  await semAvisos();
  await page.locator("#finBtn").click();
  await page.waitForSelector("#modal.on", { state: "visible" });
  if (!/Sess|conclu/i.test(await page.locator("#modal").innerText())) throw new Error("modal de fim de sessao nao apareceu");
  await fecharModal();
});

await etapa("criar anotacao", async () => {
  await irPara("notas");
  await page.locator('[data-a="newNote"]').first().click();
  await page.waitForSelector("#nText", { state: "visible" });
  await page.locator("#nText").fill(NOTA);
  await semAvisos();
  await page.locator('[data-a="saveNote"]').click();
  await page.waitForTimeout(700);
  if (await page.locator("#modal.on").count()) throw new Error("formulario de anotacao nao fechou");
  await page.waitForSelector(".nt", { state: "visible" });
  if (!(await page.locator("#view").innerText()).includes(NOTA)) throw new Error("anotacao nao apareceu na lista");
});

await etapa("excluir anotacao e desfazer", async () => {
  const antes = await page.locator(".nt").count();
  await page.locator('.nt [data-a="delNote"]').first().click();
  await page.waitForTimeout(450);
  if ((await page.locator(".nt").count()) !== antes - 1) throw new Error("exclusao nao removeu o cartao");
  await page.locator("[data-ta]").first().click();
  await page.waitForTimeout(500);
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
  await page.waitForTimeout(300);
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) === antes) throw new Error("tema nao mudou");
  await page.locator("#bTheme").click();
  await page.waitForTimeout(200);
});

await etapa("dados sobrevivem a recarregar a pagina", async () => {
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#nav", { state: "visible" });
  await irPara("notas");
  await page.locator("#nq").fill(NOTA);
  await page.waitForTimeout(500);
  const n = await page.locator(".nt").count();
  if (n !== 1) throw new Error("anotacao criada sumiu apos recarregar (achadas: " + n + ")");
  await page.locator("#nq").fill("");
  await page.waitForTimeout(300);
});

await etapa("sem erro de codigo no console", async () => {
  const reais = erros.filter((e) => !/openlibrary|googleapis|jsdelivr|net::ERR|Failed to load resource|favicon|ERR_FAILED/i.test(e));
  if (reais.length) throw new Error(reais.slice(0, 5).join(" | "));
});

await browser.close();
console.log(falhou ? "\nRESULTADO: FALHOU" : "\nRESULTADO: TUDO VERDE");
process.exit(falhou ? 1 : 0);
