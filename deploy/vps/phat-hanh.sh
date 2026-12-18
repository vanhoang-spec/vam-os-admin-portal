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
"${SSH[@]}" "cd /srv/vam && exec 9> .phat-hanh.lock && flock -w 900 9 && bash src.moi/deploy/vps/doi-ban.sh $moi"
