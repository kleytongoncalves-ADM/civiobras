#!/usr/bin/env bash
# Sobe três cópias LOCAIS do sistema (já compilado com npm run build), uma por fotografia do banco, em 3100, 3101 e 3102.
# Cada gravação começa de cópias novas das fotografias, então o que o robô faz numa gravação não aparece na seguinte.
set -euo pipefail
cd "$(dirname "$0")/../.."
# Encerra as cópias anteriores pela porta (o processo troca de nome para "next-server" depois de subir).
for n in 0 1 2 3; do fuser -k "310$n/tcp" 2>/dev/null || true; done
sleep 1
for n in 0 1 2 3; do
  sudo -u postgres dropdb --if-exists "civiobra_rec_$n"
  sudo -u postgres createdb -T "civiobra_video_$n" -O civiobra "civiobra_rec_$n"
  COTACAO_SEGREDO=demonstracao-video-local DATABASE_URL="postgres://civiobra_app:civiobra_app@localhost:5432/civiobra_rec_$n" ARMAZENAMENTO_PASTA=/tmp/arquivos-video \
    nohup npx next start -p "310$n" > "/tmp/srv$n.log" 2>&1 &
done
for n in 0 1 2 3; do until curl -s -o /dev/null "http://localhost:310$n/login"; do sleep 0.5; done; done
echo "Servidores prontos: 3100 (sem obra), 3101 (orçamento em elaboração), 3102 (obra em execução), 3103 (obra perto do fim)."
