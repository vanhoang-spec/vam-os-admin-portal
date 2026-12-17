// Chạy trong trang. Chỉ nghe phản hồi mà trang tự tải khi cuộn; không tự gọi API nào của Facebook.
(() => {
  const posts = new Map();
  const find = (o, pick, d = 0) => {
    if (!o || typeof o !== "object" || d > 25) return null;
    const v = pick(o);
    if (v != null) return v;
    for (const k of Object.keys(o)) {
      if (k === "attached_story") continue;
      const r = find(o[k], pick, d + 1);
      if (r != null) return r;
    }
    return null;
  };
  const walk = (o, d = 0) => {
    if (!o || typeof o !== "object" || d > 60) return;
    if (typeof o.post_id === "string" && /^\d+$/.test(o.post_id)) {
      const text = find(o, (x) => (x.message && typeof x.message.text === "string" ? x.message.text : null));
      const t = find(o, (x) => (typeof x.creation_time === "number" ? x.creation_time : null));
      if (text || t) {
        const p = posts.get(o.post_id) || {};
        if (text && !(p.text && p.text.length >= text.length)) p.text = text;
        if (t && !p.t) p.t = t;
        posts.set(o.post_id, p);
      }
    }
    for (const k in o) walk(o[k], d + 1);
  };
  const feed = (body) => {
    for (const line of String(body).split("\n")) {
      if (!line.includes("post_id")) continue;
      try { walk(JSON.parse(line)); } catch { /* dòng không phải JSON */ }
    }
  };
  let running = false;
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (...a) {
    this.addEventListener("load", () => {
      try {
        if (running && (this.responseType === "" || this.responseType === "text") && /graphql/.test(this.responseURL)) feed(this.responseText);
      } catch { /* không để việc quét làm hỏng trang */ }
    });
    return send.apply(this, a);
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function scan(days, maxMinutes) {
    running = true;
    for (const s of document.querySelectorAll('script[type="application/json"]')) if (s.textContent.includes("post_id")) feed(s.textContent);
    const until = Date.now() / 1000 - days * 86400;
    const t0 = Date.now();
    let idle = 0, last = posts.size, reason = "time";
    while (Date.now() - t0 < maxMinutes * 60000) {
      window.scrollTo(0, document.body.scrollHeight);
      await wait(2200);
      idle = posts.size === last ? idle + 1 : 0;
      last = posts.size;
      const ts = [...posts.values()].map((p) => p.t).filter(Boolean).sort();
      // Bài thứ ba tính từ cũ nhất: một bài ghim cũ không được làm dừng sớm.
      if (ts.length > 5 && ts[2] < until) { reason = "reached"; break; }
      if (idle >= 15) { reason = "stalled"; break; }
    }
    running = false;
    const out = [...posts]
      .filter(([, p]) => p.text && p.t && /recap/i.test(p.text))
      .map(([id, p]) => ({
        post_id: id,
        url: `https://www.facebook.com/groups/${location.pathname.split("/")[2]}/posts/${id}/`,
        posted_at: new Date(p.t * 1000).toISOString(),
        text: p.text
      }));
    return { complete: reason === "reached", reason, posts: out };
  }
  window.addEventListener("message", async (e) => {
    if (e.source !== window || e.origin !== location.origin || e.data?.vamRecap !== "start" || running) return;
    const result = await scan(e.data.days || 15, e.data.maxMinutes || 25);
    window.postMessage({ vamRecap: "done", result }, location.origin);
  });
})();
