chrome.storage.local.get("last").then(({ last }) => {
  if (!last) return;
  document.getElementById("last").textContent =
    `Lần cuối: ${new Date(last.at).toLocaleString("vi-VN")} · ${last.count} bài recap · ${last.complete ? "đủ" : "CHƯA ĐỦ, quét lại"}`;
});
document.getElementById("go").onclick = () => { chrome.runtime.sendMessage({ type: "start" }); window.close(); };
