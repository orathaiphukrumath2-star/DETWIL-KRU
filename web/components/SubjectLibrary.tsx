"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import {
  CalendarDays,
  Check,
  GraduationCap,
  LibraryBig,
  LoaderCircle,
  RotateCcw,
} from "lucide-react";
import { LibraryStat } from "@/components/LibraryShell";
import { WorkCard } from "@/components/SchoolWorks";
import { areaColors, coverIconsFor } from "@/components/workArt";
import { publicGet } from "@/lib/libraryClient";
import { gradeLevels } from "@/lib/presentation";
import {
  semesterLabels,
  subjectGroups,
  termLabel,
  type PublicList,
  type PublicSummary,
} from "@/lib/works";

const pageSize = 100;
// The chips use the short form teachers write; the headings keep the full name.
const shortGrade = (grade: string) => grade.replace("มัธยมศึกษาปีที่ ", "ม.");
// Within a year, the whole-year works first, then the later semester.
const semesterRank = ["all", "2", "1", ""];
const areaStyle = (group: string) => {
  const [light, deep] = areaColors[group] || ["#34d399", "#047857"];
  return { "--area-1": light, "--area-2": deep } as CSSProperties;
};

type Arrange = "grade" | "term";
type Shelf = { key: string; label: string; items: PublicSummary[] };

function byGrade(items: PublicSummary[]): Shelf[] {
  const order = [...gradeLevels, ""];
  return order
    .map((grade) => ({
      key: grade || "none",
      label: grade || "ไม่ระบุระดับชั้น",
      items: items.filter((work) =>
        grade
          ? work.gradeLevel === grade
          : !gradeLevels.includes(work.gradeLevel),
      ),
    }))
    .filter((shelf) => shelf.items.length > 0);
}

function byTerm(items: PublicSummary[]): Shelf[] {
  const shelves = new Map<string, Shelf & { year: string; semester: string }>();
  for (const work of items) {
    const semester = semesterLabels[work.semester || ""]
      ? work.semester || ""
      : "";
    const key = `${work.academicYear}-${semester}`;
    if (!shelves.has(key))
      shelves.set(key, {
        key,
        year: work.academicYear,
        semester,
        label:
          termLabel({ academicYear: work.academicYear, semester }) ||
          "ไม่ระบุภาคเรียน",
        items: [],
      });
    shelves.get(key)!.items.push(work);
  }
  return [...shelves.values()].sort(
    (a, b) =>
      b.year.localeCompare(a.year) ||
      semesterRank.indexOf(a.semester) - semesterRank.indexOf(b.semester),
  );
}

