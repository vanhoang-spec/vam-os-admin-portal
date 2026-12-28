// Ghi nhật ký bộ nhớ của app (bản chạy trên VPS): 27/12/2026 app sập 3 lần vì đầy heap mà không có dấu vết.
// Chỉ ghi khi heap vượt ngưỡng, để `docker compose logs app | grep "\[mem\]"` cho biết giờ nào phình.
const NGUONG_MB = 250;

export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const mb = (byte: number) => Math.round(byte / 1048576);
  setInterval(() => {
    const { heapUsed, rss } = process.memoryUsage();
    if (mb(heapUsed) >= NGUONG_MB) console.warn(`[mem] heap=${mb(heapUsed)}MB rss=${mb(rss)}MB`);
  }, 15_000).unref();
}
