#!/usr/bin/env bash
# Jalankan skrip Python latihan di Ubuntu (WSL), dari Windows:
#   wsl -d Ubuntu -- bash rl/run.sh train.py --minutes 60
cd "$(dirname "$0")"
exec "$HOME/pelatih-ai-venv/bin/python" -u "$@" 2>&1
