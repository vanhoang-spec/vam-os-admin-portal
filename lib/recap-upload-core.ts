/**
 * Upload recap hàng loạt bằng Excel (VAM00042) — phần thuần, không I/O.
 *
 * Máy chủ gọi CÙNG các hàm này ở bước xem trước và ở bước xác nhận ghi, trên chính byte file
 * đọc lại lần hai: thứ trình duyệt gửi kèm (lựa chọn giữ/bỏ từng dòng) chỉ được phép THU HẸP
 * tập dòng sẽ ghi, không bao giờ thêm dòng hay sửa giá trị.
 */
import { foldPersonName } from "@/lib/bulk-mail-core";

export const RECAP_UPLOAD_HEADERS = [
  "STT",
  "Thời gian đăng",
  "Mã code Mentee",
  "Hình thức mentoring",
  "Tên Mentor",
  "Tên Mentee",
  "Nội dung bài đăng",
  "Link Facebook"
] as const;

/** Trần số dòng một file: đủ cho một đợt quét cả mùa (~200 bài), đủ nhỏ để một lần insert. */
export const RECAP_UPLOAD_MAX_ROWS = 1000;

/** Tên ô file trong biểu mẫu tải lên (dùng chung giữa form và action). */
export const RECAP_FILE_FIELD = "recap_file";

type Field = "stt" | "postedAt" | "menteeCode" | "form" | "mentorName" | "menteeName" | "content" | "link";

const FIELD_BY_HEADER: Record<string, Field> = {
  stt: "stt",
  "thoi gian dang": "postedAt",
  "ma code mentee": "menteeCode",
  "hinh thuc mentoring": "form",
  "ten mentor": "mentorName",
  "ten mentee": "menteeName",
  "noi dung bai dang": "content",
  "link facebook": "link"
};

const foldHeader = (value: string) => foldPersonName(value.replace(/[-_.:*]+/g, " "));

export type RecapUploadRow = {
  excelRow: number;
  postedAt: string;
  menteeCode: string;
  form: string;
  mentorName: string;
  menteeName: string;
  content: string;
  link: string;
};

export type RecapTableParse = { ok: true; rows: RecapUploadRow[] } | { ok: false; message: string };

/** Bảng chữ của readRecapListXlsx (mỗi dòng `số dòng<TAB>ô A<TAB>ô B…`) → các dòng dữ liệu, giữ số dòng Excel. */
export function parseRecapUploadTable(table: unknown): RecapTableParse {
  const lines = String(table ?? "")
    .split("\n")
    .map((line) => {
      const [number, ...cells] = line.split("\t");
      return { row: Number(number) || 0, cells: cells.map((cell) => cell.trim()) };
    })
    .filter((line) => line.cells.some(Boolean));
  if (!lines.length) return { ok: false, message: "File không có dòng nào có dữ liệu ở sheet đầu tiên." };

  const columns = new Map<Field, number>();
  lines[0].cells.forEach((cell, index) => {
    const field = FIELD_BY_HEADER[foldHeader(cell)];
    if (field && !columns.has(field)) columns.set(field, index);
  });
  const missing = RECAP_UPLOAD_HEADERS.filter((header) => header !== "STT" && !columns.has(FIELD_BY_HEADER[foldHeader(header)]));
  if (missing.length) {
    return { ok: false, message: `Dòng tiêu đề thiếu cột: ${missing.join(", ")}. Tải file mẫu và giữ nguyên dòng tiêu đề.` };
  }
  const data = lines.slice(1);
  if (data.length > RECAP_UPLOAD_MAX_ROWS) {
    return { ok: false, message: `File có ${data.length} dòng dữ liệu — tối đa ${RECAP_UPLOAD_MAX_ROWS} dòng một file.` };
  }
  const cell = (cells: string[], field: Field) => {
    const index = columns.get(field);
    return index === undefined ? "" : cells[index] ?? "";
  };
  return {
    ok: true,
    rows: data.map((line) => ({
      excelRow: line.row,
      postedAt: cell(line.cells, "postedAt"),
      menteeCode: cell(line.cells, "menteeCode"),
      form: cell(line.cells, "form"),
      mentorName: cell(line.cells, "mentorName"),
      menteeName: cell(line.cells, "menteeName"),
      content: cell(line.cells, "content"),
      link: cell(line.cells, "link")
    }))
  };
}