// The works of the eight learning areas and of learner development activities, by grade or by semester.
export function SubjectLibrary() {
  const [ready, setReady] = useState(false);
  const [group, setGroup] = useState("");
  const [year, setYear] = useState("all");
  const [grade, setGrade] = useState("");
  const [semester, setSemester] = useState("");
  const [arrange, setArrange] = useState<Arrange>("grade");
  const [page, setPage] = useState(1);
  const [works, setWorks] = useState<PublicList | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  // A link can open one learning area, such as /subjects?group=คณิตศาสตร์.
  useEffect(() => {
    const asked =
      new URLSearchParams(window.location.search).get("group") || "";
    if (subjectGroups.includes(asked)) setGroup(asked);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const params: Record<string, string> = {
      year,
      page: String(page),
      size: String(pageSize),
    };
    if (group) params.group = group;
    if (grade) params.grade = grade;
    if (semester) params.semester = semester;
    publicGet<PublicList>(params, controller.signal)
      .then(setWorks)
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : "โหลดข้อมูลไม่สำเร็จ");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [ready, group, year, grade, semester, page, attempt]);

  // Any filter starts again from the first page.
  function filter(change: () => void) {
    change();
    setPage(1);
  }
  function choose(next: string) {
    const value = next === group ? "" : next;
    filter(() => setGroup(value));
    window.history.replaceState(
      null,
      "",
      value ? `?group=${encodeURIComponent(value)}` : window.location.pathname,
    );
    if (value)
      document.getElementById("subject-works")?.scrollIntoView({
        block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
  }

  const groups = works?.groups || {};
  const grades = works?.grades || {};
  const semesters = works?.semesters || {};
  const published = Object.values(groups).reduce(
    (sum, count) => sum + count,
    0,
  );
  const items = works?.items || [];
  const shelves = arrange === "grade" ? byGrade(items) : byTerm(items);
  const filtered = Boolean(grade || semester || year !== "all");
  const pages = works ? Math.ceil(works.total / pageSize) : 1;

  return (
    <>
      <section className="library-hero subject-hero">
        <div>
          <h1>คลังสื่อกลุ่มสาระการเรียนรู้</h1>
          <p>
            รวมผลงานที่เผยแพร่แล้ว แยกตาม 8 กลุ่มสาระการเรียนรู้และกิจกรรมพัฒนาผู้เรียน
            เลือกกลุ่มสาระ แล้วจัดตามระดับชั้นหรือภาคเรียน
          </p>
        </div>
        <dl>
          <LibraryStat
            label="ผลงานที่เผยแพร่"
            value={works ? published : undefined}
          />
          <LibraryStat
            label="กลุ่มสาระที่มีผลงาน"
            value={
              works
                ? subjectGroups.filter((name) => groups[name]).length
                : undefined
            }
          />
        </dl>
      </section>

      <ul
        className="subject-grid"
        aria-label="กลุ่มสาระการเรียนรู้และกิจกรรมพัฒนาผู้เรียน"
      >
        {subjectGroups.map((name) => {
          const [MainIcon, ...smallIcons] = coverIconsFor(name);
          const chosen = group === name;
          return (
            <li key={name}>
              <button
                type="button"
                className="subject-card"
                style={areaStyle(name)}
                aria-pressed={chosen}
                onClick={() => choose(name)}
              >
                <span className="subject-art" aria-hidden="true">
                  <span className="subject-art-main">
                    <MainIcon size={40} strokeWidth={1.7} />
                  </span>
                  {smallIcons.map((Icon, index) => (
                    <span key={index} className="subject-art-small">
                      <Icon size={17} strokeWidth={2.2} />
                    </span>
                  ))}
                  {chosen && (
                    <span className="subject-check">
                      <Check size={16} strokeWidth={3} />
                    </span>
                  )}
                </span>
                <span className="subject-name">{name}</span>
                <span className="subject-count">
                  {works
                    ? `${(groups[name] || 0).toLocaleString("th-TH")} ผลงาน`
                    : "กำลังนับ"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <section
        id="subject-works"
        className="subject-works"
        style={areaStyle(group)}
        aria-labelledby="subject-works-title"
        aria-busy={loading}
      >
        <header className="subject-works-head">
          <div>
            <h2 id="subject-works-title">{group || "ทุกกลุ่มสาระ"}</h2>
            <p>
              {works
                ? `${works.total.toLocaleString("th-TH")} ผลงาน`
                : "กำลังโหลดผลงาน"}
              {group && (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => choose(group)}
                >
                  ดูทุกกลุ่มสาระ
                </button>
              )}
            </p>
          </div>
          <select
            value={year}
            onChange={(event) => filter(() => setYear(event.target.value))}
            aria-label="เลือกปีการศึกษา"
          >
            <option value="all">ทุกปีการศึกษา</option>
            {(works?.years || []).map((item) => (
              <option key={item} value={item}>
                ปีการศึกษา {item}
              </option>
            ))}
          </select>
        </header>

        <div className="subject-filters">
          <ChipRow
            label="ระดับชั้น"
            icon={<GraduationCap size={17} aria-hidden="true" />}
            value={grade}
            onChange={(value) => filter(() => setGrade(value))}
            options={[
              { value: "", label: "ทุกระดับชั้น" },
              ...gradeLevels.map((item) => ({
                value: item,
                label: shortGrade(item),
                count: grades[item] || 0,
              })),
            ]}
          />
          <ChipRow
            label="ภาคเรียน"
            icon={<CalendarDays size={17} aria-hidden="true" />}
            value={semester}
            onChange={(value) => filter(() => setSemester(value))}
            options={[
              { value: "", label: "ทุกภาคเรียน" },
              ...["1", "2", "all"].map((item) => ({
                value: item,
                label: semesterLabels[item],
                count: semesters[item] || 0,
              })),
            ]}
          />
          <div className="subject-arrange" role="group" aria-label="จัดผลงานตาม">
            <button
              type="button"
              aria-pressed={arrange === "grade"}
              onClick={() => setArrange("grade")}
            >
              จัดตามระดับชั้น
            </button>
            <button
              type="button"
              aria-pressed={arrange === "term"}
              onClick={() => setArrange("term")}
            >
              จัดตามภาคเรียน
            </button>
          </div>
        </div>

        <div aria-live="polite">
          {error ? (
            <div className="library-empty">
              <LibraryBig size={34} aria-hidden="true" />
              <strong>ยังโหลดผลงานไม่ได้</strong>
              <p>{error}</p>
              <button
                className="secondary-button"
                onClick={() => setAttempt(attempt + 1)}
              >
                <RotateCcw size={16} aria-hidden="true" /> ลองใหม่
              </button>
            </div>
          ) : !works ? (
            <div className="library-empty">
              <LoaderCircle className="spin" size={30} aria-hidden="true" />
              <strong>กำลังโหลดคลังสื่อกลุ่มสาระการเรียนรู้</strong>
            </div>
          ) : shelves.length ? (
            <div className={loading ? "library-refreshing" : ""}>
              {shelves.map((shelf) => (
                <section
                  key={shelf.key}
                  className="subject-shelf"
                  aria-labelledby={`shelf-${shelf.key}`}
                >
                  <h3 id={`shelf-${shelf.key}`}>
                    {shelf.label}
                    <span>
                      {shelf.items.length.toLocaleString("th-TH")} ผลงาน
                    </span>
                  </h3>
                  <ul className="library-works">
                    {shelf.items.map((work) => (
                      <WorkCard key={work.id} work={work} showSchool />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : (
            <div className="library-empty">
              <LibraryBig size={34} aria-hidden="true" />
              <strong>
                {filtered ? "ไม่พบผลงานตามที่เลือก" : "ยังไม่มีผลงานที่เผยแพร่ในกลุ่มนี้"}
              </strong>
              <p>
                {filtered
                  ? "ลองเลือกทุกระดับชั้น ทุกภาคเรียน หรือทุกปีการศึกษา"
                  : "ผลงานจะแสดงที่นี่เมื่อผ่านการรับรองและเผยแพร่แล้ว"}
              </p>
            </div>
          )}
        </div>
        {works && pages > 1 && (
          <div className="pagination">
            <button
              disabled={loading || page <= 1}
              onClick={() => setPage(page - 1)}
            >
              ก่อนหน้า
            </button>
            <span>
              {page} / {pages}
            </span>
            <button
              disabled={loading || page >= pages}
              onClick={() => setPage(page + 1)}
            >
              ถัดไป
            </button>
          </div>
        )}
      </section>
    </>
  );
}

/** A row of buttons of which one is chosen; the number tells how many works each would show. */
function ChipRow({
  label,
  icon,
  value,
  options,
  onChange,
}: {
  label: string;
  icon: ReactNode;
  value: string;
  options: { value: string; label: string; count?: number }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="subject-chips" role="group" aria-label={label}>
      <span className="subject-chips-label">
        {icon}
        {label}
      </span>
      {options.map((option) => (
        <button
          key={option.value || "any"}
          type="button"
          className={option.count === 0 ? "is-empty" : undefined}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined && <span>{option.count}</span>}
        </button>
      ))}
    </div>
  );
}
