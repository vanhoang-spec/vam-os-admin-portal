/**
 * lib/email-templates-core.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Nội dung các thư gửi hàng loạt: mỗi loại thư được dùng những ô điền nào, gõ
 * sai thì bị chặn ở đâu, và một mẫu thư trở thành một bức thư thật ra sao.
 *
 * Nguyên tắc thiết kế nằm ở đây, và nó là lý do toàn bộ module này an toàn:
 * mẫu thư giữ `{{ten_nguoi_nhan}}`, không bao giờ giữ "Nguyễn Thị Bích Ngọc".
 * Giá trị thật được điền lúc gửi, ở phía máy chủ. Nhờ vậy một mẫu thư có thể
 * được soạn, sửa, đưa người khác đọc, hay nhờ trợ lý viết hộ, mà không một
 * dòng dữ liệu cá nhân nào rời khỏi hệ thống.
 *
 * Và `renderTemplate` từ chối tạo ra một bức thư còn sót ô điền: gửi cho một
 * bạn sinh viên bức thư mở đầu bằng "Chào {{ten_nguoi_nhan}}" tệ hơn là không
 * gửi gì cả.
 *
 * Module thuần, không I/O — để test chạy được mà không cần database.
 */

/**
 * Các loại thư soạn được trên giao diện.
 *
 * Bắt đầu bằng đúng một giá trị, khớp với ràng buộc `email_templates_kind_check`
 * trong migration 20260909150000. Mỗi loại thư mới là một `alter` riêng có
 * người ký — không phải một chuỗi ai gõ cũng được.
 *
 * CỐ Ý CHƯA CÓ ở đây: `reviewer_invite` và `interview_round_invite`. Thân thư
 * của hai loại đó do builder trong `lib/email-core.ts` dựng và đang chạy thật
 * giữa đợt tuyển; chuyển chúng sang mẫu-thư-sửa-được là việc của lát sau, khi
 * không có đợt gửi nào đang dở.
 */
export const TEMPLATE_KINDS = ["general_announcement"] as const;

export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

export type TemplateAudience = "mentee" | "mentor" | "both";

export type TemplateStatus = "draft" | "approved" | "archived";

export type PlaceholderSpec = {
  /** Tên ô, đúng như khi gõ vào thư: `{{key}}`. */
  key: string;
  /** Nhãn tiếng Việt hiện trên nút chèn ô. */
  label: string;
  /**
   * Chỉ ảnh hưởng tới lời nhắc "thư chưa dùng ô này" lúc soạn.
   *
   * KHÔNG phải là "được phép để trống": một ô đã dùng trong thư mà không có
   * giá trị thì chặn cả bức thư đó, dù `required` là gì — xem `renderTemplate`.
   * Ngoại lệ duy nhất là ô mang `emptyAllowed`.
   */
  required: boolean;
  /**
   * Ô được phép rỗng: không có giá trị thì điền chuỗi rỗng và gộp khoảng trắng
   * thừa quanh nó, thay vì chặn bức thư (VAM00024).
   *
   * Chỉ dành cho ô mà "không có gì" là một câu trả lời đúng: mentee không có
   * xưng hô Anh/Chị, mentor chưa ghi giới tính thì gọi bằng tên là lịch sự hơn
   * đoán sai. Đừng đặt cờ này cho tên người nhận — thư "Chào ," vẫn phải bị chặn.
   */
  emptyAllowed?: boolean;
  /**
   * Ô điền ra một KHỐI nhiều dòng do máy chủ dựng (VAM00056: bảng recap của từng mentee gửi mentor).
   * Ở thân HTML, giá trị vẫn được escape như mọi ô, rồi mới đổi xuống dòng thành `<br />` và địa chỉ
   * http(s) thành link — nên một cái tên lạ vẫn tới hộp thư dưới dạng chữ, không thành thẻ.
   */
  multiline?: boolean;
  /** Giá trị mẫu, để xem trước thư trước khi có người nhận thật. */
  sample: string;
  /** Câu giải thích hiện dưới nút chèn ô. */
  hint: string;
};

export type TemplateSpec = {
  kind: TemplateKind;
  label: string;
  audience: TemplateAudience;
  purpose: string;
  placeholders: PlaceholderSpec[];
};

