#!/usr/bin/env bash
# bash scripts/voice/run.sh <skrip.py> [argumen]   (dijalankan di dalam WSL)
cd "$(dirname "$0")"
export TQDM_DISABLE=1 HF_HUB_DISABLE_TELEMETRY=1 PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True
exec "$HOME/suara-venv/bin/python" -u "$@"
