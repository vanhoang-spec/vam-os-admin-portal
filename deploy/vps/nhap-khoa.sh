#!/bin/bash
# Hỏi từng khoá còn trống, dán vào rồi Enter. Chữ dán không hiện. Enter trống = bỏ qua.
cd /srv/vam
for f in ${1:-.env.chep .env.app .env}; do
  for k in $(grep -E '^[A-Z0-9_]+=$' "$f" | tr -d =); do
    read -rsp "$k: " v; echo
    [ -z "$v" ] && continue
    K="$k" V="$v" python3 - "$f" <<'PY'
import os, sys
p = sys.argv[1]; k = os.environ["K"]; v = os.environ["V"].strip()
if k == "CLOUD_DB_URL": v = v.replace(":[", ":").replace("]@", "@")  # lỡ để ngoặc quanh mật khẩu
d = open(p, encoding="utf-8").read().split("\n")
open(p, "w", encoding="utf-8").write("\n".join(k + "=" + v if l == k + "=" else l for l in d))
PY
    echo "  đã lưu (${#v} ký tự)"
  done
done