function validYmd(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1) return null;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > last) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Ngày đăng (giờ VN) từ ô "Thời gian đăng" → `YYYY-MM-DD`, sai định dạng → null.
 *
 * - Ô ngày của Excel lưu số serial (số ngày từ 30/12/1899, phần lẻ là giờ). Serial là GIỜ ĐỒNG HỒ
 *   người gõ (giờ VN), không phải một mốc UTC, nên chỉ lấy phần nguyên — đổi qua Date theo múi giờ
 *   máy chủ (UTC trên Vercel) sẽ lệch ngày với bài đăng sau 17:00.
 * - Ô chữ: `dd/mm/yyyy` có thể kèm `hh:mm[:ss]`, hoặc `yyyy-mm-dd`. Không nhận `mm/dd/yyyy`:
 *   định dạng của sản phẩm là DD/MM/YYYY, và 03/04 đoán sai chiều thì không ai phát hiện.
 */
export function parseRecapPostedDate(value: unknown): string | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) {
    const serial = Math.floor(Number(text));
    // 36526 = 01/01/2000; một số nhỏ hơn gần như chắc là STT hay mã gõ nhầm cột.
    if (serial < 36526 || serial > 73050) return null;
    const date = new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000);
    return validYmd(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }
  const time = String.raw`(?:[ T]+\d{1,2}:\d{2}(?::\d{2})?)?`;
  const dmy = new RegExp(String.raw`^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})` + time + "$").exec(text);
  if (dmy) return validYmd(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));
  const ymd = new RegExp(String.raw`^(\d{4})-(\d{1,2})-(\d{1,2})` + time + "$").exec(text);
  if (ymd) return validYmd(Number(ymd[1]), Number(ymd[2]), Number(ymd[3]));
  return null;
}

const MEETING_TYPE_BY_FORM: Record<string, string> = {
  mentoring: "1on1_primary",
  "cross mentoring": "1on1_cross",
  crossmentoring: "1on1_cross",
  training: "group",
  khac: "unknown"
};

/** Hình thức mentoring → meeting_type. Không phân biệt hoa thường/dấu; giá trị lạ → null (dòng lỗi). */
export function recapFormToMeetingType(value: unknown): string | null {
  const folded = foldPersonName(String(value ?? "").replace(/[-_]+/g, " "));
  return MEETING_TYPE_BY_FORM[folded] ?? null;
}

const TRACKING_PARAMS = /^(__cft__.*|__tn__|mibextid|rdid|share_url|ref|refsrc|_rdr|sfnsn|paipv|eav|s|app)$/i;

/**
 * Khoá so trùng của một link Facebook: bỏ giao thức, www./m./web./mbasic., dấu `/` cuối, phần `#`
 * và tham số theo dõi; GIỮ các tham số định danh bài (story_fbid, id, fbid, v…). Không phải URL → null.
 */
export function facebookLinkKey(value: unknown): string | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  const host = url.hostname.toLowerCase().replace(/^(www|m|web|mbasic|mobile)\./, "");
  if (!/(^|\.)(facebook\.com|fb\.com|fb\.watch|fb\.me)$/.test(host)) return null;
  const params = Array.from(url.searchParams.entries())
    .filter(([key]) => !TRACKING_PARAMS.test(key))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, val]) => `${key}=${val}`);
  const path = url.pathname.replace(/\/+$/, "");
  return `${host}${path}${params.length ? `?${params.join("&")}` : ""}`;
}

export type UploadMatch = { id: string; mentorPersonId: string | null; menteePersonId: string | null; status: string | null };
export type UploadPerson = { id: string; fullName: string | null; memberCode: string | null };
export type ExistingRecap = {
  id: string;
  matchId: string | null;
  mentorPersonId: string | null;
  menteePersonId: string | null;
  meetingDate: string | null;
  postedDate: string | null;
  recapUrl: string | null;
};

