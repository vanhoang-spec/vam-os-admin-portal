#!/bin/bash
# VPS tự kéo origin/main (cron mỗi giờ, 22:00–06:00; không cần khoá nào trên GitHub).
# Chỉ đưa lên commit đã gộp qua PR có CI xanh. Có migration mới thì dừng chờ áp tay, sau đó chạy:
#   bash /srv/vam/src/deploy/vps/tu-keo.sh --da-ap-migration
# Bản đã lỗi (ghi ở /srv/vam/TU_KEO_LOI) không thử lại; xoá tệp đó để thử lại.
set -euo pipefail
main() {
  local repo=vanhoang-spec/vam-os-admin-portal mig=0 gio moi cu pr ket
  [ "${1:-}" = --da-ap-migration ] && mig=1
  cd /srv/vam
  noi() { echo "$(date '+%d/%m/%Y %H:%M') $*"; }
  gio=$((10#$(TZ=Asia/Ho_Chi_Minh date +%H)))
  [ $gio -ge 22 ] || [ $gio -lt 7 ] || { noi "Ngoài khung 22:00–07:00, bỏ qua."; return 0; }
  exec 9> .phat-hanh.lock
  flock -n 9 || { noi "Đang có lượt phát hành khác."; return 0; }
  [ -d kho.git ] || git clone -q --bare "https://github.com/$repo.git" kho.git
  git -C kho.git fetch -q origin '+refs/heads/main:refs/heads/main'
  moi=$(git -C kho.git rev-parse main)
  cu=$(cat DA_PHAT_HANH)
  [ "$moi" != "$cu" ] || return 0
  [ "$moi" != "$(cat TU_KEO_LOI 2>/dev/null || true)" ] || return 0
  # Bản chạy tay đã đi trước main thì không lùi.
  git -C kho.git merge-base --is-ancestor "$cu" "$moi" || { noi "main không nối tiếp bản đang chạy, bỏ qua."; return 0; }
  api() { curl -fsS -m 30 -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/$repo/$1"; }
  pr=$(api "commits/$moi/pulls" | python3 -c 'import json,sys; p=[x for x in json.load(sys.stdin) if x["merged_at"] and x["base"]["ref"]=="main" and x["merge_commit_sha"]==sys.argv[1]]; print(p[0]["head"]["sha"] if p else "")' "$moi")
  [ -n "$pr" ] || { noi "${moi:0:7} không đến từ PR đã gộp, không đưa lên."; return 0; }
  ket=$(api "commits/$pr/check-runs?per_page=100" | python3 -c 'import json,sys; r=[x for x in json.load(sys.stdin)["check_runs"] if x["app"]["slug"]=="github-actions"]; print("xanh" if r and all(x["conclusion"] in ("success","skipped") for x in r) and any(x["conclusion"]=="success" for x in r) else "chua")')
  [ "$ket" = xanh ] || { noi "${moi:0:7}: CI chưa xanh, chờ."; return 0; }
  if [ $mig = 0 ] && [ -n "$(git -C kho.git diff --name-only "$cu" "$moi" -- supabase/migrations)" ]; then
    noi "${moi:0:7} có migration mới: áp tay (psql) rồi chạy tu-keo.sh --da-ap-migration."; return 0
  fi
  rm -rf src.moi; mkdir src.moi
  git -C kho.git archive "$moi" | tar -x -C src.moi
  noi "Đưa lên ${moi:0:7}…"
  bash src.moi/deploy/vps/doi-ban.sh "$moi" || { echo "$moi" > TU_KEO_LOI; return 1; }
}
main "$@"
exit
