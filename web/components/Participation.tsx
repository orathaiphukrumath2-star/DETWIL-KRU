"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  CircleAlert,
  CircleCheck,
  Copy,
  LoaderCircle,
  PencilLine,
  RotateCcw,
  Save,
  TriangleAlert,
} from "lucide-react";
import {
  participationReport,
  previousRound,
  reportYears,
  roundDate,
  roundKey,
  roundList,
  sortRows,
  type ParticipationData,
  type ParticipationRow,
  type ParticipationSort,
} from "@/lib/participation";
import { memberApi as api } from "@/lib/workClient";
import { typeLabels, workTypes } from "@/lib/works";

const percentText = (rate: number) => rate.toFixed(2);
/** Keeps only digits; Thai digits become 0-9. */
const digits = (text: string) =>
  text
    .replace(/[๐-๙]/g, (digit) => String(digit.charCodeAt(0) - 0x0e50))
    .replace(/\D/g, "")
    .slice(0, 3);
const numberText = (value: number) => value.toLocaleString("en-US");

// For district staff: how many teachers of each school sent works, as a percentage of the
// teachers counted on 10 June and 10 November. Administrators fill in those counts here.
export function Participation({
  onDirty,
}: {
  onDirty: (dirty: boolean) => void;
}) {
  const [data, setData] = useState<ParticipationData | null>(null);
  const [view, setView] = useState<"report" | "counts">("report");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "ทำรายการไม่สำเร็จ กรุณาลองใหม่",
      );
    } finally {
      setBusy(false);
    }
  }
  const load = () =>
    void run(async () =>
      setData(await api<ParticipationData>("participationData")),
    );
  useEffect(load, []);

  const missing = data
    ? data.schools.filter(
        (school) => !data.counts[roundKey(data.latest)]?.[school.id],
      ).length
    : 0;

  return (
    <div className="participation" aria-busy={busy}>
      <div aria-live="polite">
        {error && (
          <p className="studio-alert">
            <CircleAlert size={18} aria-hidden="true" /> {error}
          </p>
        )}
        {notice && (
          <p className="studio-notice">
            <CircleCheck size={18} aria-hidden="true" /> {notice}
          </p>
        )}
      </div>
      {!data ? (
        busy ? (
          <p className="muted">
            <LoaderCircle className="spin" size={17} aria-hidden="true" />{" "}
            กำลังโหลดข้อมูล
          </p>
        ) : (
          <button className="secondary-button" onClick={load}>
            <RotateCcw size={17} aria-hidden="true" /> ลองใหม่
          </button>
        )
      ) : view === "counts" ? (
        <TeacherCounts
          data={data}
          busy={busy}
          onDirty={onDirty}
          onClose={() => {
            setNotice("");
            setView("report");
          }}
          onSave={(payload) =>
            run(async () => {
              const result = await api<ParticipationData & { saved: number }>(
                "participationSave",
                payload,
              );
              setData(result);
              onDirty(false);
              setNotice(
                `บันทึกจำนวนครู ณ ${roundDate(payload)} แล้ว ${result.saved} โรงเรียน`,
              );
            })
          }
        />
      ) : (
        <>
          <div className="participation-round">
            <p>
              {missing ? (
                <TriangleAlert size={19} aria-hidden="true" />
              ) : (
                <CircleCheck size={19} aria-hidden="true" />
              )}
              <span>
                ขณะนี้ใช้จำนวนครู ณ <strong>{roundDate(data.latest)}</strong>{" "}
                {missing
                  ? `ยังไม่ได้กรอก ${missing} จาก ${data.schools.length} โรงเรียน`
                  : "กรอกครบทุกโรงเรียนแล้ว"}
              </span>
            </p>
            {data.canEdit && (
              <button
                className={missing ? "primary-button" : "secondary-button"}
                onClick={() => {
                  setNotice("");
                  setView("counts");
                }}
              >
                <PencilLine size={17} aria-hidden="true" /> กรอกจำนวนครู
              </button>
            )}
          </div>
          <Report data={data} />
        </>
      )}
    </div>
  );
}

