"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  BadgeCheck,
  BookCopy,
  BookOpen,
  Building2,
  LogIn,
  ChartColumn,
  CircleCheck,
  FileCheck2,
  FlaskConical,
  Globe2,
  GraduationCap,
  LayoutDashboard,
  LibraryBig,
  Menu,
  RotateCcw,
  School,
  Search,
  ShieldCheck,
  Target,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { DeveloperCredit } from "@/components/DeveloperCredit";
import { bySubmitted, SchoolCard } from "@/components/SchoolCard";
import { useDrawer } from "@/components/useDrawer";
import { workTypeList } from "@/components/workTypeArt";
import { detwilProject } from "@/lib/detwil";
import { publicGet } from "@/lib/libraryClient";
import {
  approvalLabel,
  currentAcademicYear,
  isDistrictOffice,
  subjectGroups,
  subjectTags,
  termLabel,
  typeLabels,
  type PublicList,
  type SchoolLibrary,
} from "@/lib/works";

const navigation = [
  { id: "overview", label: "หน้าหลัก", icon: LayoutDashboard },
  { id: "dashboard", label: "ภาพรวมผลงาน", icon: ChartColumn },
  { id: "works", label: "คลังสื่อและนวัตกรรม", icon: LibraryBig },
  { id: "schools", label: "คลังสื่อและนวัตกรรมโรงเรียน", icon: School },
  // A page of its own, not a part of this page.
  {
    id: "subjects",
    label: "คลังสื่อกลุ่มสาระการเรียนรู้",
    icon: BookCopy,
    href: "/subjects",
  },
  { id: "objectives", label: "วัตถุประสงค์", icon: Target },
];

const objectives = [
  {
    icon: BookOpen,
    title: "พัฒนาสื่อและนวัตกรรมการเรียนรู้",
    text: "ส่งเสริมการสร้างและใช้สื่อ นวัตกรรม และแผนการจัดการเรียนรู้ เพื่อพัฒนาคุณภาพผู้เรียน",
    color: "teal",
  },
  {
    icon: FlaskConical,
    title: "ส่งเสริมการวิจัยของครู",
    text: "สนับสนุนการวิจัยเพื่อแก้ปัญหาและพัฒนาการจัดการเรียนรู้ เชื่อมโยงองค์ความรู้สู่การปฏิบัติในชั้นเรียน",
    color: "rose",
  },
  {
    icon: ShieldCheck,
    title: "สร้างคลังสื่อและนวัตกรรมที่มีคุณภาพ",
    text: "รวบรวม ตรวจสอบ และรับรองผลงานจากระดับครู สถานศึกษา สู่คลังระดับเขตพื้นที่การศึกษา",
    color: "blue",
  },
  {
    icon: ChartColumn,
    title: "ติดตามและต่อยอดการพัฒนา",
    text: "ใช้ข้อมูลร่วมกันในการนิเทศ ติดตาม รายงานผล และเผยแพร่แนวปฏิบัติที่ดีของสถานศึกษา",
    color: "amber",
  },
];

function AgencyLogo() {
  return (
    <div className="agency-logo-frame">
      <Image
        src="/images/agency-logos.png"
        alt="ตราสำนักงานเขตพื้นที่การศึกษามัธยมศึกษาหนองคาย และกลุ่มนิเทศ ติดตามและประเมินผลการจัดการศึกษา"
        width={196}
        height={110}
        sizes="196px"
        priority
        className="agency-logos"
      />
    </div>
  );
}

function EmptyState({
  icon: Icon,
  title,
  detail,
}: {
  icon: LucideIcon;
  title: string;
  detail?: string;
}) {
  return (
    <div className="empty-state">
      <div className="empty-state-icon">
        <Icon size={27} strokeWidth={1.5} aria-hidden="true" />
      </div>
      <strong>{title}</strong>
      {detail && <p>{detail}</p>}
    </div>
  );
}

