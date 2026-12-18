// Type-only imports: Node's test runner loads this file directly and cannot resolve "./works".
import type {
  Attachment,
  Work,
  WorkContent,
  WorkList,
  WorkSection,
} from "./works";

// The generated page groups files under these headings. Plan and media are required for review,
// except for district staff, the owner's own website, and research or Best Practice works.
export const sectionKeys = ["PLAN", "MEDIA", "STUDENT", "EVIDENCE"];
export const lockedSections = ["PLAN", "MEDIA"];

export function sectionList(
  sections?: WorkSection[],
  locked: string[] = lockedSections,
): WorkSection[] {
  const seen = new Set<string>();
  const list: WorkSection[] = [];
  for (const section of sections || []) {
    if (!section || !sectionKeys.includes(section.category) || seen.has(section.category))
      continue;
    seen.add(section.category);
    list.push({
      category: section.category,
      title: String(section.title || "").slice(0, 120),
      hidden: section.hidden === true && !locked.includes(section.category),
    });
  }
  for (const key of sectionKeys)
    if (!seen.has(key)) list.push({ category: key, title: "", hidden: false });
  return list;
}

export function moveSection(
  sections: WorkSection[] | undefined,
  category: string,
  delta: number,
  locked: string[] = lockedSections,
  shown: string[] = sectionKeys,
) {
  const list = sectionList(sections, locked);
  // Headings that the form leaves out are stepped over.
  const peers = list.filter((section) => shown.includes(section.category));
  const place = peers.findIndex((section) => section.category === category);
  const next = peers[place + delta];
  if (place < 0 || !next) return list;
  const from = list.indexOf(peers[place]);
  const to = list.indexOf(next);
  [list[from], list[to]] = [list[to], list[from]];
  return list;
}

