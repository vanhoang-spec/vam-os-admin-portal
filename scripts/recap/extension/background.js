const URL_GROUP = "https://www.facebook.com/groups/210657489350109/?sorting_setting=CHRONOLOGICAL";
const DAYS = 15; // chồng hai tuần: bài Facebook đẩy lên muộn không bị sót

function nextSaturday10() {
  const d = new Date();
  d.setHours(10, 0, 0, 0);
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 7);
  return d.getTime();
}
async function arm() {
  if (!(await chrome.alarms.get("weekly"))) chrome.alarms.create("weekly", { when: nextSaturday10(), periodInMinutes: 7 * 24 * 60 });
}
chrome.runtime.onInstalled.addListener(arm);
chrome.runtime.onStartup.addListener(arm);

async function start() {
  // Cửa sổ riêng, hiện lên: Chrome bóp tab nền nên Facebook sẽ không tải thêm bài.
  const win = await chrome.windows.create({ url: URL_GROUP, focused: true });
  await chrome.storage.session.set({ job: { tabId: win.tabs[0].id } });
}
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "weekly") start(); });

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === "start") { start(); return; }
  chrome.storage.session.get("job").then(async ({ job }) => {
    const mine = job && sender.tab?.id === job.tabId;
    if (msg.type === "ready") return reply({ scan: Boolean(mine), days: DAYS });
    if (msg.type !== "done" || !mine) return;
    await chrome.storage.session.remove("job");
    const r = msg.result;
    const day = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
    // Quét dở thì đặt tên khác, để bước nạp không tưởng là đã đủ.
    const name = r.complete ? "recap-210657489350109.json" : "recap-210657489350109.chua-du.json";
    const bytes = new TextEncoder().encode(JSON.stringify(r, null, 1));
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    await chrome.downloads.download({ url: "data:application/json;base64," + btoa(bin), filename: `vam-recap/${day}/${name}`, conflictAction: "overwrite", saveAs: false });
    await chrome.storage.local.set({ last: { at: Date.now(), count: r.posts.length, complete: r.complete } });
    chrome.tabs.remove(sender.tab.id);
  });
  return true;
});
