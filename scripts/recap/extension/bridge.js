// Cầu nối giữa trang và extension. Chỉ khởi động quét khi background xác nhận đúng tab này.
chrome.runtime.sendMessage({ type: "ready" }, (job) => {
  if (!job?.scan) return;
  setTimeout(() => window.postMessage({ vamRecap: "start", days: job.days, maxMinutes: job.maxMinutes }, location.origin), 4000);
});
window.addEventListener("message", (e) => {
  if (e.source !== window || e.origin !== location.origin || e.data?.vamRecap !== "done") return;
  chrome.runtime.sendMessage({ type: "done", result: e.data.result });
});
