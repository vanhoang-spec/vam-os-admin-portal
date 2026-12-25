/**
 * Mentoring issue — phần thuần + đường vào (anh Hoàng 16/12/2026).
 *
 *   - loại bản thu quyết bằng byte đầu, không bằng MIME trình duyệt khai;
 *   - kiểm đầu vào: mã vấn đề theo danh sách hằng (thứ tự hằng), "Nội dung khác" bắt buộc chữ hoặc bản thu;
 *   - dò tên: chỉ gắn link khi khớp DUY NHẤT;
 *   - "Công việc của tôi": báo cáo Mới / Đang xử lý hiện, Đã xử lý tự biến mất;
 *   - hai link công khai vào được không cần đăng nhập — và CHỈ hai link đó;
 *   - menu: “Issue” ngay dưới “Nhiệm vụ & phân công”, có ở cả menu riêng của Support team.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ipTuTieuDe, kiemIssueMoi, laDuongDanAmThanh, loaiAmThanhTuByteDau, mimeGocAmThanh } from "@/lib/mentoring-issue-core";
import { doKhopTen } from "@/lib/mentoring-issue-match";
import { MENTORING_ISSUE_OPTIONS, NOI_DUNG_KHAC, mentoringIssueShortLabel } from "@/lib/mentoring-issue-options";
import { buildMyWorkIssueItems, type MyWorkIssueSource } from "@/lib/my-work-issues";
import { buildNavGroups, isNavSubGroup } from "@/lib/nav-model";
import { canHandleMentoringIssues } from "@/lib/permissions";
import { HELP_GUIDES } from "@/lib/help-guides";
import { helpGuideFor } from "@/lib/help-guides-core";
import type { CurrentAdminUser } from "@/lib/auth-constants";

const AUDIO = "0123456789abcdef/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

describe("loại bản thu theo byte đầu", () => {
  const b = (...bytes: number[]) => new Uint8Array(bytes);
  it("nhận webm (EBML), ogg, mp4 (ftyp ở byte 4), wav (RIFF…WAVE)", () => {
    expect(loaiAmThanhTuByteDau(b(0x1a, 0x45, 0xdf, 0xa3, 1))).toBe("webm");
    expect(loaiAmThanhTuByteDau(b(0x4f, 0x67, 0x67, 0x53, 0))).toBe("ogg");
    expect(loaiAmThanhTuByteDau(b(0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x4d))).toBe("mp4");
    expect(loaiAmThanhTuByteDau(b(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45))).toBe("wav");
  });
  it("từ chối PNG, JPEG, HTML, RIFF không phải WAVE (vd. WEBP), tệp rỗng / quá ngắn", () => {
    expect(loaiAmThanhTuByteDau(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBeNull();
    expect(loaiAmThanhTuByteDau(b(0xff, 0xd8, 0xff, 0xe0))).toBeNull();
    expect(loaiAmThanhTuByteDau(new TextEncoder().encode("<html><script>"))).toBeNull();
    expect(loaiAmThanhTuByteDau(b(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50))).toBeNull();
    expect(loaiAmThanhTuByteDau(b())).toBeNull();
    expect(loaiAmThanhTuByteDau(b(0, 0, 0, 0, 0x66, 0x74))).toBeNull();
  });
  it("MIME gửi kho: bỏ tham số codecs; loại ngoài danh sách → null", () => {
    expect(mimeGocAmThanh("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(mimeGocAmThanh("audio/mp4")).toBe("audio/mp4");
    expect(mimeGocAmThanh("image/png")).toBeNull();
    expect(mimeGocAmThanh("text/html")).toBeNull();
  });
  it("đường dẫn bản thu: chỉ <16 hex>/<uuid>", () => {
    expect(laDuongDanAmThanh(AUDIO)).toBe(true);
    for (const bad of ["../x", `${AUDIO}/..`, "0123456789abcdef/x.png", `bao-loi/${AUDIO}`, "", null]) expect(laDuongDanAmThanh(bad)).toBe(false);
  });
});

describe("danh sách vấn đề", () => {
  it("7 mục, mã không trùng, nhieu_lan_huy đứng ngay trước Nội dung khác, Nội dung khác CUỐI", () => {
    const ma = MENTORING_ISSUE_OPTIONS.map((o) => o.ma);
    expect(ma).toHaveLength(7);
    expect(new Set(ma).size).toBe(7);
    expect(ma.slice(-2)).toEqual(["nhieu_lan_huy", NOI_DUNG_KHAC]);
    for (const o of MENTORING_ISSUE_OPTIONS) expect(o.ma).toMatch(/^[a-z_]{2,40}$/);
    expect(mentoringIssueShortLabel("nhieu_lan_huy")).toBe("Nhiều lần huỷ hẹn");
    expect(mentoringIssueShortLabel("ma_cu_da_bo")).toBe("ma_cu_da_bo");
  });
});

describe("kiểm đầu vào", () => {
  const base = { tenNguoiBao: "Nguyễn A", tenDoiPhuong: "Trần B" };
  it("giữ thứ tự hằng, bỏ trùng; vai lạ → lỗi", () => {
    const kq = kiemIssueMoi("mentor", { ...base, vanDe: ["nhieu_lan_huy", "chua_lien_he", "nhieu_lan_huy"] });
    expect(kq.ok && kq.value.vanDe).toEqual(["chua_lien_he", "nhieu_lan_huy"]);
    expect(kiemIssueMoi("admin", { ...base, vanDe: ["chua_lien_he"] }).ok).toBe(false);
  });
  it("Nội dung khác: không chữ không bản thu → lỗi; chữ HOẶC bản thu → được", () => {
    expect(kiemIssueMoi("mentee", { ...base, vanDe: [NOI_DUNG_KHAC], noiDungKhac: " \n " }).ok).toBe(false);
    expect(kiemIssueMoi("mentee", { ...base, vanDe: [NOI_DUNG_KHAC], noiDungKhac: "x" }).ok).toBe(true);
    expect(kiemIssueMoi("mentee", { ...base, vanDe: [NOI_DUNG_KHAC], noiDungKhacAmThanh: AUDIO }).ok).toBe(true);
  });
  it("không chọn Nội dung khác thì chữ và bản thu của ô đó bị bỏ", () => {
    const kq = kiemIssueMoi("mentor", { ...base, vanDe: ["qua_ban"], noiDungKhac: "lén", noiDungKhacAmThanh: AUDIO });
    expect(kq.ok && [kq.value.noiDungKhac, kq.value.noiDungKhacAmThanh]).toEqual([null, null]);
  });
  it("hai ô không dùng chung một bản thu; quá dài → lỗi", () => {
    expect(kiemIssueMoi("mentor", { ...base, vanDe: [NOI_DUNG_KHAC], noiDungKhacAmThanh: AUDIO, deXuatAmThanh: AUDIO }).ok).toBe(false);
    expect(kiemIssueMoi("mentor", { ...base, vanDe: ["qua_ban"], deXuat: "x".repeat(2001) }).ok).toBe(false);
  });
});

describe("dò tên với cặp ghép mùa hiện tại", () => {
  const capGhep = [
    { id: "m1", mentorPersonId: "p-mentor-1", menteePersonId: "p-mentee-1" },
    { id: "m2", mentorPersonId: "p-mentor-2", menteePersonId: "p-mentee-2" },
    { id: "m3", mentorPersonId: "p-mentor-3", menteePersonId: "p-mentee-3" }
  ];
  const tenNguoi = new Map([
    ["p-mentor-1", "Nguyễn Văn Hùng"],
    ["p-mentee-1", "Trần Thị Thuý"],
    ["p-mentor-2", "Lê Minh"],
    ["p-mentee-2", "Phạm An"],
    ["p-mentor-3", "Lê Minh"],
    ["p-mentee-3", "Võ Bình"]
  ]);
  it("khớp cặp duy nhất bất kể dấu, hoa thường, khoảng trắng", () => {
    expect(doKhopTen({ tenMentor: "nguyen  van HUNG", tenMentee: "Trần Thị Thúy", capGhep, tenNguoi })).toEqual({
      mentorPersonId: "p-mentor-1",
      menteePersonId: "p-mentee-1",
      matchId: "m1"
    });
  });
  it("mentor trùng tên: không đoán người, nhưng cặp vẫn xác định được nhờ tên mentee", () => {
    expect(doKhopTen({ tenMentor: "Lê Minh", tenMentee: "Không Ai", capGhep, tenNguoi })).toEqual({ mentorPersonId: null, menteePersonId: null, matchId: null });
    expect(doKhopTen({ tenMentor: "Lê Minh", tenMentee: "Võ Bình", capGhep, tenNguoi }).matchId).toBe("m3");
  });
  it("không khớp → để trống, không chặn gì", () => {
    expect(doKhopTen({ tenMentor: "", tenMentee: "", capGhep, tenNguoi })).toEqual({ mentorPersonId: null, menteePersonId: null, matchId: null });
  });
});

describe("Công việc của tôi — nguồn Mentoring issue", () => {
  const row = (id: string, trangThai: MyWorkIssueSource["trangThai"], guiLuc: string, vai: MyWorkIssueSource["vai"] = "mentor"): MyWorkIssueSource => ({
    id,
    vai,
    tenNguoiBao: "A",
    tenDoiPhuong: "B",
    vanDe: ["chua_lien_he", "nhieu_lan_huy"],
    guiLuc,
    trangThai
  });
  it("Mới và Đang xử lý hiện, mới nhất trước; Đã xử lý tự biến mất", () => {
    const rows = [row("cu", "moi", "2026-12-01T00:00:00Z"), row("moi-nhat", "dang_xu_ly", "2026-12-15T00:00:00Z"), row("xong", "da_xu_ly", "2026-12-16T00:00:00Z")];
    const items = buildMyWorkIssueItems(rows);
    expect(items.map((i) => i.id)).toEqual(["moi-nhat", "cu"]);
    expect(items[0]).toMatchObject({ kindLabel: "Mentee's issue", summary: "Chưa liên hệ · Nhiều lần huỷ hẹn", href: "/operations/issues/moi-nhat", statusLabel: "Đang xử lý" });
    // Xử lý xong cả hai → danh sách rỗng, thẻ không hiện.
    expect(buildMyWorkIssueItems(rows.map((r) => ({ ...r, trangThai: "da_xu_ly" as const })))).toEqual([]);
  });
  it("mentee báo → Mentor's issue", () => {
    expect(buildMyWorkIssueItems([row("x", "moi", "2026-12-01T00:00:00Z", "mentee")])[0].kindLabel).toBe("Mentor's issue");
  });
});

const user = (role: CurrentAdminUser["role"]): CurrentAdminUser => ({ id: "u", email: "u@example.test", full_name: "U", role, status: "active", auth_user_id: "a" });

describe("quyền và menu", () => {
  it("đúng bốn vai trò xử lý issue", () => {
    expect(["super_admin", "admin", "core_team", "support_team"].every(canHandleMentoringIssues)).toBe(true);
    expect(["reviewer", "viewer", "", null, undefined, "mentor"].some((r) => canHandleMentoringIssues(r as string))).toBe(false);
  });

  it.each(["core_team", "admin", "super_admin", "support_team"] as const)("%s: nhánh Issue có hai dòng, đứng ngay sau Nhiệm vụ & phân công (hoặc Tổng quan vận hành ở menu Support)", (role) => {
    const ops = buildNavGroups(user(role)).find((g) => g.key === "operations")!;
    const items = ops.items ?? [];
    const at = items.findIndex((e) => isNavSubGroup(e) && e.key === "issues");
    expect(at).toBeGreaterThan(0);
    const issue = items[at];
    expect(isNavSubGroup(issue) && issue.label).toBe("Issue");
    expect(isNavSubGroup(issue) && issue.items).toEqual([
      { href: "/operations/issues/mentee", label: "Mentee's issue" },
      { href: "/operations/issues/mentor", label: "Mentor's issue" }
    ]);
    const before = items[at - 1];
    expect(!isNavSubGroup(before) && before.href).toBe(role === "support_team" ? "/operations" : "/operations/tasks");
    expect(buildNavGroups(user(role)).some((g) => g.href === "/my-work")).toBe(true);
  });

  it.each(["reviewer", "viewer"] as const)("%s: không có link Issue nào", (role) => {
    expect(JSON.stringify(buildNavGroups(user(role)))).not.toContain("/operations/issues");
  });

  it("các trang nội bộ tự kiểm quyền bằng cùng predicate và đẩy người ngoài đi", () => {
    for (const file of ["app/operations/issues/issue-list-page.tsx", "app/operations/issues/[id]/page.tsx"]) {
      const src = readFileSync(path.resolve(file), "utf8");
      expect(src).toMatch(/if \(!canHandleMentoringIssues\(admin\.role\)\) redirect\("\/"\);/);
    }
    const myWork = readFileSync(path.resolve("app/my-work/page.tsx"), "utf8");
    expect(myWork).toContain("if (!canReview(adminUser.role) && !canHandleMentoringIssues(adminUser.role)) redirect(\"/\");");
  });

  it("có hướng dẫn cho hai danh sách và trang chi tiết; hướng dẫn nhắc đủ 7 mục", () => {
    expect(helpGuideFor("/operations/issues/mentee", HELP_GUIDES)?.key).toBe("/operations/issues/mentee");
    expect(helpGuideFor("/operations/issues/mentor", HELP_GUIDES)?.key).toBe("/operations/issues/mentor");
    expect(helpGuideFor("/operations/issues/9b2f0c1e-1111-4222-8333-444455556666", HELP_GUIDES)?.key).toBe("/operations/issues");
    expect(HELP_GUIDES["/operations/issues/mentee"].notes!.join(" ")).toContain(`${MENTORING_ISSUE_OPTIONS.length} mục`);
  });
});

describe("hai link công khai (middleware)", () => {
  afterEach(() => {
    vi.resetModules();
  });

  async function run(pathname: string) {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    const { middleware } = await import("@/middleware");
    const { NextRequest } = await import("next/server");
    return middleware(new NextRequest(new URL(`https://os.example.test${pathname}`)));
  }

  it.each(["/mentor/bao-btc-mentoring-issue", "/mentee/bao-btc-mentoring-issue", "/mentor/bao-btc-mentoring-issue/"])("%s: vào được, không bị đẩy sang đăng nhập", async (p) => {
    const res = await run(p);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("x-middleware-request-x-vam-public-route")).toBe("mentoring_issue");
  });

  it.each(["/mentor", "/mentor/khac", "/mentee/bao-btc-mentoring-issue-x", "/mentors", "/operations/issues/mentee"])("%s: vẫn cần đăng nhập", async (p) => {
    const res = await run(p);
    expect(res.headers.get("x-middleware-request-x-vam-public-route")).toBeNull();
    expect(res.status).not.toBe(200);
  });
});

describe("IP người gửi (chỉ để băm giới hạn tần suất)", () => {
  const tieuDe = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });

  it("bỏ qua tiêu đề người gửi tự đặt được (x-vercel-forwarded-for, x-real-ip)", () => {
    expect(ipTuTieuDe(tieuDe({ "x-vercel-forwarded-for": "6.6.6.6", "x-real-ip": "7.7.7.7", "x-forwarded-for": "203.0.113.9" }))).toBe("203.0.113.9");
    expect(ipTuTieuDe(tieuDe({ "x-vercel-forwarded-for": "6.6.6.6", "x-real-ip": "7.7.7.7" }))).toBeNull();
  });

  it("x-forwarded-for nhiều phần tử: lấy phần tử cuối do proxy của mình ghi; không có thì null", () => {
    expect(ipTuTieuDe(tieuDe({ "x-forwarded-for": "6.6.6.6, 198.51.100.4 " }))).toBe("198.51.100.4");
    expect(ipTuTieuDe(tieuDe({ "x-forwarded-for": " " }))).toBeNull();
    expect(ipTuTieuDe(tieuDe({}))).toBeNull();
  });
});