export type RecapUploadContext = {
  matches: UploadMatch[];
  people: UploadPerson[];
  /** Mã cũ (mentee_profiles.mentee_code) → person_id. */
  legacyMenteeCodes: { code: string; personId: string }[];
  existingRecaps: ExistingRecap[];
};

export type DuplicateRef =
  | { kind: "file"; excelRow: number; reason: "link" | "pair_date"; link: string; postedDate: string | null }
  | { kind: "db"; recapId: string; reason: "link" | "pair_date"; link: string | null; date: string | null };

export type PreviewRow = {
  excelRow: number;
  menteeCode: string;
  mentorName: string;
  menteeName: string;
  link: string;
  postedDate: string | null;
  /** Lỗi → dòng tự loại, không bao giờ ghi. */
  errors: string[];
  /** Cảnh báo → vẫn ghi được, status needs_review. */
  warnings: string[];
  duplicates: DuplicateRef[];
  /** Gợi ý mặc định cho ô "giữ": dòng nghi trùng bài đã có → bỏ; trùng trong file → giữ dòng đầu. */
  defaultKeep: boolean;
  record: RecapRecord | null;
};

export type RecapRecord = {
  matchId: string;
  mentorPersonId: string | null;
  menteePersonId: string;
  postedDate: string;
  meetingType: string;
  link: string;
  content: string;
  status: "submitted" | "needs_review";
};

export type RecapUploadPreview = {
  total: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  rows: PreviewRow[];
};

const normCode = (value: unknown) => String(value ?? "").trim().toUpperCase();
const sameName = (a: unknown, b: unknown) => foldPersonName(a) === foldPersonName(b);
const clip = (value: string, max = 60) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

