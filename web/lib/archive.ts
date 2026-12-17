// Type-only import: Node's test runner loads this file directly and cannot resolve "./xlsx".
import type { SheetDefinition } from "./xlsx";

// One row of the spreadsheet of previous years, as Apps Script checks and stores it.
export type ArchiveRow = {
  year: string;
  semester: string;
  school: string;
  teacher: string;
  title: string;
  type: string;
  group: string;
  subject: string;
  grade: string;
  link: string;
  description: string;
};
type ArchiveField = keyof ArchiveRow;

export const archiveSheetName = "ผลงาน";
// "names" are headings that people also use for the same column.
export const archiveColumns: {
  key: ArchiveField;
  label: string;
  required?: boolean;
  width: number;
  names?: string[];
}[] = [
  { key: "year", label: "ปีการศึกษา", required: true, width: 13, names: ["ปี"] },
  { key: "semester", label: "ภาคเรียน", width: 18, names: ["ภาคเรียนที่", "เทอม"] },
  {
    key: "school",
    label: "โรงเรียน",
    required: true,
    width: 32,
    names: ["สถานศึกษา", "ชื่อโรงเรียน", "หน่วยงาน"],
  },
  {
    key: "teacher",
    label: "ชื่อครู",
    required: true,
    width: 28,
    names: ["ผู้จัดทำ", "ชื่อสกุล", "ชื่อนามสกุล", "ครู", "เจ้าของผลงาน"],
  },
  {
    key: "title",
    label: "ชื่อผลงาน",
    required: true,
    width: 44,
    names: ["ผลงาน", "ชื่อชุดผลงาน", "ชื่อเรื่อง"],
  },
  {
    key: "type",
    label: "ประเภทผลงาน",
    required: true,
    width: 28,
    names: ["ประเภท"],
  },
  { key: "group", label: "กลุ่มสาระการเรียนรู้", width: 30, names: ["กลุ่มสาระ"] },
  { key: "subject", label: "รายวิชา", width: 22, names: ["วิชา"] },
  { key: "grade", label: "ระดับชั้น", width: 16, names: ["ชั้น"] },
  {
    key: "link",
    label: "ลิงก์ผลงาน",
    width: 40,
    names: ["ลิงก์", "ลิงค์", "ลิงค์ผลงาน", "url", "link"],
  },
  {
    key: "description",
    label: "คำอธิบาย",
    width: 40,
    names: ["รายละเอียด", "หมายเหตุ"],
  },
];

// Spaces, stars and punctuation do not matter when comparing words of a spreadsheet.
function key(text: string) {
  return text.toLowerCase().replace(/[\s*./()\-–_:]+/g, "");
}

function yearOf(text: string) {
  return text.replace(/^(?:พ\.?\s*ศ\.?|ปีการศึกษา)\s*/, "").replace(/\.0+$/, "");
}
function semesterOf(text: string) {
  const value = text.replace(/\.0+$/, "").replace(/\s+/g, "");
  if (/^(?:ทั้งปี|ตลอดปี)/.test(value) || /^1(?:-|,|และ)2$/.test(value))
    return "all";
  const match = value.match(
    /^(?:ภาคเรียนที่|ภาคเรียน|เทอม)?([12])(?:\/(?:25)?\d{2})?$/,
  );
  return match ? match[1] : text;
}
function typeOf(text: string) {
  const value = key(text);
  if (value.includes("smartteacher") || value.includes("classroom"))
    return "classroom";
  if (value.includes("bestpractice") || value.includes("ปฏิบัติที่เป็นเลิศ"))
    return "bestpractice";
  if (value.includes("วิจัย")) return "research";
  if (value.includes("สื่อ") || value.includes("นวัตกรรม")) return "media";
  return text;
}
function groupOf(text: string, groups: string[]) {
  const value = key(text).replace(/^กลุ่มสาระ(?:การเรียนรู้)?/, "");
  if (!value) return "";
  if (value === "ภาษาอังกฤษ") return "ภาษาต่างประเทศ";
  // A short form such as "วิทยาศาสตร์" is enough when it fits one learning area only.
  const matches = groups.filter((group) => key(group).startsWith(value));
  return matches.length === 1 ? matches[0] : text;
}

/**
 * Finds the heading row and turns every filled row under it into one work.
 * "line" is the row number in the spreadsheet, so a message can point at it.
 */