/**
 * Danh mục ô điền — DANH SÁCH ĐÓNG, và đó là điểm quan trọng nhất của file này.
 *
 * Không mở thẳng vào `raw_payload` của đơn đăng ký. Cho người soạn tự chọn bất
 * kỳ trường nào trong đơn nghe thì tiện, nhưng nghĩa là một cú bấm nhầm gửi số
 * điện thoại của bạn mentee này cho bạn mentee khác — và thư đã đi thì không
 * rút lại được. Mỗi ô ở đây là một quyết định có người chịu trách nhiệm.
 */
export const TEMPLATE_SPECS: Record<TemplateKind, TemplateSpec> = {
  general_announcement: {
    kind: "general_announcement",
    label: "Thông báo chung",
    audience: "both",
    purpose:
      "Thư thông báo do Core Team tự soạn, gửi hàng loạt cho mentor hoặc mentee của một mùa.",
    placeholders: [
      {
        key: "ten_nguoi_nhan",
        label: "Tên người nhận",
        required: true,
        sample: "Nguyễn Văn A",
        hint: "Họ tên đầy đủ đang lưu trong hệ thống."
      },
      {
        key: "mua",
        label: "Tên mùa",
        required: true,
        sample: "UEHM-S12",
        hint: "Mã mùa của lô gửi, ví dụ UEHM-S12."
      },
      {
        key: "vai_tro",
        label: "Vai trò",
        required: false,
        sample: "mentee",
        hint: "'mentor', 'mentee', 'ban tổ chức', 'người tham dự' hoặc 'khách mời' (email ngoài VAM), theo nhóm nhận thư."
      },
      {
        key: "ma_thanh_vien",
        label: "Mã thành viên",
        required: false,
        emptyAllowed: true,
        sample: "UEHR0012",
        hint: "Mã thành viên của Mentor/Mentee, ví dụ UEHR0012; chưa có mã mới thì dùng mã cũ. Người tham dự sự kiện có mã khi email đăng ký khớp đúng một hồ sơ có mã mới. Không có mã (BTC, khách ngoài chương trình, mentee rớt) thì để trống."
      },
      {
        key: "xung_ho",
        label: "Xưng hô (Anh/Chị)",
        required: false,
        emptyAllowed: true,
        sample: "Anh",
        hint: "Mentor: nam là 'Anh', nữ là 'Chị' theo hồ sơ. Danh sách tùy chỉnh: lấy thêm từ cột xưng hô của file Excel nếu có. Mentee, người nhận khác, hoặc mentor chưa ghi giới tính thì để trống và tự bỏ khoảng trắng thừa (\"Kính gửi {{xung_ho}} {{ten_nguoi_nhan}}\" thành \"Kính gửi Nguyễn Văn A\")."
      },
      {
        key: "so_recap",
        label: "Số recap trong khoảng",
        required: false,
        sample: "3",
        hint: "CHỈ dùng cho mail thông báo recap (nút Gửi Email ở trang Tất cả recap): số recap của mentee trong khoảng ngày đã chọn. Gửi bằng đường khác sẽ bị chặn."
      },
      {
        key: "tu_ngay",
        label: "Từ ngày (recap)",
        required: false,
        sample: "01/11/2026",
        hint: "CHỈ dùng cho mail thông báo recap: ngày bắt đầu của khoảng tính recap."
      },
      {
        key: "den_ngay",
        label: "Đến ngày (recap)",
        required: false,
        sample: "30/11/2026",
        hint: "CHỈ dùng cho mail thông báo recap: ngày kết thúc của khoảng tính recap."
      },
      {
        key: "tong_hop_recap",
        label: "Tổng hợp recap các mentee (cho mentor)",
        required: false,
        multiline: true,
        sample: "Nguyễn Văn B – 2 Recap\nNgày 05/12/2026: https://www.facebook.com/vidu/posts/1\nNgày 10/12/2026: https://www.facebook.com/vidu/posts/2\n\nTrần Thị C – 0 Recap",
        hint: "CHỈ dùng cho thư tổng hợp recap gửi Mentor (trang Gửi email thông báo recap): mỗi mentee đang được mentor hướng dẫn, số recap trong khoảng ngày, ngày đăng và link từng bài."
      },
      {
        key: "gioi_tinh",
        label: "Giới tính",
        required: false,
        sample: "Nữ",
        hint: "'Nam'/'Nữ' theo hồ sơ VAM; không có trong hồ sơ thì lấy cột giới tính của file Excel (Danh sách tùy chỉnh). Không suy đoán. Thiếu thì thư bị chặn — dùng {{gioi_tinh|}} để trống."
      },
      {
        key: "ten_to_chuc",
        label: "Tên tổ chức (từ file)",
        required: false,
        sample: "Công ty ABC",
        hint: "Lấy từ cột đã ánh xạ của file Excel ở Danh sách tùy chỉnh (VAM00057). Người không có dữ liệu thì thư bị chặn — đặt giá trị thay thế, ví dụ {{ten_to_chuc|Quý đơn vị}}."
      },
      {
        key: "ten_su_kien",
        label: "Tên Event (từ file)",
        required: false,
        sample: "VAM Career Day",
        hint: "Lấy từ cột đã ánh xạ của file Excel ở Danh sách tùy chỉnh (VAM00057). Người không có dữ liệu thì thư bị chặn — đặt giá trị thay thế, ví dụ {{ten_su_kien|sự kiện}}."
      },
      {
        key: "cot_them_1",
        label: "Cột thêm 1 (từ file)",
        required: false,
        sample: "Giá trị 1",
        hint: "Lấy từ cột đã ánh xạ của file Excel ở Danh sách tùy chỉnh (VAM00057). Người không có dữ liệu thì thư bị chặn — đặt giá trị thay thế, ví dụ {{cot_them_1|}}."
      },
      {
        key: "cot_them_2",
        label: "Cột thêm 2 (từ file)",
        required: false,
        sample: "Giá trị 2",
        hint: "Lấy từ cột đã ánh xạ của file Excel ở Danh sách tùy chỉnh (VAM00057). Người không có dữ liệu thì thư bị chặn — đặt giá trị thay thế, ví dụ {{cot_them_2|}}."
      },
      {
        key: "cot_them_3",
        label: "Cột thêm 3 (từ file)",
        required: false,
        sample: "Giá trị 3",
        hint: "Lấy từ cột đã ánh xạ của file Excel ở Danh sách tùy chỉnh (VAM00057). Người không có dữ liệu thì thư bị chặn — đặt giá trị thay thế, ví dụ {{cot_them_3|}}."
      }
    ]
  }
};

