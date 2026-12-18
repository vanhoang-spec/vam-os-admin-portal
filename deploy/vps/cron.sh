#!/bin/sh
# Gọi một cron của app: cron.sh interview-emails | form-gui-mentor
set -eu
s=$(grep '^CRON_SECRET=' /srv/vam/.env.app | cut -d= -f2-)
printf 'header = "Authorization: Bearer %s"\n' "$s" | curl -fsS -K - -m 180 "http://127.0.0.1:3200/api/cron/$1"; echo