export function readArchiveRows(table: string[][], groups: string[]) {
  let heading = -1;
  let columns: Partial<Record<ArchiveField, number>> = {};
  for (let line = 0; line < Math.min(table.length, 15); line++) {
    const found: Partial<Record<ArchiveField, number>> = {};
    (table[line] || []).forEach((cell, index) => {
      const name = key(cell || "");
      const column = archiveColumns.find(
        (item) =>
          found[item.key] === undefined &&
          [item.label, ...(item.names || [])].some(
            (label) => key(label) === name,
          ),
      );
      if (name && column) found[column.key] = index;
    });
    if (found.title !== undefined && found.school !== undefined) {
      heading = line;
      columns = found;
      break;
    }
  }
  const missing = archiveColumns.filter(
    (item) => item.required && columns[item.key] === undefined,
  );
  if (heading < 0 || missing.length)
    return {
      rows: [] as { line: number; data: ArchiveRow }[],
      error:
        heading < 0
          ? "ไม่พบแถวหัวตาราง กรุณาใช้แบบฟอร์มที่ดาวน์โหลดจากหน้านี้"
          : `ไม่พบคอลัมน์ ${missing.map((item) => item.label).join(", ")} ในไฟล์`,
    };
  const rows: { line: number; data: ArchiveRow }[] = [];
  for (let line = heading + 1; line < table.length; line++) {
    const cells = table[line] || [];
    const raw = (field: ArchiveField) =>
      String(cells[columns[field] ?? -1] ?? "").trim();
    if (!archiveColumns.some((item) => raw(item.key))) continue;
    rows.push({
      line: line + 1,
      data: {
        year: yearOf(raw("year")),
        semester: semesterOf(raw("semester")),
        school: raw("school"),
        teacher: raw("teacher"),
        title: raw("title"),
        type: typeOf(raw("type")),
        group: groupOf(raw("group"), groups),
        subject: raw("subject"),
        grade: raw("grade"),
        link: raw("link"),
        description: raw("description"),
      },
    });
  }
  return { rows, error: rows.length ? "" : "ไม่พบผลงานในไฟล์นี้" };
}

/** The form an administrator fills in: the works sheet, instructions and the lists it offers. */
export function archiveTemplate({
  schools,
  types,
  semesters,
  groups,
  lastYear,
  maxRows,
}: {
  schools: string[];
  types: string[];
  semesters: string[];
  groups: string[];
  lastYear: number;
  maxRows: number;
}): SheetDefinition[] {
  const lists = [types, semesters, groups, schools];
  const titles = ["ประเภทผลงาน", "ภาคเรียน", "กลุ่มสาระการเรียนรู้", "โรงเรียน"];
  const source = (index: number) => {
    const letter = "ABCD"[index];
    return `'รายการ'!$${letter}$2:$${letter}$${lists[index].length + 1}`;
  };
  const column = (field: ArchiveField) =>
    archiveColumns.findIndex((item) => item.key === field);
  const list = (field: ArchiveField, index: number) => ({
    column: column(field),
    source: source(index),
    rows: maxRows,
    strict: true,
  });
  const example: Record<ArchiveField, string | number> = {
    year: lastYear,
    semester: semesters[0],
    school: schools[0] || "",
    teacher: "ชื่อ นามสกุล ของครู",
    title: "ชุดกิจกรรมการเรียนรู้ เรื่อง ระบบสุริยะ",
    type: types[0],
    group: "วิทยาศาสตร์และเทคโนโลยี",
    subject: "วิทยาศาสตร์",
    grade: "ม.2",
    link: "https://",
    description: "",
  };
  return [
    {
      name: archiveSheetName,
      heading: true,
      widths: archiveColumns.map((item) => item.width),
      rows: [
        archiveColumns.map((item) => item.label + (item.required ? " *" : "")),
      ],
      lists: [
        list("type", 0),
        list("semester", 1),
        list("group", 2),
        ...(schools.length ? [list("school", 3)] : []),
      ],
    },
    {
      name: "วิธีกรอก",
      widths: [28, 92],
      heading: true,
      rows: [
        ["เรื่อง", "คำแนะนำ"],
        ["ช่องที่ต้องกรอก", "หัวคอลัมน์ที่มีเครื่องหมาย * ต้องกรอกทุกแถว"],
        ["จำนวนแถว", `ไม่เกิน ${maxRows} ผลงานต่อไฟล์ ถ้ามีมากกว่านี้ให้แบ่งเป็นหลายไฟล์`],
        [
          "ปีการศึกษา",
          `พ.ศ. 4 หลัก ถึงปี ${lastYear} ผลงานปีปัจจุบันให้ครูส่งในระบบเพื่อตรวจรับรอง`,
        ],
        ["โรงเรียน ประเภท กลุ่มสาระ ภาคเรียน", "คลิกที่ช่องแล้วเลือกจากรายการ"],
        ["ลิงก์ผลงาน", "ต้องขึ้นต้นด้วย https:// และเปิดให้ทุกคนที่มีลิงก์ดูได้ ถ้าไม่มีให้เว้นว่าง"],
        ["การแสดงผล", "ผลงานที่นำเข้าแสดงในคลังทันที ติดป้าย “ผลงานปีก่อน”"],
        ["", ""],
        ["ตัวอย่าง 1 แถว", ""],
        ...archiveColumns.map((item) => [item.label, example[item.key]]),
      ],
    },
    {
      name: "รายการ",
      widths: [30, 20, 34, 36],
      heading: true,
      rows: [
        titles,
        ...Array.from(
          { length: Math.max(...lists.map((items) => items.length)) },
          (_, row) => lists.map((items) => items[row] ?? ""),
        ),
      ],
    },
  ];
}
