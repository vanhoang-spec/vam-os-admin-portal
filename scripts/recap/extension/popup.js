chrome.storage.local.get("last").then(({ last }) => {
  if (!last?.groups) return;
  const lines = last.groups.map((g) => `${g.slug === "210657489350109" ? "UEH" : g.slug}: ${g.count} bài · ${g.complete ? "đủ" : "chưa đủ"}`);
  document.getElementById("last").textContent = [`Lần cuối: ${new Date(last.at).toLocaleString("vi-VN")}`, ...lines].join("\n");
});
const run = (opts) => { chrome.runtime.sendMessage({ type: "start", opts }); window.close(); };
document.getElementById("go").onclick = () => run({ days: 15, maxMinutes: 25 });
document.getElementById("all").onclick = () => run({ days: Math.ceil((Date.now() - Date.parse("2026-11-01T00:00+07:00")) / 864e5), maxMinutes: 60 });
