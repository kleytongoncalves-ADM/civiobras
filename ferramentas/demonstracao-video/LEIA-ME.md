# Demonstração em vídeo

O vídeo de `/demonstracao` é o próprio CiviObras gravado por um robô, numa cópia **local** com dados fictícios
(Prefeitura Municipal de Vila Exemplo, obra "Reforma da Escola Municipal Horizonte"). Nada é lido nem gravado no banco
de produção, nenhum e-mail sai e nenhum link de cotação real é gerado.

## Regravar

Precisa de Postgres local, Xvfb, ffmpeg e o Chromium do Playwright.

```bash
npm run build
bash ferramentas/demonstracao-video/refazer-banco.sh          # banco local + 3 fotografias (sem obra, orçamento, execução)
node ferramentas/demonstracao-video/gravar.mjs --ensaio       # confere o roteiro sem gravar (fotos em /tmp/ensaio)
node ferramentas/demonstracao-video/gravar.mjs                # grava e gera public/demonstracao/ e capitulos.json
```

- Roteiro e legendas: `capitulos.mjs` (um bloco por capítulo; cada `a.legenda()` vale até a próxima).
- Ações com cursor visível: `motor.mjs` e `cursor.js`.
- Dados fictícios: `dados.ts` e `preparar-banco.ts`. Senha local dos logins: `SENHA_DEMO` (padrão só deste banco local).
- `--so=cotacao,diario` grava ou ensaia só alguns capítulos.
