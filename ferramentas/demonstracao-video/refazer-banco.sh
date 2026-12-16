#!/usr/bin/env bash
# Recria do zero o banco LOCAL da demonstração em vídeo e as três fotografias (ver preparar-banco.ts).
set -euo pipefail
cd "$(dirname "$0")/../.."
sudo -u postgres psql -qc "drop database if exists civiobra_video_base;" -c "create database civiobra_video_base owner civiobra;"
export DATABASE_URL=postgres://civiobra:civiobra@localhost:5432/civiobra_video_base
# Segredo local dos links de cotação: o mesmo nos servidores de gravação (servidores.sh).
export COTACAO_SEGREDO=demonstracao-video-local
npx tsx scripts/migrar.ts > /dev/null
SENHA_DEMO="${SENHA_DEMO:-Demo@2026}" ARMAZENAMENTO_PASTA="${ARMAZENAMENTO_PASTA:-/tmp/arquivos-video}" npx tsx ferramentas/demonstracao-video/preparar-banco.ts
for n in 0 1 2 3; do sudo -u postgres psql -d "civiobra_video_$n" -qf db/producao/papel-do-sistema.sql > /dev/null; done