// Moves an item past its neighbour in the same section; other sections keep their positions.
export function moveAttachment(
  attachments: Attachment[],
  id: string,
  delta: number,
) {
  const from = attachments.findIndex((item) => item.id === id);
  if (from < 0) return attachments;
  const peers = attachments
    .map((item, index) => (item.category === attachments[from].category ? index : -1))
    .filter((index) => index >= 0);
  const to = peers[peers.indexOf(from) + delta];
  if (to === undefined) return attachments;
  const next = attachments.slice();
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function pageSections(
  content: WorkContent,
  includeHidden: boolean,
  labels: Record<string, string>,
  locked: string[] = lockedSections,
) {
  return sectionList(content.sections, locked)
    .filter((section) => includeHidden || !section.hidden)
    .map((section) => ({
      ...section,
      label: section.title.trim() || labels[section.category] || section.category,
      items: content.attachments.filter(
        (item) => item.category === section.category,
      ),
    }))
    .filter((section) => section.items.length > 0);
}

// Photos next to each other share one gallery; every other item keeps its own viewer.
export function viewerGroups(
  items: Attachment[],
  isImage: (item: Attachment) => boolean,
) {
  const groups: { gallery: boolean; items: Attachment[] }[] = [];
  for (const item of items) {
    const gallery = isImage(item);
    const last = groups[groups.length - 1];
    if (gallery && last?.gallery) last.items.push(item);
    else groups.push({ gallery, items: [item] });
  }
  return groups;
}

export const gradeLevels = Array.from(
  { length: 6 },
  (_, index) => `มัธยมศึกษาปีที่ ${index + 1}`,
);
export function normalizeGrade(value: string) {
  const match = String(value || "")
    .replace(/\s/g, "")
    .match(/^(?:ม\.?|m\.?|(?:ชั้น)?มัธยมศึกษาปีที่)([1-6])$/i);
  return match ? `มัธยมศึกษาปีที่ ${match[1]}` : "";
}
// Codes of themes and colors must match DETWIL_WORK_THEMES and DETWIL_WORK_COLORS in WorkService.gs.
export const workThemes = [
  { code: "bright", name: "สีสันสร้างสรรค์", about: "หลายสี แต่ละหัวข้อมีสีของตัวเอง" },
  { code: "classic", name: "เรียบง่ายเป็นทางการ", about: "โทนสีเดียวทั้งหน้า ดูสุภาพ" },
  { code: "editorial", name: "บันทึกการเรียนรู้", about: "เหมือนสมุดบันทึก รูปเป็นกรอบโพลารอยด์" },
] as const;
// cover: the three stops of the cover gradient. White text must stay readable on the first two.
export const workColors = [
  { code: "teal", name: "เขียวทะเล", color: "#08766b", tint: "#e8f7f2", cover: ["#065f46", "#0f766e", "#0ea5e9"] },
  { code: "blue", name: "ฟ้าสดใส", color: "#245ac7", tint: "#edf3ff", cover: ["#1e40af", "#2563eb", "#06b6d4"] },
  { code: "rose", name: "ชมพูสดใส", color: "#ba285d", tint: "#fff0f4", cover: ["#9d174d", "#db2777", "#fb923c"] },
  { code: "green", name: "เขียวใบไม้", color: "#267538", tint: "#edf8ed", cover: ["#14532d", "#15803d", "#84cc16"] },
  { code: "amber", name: "เหลืองอำพัน", color: "#995500", tint: "#fff6dd", cover: ["#9a3412", "#c2410c", "#fbbf24"] },
  { code: "violet", name: "ม่วงสดใส", color: "#6d28d9", tint: "#f5f0ff", cover: ["#4c1d95", "#7c3aed", "#ec4899"] },
  { code: "rainbow", name: "หลากสี", color: "#7e22ce", tint: "#faf0ff", cover: ["#1d4ed8", "#9333ea", "#f97316"] },
] as const;
export function presentation(theme?: string, color?: string) {
  return {
    theme: workThemes.find((item) => item.code === theme) || workThemes[1],
    color: workColors.find((item) => item.code === color) || workColors[0],
  };
}
export function attachmentHref(
  workId: string,
  item: Attachment,
  preview = false,
) {
  if (item.fileId)
    return workId
      ? `/api/works/file?work=${encodeURIComponent(workId)}&file=${encodeURIComponent(item.fileId)}&inline=1${preview ? "&preview=1" : ""}`
      : "";
  return safeLink(item.url);
}
/** An https link without a user name or password in it, or "" when it is anything else. */
export function safeLink(value?: string) {
  try {
    const url = new URL(value || "");
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}

// The menu groups of the studio. Must match DETWIL_WORK_GROUPS in apps-script/WorkService.gs.
const workGroups: Record<string, string[]> = {
  draft: ["DRAFT", "RETURNED", "REJECTED"],
  pending: ["SCHOOL_PENDING", "DISTRICT_PENDING"],
  approved: ["SCHOOL_APPROVED", "DISTRICT_APPROVED"],
};
export function inWorkGroup(work: Work, group: string) {
  if (group === "public") return work.isPublic;
  return !workGroups[group] || workGroups[group].includes(work.approvalStatus);
}
export function updateWorkCounts(
  counts: Record<string, number> | undefined,
  previous: Work | null,
  work: Work,
) {
  if (!counts) return counts;
  const next = { ...counts };
  for (const group of ["all", "draft", "pending", "approved", "public"]) {
    const before = previous && inWorkGroup(previous, group) ? 1 : 0;
    const after = inWorkGroup(work, group) ? 1 : 0;
    next[group] = Math.max(0, (next[group] || 0) - before + after);
  }
  return next;
}

// Apply the server-confirmed record without an extra Google round trip after every save.
export function updateWorkList(
  list: WorkList,
  work: Work,
  created: boolean,
  queue: boolean,
) {
  const exists = list.items.some((item) => item.id === work.id);
  if (queue) {
    // A reviewer who approved a work that needs more reviewers has nothing left to do with it.
    const waiting =
      ["SCHOOL_PENDING", "DISTRICT_PENDING"].includes(work.approvalStatus) &&
      !work.review?.mine;
    return {
      ...list,
      items: waiting
        ? list.items.map((item) => (item.id === work.id ? work : item))
        : list.items.filter((item) => item.id !== work.id),
      total: Math.max(0, list.total - (exists && !waiting ? 1 : 0)),
    };
  }
  return {
    ...list,
    items: created
      ? [work, ...list.items.filter((item) => item.id !== work.id)].slice(0, 30)
      : list.items.map((item) => (item.id === work.id ? work : item)),
    total: list.total + (created && !exists ? 1 : 0),
  };
}
