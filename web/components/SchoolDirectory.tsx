"use client";

import { useEffect, useState } from "react";
import { LibraryBig, LoaderCircle, RotateCcw, Search } from "lucide-react";
import { LibraryStat } from "@/components/LibraryShell";
import { bySubmitted, SchoolCard } from "@/components/SchoolCard";
import { publicGet } from "@/lib/libraryClient";
import { isDistrictOffice, type SchoolLibrary } from "@/lib/works";

// Every school as one card, with how many works its teachers have sent.
export function SchoolDirectory() {
  const [library, setLibrary] = useState<SchoolLibrary | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [year, setYear] = useState("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("submitted");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    publicGet<SchoolLibrary>({ view: "schools", year }, controller.signal)
      .then(setLibrary)
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : "โหลดข้อมูลไม่สำเร็จ");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [year, attempt]);

  const all = library?.schools || [];
  const schools = all.filter((school) => !isDistrictOffice(school.name));
  const offices = all.filter((school) => isDistrictOffice(school.name));
  const total = (field: "submitted" | "published") =>
    library ? all.reduce((sum, school) => sum + school[field], 0) : undefined;
  const shown = schools
    .filter((school) => school.name.includes(search.trim()))
    .sort(
      sort === "name"
        ? (a, b) => a.name.localeCompare(b.name, "th")
        : bySubmitted,
    );

  return (
    <>
      <section className="library-hero">
        <div>
          <h1>คลังสื่อและนวัตกรรมโรงเรียน</h1>
          <p>
            รวมผลงานครูแยกตามโรงเรียนในสังกัด สพม.หนองคาย เลือกโรงเรียนเพื่อดูผลงานทั้งหมด
          </p>
        </div>
        <dl>
          <LibraryStat
            label="โรงเรียน"
            value={library ? schools.length : undefined}
          />
          <LibraryStat label="ครูที่ส่งผลงาน" value={library?.teachers} />
          <LibraryStat label="ผลงานที่ส่ง" value={total("submitted")} />
          <LibraryStat label="เผยแพร่แล้ว" value={total("published")} />
        </dl>
      </section>
      <div className="repository-toolbar library-toolbar">
        <label className="search-field">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            placeholder="ค้นหาชื่อโรงเรียน"
            aria-label="ค้นหาโรงเรียน"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <select
          value={year}
          onChange={(event) => setYear(event.target.value)}
          aria-label="เลือกปีการศึกษา"
        >
          <option value="all">ทุกปีการศึกษา</option>
          {(library?.years || []).map((item) => (
            <option key={item} value={item}>
              ปีการศึกษา {item}
            </option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(event) => setSort(event.target.value)}
          aria-label="เรียงลำดับโรงเรียน"
        >
          <option value="submitted">ส่งผลงานมากที่สุดก่อน</option>
          <option value="name">เรียงตามชื่อโรงเรียน</option>
        </select>
      </div>
      <div aria-live="polite" aria-busy={loading}>
        {error ? (
          <div className="library-empty">
            <LibraryBig size={34} aria-hidden="true" />
            <strong>ยังโหลดข้อมูลโรงเรียนไม่ได้</strong>
            <p>{error}</p>
            <button
              className="secondary-button"
              onClick={() => setAttempt(attempt + 1)}
            >
              <RotateCcw size={16} aria-hidden="true" /> ลองใหม่
            </button>
          </div>
        ) : !library ? (
          <div className="library-empty">
            <LoaderCircle className="spin" size={30} aria-hidden="true" />
            <strong>กำลังโหลดคลังสื่อและนวัตกรรมโรงเรียน</strong>
          </div>
        ) : (
          <div className={loading ? "library-refreshing" : ""}>
            {shown.length ? (
              <ul className="school-grid">
                {shown.map((school) => (
                  <SchoolCard key={school.id} school={school} />
                ))}
              </ul>
            ) : (
              <div className="library-empty">
                <Search size={30} aria-hidden="true" />
                <strong>ไม่พบโรงเรียนที่ค้นหา</strong>
                <p>ลองพิมพ์ชื่อโรงเรียนให้สั้นลง</p>
              </div>
            )}
            {offices.length > 0 && !search.trim() && (
              <section
                className="library-office"
                aria-labelledby="office-title"
              >
                <h2 id="office-title">บุคลากรสำนักงานเขตพื้นที่</h2>
                <ul className="school-grid">
                  {offices.map((office) => (
                    <SchoolCard key={office.id} school={office} />
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </>
  );
}
