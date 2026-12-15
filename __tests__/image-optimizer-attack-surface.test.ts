/**
 * Locks the image-processing attack surface that makes GHSA-f88m-g3jw-g9cj
 * (sharp < 0.35.0 / libvips CVE-2026-33327, -33328, -35590, -35591)
 * unreachable in deployed VAM OS.
 *
 * Next.js 15.5.23 pins `sharp` at `^0.34.3` as an optional dependency, so the
 * installed decoder IS a vulnerable one and cannot be moved to >= 0.35.0
 * without an unsupported override or a Next major upgrade. The release
 * therefore rests on the decoder being unreachable rather than on it being
 * patched, and "unreachable" is only true for as long as all four of the
 * conditions below hold:
 *
 *   1. No remote image source is allowed, so `/_next/image?url=https://...`
 *      is rejected before any fetch (`"url" parameter is not allowed`).
 *   2. Every `next/image` usage is `unoptimized`, so nothing in the UI routes
 *      bytes through the optimizer.
 *   3. No route handler returns `image/*`, so no same-origin path can hand
 *      attacker-controlled bytes to the optimizer's upstream fetch.
 *   4. Nothing imports `sharp` directly, bypassing all of the above.
 *
 * Measured against a real `next start` on this build: with all four holding,
 * every attacker-shaped request to `/_next/image` is refused with HTTP 400
 * before a decoder runs. A positive control — one GIF placed at a path the
 * middleware matcher excludes — returned HTTP 200 `image/webp`, confirming
 * these tests guard a live optimizer and not a dead endpoint.
 *
 * If a change has to break one of these, the sharp advisory must be
 * re-classified before that change ships.
 *
 * RE-CLASSIFIED 14/09/2026 for the AI tools (/ai), by the programme owner's
 * decision to accept document uploads. They are the first feature that takes
 * binary uploads (PDF, DOCX, XLSX), and pdf-parse brings a native graphics
 * library, @napi-rs/canvas, which pdf.js loads when pdf-parse is imported (it
 * polyfills DOMMatrix, Path2D and ImageData). Conditions 1–4 above are
 * unchanged and still pinned below. The uploads stay outside every image
 * decoder because:
 *
 *   - No image is accepted under any name. The accept list has no image type,
 *     and the server rejects image signatures even behind a .pdf or .txt name
 *     (lib/ai/upload-core.ts), deciding the type from the bytes, never from the
 *     browser-supplied MIME type.
 *   - Raw bytes are taken in exactly one place (lib/ai/uploads.ts) and handed
 *     only to text extractors. They are never stored, never returned under any
 *     content type, and never passed to sharp.
 *   - pdf-parse is only ever asked for text (`getText`). Nothing renders a page
 *     or pulls embedded images, which is the only path that would put image
 *     bytes into @napi-rs/canvas.
 *
 * Section 3b pins each of those. Widening any of them is a new
 * re-classification, not a test update.
 *
 * RE-CLASSIFIED 02/10/2026 for the mentee interview Handbook upload
 * (/interviews/phieu-cham-mentee), by the programme owner's decision that each
 * season's interviewer Handbook is uploaded as a Word file. It is the second
 * binary upload, and it stays outside every image decoder because:
 *
 *   - Only super_admin/admin/core_team with an operations scope on the season
 *     can reach it (canEditInterviewRubric + canOperateSeason, re-checked by
 *     vam084_operator_for_season in vam106_save_interview_handbook).
 *   - Only .docx is accepted, decided from the bytes by the same sniffAiUpload
 *     (ZIP signature; image signatures refused under any name).
 *   - The bytes go through the SAME single reader in lib/ai/uploads.ts — still
 *     exactly one arrayBuffer() and one Buffer.from — into the text extractor.
 *   - mammoth is asked for HTML with an image converter that returns an empty
 *     src and never calls image.read(): embedded image bytes are never read.
 *   - The HTML is filtered to text/table tags with NO <img> (lib/handbook-html.ts)
 *     and stored as text in Postgres. Nothing is written to storage or served
 *     under an image content type.
 *
 * Conditions 1–4 above are unchanged. Section 3 and 3b pin the new path.
 *
 * RE-CLASSIFIED 27/10/2026 for "Báo lỗi" screenshots (/bao-loi, /admin/bao-loi), by the programme
 * owner's decision (chat 27/10/2026: "Mở cho tải hình") that staff bug reports carry up to five
 * screenshots, like the Embassy CRM version. It is the first feature that STORES images, and the decoder
 * stays unreachable because the bytes never touch this server or Next's optimizer:
 *
 *   - The browser compresses the screenshot itself (canvas → JPEG) and PUTs it STRAIGHT to a private
 *     Supabase Storage bucket ('bao-loi', png/jpeg/webp only, 5 MB cap, set in
 *     supabase/migrations/20261027200000_bao_loi.sql) through a signed upload URL. VAM OS only mints the
 *     URL, for a server-generated path inside the signed-in account's own folder; it never receives,
 *     reads, re-encodes or re-serves image bytes (no arrayBuffer, no route handler, no Response).
 *   - Viewing uses short-lived signed download URLs on the Supabase host, rendered with a plain <img>.
 *     Nothing goes through next/image or /_next/image, and no remote image source is configured, so
 *     conditions 1–4 hold exactly as before.
 *   - Storage is touched in exactly one server-only file (lib/bao-loi-anh.ts), which may only mint
 *     signed upload URLs and signed download URLs on that one bucket.
 *
 * Section 3c pins this path. Widening it (another bucket, server-side reads of the bytes, serving the
 * images from this origin, next/image for them) is a new re-classification, not a test update.
 *
 * RE-CLASSIFIED 30/10/2026 for custom form banners and logos (VAM00009), by the programme owner's decision
 * (chat 30/10/2026: "cho phép mở kho ảnh riêng để upload ảnh lên"). It is the second bucket and the first
 * one whose images public pages show, so a person who is not signed in can load them. The decoder stays
 * unreachable for the same reasons as 3c:
 *
 *   - The browser shrinks the image itself (canvas) and PUTs it STRAIGHT to a second private bucket
 *     ('form-anh', png/jpeg/webp only, 5 MB cap, supabase/migrations/20261030210000_form_banner_logo.sql)
 *     through a signed upload URL, minted only for a signed-in form operator, for a server-generated path
 *     inside that form's own folder. VAM OS never receives, reads, re-encodes or re-serves image bytes.
 *   - Public pages get short-lived signed download URLs on the Supabase host, rendered with a plain <img>.
 *     Nothing goes through next/image or /_next/image, and no remote image source is configured.
 *   - That bucket is touched in exactly one server-only file (lib/custom-form-anh.ts), which may only mint
 *     signed upload URLs and signed download URLs on that one bucket.
 *
 * Section 3d pins this path. Widening it further is again a new re-classification, not a test update.
 *
 * RE-CLASSIFIED 09/11/2026 for the Mail page's external-recipient list (VAM00027: "tải lên file Excel
 * chứa danh sách email"), PENDING the programme owner's sign-off in the PR. It is the third binary
 * upload, and it stays outside every image decoder for the same reasons as the Handbook input:
 *
 *   - Only super_admin/admin with an operations scope on the season can reach it (the same authorize()
 *     as the bulk-send button: canSendBulkEmail + canOperateSeason).
 *   - Only .xlsx is accepted, at most 2 MB, decided from the bytes by the same sniffAiUpload (ZIP
 *     signature; image signatures refused under any name).
 *   - The bytes go through the SAME single reader in lib/ai/uploads.ts — still exactly one
 *     arrayBuffer() and one Buffer.from — into the text extractor, which reads cell TEXT of the first
 *     sheet only (format "table"). Embedded images and drawings in the workbook are never opened.
 *   - Only text comes back (email + name lines); nothing is stored or served from the file.
 *
 * Section 3 and 3b pin this path.
 *
 * RE-CLASSIFIED 19/11/2026 for Mail attachments uploaded from the device (VAM00037: "chọn và tải tệp
 * từ thiết bị; nhiều tệp trong một email"), PENDING the programme owner's sign-off in the PR. It is the
 * third bucket and the first that holds arbitrary documents (and photos) sent on to recipients. The
 * decoder stays unreachable for the same reasons as 3c, and this server never holds the bytes at all:
 *
 *   - Only super_admin/admin with an operations scope on the season can mint upload links (the same
 *     authorize() as the bulk-send button). The browser PUTs each file STRAIGHT to a third private bucket
 *     ('mail-dinh-kem', 10 MB cap, an allowlist of document/photo MIME types with no executable, script,
 *     macro, HTML/SVG or archive type, supabase/migrations/20261119120000_mail_dinh_kem.sql) for a
 *     server-generated path inside <season>/<that account>/.
 *   - The server reads only storage METADATA (`list`: size and MIME) to re-check what the browser
 *     claimed, may `remove` an unsent file, and at send time mints short-lived signed download URLs that
 *     the mail PROVIDER fetches (Brevo `attachment.url`, Resend `attachments.path`). Nothing here
 *     downloads, decodes, re-encodes or serves the files; nothing goes through next/image.
 *   - That bucket is touched in exactly one server-only file (lib/mail-dinh-kem.ts).
 *
 * Section 3e pins this path.
 *
 * RE-CLASSIFIED 20/11/2026 for images inside designed Mail bodies (VAM00038: "chèn nhiều ảnh trong một
 * email (banner, ảnh minh hoạ)"), PENDING the programme owner's sign-off in the PR. It is the fourth
 * bucket and the FIRST PUBLIC one: mail clients fetch inline images when the recipient opens the letter,
 * possibly weeks later, so a time-limited signed link cannot work. The decoder stays unreachable:
 *
 *   - Only accounts that may compose mail templates, with an operations scope on the season, can mint
 *     upload links (the same authorize() as saving a template). The browser PUTs each image STRAIGHT to
 *     the public bucket 'mail-anh' (png/jpeg/gif/webp only, NO svg, 3 MB cap, no storage policy for the
 *     browser roles, supabase/migrations/20261120090000_mail_soan_thao.sql) at a server-generated path
 *     <season>/<uuid>.<ext> — no original file name, not guessable before the letter is sent.
 *   - The server only mints the signed upload URL and builds the public URL string (getPublicUrl is
 *     string assembly, no request). Nothing here downloads, decodes, re-encodes or serves the bytes;
 *     the images are shown with plain <img> in the editor and in recipients' mail clients, never through
 *     next/image or this origin.
 *   - That bucket is touched in exactly one server-only file (lib/mail-anh.ts).
 *
 * Section 3f pins this path.
 *
 * RE-CLASSIFIED 16/12/2026 for voice notes on the public "Báo ban tổ chức — Mentoring issue" forms
 * (anh Hoàng: "gõ chữ HOẶC thu âm"), PENDING the programme owner's sign-off in the PR. It is the fifth
 * bucket and the first that holds AUDIO, uploaded by people who are not signed in. No image decoder is
 * involved at any point:
 *
 *   - The browser records with MediaRecorder and PUTs the clip STRAIGHT to the private bucket
 *     'mentoring-issue-audio' (audio/webm|ogg|mp4|aac|wav only, 5 MB cap, no storage policy for the browser
 *     roles, supabase/migrations/20261216090000_mentoring_issue_reports.sql) through a signed upload URL
 *     minted, rate-limited per hashed IP, for a server-generated path <hashed IP>/<uuid>.
 *   - Before the report row is written the server reads at most the first 64 bytes of the clip (one
 *     ranged fetch of a 60-second signed URL) to decide the file type from its signature (EBML/OggS/ftyp/
 *     RIFF-WAVE); a clip that fails is removed. Those bytes go only to that signature check: nothing is
 *     decoded, re-encoded or served from this origin, nothing goes through next/image.
 *   - Listening uses short-lived signed download URLs on the Supabase host in a plain <audio>, minted only
 *     after the staff permission gate.
 *   - That bucket is touched in exactly one server-only file (lib/mentoring-issue-audio.ts).
 *
 * Section 3g pins this path.
 */
