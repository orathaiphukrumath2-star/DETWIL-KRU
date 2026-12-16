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
  Palette,
} from "lucide-react";
import {
  approvalLabel,
  categoryLabels,
  isDistrictOffice,
  typeLabels,
  type Attachment,
  type Identity,
  type School,
  type Work,
  type WorkContent,
  roleLabels,
  type Workspace,
} from "@/lib/works";
import { MemberAdmin, MemberProfile } from "@/components/Membership";
import { memberApi as api, MemberApiError } from "@/lib/workClient";
import { WorkView } from "@/components/WorkView";
import { FileDownloadButton } from "@/components/AttachmentViewer";
import { SiteFooter } from "@/components/DeveloperCredit";
import { GoogleSignInButton } from "@/components/GoogleSignIn";
import { SchoolOptions } from "@/components/SchoolOptions";
import {
  attachmentHref,
  gradeLevels,
  lockedSections,
  moveAttachment,
  moveSection,
  normalizeGrade,
  sectionList,
  updateWorkList,
  workColors,
  workThemes,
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

const blankContent = (): WorkContent => ({
  title: "",
  subject: "",
  gradeLevel: "",
  academicYear: String(new Date().getFullYear() + 543),
  workType: "lesson",
  description: "",
  objectives: "",
  results: "",
  authorName: "",
  schoolId: "",
  schoolName: "",
  attachments: [],
  sections: sectionList(),
  themeCode: "classic",
  colorCode: "teal",
});
type ListData = { items: Work[]; total: number; schools: School[] };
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
  const [list, setList] = useState<ListData>({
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
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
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
    setList((previous) =>
      updateWorkList(previous, data, created, tab === "queue"),
    );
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

  async function loadList(queue = false, start = 0) {
    const data = await api<ListData>("myWorks", { queue, offset: start });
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
          error instanceof Error
            ? error.message
            : "ตรวจสอบการเข้าสู่ระบบไม่สำเร็จ",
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
  function updateSection(category: string, patch: { title?: string; hidden?: boolean }) {
    change(
      "sections",
      sectionList(content.sections).map((section) =>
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
    if (
      dirty &&
      !window.confirm("ยังมีข้อมูลที่ไม่ได้บันทึก ออกจากผลงานนี้หรือไม่?")
    )
      return false;
    setEditing(false);
    setSelected(null);
    setDirty(false);
    setAttachmentOpen(false);
    return true;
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
        content,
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
        category,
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
        const file = data.get("file");
        if (!(file instanceof File) || !file.size || file.size > maxFileBytes)
          throw new Error(
            "กรุณาเลือกไฟล์ขนาดไม่เกิน 20 MB หรือใช้ลิงก์ Google Drive แทน",
          );
        const mime = fileMimeOf(file.name, file.type);
        if (!mime)
          throw new Error("รองรับไฟล์ PDF, PNG, JPG, WEBP, DOCX และ PPTX");
        if (!selected) throw new Error("กรุณาบันทึกฉบับร่างก่อนเพิ่มไฟล์");
        // The page shows the file name when the teacher leaves the title empty.
        const title = item.title || file.name.replace(/\.[^.]+$/, "").slice(0, 200);
        setUploadProgress(0);
        let saved: Work;
        try {
          saved =
            file.size <= fileChunkBytes
              ? await api<Work>("attachFile", {
                  id: selected.id,
                  name: file.name,
                  mime,
                  base64: await fileToBase64(file),
                  versionId: selected.versionId,
                  content,
                  category,
                  title,
                  note: item.note,
                  isPublic: item.isPublic,
                })
              : await uploadLargeFile(
                  {
                    work: selected,
                    content,
                    file,
                    mime,
                    category,
                    title,
                    note: item.note || "",
                    isPublic: item.isPublic,
                  },
                  setUploadProgress,
                );
        } finally {
          setUploadProgress(null);
        }
        acceptWork(saved);
        form.reset();
        setAttachmentOpen(false);
        setNotice("อัปโหลดไฟล์และบันทึกชุดผลงานแล้ว");
        // Start the reviewer PDF for Word/PowerPoint now, so the preview is ready sooner.
        const added = saved.content.attachments[saved.content.attachments.length - 1];
        if (added?.fileId && officeMimes.includes(added.mime || ""))
          void api("filePreview", { id: saved.id, fileId: added.fileId }).catch(
            () => undefined,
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
        preview
          ? "คัดลอกลิงก์ส่งตรวจแล้ว ผู้ตรวจต้องเข้าสู่ระบบ"
          : "คัดลอกลิงก์เผยแพร่แล้ว",
      );
    } catch {
      setError(
        "ไม่สามารถคัดลอกได้ กรุณาเปิดหน้าผลงานแล้วคัดลอก URL จากเบราว์เซอร์",
      );
    }
  }
  const owner = !selected || selected.ownerId === user?.userId;
  const pending = ["SCHOOL_PENDING", "DISTRICT_PENDING"].includes(
    selected?.approvalStatus || "",
  );
  const readonly = !owner || pending;
  async function updateMembership(action: string, payload: unknown) {
    return await perform(async () => {
      await api(action, payload);
      setAdmin(await api<AdminData>("adminData"));
      await loadList();
      setNotice("บันทึกข้อมูลสมาชิกแล้ว");
    });
  }

  return (
    <div className="studio-shell">
      <header className="studio-topbar">
        <Link href="/" className="studio-brand">
          DETWIL<span>พื้นที่จัดการผลงาน</span>
        </Link>
        <div className="studio-account">
          {user && (
            <>
              <span>{user.displayName}</span>
              <label className="role-switcher">
                <span>บทบาทที่ใช้งาน</span>
                <select
                  aria-label="สลับบทบาท"
                  value={user.activeRoleId || ""}
                  disabled={busy}
                  onChange={(event) => {
                    const roleId = event.target.value;
                    if (!leaveEditor()) return;
                    void perform(async () => {
                      const identity = await api<Identity>("switchRole", {
                        roleId,
                      });
                      setUser(identity);
                      setTab("mine");
                      setOffset(0);
                      await loadList();
                    });
                  }}
                >
                  {!user.activeRoleId && (
                    <option value="">เลือกบทบาทที่อนุมัติแล้ว</option>
                  )}
                  {user.roles
                    ?.filter((role) => role.usable)
                    .map((role) => (
                      <option key={role.id} value={role.id}>
                        {roleLabels[role.role] || role.role}
                        {role.schoolName ? ` · ${role.schoolName}` : ""}
                      </option>
                    ))}
                </select>
              </label>
              <button
                className="icon-button"
                title="ออกจากระบบ"
                aria-label="ออกจากระบบ"
                disabled={busy}
                onClick={() => {
                  if (!leaveEditor()) return;
                  void perform(async () => {
                    await api("logout");
                    setUser(null);
                  });
                }}
              >
                <LogOut size={19} />
              </button>
            </>
          )}
          <Link href="/" className="text-link">
            <ArrowLeft size={16} />
            หน้าหลัก
          </Link>
        </div>
      </header>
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
              เลือกบทบาทครูและสถานศึกษาเพื่อเริ่มจัดทำผลงาน
              สิทธิ์ผู้ตรวจรอยืนยันแยกต่างหาก
            </div>
            <MemberProfile user={user} onUser={setUser} onError={setError} />
          </>
        ) : (
          <>
            <div className="studio-heading">
              <div>
                <span className="section-kicker">WORKSPACE</span>
                <h1>
                  {editing
                    ? owner
                      ? "จัดทำชุดผลงาน"
                      : "ตรวจชุดผลงาน"
                    : "ผลงานการจัดการเรียนรู้"}
                </h1>
              </div>
              {!editing && (
                <button
                  className="primary-button"
                  disabled={busy}
                  onClick={() => {
                    setSelected(null);
                    setContent({
                      ...blankContent(),
                      schoolId: user.schoolId || list.schools[0]?.id || "",
                    });
                    setEditing(true);
                    setDirty(false);
                  }}
                >
                  <Plus size={18} />
                  สร้างชุดผลงาน
                </button>
              )}
            </div>
            {!editing ? (
              <>
                <nav className="studio-tabs" aria-label="พื้นที่ทำงาน">
                  {[
                    { id: "mine", label: "ผลงานของฉัน", icon: BookOpen },
                    { id: "profile", label: "บัญชีและบทบาท", icon: UsersRound },
                    ...([
                      "SCHOOL_ADMIN",
                      "SUPER_ADMIN",
                      "AREA_ADMIN",
                      "SUPERVISOR",
                    ].includes(user.role)
                      ? [
                          {
                            id: "queue",
                            label: "รอตรวจรับรอง",
                            icon: ShieldCheck,
                          },
                        ]
                      : []),
                    ...(user.role === "SUPER_ADMIN"
                      ? [
                          {
                            id: "admin",
                            label: "โรงเรียนและบัญชีผู้ใช้",
                            icon: UsersRound,
                          },
                        ]
                      : []),
                  ].map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      className={tab === id ? "active" : ""}
                      disabled={busy}
                      aria-current={tab === id ? "page" : undefined}
                      onClick={() => {
                        setTab(id);
                        setOffset(0);
                        void perform(async () => {
                          if (id === "admin")
                            setAdmin(await api<AdminData>("adminData"));
                          else if (id !== "profile")
                            await loadList(id === "queue");
                        });
                      }}
                    >
                      <Icon size={17} />
                      {label}
                    </button>
                  ))}
                </nav>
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
                          void perform(() => loadList(tab === "queue", offset))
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
                                {work.content.subject} ·{" "}
                                {work.content.gradeLevel} ·{" "}
                                {work.content.authorName}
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
                            : "ยังไม่มีชุดผลงาน"}
                        </h2>
                        {!list.schools.length && (
                          <p>
                            ยังไม่มีสถานศึกษาที่เปิดใช้งาน
                            กรุณาให้ผู้ดูแลเพิ่มข้อมูลโรงเรียน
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
                            void perform(() => loadList(tab === "queue", next));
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
                            void perform(() => loadList(tab === "queue", next));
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
                        void perform(() => loadList(tab === "queue", 0));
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
                <div className="editor-layout">
                  <div className="editor-main">
                    <form id="work-form" onSubmit={save}>
                      <fieldset disabled={busy || readonly}>
                        <section className="editor-section">
                          <h2>
                            <span className="section-number">01</span>
                            ข้อมูลชุดผลงาน
                          </h2>
                          <label>
                            ชื่อชุดผลงาน
                            <input
                              value={content.title}
                              onChange={(e) => change("title", e.target.value)}
                              required
                              maxLength={200}
                            />
                          </label>
                          <div className="form-grid">
                            <label>
                              รายวิชา
                              <input
                                value={content.subject}
                                onChange={(e) =>
                                  change("subject", e.target.value)
                                }
                                required
                                maxLength={100}
                              />
                            </label>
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
                            <label>
                              ประเภทผลงาน
                              <select
                                required
                                value={
                                  typeLabels[content.workType]
                                    ? content.workType
                                    : ""
                                }
                                onChange={(e) =>
                                  change("workType", e.target.value)
                                }
                              >
                                {/* An older draft may hold a type that is no longer offered. */}
                                {!typeLabels[content.workType] && (
                                  <option value="">เลือกประเภทผลงาน</option>
                                )}
                                {Object.entries(typeLabels).map(
                                  ([key, label]) => (
                                    <option key={key} value={key}>
                                      {label}
                                    </option>
                                  ),
                                )}
                              </select>
                            </label>
                          </div>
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
                              <option value="">เลือกสถานศึกษาหรือหน่วยงาน</option>
                              <SchoolOptions schools={list.schools} />
                            </select>
                          </label>
                          <details className="optional-texts">
                            <summary>
                              ข้อความประกอบเพิ่มเติม (ไม่บังคับ)
                              {(content.description ||
                                content.objectives ||
                                content.results) && (
                                <span className="muted"> · มีข้อความแล้ว</span>
                              )}
                            </summary>
                            <p className="muted">
                              หน้าเว็บสร้างจากไฟล์ที่แนบในส่วน 02 อยู่แล้ว
                              กรอกส่วนนี้เมื่อต้องการคำอธิบายเพิ่ม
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
                        <section className="editor-section">
                          <h2>
                            <span className="section-number">02</span>
                            ไฟล์และหัวข้อในหน้าเว็บ
                          </h2>
                          <p className="muted">
                            ระบบสร้างหน้าเว็บจากไฟล์ที่แนบ (PDF, รูปภาพ, DOCX,
                            PPTX ไม่เกิน 20 MB) เรียงตามหัวข้อด้านล่าง
                            เปลี่ยนชื่อหัวข้อ เลื่อนลำดับ หรือซ่อนหัวข้อได้
                            แล้วกด “ดูตัวอย่างหน้าเว็บ”
                          </p>
                          {sectionList(content.sections).map(
                            (section, sectionIndex, sections) => {
                              const items = content.attachments.filter(
                                (a) => a.category === section.category,
                              );
                              const label = categoryLabels[section.category];
                              return (
                                <div
                                  className={`attachment-group${section.hidden ? " is-hidden" : ""}`}
                                  key={section.category}
                                >
                                  <div className="attachment-heading">
                                    <label className="section-title-editor">
                                      <span className="section-number">
                                        {String(sectionIndex + 1).padStart(2, "0")}
                                      </span>
                                      <input
                                        aria-label={`ชื่อหัวข้อ ${label}`}
                                        value={section.title}
                                        placeholder={label}
                                        maxLength={120}
                                        onChange={(e) =>
                                          updateSection(section.category, {
                                            title: e.target.value,
                                          })
                                        }
                                      />
                                    </label>
                                    <div className="section-tools">
                                      <button
                                        type="button"
                                        className="icon-button"
                                        aria-label={`เลื่อนหัวข้อ ${label} ขึ้น`}
                                        title="เลื่อนหัวข้อขึ้น"
                                        disabled={sectionIndex === 0}
                                        onClick={() =>
                                          change(
                                            "sections",
                                            moveSection(content.sections, section.category, -1),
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
                                        disabled={sectionIndex === sections.length - 1}
                                        onClick={() =>
                                          change(
                                            "sections",
                                            moveSection(content.sections, section.category, 1),
                                          )
                                        }
                                      >
                                        <ArrowDown size={16} />
                                      </button>
                                      {lockedSections.includes(section.category) ? (
                                        <span className="required-mark">
                                          จำเป็นก่อนส่งตรวจ
                                        </span>
                                      ) : (
                                        <label className="checkbox-label">
                                          <input
                                            type="checkbox"
                                            checked={section.hidden}
                                            onChange={(e) =>
                                              updateSection(section.category, {
                                                hidden: e.target.checked,
                                              })
                                            }
                                          />
                                          ซ่อนในหน้าเผยแพร่
                                        </label>
                                      )}
                                      {!readonly && (
                                        <button
                                          type="button"
                                          className="secondary-button"
                                          disabled={content.attachments.length >= 20}
                                          onClick={() => {
                                            setCategory(section.category);
                                            setSource(selected ? "file" : "link");
                                            setAttachmentOpen(true);
                                          }}
                                        >
                                          <Plus size={16} /> เพิ่มไฟล์ / ลิงก์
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
                                            ? [item.fileName, formatBytes(item.size)]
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
                                              moveAttachment(content.attachments, item.id, -1),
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
                                          disabled={itemIndex === items.length - 1}
                                          onClick={() =>
                                            change(
                                              "attachments",
                                              moveAttachment(content.attachments, item.id, 1),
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
                                              href={attachmentHref("", item)}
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
                                              updateAttachment(item.id, {
                                                isPublic: e.target.checked,
                                              })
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
                                                  (a) => a.id !== item.id,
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
                                    <p className="muted">ยังไม่มีไฟล์ในหัวข้อนี้</p>
                                  )}
                                </div>
                              );
                            },
                          )}
                        </section>
                        <section className="editor-section">
                          <h2>
                            <span className="section-number">03</span>
                            <Palette size={20} /> รูปแบบนำเสนอผลงาน
                          </h2>
                          <label>
                            ธีมหน้าเว็บไซต์
                            <select
                              value={content.themeCode || "classic"}
                              onChange={(event) =>
                                change("themeCode", event.target.value)
                              }
                            >
                              {workThemes.map((theme) => (
                                <option key={theme.code} value={theme.code}>
                                  {theme.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <fieldset className="color-picker">
                            <legend>สีหลัก</legend>
                            <div className="color-swatches">
                              {workColors.map((color) => (
                                <label key={color.code} title={color.name}>
                                  <input
                                    type="radio"
                                    name="work-color"
                                    value={color.code}
                                    checked={
                                      (content.colorCode || "teal") ===
                                      color.code
                                    }
                                    onChange={() =>
                                      change("colorCode", color.code)
                                    }
                                  />
                                  <span
                                    className="color-dot"
                                    style={{ backgroundColor: color.color }}
                                  />
                                  <span>{color.name}</span>
                                </label>
                              ))}
                            </div>
                          </fieldset>
                        </section>
                      </fieldset>
                    </form>
                    {attachmentOpen && !readonly && (
                      <form
                        ref={attachmentForm}
                        className="attachment-form"
                        onSubmit={addAttachment}
                      >
                        <div className="panel-heading">
                          <h2>เพิ่มหลักฐาน</h2>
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
                          <label>
                            ประเภทหลักฐาน
                            <select
                              value={category}
                              onChange={(e) => setCategory(e.target.value)}
                            >
                              {Object.entries(categoryLabels).map(
                                ([key, label]) => (
                                  <option key={key} value={key}>
                                    {label}
                                  </option>
                                ),
                              )}
                            </select>
                          </label>
                          <label>
                            ชื่อรายการที่แสดงในหน้าเว็บ
                            <input
                              name="title"
                              required={source === "link"}
                              maxLength={200}
                              placeholder={
                                source === "file" ? "เว้นว่างเพื่อใช้ชื่อไฟล์" : ""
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
                            ไฟล์ (ไม่เกิน 20 MB)
                          </label>
                        </div>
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
                          </label>
                        ) : (
                          <label>
                            เลือกไฟล์
                            <input
                              name="file"
                              type="file"
                              required
                              accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.pptx"
                            />
                          </label>
                        )}
                        <label>
                          คำอธิบายใต้ไฟล์ (ไม่บังคับ)
                          <textarea name="note" rows={2} maxLength={500} />
                        </label>
                        <label className="checkbox-label">
                          <input
                            name="isPublic"
                            type="checkbox"
                            key={category}
                            defaultChecked={
                              category === "PLAN" || category === "MEDIA"
                            }
                          />
                          อนุญาตเผยแพร่หลักฐานนี้สาธารณะ
                        </label>
                        {uploadProgress !== null && (
                          <div className="upload-progress" role="status">
                            <progress value={uploadProgress} max={1} />
                            <span>
                              กำลังอัปโหลด {Math.round(uploadProgress * 100)}%
                              · กรุณาอย่าปิดหน้านี้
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
                      <section className="editor-section">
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
                                selected.approvalStatus !== "DISTRICT_APPROVED"
                              }
                              title={
                                selected.approvalStatus === "DISTRICT_APPROVED"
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
                                onClick={() => void command("SUBMIT_SCHOOL")}
                              >
                                <Send size={17} />
                                {isDistrictOffice(selected.content.schoolName)
                                  ? "ส่งหน่วยงานตรวจ"
                                  : "ส่งโรงเรียนตรวจ"}
                              </button>
                            )}
                            {selected.approvalStatus === "SCHOOL_APPROVED" && (
                              <button
                                className="primary-button"
                                disabled={busy || dirty}
                                onClick={() => void command("SUBMIT_DISTRICT")}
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
                  schoolName:
                    content.schoolName ||
                    list.schools.find(
                      (school) => school.id === content.schoolId,
                    )?.name ||
                    "",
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
              <small className={u.googleLinked ? "google-linked" : "google-pending"}>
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
