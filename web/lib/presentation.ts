// Type-only imports: Node's test runner loads this file directly and cannot resolve "./works".
import type {
  Attachment,
  Work,
  WorkContent,
  WorkList,
  WorkSection,
} from "./works";

// The generated page groups files under these headings; plan and media are required for review.
export const sectionKeys = ["PLAN", "MEDIA", "STUDENT", "EVIDENCE"];
export const lockedSections = ["PLAN", "MEDIA"];

export function sectionList(sections?: WorkSection[]): WorkSection[] {
  const seen = new Set<string>();
  const list: WorkSection[] = [];
  for (const section of sections || []) {
    if (!section || !sectionKeys.includes(section.category) || seen.has(section.category))
      continue;
    seen.add(section.category);
    list.push({
      category: section.category,
      title: String(section.title || "").slice(0, 120),
      hidden: section.hidden === true && !lockedSections.includes(section.category),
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
) {
  const list = sectionList(sections);
  const from = list.findIndex((section) => section.category === category);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= list.length) return list;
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
) {
  return sectionList(content.sections)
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
export const workThemes = [
  { code: "classic", name: "เรียบง่ายเป็นทางการ" },
  { code: "bright", name: "สีสันสร้างสรรค์" },
  { code: "editorial", name: "บันทึกการเรียนรู้" },
] as const;
export const workColors = [
  { code: "teal", name: "เขียวทะเล", color: "#08766b", tint: "#e8f7f2" },
  { code: "blue", name: "ฟ้าสดใส", color: "#245ac7", tint: "#edf3ff" },
  { code: "rose", name: "ชมพูสดใส", color: "#ba285d", tint: "#fff0f4" },
  { code: "green", name: "เขียวใบไม้", color: "#267538", tint: "#edf8ed" },
  { code: "amber", name: "เหลืองอำพัน", color: "#995500", tint: "#fff6dd" },
] as const;
export function presentation(theme?: string, color?: string) {
  return {
    theme: workThemes.find((item) => item.code === theme) || workThemes[0],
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
  try {
    const url = new URL(item.url);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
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
    const waiting = ["SCHOOL_PENDING", "DISTRICT_PENDING"].includes(
      work.approvalStatus,
    );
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
