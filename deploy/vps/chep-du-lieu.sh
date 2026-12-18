#!/bin/bash
# chep-du-lieu.sh thu  : xoá CSDL VAM trên máy này rồi chép lại từ cloud (cloud chỉ đọc).
# chep-du-lieu.sh that : như trên nhưng KHOÁ GHI cloud trước (đêm chuyển thật).
set -euo pipefail
cd /srv/vam; umask 077
che=${1:?thu|that}
[ -e DA_CHUYEN ] && { echo "Đã chuyển thật rồi, không chép đè."; exit 1; }
lay() { grep "^$2=" "$1" | cut -d= -f2-; }
export CLOUD_DB_URL="$(lay .env.chep CLOUD_DB_URL)" CLOUD_SERVICE_KEY="$(lay .env.chep CLOUD_SERVICE_KEY)" SERVICE_ROLE_KEY="$(lay .env SERVICE_ROLE_KEY)"
[ -n "$CLOUD_DB_URL" ] && [ -n "$CLOUD_SERVICE_KEY" ] || { echo "Chưa điền .env.chep"; exit 1; }
cloud() { docker compose exec -T -e CLOUD_DB_URL db sh -c "$1 -d \"\$CLOUD_DB_URL\" $2"; }
may() { docker compose exec -T db psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
cloud psql "-Atc 'select 1'" >/dev/null && echo "Nối được cloud"

if [ "$che" = that ]; then
  cloud psql "-v ON_ERROR_STOP=1 -qc 'alter database postgres set default_transaction_read_only = on'"
  cloud psql "-Atc \"select count(pg_terminate_backend(pid)) from pg_stat_activity where usename in ('authenticator','supabase_auth_admin','supabase_storage_admin') and pg_has_role(current_user, usename, 'member')\"" || echo "Không ngắt được kết nối cũ"
  echo "Đã khoá ghi cloud. Mở lại: alter database postgres reset default_transaction_read_only"
fi

rm -rf chep && mkdir chep
cloud pg_dump "--data-only -t auth.users -t auth.identities -t auth.one_time_tokens" > chep/auth.sql
cloud pg_dump "--schema=public --schema=supabase_migrations" | sed '/^CREATE SCHEMA public;$/d' > chep/public.sql
cloud pg_dump "--data-only -t storage.buckets" > chep/buckets.sql
cloud psql "-At -F '	' -c \"select bucket_id, name, metadata->>'mimetype' from storage.objects where name not like '%.emptyFolderPlaceholder'\"" > chep/tep.tsv
cloud psql "-Atc \"select format('create extension if not exists %I with schema %I;', extname, nspname) from pg_extension e join pg_namespace n on n.oid=extnamespace where extname in ('citext','pgcrypto','uuid-ossp')\"" > chep/ext.sql

docker compose down -v >/dev/null 2>&1
docker compose up -d db >/dev/null 2>&1; sleep 45
docker compose up -d auth rest storage gateway >/dev/null 2>&1; sleep 30
may < chep/ext.sql
may -1 < chep/auth.sql
may -1 < chep/public.sql
may -1 < chep/buckets.sql
python3 chep-tep.py < chep/tep.tsv
api=$(lay .env API_URL)
may -c "update public.email_templates set body_html = replace(body_html, 'https://qkkroesfiazsejkzflcd.supabase.co', '$api') where body_html like '%qkkroesfiazsejkzflcd.supabase.co%'"
may -c "notify pgrst, 'reload schema'"

cloud psql "-f -" < kiem.sql > chep/kiem-cloud.txt
may < kiem.sql > chep/kiem-may.txt
echo "Dòng đối chiếu: cloud $(wc -l < chep/kiem-cloud.txt), máy $(wc -l < chep/kiem-may.txt), khác $(diff chep/kiem-cloud.txt chep/kiem-may.txt | grep -c '^[<>]' || true)"
rm -f chep/auth.sql chep/public.sql chep/buckets.sql
docker compose up -d app 2>&1 | tail -1