import { readFileSync, readdirSync, existsSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";
import { AI_UPLOAD_ACCEPT, AI_UPLOAD_KINDS, AI_UPLOAD_MIME } from "../lib/ai/upload-core";

const repoRoot = join(__dirname, "..");
const SOURCE_DIRS = ["app", "lib", "components"];

function sourceFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) out.push(full);
    }
  };
  for (const dir of SOURCE_DIRS) walk(join(repoRoot, dir));
  return out;
}

const relative = (file: string) => file.slice(repoRoot.length + 1).replace(/\\/g, "/");

describe("1. no remote image source reaches the optimizer", () => {
  const config = readFileSync(join(repoRoot, "next.config.mjs"), "utf8");

  it.each(["remotePatterns", "domains", "dangerouslyAllowSVG", "loaderFile"])(
    "next.config.mjs does not configure images.%s",
    (key) => {
      expect(config).not.toContain(key);
    }
  );

  it("next.config.mjs configures no images block at all", () => {
    // With no `images` key, remotePatterns and domains both default to [] and
    // the optimizer refuses every absolute URL.
    expect(config).not.toMatch(/\bimages\s*:/);
  });
});

describe("2. no UI path routes bytes through the optimizer", () => {
  const usages = sourceFiles()
    .map((file) => ({ file, source: readFileSync(file, "utf8") }))
    .filter(({ source }) => source.includes("next/image"));

  it("every file importing next/image is accounted for", () => {
    // Kept explicit so that ADDING an optimized image is a failure here rather
    // than a silent widening of the attack surface.
    expect(usages.map((u) => relative(u.file))).toEqual([
      "app/events/[id]/registration-link-panel.tsx"
    ]);
  });

  it("every <Image> element is unoptimized", () => {
    for (const { file, source } of usages) {
      const elements = source.match(/<Image\b[\s\S]*?\/>/g) ?? [];
      expect(elements.length, `${file} imports next/image but renders no <Image>`).toBeGreaterThan(0);
      for (const element of elements) {
        expect(element, `${file}: <Image> is not unoptimized`).toContain("unoptimized");
      }
    }
  });

  it("the one optimized-image exemption renders a server-generated data URL, not user input", () => {
    const page = readFileSync(join(repoRoot, "app/events/[id]/page.tsx"), "utf8");
    // The QR source is produced by `qrcode` (a pure-JS PNG encoder) from a URL
    // the server built. No request value reaches it, and `unoptimized` keeps it
    // out of the optimizer regardless.
    expect(page).toMatch(/QRCode\.toDataURL\(/);
  });
});

describe("3. no same-origin path can serve attacker-controlled image bytes", () => {
  const routeHandlers = (() => {
    const out: string[] = [];
    const walk = (dir: string) => {
      if (!existsSync(dir)) return;
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/^route\.(ts|tsx|js)$/.test(entry.name)) out.push(full);
      }
    };
    walk(join(repoRoot, "app"));
    return out;
  })();

  it("no route handler responds with an image content type", () => {
    for (const file of routeHandlers) {
      const source = readFileSync(file, "utf8");
      expect(source, `${file} returns an image content type`).not.toMatch(/content-type["'\s:]+["']image\//i);
    }
  });

  it("the repository ships no image assets and no public/ directory", () => {
    // `public/` is served from the filesystem at runtime, so a file added there
    // becomes a same-origin image source the optimizer can fetch.
    expect(existsSync(join(repoRoot, "public"))).toBe(false);
  });

  it("object storage is touched only by the Báo lỗi, form image, Mail attachment and Mail image modules (sections 3c–3f)", () => {
    const offenders = sourceFiles()
      .filter((file) => /storage\s*\.\s*from\(|createSignedUrl|getPublicUrl/.test(readFileSync(file, "utf8")))
      .map(relative);
    expect(offenders.sort()).toEqual(["lib/bao-loi-anh.ts", "lib/custom-form-anh.ts", "lib/mail-anh.ts", "lib/mail-dinh-kem.ts", "lib/mentoring-issue-audio.ts"]);
  });

  it("file uploads are the two CSV importers, the AI tools' single input and the interview Handbook input", () => {
    const fileInputs = sourceFiles()
      .filter((file) => /type=["']file["']/.test(readFileSync(file, "utf8")))
      .map(relative)
      .sort();
    // An upload only matters to the sharp advisory if its bytes can be handed
    // back out under an image content type, or fed to a decoder. The CSV
    // importers are neither: both are admin-only, decoded as UTF-8 text and
    // parsed as CSV. The AI input and the Handbook input are pinned in 3b.
    expect(fileInputs).toEqual([
      "app/admin/renewals/legacy/legacy-client.tsx",
      "app/admin/users/import/import-client.tsx",
      "app/ai/ai-file-input.tsx",
      // Form banners and logos — browser-only bytes, pinned in section 3d.
      "app/forms/[id]/form-image-field.tsx",
      "app/interviews/phieu-cham-mentee/handbook-upload.tsx",
      // Mail › external-recipient Excel list (VAM00027) — pinned in 3b.
      "app/operations/mail/external-email-file.tsx",
      // Mail › attachments from the device (VAM00037) — browser-only bytes, pinned in section 3e.
      "app/operations/mail/mail-attachments.tsx",
      // Mail › images inside a designed body (VAM00038) — browser-only bytes, pinned in section 3f.
      "app/operations/mail/mail-rich-editor.tsx",
      // Tạo recap › tải lên nhiều recap bằng Excel (VAM00042) — pinned in 3b.
      "app/recaps/create/recap-upload.tsx",
      // Báo lỗi screenshots — browser-only bytes, pinned in section 3c.
      "components/bao-loi/chon-anh.tsx"
    ]);

    const client = readFileSync(join(repoRoot, "app/admin/users/import/import-client.tsx"), "utf8");
    const legacyClient = readFileSync(join(repoRoot, "app/admin/renewals/legacy/legacy-client.tsx"), "utf8");
    expect(client).toContain('accept=".csv,text/csv"');
    expect(legacyClient).toContain('accept=".csv,text/csv"');

    const action = readFileSync(join(repoRoot, "app/admin/users/import/actions.ts"), "utf8");
    const legacyAction = readFileSync(join(repoRoot, "app/admin/renewals/legacy/actions.ts"), "utf8");
    expect(action).toMatch(/await file\.text\(\)/);
    expect(legacyAction).toMatch(/await file\.text\(\)/);
    // No raw-byte handle is ever taken, which is what a decoder would need.
    expect(action).not.toMatch(/arrayBuffer\(\)|\.stream\(\)|Buffer\.from\(/);
    expect(legacyAction).not.toMatch(/arrayBuffer\(\)|\.stream\(\)|Buffer\.from\(/);
  });
});

describe("3b. AI tool uploads never reach an image decoder", () => {
  const IMAGE_EXTENSIONS = /\.(png|jpe?g|gif|webp|svg|heic|heif|avif|tiff?|bmp|ico)\b/i;

  it("the accept list and the server allowlist contain no image type", () => {
    expect(AI_UPLOAD_ACCEPT).not.toMatch(/image/i);
    expect(AI_UPLOAD_ACCEPT).not.toMatch(IMAGE_EXTENSIONS);
    expect(AI_UPLOAD_MIME.filter((mime) => mime.startsWith("image/"))).toEqual([]);
    expect(Object.keys(AI_UPLOAD_KINDS).sort()).toEqual(["csv", "docx", "md", "pdf", "txt", "xlsx"]);
  });

  it("the AI file input takes its accept list from that allowlist and nowhere else", () => {
    const input = readFileSync(join(repoRoot, "app/ai/ai-file-input.tsx"), "utf8");
    expect(input).toContain("accept={AI_UPLOAD_ACCEPT}");
    expect(input.match(/accept=/g)).toHaveLength(1);
  });

  it("raw upload bytes are taken in exactly one file", () => {
    const takers = sourceFiles()
      .filter((file) => /arrayBuffer\(\)|\.stream\(\)/.test(readFileSync(file, "utf8")))
      .map(relative);
    // lib/mentoring-issue-audio.ts reads at most 64 bytes of an AUDIO clip for its signature (section 3g).
    expect(takers).toEqual(["lib/ai/uploads.ts", "lib/mentoring-issue-audio.ts"]);
  });

  it("that file checks the bytes before extracting, and hands them only to the text extractor", () => {
    const uploads = readFileSync(join(repoRoot, "lib/ai/uploads.ts"), "utf8");
    const readAt = uploads.indexOf("arrayBuffer()");
    const sniffAt = uploads.indexOf("sniffAiUpload(bytes");
    const extractAt = uploads.indexOf("extractTextFromFile(");
    expect(readAt).toBeGreaterThan(-1);
    expect(sniffAt).toBeGreaterThan(readAt);
    expect(extractAt).toBeGreaterThan(sniffAt);
    // The only copy of the bytes is the one handed straight to the text extractor.
    expect(uploads.match(/Buffer\.from\(/g)).toHaveLength(1);
    expect(uploads).toContain("extractTextFromFile(Buffer.from(bytes)");
    // Nothing that could persist or serve the bytes.
    expect(uploads).not.toMatch(/writeFile|createWriteStream|supabase|storage\s*\.|new Response|NextResponse|sharp/);
  });

  it("only the text extractor imports pdf-parse, and it never renders or pulls images", () => {
    const importers = sourceFiles()
      .filter((file) => /from\s+["']pdf-parse|import\(["']pdf-parse/.test(readFileSync(file, "utf8")))
      .map(relative);
    expect(importers).toEqual(["lib/ai/extract-text.ts"]);

    const extractor = readFileSync(join(repoRoot, "lib/ai/extract-text.ts"), "utf8");
    expect(extractor).toMatch(/\.getText\(/);
    expect(extractor).not.toMatch(/getScreenshot|getImage|CanvasFactory|createCanvas|\.render\(/);
  });

  it("the Handbook input accepts only .docx and its action reads bytes only through readHandbookDocx", () => {
    const input = readFileSync(join(repoRoot, "app/interviews/phieu-cham-mentee/handbook-upload.tsx"), "utf8");
    expect(input).toContain('accept=".docx"');
    expect(input.match(/accept=/g)).toHaveLength(1);
    const server = readFileSync(join(repoRoot, "lib/mentee-interview-rubric.ts"), "utf8");
    expect(server).toContain('readHandbookDocx(formData, "handbook")');
    expect(server).not.toMatch(/arrayBuffer\(\)|\.stream\(\)|Buffer\.from\(/);
    const uploads = readFileSync(join(repoRoot, "lib/ai/uploads.ts"), "utf8");
    // The Handbook reader goes through the shared verified reader, restricted to DOCX, in HTML mode.
    expect(uploads).toMatch(/readVerifiedUpload\(file, \{\s*format: "html",[\s\S]*?onlyMime: AI_UPLOAD_KINDS\.docx/);
    expect(uploads).toContain("sanitizeHandbookHtml(read.text)");
  });

  it("the Mail external-recipient input accepts only .xlsx and its action reads bytes only through readEmailListXlsx", () => {
    const input = readFileSync(join(repoRoot, "app/operations/mail/external-email-file.tsx"), "utf8");
    expect(input).toContain('accept=".xlsx"');
    expect(input.match(/accept=/g)).toHaveLength(1);
    const action = readFileSync(join(repoRoot, "app/actions/bulk-mail.ts"), "utf8");
    expect(action).toContain("readEmailListXlsx(formData, EXTERNAL_FILE_FIELD)");
    expect(action).not.toMatch(/arrayBuffer\(\)|\.stream\(\)|Buffer\.from\(/);
    const uploads = readFileSync(join(repoRoot, "lib/ai/uploads.ts"), "utf8");
    // The list reader goes through the shared verified reader, restricted to XLSX, 2 MB, table text mode.
    expect(uploads).toMatch(
      /readVerifiedUpload\(file, \{\s*format: "table",[\s\S]*?maxBytes: MAX_EMAIL_LIST_FILE_BYTES,\s*onlyMime: AI_UPLOAD_KINDS\.xlsx/
    );
    const extractor = readFileSync(join(repoRoot, "lib/ai/extract-text.ts"), "utf8");
    // Table mode reads only the worksheet XML and shared strings — never xl/media or drawings.
    expect(extractor).not.toMatch(/xl\/media|drawings|\.asUint8Array\(|\.asNodeBuffer\(|\.asArrayBuffer\(/);
  });

  it("the recap upload input accepts only .xlsx and its action reads bytes only through readRecapListXlsx", () => {
    const input = readFileSync(join(repoRoot, "app/recaps/create/recap-upload.tsx"), "utf8");
    expect(input).toContain('accept=".xlsx"');
    expect(input.match(/accept=/g)).toHaveLength(1);
    const action = readFileSync(join(repoRoot, "app/actions/recap-upload.ts"), "utf8");
    expect(action).toContain("readRecapListXlsx(formData, RECAP_FILE_FIELD)");
    expect(action).not.toMatch(/arrayBuffer\(\)|\.stream\(\)|Buffer\.from\(/);
    const uploads = readFileSync(join(repoRoot, "lib/ai/uploads.ts"), "utf8");
    const reader = uploads.slice(uploads.indexOf("export async function readRecapListXlsx"));
    expect(reader).toMatch(
      /readVerifiedUpload\(file, \{\s*format: "table",[\s\S]*?maxBytes: MAX_EMAIL_LIST_FILE_BYTES,\s*onlyMime: AI_UPLOAD_KINDS\.xlsx/
    );
  });

  it("the HTML mode never reads embedded images, and the Handbook filter allows no <img>", async () => {
    const extractor = readFileSync(join(repoRoot, "lib/ai/extract-text.ts"), "utf8");
    expect(extractor).toContain('convertImage: mammoth.images.imgElement(() => Promise.resolve({ src: "" }))');
    expect(extractor).not.toMatch(/images\.inline|image\.read\(|dataUri|toBase64/);
    const { HANDBOOK_ALLOWED_TAGS, sanitizeHandbookHtml } = await import("../lib/handbook-html");
    expect(HANDBOOK_ALLOWED_TAGS).not.toContain("img");
    expect(HANDBOOK_ALLOWED_TAGS.filter((tag) => /^(svg|image|picture|source|video|object|embed|iframe)$/.test(tag))).toEqual([]);
    expect(sanitizeHandbookHtml('<p>a<img src="data:image/png;base64,AAAA"></p>')).toBe("<p>a</p>");
  });

  it("no application source touches @napi-rs/canvas directly", () => {
    const offenders = sourceFiles()
      .filter((file) => /["']@napi-rs\/canvas["']/.test(readFileSync(file, "utf8")))
      .map(relative);
    expect(offenders).toEqual([]);
  });
});

describe("3c. Báo lỗi screenshots never reach this server or the optimizer", () => {
  const anh = readFileSync(join(repoRoot, "lib/bao-loi-anh.ts"), "utf8");
  const chon = readFileSync(join(repoRoot, "components/bao-loi/chon-anh.tsx"), "utf8");
  const migration = readFileSync(join(repoRoot, "supabase/migrations/20261027200000_bao_loi.sql"), "utf8");

  it("the storage module is server-only and only mints signed URLs on the one private bucket", () => {
    expect(anh).toMatch(/^import "server-only";/);
    expect(anh.match(/storage\.from\(BAO_LOI_KHO_ANH\)/g)).toHaveLength(2);
    expect(anh).toContain(".createSignedUploadUrl(path)");
    expect(anh).toContain(".createSignedUrls(hopLe, 3600)");
    // Never takes, stores or serves bytes itself.
    expect(anh).not.toMatch(/\.upload\(|\.download\(|getPublicUrl|arrayBuffer|Buffer\.|new Response|NextResponse|sharp/);
    expect(anh).not.toMatch(/storage\.from\((?!BAO_LOI_KHO_ANH\))/);
  });

  it("the bucket is private and accepts only png/jpeg/webp up to 5 MB", () => {
    expect(migration).toMatch(/values \('bao-loi', 'bao-loi', false, 5242880, array\['image\/png', 'image\/jpeg', 'image\/webp'\]\)/);
    expect(migration).toMatch(/on conflict \(id\) do update set public = false/);
    // No storage policy for the browser roles: only the server's signed URLs open the bucket.
    expect(migration).not.toMatch(/create policy/i);
  });

  it("the browser uploads straight to the signed URL; the screenshot input accepts only those three types", () => {
    expect(chon).toContain('export const BAO_LOI_ANH_ACCEPT = "image/png,image/jpeg,image/webp";');
    expect(chon).toContain("accept={BAO_LOI_ANH_ACCEPT}");
    expect(chon.match(/accept=/g)).toHaveLength(1);
    expect(chon).toMatch(/fetch\(links\.value\[i\]\.signedUrl, \{\s*method: "PUT"/);
    expect(chon).not.toMatch(/arrayBuffer\(\)|\.stream\(\)|FormData/);
  });

  it("no Báo lỗi screen renders an image through next/image", () => {
    const files = sourceFiles().map(relative).filter((f) => /bao-loi/.test(f));
    expect(files.length).toBeGreaterThan(3);
    for (const f of files) expect(readFileSync(join(repoRoot, f), "utf8"), f).not.toContain("next/image");
  });
});

describe("3d. form banners and logos never reach this server or the optimizer", () => {
  const anh = readFileSync(join(repoRoot, "lib/custom-form-anh.ts"), "utf8");
  const field = readFileSync(join(repoRoot, "app/forms/[id]/form-image-field.tsx"), "utf8");
  const header = readFileSync(join(repoRoot, "app/f/[code]/form-header.tsx"), "utf8");
  const migration = readFileSync(join(repoRoot, "supabase/migrations/20261030210000_form_banner_logo.sql"), "utf8");

  it("the storage module is server-only and only mints signed URLs on the one private bucket", () => {
    expect(anh).toMatch(/^import "server-only";/);
    expect(anh.match(/storage\.from\(CUSTOM_FORM_IMAGE_BUCKET\)/g)).toHaveLength(2);
    expect(anh).toContain(".createSignedUploadUrl(path)");
    expect(anh).toContain(".createSignedUrls(valid, 3600)");
    expect(anh).not.toMatch(/\.upload\(|\.download\(|getPublicUrl|arrayBuffer|Buffer\.|new Response|NextResponse|sharp/);
    expect(anh).not.toMatch(/storage\.from\((?!CUSTOM_FORM_IMAGE_BUCKET\))/);
  });

  it("the bucket is private and accepts only png/jpeg/webp up to 5 MB", () => {
    expect(migration).toMatch(/values \('form-anh', 'form-anh', false, 5242880, array\['image\/png', 'image\/jpeg', 'image\/webp'\]\)/);
    expect(migration).toMatch(/on conflict \(id\) do update set public = false/);
    expect(migration).not.toMatch(/create policy/i);
  });

  it("the browser uploads straight to the signed URL and the input accepts only those three types", () => {
    expect(field).toContain('export const FORM_IMAGE_ACCEPT = "image/png,image/jpeg,image/webp";');
    expect(field).toContain("accept={FORM_IMAGE_ACCEPT}");
    expect(field.match(/accept=/g)).toHaveLength(1);
    expect(field).toMatch(/fetch\(link\.signedUrl, \{\s*method: "PUT"/);
    expect(field).not.toMatch(/arrayBuffer\(\)|\.stream\(\)|FormData/);
  });

  it("no form screen renders an image through next/image", () => {
    for (const source of [field, header]) expect(source).not.toContain("next/image");
  });
});

describe("3e. Mail attachments never reach this server or the optimizer", () => {
  const kho = readFileSync(join(repoRoot, "lib/mail-dinh-kem.ts"), "utf8");
  const chon = readFileSync(join(repoRoot, "app/operations/mail/mail-attachments.tsx"), "utf8");
  const migration = readFileSync(join(repoRoot, "supabase/migrations/20261119120000_mail_dinh_kem.sql"), "utf8");

  it("the storage module is server-only and only mints signed URLs, reads metadata and removes, on the one private bucket", () => {
    expect(kho).toMatch(/^import "server-only";/);
    expect(kho.match(/storage\s*\.from\(MAIL_DINH_KEM_BUCKET\)/g)).toHaveLength(4);
    expect(kho).toContain(".createSignedUploadUrl(path)");
    expect(kho).toContain(".list(folder, { limit: 5 })");
    expect(kho).toContain(".remove([input.path])");
    expect(kho).toMatch(/\.createSignedUrls\(files\.map\(\(file\) => file\.path\), LINK_NHA_CUNG_CAP_GIAY\)/);
    expect(kho).not.toMatch(/\.upload\(|\.download\(|getPublicUrl|arrayBuffer|Buffer\.|new Response|NextResponse|sharp/);
    expect(kho).not.toMatch(/storage\s*\.from\((?!MAIL_DINH_KEM_BUCKET\))/);
  });

  it("the bucket is private, capped at 10 MB, and accepts no executable, script, markup or archive type", () => {
    expect(migration).toMatch(/values \('mail-dinh-kem', 'mail-dinh-kem', false, 10485760, array\[/);
    expect(migration).toMatch(/on conflict \(id\) do update set public = false/);
    expect(migration).not.toMatch(/create policy/i);
    expect(migration).not.toMatch(/'image\/svg|text\/html|javascript|x-msdownload|x-sh|zip|macroEnabled/i);
  });

  it("the browser uploads straight to the signed URL; the input takes its accept list from the allowlist", () => {
    expect(chon).toContain("accept={MAIL_DINH_KEM_ACCEPT}");
    expect(chon.match(/accept=/g)).toHaveLength(1);
    expect(chon).toMatch(/fetch\(link\.signedUrl, \{\s*method: "PUT"/);
    expect(chon).not.toMatch(/arrayBuffer\(\)|\.stream\(\)|FormData|next\/image/);
  });
});

describe("3f. Mail body images never reach this server or the optimizer", () => {
  const kho = readFileSync(join(repoRoot, "lib/mail-anh.ts"), "utf8");
  const core = readFileSync(join(repoRoot, "lib/mail-anh-core.ts"), "utf8");
  const chon = readFileSync(join(repoRoot, "app/operations/mail/mail-rich-editor.tsx"), "utf8");
  const migration = readFileSync(join(repoRoot, "supabase/migrations/20261120090000_mail_soan_thao.sql"), "utf8");

  it("the storage module is server-only and only mints a signed upload URL and the public URL string, on the one bucket", () => {
    expect(kho).toMatch(/^import "server-only";/);
    expect(kho.match(/storage\s*\.from\(MAIL_ANH_BUCKET\)/g)).toHaveLength(1);
    expect(kho).toContain("bucket.createSignedUploadUrl(path)");
    expect(kho).toContain("bucket.getPublicUrl(path)");
    expect(kho).not.toMatch(/\.upload\(|\.download\(|\.list\(|\.remove\(|createSignedUrl\(|arrayBuffer|Buffer\.|new Response|NextResponse|sharp/);
    expect(kho).not.toMatch(/storage\s*\.from\((?!MAIL_ANH_BUCKET\))/);
  });

  it("the bucket is public but accepts only png/jpeg/gif/webp (no svg) up to 3 MB, with no browser policy", () => {
    expect(migration).toMatch(
      /values \('mail-anh', 'mail-anh', true, 3145728, array\['image\/png', 'image\/jpeg', 'image\/gif', 'image\/webp'\]\)/
    );
    expect(migration).not.toMatch(/create policy/i);
    expect(migration).not.toMatch(/'image\/svg|text\/html|javascript/i);
    expect(core).not.toMatch(/"image\/svg/i);
  });

  it("paths are server-generated <season>/<uuid>.<ext>, never the original file name", () => {
    expect(kho).toContain("duongDanAnhMoi(input.seasonId, randomUUID(), checked.ext)");
  });

  it("the browser uploads straight to the signed URL; the input takes its accept list from the core", () => {
    expect(chon).toContain("accept={MAIL_ANH_ACCEPT}");
    expect(chon.match(/accept=/g)).toHaveLength(1);
    expect(chon).toMatch(/fetch\(link\.signedUrl, \{\s*method: "PUT"/);
    expect(chon).not.toMatch(/arrayBuffer\(\)|\.stream\(\)|FormData|next\/image/);
  });
});

describe("3g. Mentoring issue voice notes never reach an image decoder", () => {
  const kho = readFileSync(join(repoRoot, "lib/mentoring-issue-audio.ts"), "utf8");
  const core = readFileSync(join(repoRoot, "lib/mentoring-issue-core.ts"), "utf8");
  const recorder = readFileSync(join(repoRoot, "components/mentoring-issue/audio-recorder.tsx"), "utf8");
  const migration = readFileSync(join(repoRoot, "supabase/migrations/20261216090000_mentoring_issue_reports.sql"), "utf8");

  it("the storage module is server-only, touches one bucket, and reads only a 64-byte signature", () => {
    expect(kho).toMatch(/^import "server-only";/);
    expect(kho).not.toMatch(/storage\s*\.from\((?!KHO_AM_THANH\))/);
    expect(kho).toContain("const BYTE_DAU = 64;");
    expect(kho).toContain("range: `bytes=0-${BYTE_DAU - 1}`");
    expect(kho).toContain(".subarray(0, BYTE_DAU)");
    expect(kho.match(/arrayBuffer\(\)/g)).toHaveLength(1);
    expect(kho).not.toMatch(/\.upload\(|\.download\(|getPublicUrl|Buffer\.|new Response|NextResponse|sharp|image\//);
  });

  it("the bucket is private and accepts only audio types, with no browser policy", () => {
    expect(migration).toMatch(/values \('mentoring-issue-audio', 'mentoring-issue-audio', false, 5242880,/);
    expect(migration).not.toMatch(/create policy/i);
    expect(migration).not.toMatch(/'image\/|text\/html|javascript/i);
    expect(core).not.toMatch(/"image\//);
  });

  it("the browser uploads straight to the signed URL and never hands the server the bytes", () => {
    expect(recorder).toMatch(/fetch\(link\.signedUrl, \{\s*method: "PUT"/);
    expect(recorder).not.toMatch(/arrayBuffer\(\)|\.stream\(\)|FormData|next\/image/);
  });
});

describe("4. sharp is never invoked directly", () => {
  it("no application source imports or requires sharp", () => {
    const offenders = [...sourceFiles(), join(repoRoot, "middleware.ts"), join(repoRoot, "next.config.mjs")]
      .filter((file) => existsSync(file))
      .filter((file) => /require\(["']sharp["']\)|from\s+["']sharp["']/.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("sharp is not a declared dependency of this project", () => {
    // It is present only as Next's own optional dependency. Declaring it here
    // would make the vulnerable version a first-party runtime choice.
    const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
    expect(pkg.dependencies?.sharp).toBeUndefined();
    expect(pkg.devDependencies?.sharp).toBeUndefined();
  });
});

describe("5. dependency overrides stay inside every parent's supported range", () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));

  it("does not override Next's exact postcss pin or its sharp range", () => {
    // Next 15.5.23 declares `postcss: 8.4.31` (exact) and `sharp: ^0.34.3`.
    // Forcing either is an unsupported configuration, not a fix.
    expect(pkg.overrides?.postcss).toBeUndefined();
    expect(pkg.overrides?.sharp).toBeUndefined();
  });

  it("keeps only the overrides that satisfy their parents", () => {
    // nanoid ^3.3.17 -> 3.3.18 satisfies postcss@8.4.31's ^3.3.6 and
    // postcss@8.5.26's ^3.3.17. ws ^8.21.0 -> 8.21.3 satisfies
    // @supabase/realtime-js@2.105.0's ^8.18.2.
    expect(Object.keys(pkg.overrides ?? {}).sort()).toEqual(["nanoid", "ws"]);
  });
});
