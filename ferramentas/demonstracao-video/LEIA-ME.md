# Demonstração em vídeo

O vídeo de `/demonstracao` é o próprio CiviObras gravado por um robô, numa cópia **local** com dados fictícios
(Prefeitura Municipal de Vila Exemplo, obra "Reforma da Escola Municipal Horizonte"), com narração em português,
legendas, música leve e o selo "Demonstração fictícia, dados de exemplo". Nada é lido nem gravado no banco de
produção, nenhum e-mail sai e nenhum link de cotação real é gerado.

## Regravar

Precisa de Postgres local, Xvfb, ffmpeg e o Chromium do Playwright.

```bash
npm run build
bash ferramentas/demonstracao-video/refazer-banco.sh                  # banco local + 4 fotografias
node ferramentas/demonstracao-video/narrado/gravar.mjs --plano        # tempos de cada capítulo e tomada
node ferramentas/demonstracao-video/narrado/gravar.mjs --ensaio       # confere as cenas sem gravar (fotos em /tmp/narrado/ensaio)
node ferramentas/demonstracao-video/narrado/gravar.mjs                # grava e monta o vídeo
```

Saída: `public/demonstracao/demonstracao.mp4`, `capa.jpg`, `legendas.srt` e
`src/componentes/demonstracao/capitulos.json` (capítulos, partes e legendas que o player usa).

- `--so=cotacao,diario` grava ou ensaia só alguns capítulos (as outras tomadas já gravadas são reaproveitadas);
  `--montar` só monta; `--sem-reiniciar` usa os servidores locais que já estão de pé.
- Fotografias do banco (`servidores.sh` sobe uma cópia de cada): 3100 sem obra, 3101 orçamento em elaboração,
  3102 obra em execução com mais quatro obras fictícias (atrasada, parada, em dia, concluída) e 3103 a mesma obra
  perto do fim. Aprovações e pagamentos são postos na data em que aconteceriam, para o gráfico mensal ter meses.
- Cenas: `narrado/cenas.mjs` (21 capítulos em 6 partes; cada tomada começa numa frase da narração).
  Efeitos (quadro de capítulo, moldura, números contando, gráficos se desenhando): `narrado/efeitos.js`.
  Zoom é o gesto de pinça do navegador, para menu e cabeçalho fixos não saírem do lugar.
  Telas próprias (abertura, celular, mosaico de relatórios, encerramento): `narrado/telas.mjs`.
- Narração: `narrado/voz/` (voz "Caio", ElevenLabs, `eleven_multilingual_v2`) e `tempos.json` com o início e o fim
  de cada frase. Trocar um texto exige gerar a voz e os tempos de novo.
- Gravação: Chromium com janela de verdade numa tela virtual, escala 1,5 (1280x720 vira 1920x1080).
  Os cliques são feitos pelo próprio elemento, sem mouse de verdade, e uma camada transparente cobre a página:
  assim o navegador nunca mostra o endereço local de um link. O cursor que aparece é desenhado (`cursor.js`).
- A cena do celular abre `/campo` num quadro de 390 px dentro de uma página local; só nesta gravação a proteção
  contra quadros é retirada da resposta.
- Dados fictícios: `dados.ts` e `preparar-banco.ts`. Senha local dos logins: `SENHA_DEMO` (padrão só deste banco local).
- O arquivo de vídeo precisa ficar abaixo de 25 MiB (limite de arquivo estático da hospedagem).
