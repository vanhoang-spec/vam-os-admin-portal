#!/bin/bash
# Chạy trên MacBook: hiện ô dán khoá Resend, gửi thẳng lên VPS qua ssh. Không in, không lưu ở MacBook.
set -euo pipefail
k=$(osascript -e 'text returned of (display dialog "Dán khoá Resend (bắt đầu bằng re_) rồi bấm OK" default answer "" with hidden answer with title "VAM OS" giving up after 600)' 2>/dev/null) || { echo "Đã bấm huỷ"; exit 1; }
k=$(printf '%s' "$k" | tr -d '[:space:]')
case "$k" in re_*) ;; "") echo "Chưa dán gì"; exit 1;; *) echo "Không giống khoá Resend (không bắt đầu bằng re_)"; exit 1;; esac
printf '%s' "$k" | ssh -i "$HOME/.ssh/vam_vps_pa" -o IdentitiesOnly=yes vam@45.251.112.55 'cd /srv/vam && python3 -c "
import sys
k = sys.stdin.read()
for f, n in ((\".env.app\", \"RESEND_API_KEY\"), (\".env\", \"RESEND_SMTP_KEY\")):
    d = open(f).read().split(\"\n\")
    open(f, \"w\").write(\"\n\".join(n + \"=\" + k if l.startswith(n + \"=\") else l for l in d))
print(\"Đã lưu khoá Resend\")
"'
