#!/usr/bin/env bash
# Latihan yang tahan gangguan: jika GPU di-reset driver dan latihan macet, proses dihentikan
# lalu dilanjutkan dari simpanan terakhir. Dari Windows:
#   wsl -d Ubuntu -- bash rl/train.sh <nama> <total menit>
cd "$(dirname "$0")"
NAME="${1:-utama}"
MINUTES="${2:-45}"
PY="$HOME/pelatih-ai-venv/bin/python"
LAST="runs/$NAME/last.pt"
for attempt in $(seq 1 12); do
  "$PY" -u train.py --name "$NAME" --until "$MINUTES" --resume 2>&1 &
  PID=$!
  START=$(date +%s)
  while kill -0 $PID 2>/dev/null; do
    sleep 5
    # Ujian rapor di akhir tidak menyimpan apa-apa selama beberapa menit; beri waktu lebih lama.
    LIMIT=150
    [ -f "runs/$NAME/ujian" ] && LIMIT=600
    BEAT=$(stat -c %Y "$LAST" 2>/dev/null || echo 0)
    [ "$BEAT" -lt "$START" ] && BEAT=$START
    if [ $(($(date +%s) - BEAT)) -gt $LIMIT ]; then
      echo "[penjaga] macet, dimulai ulang dari simpanan terakhir (percobaan $attempt)"
      kill -9 $PID
    fi
  done
  wait $PID && { echo "[penjaga] SELESAI"; exit 0; }
  sleep 10
done
echo "[penjaga] MENYERAH setelah 12 percobaan"
exit 1
