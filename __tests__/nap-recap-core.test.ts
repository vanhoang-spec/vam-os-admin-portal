/** Đọc file quét + che danh tính cho bản xuất. Mọi tên, số, email ở đây là bịa. */
import { describe, expect, it } from "vitest";
// @ts-expect-error — module .mjs của script, không có khai báo kiểu
import { anonymize, buildGroupKb, buildKb, meetingDate, parseScan } from "../scripts/recap/nap-recap-core.mjs";

describe("meetingDate", () => {
  it.each([
    ["[RECAP BUỔI 2 – 10/12/2026]", "2026-12-12", "2026-12-10", false],
    ["[RECAP BUỔI 2 – 10/12/2025]", "2026-12-12", "2026-12-12", true],
    ["[RECAP BUỔI 2 – 20/12/2026]", "2026-12-12", "2026-12-12", true],
    ["[RECAP BUỔI 2 – 01/10/2026]", "2026-12-12", "2026-12-12", true],
    ["[RECAP BUỔI 2 – 28/12/2026]", "2027-01-03", "2026-12-28", false],
    ["[RECAP BUỔI 2 – 31/11/2026]", "2026-12-12", "2026-12-12", true],
    ["không có ngày", "2026-12-12", "2026-12-12", true]
  ])("%s đăng %s", (text, posted, date, fallback) => {
    expect(meetingDate(text, posted)).toEqual({ date, fallback });
  });
});

describe("parseScan", () => {
  const post = {
    recap_url: "https://www.facebook.com/groups/1/posts/12345/",
    posted_at: "2026-12-11T18:30:00Z",
    hashtags: ["#uehe0001"],
    text: "[RECAP BUỔI 1 - 10/12/2026]\nMentee: Người Thử\nMentor: Người Mẫu\n#UEHR0002"
  };
  it("lấy id từ link, mã từ hashtag và nội dung, ngày đăng theo giờ Việt Nam", () => {
    const out = parseScan({ posts: [post] });
    expect(out.rows).toHaveLength(1);
    expect(out.rows[0]).toMatchObject({
      fb_post_id: "12345",
      posted_date: "2026-12-12",
      meeting_date: "2026-12-10",
      ten_mentee: "Người Thử",
      ten_mentor: "Người Mẫu"
    });
    expect(out.rows[0].codes.sort()).toEqual(["UEHE0001", "UEHR0002"]);
  });
  it("loại bài điểm recap < 0,5, đếm riêng bài không đọc được, gộp bài lặp", () => {
    const out = parseScan([post, post, { ...post, recap_confidence: 0.3 }, { text: "thiếu link" }]);
    expect(out).toMatchObject({ read: 4, notRecap: 1, unreadable: 1 });
    expect(out.rows).toHaveLength(1);
  });
  it("băm không đổi khi chỉ khác khoảng trắng, đổi khi chữ đổi", () => {
    const h = (text: string) => parseScan([{ ...post, text }]).rows[0].content_hash;
    expect(h("a  b")).toBe(h("a b"));
    expect(h("a b")).not.toBe(h("a c"));
  });
});

describe("file quét gộp một dòng", () => {
  const flat = (n: number, text: string) => ({
    recap_url: `https://www.facebook.com/groups/1/permalink/${n}/`,
    ngay_dang: "2026-12-11",
    post_content: text
  });
  it("đọc tên theo nhãn giữa dòng", () => {
    const [row] = parseScan([flat(1, "[RECAP] Mentee: Người Thử #UEHE0001 Mentor: Người Mẫu #UEHR0001 nội dung")]).rows;
    expect(row).toMatchObject({ ten_mentee: "Người Thử", ten_mentor: "Người Mẫu" });
  });
  it("lấy mã và tên từ trường riêng nếu file có", () => {
    const [row] = parseScan([{ ...flat(1, "nội dung"), ma_mentee: "UEHE0001", ten_mentee: "Người Thử" }]).rows;
    expect(row).toMatchObject({ codes: ["UEHE0001"], ten_mentee: "Người Thử" });
  });
  it("cùng link khác nội dung thì không nạp bài nào trong hai bài", () => {
    const out = parseScan([flat(1, "bài một"), flat(1, "bài hai"), flat(2, "bài ba")]);
    expect(out.conflicts).toBe(1);
    expect(out.rows.map((r: { fb_post_id: string }) => r.fb_post_id)).toEqual(["2"]);
  });
  it("che họ tên dính liền chữ khác", () => {
    expect(anonymize("cảm ơnĐặng Thử Nghiệmđã chia sẻ", ["Đặng Thử Nghiệm"])).not.toContain("Nghiệm");
  });
  it.each(["Lê Hòa Thử", "lê hoà thu", "LÊ HOA THỬ"])("che họ tên dù dấu viết khác: %s", (written) => {
    expect(anonymize(`hôm nay ${written} chia sẻ`, ["Lê Hoà Thử"])).toBe("hôm nay [tên] chia sẻ");
  });
  it("bài mở đầu bằng nhãn không bị bỏ cả bài", () => {
    const text = "Mentee: [ẩn] " + "bàn về phân tích dữ liệu trong ngân hàng ".repeat(6);
    expect(anonymize(text, [])).toContain("phân tích dữ liệu");
  });
});

