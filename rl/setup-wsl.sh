#!/usr/bin/env bash
# Siapkan PyTorch + CUDA di Ubuntu (WSL). Tidak butuh sudo, semuanya di satu folder:
#   ~/pelatih-ai-venv   (hapus folder itu untuk membatalkan)
# Jalankan dari Windows:  wsl -d Ubuntu -- bash rl/setup-wsl.sh
set -euo pipefail
V="$HOME/pelatih-ai-venv"

if [ ! -x "$V/bin/pip" ]; then
  # Ubuntu bawaan tidak menyertakan pip; ambil dari situs resminya, hanya untuk venv ini.
  python3 -m venv --without-pip "$V"
  curl -fsSL https://bootstrap.pypa.io/get-pip.py -o "$V/get-pip.py"
  "$V/bin/python" "$V/get-pip.py" -q
fi
# /tmp di Ubuntu baru berada di RAM dan terlalu kecil untuk berkas PyTorch, jadi pakai folder di disk.
export TMPDIR="$V/tmp"
mkdir -p "$TMPDIR"
"$V/bin/pip" install -q --timeout 60 --retries 10 torch numpy --index-url https://download.pytorch.org/whl/cu128
"$V/bin/pip" cache purge -q
rm -rf "$V/tmp"
"$V/bin/python" - <<'EOF'
import torch

print("PyTorch", torch.__version__)
print("GPU:", torch.cuda.get_device_name(0) if torch.cuda.is_available() else "tidak terdeteksi (colokkan charger)")
EOF
du -sh "$V"
echo SELESAI
