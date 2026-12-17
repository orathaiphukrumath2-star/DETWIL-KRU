"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Plus,
  Save,
  Send,
  Globe2,
  Eye,
  Copy,
  Trash2,
  Paperclip,
  LogOut,
  ShieldCheck,
  School as SchoolIcon,
  UsersRound,
  Check,
  RotateCcw,
  X,
  BookOpen,
  LoaderCircle,
  LockKeyhole,
  ExternalLink,
  FileSpreadsheet,
  Palette,
  BadgeCheck,
  ChartColumn,
  Clock,
  FilePenLine,
  FolderKanban,
  History,
  House,
  Info,
  LibraryBig,
  Menu,
  UserRoundCog,
  WandSparkles,
} from "lucide-react";
import {
  activityGroup,
  approvalLabel,
  categoryLabelsFor,
  currentAcademicYear,
  isDistrictOffice,
  isFileOnly,
  semesterLabels,
  subjectGroups,
  subjectTags,
  termLabel,
  typeLabels,
  workTypes,
  type Attachment,
  type Identity,
  type School,
  type Work,
  type WorkContent,
  type WorkList,
  type Workspace,
} from "@/lib/works";
import { ArchiveImport } from "@/components/ArchiveImport";
import { Participation } from "@/components/Participation";
import { MemberAdmin, MemberProfile } from "@/components/Membership";
import { memberApi as api, MemberApiError } from "@/lib/workClient";
import { WorkView } from "@/components/WorkView";
import { FileDownloadButton } from "@/components/AttachmentViewer";
import { SiteFooter } from "@/components/DeveloperCredit";
import { GoogleSignInButton } from "@/components/GoogleSignIn";
import { SchoolOptions } from "@/components/SchoolOptions";
import {
  OwnSiteFields,
  SiteModePicker,
  StylePicker,
} from "@/components/SiteOptions";
import {
  StudioSidebar,
  type StudioMenuGroup,
  type StudioMenuItem,
} from "@/components/StudioSidebar";
import { useDrawer } from "@/components/useDrawer";
import {
  attachmentHref,
  gradeLevels,
  inWorkGroup,
  lockedSections,
  moveAttachment,
  moveSection,
  normalizeGrade,
  sectionKeys,
  sectionList,
  updateWorkCounts,
  updateWorkList,
} from "@/lib/presentation";
import {
  fileChunkBytes,
  fileMimeOf,
  fileToBase64,
  formatBytes,
  maxFileBytes,
  officeMimes,
  uploadLargeFile,
} from "@/lib/fileClient";

const maxAttachments = 20;
const blankContent = (): WorkContent => ({
  title: "",
  subjectGroup: "",
  subject: "",
  gradeLevel: "",
  semester: "",
  academicYear: String(currentAcademicYear()),
  workType: "",
  description: "",
  objectives: "",
  results: "",
  authorName: "",
  schoolId: "",
  schoolName: "",
  attachments: [],
  sections: sectionList(),
  // siteMode stays empty until the member picks how the website is made.
  themeCode: "bright",
  colorCode: "teal",
});
type AdminData = { schools: School[]; users: Identity[] };

