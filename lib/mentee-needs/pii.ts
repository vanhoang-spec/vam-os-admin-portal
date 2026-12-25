/**
 * Lọc thông tin định danh trước khi gửi AI. Phần thuần.
 *
 * Recap là bài đăng tự do: đo ngày 24/12/2026, hơn 90 % recap Mùa 12 chứa nguyên họ tên mentee
 * trong bài. Vì vậy lọc theo mẫu (email, SĐT, MSSV) là không đủ, phải lọc theo danh bạ `people`.
 */

export type Scrubber = (text: string, ownNames?: (string | null | undefined)[]) => string;

const TAG = "[tên]";
// tsconfig target es5 không cho cờ `u` trong regex viết thẳng, nên dựng bằng constructor.
const MARKS = new RegExp("\\p{M}", "gu");
const NOT_AFTER_LETTER = "(?<![\\p{L}\\p{N}])";
const NOT_BEFORE_LETTER = "(?![\\p{L}\\p{N}])";
const HONORIFIC = new RegExp(
  `${NOT_AFTER_LETTER}([Aa]nh|[Cc]hị|[Bb]ạn|[Ee]m|[Cc]ô|[Tt]hầy|[Mm]entor|[Mm]entee|MENTOR|MENTEE|[Mm]r|[Mm]s|[Mm]rs)([.:]?\\s+)\\p{Lu}\\p{L}*(?:\\s+\\p{Lu}\\p{L}*){0,4}`,
  "gu"
);

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function tokens(name: string): string[] {
  return name.normalize("NFC").match(new RegExp("[\\p{L}\\p{N}]+", "gu")) ?? [];
}

function stripMarks(s: string): string {
  return s.normalize("NFD").replace(MARKS, "").replace(/đ/g, "d").replace(/Đ/g, "D");
}

function namePattern(parts: string[]): string {
  return parts.map(escapeRegex).join("\\s+");
}

/** Email, link, SĐT, MSSV, thẻ # và @ (thẻ hay chứa tên mentor viết liền). */
export function scrubPatterns(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
    .replace(/https?:\/\/\S+|www\.\S+|\b(?:facebook|fb|linkedin|zalo|instagram)\.(?:com|me)\S*/gi, "[link]")
    .replace(/\\?[#@][^\s#@]+/g, " ")
    .replace(/(?:\+?84|\b0)(?:[\s.()-]{0,2}\d){8,10}\b/g, "[sđt]")
    .replace(/\b[A-Za-z]{0,3}\d{7,13}\b/g, "[số]");
}

/** Danh bạ có vài nghìn tên: tra bảng theo cụm từ, vì một regex nối mọi tên chạy quá chậm trên mỗi recap. */
function replaceDirectoryNames(input: string, long: Set<string>, short: Set<string>, maxWords: number): string {
  const words: { start: number; end: number; raw: string; plain: string }[] = [];
  const re = new RegExp("[\\p{L}\\p{N}]+", "gu");
  for (let m = re.exec(input); m; m = re.exec(input)) {
    words.push({ start: m.index, end: m.index + m[0].length, raw: m[0], plain: stripMarks(m[0]).toLowerCase() });
  }
  let out = "";
  let last = 0;
  for (let i = 0; i < words.length; ) {
    let hit = 0;
    for (let n = Math.min(maxWords, words.length - i); n >= 2 && !hit; n--) {
      const span = words.slice(i, i + n);
      if (long.has(span.map((w) => w.plain).join(" ")) || short.has(span.map((w) => w.raw).join(" "))) hit = n;
    }
    if (hit) {
      out += input.slice(last, words[i].start) + TAG;
      last = words[i + hit - 1].end;
      i += hit;
    } else i += 1;
  }
  return out + input.slice(last);
}

/**
 * Dựng bộ lọc từ danh bạ. Tên ≥ 3 chữ so không kể hoa thường và dấu (người ta gõ thiếu dấu, "Hòa" / "Hoà");
 * tên 2 chữ chỉ lọc khi viết hoa, kẻo xoá nhầm từ thường ("thành công", "minh bạch").
 */
export function buildScrubber(directory: string[]): Scrubber {
  const long = new Set<string>();
  const short = new Set<string>();
  let maxWords = 2;
  for (const name of directory) {
    const parts = tokens(name);
    maxWords = Math.max(maxWords, parts.length);
    if (parts.length >= 3) {
      long.add(stripMarks(parts.join(" ")).toLowerCase());
    } else if (parts.length === 2) short.add(parts.join(" "));
  }

  return (text, ownNames = []) => {
    let out = replaceDirectoryNames(scrubPatterns(text.normalize("NFC")), long, short, Math.min(maxWords, 8));
    // Người có mặt trong chính bản ghi: lọc cả tên đệm + tên và tên gọi riêng (viết hoa).
    const own = ownNames.map((name) => tokens(name ?? "")).filter((parts) => parts.length > 0);
    out = replaceDirectoryNames(out, new Set(own.map((p) => stripMarks(p.join(" ")).toLowerCase())), new Set(), 8);
    for (const parts of own) {
      for (const p of [parts, parts.map(stripMarks)]) {
        const given = p.slice(-1);
        const lastTwo = p.slice(-2);
        for (const part of [lastTwo, given]) {
          const cased = part.map((x) => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase());
          const upper = part.map((x) => x.toUpperCase());
          out = out.replace(new RegExp(`${NOT_AFTER_LETTER}(?:${namePattern(cased)}|${namePattern(upper)})${NOT_BEFORE_LETTER}`, "gu"), TAG);
        }
      }
    }
    return out.replace(HONORIFIC, `$1$2${TAG}`).replace(/\s+/g, " ").trim();
  };
}
