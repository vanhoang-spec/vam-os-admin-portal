/**
 * VAM00050: lọc Cộng đồng VAM (/people) theo Mùa và trạng thái tham gia. Thuần, không I/O.
 *
 * Nguồn duy nhất là `person_season_memberships`: bảng mà nút "Chuyển sang Tham dự / Không tham dự"
 * trên hồ sơ ghi vào. Mùa và trạng thái đều lấy từ dữ liệu, không có danh sách viết sẵn; nhãn trạng thái
 * dùng đúng nhãn trên hồ sơ (`participationView`), trạng thái chưa có nhãn thì hiện nguyên mã.
 */
import { participationView } from "./membership-lifecycle";

export type MembershipRow = { person_id: string | null; season_id: string | null; role: string | null; status: string | null };
export type SeasonRow = { id: string; code: string | null; name?: string | null };
export type Option = { value: string; label: string; count: number };

const ROLE_LABELS: Record<string, string> = { mentor: "Mentor", mentee: "Mentee" };
const text = (value: unknown) => String(value ?? "").trim();
const key = (role: unknown, status: unknown) => `${text(role).toLowerCase()}:${text(status).toLowerCase()}`;

/** Mùa có ít nhất một thành viên, mới nhất trước. Giá trị là mã mùa (đọc được trên URL). */
export function seasonOptions(memberships: MembershipRow[], seasons: SeasonRow[]): Option[] {
  const people = new Map<string, Set<string>>();
  for (const row of memberships) {
    if (!row.season_id || !row.person_id) continue;
    if (!people.has(row.season_id)) people.set(row.season_id, new Set());
    people.get(row.season_id)!.add(row.person_id);
  }
  return seasons
    .filter((season) => text(season.code) && people.has(season.id))
    .map((season) => ({ value: text(season.code), label: text(season.name) || text(season.code), count: people.get(season.id)!.size }))
    .sort((a, b) => b.value.localeCompare(a.value));
}

/** Trạng thái mentor / mentee thật sự có trong mùa đã chọn. */
export function statusOptions(memberships: MembershipRow[], seasonId: string | null): Option[] {
  if (!seasonId) return [];
  const counts = new Map<string, Set<string>>();
  for (const row of memberships) {
    const role = text(row.role).toLowerCase();
    if (row.season_id !== seasonId || !ROLE_LABELS[role] || !text(row.status) || !row.person_id) continue;
    const k = key(role, row.status);
    if (!counts.has(k)) counts.set(k, new Set());
    counts.get(k)!.add(row.person_id);
  }
  return Array.from(counts.entries())
    .map(([value, ids]) => {
      const [role, status] = value.split(":");
      return { value, label: `${ROLE_LABELS[role]} · ${participationView(status).label}`, count: ids.size };
    })
    .sort((a, b) => a.value.localeCompare(b.value));
}

export type PeopleSeasonFilter = { seasonId: string | null; status: string };

/**
 * Không chọn mùa: giữ nguyên cả danh sách (kể cả người chưa thuộc mùa nào).
 * Chọn mùa: người có membership trong mùa đó; thêm trạng thái thì membership đó phải đúng vai trò + trạng thái.
 */
export function filterPeopleBySeason<T extends { id: string }>(people: T[], memberships: MembershipRow[], filter: PeopleSeasonFilter): T[] {
  if (!filter.seasonId) return people;
  const wanted = filter.status.toLowerCase();
  const keep = new Set<string>();
  for (const row of memberships) {
    if (row.season_id !== filter.seasonId || !row.person_id) continue;
    if (wanted && key(row.role, row.status) !== wanted) continue;
    keep.add(row.person_id);
  }
  return people.filter((person) => keep.has(String(person.id)));
}
