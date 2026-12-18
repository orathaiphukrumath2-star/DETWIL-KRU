"use client";

import { useEffect, useState } from "react";
import {
  CheckCheck,
  CircleAlert,
  CircleCheck,
  Eye,
  LoaderCircle,
  RotateCcw,
  TriangleAlert,
  UsersRound,
} from "lucide-react";
import { memberApi as api } from "@/lib/workClient";
import {
  approvalLabel,
  reviewLevelLabels,
  roleLabels,
  type ReviewData,
  type ReviewItem,
  type ReviewLevel,
} from "@/lib/works";

const levels: ReviewLevel[] = ["SCHOOL", "DISTRICT"];
const levelReviewers: Record<ReviewLevel, string> = {
  SCHOOL: "ครูผู้ตรวจของโรงเรียนเจ้าของผลงาน",
  DISTRICT: "ศึกษานิเทศก์และผู้ดูแลระดับเขต",
};
type Filter = "all" | ReviewLevel | "ready";
const dateText = (value: string) =>
  value
    ? new Date(value).toLocaleDateString("th-TH", {
        day: "numeric",
        month: "short",
        year: "2-digit",
      })
    : "";

// For district administrators: how many reviewers approve a work at each level, and their approval
// on behalf of reviewers who cannot finish in time, for many works at once.
export function ReviewControl({ onOpen }: { onOpen: (id: string) => void }) {
  const [data, setData] = useState<ReviewData | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [chosen, setChosen] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run(task: () => Promise<string | void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const message = await task();
      if (message) setNotice(message);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "ทำรายการไม่สำเร็จ กรุณาลองใหม่",
      );
      // A work may have moved on meanwhile; show the list as it is now.
      try {
        setData(await api<ReviewData>("reviewData"));
      } catch {}
    } finally {
      setBusy(false);
    }
  }
  const load = () =>
    void run(async () => setData(await api<ReviewData>("reviewData")));
  useEffect(load, []);

  const items = data?.items || [];
  const ready = items.filter((item) => item.canApprove);
  // Works that left the list, or can no longer be approved, are no longer chosen.
  const picked = ready.filter((item) => chosen.includes(item.id));
  const shown = items.filter((item) =>
    filter === "all"
      ? true
      : filter === "ready"
        ? item.canApprove
        : item.level === filter,
  );
  const count = (wanted: Filter) =>
    wanted === "all"
      ? items.length
      : wanted === "ready"
        ? ready.length
        : items.filter((item) => item.level === wanted).length;

  function toggle(id: string, on: boolean) {
    setChosen((previous) =>
      on ? [...previous, id] : previous.filter((item) => item !== id),
    );
  }
  function saveDefault(level: ReviewLevel, value: number) {
    if (!data || data.defaults[level] === value) return;
    void run(async () => {
      setData(await api<ReviewData>("reviewSettings", { level, count: value }));
      return `ตั้งผู้ตรวจ${reviewLevelLabels[level]} ${value} คนต่อ 1 ผลงานแล้ว`;
    });
  }
  function saveWork(item: ReviewItem, value: string) {
    void run(async () => {
      setData(
        await api<ReviewData>("reviewSettings", {
          id: item.id,
          level: item.level,
          count: value,
        }),
      );
      return value
        ? `ผลงาน "${item.title}" ต้องมีผู้ตรวจรับรอง ${value} คน`
        : `ผลงาน "${item.title}" กลับไปใช้จำนวนตามค่ากลางแล้ว`;
    });
  }
  function approve() {
    if (!picked.length) return;
    if (
      !window.confirm(
        `อนุมัติแทนผู้ตรวจ ${picked.length} ผลงานหรือไม่?\nผลงานจะผ่านการตรวจในระดับที่รออยู่ทันที และบันทึกชื่อคุณไว้ในประวัติผลงาน`,
      )
    )
      return;
    void run(async () => {
      const result = await api<ReviewData>("reviewApprove", {
        items: picked.map((item) => ({
          id: item.id,
          versionId: item.versionId,
        })),
        comment: note.trim(),
      });
      setData(result);
      setChosen([]);
      setNote("");
      return `อนุมัติแทนแล้ว ${result.approved} ผลงาน`;
    });
  }

  return (
    <div className="review-control" aria-busy={busy}>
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
      ) : (
        <>
          <section
            className="participation-card review-defaults"
            aria-labelledby="review-defaults-title"
          >
            <h2 id="review-defaults-title">จำนวนผู้ตรวจที่ต้องรับรองต่อ 1 ผลงาน</h2>
            <p className="muted">
              ผลงานจะผ่านระดับนั้นเมื่อผู้ตรวจรับรองครบตามจำนวน ใช้กับผลงานที่รอตรวจอยู่ด้วย
              ยกเว้นผลงานที่ตั้งจำนวนไว้เอง ถ้าผู้ตรวจคนใดส่งกลับแก้ไข ผลงานจะกลับไปที่ครูทันที
            </p>
            <div className="review-levels">
              {levels.map((level) => (
                <div className="review-level" key={level}>
                  <div>
                    <strong>{reviewLevelLabels[level]}</strong>
                    <span>{levelReviewers[level]}</span>
                  </div>
                  <div
                    className="review-segments"
                    role="group"
                    aria-label={`จำนวนผู้ตรวจ${reviewLevelLabels[level]}`}
                  >
                    {Array.from({ length: data.max }, (_, i) => i + 1).map(
                      (value) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={data.defaults[level] === value}
                          disabled={busy}
                          onClick={() => saveDefault(level, value)}
                        >
                          {value} คน
                        </button>
                      ),
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section
            className="participation-card review-queue"
            aria-labelledby="review-queue-title"
          >
            <div className="review-queue-head">
              <h2 id="review-queue-title">ผลงานที่รอตรวจ</h2>
              <div className="review-filters" role="group" aria-label="แสดง">
                {(
                  [
                    ["all", "ทั้งหมด"],
                    ["SCHOOL", reviewLevelLabels.SCHOOL],
                    ["DISTRICT", reviewLevelLabels.DISTRICT],
                    ["ready", "อนุมัติแทนได้"],
                  ] as [Filter, string][]
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={filter === value}
                    onClick={() => setFilter(value)}
                  >
                    {label} <span>{count(value)}</span>
                  </button>
                ))}
              </div>
            </div>
            <p className="muted">
              อนุมัติแทนได้เมื่อผู้ตรวจคนอื่นรับรองแล้วอย่างน้อย 1 คน
              ติ๊กได้หลายผลงานแล้วกดอนุมัติครั้งเดียว ครั้งละไม่เกิน {data.batchMax} ผลงาน
            </p>
            {shown.length ? (
              <ul className="review-items">
                {shown.map((item) => {
                  const on = picked.some((entry) => entry.id === item.id);
                  return (
                    <li
                      key={item.id}
                      className={on ? "review-item chosen" : "review-item"}
                    >
                      <input
                        type="checkbox"
                        className="review-check"
                        checked={on}
                        disabled={busy || !item.canApprove}
                        onChange={(event) =>
                          toggle(item.id, event.target.checked)
                        }
                        aria-label={`เลือก ${item.title}`}
                        title={
                          item.canApprove
                            ? "เลือกเพื่ออนุมัติแทน"
                            : "ต้องมีผู้ตรวจคนอื่นรับรองก่อน 1 คน"
                        }
                      />
                      <div className="review-main">
                        <strong>{item.title}</strong>
                        <span>
                          {item.authorName} · {item.schoolName}
                        </span>
                        <span className="review-tags">
                          <span className="approval-badge">
                            {approvalLabel(
                              `${item.level}_PENDING`,
                              item.schoolName,
                            )}
                          </span>
                          {item.sentAt && (
                            <span>ส่งเมื่อ {dateText(item.sentAt)}</span>
                          )}
                        </span>
                        {item.approvers.length ? (
                          <ul className="review-approvers">
                            {item.approvers.map((person, index) => (
                              <li key={index}>
                                <CircleCheck size={15} aria-hidden="true" />
                                <span>
                                  รับรองโดย {person.name}
                                  {roleLabels[person.role]
                                    ? ` (${roleLabels[person.role]})`
                                    : ""}{" "}
                                  · {dateText(person.at)}
                                  {person.comment && ` · "${person.comment}"`}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="review-none">ยังไม่มีผู้ตรวจรับรอง</p>
                        )}
                        {item.reviewers < item.required && (
                          <p className="review-warning">
                            <TriangleAlert size={15} aria-hidden="true" />
                            มีผู้ตรวจในระบบ {item.reviewers} คน
                            น้อยกว่าจำนวนที่ต้องรับรอง
                          </p>
                        )}
                      </div>
                      <div className="review-side">
                        <div
                          className="review-progress"
                          aria-label={`รับรองแล้ว ${item.approved} จาก ${item.required} คน`}
                        >
                          <span aria-hidden="true">
                            {Array.from({ length: item.required }, (_, i) => (
                              <i
                                key={i}
                                className={i < item.approved ? "done" : ""}
                              />
                            ))}
                          </span>
                          <strong>
                            {item.approved}/{item.required}
                          </strong>
                        </div>
                        <label className="review-need">
                          <UsersRound size={14} aria-hidden="true" />
                          <span className="sr-only">จำนวนผู้ตรวจของผลงานนี้</span>
                          <select
                            value={item.custom ? String(item.required) : ""}
                            disabled={busy}
                            onChange={(event) =>
                              saveWork(item, event.target.value)
                            }
                          >
                            <option value="">
                              ตามค่ากลาง ({data.defaults[item.level]} คน)
                            </option>
                            {Array.from(
                              { length: data.max },
                              (_, i) => i + 1,
                            ).map((value) => (
                              <option key={value} value={value}>
                                ผลงานนี้ {value} คน
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          className="text-link"
                          disabled={busy}
                          onClick={() => onOpen(item.id)}
                        >
                          <Eye size={16} aria-hidden="true" /> เปิดดูผลงาน
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="review-empty">
                {items.length ? "ไม่มีผลงานในรายการนี้" : "ไม่มีผลงานรอตรวจในขณะนี้"}
              </p>
            )}
            {ready.length > 0 && (
              // It stays in view only while works are chosen, so it does not cover the list.
              <div
                className={
                  picked.length
                    ? "participation-save review-bar active"
                    : "participation-save review-bar"
                }
              >
                <label className="review-all">
                  <input
                    type="checkbox"
                    checked={picked.length === ready.length}
                    disabled={busy}
                    onChange={(event) =>
                      setChosen(
                        event.target.checked
                          ? ready.slice(0, data.batchMax).map((item) => item.id)
                          : [],
                      )
                    }
                  />
                  เลือกทั้งหมดที่อนุมัติแทนได้ ({ready.length})
                </label>
                <input
                  className="review-note"
                  value={note}
                  maxLength={500}
                  placeholder="หมายเหตุ เช่น ผู้ตรวจติดราชการ (ไม่บังคับ)"
                  aria-label="หมายเหตุการอนุมัติแทน"
                  onChange={(event) => setNote(event.target.value)}
                />
                <button
                  className="primary-button"
                  disabled={
                    busy || !picked.length || picked.length > data.batchMax
                  }
                  onClick={approve}
                >
                  <CheckCheck size={17} aria-hidden="true" />
                  อนุมัติแทน {picked.length} ผลงาน
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