/** Xét từng dòng: lỗi, cảnh báo, nghi trùng (với bài đã có và trong nội bộ file). */
export function evaluateRecapUpload(rows: RecapUploadRow[], context: RecapUploadContext): RecapUploadPreview {
  const peopleById = new Map(context.people.map((person) => [person.id, person]));
  const personIdsByCode = new Map<string, Set<string>>();
  const addCode = (code: unknown, personId: string) => {
    const key = normCode(code);
    if (!key) return;
    const set = personIdsByCode.get(key) ?? new Set<string>();
    set.add(personId);
    personIdsByCode.set(key, set);
  };
  for (const person of context.people) addCode(person.memberCode, person.id);
  for (const legacy of context.legacyMenteeCodes) addCode(legacy.code, legacy.personId);

  const matchesByMentee = new Map<string, UploadMatch[]>();
  for (const match of context.matches) {
    if (!match.menteePersonId) continue;
    matchesByMentee.set(match.menteePersonId, [...(matchesByMentee.get(match.menteePersonId) ?? []), match]);
  }

  const evaluated: PreviewRow[] = rows.map((row) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const postedDate = parseRecapPostedDate(row.postedAt);
    if (!row.postedAt) errors.push("Thiếu Thời gian đăng");
    else if (!postedDate) errors.push(`Thời gian đăng “${clip(row.postedAt)}” sai định dạng (cần dd/mm/yyyy hoặc ô ngày của Excel)`);
    const meetingType = recapFormToMeetingType(row.form);
    if (!row.form) errors.push("Thiếu Hình thức mentoring");
    else if (!meetingType) errors.push(`Hình thức “${clip(row.form)}” không hợp lệ (Mentoring, Cross-mentoring, Training, Khác)`);
    if (!row.content) errors.push("Thiếu Nội dung bài đăng");
    const linkKey = facebookLinkKey(row.link);
    if (!row.link) errors.push("Thiếu Link Facebook");
    else if (!linkKey) errors.push(`Link Facebook “${clip(row.link)}” không phải link Facebook hợp lệ`);

    let match: UploadMatch | null = null;
    let menteePersonId: string | null = null;
    if (!row.menteeCode) errors.push("Thiếu Mã code Mentee");
    else {
      const ids = Array.from(personIdsByCode.get(normCode(row.menteeCode)) ?? []);
      const all = ids.flatMap((id) => matchesByMentee.get(id) ?? []);
      // Cặp đang hoạt động được ưu tiên; cặp đã kết thúc chỉ dùng khi mentee không còn cặp nào khác.
      const active = all.filter((item) => item.status === "active");
      const candidates = active.length ? active : all;
      if (!ids.length) errors.push(`Mã mentee “${clip(row.menteeCode)}” không có trong hệ thống`);
      else if (!candidates.length) errors.push(`Mã mentee “${clip(row.menteeCode)}” không có cặp nào trong mùa đang chọn`);
      else if (candidates.length === 1) match = candidates[0];
      else {
        // Một mentee có nhiều cặp trong mùa (vd cặp chính + cross): tên mentor trong file chọn cặp.
        const byName = candidates.filter((item) => sameName(peopleById.get(item.mentorPersonId ?? "")?.fullName, row.mentorName));
        if (byName.length === 1) match = byName[0];
        else errors.push(`Mã mentee “${clip(row.menteeCode)}” có ${candidates.length} cặp trong mùa; Tên Mentor không chỉ ra đúng một cặp`);
      }
      if (match) menteePersonId = match.menteePersonId;
    }

    if (match) {
      const mentor = peopleById.get(match.mentorPersonId ?? "");
      const mentee = peopleById.get(menteePersonId ?? "");
      if (row.mentorName && mentor?.fullName && !sameName(mentor.fullName, row.mentorName)) {
        warnings.push(`Tên Mentor trong file “${clip(row.mentorName)}” khác mentor của cặp “${mentor.fullName}”`);
      }
      if (row.menteeName && mentee?.fullName && !sameName(mentee.fullName, row.menteeName)) {
        warnings.push(`Tên Mentee trong file “${clip(row.menteeName)}” khác hồ sơ “${mentee.fullName}”`);
      }
    }

    const record: RecapRecord | null =
      !errors.length && match && menteePersonId && postedDate && meetingType && linkKey
        ? {
            matchId: match.id,
            mentorPersonId: match.mentorPersonId,
            menteePersonId,
            postedDate,
            meetingType,
            link: row.link.trim(),
            content: row.content,
            status: warnings.length ? "needs_review" : "submitted"
          }
        : null;

    return {
      excelRow: row.excelRow,
      menteeCode: row.menteeCode,
      mentorName: row.mentorName,
      menteeName: row.menteeName,
      link: row.link,
      postedDate,
      errors,
      warnings,
      duplicates: [],
      defaultKeep: true,
      record
    };
  });

  // Nghi trùng: cùng link, HOẶC cùng cặp và cùng ngày. Không dựa vào mã mentee hay tháng —
  // một cặp đăng nhiều bài trong tháng là bình thường.
  const pairKey = (mentorId: string | null, menteeId: string | null) => `${mentorId ?? ""}|${menteeId ?? ""}`;
  const valid = evaluated.filter((row) => row.record);
  for (const row of valid) {
    const record = row.record!;
    const key = facebookLinkKey(record.link);
    for (const existing of context.existingRecaps) {
      const sameLink = key !== null && facebookLinkKey(existing.recapUrl) === key;
      const samePair =
        (existing.matchId === record.matchId || pairKey(existing.mentorPersonId, existing.menteePersonId) === pairKey(record.mentorPersonId, record.menteePersonId)) &&
        (existing.postedDate === record.postedDate || existing.meetingDate === record.postedDate);
      if (sameLink || samePair) {
        row.duplicates.push({
          kind: "db",
          recapId: existing.id,
          reason: sameLink ? "link" : "pair_date",
          link: existing.recapUrl,
          date: existing.postedDate ?? existing.meetingDate
        });
      }
    }
    for (const other of valid) {
      if (other === row) continue;
      const otherRecord = other.record!;
      const sameLink = key !== null && facebookLinkKey(otherRecord.link) === key;
      const samePair = otherRecord.matchId === record.matchId && otherRecord.postedDate === record.postedDate;
      if (sameLink || samePair) {
        row.duplicates.push({ kind: "file", excelRow: other.excelRow, reason: sameLink ? "link" : "pair_date", link: otherRecord.link, postedDate: otherRecord.postedDate });
      }
    }
    const firstInFile = row.duplicates.every((dup) => dup.kind !== "file" || dup.excelRow > row.excelRow);
    row.defaultKeep = !row.duplicates.some((dup) => dup.kind === "db") && firstInFile;
  }

  const validCount = valid.length;
  return {
    total: evaluated.length,
    validCount,
    invalidCount: evaluated.length - validCount,
    duplicateCount: valid.filter((row) => row.duplicates.length).length,
    rows: evaluated
  };
}

