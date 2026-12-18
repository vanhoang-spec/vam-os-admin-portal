#!/bin/bash
# Chạy trên MacBook (Supabase CLI đã đăng nhập): chep-tu-mac.sh thu|that
set -euo pipefail
che=${1:?thu|that}; ref=qkkroesfiazsejkzflcd
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT; cd "$W"
SSH=(ssh -i "$HOME/.ssh/vam_vps_pa" -o IdentitiesOnly=yes vam@45.251.112.55)
supabase init >/dev/null 2>&1 </dev/null
supabase link --project-ref $ref >/dev/null 2>&1 </dev/null
# Tệp Storage
mkdir tep
for b in bao-loi form-anh mail-dinh-kem mail-anh mentoring-issue-audio; do
  mkdir -p "tep/$b"
  supabase storage cp -r "ss:///$b" "tep" --linked --experimental </dev/null >/dev/null 2>"loi-$b.txt" || grep -iv 'version\|update' "loi-$b.txt" | head -3 || true
done
echo "tải về: $(find tep -type f | wc -l | tr -d ' ') tệp"
COPYFILE_DISABLE=1 tar -C "$W" -cf - tep | "${SSH[@]}" 'rm -rf /srv/vam/tep && umask 077 && tar -C /srv/vam -xf -' 2>/dev/null
# Tài khoản tạm của CLI: chỉ đi qua ống ssh, không ghi đĩa, không in ra.
pooler=$(cat supabase/.temp/pooler-url)
host=$(echo "$pooler" | sed -E 's|.*@([^:/]+).*|\1|')
dry=$(supabase db dump --linked --dry-run -s public </dev/null 2>/dev/null)
user=$(echo "$dry" | sed -nE 's/^export PGUSER="(.*)"/\1/p')
pw=$(echo "$dry" | sed -nE 's/^export PGPASSWORD="(.*)"/\1/p')
[ -n "$pw" ] && [ -n "$host" ] || { echo "Không lấy được phiên đăng nhập tạm"; exit 1; }
printf 'export PGHOST_CLOUD=%q PGUSER_CLOUD=%q PGPASSWORD_CLOUD=%q\nbash /srv/vam/chep-du-lieu.sh %q </dev/null\nrm -rf /srv/vam/tep\n' "$host" "$user.$ref" "$pw" "$che" | "${SSH[@]}" 'bash -s'