export function Dashboard({
  connectionStatus,
}: {
  connectionStatus: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useDrawer();
  const [activeSection, setActiveSection] = useState("overview");
  const [academicYear, setAcademicYear] = useState("all");
  const [workType, setWorkType] = useState("all");
  const [subjectGroup, setSubjectGroup] = useState("all");
  const [search, setSearch] = useState("");
  const [publicData, setPublicData] = useState<PublicList | null>(null);
  const [library, setLibrary] = useState<SchoolLibrary | null>(null);
  const [libraryFailed, setLibraryFailed] = useState(false);
  const [dataError, setDataError] = useState("");
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const periodLabel =
    academicYear === "all" ? "ทุกปีการศึกษา" : `ปีการศึกษา ${academicYear}`;
  const filtered =
    workType !== "all" || subjectGroup !== "all" || search.trim() !== "";
  const years = [
    ...new Set([
      String(currentAcademicYear()),
      ...(publicData?.years || []),
      ...(library?.years || []),
    ]),
  ]
    .sort()
    .reverse();
  const schools = (library?.schools || [])
    .filter((school) => !isDistrictOffice(school.name))
    .sort(bySubmitted);

  useEffect(() => {
    setPage(1);
  }, [search, workType, subjectGroup, academicYear]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setDataError("");
    const timer = window.setTimeout(async () => {
      try {
        setPublicData(
          await publicGet<PublicList>(
            {
              search,
              type: workType,
              group: subjectGroup,
              year: academicYear,
              page: String(page),
            },
            controller.signal,
          ),
        );
      } catch (error) {
        if (!controller.signal.aborted) {
          setPublicData(null);
          setDataError(
            error instanceof Error ? error.message : "โหลดข้อมูลไม่สำเร็จ",
          );
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [academicYear, workType, subjectGroup, search, page]);
  useEffect(() => {
    const controller = new AbortController();
    setLibraryFailed(false);
    publicGet<SchoolLibrary>(
      { view: "schools", year: academicYear },
      controller.signal,
    )
      .then(setLibrary)
      .catch(() => {
        if (!controller.signal.aborted) setLibraryFailed(true);
      });
    return () => controller.abort();
  }, [academicYear]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (left, right) =>
              left.boundingClientRect.top - right.boundingClientRect.top,
          )[0];
        if (visible) setActiveSection(visible.target.id);
      },
      { rootMargin: "-8% 0px -65% 0px" },
    );
    for (const { id } of navigation) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, []);

  function selectWorkType(key: string) {
    setWorkType(key);
    setActiveSection("works");
    document
      .getElementById("works")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function showDistrictWorks() {
    setSearch(detwilProject.districtOffice);
    setSubjectGroup("all");
    selectWorkType("all");
  }

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        ข้ามไปยังเนื้อหา
      </a>
      {menuOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="ปิดเมนูหลัก"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <aside
        id="main-navigation"
        className={`sidebar ${menuOpen ? "sidebar--open" : ""}`}
        aria-label="เมนูหลัก"
      >
        <button
          className="icon-button sidebar-close"
          aria-label="ปิดเมนู"
          title="ปิดเมนู"
          onClick={() => setMenuOpen(false)}
        >
          <X size={19} />
        </button>
        <div className="sidebar-brand">
          <AgencyLogo />
          <a
            className="brand-name"
            href="#overview"
            onClick={() => setMenuOpen(false)}
          >
            SPMNK<span>ศูนย์สื่อและนวัตกรรมการเรียนรู้</span>
          </a>
        </div>
        <p className="nav-caption">พื้นที่การเรียนรู้ร่วมกัน</p>
        <nav className="nav-list">
          {navigation.map(({ id, label, icon: Icon, href }) => (
            <a
              key={id}
              href={href || `#${id}`}
              className={`nav-link ${activeSection === id ? "nav-link--active" : ""}`}
              aria-current={activeSection === id ? "location" : undefined}
              onClick={() => {
                setActiveSection(id);
                setMenuOpen(false);
              }}
            >
              <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
              <span>{label}</span>
              {activeSection === id && <span className="nav-indicator" />}
            </a>
          ))}
        </nav>
        <div className="sidebar-agency">
          <GraduationCap size={24} strokeWidth={1.6} aria-hidden="true" />
          <strong>สพม.หนองคาย</strong>
          <p>
            กลุ่มนิเทศ ติดตามและประเมินผล
            <br />
            การจัดการศึกษา
          </p>
          <span>
            เชื่อมโยงผลงาน
            <br />
            สร้างคุณภาพการเรียนรู้
          </span>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-leading">
            <button
              className="icon-button mobile-menu"
              title={menuOpen ? "ปิดเมนู" : "เปิดเมนู"}
              aria-label={menuOpen ? "ปิดเมนู" : "เปิดเมนู"}
              aria-expanded={menuOpen}
              aria-controls="main-navigation"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <X size={21} /> : <Menu size={21} />}
            </button>
            <span className="topbar-title">ภาพรวมการพัฒนาผลงานครู</span>
          </div>
          <Link href="/studio" className="primary-button">
            <LogIn size={16} />
            เข้าสู่ระบบ / สมัครสมาชิก
          </Link>
          <div className="mobile-agency-logo">
            <AgencyLogo />
          </div>
        </header>

        <main id="main-content" className="main-content">
          <section
            id="overview"
            className="system-intro"
            aria-labelledby="system-name"
          >
            <div className="intro-copy">
              <div className="intro-eyebrow">
                <span />
                สำนักงานเขตพื้นที่การศึกษามัธยมศึกษาหนองคาย
              </div>
              <h1 id="system-name">
                SPMNK <span className="brand-hub">Innovation Hub</span>
              </h1>
              <h2>
                ศูนย์สื่อและนวัตกรรมการเรียนรู้
                <br className="desktop-break" />
                สพม.หนองคาย
              </h2>
            </div>
            <div className="intro-context">
              <span className="context-label">
                จากห้องเรียน สู่การเรียนรู้ร่วมกัน
              </span>
              <p>
                เชื่อมโยงผลงานครู คลังสื่อและนวัตกรรมโรงเรียน
                <br className="desktop-break" />
                และคลังระดับเขตพื้นที่ เพื่อพัฒนาคุณภาพการศึกษา
              </p>
              <a href="#objectives" className="text-link">
                วัตถุประสงค์ของระบบ
                <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            </div>
          </section>

          <section
            id="dashboard"
            className="dashboard-section"
            aria-labelledby="dashboard-title"
          >
            <div className="section-heading">
              <div>
                <span className="section-kicker">DASHBOARD</span>
                <h2 id="dashboard-title">ภาพรวมผลงานและการมีส่วนร่วม</h2>
              </div>
              <label className="year-select">
                <span>ปีการศึกษา</span>
                <select
                  value={academicYear}
                  onChange={(event) => setAcademicYear(event.target.value)}
                  aria-label="เลือกปีการศึกษา"
                >
                  <option value="all">ทุกปีการศึกษา</option>
                  {years.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="metric-grid">
              {[
                {
                  label: "สถานศึกษาในสังกัด",
                  value: "31",
                  unit: "โรงเรียน",
                  detail: "ขอบเขตการดำเนินงานของระบบ",
                  icon: School,
                  color: "teal",
                },
                {
                  label: "ครูที่ส่งผลงาน",
                  value: library ? String(library.teachers) : null,
                  unit: "คน",
                  detail: "รวมทุกโรงเรียนและบุคลากรเขต",
                  icon: UsersRound,
                  color: "blue",
                },
                {
                  label: "ผลงานเผยแพร่",
                  value: publicData ? String(publicData.total) : null,
                  unit: "ชุด",
                  detail: "ผลงานสาธารณะตามตัวกรอง",
                  icon: LibraryBig,
                  color: "violet",
                },
                {
                  label: "เขตรับรองแล้ว",
                  value: publicData
                    ? String(publicData.districtApproved)
                    : null,
                  unit: "ชุด",
                  detail: "นับเฉพาะรุ่นที่เผยแพร่",
                  icon: BadgeCheck,
                  color: "amber",
                },
              ].map(({ label, value, unit, detail, icon: Icon, color }) => (
                <article key={label} className={`metric-card tone-${color}`}>
                  <div className="metric-top">
                    <span>{label}</span>
                    <span className="metric-icon">
                      <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
                    </span>
                  </div>
                  <div className="metric-value">
                    <strong>
                      {value ?? (
                        <span aria-label="ยังไม่มีข้อมูล">&mdash;</span>
                      )}
                    </strong>
                    <span>{unit}</span>
                  </div>
                  <p>{detail}</p>
                </article>
              ))}
            </div>

            <div className="analytics-band">
              <section
                className="distribution-view"
                aria-labelledby="distribution-title"
              >
                <div className="panel-heading">
                  <h3 id="distribution-title">ผลงานแยกตามประเภท</h3>
                  <span className="period-label">{periodLabel}</span>
                </div>
                {publicData && publicData.total > 0 ? (
                  <div className="distribution-bars">
                    {workTypeList.map((t) => (
                      <div key={t.key}>
                        <span>{t.label}</span>
                        <div>
                          <i
                            className={`tone-${t.tone}`}
                            style={{
                              width: `${((publicData.counts[t.key] || 0) / publicData.total) * 100}%`,
                            }}
                          />
                        </div>
                        <strong>{publicData.counts[t.key] || 0}</strong>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    className="chart-empty"
                    role="img"
                    aria-label="กราฟผลงานแยกตามประเภท ยังไม่มีข้อมูลสถิติ"
                  >
                    <div className="chart-grid" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                      <i />
                    </div>
                    <div className="chart-empty-message">
                      <ChartColumn
                        size={25}
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <strong>ยังไม่มีข้อมูลสถิติผลงาน</strong>
                      <span>{periodLabel}</span>
                    </div>
                    <div className="chart-labels">
                      {workTypeList.map((item) => (
                        <span key={item.key}>
                          <i className={`legend-dot tone-${item.tone}`} />
                          {item.label}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>
              <section
                className="workflow-view"
                aria-labelledby="workflow-title"
              >
                <div className="panel-heading">
                  <h3 id="workflow-title">เส้นทางการรับรองผลงาน</h3>
                  <ShieldCheck size={18} aria-hidden="true" />
                </div>
                <ol className="workflow-list">
                  {[
                    {
                      title: "ผลงานครู",
                      detail: "สร้างสรรค์และเผยแพร่",
                      icon: BookOpen,
                      color: "teal",
                    },
                    {
                      title: "คลังสื่อและนวัตกรรมโรงเรียน",
                      detail: "ตรวจสอบและรับรองโดยโรงเรียน",
                      icon: School,
                      color: "blue",
                    },
                    {
                      title: "คลังสื่อและนวัตกรรม",
                      detail: "รับรองและเผยแพร่ระดับเขต",
                      icon: Award,
                      color: "amber",
                    },
                  ].map(({ title, detail, icon: Icon, color }, index) => (
                    <li key={title}>
                      <span className={`workflow-icon tone-${color}`}>
                        <Icon size={18} aria-hidden="true" />
                      </span>
                      <div>
                        <strong>{title}</strong>
                        <span>{detail}</span>
                      </div>
                      <span className="workflow-value">
                        {publicData
                          ? [
                              publicData.total,
                              publicData.schoolApproved,
                              publicData.districtApproved,
                            ][index]
                          : "—"}
                      </span>
                    </li>
                  ))}
                </ol>
                <p className="quiet-note">
                  <CircleCheck size={15} aria-hidden="true" />
                  นับเฉพาะชุดผลงานที่เผยแพร่สาธารณะ
                </p>
              </section>
            </div>
          </section>

          <section
            id="works"
            className="works-section"
            aria-labelledby="works-title"
          >
            <div className="section-heading">
              <div>
                <span className="section-kicker">LEARNING REPOSITORY</span>
                <h2 id="works-title">คลังสื่อและนวัตกรรม</h2>
              </div>
              <Link href="/studio" className="text-link">
                <BookOpen size={17} />
                สร้างชุดผลงาน
                <ArrowUpRight size={16} />
              </Link>
            </div>
            <div className="work-type-list">
              {workTypeList.map(({ key, label, icon: Icon, tone }) => (
                <button
                  key={key}
                  className={`work-type-button tone-${tone} ${workType === key ? "work-type-button--selected" : ""}`}
                  onClick={() => selectWorkType(key)}
                  aria-pressed={workType === key}
                >
                  <Icon size={19} strokeWidth={1.7} aria-hidden="true" />
                  <span>{label}</span>
                  <ArrowUpRight
                    size={15}
                    className="work-type-arrow"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
            <div className="repository-toolbar">
              <label className="search-field">
                <Search size={18} aria-hidden="true" />
                <input
                  type="search"
                  placeholder="ค้นหาชื่อผลงาน ครู หรือโรงเรียน"
                  aria-label="ค้นหาผลงาน"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <select
                value={subjectGroup}
                onChange={(event) => setSubjectGroup(event.target.value)}
                aria-label="กรองกลุ่มสาระการเรียนรู้"
              >
                <option value="all">ทุกกลุ่มสาระ</option>
                {subjectGroups.map((group) => (
                  <option key={group} value={group}>
                    {group}
                  </option>
                ))}
              </select>
              <select
                value={workType}
                onChange={(event) => setWorkType(event.target.value)}
                aria-label="กรองประเภทผลงาน"
              >
                <option value="all">ผลงานทุกประเภท</option>
                {workTypeList.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </select>
              {filtered && (
                <button
                  className="icon-button"
                  onClick={() => {
                    setWorkType("all");
                    setSubjectGroup("all");
                    setSearch("");
                  }}
                  aria-label="ล้างตัวกรองผลงาน"
                  title="ล้างตัวกรองผลงาน"
                >
                  <RotateCcw size={18} />
                </button>
              )}
            </div>
            <div className="repository-table-wrap">
              <table className="repository-table">
                <caption className="sr-only">รายการผลงานที่เผยแพร่</caption>
                <thead>
                  <tr>
                    <th>ผลงาน / นวัตกรรม</th>
                    <th>ผู้จัดทำ</th>
                    <th>สถานศึกษา / หน่วยงาน</th>
                    <th>การรับรอง</th>
                  </tr>
                </thead>
                <tbody>
                  {loading || dataError || !publicData?.items.length ? (
                    <tr>
                      <td colSpan={4}>
                        <div role="status" aria-live="polite">
                          <EmptyState
                            icon={filtered ? Search : LibraryBig}
                            title={
                              loading
                                ? "กำลังโหลดคลังสื่อและนวัตกรรม"
                                : dataError
                                  ? "ยังโหลดข้อมูลผลงานไม่ได้"
                                  : filtered
                                    ? "ไม่พบผลงานตามตัวกรอง"
                                    : "ยังไม่มีผลงานที่เผยแพร่"
                            }
                            detail={
                              dataError ||
                              (search.trim()
                                ? `คำค้นหา: ${search.trim()}`
                                : periodLabel)
                            }
                          />
                        </div>
                      </td>
                    </tr>
                  ) : (
                    publicData.items.map((work) => (
                      <tr key={work.id}>
                        <td>
                          <Link
                            href={`/works/${work.id}`}
                            className="text-link"
                          >
                            {work.title}
                            <ArrowUpRight size={15} />
                          </Link>
                          <small className="repository-subject">
                            {[
                              typeLabels[work.workType],
                              ...subjectTags(work),
                              termLabel(work),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        </td>
                        <td>{work.authorName}</td>
                        <td>
                          <Link href={`/schools/${work.schoolId}`}>
                            {work.schoolName}
                          </Link>
                        </td>
                        <td>
                          <span className="approval-badge">
                            {approvalLabel(work.approvalStatus, work.schoolName)}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {publicData && publicData.total > 20 && (
              <div className="pagination">
                <button
                  disabled={loading || page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  ก่อนหน้า
                </button>
                <span>
                  {page} / {Math.ceil(publicData.total / 20)}
                </span>
                <button
                  disabled={loading || page * 20 >= publicData.total}
                  onClick={() => setPage(page + 1)}
                >
                  ถัดไป
                </button>
              </div>
            )}
          </section>

          <section
            id="schools"
            className="home-schools"
            aria-labelledby="schools-title"
          >
            <div className="section-heading">
              <div>
                <span className="section-kicker">SCHOOL LIBRARY</span>
                <h2 id="schools-title">คลังสื่อและนวัตกรรมโรงเรียน</h2>
              </div>
              <Link href="/schools" className="secondary-button">
                <School size={17} aria-hidden="true" />
                {schools.length
                  ? `ดูทั้ง ${schools.length} โรงเรียน`
                  : "ดูทุกโรงเรียน"}
              </Link>
            </div>
            {schools.length ? (
              <ul className="school-grid">
                {schools.slice(0, 6).map((school) => (
                  <SchoolCard key={school.id} school={school} />
                ))}
              </ul>
            ) : (
              <p className="home-schools-status" role="status">
                {libraryFailed
                  ? "ยังโหลดข้อมูลโรงเรียนไม่ได้ กดปุ่มดูทุกโรงเรียนเพื่อลองใหม่"
                  : "กำลังโหลดข้อมูลโรงเรียน"}
              </p>
            )}
          </section>

          <section
            className="schools-band district-band"
            aria-labelledby="district-title"
          >
            <div className="school-heading-icon">
              <Building2 size={25} strokeWidth={1.5} aria-hidden="true" />
            </div>
            <div className="schools-copy">
              <h2 id="district-title">
                บุคลากรเขตพื้นที่ · {detwilProject.districtOffice}
              </h2>
              <p>
                ผลงานของศึกษานิเทศก์และบุคลากรสำนักงานเขต
                แยกจากผลงานของโรงเรียนในสังกัด
              </p>
            </div>
            <button className="secondary-button" onClick={showDistrictWorks}>
              <LibraryBig size={17} aria-hidden="true" />
              ดูผลงานบุคลากรเขต
            </button>
          </section>

          <section
            id="objectives"
            className="objectives-section"
            aria-labelledby="objectives-title"
          >
            <div className="section-heading">
              <div>
                <span className="section-kicker">OUR PURPOSE</span>
                <h2 id="objectives-title">วัตถุประสงค์ของระบบ</h2>
              </div>
              <span className="section-meta">
                เพื่อครู สถานศึกษา และคุณภาพผู้เรียน
              </span>
            </div>
            <div className="objectives-grid">
              {objectives.map(({ icon: Icon, title, text, color }, index) => (
                <article key={title} className="objective-item">
                  <span className={`objective-icon tone-${color}`}>
                    <Icon size={22} strokeWidth={1.6} aria-hidden="true" />
                  </span>
                  <div>
                    <span className="objective-number">0{index + 1}</span>
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </div>
                </article>
              ))}
            </div>
            <div className="purpose-footer">
              <FileCheck2 size={17} aria-hidden="true" />
              <span>
                พัฒนาผลงานอย่างต่อเนื่อง เชื่อมโยงข้อมูลร่วมกัน
                และขยายผลสู่การเรียนรู้ที่มีคุณภาพ
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </div>
          </section>
          <footer className="page-footer">
            <div>
              <strong>SPMNK Innovation Hub</strong>
              <span>{detwilProject.ownerAgency}</span>
            </div>
            <DeveloperCredit />
            {connectionStatus}
          </footer>
        </main>
      </div>
    </div>
  );
}