export const MAX_NAME_LENGTH = 120;
export const MAX_SUBJECT_LENGTH = 200;
export const MAX_BODY_LENGTH = 8_000;

// Ô có thể mang giá trị thay thế (VAM00057): `{{xung_ho|Anh/Chị}}`, hoặc `{{xung_ho|}}` = để trống.
// Phần sau `|` không chứa `{ } | < >` hay xuống dòng. Nhóm 1 vẫn là tên ô, nên mọi chỗ đọc ô cũ không đổi.
const PLACEHOLDER_PATTERN = /\{\{\s*([a-z0-9_]{1,40})\s*(?:\|[^{}|<>\r\n]{0,80})?\}\}/g;

/**
 * Mọi ô điền đoạn văn bản thực sự dùng, theo thứ tự xuất hiện lần đầu.
 *
 * Dùng `matchAll` chứ không phải vòng lặp `exec`: một regex mang cờ `g` giữ
 * `lastIndex` trên chính nó, nên hai chỗ cùng gọi một hằng số regex có thể
 * giẫm lên nhau. `matchAll` duyệt trên một bản sao, còn `PLACEHOLDER_PATTERN`
 * thì không bao giờ bị đụng tới — hết hẳn cả loại lỗi đó thay vì canh nó.
 */
export function extractPlaceholders(text: string): string[] {
  const found: string[] = [];
  // `Array.from` chứ không phải `for...of`: dự án biên dịch xuống ES5, nơi
  // duyệt thẳng một iterator cần bật `downlevelIteration` cho toàn bộ codebase.
  for (const match of Array.from(String(text ?? "").matchAll(PLACEHOLDER_PATTERN))) {
    if (!found.includes(match[1])) found.push(match[1]);
  }
  return found;
}

export type TemplateValidation =
  | { ok: true; name: string; subject: string; body: string; warnings: string[] }
  | { ok: false; message: string };

