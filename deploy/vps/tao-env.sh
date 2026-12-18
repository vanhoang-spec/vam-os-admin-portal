#!/bin/sh
# Sinh khoá mới ngay trên máy. Không in giá trị. Chạy trong /srv/vam.
set -eu
umask 077
[ -e .env ] && { echo ".env đã có, giữ nguyên"; exit 0; }
b64() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
jwt() {
  h=$(printf '{"alg":"HS256","typ":"JWT"}' | b64)
  p=$(printf '{"role":"%s","iss":"supabase","iat":%s,"exp":%s}' "$1" "$(date +%s)" "$(($(date +%s)+315360000))" | b64)
  s=$(printf '%s.%s' "$h" "$p" | openssl dgst -sha256 -hmac "$JWT_SECRET" -binary | b64)
  printf '%s.%s.%s' "$h" "$p" "$s"
}
JWT_SECRET=$(openssl rand -hex 32)
cat > .env <<V
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$JWT_SECRET
ANON_KEY=$(jwt anon)
SERVICE_ROLE_KEY=$(jwt service_role)
API_URL=https://api-os.alumni-mentoring.edu.vn
SITE_URL=https://os.alumni-mentoring.edu.vn
SMTP_FROM=hello@alumni-mentoring.edu.vn
RESEND_SMTP_KEY=
V
[ -e .env.app ] || cat > .env.app <<V
# Chủ điền các khoá còn trống. Gửi thư TẮT cho tới đêm chuyển thật.
VERCEL_ENV=production
VAM_OS_EMAIL_ENABLED=false
VAM_OS_EMAIL_PROVIDER=brevo
VAM_OS_EMAIL_FROM=
VAM_OS_EMAIL_REPLY_TO=
VAM_OS_PUBLIC_BASE_URL=https://os.alumni-mentoring.edu.vn
CRON_SECRET=$(openssl rand -hex 24)
VAM_OS_APPLY_TOKEN=
VAM_OS_APPLICATION_PILOT_TOKEN=
BREVO_API_KEY=
RESEND_API_KEY=
DEEPSEEK_API_KEY=
DEEPSEEK_BASE_URL=
DEEPSEEK_MODEL=
TAVILY_API_KEY=
V
[ -e .env.chep ] || cat > .env.chep <<V
# Chỉ dùng để chép dữ liệu, xoá sau khi chuyển xong. Chủ tự điền, không gửi qua chat.
# Chuỗi "Session pooler" ở Supabase > Connect (đã thay mật khẩu vào):
CLOUD_DB_URL=
# Project Settings > API keys > service_role (hoặc secret key):
CLOUD_SERVICE_KEY=
V
echo "Đã tạo .env .env.app .env.chep"
