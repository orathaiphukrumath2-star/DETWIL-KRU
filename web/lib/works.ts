export const approvalLabels: Record<string, string> = {
  DRAFT: "ฉบับร่าง",
  SCHOOL_PENDING: "รอโรงเรียนตรวจ",
  SCHOOL_APPROVED: "โรงเรียนรับรองแล้ว",
  DISTRICT_PENDING: "รอเขตตรวจ",
  DISTRICT_APPROVED: "เขตรับรองแล้ว",
  RETURNED: "ส่งกลับแก้ไข",
  REJECTED: "ไม่รับรอง",
  UNREVIEWED: "ยังไม่ได้รับการรับรอง",
  // Imported by an administrator from the records of previous years; never reviewed here.
  ARCHIVED: "ผลงานปีก่อน",
};
// The district office is a row in the SCHOOLS sheet, so its staff use the same membership and
// review steps as a school. The pages list it apart from the 31 schools by its name.
export function isDistrictOffice(name: string | undefined) {
  return /^\s*(สพม(?![ก-ฮ])|สำนักงานเขตพื้นที่)/.test(name || "");
}
export function approvalLabel(status: string, schoolName?: string) {
  const label = approvalLabels[status] || status;
  return isDistrictOffice(schoolName)
    ? label.replace("โรงเรียน", "หน่วยงาน")
    : label;
}
// The eight learning areas plus learner development activities. Must match DETWIL_SUBJECT_GROUPS.
export const activityGroup = "กิจกรรมพัฒนาผู้เรียน";
export const subjectGroups = [
  "ภาษาไทย",
  "คณิตศาสตร์",
  "วิทยาศาสตร์และเทคโนโลยี",
  "สังคมศึกษา ศาสนา และวัฒนธรรม",
  "สุขศึกษาและพลศึกษา",
  "ศิลปะ",
  "การงานอาชีพ",
  "ภาษาต่างประเทศ",
  activityGroup,
];
/** Learning area first, then the subject, then the class level; blank parts are left out. */
export function subjectTags(work: {
  subjectGroup?: string;
  subject: string;
  gradeLevel: string;
}) {
  return [
    ...new Set([work.subjectGroup, work.subject, work.gradeLevel]),
  ].filter((part): part is string => Boolean(part));
}
export const categoryLabels: Record<string, string> = {
  PLAN: "แผนการจัดการเรียนรู้",
  MEDIA: "สื่อที่ใช้ตามแผน",
  STUDENT: "ผลงานผู้เรียน",
  EVIDENCE: "หลักฐานและผลการจัดการเรียนรู้",
};
// District staff attach any file, so their default headings do not name a lesson plan.
const districtCategoryLabels: Record<string, string> = {
  PLAN: "เอกสารและรายงาน",
  MEDIA: "สื่อและนวัตกรรม",
  STUDENT: "ภาพกิจกรรม",
  EVIDENCE: "หลักฐานและผลการดำเนินงาน",
};
export function categoryLabelsFor(schoolName?: string, workType?: string) {
  const labels = isDistrictOffice(schoolName)
    ? districtCategoryLabels
    : categoryLabels;
  return isFileOnly(workType) ? { ...labels, MEDIA: "ไฟล์ผลงาน" } : labels;
}
// The types a member can choose, in this order. Must match DETWIL_WORK_TYPES.
export const workTypes = ["media", "classroom", "research", "bestpractice"];
// For these types the work is the finished document itself, so the form has one file group,
// kept as MEDIA, and asks for no lesson plan. Must match DETWIL_FILE_ONLY_TYPES.
const fileOnlyTypes = ["research", "bestpractice"];
export function isFileOnly(workType?: string) {
  return fileOnlyTypes.includes(workType || "");
}
export const typeLabels: Record<string, string> = {
  media: "สื่อ/นวัตกรรมการเรียนรู้",
  classroom: "Smart Teacher Classroom",
  research: "งานวิจัย",
  bestpractice: "Best Practice",
  // Only in works saved before version 0.11.0.
  lesson: "แผนการเรียนรู้",
};
// Must match DETWIL_SEMESTERS.
export const semesterLabels: Record<string, string> = {
  "1": "ภาคเรียนที่ 1",
  "2": "ภาคเรียนที่ 2",
  all: "ทั้งปีการศึกษา",
};
/** Semester before year, such as "ภาคเรียนที่ 1 ปีการศึกษา 2569". */
export function termLabel(work: { semester?: string; academicYear: string }) {
  if (!work.academicYear) return "";
  const semester = semesterLabels[work.semester || ""];
  if (!semester) return `ปีการศึกษา ${work.academicYear}`;
  return work.semester === "all"
    ? `${semester} ${work.academicYear}`
    : `${semester} ปีการศึกษา ${work.academicYear}`;
}
/** The Thai academic year starts in May: January to April belong to the year before. */
export function currentAcademicYear(now = new Date()) {
  return now.getFullYear() + 543 - (now.getMonth() < 4 ? 1 : 0);
}
export type Attachment = {
  id: string;
  category: string;
  title: string;
  url: string;
  fileId: string;
  isPublic: boolean;
  note?: string;
  // Set by the server from the FILES row; the browser never decides these.
  mime?: string;
  size?: number;
  fileName?: string;
  // Present only in the published snapshot, for files shared to Google's viewer.
  viewerId?: string;
};
// The times the teacher was supervised. Published only when the owner allows it.
export type SupervisionRound = {
  roundNo: number | string;
  // YYYY-MM-DD
  date: string;
  supervisors: string;
  focus: string;
  strengths: string;
  change: string;
  result: string;
};
export type Supervision = { isPublic: boolean; rounds: SupervisionRound[] };
export type WorkSection = { category: string; title: string; hidden: boolean };
export type WorkContent = {
  title: string;
  subjectGroup?: string;
  subject: string;
  gradeLevel: string;
  // "1", "2" or "all"; works saved before version 0.11.0 have none.
  semester?: string;
  academicYear: string;
  workType: string;
  description: string;
  objectives: string;
  results: string;
  authorName: string;
  schoolId: string;
  schoolName: string;
  attachments: Attachment[];
  sections?: WorkSection[];
  supervision?: Supervision;
  // "own": the owner already has a complete website and gives its link. Older works have no value: "system".
  siteMode?: "system" | "own";
  siteUrl?: string;
  // What the owner confirms their website holds: PLAN, MEDIA, STUDENT, EVIDENCE.
  siteParts?: string[];
  themeCode?: string;
  colorCode?: string;
};
// For a work waiting for review: the reviewers its level needs, how many approved, and whether the
// member is one of them.
export type ReviewProgress = {
  level: ReviewLevel;
  approved: number;
  required: number;
  mine: boolean;
};
export type ReviewLevel = "SCHOOL" | "DISTRICT";
export const reviewLevelLabels: Record<ReviewLevel, string> = {
  SCHOOL: "ระดับโรงเรียน",
  DISTRICT: "ระดับเขต",
};
/** "รับรองแล้ว 1/2 คน" when a level needs more than one reviewer. */
export function reviewText(review?: ReviewProgress) {
  return review && review.required > 1
    ? `รับรองแล้ว ${review.approved}/${review.required} คน`
    : "";
}
// What district administrators see of each work waiting for review.
export type ReviewItem = {
  id: string;
  versionId: string;
  title: string;
  authorName: string;
  schoolName: string;
  level: ReviewLevel;
  approved: number;
  required: number;
  // The number was set for this work instead of the level's number.
  custom: boolean;
  // Members who may review it, not counting its owner.
  reviewers: number;
  sentAt: string;
  approvers: { name: string; role: string; at: string; comment: string }[];
  canApprove: boolean;
};
export type ReviewData = {
  defaults: Record<ReviewLevel, number>;
  max: number;
  batchMax: number;
  items: ReviewItem[];
  approved?: number;
};
export type Work = {
  id: string;
  content: WorkContent;
  versionId: string;
  versionNo?: number;
  approvalStatus: string;
  isPublic: boolean;
  ownerId?: string;
  publishedVersionId?: string;
  updatedAt?: string;
  review?: ReviewProgress;
  history?: {
    action: string;
    comment: string;
    role: string;
    createdAt: string;
    versionId: string;
  }[];
};
export type Identity = {
  userId: string;
  email: string;
  displayName: string;
  role: string;
  schoolId: string;
  // Present in the administrator member list only.
  googleLinked?: boolean;
  accountStatus: string;
  activeRoleId: string;
  roles: MemberRole[];
};
export type MemberRole = {
  id: string;
  role: string;
  scopeType: string;
  schoolId: string;
  schoolName: string;
  status: string;
  usable: boolean;
  startDate: string;
  endDate: string;
};
export const roleLabels: Record<string, string> = {
  TEACHER: "ครู / ผู้จัดทำผลงาน",
  SCHOOL_ADMIN: "ครูผู้ตรวจระดับโรงเรียน",
  SUPERVISOR: "ศึกษานิเทศก์ / ผู้ตรวจระดับเขต",
  AREA_ADMIN: "ผู้ดูแลระดับเขต",
  SUPER_ADMIN: "ผู้ดูแลระบบ",
  PUBLIC_VISITOR: "สมาชิกทั่วไป",
};
export const roleStatusLabels: Record<string, string> = {
  PENDING: "รออนุมัติ",
  ACTIVE: "อนุมัติแล้ว",
  REJECTED: "ไม่อนุมัติ",
  REVOKED: "ถอนสิทธิ์แล้ว",
};
export type RoleRequest = { role: string; schoolId: string };
export type School = { id: string; name: string; code?: string };
export type WorkList = {
  items: Work[];
  total: number;
  schools: School[];
  // Number of works behind each menu entry.
  counts?: Record<string, number>;
};
export type Workspace = {
  user: Identity;
  works?: WorkList;
  work?: Work;
  workError?: string;
};
export type PublicSummary = {
  id: string;
  title: string;
  subjectGroup?: string;
  subject: string;
  authorName: string;
  schoolId: string;
  schoolName: string;
  semester?: string;
  academicYear: string;
  gradeLevel: string;
  workType: string;
  approvalStatus: string;
};
export type PublicList = {
  items: PublicSummary[];
  total: number;
  page: number;
  // Works on one page; 20 unless the page asked for more, up to 100.
  size?: number;
  counts: Record<string, number>;
  // Works of each learning area, grade and semester under the other filters. Absent before 0.14.
  groups?: Record<string, number>;
  grades?: Record<string, number>;
  semesters?: Record<string, number>;
  // Academic years that have published works, newest first.
  years: string[];
  schoolApproved: number;
  districtApproved: number;
};
export type SchoolSummary = {
  id: string;
  name: string;
  // Works sent for review, published or imported. Only the number is public until a work is published.
  submitted: number;
  published: number;
  // Part of "published": works of previous years added by an administrator.
  archived: number;
  teachers: number;
  counts: Record<string, number>;
};
export type SchoolLibrary = {
  schools: SchoolSummary[];
  teachers: number;
  years: string[];
  // Present when one school is asked for.
  teacherWorks?: { name: string; published: number }[];
};
export function safeExternalUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}
