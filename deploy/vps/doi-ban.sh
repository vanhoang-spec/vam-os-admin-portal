#!/bin/bash
# Chạy trên VPS: build /srv/vam/src.moi (commit $1) rồi thay bản đang chạy.
# Build lỗi thì web giữ bản cũ; bản mới không trả lời thì tự quay về bản trước.
set -euo pipefail
cd /srv/vam
rm -rf src.cu; mv src src.cu; mv src.moi src
docker image tag vam-app:latest vam-app:truoc
if ! docker compose build app > build.log 2>&1 < /dev/null; then
  rm -rf src; mv src.cu src; tail -20 build.log; echo "BUILD LỖI, web giữ bản cũ"; exit 1
fi
docker compose up -d app >/dev/null 2>&1 < /dev/null
for i in $(seq 1 30); do
  if [ "$(curl -s -o /dev/null -w '%{http_code}' -m 5 http://127.0.0.1:3200/login || true)" = 200 ]; then
    echo "$1" > DA_PHAT_HANH
    echo "$(date '+%d/%m/%Y %H:%M') · vam · Phát hành ${1:0:7} · xong" >> NHAT_KY.md
    echo "Đã phát hành ${1:0:7}"; exit 0
  fi
  sleep 2
done
docker image tag vam-app:truoc vam-app:latest; docker compose up -d app >/dev/null 2>&1 < /dev/null
rm -rf src; mv src.cu src
echo "Bản mới không trả lời, đã quay về bản trước"; exit 1
