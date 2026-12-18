#!/bin/bash
# chep-du-lieu.sh thu  : xoá CSDL VAM trên máy này rồi chép lại từ cloud (cloud chỉ đọc).
# chep-du-lieu.sh that : như trên nhưng KHOÁ GHI cloud trước (đêm chuyển thật).
set -euo pipefail
cd /srv/vam; umask 077
che=${1:?thu|that}
[ -e DA_CHUYEN ] && { echo "Đã chuyển thật rồi, không chép đè."; exit 1; }
lay() { grep "^$2=" "$1" | cut -d= -f2-; }
export SERVICE_ROLE_KEY="$(lay .env SERVICE_ROLE_KEY)"
# Biến PG* (tài khoản tạm của Supabase CLI) do chep-tu-mac.sh truyền vào, không lưu ra đĩa.
: "${PGHOST_CLOUD:?chạy qua deploy/vps/chep-tu-mac.sh trên MacBook}"
cloud() { local c=$1; shift; docker compose exec -T -e PGHOST="$PGHOST_CLOUD" -e PGPORT=5432 -e PGUSER="$PGUSER_CLOUD" -e PGPASSWORD="$PGPASSWORD_CLOUD" -e PGDATABASE=postgres -e PGSSLMODE=require db "$c" "$@"; }
sql() { cloud psql -q -v ON_ERROR_STOP=1 -At "$@" -f -; }
may() { docker compose exec -T db psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q "$@"; }
echo "set role postgres; select 1;" | sql >/dev/null && echo "Nối được cloud"

if [ "$che" = that ]; then
  echo "set role postgres; alter database postgres set default_transaction_read_only = on;" | sql
  echo "set role postgres; select count(pg_terminate_backend(pid)) from pg_stat_activity where usename in ('authenticator','supabase_auth_admin','supabase_storage_admin') and pg_has_role(current_user, usename, 'member');" | sql || echo "Không ngắt được kết nối cũ"
  echo "Đã khoá ghi cloud. Mở lại: alter database postgres reset default_transaction_read_only"
fi

rm -rf chep && mkdir chep
cloud pg_dump --role=postgres --data-only -t auth.users -t auth.identities -t auth.one_time_tokens </dev/null > chep/auth.sql
cloud pg_dump --role=postgres --schema=public --schema=supabase_migrations </dev/null | sed '/^CREATE SCHEMA public;$/d' > chep/public.sql
cloud pg_dump --role=postgres --data-only -t storage.buckets </dev/null > chep/buckets.sql
echo "set role postgres; select format('create extension if not exists %I with schema %I;', extname, nspname) from pg_extension e join pg_namespace n on n.oid=extnamespace where extname in ('citext','pgcrypto','uuid-ossp');" | sql > chep/ext.sql

docker compose down -v >/dev/null 2>&1
docker compose up -d db >/dev/null 2>&1; sleep 45
docker compose up -d auth rest storage gateway >/dev/null 2>&1; sleep 30
may < chep/ext.sql
# Máy mới mặc định cấp quyền cho anon/authenticated trên đối tượng mới. Thu lại trước khi nạp;
# bản dump tự cấp lại đúng quyền như cloud.
for r in postgres supabase_admin; do for o in tables sequences functions; do
  echo "alter default privileges for role $r in schema public revoke all on $o from anon, authenticated, service_role;"
done; done | may
may -1 < chep/auth.sql
may -1 < chep/public.sql
may -1 < chep/buckets.sql
echo "set role postgres; select bucket_id||'/'||name||chr(9)||coalesce(metadata->>'mimetype','') from storage.objects;" | sql > chep/tep.tsv
python3 chep-tep.py tep chep/tep.tsv
api=$(lay .env API_URL)
may -c "update public.email_templates set body_html = replace(body_html, 'https://qkkroesfiazsejkzflcd.supabase.co', '$api') where body_html like '%qkkroesfiazsejkzflcd.supabase.co%'"
may -c "notify pgrst, 'reload schema'"

{ echo "set role postgres;"; cat kiem.sql; } | sql > chep/kiem-cloud.txt
may < kiem.sql > chep/kiem-may.txt
echo "Dòng đối chiếu: cloud $(wc -l < chep/kiem-cloud.txt), máy $(wc -l < chep/kiem-may.txt), khác $(diff chep/kiem-cloud.txt chep/kiem-may.txt | grep -c '^[<>]' || true)"
rm -f chep/auth.sql chep/public.sql chep/buckets.sql
docker compose up -d app 2>&1 | tail -1
