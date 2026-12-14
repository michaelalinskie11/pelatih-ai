#!/usr/bin/env bash
# Siapkan mesin suara VoxCPM2 (Apache 2.0) di WSL. Memakai PyTorch dari rl/setup-wsl.sh.
set -e
V="$HOME/suara-venv"
if [ ! -x "$V/bin/pip" ]; then
  rm -rf "$V"
  python3 -m venv --without-pip "$V"
  curl -sS https://bootstrap.pypa.io/get-pip.py | "$V/bin/python" - -q
fi
SITE=$("$V/bin/python" -c 'import site; print(site.getsitepackages()[0])')
ls -d "$HOME"/pelatih-ai-venv/lib/python3*/site-packages > "$SITE/torch-bersama.pth"
"$V/bin/pip" install -q --no-deps voxcpm
"$V/bin/pip" install -q transformers einops soundfile tqdm pydantic safetensors huggingface-hub librosa inflect addict simplejson sortedcontainers argbind
"$V/bin/pip" list 2>/dev/null | grep -iE '^(torch|voxcpm|transformers|librosa|numpy) '