describe("anonymize", () => {
  const names = ["Đặng Thử Nghiệm", "Trần Văn Mẫu"];
  it.each([
    ["dòng nhãn mentee", "Mentee: Ai Đó Lạ\nHọc cách viết CV", "Ai Đó"],
    ["họ tên có dấu", "Hôm nay Đặng Thử Nghiệm hỏi về nghề", "Nghiệm"],
    ["họ tên không dấu", "cam on dang thu nghiem nhieu", "nghiem"],
    ["hai chữ cuối", "Văn Mẫu chia sẻ về ngân hàng", "Mẫu"],
    ["sau từ xưng hô", "được anh Khôi góp ý", "Khôi"],
    ["email", "liên hệ thu.nghiem@example.test nhé", "example.test"],
    ["số điện thoại", "gọi 0900 000 000 nhé", "0900"],
    ["mssv", "em 31200000000 khoá 46", "31200000000"],
    ["link", "xem https://facebook.com/profile.thu", "profile.thu"],
    ["hashtag", "buổi hay #UEHE0001 #dangthunghiem", "dangthunghiem"],
    ["mã trần", "mã UEHE0001 của em", "UEHE0001"]
  ])("che %s", (_n, input, leaked) => {
    expect(anonymize(input, names).toLowerCase()).not.toContain(leaked.toLowerCase());
  });
  it("giữ nội dung nghề nghiệp và ngày", () => {
    const text = "Buổi 10-12-2026 bàn về phân tích dữ liệu trong ngân hàng.";
    expect(anonymize(text, names)).toBe(text);
  });
});

describe("buildKb", () => {
  const data = {
    names: ["Đặng Thử Nghiệm"],
    rows: [
      { id: "row-1", pair: "match-1", meeting_date: "2026-11-30", meeting_month: "2026-11", content: "Bàn về CV" },
      { id: "row-2", pair: "match-1", meeting_date: "2026-12-10", meeting_month: "2026-12", content: "Bàn về phỏng vấn" }
    ]
  };
  const opts = { salt: "muoi-thu-nghiem-dai", now: "2026-12-19T08:00:00Z" };
  it("mỗi tháng một tệp, cùng cặp cùng mã tạm, không lộ id gốc", () => {
    const { files } = buildKb(data, opts);
    const a = JSON.parse(files["recap-2026-11.jsonl"]);
    const b = JSON.parse(files["recap-2026-12.jsonl"]);
    expect(Object.keys(a).sort()).toEqual(["cap", "id", "ngay_gap", "noi_dung"]);
    expect(a.cap).toBe(b.cap);
    expect(Object.values(files).join("")).not.toMatch(/row-1|match-1/);
  });
  it("dòng đã xuất mà nay không còn → danh sách gỡ", () => {
    const first = JSON.parse(buildKb(data, opts).files["manifest.json"]);
    const next = buildKb({ ...data, rows: data.rows.slice(1) }, { ...opts, previousIds: first.id });
    expect(next).toMatchObject({ added: 0, removed: 1 });
    expect(JSON.parse(next.files["manifest.json"]).da_go).toEqual([first.id[0]]);
  });
  it("không có muối thì không xuất", () => {
    expect(() => buildKb(data, { ...opts, salt: "" })).toThrow(/SALT/);
  });
});

describe("buildGroupKb", () => {
  const post = (id: string, text: string) => ({ post_id: id, url: `https://www.facebook.com/groups/x/posts/${id}/`, posted_at: "2026-12-10T03:00:00Z", text });
  const files = buildGroupKb(
    {
      "bkm-mentee": [post("1", "recap buổi một\nMentee: Vũ Giả Định\nbàn về CV")],
      "huflit-mentoring": [post("2", "recap: hôm nay Vũ Giả Định ghé chia sẻ về phỏng vấn")]
    },
    { salt: "muoi-thu-nghiem-dai" }
  ) as Record<string, string>;
  it("mỗi group một thư mục riêng, theo tháng", () => {
    expect(Object.keys(files).sort()).toEqual(["bkm-mentee/recap-2026-12.jsonl", "huflit-mentoring/recap-2026-12.jsonl"]);
  });
  it("tên lấy từ nhãn ở group này được che cả ở group khác; không lộ link hay id bài", () => {
    const all = Object.values(files).join("");
    expect(all).not.toContain("Giả Định");
    expect(all).not.toContain("facebook.com");
    expect(all).toContain("phỏng vấn");
  });
});
