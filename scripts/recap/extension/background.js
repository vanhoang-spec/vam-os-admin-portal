// Thêm group: thêm một dòng ở đây và một dòng URL ở ba chỗ trong manifest.json.
const GROUPS = ["210657489350109", "bkumentee", "HN.Alumni.Mentoring", "huflitmentoring"];
const urlOf = (slug) => `https://www.facebook.com/groups/${slug}/?sorting_setting=CHRONOLOGICAL`;
const WEEKLY = { days: 15, maxMinutes: 25 }; // chồng hai tuần: bài Facebook đẩy lên muộn không bị sót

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

const getJob = async () => (await chrome.storage.session.get("job")).job;
function watchdog(job) {
  // Một group treo (trang lỗi, bị chuyển hướng) không được chặn các group sau.
  chrome.alarms.create("watchdog", { delayInMinutes: job.maxMinutes + 5 });
}
async function start(opts) {
  if (await getJob()) return;
  // Cửa sổ riêng, hiện lên: Chrome bóp tab nền nên Facebook sẽ không tải thêm bài.
  const win = await chrome.windows.create({ url: "about:blank", focused: true });
  const job = { ...opts, tabId: win.tabs[0].id, queue: [...GROUPS], done: [] };
  await chrome.storage.session.set({ job });
  await chrome.tabs.update(job.tabId, { url: urlOf(job.queue[0]) });
  watchdog(job);
}
async function advance(job, outcome) {
  job.done.push({ slug: job.queue.shift(), ...outcome });
  await chrome.storage.local.set({ last: { at: Date.now(), groups: job.done } });
  if (!job.queue.length) {
    await chrome.storage.session.remove("job");
    chrome.alarms.clear("watchdog");
    chrome.tabs.remove(job.tabId).catch(() => {});
    return;
  }
  await chrome.storage.session.set({ job });
  watchdog(job);
  chrome.tabs.update(job.tabId, { url: urlOf(job.queue[0]) }).catch(() => chrome.storage.session.remove("job"));
}
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === "weekly") return start(WEEKLY);
  const job = a.name === "watchdog" && (await getJob());
  if (job) advance(job, { count: 0, complete: false });
});
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const job = await getJob();
  if (job?.tabId === tabId) chrome.storage.session.remove("job");
});

async function save(slug, r) {
  const day = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  // Quét dở thì đặt tên khác, để bước nạp không tưởng là đã đủ.
  const name = `recap-${slug}${r.complete ? "" : ".chua-du"}.json`;
  const bytes = new TextEncoder().encode(JSON.stringify(r, null, 1));
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  await chrome.downloads.download({ url: "data:application/json;base64," + btoa(bin), filename: `vam-recap/${day}/${name}`, conflictAction: "overwrite", saveAs: false });
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === "start") { start(msg.opts || WEEKLY); return; }
  getJob().then(async (job) => {
    const onTurn = job && sender.tab?.id === job.tabId &&
      new URL(sender.tab.url || sender.url).pathname.split("/")[2] === job.queue[0];
    if (msg.type === "ready") return reply({ scan: Boolean(onTurn), days: job?.days, maxMinutes: job?.maxMinutes });
    if (msg.type !== "done" || !onTurn) return;
    await save(job.queue[0], msg.result);
    await advance(job, { count: msg.result.posts.length, complete: msg.result.complete });
  });
  return true;
});
