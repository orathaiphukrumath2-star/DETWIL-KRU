"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BadgeCheck,
  Building2,
  CalendarDays,
  History,
  LibraryBig,
  LoaderCircle,
  RotateCcw,
  School,
  Search,
  UserRound,
  UsersRound,
} from "lucide-react";
import { LibraryStat } from "@/components/LibraryShell";
import { schoolTone } from "@/components/SchoolCard";
import { workTypeArt, workTypeList } from "@/components/workTypeArt";
import { publicGet } from "@/lib/libraryClient";
import {
  approvalLabel,
  isDistrictOffice,
  subjectGroups,
  subjectTags,
  termLabel,
  typeLabels,
  type PublicList,
  type PublicSummary,
  type SchoolLibrary,
} from "@/lib/works";

// The library of one school: its numbers, its published works and who made them.
export function SchoolWorks({ id }: { id: string }) {
  const [library, setLibrary] = useState<SchoolLibrary | null>(null);
  const [works, setWorks] = useState<PublicList | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [year, setYear] = useState("all");
  const [type, setType] = useState("all");
  const [group, setGroup] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    publicGet<SchoolLibrary>(
      { view: "schools", school: id, year },
      controller.signal,
    )
      .then(setLibrary)
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : "โหลดข้อมูลไม่สำเร็จ");
      });
    return () => controller.abort();
  }, [id, year, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const timer = window.setTimeout(
      () =>
        publicGet<PublicList>(
          { school: id, year, type, group, search, page: String(page) },
          controller.signal,
        )
          .then(setWorks)
          .catch((cause) => {
            if (!controller.signal.aborted)
              setError(
                cause instanceof Error ? cause.message : "โหลดข้อมูลไม่สำเร็จ",
              );
          })
          .finally(() => {
            if (!controller.signal.aborted) setLoading(false);
          }),
      300,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, year, type, group, search, page, attempt]);

  // Any other filter starts again from the first page.
  function filter(change: () => void) {
    change();
    setPage(1);
  }
  const school = library?.schools[0];
  const office = isDistrictOffice(school?.name);
  const filtered =
    type !== "all" || group !== "all" || year !== "all" || search.trim() !== "";
  const SchoolIcon = office ? Building2 : School;

  return (
    <>
      <Link href="/schools" className="text-link library-back">
        <ArrowLeft size={16} aria-hidden="true" /> โรงเรียนทั้งหมด
      </Link>
      <section className={`library-hero school-hero tone-${schoolTone(id)}`}>
        <span className="school-hero-icon">
          <SchoolIcon size={44} strokeWidth={1.7} aria-hidden="true" />
        </span>
        <div>
          <h1>{school?.name || "คลังสื่อและนวัตกรรมโรงเรียน"}</h1>
          <p>
            {office
              ? "คลังสื่อและนวัตกรรมบุคลากรสำนักงานเขตพื้นที่"
              : "คลังสื่อและนวัตกรรมโรงเรียน"}
          </p>
        </div>
        <dl>
          <LibraryStat
            label={office ? "บุคลากรที่ส่งผลงาน" : "ครูที่ส่งผลงาน"}
            value={school?.teachers}
          />
          <LibraryStat label="ผลงานที่ส่ง" value={school?.submitted} />
          <LibraryStat label="เผยแพร่แล้ว" value={school?.published} />
          <LibraryStat label="ผลงานปีก่อน" value={school?.archived} />
        </dl>
      </section>
      <div className="repository-toolbar library-toolbar">
        <label className="search-field">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            placeholder="ค้นหาชื่อผลงานหรือชื่อครู"
            aria-label="ค้นหาผลงานในโรงเรียนนี้"
            value={search}
            onChange={(event) => filter(() => setSearch(event.target.value))}
          />
        </label>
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
        <select
          value={type}
          onChange={(event) => filter(() => setType(event.target.value))}
          aria-label="กรองประเภทผลงาน"
        >
          <option value="all">ผลงานทุกประเภท</option>
          {workTypeList.map((item) => (
            <option key={item.key} value={item.key}>
              {item.label}
            </option>
          ))}
        </select>
        <select
          value={group}
          onChange={(event) => filter(() => setGroup(event.target.value))}
          aria-label="กรองกลุ่มสาระการเรียนรู้"
        >
          <option value="all">ทุกกลุ่มสาระ</option>
          {subjectGroups.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        {filtered && (
          <button
            className="icon-button"
            aria-label="ล้างตัวกรองผลงาน"
            title="ล้างตัวกรองผลงาน"
            onClick={() =>
              filter(() => {
                setYear("all");
                setType("all");
                setGroup("all");
                setSearch("");
              })
            }
          >
            <RotateCcw size={18} />
          </button>
        )}
      </div>
      <div className="library-columns">
        <section aria-labelledby="school-works-title" aria-busy={loading}>
          <h2 id="school-works-title">
            ผลงานที่เผยแพร่
            {works && <span>{works.total.toLocaleString("th-TH")} ชุด</span>}
          </h2>
          <div aria-live="polite">
            {error ? (
              <div className="library-empty">
                <LibraryBig size={34} aria-hidden="true" />
                <strong>ยังโหลดข้อมูลไม่ได้</strong>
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
                <strong>กำลังโหลดผลงาน</strong>
              </div>
            ) : works.items.length ? (
              <ul
                className={`library-works ${loading ? "library-refreshing" : ""}`}
              >
                {works.items.map((work) => (
                  <WorkCard key={work.id} work={work} />
                ))}
              </ul>
            ) : (
              <div className="library-empty">
                <LibraryBig size={34} aria-hidden="true" />
                <strong>
                  {filtered ? "ไม่พบผลงานตามที่เลือก" : "ยังไม่มีผลงานที่เผยแพร่"}
                </strong>
                <p>
                  {!filtered && school?.submitted
                    ? `ส่งแล้ว ${school.submitted} ชุด อยู่ระหว่างตรวจรับรอง`
                    : filtered
                      ? "ลองเปลี่ยนปีการศึกษา ประเภท หรือคำค้นหา"
                      : "ผลงานจะแสดงที่นี่เมื่อผ่านการรับรองและเผยแพร่แล้ว"}
                </p>
              </div>
            )}
          </div>
          {works && works.total > 20 && (
            <div className="pagination">
              <button
                disabled={loading || page <= 1}
                onClick={() => setPage(page - 1)}
              >
                ก่อนหน้า
              </button>
              <span>
                {page} / {Math.ceil(works.total / 20)}
              </span>
              <button
                disabled={loading || page * 20 >= works.total}
                onClick={() => setPage(page + 1)}
              >
                ถัดไป
              </button>
            </div>
          )}
        </section>
        {Boolean(library?.teacherWorks?.length) && (
          <aside className="library-teachers" aria-labelledby="teachers-title">
            <h2 id="teachers-title">
              <UsersRound size={19} aria-hidden="true" />
              {office ? "บุคลากรที่มีผลงานเผยแพร่" : "ครูที่มีผลงานเผยแพร่"}
            </h2>
            <ul>
              {library?.teacherWorks?.map((teacher) => (
                <li key={teacher.name}>
                  <button
                    aria-pressed={search === teacher.name}
                    onClick={() =>
                      filter(() =>
                        setSearch(search === teacher.name ? "" : teacher.name),
                      )
                    }
                  >
                    <span>{teacher.name}</span>
                    <strong>{teacher.published} ชุด</strong>
                  </button>
                </li>
              ))}
            </ul>
          </aside>
        )}
      </div>
    </>
  );
}