/**
 * Kiểm một mẫu thư người soạn vừa gõ.
 *
 * Ô lạ là LỖI chứ không phải cảnh báo: không gì điền được nó, nên nó sẽ sống
 * sót vào bức thư gửi đi. Ngược lại, một ô hợp lệ mà người soạn không dùng chỉ
 * là cảnh báo — viết thư ngắn hơn là quyền của họ.
 */
export function validateTemplate(input: {
  kind: TemplateKind;
  name?: unknown;
  subject?: unknown;
  body?: unknown;
}): TemplateValidation {
  const spec = TEMPLATE_SPECS[input.kind];
  if (!spec) return { ok: false, message: "Loại thư không hợp lệ." };

  const name = String(input.name ?? "").replace(/\s+/g, " ").trim();
  if (!name) return { ok: false, message: "Vui lòng đặt tên cho mẫu thư (chỉ Core Team thấy)." };
  if (name.length > MAX_NAME_LENGTH) {
    return { ok: false, message: `Tên mẫu thư không được dài quá ${MAX_NAME_LENGTH} ký tự.` };
  }

  // Xuống dòng trong tiêu đề bị một số máy chủ thư hiểu là ranh giới header.
  const subject = String(input.subject ?? "").replace(/[\r\n]+/g, " ").trim();
  if (!subject) return { ok: false, message: "Vui lòng nhập tiêu đề thư." };
  if (subject.length > MAX_SUBJECT_LENGTH) {
    return { ok: false, message: `Tiêu đề không được dài quá ${MAX_SUBJECT_LENGTH} ký tự.` };
  }

  const body = String(input.body ?? "").replace(/\r\n/g, "\n").trim();
  if (!body) return { ok: false, message: "Vui lòng nhập nội dung thư." };
  if (body.length > MAX_BODY_LENGTH) {
    return { ok: false, message: `Nội dung không được dài quá ${MAX_BODY_LENGTH} ký tự.` };
  }

  // Mẫu thư là VĂN BẢN THUẦN. Phần HTML do `lib/email-core.ts` dựng, và nó
  // escape mọi thứ đi qua nó.
  //
  // Cho phép gõ thẻ HTML vào đây nghĩa là mở một đường cho bất kỳ ai soạn được
  // thư chèn thẳng đánh dấu vào hộp thư hàng trăm người — một liên kết đội lốt
  // chữ khác, một khối ẩn. Chặn ở đây, lúc soạn, là chỗ báo lỗi còn đọc được;
  // chặn lúc gửi thì đã muộn.
  const tagged = [subject, body].find((text) => /[<>]/.test(text));
  if (tagged !== undefined) {
    return {
      ok: false,
      message:
        "Thư chỉ nhận văn bản thuần, không nhận thẻ HTML (dấu < và >). Định dạng do hệ thống tự dựng."
    };
  }

  const known = new Set(spec.placeholders.map((row) => row.key));
  const used = extractPlaceholders(`${subject}\n${body}`);
  const unknown = used.filter((key) => !known.has(key));
  if (unknown.length) {
    return {
      ok: false,
      message: `Thư đang dùng ô không có dữ liệu: ${unknown
        .map((key) => `{{${key}}}`)
        .join(", ")}. Vui lòng xoá hoặc thay bằng ô hợp lệ.`
    };
  }

  const warnings: string[] = [];
  for (const placeholder of spec.placeholders) {
    if (placeholder.required && !used.includes(placeholder.key)) {
      warnings.push(`Thư chưa dùng ô {{${placeholder.key}}} (${placeholder.label}).`);
    }
  }

  return { ok: true, name, subject, body, warnings };
}

