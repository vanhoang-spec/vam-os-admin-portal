# Nạp tệp Storage (đã tải về thư mục <gốc>/<bucket>/<đường dẫn>) vào Storage trên máy này.
import mimetypes, os, sys, urllib.request, urllib.parse
MOI = "http://127.0.0.1:8200/storage/v1/object/"
goc = sys.argv[1]; kieu = dict(l.split("\t") for l in open(sys.argv[2], encoding="utf-8").read().splitlines() if "\t" in l); khoa = os.environ["SERVICE_ROLE_KEY"]; ok = loi = 0
for thu_muc, _, tep in os.walk(goc):
    for t in tep:
        duong = os.path.join(thu_muc, t); rel = os.path.relpath(duong, goc).replace(os.sep, "/")
        h = {"apikey": khoa, "Authorization": "Bearer " + khoa, "x-upsert": "true",
             "Content-Type": kieu.get(rel) or mimetypes.guess_type(t)[0] or "application/octet-stream"}
        try:
            urllib.request.urlopen(urllib.request.Request(MOI + urllib.parse.quote(rel), data=open(duong, "rb").read(), headers=h), timeout=120).read(); ok += 1
        except Exception as e:
            loi += 1; print("LOI tep trong bucket", rel.split("/")[0], type(e).__name__, getattr(e, "code", ""), e.read()[:200] if hasattr(e, "read") else "")
print(f"tep: nạp {ok}, loi {loi}")
sys.exit(1 if loi else 0)
