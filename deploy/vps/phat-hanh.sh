#!/bin/bash
# Đưa origin/main lên VPS. Chạy trên MacBook: deploy/vps/phat-hanh.sh [--ngoai-gio] [--da-ap-migration]
# Build lỗi thì web giữ bản cũ; bản mới không trả lời thì tự quay về bản trước.
set -euo pipefail
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
ngoai=0; mig=0
for a in "$@"; do case $a in --ngoai-gio) ngoai=1;; --da-ap-migration) mig=1;; *) echo "Tham số lạ: $a"; exit 1;; esac; done
gio=$((10#$(TZ=Asia/Ho_Chi_Minh date +%H)))
[ $ngoai = 1 ] || [ $gio -ge 22 ] || [ $gio -lt 7 ] || { echo "Ngoài khung 22:00–07:00. Chỉ dùng --ngoai-gio khi chủ cho phép."; exit 1; }
SSH=(ssh -i "$HOME/.ssh/vam_vps_pa" -o IdentitiesOnly=yes vam@45.251.112.55)
git fetch -q origin main
moi=$(git rev-parse origin/main)
git cat-file -e origin/main:Dockerfile || { echo "main chưa có Dockerfile (PR hạ tầng VPS chưa gộp)."; exit 1; }
cu=$("${SSH[@]}" 'cat /srv/vam/DA_PHAT_HANH 2>/dev/null || true')
if [ -n "$cu" ] && [ $mig = 0 ] && [ -n "$(git diff --name-only "$cu" "$moi" -- supabase/migrations)" ]; then
  echo "Có migration mới, áp bằng tay trên VPS (psql) rồi chạy lại với --da-ap-migration:"
  git diff --name-only "$cu" "$moi" -- supabase/migrations; exit 1
fi
git archive origin/main | "${SSH[@]}" 'rm -rf /srv/vam/src.moi && mkdir /srv/vam/src.moi && tar -x -C /srv/vam/src.moi'
"${SSH[@]}" "bash -s $moi" <<'R'
set -euo pipefail
cd /srv/vam
rm -rf src.cu; mv src src.cu; mv src.moi src
docker image tag vam-app:latest vam-app:truoc
if ! docker compose build app > build.log 2>&1; then
  rm -rf src; mv src.cu src; tail -20 build.log; echo "BUILD LỖI, web giữ bản cũ"; exit 1
fi
docker compose up -d app >/dev/null 2>&1
for i in $(seq 1 30); do
  if [ "$(curl -s -o /dev/null -w '%{http_code}' -m 5 http://127.0.0.1:3200/login || true)" = 200 ]; then
    echo "$1" > DA_PHAT_HANH
    echo "$(date '+%d/%m/%Y %H:%M') · vam · Phát hành ${1:0:7} · xong" >> NHAT_KY.md
    echo "Đã phát hành ${1:0:7}"; exit 0
  fi
  sleep 2
done
docker image tag vam-app:truoc vam-app:latest; docker compose up -d app >/dev/null 2>&1
echo "Bản mới không trả lời, đã quay về bản trước"; exit 1
R