const BLANKABLE_TOKEN = /([ \t]*)\{\{\s*([a-z0-9_]{1,40})\s*\}\}([ \t]*)/g;
const CLOSING_PUNCTUATION = /[,.;:!?)\]}”’…]/;
const OPENING_PUNCTUATION = /[(\[{“‘]/;

/**
 * Xoá các ô được phép rỗng mà người nhận này không có giá trị, cùng khoảng
 * trắng thừa quanh chúng (VAM00024).
 *
 * Chỉ thay chuỗi rỗng thì "Kính gửi {{xung_ho}} Nam" thành "Kính gửi  Nam" —
 * hai dấu cách — và "{{xung_ho}} Nam" đầu dòng thành " Nam". Nên một ô rỗng
 * nằm giữa hai chữ để lại đúng một dấu cách; ở đầu dòng, cuối dòng, sát dấu câu
 * đóng (",", ".", ")") hay ngay sau dấu mở ngoặc thì không để lại gì.
 *
 * Xử lý từng ô một và đọc lại chuỗi sau mỗi lần xoá: hai ô rỗng đứng cạnh nhau
 * ("{{xung_ho}} {{ma_thanh_vien}} Nam") thì ô sau phải thấy bối cảnh ô trước đã
 * để lại, không phải bối cảnh của chuỗi gốc.
 *
 * Ô không nằm trong `keys` — kể cả ô đã có giá trị — đi qua nguyên vẹn, nên một
 * mẫu thư không dùng ô nào được phép rỗng ra đúng từng byte như trước.
 */
function removeBlankPlaceholders(text: string, keys: Set<string>): string {
  if (!keys.size) return text;
  let out = text;
  for (;;) {
    const match = Array.from(out.matchAll(BLANKABLE_TOKEN)).find((row) => keys.has(row[2]));
    if (!match || match.index === undefined) return out;

    const start = match.index;
    const end = start + match[0].length;
    const before = start > 0 ? out[start - 1] : "";
    const after = end < out.length ? out[end] : "";
    const hadSpace = Boolean(match[1] || match[3]);
    const atEdge = !before || before === "\n" || before === "\r" || !after || after === "\n" || after === "\r";
    const glue =
      hadSpace && !atEdge && !CLOSING_PUNCTUATION.test(after) && !OPENING_PUNCTUATION.test(before) ? " " : "";

    out = `${out.slice(0, start)}${glue}${out.slice(end)}`;
  }
}

export type RenderResult =
  | { ok: true; subject: string; body: string }
  | { ok: false; missing: string[]; message: string };

/**
 * Điền một mẫu thư cho MỘT người nhận.
 *
 * Ô nào không có giá trị thì chặn cả bức thư đó — kể cả ô khai báo
 * `required: false`. Cờ đó chỉ nói "thư không bắt buộc phải dùng ô này"; đã
 * dùng rồi thì phải có gì để điền. Người nhận không bao giờ được thấy một chỗ
 * trống ở nơi lẽ ra là tên mình.
 *
 * Ngoại lệ: ô khai báo `emptyAllowed` (mã thành viên, xưng hô) rỗng thì được
 * xoá gọn cùng khoảng trắng thừa — xem `removeBlankPlaceholders`.
 *
 * Bức thư hỏng bị bỏ lại một mình: các thư khác trong cùng lô vẫn đi, và người
 * bị thiếu dữ liệu được báo theo tên ô để còn sửa.
 */
function renderTemplateCore(input: {
  kind: TemplateKind;
  subject: string;
  body: string;
  values: Record<string, string | number | null | undefined>;
}): RenderResult {
  const missing: string[] = [];

  const valueOf = (key: string) => {
    const value = input.values[key];
    return value === null || value === undefined ? "" : String(value).trim();
  };
  const blankKeys = new Set(
    (TEMPLATE_SPECS[input.kind]?.placeholders ?? [])
      .filter((placeholder) => placeholder.emptyAllowed && !valueOf(placeholder.key))
      .map((placeholder) => placeholder.key)
  );

  const fill = (text: string) =>
    removeBlankPlaceholders(String(text ?? ""), blankKeys).replace(PLACEHOLDER_PATTERN, (_match, key: string) => {
      const filled = valueOf(key);
      if (!filled) {
        if (!missing.includes(key)) missing.push(key);
        return "";
      }
      return filled;
    });

  const subject = fill(input.subject).replace(/\s+/g, " ").trim();
  const body = fill(input.body).trim();

  if (missing.length) {
    return {
      ok: false,
      missing,
      message: `Thiếu dữ liệu cho ô: ${missing.map((key) => `{{${key}}}`).join(", ")}.`
    };
  }

  return { ok: true, subject, body };
}

export function escapeHtmlValue(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Khối nhiều dòng ĐÃ escape → HTML: địa chỉ http(s) thành link, xuống dòng thành `<br />`. Chạy SAU escape,
 * nên trong chuỗi không còn `<`, `>` hay nháy thật nào để một link thoát khỏi thuộc tính href.
 */
function escapedBlockToHtml(escaped: string): string {
  return escaped
    .replace(/\r\n/g, "\n")
    .replace(/(https?:\/\/[^\s<]+)/g, (url) => `<a href="${url}" style="color:#16834c">${url}</a>`)
    .replace(/\n/g, "<br />");
}

export type RenderHtmlResult =
  | { ok: true; html: string }
  | { ok: false; missing: string[]; message: string };

/**
 * Điền ô cho thân thư HTML của mẫu soạn bằng trình thiết kế (VAM00038), cho MỘT người nhận.
 *
 * Cùng luật với `renderTemplate`: ô thiếu giá trị chặn cả bức thư, ô `emptyAllowed` rỗng thì xoá gọn.
 * Khác một điều, và là điều quan trọng nhất: GIÁ TRỊ ĐƯỢC ESCAPE HTML. HTML của mẫu đã được lọc ở máy
 * chủ trước khi tới đây; giá trị điền vào là dữ liệu người dùng tự khai (họ tên trong đơn), nên một
 * cái tên "<img src=x onerror=…>" phải tới hộp thư dưới dạng chữ, không phải dưới dạng thẻ. Escape cả
 * dấu nháy, nên ô nằm trong thuộc tính (href="https://…?ma={{ma_thanh_vien}}") cũng không thoát ra được.
 *
 * `html` phải là HTML đã lọc. Hàm này không lọc lại: nó thuần, chạy được cả trong trình duyệt (xem trước).
 */
function renderTemplateHtmlCore(input: {
  kind: TemplateKind;
  html: string;
  values: Record<string, string | number | null | undefined>;
}): RenderHtmlResult {
  const missing: string[] = [];
  const valueOf = (key: string) => {
    const value = input.values[key];
    return value === null || value === undefined ? "" : String(value).trim();
  };
  const blankKeys = new Set(
    (TEMPLATE_SPECS[input.kind]?.placeholders ?? [])
      .filter((placeholder) => placeholder.emptyAllowed && !valueOf(placeholder.key))
      .map((placeholder) => placeholder.key)
  );
  const blockKeys = new Set(
    (TEMPLATE_SPECS[input.kind]?.placeholders ?? []).filter((placeholder) => placeholder.multiline).map((placeholder) => placeholder.key)
  );

  const html = removeBlankPlaceholders(String(input.html ?? ""), blankKeys)
    .replace(PLACEHOLDER_PATTERN, (_match, key: string) => {
      const filled = valueOf(key);
      if (!filled) {
        if (!missing.includes(key)) missing.push(key);
        return "";
      }
      return blockKeys.has(key) ? escapedBlockToHtml(escapeHtmlValue(filled)) : escapeHtmlValue(filled);
    })
    .trim();

  if (missing.length) {
    return {
      ok: false,
      missing,
      message: `Thiếu dữ liệu cho ô: ${missing.map((key) => `{{${key}}}`).join(", ")}.`
    };
  }
  return { ok: true, html };
}

/** Giá trị mẫu, để xem trước một mẫu thư trước khi có người nhận thật. */
export function sampleValues(kind: TemplateKind): Record<string, string> {
  const values: Record<string, string> = {};
  for (const placeholder of TEMPLATE_SPECS[kind]?.placeholders ?? []) {
    values[placeholder.key] = placeholder.sample;
  }
  return values;
}

/** Dạng gõ vào thư của một ô — dùng chung cho nút chèn ô và cho phần trợ giúp. */
export function placeholderToken(key: string): string {
  return `{{${key}}}`;
}

export function isTemplateKind(value: unknown): value is TemplateKind {
  return typeof value === "string" && (TEMPLATE_KINDS as readonly string[]).includes(value);
}

export function isTemplateStatus(value: unknown): value is TemplateStatus {
  return value === "draft" || value === "approved" || value === "archived";
}

export const TEMPLATE_STATUS_LABELS: Record<TemplateStatus, string> = {
  draft: "Bản nháp",
  approved: "Đã duyệt",
  archived: "Đã lưu trữ"
};

// ─────────────────────────────────────────────────────────────────────────────
// Giá trị thay thế khi ô thiếu dữ liệu (VAM00057 đợt 1)
// ─────────────────────────────────────────────────────────────────────────────

/** Độ dài tối đa của giá trị thay thế trong `{{ô|giá trị thay thế}}`. */
export const MAX_FALLBACK_LENGTH = 80;

const FALLBACK_TOKEN = /\{\{\s*([a-z0-9_]{1,40})\s*\|([^{}|<>\r\n]{0,80})\}\}/g;
/** Ô giả, chỉ sống trong một lần điền: đánh dấu chỗ người soạn chọn "để trống". */
const BLANK_SENTINEL = "zz_vam_de_trong";

type MergeValues = Record<string, string | number | null | undefined>;

function hasValue(values: MergeValues, key: string): boolean {
  const value = values[key];
  return value !== null && value !== undefined && String(value).trim() !== "";
}

/**
 * Đổi các ô có giá trị thay thế thành dạng mà bộ điền cũ hiểu, cho MỘT người nhận.
 *
 * - Người nhận có dữ liệu cho ô: `{{ô|…}}` thành `{{ô}}` — điền như cũ.
 * - Không có, giá trị thay thế khác rỗng: thay bằng đúng chữ người soạn gõ. Không suy đoán gì thêm
 *   (giới tính, xưng hô… không có thì dùng chữ admin đặt, không tự đặt "Anh"/"Chị").
 * - Không có, giá trị thay thế rỗng (`{{ô|}}`): xoá ô cùng khoảng trắng thừa, như ô `emptyAllowed`.
 *   Riêng ô bắt buộc (tên người nhận, mùa) không được chọn để trống: giữ `{{ô}}` để thư bị chặn như cũ.
 *
 * Mẫu không dùng `|` đi qua nguyên vẹn từng byte, nên mọi thư đang có (kể cả thư Recap) không đổi.
 * Chữ thay thế nằm trong mẫu: ở thân HTML nó đã qua bộ lọc HTML cùng mẫu, và không chứa `<`, `>`.
 */
export function applyFallbacks(kind: TemplateKind, text: string, values: MergeValues): string {
  const source = String(text ?? "");
  if (!source.includes("|")) return source;
  const required = new Set((TEMPLATE_SPECS[kind]?.placeholders ?? []).filter((row) => row.required).map((row) => row.key));
  let blanked = false;
  const out = source.replace(FALLBACK_TOKEN, (_match, key: string, fallback: string) => {
    if (hasValue(values, key)) return `{{${key}}}`;
    const literal = fallback.trim();
    if (literal) return literal;
    if (required.has(key)) return `{{${key}}}`;
    blanked = true;
    return `{{${BLANK_SENTINEL}}}`;
  });
  return blanked ? removeBlankPlaceholders(out, new Set([BLANK_SENTINEL])) : out;
}

/** Các ô người soạn đã đặt giá trị thay thế (kể cả "để trống"), theo thứ tự xuất hiện. */
export function fallbackKeys(text: string): string[] {
  const found: string[] = [];
  for (const match of Array.from(String(text ?? "").matchAll(FALLBACK_TOKEN))) {
    if (!found.includes(match[1])) found.push(match[1]);
  }
  return found;
}

/**
 * Điền một mẫu thư cho MỘT người nhận. Giá trị thay thế (`{{ô|…}}`) xử lý trước, rồi đúng luật cũ:
 * ô thiếu dữ liệu mà không có giá trị thay thế thì chặn cả bức thư.
 */
export function renderTemplate(input: {
  kind: TemplateKind;
  subject: string;
  body: string;
  values: MergeValues;
}): RenderResult {
  return renderTemplateCore({
    ...input,
    subject: applyFallbacks(input.kind, input.subject, input.values),
    body: applyFallbacks(input.kind, input.body, input.values)
  });
}

/** Như `renderTemplate`, cho thân thư HTML của mẫu thiết kế (giá trị người nhận vẫn được escape). */
export function renderTemplateHtml(input: { kind: TemplateKind; html: string; values: MergeValues }): RenderHtmlResult {
  return renderTemplateHtmlCore({ ...input, html: applyFallbacks(input.kind, input.html, input.values) });
}