/** Một lựa chọn "giữ" từ trình duyệt: số dòng Excel + id các bài đã có mà người dùng đã thấy lúc giữ. */
export type KeepDecision = { excelRow: number; acknowledgedRecapIds: string[] };

/** `12:id1,id2` — mỗi ô hidden một dòng được giữ. Chuỗi hỏng bị bỏ qua (nghĩa là "không giữ"). */
export function parseKeepDecisions(values: unknown[]): KeepDecision[] {
  const out: KeepDecision[] = [];
  for (const value of values) {
    const match = /^(\d{1,7}):([A-Za-z0-9,_-]*)$/.exec(String(value ?? "").trim());
    if (!match) continue;
    out.push({ excelRow: Number(match[1]), acknowledgedRecapIds: match[2].split(",").filter(Boolean) });
  }
  return out;
}

export function keepDecisionValue(row: PreviewRow): string {
  const ids = row.duplicates.flatMap((dup) => (dup.kind === "db" ? [dup.recapId] : []));
  return `${row.excelRow}:${ids.join(",")}`;
}

/**
 * Chọn các dòng sẽ ghi từ bản xem trước MÁY CHỦ vừa tính lại.
 *
 * - Dòng lỗi: không bao giờ.
 * - Dòng không nghi trùng: luôn ghi (không cần lựa chọn từ trình duyệt).
 * - Dòng nghi trùng: chỉ khi người dùng chọn giữ, VÀ mọi bài đã có đang trùng với nó đều nằm trong
 *   danh sách người dùng đã thấy lúc chọn. Bấm xác nhận lần hai: bài vừa ghi ở lần một là bài
 *   trùng MỚI chưa ai thấy, nên dòng đó bị bỏ — không ghi trùng ngoài ý người dùng.
 */
export function selectRowsToInsert(preview: RecapUploadPreview, decisions: KeepDecision[]): { insert: PreviewRow[]; skipped: PreviewRow[] } {
  const byRow = new Map(decisions.map((decision) => [decision.excelRow, new Set(decision.acknowledgedRecapIds)]));
  const insert: PreviewRow[] = [];
  const skipped: PreviewRow[] = [];
  for (const row of preview.rows) {
    if (!row.record) continue;
    if (!row.duplicates.length) {
      insert.push(row);
      continue;
    }
    const acknowledged = byRow.get(row.excelRow);
    const dbIds = row.duplicates.flatMap((dup) => (dup.kind === "db" ? [dup.recapId] : []));
    if (acknowledged && dbIds.every((id) => acknowledged.has(id))) insert.push(row);
    else skipped.push(row);
  }
  return { insert, skipped };
}

/** Dấu vân tay của bảng chữ (FNV-1a 32 bit): file đổi giữa lúc xem trước và lúc xác nhận → xem lại. */
export function recapTableFingerprint(table: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < table.length; i++) {
    hash ^= table.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${hash.toString(16)}-${table.length}`;
}

/** Dòng ví dụ của file mẫu — dữ liệu giả. */
export const RECAP_UPLOAD_SAMPLE_ROW = [
  1,
  "15/11/2026 20:30",
  "VAM-MẪU-001",
  "Mentoring",
  "Nguyễn Văn Mentor",
  "Trần Thị Mentee",
  "Buổi gặp đầu tiên: trao đổi mục tiêu học kỳ…",
  "https://www.facebook.com/groups/vidu/posts/123456789"
];
