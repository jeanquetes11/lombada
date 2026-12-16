# Lombada — briefing do projeto

App de leitura pessoal, no ar e funcionando. Publicado em GitHub Pages, com conta
e sincronização via Supabase. Este arquivo existe para que ninguém desfaça decisões
tomadas de propósito.

## Estado atual

- App de arquivo único, `lombada.html`, sem framework e sem build.
- CI (`.github/workflows/publicar.yml`) monta `_site/`, injeta a nuvem a partir dos
  Secrets, checa sintaxe, roda teste de navegador e publica no Pages.
- Conta por usuário e senha; login mapeado para `usuario@lombada.app`.
- Sincronização automática entre aparelhos, com mesclagem por registro.
- Capas reais por ISBN/Open Library, com capa desenhada como reserva.
- Instalável no celular (manifest + service worker + ícones gerados por código).

## Onde editar

| arquivo | papel |
|---|---|
| `lombada.html` | **fonte do app.** Todo CSS e JS vivem aqui. É o que se edita. |
| `manifest.webmanifest`, `sw.js` | instalação e offline |
| `tools/icons.mjs` | desenha os PNGs do ícone, sem dependências |
| `tools/verificar.mjs` | build + servidor + teste, num comando |
| `testes/smoke.mjs` | teste de navegador: abre o app e clica |
| `.github/workflows/publicar.yml` | build, teste e publicação |
| `.github/workflows/acordar.yml` | bate no banco a cada 3 dias para não pausar |

**Não crie `index.html` na raiz.** Ele é gerado pelo CI a partir de `lombada.html`.
Editar um `index.html` na raiz não tem efeito nenhum no site publicado.

## Como verificar

```bash
npm run verificar
