#!/bin/sh
# Dump CSDL (gồm auth) + tệp Storage vào /srv/backup/vam/YYYY-MM-DD/
set -eu
cd /srv/vam
d=/srv/backup/vam/$(date +%F); mkdir -p "$d"; umask 077
docker compose exec -T db pg_dump -U supabase_admin -d postgres -Fc > "$d/db.dump.tmp"
mv "$d/db.dump.tmp" "$d/db.dump"
docker compose exec -T storage tar -C /var/lib/storage -czf - . > "$d/storage.tgz"
ls -l "$d"