function Report({ data }: { data: ParticipationData }) {
  const years = reportYears(data);
  const [year, setYear] = useState<number | "all">(data.academicYear);
  const [type, setType] = useState("all");
  const [sort, setSort] = useState<ParticipationSort>("high");
  const report = useMemo(
    () => participationReport(data, year, type),
    [data, year, type],
  );
  const rows = sortRows(report.rows, sort);
  const all = year === "all";
  const uncounted = report.rows.length - report.counted;

  return (
    <section aria-labelledby="participation-title">
      <div className="participation-filters">
        <label>
          ปีการศึกษา
          <select
            value={year}
            onChange={(event) =>
              setYear(
                event.target.value === "all"
                  ? "all"
                  : Number(event.target.value),
              )
            }
          >
            {years.map((item) => (
              <option key={item} value={item}>
                ปีการศึกษา {item}
              </option>
            ))}
            <option value="all">รวมทุกปีการศึกษา</option>
          </select>
        </label>
        <label>
          ประเภทผลงาน
          <select
            value={type}
            onChange={(event) => setType(event.target.value)}
          >
            <option value="all">ทุกประเภทรวมกัน</option>
            {workTypes.map((item) => (
              <option key={item} value={item}>
                {typeLabels[item]}
              </option>
            ))}
          </select>
        </label>
        <label>
          เรียงตาม
          <select
            value={sort}
            onChange={(event) =>
              setSort(event.target.value as ParticipationSort)
            }
          >
            <option value="high">ร้อยละมากไปน้อย</option>
            <option value="low">ร้อยละน้อยไปมาก</option>
            <option value="name">ชื่อโรงเรียน</option>
          </select>
        </label>
      </div>
      <div className="participation-card">
        <h2 id="participation-title">
          ร้อยละการมีส่วนร่วม {all ? "รวมทุกปีการศึกษา" : `ปีการศึกษา ${year}`}
          {type !== "all" && ` · ${typeLabels[type]}`}
        </h2>
        <dl className="participation-totals">
          <div className="participation-main">
            <dt>รวมทุกโรงเรียน</dt>
            <dd>
              {report.rate === null ? "–" : `${percentText(report.rate)}%`}
            </dd>
          </div>
          <div>
            <dt>ครูที่ส่งผลงาน</dt>
            <dd>{numberText(report.joined)}</dd>
          </div>
          <div>
            <dt>{all ? "ครูทั้งหมด รวมทุกปี" : "ครูทั้งหมด"}</dt>
            <dd>{report.counted ? numberText(report.teachers) : "–"}</dd>
          </div>
          <div>
            <dt>โรงเรียนที่มีจำนวนครู</dt>
            <dd>
              {report.counted}/{report.rows.length}
            </dd>
          </div>
        </dl>
        <ul className="participation-notes">
          <li>ร้อยละ = จำนวนครูที่ส่งผลงานอย่างน้อย 1 ชิ้น ÷ จำนวนครูทั้งหมด × 100</li>
          <li>ครูหนึ่งคนนับครั้งเดียวต่อปีการศึกษา แม้ส่งหลายชิ้น</li>
          {all && (
            <li>
              รวมทุกปี = นำจำนวนของทุกปีมารวมกันก่อนคิดร้อยละ ปีที่ยังไม่มีจำนวนครูจะไม่นำมารวม
            </li>
          )}
          {uncounted > 0 && report.counted > 0 && (
            <li>ยอดรวมยังไม่นับ {uncounted} โรงเรียนที่ไม่มีจำนวนครู</li>
          )}
        </ul>
        <div
          className="participation-scroll"
          tabIndex={0}
          role="region"
          aria-labelledby="participation-title"
        >
          <table className="participation-table">
            <thead>
              <tr>
                <th scope="col">โรงเรียน</th>
                <th scope="col">ร้อยละ</th>
                <th scope="col">ครูที่ส่ง / ครูทั้งหมด</th>
                {all ? (
                  years.map((item) => (
                    <th scope="col" key={item}>
                      ปี {item}
                    </th>
                  ))
                ) : (
                  <th scope="col">ใช้จำนวนครู ณ วันที่</th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{row.name}</th>
                  <td data-label="ร้อยละ">
                    <Rate row={row} />
                  </td>
                  <td data-label="ครูที่ส่ง / ครูทั้งหมด">
                    {numberText(row.joined)} /{" "}
                    {row.teachers === null ? "–" : numberText(row.teachers)}
                  </td>
                  {all ? (
                    row.years.map((item) => (
                      <td key={item.year} data-label={`ปี ${item.year}`}>
                        {item.teachers === null ? (
                          item.joined > 0 ? (
                            <>
                              ส่ง {item.joined} คน<small>ไม่มีจำนวนครู</small>
                            </>
                          ) : (
                            "–"
                          )
                        ) : (
                          `${percentText((item.joined / item.teachers) * 100)}%`
                        )}
                      </td>
                    ))
                  ) : (
                    <td data-label="ใช้จำนวนครู ณ วันที่">
                      {row.years[0].basis ? (
                        <>
                          {roundDate(row.years[0].basis)}
                          {row.years[0].late && (
                            <small>รอบล่าสุดยังไม่ได้กรอก</small>
                          )}
                        </>
                      ) : (
                        "ยังไม่ได้กรอก"
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function Rate({ row }: { row: ParticipationRow }) {
  if (row.rate === null) return <span className="muted">ยังไม่มีจำนวนครู</span>;
  return (
    <div className="participation-rate">
      <span className="participation-meter" aria-hidden="true">
        <i style={{ width: `${Math.min(row.rate, 100)}%` }} />
      </span>
      <strong>{percentText(row.rate)}%</strong>
      {row.rate > 100 && (
        <small>
          <TriangleAlert size={14} aria-hidden="true" /> เกิน 100 กรุณาตรวจจำนวนครู
        </small>
      )}
    </div>
  );
}

type SavePayload = {
  year: number;
  round: number;
  counts: Record<string, string>;
};

function TeacherCounts({
  data,
  busy,
  onDirty,
  onClose,
  onSave,
}: {
  data: ParticipationData;
  busy: boolean;
  onDirty: (dirty: boolean) => void;
  onClose: () => void;
  onSave: (payload: SavePayload) => Promise<void>;
}) {
  const rounds = roundList(data);
  const [chosen, setChosen] = useState(roundKey(data.latest));
  // Only what was typed since the last save; other fields show the saved count.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const round = rounds.find((item) => roundKey(item) === chosen) || data.latest;
  const saved = data.counts[chosen] || {};
  const before = previousRound(round);
  const beforeCounts = data.counts[roundKey(before)] || {};
  const schools = [...data.schools].sort((a, b) =>
    a.name.localeCompare(b.name, "th"),
  );
  const valueOf = (id: string) => typed[id] ?? String(saved[id] || "");
  const filled = schools.filter((school) => valueOf(school.id)).length;
  const changed = schools.filter(
    (school) => Number(valueOf(school.id)) !== (saved[school.id] || 0),
  ).length;
  const copyable = schools.filter(
    (school) => !valueOf(school.id) && beforeCounts[school.id],
  );

  useEffect(() => onDirty(changed > 0), [changed, onDirty]);

  function leave() {
    return !changed || window.confirm("ยังมีจำนวนครูที่ไม่ได้บันทึก ต้องการทิ้งหรือไม่?");
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void onSave({ ...round, counts: typed });
  }

  return (
    <form className="participation-card" onSubmit={submit}>
      <div className="participation-form-head">
        <h2>กรอกจำนวนครูทั้งหมดของแต่ละโรงเรียน</h2>
        <button
          type="button"
          className="secondary-button"
          disabled={busy}
          onClick={() => {
            if (!leave()) return;
            onDirty(false);
            onClose();
          }}
        >
          กลับไปหน้ารายงาน
        </button>
      </div>
      <div className="participation-filters">
        <label>
          จำนวนครู ณ วันที่
          <select
            value={chosen}
            disabled={busy}
            onChange={(event) => {
              if (!leave()) return;
              setTyped({});
              setChosen(event.target.value);
            }}
          >
            {rounds.map((item) => {
              const done = schools.filter(
                (school) => data.counts[roundKey(item)]?.[school.id],
              ).length;
              return (
                <option key={roundKey(item)} value={roundKey(item)}>
                  {roundDate(item)} · กรอกแล้ว {done}/{schools.length}
                </option>
              );
            })}
          </select>
        </label>
        {copyable.length > 0 && (
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={() =>
              setTyped({
                ...typed,
                ...Object.fromEntries(
                  copyable.map((school) => [
                    school.id,
                    String(beforeCounts[school.id]),
                  ]),
                ),
              })
            }
          >
            <Copy size={16} aria-hidden="true" /> เติมช่องว่างด้วยตัวเลข{" "}
            {roundDate(before)}
          </button>
        )}
      </div>
      <p className="muted">
        ตัวเลขนี้ใช้คิดร้อยละตั้งแต่ {roundDate(round)} จนถึงรอบถัดไป
        กรอกบางโรงเรียนก่อนแล้วกลับมากรอกต่อได้
      </p>
      <fieldset className="teacher-counts" disabled={busy}>
        <legend className="sr-only">จำนวนครูรายโรงเรียน</legend>
        {schools.map((school) => (
          <label key={school.id}>
            <span>
              {school.name}
              {beforeCounts[school.id] && (
                <small>
                  {roundDate(before)}: {beforeCounts[school.id]} คน
                </small>
              )}
            </span>
            <input
              inputMode="numeric"
              placeholder="คน"
              value={valueOf(school.id)}
              onChange={(event) =>
                setTyped({ ...typed, [school.id]: digits(event.target.value) })
              }
            />
          </label>
        ))}
      </fieldset>
      <div className="participation-save">
        <button className="primary-button" disabled={busy || !changed}>
          {busy ? (
            <LoaderCircle className="spin" size={17} aria-hidden="true" />
          ) : (
            <Save size={17} aria-hidden="true" />
          )}
          {busy ? "กำลังบันทึก" : "บันทึกจำนวนครู"}
        </button>
        <span className="muted">
          กรอกแล้ว {filled}/{schools.length} โรงเรียน
          {changed > 0 && ` · ยังไม่บันทึก ${changed} โรงเรียน`}
        </span>
      </div>
    </form>
  );
}