/** One published work. The subject library also names its school, since it mixes schools. */
export function WorkCard({
  work,
  showSchool = false,
}: {
  work: PublicSummary;
  showSchool?: boolean;
}) {
  const { icon: Icon, tone } = workTypeArt(work.workType);
  const archived = work.approvalStatus === "ARCHIVED";
  return (
    <li className={`library-work tone-${tone}`}>
      <p className="library-work-type">
        <Icon size={17} aria-hidden="true" />
        {typeLabels[work.workType] || "ผลงาน"}
      </p>
      <h3>
        <Link href={`/works/${work.id}`}>
          {work.title}
          <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
      </h3>
      <ul>
        <li>
          <UserRound size={15} aria-hidden="true" /> {work.authorName}
        </li>
        {showSchool && work.schoolName && (
          <li>
            <School size={15} aria-hidden="true" /> {work.schoolName}
          </li>
        )}
        {subjectTags(work).length > 0 && (
          <li>
            <LibraryBig size={15} aria-hidden="true" />
            {subjectTags(work).join(" · ")}
          </li>
        )}
        <li>
          <CalendarDays size={15} aria-hidden="true" /> {termLabel(work)}
        </li>
      </ul>
      <p className={`library-work-badge ${archived ? "is-archived" : ""}`}>
        {archived ? (
          <History size={15} aria-hidden="true" />
        ) : (
          <BadgeCheck size={15} aria-hidden="true" />
        )}
        {approvalLabel(work.approvalStatus, work.schoolName)}
      </p>
    </li>
  );
}
