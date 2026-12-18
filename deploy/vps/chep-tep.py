# Chép tệp Storage từ Supabase cloud sang máy này. Đọc danh sách từ stdin: bucket<TAB>tên<TAB>kiểu.
import os, sys, urllib.request, urllib.parse
CU = "https://qkkroesfiazsejkzflcd.supabase.co/storage/v1/object/"
MOI = "http://127.0.0.1:8200/storage/v1/object/"
def goi(url, khoa, data=None, them=None):
    h = {"apikey": khoa, "Authorization": "Bearer " + khoa, **(them or {})}
    return urllib.request.urlopen(urllib.request.Request(url, data=data, headers=h), timeout=120).read()
ok = loi = 0
for dong in sys.stdin.read().splitlines():
    b, ten, kieu = dong.split("\t")
    p = urllib.parse.quote(f"{b}/{ten}")
    try:
        d = goi(CU + p, os.environ["CLOUD_SERVICE_KEY"])
        goi(MOI + p, os.environ["SERVICE_ROLE_KEY"], d, {"Content-Type": kieu or "application/octet-stream", "x-upsert": "true"})
        ok += 1
    except Exception as e:
        loi += 1; print("LOI tep trong bucket", b, type(e).__name__, getattr(e, "code", ""))
print(f"tep: chep {ok}, loi {loi}")
sys.exit(1 if loi else 0)
