/**
 * Mentoring issue — phần máy chủ (lib/mentoring-issues.ts) với database giả GHI LẠI mọi lệnh.
 *
 * Điều phải đúng (anh Hoàng 16/12/2026):
 *   - gửi hợp lệ: đúng MỘT lệnh insert, đúng các cột, tên ghi như người điền nhập, mã vấn đề theo thứ tự hằng;
 *   - "không ghi gì cả": thiếu trường, ô bẫy, mã vấn đề lạ, bản thu sai loại tệp, quá tần suất theo IP;
 *   - người không đủ quyền (Reviewer, Viewer, chưa đăng nhập, tài khoản không active): không đọc được danh
 *     sách, không lấy được link nghe bản thu, không sửa được — và database không bị hỏi tới;
 *   - đường ghi hẹp: cập nhật chỉ chạm trạng thái / ghi chú / người xử lý / lúc xử lý, có ghi sổ thao tác.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Op = [string, ...unknown[]];
type Call = { table: string; ops: Op[] };

const h = vi.hoisted(() => ({
  admin: null as null | { id: string; role: string; status: string; email: string; full_name: string },
  calls: [] as { table: string; ops: [string, ...unknown[]][] }[],
  respond: (_c: { table: string; ops: [string, ...unknown[]][] }): { data?: unknown; error?: unknown; count?: number } => ({ data: null, error: null }),
  hasClient: true,
  kiemLoai: vi.fn(async (_p: string): Promise<string | null> => "webm"),
  linkNghe: vi.fn(async (paths: readonly (string | null)[]) => paths.map((p) => (p ? `https://kho.test/nghe/${p}` : ""))),
  capLink: vi.fn(async (thuMuc: string, _nowMs?: number): Promise<{ path: string; signedUrl: string } | null> => ({ path: `${thuMuc}/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee`, signedUrl: "https://kho.test/up" }))
}));

function query(table: string) {
  const call = { table, ops: [] as [string, ...unknown[]][] };
  h.calls.push(call);
  const q: Record<string, unknown> = {};
  for (const name of ["select", "eq", "gte", "in", "order", "limit", "insert", "update", "is"]) {
    q[name] = (...args: unknown[]) => {
      call.ops.push([name, ...args]);
      return q;
    };
  }
  q.maybeSingle = () => {
    call.ops.push(["maybeSingle"]);
    return Promise.resolve(h.respond(call));
  };
  q.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(h.respond(call)).then(ok, bad);
  return q;
}

vi.mock("@/lib/supabase-server", () => ({
  getSupabaseServiceRoleClient: () => (h.hasClient ? { from: (table: string) => query(table) } : null)
}));
vi.mock("@/lib/admin-auth", () => ({ getCurrentAdminUser: async () => h.admin }));
vi.mock("@/lib/match-profile", () => ({ currentSeasonId: async () => "season-12" }));
vi.mock("@/lib/paged-read", () => ({
  readAllPages: async () => ({ data: [], error: null }),
  readAllPagesIn: async () => ({ data: [], error: null })
}));
vi.mock("@/lib/mentoring-issue-audio", () => ({
  kiemLoaiAmThanh: h.kiemLoai,
  linkNgheAmThanh: h.linkNghe,
  capLinkTaiAmThanh: h.capLink
}));

import { bamIp, capNhatIssue, chiTietIssue, dsIssue, guiMentoringIssue, issueConViec, xinLinkTaiAmThanh } from "@/lib/mentoring-issues";
import { LOI_NHIEU_LUOT, TAN_SUAT } from "@/lib/mentoring-issue-core";

const AUDIO = "0123456789abcdef/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const AUDIO2 = "0123456789abcdef/11111111-2222-4333-8444-555555555555";
const ID = "9b2f0c1e-1111-4222-8333-444455556666";
const NOW = Date.UTC(2026, 11, 16, 3, 0, 0);

const writes = () => h.calls.filter((c) => c.ops.some(([op]) => op === "insert" || op === "update"));
const hopLe = (over: Record<string, unknown> = {}) => ({
  tenNguoiBao: "  Nguyễn   Văn A ",
  tenDoiPhuong: "Trần Thị B",
  vanDe: ["noi_dung_khac", "chua_lien_he"],
  noiDungKhac: "Mentee đi công tác",
  noiDungKhacAmThanh: null,
  deXuat: "",
  deXuatAmThanh: AUDIO,
  website: "",
  ...over
});

beforeEach(() => {
  h.calls.length = 0;
  h.admin = null;
  h.hasClient = true;
  h.respond = () => ({ data: null, error: null, count: 0 });
  h.kiemLoai.mockReset().mockImplementation(async () => "webm");
  h.linkNghe.mockClear();
  h.capLink.mockClear();
});

describe("gửi từ form công khai", () => {
  it("hợp lệ: đúng một lệnh insert, đúng cột, tên đã gộp khoảng trắng, mã vấn đề theo thứ tự hằng", async () => {
    const kq = await guiMentoringIssue("mentor", hopLe(), "203.0.113.5", NOW);
    expect(kq).toEqual({ ok: true });
    const w = writes();
    expect(w).toHaveLength(1);
    expect(w[0].table).toBe("mentoring_issue_reports");
    const insert = w[0].ops.find(([op]) => op === "insert")![1];
    expect(insert).toEqual({
      season_id: "season-12",
      vai_nguoi_bao: "mentor",
      ten_nguoi_bao: "Nguyễn Văn A",
      ten_doi_phuong: "Trần Thị B",
      van_de: ["chua_lien_he", "noi_dung_khac"],
      noi_dung_khac: "Mentee đi công tác",
      noi_dung_khac_am_thanh: null,
      de_xuat: null,
      de_xuat_am_thanh: AUDIO,
      ip_bam: bamIp("203.0.113.5"),
      gui_luc: new Date(NOW).toISOString()
    });
    expect(h.kiemLoai).toHaveBeenCalledWith(AUDIO);
    // Không có IP thô nào trong lệnh ghi.
    expect(JSON.stringify(insert)).not.toContain("203.0.113.5");
  });

  it("mã mới nhieu_lan_huy ghi được; form mentee ghi vai mentee", async () => {
    expect(await guiMentoringIssue("mentee", hopLe({ vanDe: ["nhieu_lan_huy"], noiDungKhac: "" }), "1.1.1.1", NOW)).toEqual({ ok: true });
    const insert = writes()[0].ops.find(([op]) => op === "insert")![1] as Record<string, unknown>;
    expect(insert.vai_nguoi_bao).toBe("mentee");
    expect(insert.van_de).toEqual(["nhieu_lan_huy"]);
    // Không chọn "Nội dung khác" thì chữ của ô đó bị bỏ, không lén ghi vào.
    expect(insert.noi_dung_khac).toBeNull();
  });

  it.each([
    ["thiếu tên người điền", { tenNguoiBao: " " }, "tenNguoiBao"],
    ["thiếu tên đối phương", { tenDoiPhuong: "" }, "tenDoiPhuong"],
    ["không chọn vấn đề", { vanDe: [] }, "vanDe"],
    ["mã vấn đề lạ", { vanDe: ["chua_lien_he", "doi_mentor"] }, "vanDe"],
    ["Nội dung khác không chữ không bản thu", { vanDe: ["noi_dung_khac"], noiDungKhac: "   " }, "noiDungKhac"],
    ["đường dẫn bản thu lạ", { deXuatAmThanh: "../bao-loi/x.png" }, "deXuat"],
    ["tên quá dài", { tenNguoiBao: "a".repeat(121) }, "tenNguoiBao"]
  ])("%s → không ghi gì cả", async (_ten, over, field) => {
    const kq = await guiMentoringIssue("mentor", hopLe(over), "1.1.1.1", NOW);
    expect(kq.ok).toBe(false);
    if (!kq.ok) expect(kq.errors[field]).toBeTruthy();
    expect(writes()).toEqual([]);
  });

  it("ô bẫy có chữ → báo thành công nhưng KHÔNG ghi, không hỏi database", async () => {
    expect(await guiMentoringIssue("mentor", hopLe({ website: "http://spam" }), "1.1.1.1", NOW)).toEqual({ ok: true });
    expect(h.calls).toEqual([]);
  });

  it("bản thu sai loại tệp (byte đầu không phải âm thanh) → không ghi", async () => {
    h.kiemLoai.mockImplementation(async () => null);
    const kq = await guiMentoringIssue("mentor", hopLe(), "1.1.1.1", NOW);
    expect(kq.ok).toBe(false);
    if (!kq.ok) expect(kq.errors.deXuat).toMatch(/Bản thu/);
    expect(writes()).toEqual([]);
  });

  it("quá tần suất theo IP → không ghi, câu báo trung tính; đếm đúng theo IP băm trong một giờ", async () => {
    h.respond = (c) => (c.ops.some(([op, col]) => op === "eq" && col === "ip_bam") ? { count: TAN_SUAT.baoCaoMoiIp, error: null } : { count: 0, error: null });
    const kq = await guiMentoringIssue("mentor", hopLe(), "1.1.1.1", NOW);
    expect(kq).toMatchObject({ ok: false, message: LOI_NHIEU_LUOT });
    // Người dùng chung IP (Wi-Fi trường) có thể chưa gửi lần nào: không được đổ lỗi "bạn gửi nhiều lần".
    if (!kq.ok) expect(kq.message).not.toMatch(/bạn đã gửi/i);
    expect(writes()).toEqual([]);
    const dem = h.calls[0].ops;
    expect(dem).toContainEqual(["eq", "ip_bam", bamIp("1.1.1.1")]);
    expect(dem).toContainEqual(["gte", "gui_luc", new Date(NOW - 3600_000).toISOString()]);
  });

  it("ngưỡng: IP dưới trần 30 vẫn gửi được (dùng chung IP); trần chung 300 chặn", async () => {
    expect(TAN_SUAT).toEqual({ baoCaoMoiIp: 30, linkThuAmMoiIp: 30, baoCaoToanBo: 300, linkThuAmToanBo: 200 });
    h.respond = (c) => (c.ops.some(([op, col]) => op === "eq" && col === "ip_bam") ? { count: 29, error: null } : { count: 299, error: null });
    expect(await guiMentoringIssue("mentor", hopLe(), "1.1.1.1", NOW)).toEqual({ ok: true });
    h.calls.length = 0;
    h.respond = (c) => (c.ops.some(([op, col]) => op === "eq" && col === "ip_bam") ? { count: 0, error: null } : { count: TAN_SUAT.baoCaoToanBo, error: null });
    expect(await guiMentoringIssue("mentor", hopLe(), "1.1.1.1", NOW)).toMatchObject({ ok: false, message: LOI_NHIEU_LUOT });
    expect(writes()).toEqual([]);
  });

  it("đọc đếm lỗi → không ghi (fail-closed)", async () => {
    h.respond = () => ({ count: undefined, error: { message: "down" } });
    expect((await guiMentoringIssue("mentor", hopLe(), "1.1.1.1", NOW)).ok).toBe(false);
    expect(writes()).toEqual([]);
  });

  it("link tải bản thu: chuyển IP BĂM (không IP thô) + giờ sang lib/mentoring-issue-audio (trần đếm ở đó)", async () => {
    expect(await xinLinkTaiAmThanh("1.1.1.1", NOW)).toMatchObject({ path: expect.stringMatching(new RegExp(`^${bamIp("1.1.1.1")}/`)) });
    expect(h.capLink).toHaveBeenCalledWith(bamIp("1.1.1.1"), NOW);
    h.capLink.mockImplementationOnce(async () => null);
    expect(await xinLinkTaiAmThanh("1.1.1.1", NOW)).toBeNull();
  });
});

describe("cổng quyền phía nội bộ (fail-closed)", () => {
  const nguoi = (role: string, status = "active") => ({ id: "admin-1", role, status, email: "x@example.test", full_name: "X" });

  it.each([
    ["chưa đăng nhập", null],
    ["Reviewer", nguoi("reviewer")],
    ["Viewer", nguoi("viewer")],
    ["Core team không active", nguoi("core_team", "inactive")]
  ])("%s: không đọc danh sách, không nghe bản thu, không sửa, không hỏi database", async (_ten, admin) => {
    h.admin = admin;
    expect((await dsIssue("mentor")).ok).toBe(false);
    expect((await chiTietIssue(ID)).ok).toBe(false);
    expect(await capNhatIssue({ id: ID, trangThai: "da_xu_ly", ghiChu: "" })).toMatchObject({ ok: false });
    expect(await issueConViec()).toEqual({ ok: true, value: [] });
    expect(h.calls).toEqual([]);
    expect(h.linkNghe).not.toHaveBeenCalled();
  });

  it.each(["core_team", "support_team", "admin", "super_admin"])("%s đọc được danh sách một chiều, mới nhất trước", async (role) => {
    h.admin = nguoi(role);
    h.respond = () => ({
      data: [
        { id: "a", vai_nguoi_bao: "mentor", ten_nguoi_bao: "A", ten_doi_phuong: "B", van_de: ["chua_lien_he"], gui_luc: "2026-12-01T00:00:00Z", trang_thai: "moi" },
        { id: "b", vai_nguoi_bao: "mentor", ten_nguoi_bao: "C", ten_doi_phuong: "D", van_de: ["qua_ban"], gui_luc: "2026-12-10T00:00:00Z", trang_thai: "da_xu_ly" }
      ],
      error: null
    });
    const kq = await dsIssue("mentor");
    expect(kq.ok).toBe(true);
    if (kq.ok) expect(kq.value.rows.map((r) => r.id)).toEqual(["b", "a"]);
    expect(h.calls[0].ops).toContainEqual(["eq", "vai_nguoi_bao", "mentor"]);
  });

  it("chi tiết: link nghe chỉ cấp sau cổng, cho đúng hai đường dẫn đã lưu", async () => {
    h.admin = nguoi("support_team");
    h.respond = (c) =>
      c.table === "mentoring_issue_reports"
        ? {
            data: {
              id: ID, vai_nguoi_bao: "mentee", ten_nguoi_bao: "Mentee E", ten_doi_phuong: "Mentor F", van_de: ["noi_dung_khac"],
              gui_luc: "2026-12-10T00:00:00Z", trang_thai: "moi", season_id: "season-12", noi_dung_khac: null,
              noi_dung_khac_am_thanh: AUDIO, de_xuat: "Đổi giờ", de_xuat_am_thanh: AUDIO2, ghi_chu_noi_bo: null, nguoi_xu_ly: null, xu_ly_luc: null
            },
            error: null
          }
        : { data: null, error: null };
    const kq = await chiTietIssue(ID);
    expect(kq.ok).toBe(true);
    if (kq.ok && kq.value) {
      expect(kq.value.tenMentor).toBe("Mentor F");
      expect(kq.value.tenMentee).toBe("Mentee E");
      expect(kq.value.noiDungKhacNghe).toBe(`https://kho.test/nghe/${AUDIO}`);
    }
    expect(h.linkNghe).toHaveBeenCalledWith([AUDIO, AUDIO2]);
    expect(writes()).toEqual([]);
  });
});

describe("cập nhật — đường ghi hẹp", () => {
  beforeEach(() => {
    h.admin = { id: "admin-7", role: "core_team", status: "active", email: "c@example.test", full_name: "C" };
    h.respond = (c) =>
      c.table === "mentoring_issue_reports" && c.ops.some(([op]) => op === "maybeSingle")
        ? { data: { id: ID, trang_thai: "moi", ghi_chu_noi_bo: null, nguoi_xu_ly: null, xu_ly_luc: null }, error: null }
        : { data: null, error: null };
  });

  it("Đã xử lý: chỉ chạm trạng thái, ghi chú, người xử lý, lúc xử lý; ghi sổ thao tác", async () => {
    expect(await capNhatIssue({ id: ID, trangThai: "da_xu_ly", ghiChu: " Đã gọi mentee " }, NOW)).toEqual({ ok: true });
    const update = writes().find((c) => c.table === "mentoring_issue_reports")!;
    const patch = update.ops.find(([op]) => op === "update")![1];
    expect(patch).toEqual({
      trang_thai: "da_xu_ly",
      ghi_chu_noi_bo: "Đã gọi mentee",
      cap_nhat_luc: new Date(NOW).toISOString(),
      nguoi_xu_ly: "admin-7",
      xu_ly_luc: new Date(NOW).toISOString()
    });
    expect(update.ops).toContainEqual(["eq", "id", ID]);
    const audit = writes().find((c) => c.table === "admin_audit_log")!;
    expect(audit.ops[0][1]).toMatchObject({ action_type: "mentoring_issue_update", actor_admin_user_id: "admin-7" });
  });

  it("sổ thao tác trả lỗi (supabase-js không ném) → vẫn ok nhưng GHI LOG lỗi, không nuốt im lặng", async () => {
    const base = h.respond;
    h.respond = (c) => (c.table === "admin_audit_log" ? { data: null, error: { message: "violates check constraint" } } : base(c));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      expect(await capNhatIssue({ id: ID, trangThai: "dang_xu_ly", ghiChu: "" }, NOW)).toEqual({ ok: true });
      expect(log).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(log.mock.calls[0])).toMatch(/admin_audit_log.*violates check constraint/);
    } finally {
      log.mockRestore();
    }
  });

  it("trạng thái lạ, id lạ, ghi chú quá dài → không ghi gì", async () => {
    expect((await capNhatIssue({ id: ID, trangThai: "xong", ghiChu: "" })).ok).toBe(false);
    expect((await capNhatIssue({ id: "1; drop", trangThai: "moi", ghiChu: "" })).ok).toBe(false);
    expect((await capNhatIssue({ id: ID, trangThai: "moi", ghiChu: "x".repeat(4001) })).ok).toBe(false);
    expect(writes()).toEqual([]);
  });
});