export function Studio() {
  const [user, setUser] = useState<Identity | null>(null);
  const [booting, setBooting] = useState(true);
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [bootAttempt, setBootAttempt] = useState(0);
  const [remember, setRemember] = useState(false);
  const [signInAttempt, setSignInAttempt] = useState(0);
  const [needsRegistration, setNeedsRegistration] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState("mine");
  // Which of the member's own works the list shows: "", draft, pending, approved or public.
  const [group, setGroup] = useState("");
  const [menuOpen, setMenuOpen] = useDrawer();
  const [list, setList] = useState<WorkList>({
    items: [],
    total: 0,
    schools: [],
  });
  const [offset, setOffset] = useState(0);
  const [listNeedsRefresh, setListNeedsRefresh] = useState(false);
  const [selected, setSelected] = useState<Work | null>(null);
  const [editing, setEditing] = useState(false);
  const [content, setContent] = useState<WorkContent>(blankContent);
  const [dirty, setDirty] = useState(false);
  const [attachmentOpen, setAttachmentOpen] = useState(false);
  const [source, setSource] = useState("link");
  const [category, setCategory] = useState("PLAN");
  const [comment, setComment] = useState("");
  const [upload, setUpload] = useState<{ label: string; value: number } | null>(
    null,
  );
  const [fileCount, setFileCount] = useState(0);
  const [extraFiles, setExtraFiles] = useState(false);
  const [admin, setAdmin] = useState<AdminData>({ schools: [], users: [] });
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewDialog = useRef<HTMLDialogElement>(null);
  const attachmentForm = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (previewOpen) previewDialog.current?.showModal();
  }, [previewOpen]);
  useEffect(() => {
    if (attachmentOpen)
      attachmentForm.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
  }, [attachmentOpen, category]);

  function acceptWork(data: Work, created = false) {
    setSelected(data);
    setContent({
      ...data.content,
      gradeLevel: normalizeGrade(data.content.gradeLevel),
    });
    setDirty(false);
    setList((previous) => {
      const queue = tab === "queue";
      const next = updateWorkList(previous, data, created, queue);
      const items = queue
        ? next.items
        : next.items.filter((work) => inWorkGroup(work, group));
      const total = next.total - (next.items.length - items.length);
      const counts = queue
        ? previous.counts && { ...previous.counts, queue: total }
        : data.ownerId === user?.userId
          ? updateWorkCounts(previous.counts, created ? null : selected, data)
          : previous.counts;
      return { ...next, items, total, counts };
    });
    if (created) setOffset(0);
    if (created && offset > 0) setListNeedsRefresh(true);
  }
  function acceptWorkspace(data: Workspace) {
    setUser(data.user);
    if (data.workError) setError(data.workError);
    if (data.works) setList(data.works);
    setListNeedsRefresh(false);
    if (data.work) {
      setSelected(data.work);
      setContent({
        ...data.work.content,
        gradeLevel: normalizeGrade(data.work.content.gradeLevel),
      });
      setEditing(true);
      setDirty(false);
    }
    if (data.user.accountStatus !== "ACTIVE" || !data.user.activeRoleId)
      setTab("profile");
  }

  async function loadList(queue = false, start = 0, status = "") {
    const data = await api<WorkList>("myWorks", {
      queue,
      offset: start,
      status,
    });
    setList(data);
    setListNeedsRefresh(false);
  }
  async function openWork(id: string) {
    const data = await api<Work>("getWork", { id });
    setSelected(data);
    setContent({
      ...data.content,
      gradeLevel: normalizeGrade(data.content.gradeLevel),
    });
    setEditing(true);
    setDirty(false);
    setComment("");
    setAttachmentOpen(false);
    setExtraFiles(false);
  }
  async function perform(operation: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "เกิดข้อผิดพลาด กรุณาลองใหม่");
    } finally {
      setBusy(false);
    }
    return false;
  }

  useEffect(() => {
    let active = true;
    let identified = false;
    setBooting(true);
    setSessionUnavailable(false);
    setError("");
    api<Workspace>("workspace", {
      id: new URLSearchParams(window.location.search).get("id") || undefined,
    })
      .then((data) => {
        if (!active) return;
        identified = true;
        acceptWorkspace(data);
      })
      .catch((error) => {
        if (
          !active ||
          (!identified &&
            error instanceof MemberApiError &&
            error.code === "UNAUTHORIZED")
        )
          return;
        setError(
          error instanceof Error ? error.message : "ตรวจสอบการเข้าสู่ระบบไม่สำเร็จ",
        );
        setSessionUnavailable(!identified);
      })
      .finally(() => {
        if (active) setBooting(false);
      });
    return () => {
      active = false;
    };
  }, [bootAttempt]);

  function change<K extends keyof WorkContent>(key: K, value: WorkContent[K]) {
    setContent((previous) => ({ ...previous, [key]: value }));
    setDirty(true);
  }
  function updateSection(
    category: string,
    patch: { title?: string; hidden?: boolean },
  ) {
    change(
      "sections",
      sectionList(content.sections, locked).map((section) =>
        section.category === category ? { ...section, ...patch } : section,
      ),
    );
  }
  function updateAttachment(id: string, patch: Partial<Attachment>) {
    change(
      "attachments",
      content.attachments.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    );
  }
  function leaveEditor() {
    if (dirty && !window.confirm("ยังมีข้อมูลที่ไม่ได้บันทึก ออกจากหน้านี้หรือไม่?"))
      return false;
    setEditing(false);
    setSelected(null);
    setDirty(false);
    setAttachmentOpen(false);
    return true;
  }
  function openTab(id: string, status = "") {
    if (!leaveEditor()) return;
    setMenuOpen(false);
    setTab(id);
    setGroup(status);
    setOffset(0);
    const showsList = id === "mine" || id === "queue";
    if (showsList) setListNeedsRefresh(true);
    void perform(async () => {
      if (id === "admin") setAdmin(await api<AdminData>("adminData"));
      else if (showsList) await loadList(id === "queue", 0, status);
    });
  }
  function startNewWork() {
    if (!leaveEditor()) return;
    setMenuOpen(false);
    if (tab !== "mine" || group) {
      setTab("mine");
      setGroup("");
      setOffset(0);
      setListNeedsRefresh(true);
    }
    const office = list.schools.find((school) => isDistrictOffice(school.name));
    setSelected(null);
    setExtraFiles(false);
    setContent({
      ...blankContent(),
      schoolId: user?.schoolId || office?.id || list.schools[0]?.id || "",
    });
    setError("");
    setNotice("");
    setEditing(true);
    setDirty(false);
  }
  function switchRole(roleId: string) {
    if (!leaveEditor()) return;
    void perform(async () => {
      const identity = await api<Identity>("switchRole", { roleId });
      setUser(identity);
      setTab("mine");
      setGroup("");
      setOffset(0);
      await loadList();
    });
  }
  function signOut() {
    if (!leaveEditor()) return;
    void perform(async () => {
      await api("logout");
      setMenuOpen(false);
      setUser(null);
    });
  }
  function scrollToPart(id: string) {
    setMenuOpen(false);
    document
      .getElementById(id)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function signIn(credential: string) {
    setNeedsRegistration(false);
    await perform(async () => {
      try {
        const identity = await api<Identity & { workspace?: Workspace }>(
          "googleLogin",
          {
            credential,
            remember,
            includeWorkspace: true,
            id:
              new URLSearchParams(window.location.search).get("id") ||
              undefined,
          },
        );
        setUser(identity);
        if (identity.workspace) {
          setTab("mine");
          acceptWorkspace(identity.workspace);
          return;
        }
        if (identity.accountStatus === "ACTIVE" && identity.activeRoleId) {
          setTab("mine");
          await loadList();
          const id = new URLSearchParams(window.location.search).get("id");
          if (id) await openWork(id);
        } else setTab("profile");
      } catch (error) {
        setNeedsRegistration(
          error instanceof MemberApiError && error.code === "ACCOUNT_NOT_FOUND",
        );
        // A new attempt gets a new nonce, so the button works again after any failure.
        setSignInAttempt((attempt) => attempt + 1);
        throw error;
      }
    });
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await perform(async () => {
      const result = await api<Work>("saveWork", {
        id: selected?.id,
        versionId: selected?.versionId,
        content: outgoing,
        includeHistory: true,
      });
      acceptWork(result, !selected);
      setNotice("บันทึกฉบับร่างแล้ว");
    });
  }
  async function command(action: string) {
    if (!selected || dirty) return;
    await perform(async () => {
      const result = await api<Work>("workflow", {
        id: selected.id,
        versionId: selected.versionId,
        command: action,
        comment,
        includeHistory: true,
      });
      acceptWork(result);
      setComment("");
      setNotice(
        action === "PUBLISH"
          ? "เผยแพร่แล้ว ลิงก์ผลงานเปิดได้โดยไม่ต้องเข้าสู่ระบบ"
          : "ปรับสถานะผลงานแล้ว",
      );
    });
  }
  async function addAttachment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    await perform(async () => {
      const item: Attachment = {
        id: crypto.randomUUID(),
        category: attachTo,
        title: String(data.get("title") || "").trim(),
        note: String(data.get("note") || "").trim(),
        url: "",
        fileId: "",
        isPublic: data.get("isPublic") === "on",
      };
      if (source === "file") {
        const workForm = document.getElementById(
          "work-form",
        ) as HTMLFormElement | null;
        if (workForm && !workForm.reportValidity())
          throw new Error("กรุณากรอกข้อมูลชุดผลงานให้ครบก่อนอัปโหลด");
        const files = data
          .getAll("file")
          .filter(
            (file): file is File => file instanceof File && file.size > 0,
          );
        if (!files.length) throw new Error("กรุณาเลือกไฟล์");
        for (const file of files) {
          if (file.size > maxFileBytes)
            throw new Error(
              `“${file.name}” ใหญ่เกิน 20 MB กรุณาใช้ลิงก์ Google Drive หรือ YouTube แทน`,
            );
          if (!fileMimeOf(file.name))
            throw new Error(
              `ไม่รับไฟล์โปรแกรม “${file.name}” เพราะอาจเป็นอันตรายต่อผู้ดาวน์โหลด`,
            );
        }
        const room = maxAttachments - content.attachments.length;
        if (files.length > room)
          throw new Error(
            `แนบได้ไม่เกิน ${maxAttachments} รายการต่อชุดผลงาน เพิ่มได้อีก ${room} รายการ`,
          );
        if (!selected) throw new Error("กรุณาบันทึกฉบับร่างก่อนเพิ่มไฟล์");
        // Files are saved one after another; each save returns the version the next one builds on.
        let work = selected;
        let body = outgoing;
        let done = 0;
        try {
          for (const file of files) {
            const label =
              files.length > 1 ? `ไฟล์ที่ ${done + 1}/${files.length} · ` : "";
            setUpload({ label, value: 0 });
            const shared = {
              category: attachTo,
              // The page shows the file name when the teacher leaves the title empty.
              title:
                (files.length === 1 && item.title) ||
                file.name.replace(/\.[^.]+$/, "").slice(0, 200),
              note: files.length === 1 ? item.note || "" : "",
              isPublic: item.isPublic,
            };
            work =
              file.size <= fileChunkBytes
                ? await api<Work>("attachFile", {
                    ...shared,
                    id: work.id,
                    versionId: work.versionId,
                    content: body,
                    name: file.name,
                    base64: await fileToBase64(file),
                  })
                : await uploadLargeFile(
                    { ...shared, work, content: body, file },
                    (value) => setUpload({ label, value }),
                  );
            body = work.content;
            done += 1;
            // Start the private PDF of an Office file now, so the preview is ready sooner.
            const added = body.attachments[body.attachments.length - 1];
            if (added?.fileId && officeMimes.includes(added.mime || ""))
              void api("filePreview", {
                id: work.id,
                fileId: added.fileId,
              }).catch(() => undefined);
          }
        } catch (cause) {
          if (!done) throw cause;
          throw new Error(
            `อัปโหลดแล้ว ${done} จาก ${files.length} ไฟล์ ที่เหลือไม่สำเร็จ: ${cause instanceof Error ? cause.message : "กรุณาลองใหม่"}`,
          );
        } finally {
          setUpload(null);
          if (done) acceptWork(work);
        }
        form.reset();
        setFileCount(0);
        setAttachmentOpen(false);
        setNotice(
          done > 1
            ? `อัปโหลด ${done} ไฟล์และบันทึกชุดผลงานแล้ว`
            : "อัปโหลดไฟล์และบันทึกชุดผลงานแล้ว",
        );
        return;
      } else {
        if (!item.title) throw new Error("กรุณาตั้งชื่อรายการที่แสดงในหน้าเว็บ");
        const url = new URL(String(data.get("url") || ""));
        if (url.protocol !== "https:" || url.username || url.password)
          throw new Error("กรุณาใช้ลิงก์ https:// ที่ไม่มีรหัสผ่านใน URL");
        item.url = url.href;
      }
      change("attachments", [...content.attachments, item]);
      form.reset();
      setAttachmentOpen(false);
      setNotice("เพิ่มหลักฐานแล้ว กรุณาบันทึกผลงาน");
    });
  }
  async function copyLink(preview: boolean) {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(
        `${location.origin}/works/${selected.id}${preview ? "?preview=1" : ""}`,
      );
      setNotice(
        preview ? "คัดลอกลิงก์ส่งตรวจแล้ว ผู้ตรวจต้องเข้าสู่ระบบ" : "คัดลอกลิงก์เผยแพร่แล้ว",
      );
    } catch {
      setError("ไม่สามารถคัดลอกได้ กรุณาเปิดหน้าผลงานแล้วคัดลอก URL จากเบราว์เซอร์");
    }
  }
  const owner = !selected || selected.ownerId === user?.userId;
  const pending = ["SCHOOL_PENDING", "DISTRICT_PENDING"].includes(
    selected?.approvalStatus || "",
  );
  const readonly = !owner || pending;
  const signedIn = Boolean(user) && !booting && !sessionUnavailable;
  const canWork =
    user?.accountStatus === "ACTIVE" && Boolean(user.activeRoleId);
  const schoolName =
    list.schools.find((school) => school.id === content.schoolId)?.name ||
    content.schoolName;
  const district = isDistrictOffice(schoolName);
  const ownSite = content.siteMode === "own";
  const fileOnly = isFileOnly(content.workType);
  const anyFile = district || fileOnly;
  const locked = anyFile || ownSite ? [] : lockedSections;
  // A research or Best Practice work has one file group. Another group stays in view only while
  // it still holds files, such as after the type was changed.
  const shownSections = fileOnly
    ? sectionKeys.filter(
        (key) =>
          key === "MEDIA" ||
          content.attachments.some((item) => item.category === key),
      )
    : sectionKeys;
  const attachTo = shownSections.includes(category) ? category : "MEDIA";
  // Headings that became required again, such as after the type was changed, cannot stay hidden.
  const outgoing: WorkContent = {
    ...content,
    sections: sectionList(content.sections, locked),
  };
  // A new work starts with one question; the form opens after the answer.
  const modeChosen = Boolean(selected || content.siteMode);
  const showFiles = !ownSite || extraFiles || content.attachments.length > 0;
  const partIds = [
    "work-mode",
    "work-info",
    ...(ownSite ? ["work-site"] : []),
    ...(showFiles ? ["work-files"] : []),
    "work-style",
  ];
  const partNumber = (id: string) =>
    String(partIds.indexOf(id) + 1).padStart(2, "0");
  const categoryLabels = categoryLabelsFor(schoolName, content.workType);
  const counts = list.counts || {};
  const ownMenu = [
    { id: "", label: "ผลงานทั้งหมด", icon: FolderKanban, count: counts.all },
    {
      id: "draft",
      label: "ฉบับร่าง / รอแก้ไข",
      icon: FilePenLine,
      count: counts.draft,
    },
    {
      id: "pending",
      label: "อยู่ระหว่างตรวจ",
      icon: Clock,
      count: counts.pending,
    },
    {
      id: "approved",
      label: "รับรองแล้ว",
      icon: BadgeCheck,
      count: counts.approved,
    },
    { id: "public", label: "เผยแพร่แล้ว", icon: Globe2, count: counts.public },
  ];
  const isReviewer = [
    "SCHOOL_ADMIN",
    "SUPER_ADMIN",
    "AREA_ADMIN",
    "SUPERVISOR",
  ].includes(user?.role || "");
  const pageTitle = editing
    ? owner
      ? "จัดทำชุดผลงาน"
      : "ตรวจชุดผลงาน"
    : tab === "queue"
      ? "ผลงานรอฉันตรวจ"
      : tab === "admin"
        ? "โรงเรียนและบัญชีผู้ใช้"
        : tab === "archive"
          ? "นำเข้าผลงานปีก่อน"
          : tab === "participation"
            ? "การมีส่วนร่วมของโรงเรียน"
            : tab === "profile"
              ? "บัญชีและบทบาท"
              : ownMenu.find((item) => item.id === group)?.label ||
                "ผลงานของฉัน";
  const part = (
    id: string,
    label: string,
    icon: StudioMenuItem["icon"],
  ): StudioMenuItem => ({
    id,
    label,
    icon,
    onSelect: () => scrollToPart(id),
  });
  const menu: StudioMenuGroup[] = [];
  if (canWork && editing && modeChosen)
    menu.push({
      title: "ชุดผลงานที่เปิดอยู่",
      items: [
        part("work-mode", "วิธีทำเว็บผลงาน", WandSparkles),
        part("work-info", "ข้อมูลชุดผลงาน", Info),
        ...(ownSite
          ? [part("work-site", "เว็บไซต์ของฉัน", Globe2)]
          : [part("work-files", "ไฟล์และหัวข้อ", Paperclip)]),
        part("work-style", "รูปแบบนำเสนอ", Palette),
        ...(selected?.history?.length
          ? [part("work-history", "ประวัติการดำเนินงาน", History)]
          : []),
        {
          id: "work-preview",
          label: "ดูตัวอย่างหน้าเว็บ",
          icon: Eye,
          onSelect: () => {
            setMenuOpen(false);
            setPreviewOpen(true);
          },
        },
      ],
    });
  if (canWork)
    menu.push({
      title: "งานของฉัน",
      items: [
        {
          id: "new",
          label: "สร้างชุดผลงานใหม่",
          icon: Plus,
          active: editing && !selected,
          onSelect: startNewWork,
        },
        ...ownMenu.map((item) => ({
          ...item,
          active: !editing && tab === "mine" && group === item.id,
          onSelect: () => openTab("mine", item.id),
        })),
      ],
    });
  if (canWork && isReviewer)
    menu.push({
      title: "งานตรวจและดูแลระบบ",
      items: [
        {
          id: "queue",
          label: "รอฉันตรวจ",
          icon: ShieldCheck,
          count: counts.queue,
          active: !editing && tab === "queue",
          onSelect: () => openTab("queue"),
        },
        ...(user?.role !== "SCHOOL_ADMIN"
          ? [
              {
                id: "participation",
                label: "ร้อยละการมีส่วนร่วม",
                icon: ChartColumn,
                active: !editing && tab === "participation",
                onSelect: () => openTab("participation"),
              },
            ]
          : []),
        ...(["SUPER_ADMIN", "AREA_ADMIN"].includes(user?.role || "")
          ? [
              {
                id: "archive",
                label: "นำเข้าผลงานปีก่อน",
                icon: FileSpreadsheet,
                active: !editing && tab === "archive",
                onSelect: () => openTab("archive"),
              },
            ]
          : []),
        ...(user?.role === "SUPER_ADMIN"
          ? [
              {
                id: "admin",
                label: "โรงเรียนและผู้ใช้",
                icon: UsersRound,
                active: !editing && tab === "admin",
                onSelect: () => openTab("admin"),
              },
            ]
          : []),
      ],
    });
  menu.push({
    title: "บัญชีและเว็บไซต์",
    items: [
      ...(canWork
        ? [
            {
              id: "profile",
              label: "บัญชีและบทบาท",
              icon: UserRoundCog,
              active: !editing && tab === "profile",
              onSelect: () => openTab("profile"),
            },
          ]
        : []),
      {
        id: "repository",
        label: "คลังผลงานที่เผยแพร่",
        icon: LibraryBig,
        href: "/#works",
      },
      {
        id: "schools",
        label: "คลังดิจิทัลโรงเรียน",
        icon: SchoolIcon,
        href: "/schools",
      },
      { id: "home", label: "หน้าหลักเว็บไซต์", icon: House, href: "/" },
      { id: "logout", label: "ออกจากระบบ", icon: LogOut, onSelect: signOut },
    ],
  });
  async function updateMembership(action: string, payload: unknown) {
    return await perform(async () => {
      await api(action, payload);
      setAdmin(await api<AdminData>("adminData"));
      await loadList();
      setNotice("บันทึกข้อมูลสมาชิกแล้ว");
    });
  }

  return (
    <div className={signedIn ? "app-shell studio-app" : "studio-shell"}>
      {signedIn && user && (
        <StudioSidebar
          user={user}
          groups={menu}
          busy={busy}
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          onSwitchRole={switchRole}
        />
      )}
      <div className={signedIn ? "workspace studio-page" : "studio-page"}>
        {signedIn ? (
          <header className="topbar">
            <div className="topbar-leading">
              <button
                className="icon-button mobile-menu"
                title={menuOpen ? "ปิดเมนู" : "เปิดเมนู"}
                aria-label={menuOpen ? "ปิดเมนู" : "เปิดเมนู"}
                aria-expanded={menuOpen}
                aria-controls="studio-navigation"
                onClick={() => setMenuOpen(!menuOpen)}
              >
                {menuOpen ? <X size={21} /> : <Menu size={21} />}
              </button>
              <span className="topbar-title">พื้นที่จัดการผลงาน</span>
            </div>
            {canWork && !editing && (
              <button
                className="primary-button"
                disabled={busy}
                onClick={startNewWork}
              >
                <Plus size={18} />
                สร้างชุดผลงาน
              </button>
            )}
          </header>
        ) : (
          <header className="studio-topbar">
            <Link href="/" className="studio-brand">
              DETWIL<span>พื้นที่จัดการผลงาน</span>
            </Link>
            <div className="studio-account">
              <Link href="/" className="text-link">
                <ArrowLeft size={16} />
                หน้าหลัก
              </Link>
            </div>
          </header>
        )}
        <main className="studio-container">
          {error && (
            <div className="studio-alert" role="alert">
              {error}
              <button
                className="icon-button"
                aria-label="ปิดข้อความผิดพลาด"
                onClick={() => setError("")}
              >
                <X size={16} />
              </button>
            </div>
          )}
          {notice && (
            <div className="studio-notice" role="status">
              <Check size={18} />
              {notice}
            </div>
          )}
          {booting ? (
            <div className="studio-empty">
              <LoaderCircle className="spin" size={26} />
              กำลังตรวจสอบการเข้าสู่ระบบ
            </div>
          ) : sessionUnavailable ? (
            <section className="studio-empty">
              <LockKeyhole size={28} />
              <h1>ยังตรวจสอบการเข้าสู่ระบบไม่สำเร็จ</h1>
              <button
                className="secondary-button"
                onClick={() => setBootAttempt((attempt) => attempt + 1)}
              >
                <RotateCcw size={17} /> ตรวจสอบอีกครั้ง
              </button>
            </section>
          ) : !user ? (
            <div className="login-layout">
              <section className="login-intro">
                <img
                  src="/images/agency-logos.png"
                  alt="ตราหน่วยงาน สพม.หนองคาย"
                  width="260"
                  height="146"
                />
                <span className="section-kicker">TEACHING PORTFOLIO</span>
                <h1>ชุดผลงานการจัดการเรียนรู้</h1>
                <p>แผนการสอน · สื่อที่ใช้ตามแผน · ผลงานผู้เรียน</p>
                <div className="login-workflow">
                  <BookOpen size={22} />
                  <span>ครู</span>
                  <span>→</span>
                  <SchoolIcon size={22} />
                  <span>โรงเรียน</span>
                  <span>→</span>
                  <ShieldCheck size={22} />
                  <span>เขตพื้นที่</span>
                </div>
              </section>
              <section className="login-form" aria-labelledby="login-title">
                <span className="login-badge">
                  <LockKeyhole size={24} />
                </span>
                <h2 id="login-title">เข้าสู่ระบบ</h2>
                <p className="muted">
                  ใช้บัญชี Google ของอีเมลที่สมัครสมาชิกไว้ ไม่ต้องจำรหัสผ่าน
                </p>
                <GoogleSignInButton
                  onCredential={(credential) => void signIn(credential)}
                  attempt={signInAttempt}
                  disabled={busy}
                />
                {busy && (
                  <span className="muted google-signin-status">
                    <LoaderCircle className="spin" size={16} />
                    กำลังเข้าสู่ระบบ
                  </span>
                )}
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(event) => setRemember(event.target.checked)}
                  />
                  จำการเข้าสู่ระบบ 30 วัน (อุปกรณ์ส่วนตัว)
                </label>
                {needsRegistration && (
                  <p className="studio-notice">
                    ยังไม่มีสมาชิกที่ใช้บัญชี Google นี้ กรุณาสมัครสมาชิกก่อน
                  </p>
                )}
                <Link href="/register" className="secondary-button">
                  <UsersRound size={17} />
                  สมัครสมาชิกด้วยบัญชี Google
                </Link>
              </section>
            </div>
          ) : user.accountStatus !== "ACTIVE" || !user.activeRoleId ? (
            <>
              <div className="studio-heading">
                <div>
                  <span className="section-kicker">MEMBERSHIP</span>
                  <h1>บัญชีและบทบาทของฉัน</h1>
                </div>
              </div>
              <div className="studio-notice">
                <ShieldCheck size={18} />
                เลือกบทบาทครูและสถานศึกษาเพื่อเริ่มจัดทำผลงาน สิทธิ์ผู้ตรวจรอยืนยันแยกต่างหาก
              </div>
              <MemberProfile user={user} onUser={setUser} onError={setError} />
            </>
          ) : (
            <>
              <div className="studio-heading">
                <div>
                  <span className="section-kicker">WORKSPACE</span>
                  <h1>{pageTitle}</h1>
                </div>
              </div>
              {!editing ? (
                <>
                  {tab === "admin" ? (
                    <>
                      <MemberAdmin
                        users={admin.users}
                        schools={admin.schools}
                        busy={busy}
                        onSubmit={updateMembership}
                      />
                      <AdminPanel
                        data={admin}
                        busy={busy}
                        onSubmit={async (action, payload) => {
                          return await perform(async () => {
                            await api(action, payload);
                            setAdmin(await api<AdminData>("adminData"));
                            await loadList();
                            setNotice("บันทึกข้อมูลแล้ว");
                          });
                        }}
                      />
                    </>
                  ) : tab === "archive" ? (
                    <ArchiveImport />
                  ) : tab === "participation" ? (
                    <Participation onDirty={setDirty} />
                  ) : tab === "profile" ? (
                    <MemberProfile
                      user={user}
                      onUser={setUser}
                      onError={setError}
                    />
                  ) : (
                    <>
                      <div className="studio-list-heading">
                        <span>{list.total} ชุดผลงาน</span>
                        <button
                          className="icon-button"
                          title="โหลดรายการใหม่"
                          aria-label="โหลดรายการใหม่"
                          disabled={busy}
                          onClick={() =>
                            void perform(() =>
                              loadList(tab === "queue", offset, group),
                            )
                          }
                        >
                          <RotateCcw size={17} />
                        </button>
                      </div>
                      {listNeedsRefresh ? (
                        <div className="studio-empty">
                          {busy ? (
                            <>
                              <LoaderCircle className="spin" size={24} />
                              กำลังโหลดรายการล่าสุด
                            </>
                          ) : (
                            "รายการผลงานเปลี่ยนแล้ว กรุณาโหลดรายการใหม่"
                          )}
                        </div>
                      ) : list.items.length ? (
                        <div className="studio-work-list">
                          {list.items.map((work) => (
                            <button
                              className="studio-work-row"
                              key={work.id}
                              disabled={busy}
                              onClick={() =>
                                void perform(() => openWork(work.id))
                              }
                            >
                              <span className="row-work-icon">
                                <BookOpen size={22} />
                              </span>
                              <span className="row-work-main">
                                <strong>{work.content.title}</strong>
                                <span>
                                  {[
                                    typeLabels[work.content.workType],
                                    ...subjectTags(work.content),
                                    termLabel(work.content),
                                    work.content.authorName,
                                    ...(work.content.siteMode === "own"
                                      ? ["เว็บของผู้จัดทำเอง"]
                                      : []),
                                  ].join(" · ")}
                                </span>
                              </span>
                              <span className="status-stack">
                                <span className="approval-badge">
                                  {approvalLabel(
                                    work.approvalStatus,
                                    work.content.schoolName,
                                  )}
                                </span>
                                <small>
                                  {work.isPublic ? "เผยแพร่แล้ว" : "ไม่เผยแพร่"}
                                </small>
                              </span>
                              <Eye size={18} />
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="studio-empty">
                          <BookOpen size={35} strokeWidth={1.3} />
                          <h2>
                            {tab === "queue"
                              ? "ไม่มีผลงานรอตรวจ"
                              : group
                                ? "ยังไม่มีผลงานในรายการนี้"
                                : "ยังไม่มีชุดผลงาน"}
                          </h2>
                          {!list.schools.length && (
                            <p>
                              ยังไม่มีสถานศึกษาที่เปิดใช้งาน กรุณาให้ผู้ดูแลเพิ่มข้อมูลโรงเรียน
                            </p>
                          )}
                        </div>
                      )}
                      {list.total > 30 && (
                        <div className="pagination">
                          <button
                            disabled={busy || offset === 0}
                            onClick={() => {
                              const next = Math.max(0, offset - 30);
                              setOffset(next);
                              void perform(() =>
                                loadList(tab === "queue", next, group),
                              );
                            }}
                          >
                            ก่อนหน้า
                          </button>
                          <span>
                            {Math.floor(offset / 30) + 1} /{" "}
                            {Math.ceil(list.total / 30)}
                          </span>
                          <button
                            disabled={busy || offset + 30 >= list.total}
                            onClick={() => {
                              const next = offset + 30;
                              setOffset(next);
                              void perform(() =>
                                loadList(tab === "queue", next, group),
                              );
                            }}
                          >
                            ถัดไป
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </>
              ) : (
                <>
                  <div className="editor-toolbar">
                    <button
                      className="text-link"
                      disabled={busy}
                      onClick={() => {
                        if (leaveEditor() && listNeedsRefresh)
                          void perform(() =>
                            loadList(tab === "queue", 0, group),
                          );
                      }}
                    >
                      <ArrowLeft size={17} />
                      รายการผลงาน
                    </button>
                    <span className="approval-badge">
                      {selected
                        ? approvalLabel(
                            selected.approvalStatus,
                            selected.content.schoolName,
                          )
                        : "ชุดผลงานใหม่"}
                    </span>
                    <span className="save-state">
                      {dirty
                        ? "ยังไม่ได้บันทึก"
                        : selected
                          ? `บันทึกแล้ว · รุ่น ${selected.versionNo}`
                          : "ฉบับร่าง"}
                    </span>
                  </div>
                  <div
                    className={modeChosen ? "editor-layout" : "editor-start"}
                  >
                    <div className="editor-main">
                      <form id="work-form" onSubmit={save}>
                        <fieldset disabled={busy || readonly}>
                          <section className="editor-section" id="work-mode">
                            <h2>
                              <span className="section-number">
                                {partNumber("work-mode")}
                              </span>
                              {modeChosen
                                ? "วิธีทำเว็บผลงาน"
                                : "คุณต้องการทำเว็บผลงานแบบไหน"}
                            </h2>
                            <div className={modeChosen ? "mode-compact" : ""}>
                              <SiteModePicker
                                value={
                                  content.siteMode ||
                                  (selected ? "system" : undefined)
                                }
                                anyFile={anyFile}
                                onChange={(mode) =>
                                  selected || dirty
                                    ? change("siteMode", mode)
                                    : setContent({ ...content, siteMode: mode })
                                }
                              />
                            </div>
                          </section>
                          {modeChosen && (
                            <>
                              <section
                                className="editor-section"
                                id="work-info"
                              >
                                <h2>
                                  <span className="section-number">
                                    {partNumber("work-info")}
                                  </span>
                                  ข้อมูลชุดผลงาน
                                </h2>
                                <label>
                                  ชื่อชุดผลงาน
                                  <input
                                    value={content.title}
                                    onChange={(e) =>
                                      change("title", e.target.value)
                                    }
                                    required
                                    maxLength={200}
                                  />
                                </label>
                                <label>
                                  ประเภทผลงาน
                                  <select
                                    required
                                    value={
                                      workTypes.includes(content.workType)
                                        ? content.workType
                                        : ""
                                    }
                                    onChange={(e) =>
                                      change("workType", e.target.value)
                                    }
                                  >
                                    <option value="">
                                      {/* An older work may hold a type that is no longer offered. */}
                                      {typeLabels[content.workType] &&
                                      !workTypes.includes(content.workType)
                                        ? `เลือกประเภทผลงาน (เดิม: ${typeLabels[content.workType]})`
                                        : "เลือกประเภทผลงาน"}
                                    </option>
                                    {workTypes.map((type) => (
                                      <option key={type} value={type}>
                                        {typeLabels[type]}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <label>
                                  สถานศึกษา / หน่วยงาน
                                  <select
                                    required
                                    disabled={Boolean(selected)}
                                    value={content.schoolId}
                                    onChange={(e) =>
                                      change("schoolId", e.target.value)
                                    }
                                  >
                                    <option value="">
                                      เลือกสถานศึกษาหรือหน่วยงาน
                                    </option>
                                    <SchoolOptions schools={list.schools} />
                                  </select>
                                </label>
                                <label>
                                  กลุ่มสาระการเรียนรู้
                                  <select
                                    value={content.subjectGroup || ""}
                                    onChange={(e) =>
                                      change("subjectGroup", e.target.value)
                                    }
                                    required={!district}
                                  >
                                    <option value="">
                                      {district
                                        ? "ไม่ระบุกลุ่มสาระ"
                                        : "เลือกกลุ่มสาระการเรียนรู้"}
                                    </option>
                                    {subjectGroups.map((name) => (
                                      <option key={name} value={name}>
                                        {name}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                                <div className="form-grid">
                                  <label>
                                    {district
                                      ? "เรื่อง / งานที่เกี่ยวข้อง (ไม่บังคับ)"
                                      : content.subjectGroup === activityGroup
                                        ? "ชื่อกิจกรรม"
                                        : "รายวิชา"}
                                    <input
                                      value={content.subject}
                                      onChange={(e) =>
                                        change("subject", e.target.value)
                                      }
                                      required={!district}
                                      maxLength={100}
                                      placeholder={
                                        content.subjectGroup === activityGroup
                                          ? "เช่น แนะแนว ลูกเสือ ชุมนุม"
                                          : ""
                                      }
                                    />
                                  </label>
                                  {!district && (
                                    <label>
                                      ระดับชั้น
                                      <select
                                        value={content.gradeLevel}
                                        onChange={(e) =>
                                          change("gradeLevel", e.target.value)
                                        }
                                        required
                                      >
                                        <option value="">เลือกระดับชั้น</option>
                                        {gradeLevels.map((grade) => (
                                          <option key={grade} value={grade}>
                                            ชั้น{grade}
                                          </option>
                                        ))}
                                      </select>
                                    </label>
                                  )}
                                  <label>
                                    ภาคเรียน
                                    <select
                                      required
                                      value={content.semester || ""}
                                      onChange={(e) =>
                                        change("semester", e.target.value)
                                      }
                                    >
                                      <option value="">เลือกภาคเรียน</option>
                                      {["1", "2", "all"].map((semester) => (
                                        <option key={semester} value={semester}>
                                          {semesterLabels[semester]}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                  <label>
                                    ปีการศึกษา (พ.ศ.)
                                    <input
                                      value={content.academicYear}
                                      onChange={(e) =>
                                        change("academicYear", e.target.value)
                                      }
                                      required
                                      pattern="25[0-9]{2}"
                                      inputMode="numeric"
                                      maxLength={4}
                                    />
                                  </label>
                                </div>
                                <details className="optional-texts">
                                  <summary>
                                    ข้อความประกอบเพิ่มเติม (ไม่บังคับ)
                                    {(content.description ||
                                      content.objectives ||
                                      content.results) && (
                                      <span className="muted">
                                        {" "}
                                        · มีข้อความแล้ว
                                      </span>
                                    )}
                                  </summary>
                                  <p className="muted">
                                    {ownSite
                                      ? "ข้อความนี้แสดงใต้ปุ่มเปิดเว็บไซต์ กรอกเมื่อต้องการคำอธิบายเพิ่ม"
                                      : "หน้าเว็บสร้างจากไฟล์ที่แนบอยู่แล้ว กรอกส่วนนี้เมื่อต้องการคำอธิบายเพิ่ม"}
                                  </p>
                                  <label>
                                    ภาพรวมการจัดการเรียนรู้
                                    <textarea
                                      rows={3}
                                      maxLength={4000}
                                      value={content.description}
                                      onChange={(e) =>
                                        change("description", e.target.value)
                                      }
                                    />
                                  </label>
                                  <label>
                                    วัตถุประสงค์การเรียนรู้
                                    <textarea
                                      rows={3}
                                      maxLength={3000}
                                      value={content.objectives}
                                      onChange={(e) =>
                                        change("objectives", e.target.value)
                                      }
                                    />
                                  </label>
                                  <label>
                                    ผลที่เกิดกับผู้เรียน / บันทึกหลังสอน
                                    <textarea
                                      rows={3}
                                      maxLength={3000}
                                      value={content.results}
                                      onChange={(e) =>
                                        change("results", e.target.value)
                                      }
                                    />
                                  </label>
                                </details>
                              </section>
                              {ownSite && (
                                <section
                                  className="editor-section"
                                  id="work-site"
                                >
                                  <h2>
                                    <span className="section-number">
                                      {partNumber("work-site")}
                                    </span>
                                    เว็บไซต์ของฉัน
                                  </h2>
                                  <OwnSiteFields
                                    content={content}
                                    schoolName={schoolName}
                                    change={change}
                                  />
                                  {!showFiles && !readonly && (
                                    <button
                                      type="button"
                                      className="secondary-button extra-files"
                                      onClick={() => setExtraFiles(true)}
                                    >
                                      <Paperclip size={16} /> แนบไฟล์เพิ่มเติมด้วย
                                      (ไม่บังคับ)
                                    </button>
                                  )}
                                </section>
                              )}
                              {showFiles && (
                                <section
                                  className="editor-section"
                                  id="work-files"
                                >
                                  <h2>
                                    <span className="section-number">
                                      {partNumber("work-files")}
                                    </span>
                                    {ownSite
                                      ? "ไฟล์เพิ่มเติม (ไม่บังคับ)"
                                      : fileOnly
                                        ? "ไฟล์ผลงาน"
                                        : "ไฟล์และหัวข้อในหน้าเว็บ"}
                                  </h2>
                                  <p className="muted">
                                    แนบได้ทุกประเภทไฟล์ (ไม่เกิน 20 MB ต่อไฟล์)
                                    หรือวางลิงก์ Google Drive, YouTube, Canva
                                    ระบบแสดงเอกสารในหน้าเว็บให้เลย และจัดรูปภาพแถวละ
                                    3 ภาพ
                                    {anyFile &&
                                      !ownSite &&
                                      (fileOnly
                                        ? ` · ${typeLabels[content.workType]} แนบเฉพาะไฟล์ผลงานอย่างน้อย 1 รายการ ไม่ต้องมีแผนการสอนและสื่อ`
                                        : " · บุคลากรเขตแนบไฟล์หรือลิงก์อะไรก็ได้อย่างน้อย 1 รายการก่อนส่งตรวจ")}
                                  </p>
                                  {sectionList(content.sections, locked)
                                    .filter((section) =>
                                      shownSections.includes(section.category),
                                    )
                                    .map((section, sectionIndex, sections) => {
                                      const items = content.attachments.filter(
                                        (a) => a.category === section.category,
                                      );
                                      const label =
                                        categoryLabels[section.category];
                                      return (
                                        <div
                                          className={`attachment-group${section.hidden ? " is-hidden" : ""}`}
                                          key={section.category}
                                        >
                                          <div className="attachment-heading">
                                            <label className="section-title-editor">
                                              <span className="section-number">
                                                {String(
                                                  sectionIndex + 1,
                                                ).padStart(2, "0")}
                                              </span>
                                              <input
                                                aria-label={`ชื่อหัวข้อ ${label}`}
                                                value={section.title}
                                                placeholder={label}
                                                maxLength={120}
                                                onChange={(e) =>
                                                  updateSection(
                                                    section.category,
                                                    {
                                                      title: e.target.value,
                                                    },
                                                  )
                                                }
                                              />
                                            </label>
                                            <div className="section-tools">
                                              {sections.length > 1 && (
                                                <>
                                                  <button
                                                    type="button"
                                                    className="icon-button"
                                                    aria-label={`เลื่อนหัวข้อ ${label} ขึ้น`}
                                                    title="เลื่อนหัวข้อขึ้น"
                                                    disabled={
                                                      sectionIndex === 0
                                                    }
                                                    onClick={() =>
                                                      change(
                                                        "sections",
                                                        moveSection(
                                                          content.sections,
                                                          section.category,
                                                          -1,
                                                          locked,
                                                          shownSections,
                                                        ),
                                                      )
                                                    }
                                                  >
                                                    <ArrowUp size={16} />
                                                  </button>
                                                  <button
                                                    type="button"
                                                    className="icon-button"
                                                    aria-label={`เลื่อนหัวข้อ ${label} ลง`}
                                                    title="เลื่อนหัวข้อลง"
                                                    disabled={
                                                      sectionIndex ===
                                                      sections.length - 1
                                                    }
                                                    onClick={() =>
                                                      change(
                                                        "sections",
                                                        moveSection(
                                                          content.sections,
                                                          section.category,
                                                          1,
                                                          locked,
                                                          shownSections,
                                                        ),
                                                      )
                                                    }
                                                  >
                                                    <ArrowDown size={16} />
                                                  </button>
                                                </>
                                              )}
                                              {locked.includes(
                                                section.category,
                                              ) ||
                                              (fileOnly &&
                                                !ownSite &&
                                                sections.length === 1 &&
                                                !section.hidden) ? (
                                                <span className="required-mark">
                                                  จำเป็นก่อนส่งตรวจ
                                                </span>
                                              ) : (
                                                <label className="checkbox-label">
                                                  <input
                                                    type="checkbox"
                                                    checked={section.hidden}
                                                    onChange={(e) =>
                                                      updateSection(
                                                        section.category,
                                                        {
                                                          hidden:
                                                            e.target.checked,
                                                        },
                                                      )
                                                    }
                                                  />
                                                  ซ่อนในหน้าเผยแพร่
                                                </label>
                                              )}
                                              {!readonly && (
                                                <button
                                                  type="button"
                                                  className="secondary-button"
                                                  disabled={
                                                    content.attachments
                                                      .length >= maxAttachments
                                                  }
                                                  onClick={() => {
                                                    setFileCount(0);
                                                    setCategory(
                                                      section.category,
                                                    );
                                                    setSource(
                                                      selected
                                                        ? "file"
                                                        : "link",
                                                    );
                                                    setAttachmentOpen(true);
                                                  }}
                                                >
                                                  <Plus size={16} /> เพิ่มไฟล์ /
                                                  ลิงก์
                                                </button>
                                              )}
                                            </div>
                                          </div>
                                          {items.map((item, itemIndex) => (
                                            <div
                                              className="attachment-row attachment-row--editable"
                                              key={item.id}
                                            >
                                              <Paperclip size={17} />
                                              <div className="attachment-fields">
                                                <input
                                                  aria-label="ชื่อรายการที่แสดงในหน้าเว็บ"
                                                  value={item.title}
                                                  required
                                                  maxLength={200}
                                                  onChange={(e) =>
                                                    updateAttachment(item.id, {
                                                      title: e.target.value,
                                                    })
                                                  }
                                                />
                                                <textarea
                                                  aria-label={`คำอธิบายใต้ ${item.title}`}
                                                  rows={2}
                                                  maxLength={500}
                                                  placeholder="คำอธิบายสั้น ๆ ใต้ไฟล์ (ไม่บังคับ)"
                                                  value={item.note || ""}
                                                  onChange={(e) =>
                                                    updateAttachment(item.id, {
                                                      note: e.target.value,
                                                    })
                                                  }
                                                />
                                                <span>
                                                  {item.fileId
                                                    ? [
                                                        item.fileName,
                                                        formatBytes(item.size),
                                                      ]
                                                        .filter(Boolean)
                                                        .join(" · ") || "ไฟล์แนบ"
                                                    : item.url}
                                                </span>
                                              </div>
                                              <div className="attachment-row-tools">
                                                <button
                                                  type="button"
                                                  className="icon-button"
                                                  aria-label={`เลื่อน ${item.title} ขึ้น`}
                                                  title="เลื่อนขึ้น"
                                                  disabled={itemIndex === 0}
                                                  onClick={() =>
                                                    change(
                                                      "attachments",
                                                      moveAttachment(
                                                        content.attachments,
                                                        item.id,
                                                        -1,
                                                      ),
                                                    )
                                                  }
                                                >
                                                  <ArrowUp size={15} />
                                                </button>
                                                <button
                                                  type="button"
                                                  className="icon-button"
                                                  aria-label={`เลื่อน ${item.title} ลง`}
                                                  title="เลื่อนลง"
                                                  disabled={
                                                    itemIndex ===
                                                    items.length - 1
                                                  }
                                                  onClick={() =>
                                                    change(
                                                      "attachments",
                                                      moveAttachment(
                                                        content.attachments,
                                                        item.id,
                                                        1,
                                                      ),
                                                    )
                                                  }
                                                >
                                                  <ArrowDown size={15} />
                                                </button>
                                                {item.fileId ? (
                                                  <FileDownloadButton
                                                    workId={selected?.id || ""}
                                                    item={item}
                                                    preview
                                                  />
                                                ) : (
                                                  attachmentHref("", item) && (
                                                    <a
                                                      className="resource-open"
                                                      href={attachmentHref(
                                                        "",
                                                        item,
                                                      )}
                                                      target="_blank"
                                                      rel="noopener noreferrer"
                                                      title={`เปิด ${item.title}`}
                                                    >
                                                      <ExternalLink size={17} />
                                                      <span>เปิดเนื้อหา</span>
                                                    </a>
                                                  )
                                                )}
                                                <label className="checkbox-label">
                                                  <input
                                                    type="checkbox"
                                                    checked={item.isPublic}
                                                    onChange={(e) =>
                                                      updateAttachment(
                                                        item.id,
                                                        {
                                                          isPublic:
                                                            e.target.checked,
                                                        },
                                                      )
                                                    }
                                                  />
                                                  เผยแพร่
                                                </label>
                                                {!readonly && (
                                                  <button
                                                    type="button"
                                                    className="icon-button"
                                                    aria-label={`ลบ ${item.title}`}
                                                    title="ลบรายการ"
                                                    onClick={() =>
                                                      change(
                                                        "attachments",
                                                        content.attachments.filter(
                                                          (a) =>
                                                            a.id !== item.id,
                                                        ),
                                                      )
                                                    }
                                                  >
                                                    <Trash2 size={16} />
                                                  </button>
                                                )}
                                              </div>
                                            </div>
                                          ))}
                                          {!items.length && (
                                            <p className="muted">
                                              ยังไม่มีไฟล์ในหัวข้อนี้
                                            </p>
                                          )}
                                        </div>
                                      );
                                    })}
                                </section>
                              )}
                              <section
                                className="editor-section"
                                id="work-style"
                              >
                                <h2>
                                  <span className="section-number">
                                    {partNumber("work-style")}
                                  </span>
                                  รูปแบบและสีสันของหน้าเว็บ
                                </h2>
                                <StylePicker
                                  content={content}
                                  change={change}
                                />
                              </section>
                            </>
                          )}
                        </fieldset>
                      </form>
                      {attachmentOpen && !readonly && (
                        <form
                          ref={attachmentForm}
                          className="attachment-form"
                          onSubmit={addAttachment}
                        >
                          <div className="panel-heading">
                            <h2>{fileOnly ? "เพิ่มไฟล์ผลงาน" : "เพิ่มหลักฐาน"}</h2>
                            <button
                              type="button"
                              className="icon-button"
                              title="ปิด"
                              aria-label="ปิดแบบฟอร์มแนบหลักฐาน"
                              onClick={() => setAttachmentOpen(false)}
                            >
                              <X size={18} />
                            </button>
                          </div>
                          <div className="form-grid">
                            {shownSections.length > 1 && (
                              <label>
                                ประเภทหลักฐาน
                                <select
                                  value={attachTo}
                                  onChange={(e) => setCategory(e.target.value)}
                                >
                                  {shownSections.map((key) => (
                                    <option key={key} value={key}>
                                      {categoryLabels[key]}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            )}
                            <label>
                              ชื่อรายการที่แสดงในหน้าเว็บ
                              <input
                                name="title"
                                required={source === "link"}
                                maxLength={200}
                                disabled={source === "file" && fileCount > 1}
                                placeholder={
                                  source === "file"
                                    ? fileCount > 1
                                      ? "ใช้ชื่อไฟล์ แก้ทีหลังได้"
                                      : "เว้นว่างเพื่อใช้ชื่อไฟล์"
                                    : ""
                                }
                              />
                            </label>
                          </div>
                          <div className="segmented-control">
                            <label>
                              <input
                                type="radio"
                                name="source"
                                value="link"
                                checked={source === "link"}
                                onChange={() => setSource("link")}
                              />
                              ลิงก์
                            </label>
                            <label>
                              <input
                                type="radio"
                                name="source"
                                value="file"
                                checked={source === "file"}
                                onChange={() => setSource("file")}
                                disabled={!selected}
                              />
                              ไฟล์จากเครื่อง
                            </label>
                          </div>
                          {!selected && (
                            <p className="muted">
                              ต้องการแนบไฟล์จากเครื่อง ให้กด “บันทึกฉบับร่าง” ก่อน 1 ครั้ง
                            </p>
                          )}
                          {source === "link" ? (
                            <label>
                              URL ของเอกสารหรือสื่อ
                              <input
                                name="url"
                                type="url"
                                required
                                placeholder="https://"
                                maxLength={2000}
                              />
                              <span className="muted">
                                Google Drive, Docs, Slides, YouTube และ Canva
                                แสดงในหน้าเว็บได้เลย (ตั้งแชร์เป็น “ทุกคนที่มีลิงก์ดูได้”)
                              </span>
                            </label>
                          ) : (
                            <label>
                              เลือกไฟล์
                              <input
                                name="file"
                                type="file"
                                required
                                multiple
                                onChange={(e) =>
                                  setFileCount(e.target.files?.length || 0)
                                }
                              />
                              <span className="muted">
                                ได้ทุกประเภทไฟล์ ไม่เกิน 20 MB ต่อไฟล์
                                เลือกพร้อมกันหลายไฟล์ได้ เช่น รูปกิจกรรม
                              </span>
                            </label>
                          )}
                          <label>
                            คำอธิบายใต้ไฟล์ (ไม่บังคับ)
                            <textarea
                              name="note"
                              rows={2}
                              maxLength={500}
                              disabled={source === "file" && fileCount > 1}
                            />
                          </label>
                          <label className="checkbox-label">
                            <input
                              name="isPublic"
                              type="checkbox"
                              key={`${attachTo}-${anyFile}`}
                              defaultChecked={
                                anyFile ||
                                attachTo === "PLAN" ||
                                attachTo === "MEDIA"
                              }
                            />
                            อนุญาตเผยแพร่หลักฐานนี้สาธารณะ
                          </label>
                          {upload && (
                            <div className="upload-progress" role="status">
                              <progress value={upload.value} max={1} />
                              <span>
                                {upload.label}กำลังอัปโหลด{" "}
                                {Math.round(upload.value * 100)}% ·
                                กรุณาอย่าปิดหน้านี้
                              </span>
                            </div>
                          )}
                          <button className="primary-button" disabled={busy}>
                            {busy ? (
                              <LoaderCircle className="spin" size={17} />
                            ) : (
                              <Paperclip size={17} />
                            )}
                            {busy
                              ? "กำลังบันทึก"
                              : source === "file"
                                ? "อัปโหลดและบันทึก"
                                : "เพิ่มลิงก์"}
                          </button>
                        </form>
                      )}
                      {selected?.history && selected.history.length > 0 && (
                        <section className="editor-section" id="work-history">
                          <h2>ประวัติการดำเนินงาน</h2>
                          <ol className="history-list">
                            {selected.history
                              .slice()
                              .reverse()
                              .map((h, i) => (
                                <li key={i}>
                                  <strong>
                                    {(
                                      {
                                        SAVE: "บันทึกฉบับร่าง",
                                        PUBLISH: "เผยแพร่",
                                        UNPUBLISH: "ปิดการเผยแพร่",
                                        SUBMIT_SCHOOL: isDistrictOffice(
                                          selected.content.schoolName,
                                        )
                                          ? "ส่งหน่วยงานตรวจ"
                                          : "ส่งโรงเรียนตรวจ",
                                        SUBMIT_DISTRICT: "ส่งเขตตรวจ",
                                        APPROVE: "รับรอง",
                                        RETURN: "ส่งกลับแก้ไข",
                                        REJECT: "ไม่รับรอง",
                                        WITHDRAW: "ถอนคำขอตรวจ",
                                      } as Record<string, string>
                                    )[h.action] || h.action}
                                  </strong>
                                  <span>
                                    {new Date(h.createdAt).toLocaleString(
                                      "th-TH",
                                    )}{" "}
                                    · {h.role}
                                  </span>
                                  {h.comment && <p>{h.comment}</p>}
                                </li>
                              ))}
                          </ol>
                        </section>
                      )}
                    </div>
                    {modeChosen && (
                      <aside className="editor-actions">
                        <h2>สถานะและลิงก์ผลงาน</h2>
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={() => setPreviewOpen(true)}
                        >
                          <Eye size={17} /> ดูตัวอย่างหน้าเว็บ
                        </button>
                        {selected && (
                          <>
                            <span className="approval-badge">
                              {approvalLabel(
                                selected.approvalStatus,
                                selected.content.schoolName,
                              )}
                            </span>
                            <p>
                              {selected.isPublic
                                ? "เผยแพร่สาธารณะแล้ว"
                                : "ยังไม่เผยแพร่สาธารณะ"}
                            </p>
                            {selected.isPublic &&
                              selected.publishedVersionId !==
                                selected.versionId && (
                                <p className="version-warning">
                                  หน้าเผยแพร่ยังเป็นรุ่นก่อนหน้า
                                </p>
                              )}
                          </>
                        )}
                        {owner && (
                          <button
                            form="work-form"
                            className="primary-button"
                            disabled={busy || readonly}
                          >
                            <Save size={17} />
                            {busy ? "กำลังดำเนินการ" : "บันทึกฉบับร่าง"}
                          </button>
                        )}
                        {selected && (
                          <>
                            <a
                              className="secondary-button"
                              href={`/works/${selected.id}?preview=1`}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Eye size={17} />
                              ดูฉบับบันทึกล่าสุด
                            </a>
                            <button
                              className="secondary-button"
                              onClick={() => void copyLink(true)}
                            >
                              <Copy size={17} />
                              คัดลอกลิงก์ส่งตรวจ
                            </button>
                            {owner && (
                              <>
                                <button
                                  className="secondary-button"
                                  disabled={
                                    busy ||
                                    dirty ||
                                    selected.approvalStatus !==
                                      "DISTRICT_APPROVED"
                                  }
                                  title={
                                    selected.approvalStatus ===
                                    "DISTRICT_APPROVED"
                                      ? "เผยแพร่รุ่นที่โรงเรียนและเขตรับรองแล้ว"
                                      : "ต้องผ่านโรงเรียนและเขตก่อนเผยแพร่"
                                  }
                                  onClick={() => void command("PUBLISH")}
                                >
                                  <Globe2 size={17} />
                                  {selected.isPublic
                                    ? "อัปเดตหน้าเผยแพร่"
                                    : "เผยแพร่หน้าเว็บไซต์"}
                                </button>
                                {selected.approvalStatus !==
                                  "DISTRICT_APPROVED" && (
                                  <p className="muted">
                                    รอรับรองจากโรงเรียนและเขตก่อนเผยแพร่สาธารณะ
                                  </p>
                                )}
                                {selected.isPublic && (
                                  <>
                                    <a
                                      className="text-link"
                                      href={`/works/${selected.id}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                    >
                                      <Eye size={17} />
                                      เปิดหน้าเผยแพร่
                                    </a>
                                    <button
                                      className="text-link"
                                      onClick={() => void copyLink(false)}
                                    >
                                      <Copy size={17} />
                                      คัดลอกลิงก์สาธารณะ
                                    </button>
                                    <button
                                      className="text-link danger-text"
                                      disabled={busy || dirty}
                                      onClick={() => void command("UNPUBLISH")}
                                    >
                                      ปิดการเผยแพร่
                                    </button>
                                  </>
                                )}
                                {["DRAFT", "RETURNED", "REJECTED"].includes(
                                  selected.approvalStatus,
                                ) && (
                                  <button
                                    className="primary-button"
                                    disabled={busy || dirty}
                                    onClick={() =>
                                      void command("SUBMIT_SCHOOL")
                                    }
                                  >
                                    <Send size={17} />
                                    {isDistrictOffice(
                                      selected.content.schoolName,
                                    )
                                      ? "ส่งหน่วยงานตรวจ"
                                      : "ส่งโรงเรียนตรวจ"}
                                  </button>
                                )}
                                {selected.approvalStatus ===
                                  "SCHOOL_APPROVED" && (
                                  <button
                                    className="primary-button"
                                    disabled={busy || dirty}
                                    onClick={() =>
                                      void command("SUBMIT_DISTRICT")
                                    }
                                  >
                                    <Send size={17} />
                                    ส่งเขตตรวจ
                                  </button>
                                )}
                                {pending && (
                                  <button
                                    className="secondary-button"
                                    disabled={busy}
                                    onClick={() => void command("WITHDRAW")}
                                  >
                                    <RotateCcw size={17} />
                                    ถอนคำขอตรวจ
                                  </button>
                                )}
                              </>
                            )}
                            {!owner && pending && (
                              <div className="review-actions">
                                <label>
                                  ความคิดเห็นผู้ตรวจ
                                  <textarea
                                    rows={4}
                                    maxLength={2000}
                                    value={comment}
                                    onChange={(e) => setComment(e.target.value)}
                                  />
                                </label>
                                <button
                                  className="primary-button"
                                  disabled={busy}
                                  onClick={() => void command("APPROVE")}
                                >
                                  <Check size={17} />
                                  รับรองผลงาน
                                </button>
                                <button
                                  className="secondary-button"
                                  disabled={busy || !comment.trim()}
                                  onClick={() => void command("RETURN")}
                                >
                                  <RotateCcw size={17} />
                                  ส่งกลับแก้ไข
                                </button>
                                <button
                                  className="text-link danger-text"
                                  disabled={busy || !comment.trim()}
                                  onClick={() => void command("REJECT")}
                                >
                                  <X size={17} />
                                  ไม่รับรอง
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </aside>
                    )}
                  </div>
                </>
              )}
            </>
          )}
          {previewOpen && (
            <dialog
              ref={previewDialog}
              className="work-preview-dialog"
              onClose={() => setPreviewOpen(false)}
            >
              <div className="preview-dialog-toolbar">
                <strong>
                  {dirty ? "ตัวอย่างหน้าเว็บที่ยังไม่บันทึก" : "ตัวอย่างหน้าเว็บผลงาน"}
                </strong>
                <button
                  type="button"
                  autoFocus
                  className="icon-button"
                  title="ปิดตัวอย่าง"
                  aria-label="ปิดตัวอย่าง"
                  onClick={() => previewDialog.current?.close()}
                >
                  <X size={20} />
                </button>
              </div>
              <WorkView
                preview
                work={{
                  id: selected?.id || "",
                  content: {
                    ...content,
                    authorName: content.authorName || user?.displayName || "",
                    schoolName,
                  },
                  versionId: selected?.versionId || "",
                  approvalStatus: dirty
                    ? "DRAFT"
                    : selected?.approvalStatus || "DRAFT",
                  isPublic: false,
                }}
              />
            </dialog>
          )}
        </main>
        <SiteFooter />
      </div>
    </div>
  );
}

function AdminPanel({
  data,
  busy,
  onSubmit,
}: {
  data: AdminData;
  busy: boolean;
  onSubmit: (action: string, payload: unknown) => Promise<boolean>;
}) {
  const [role, setRole] = useState("TEACHER");
  return (
    <div className="admin-panel">
      <section className="editor-section">
        <h2>
          <SchoolIcon size={19} />
          สถานศึกษา
        </h2>
        <form
          className="admin-form"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const values = new FormData(form);
            void onSubmit("saveSchool", {
              code: values.get("code"),
              name: values.get("name"),
            }).then((ok) => {
              if (ok) form.reset();
            });
          }}
        >
          <label>
            รหัสโรงเรียน
            <input name="code" required maxLength={30} />
          </label>
          <label>
            ชื่อโรงเรียน
            <input name="name" required maxLength={200} />
          </label>
          <button className="primary-button" disabled={busy}>
            <Plus size={17} />
            เพิ่มโรงเรียน
          </button>
        </form>
        {[
          {
            title: "สำนักงานเขตพื้นที่",
            items: data.schools.filter((s) => isDistrictOffice(s.name)),
          },
          {
            title: "โรงเรียนในสังกัด",
            items: data.schools.filter((s) => !isDistrictOffice(s.name)),
          },
        ]
          .filter((group) => group.items.length)
          .map((group) => (
            <div className="admin-school-group" key={group.title}>
              <h3>
                {group.title} <span>{group.items.length} แห่ง</span>
              </h3>
              <ul className="admin-school-list">
                {group.items.map((s) => (
                  <li key={s.id}>
                    <strong>{s.name}</strong>
                    <span>{s.code}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </section>
      <section className="editor-section">
        <h2>
          <UsersRound size={19} />
          บัญชีผู้ใช้
        </h2>
        <form
          className="admin-form"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const values = new FormData(form);
            void onSubmit("createUser", {
              displayName: values.get("name"),
              email: values.get("email"),
              role,
              schoolId: values.get("schoolId"),
            }).then((ok) => {
              if (ok) form.reset();
            });
          }}
        >
          <label>
            ชื่อ-สกุล
            <input name="name" required maxLength={150} />
          </label>
          <label>
            อีเมล
            <input name="email" type="email" required maxLength={254} />
          </label>
          <label>
            บทบาท
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="TEACHER">ครู</option>
              <option value="SCHOOL_ADMIN">ผู้ตรวจระดับโรงเรียน</option>
              <option value="SUPERVISOR">ศึกษานิเทศก์ / ผู้ตรวจระดับเขต</option>
              <option value="AREA_ADMIN">ผู้ดูแลระดับเขต</option>
            </select>
          </label>
          <label>
            สถานศึกษา / หน่วยงาน
            <select
              name="schoolId"
              required={["TEACHER", "SCHOOL_ADMIN"].includes(role)}
            >
              <option value="">เลือกสถานศึกษาหรือหน่วยงาน</option>
              <SchoolOptions schools={data.schools} />
            </select>
          </label>
          <p className="muted">
            สมาชิกเข้าสู่ระบบด้วยบัญชี Google ของอีเมลนี้ ระบบผูกบัญชีให้ในครั้งแรก
          </p>
          <button className="primary-button" disabled={busy}>
            <Plus size={17} />
            สร้างบัญชี
          </button>
        </form>
        <div className="admin-user-list">
          {data.users.map((u) => (
            <div key={u.userId}>
              <strong>{u.displayName}</strong>
              <span>{u.email}</span>
              <small
                className={u.googleLinked ? "google-linked" : "google-pending"}
              >
                {u.googleLinked ? "ผูกบัญชี Google แล้ว" : "รอเข้าสู่ระบบครั้งแรก"}
              </small>
              <small>
                {(
                  {
                    SUPER_ADMIN: "ผู้ดูแลระบบ",
                    TEACHER: "ครู",
                    SCHOOL_ADMIN: "ผู้ตรวจโรงเรียน",
                    SUPERVISOR: "ศึกษานิเทศก์",
                    AREA_ADMIN: "ผู้ดูแลเขต",
                  } as Record<string, string>
                )[u.role] || u.role}
              </small>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
