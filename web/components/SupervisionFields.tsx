"use client";

import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import {
  gregorianDate,
  maxSupervisionRounds,
  newRound,
  thaiDate,
  todayIso,
} from "@/lib/supervision";
import type { Supervision, SupervisionRound } from "@/lib/works";

const texts: {
  key: "strengths" | "change" | "result";
  label: string;
  hint: string;
}[] = [
  { key: "strengths", label: "จุดเด่น", hint: "สิ่งที่ทำได้ดีจากการนิเทศ" },
  { key: "change", label: "สิ่งที่ปรับปรุง", hint: "สิ่งที่จะปรับหลังการนิเทศ" },
  { key: "result", label: "ผลที่เกิดขึ้น", hint: "ผลกับผู้เรียนหรือการสอนหลังปรับปรุง" },
];

/** The optional supervision part of a work. Filled in only when the work was supervised. */
export function SupervisionFields({
  value,
  fileCount,
  readonly,
  onChange,
  children,
}: {
  value?: Supervision;
  // Photos and files already attached to this part.
  fileCount: number;
  readonly: boolean;
  onChange: (value: Supervision | undefined) => void;
  // The photo rows and their add button.
  children: ReactNode;
}) {
  const rounds = value?.rounds || [];
  const isPublic = value?.isPublic === true;
  const today = todayIso();
  const setRounds = (next: SupervisionRound[]) =>
    onChange(next.length || fileCount ? { isPublic, rounds: next } : undefined);
  const update = (index: number, patch: Partial<SupervisionRound>) =>
    setRounds(
      rounds.map((round, i) => (i === index ? { ...round, ...patch } : round)),
    );
  const remove = (index: number) => {
    const round = rounds[index];
    const filled = [
      round.date,
      round.supervisors,
      round.focus,
      round.strengths,
      round.change,
      round.result,
    ].some((text) => String(text || "").trim());
    if (filled && !window.confirm(`ลบข้อมูลการนิเทศครั้งที่ ${round.roundNo} หรือไม่?`))
      return;
    setRounds(rounds.filter((_, i) => i !== index));
  };

  if (!rounds.length && !fileCount)
    return (
      <>
        <p className="muted">
          ไม่บังคับ กรอกเฉพาะเมื่อผลงานนี้ได้รับการนิเทศ เช่น
          ศึกษานิเทศก์หรือผู้บริหารเข้าสังเกตการสอน
        </p>
        {!readonly && (
          <button
            type="button"
            className="secondary-button supervision-start"
            onClick={() => setRounds([newRound([])])}
          >
            <Plus size={16} /> เพิ่มข้อมูลการนิเทศ
          </button>
        )}
      </>
    );

  return (
    <>
      <div className="supervision-public">
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => onChange({ isPublic: e.target.checked, rounds })}
          />
          เผยแพร่ข้อมูลการนิเทศในหน้าเว็บสาธารณะ (รวมชื่อผู้นิเทศและภาพ)
        </label>
        <span className="muted">
          {isPublic
            ? "ข้อมูลนี้จะแสดงในหน้าเผยแพร่ หลังผ่านการตรวจและกดเผยแพร่"
            : "ไม่ติ๊กไว้ ข้อมูลนี้แสดงเฉพาะผู้จัดทำและผู้ตรวจ"}
        </span>
      </div>
      {rounds.map((round, index) => {
        const shownDate = thaiDate(round.date);
        return (
          <fieldset className="supervision-round" key={index}>
            <legend>การนิเทศครั้งที่ {round.roundNo || "…"}</legend>
            <div className="supervision-grid">
              <label>
                ครั้งที่
                <input
                  type="number"
                  min={1}
                  max={99}
                  step={1}
                  required
                  value={round.roundNo}
                  onChange={(e) => update(index, { roundNo: e.target.value })}
                />
              </label>
              <label>
                วันที่นิเทศ
                <input
                  type="date"
                  required
                  min="2000-01-01"
                  max={today}
                  value={round.date}
                  onChange={(e) =>
                    update(index, { date: gregorianDate(e.target.value) })
                  }
                />
                {shownDate && <span className="muted">{shownDate}</span>}
              </label>
              <label>
                ผู้นิเทศ
                <input
                  required
                  maxLength={300}
                  placeholder="ชื่อและตำแหน่ง คั่นด้วยเครื่องหมายจุลภาค"
                  value={round.supervisors}
                  onChange={(e) =>
                    update(index, { supervisors: e.target.value })
                  }
                />
              </label>
            </div>
            <label>
              ประเด็นการนิเทศ
              <textarea
                rows={2}
                required
                maxLength={1000}
                placeholder="เช่น การใช้คำถามกระตุ้นการคิด การใช้สื่อ การวัดผลระหว่างเรียน"
                value={round.focus}
                onChange={(e) => update(index, { focus: e.target.value })}
              />
            </label>
            <div className="supervision-texts">
              {texts.map(({ key, label, hint }) => (
                <label key={key}>
                  {label} (ไม่บังคับ)
                  <textarea
                    rows={3}
                    maxLength={1000}
                    placeholder={hint}
                    value={round[key]}
                    onChange={(e) =>
                      update(index, {
                        [key]: e.target.value,
                      } as Partial<SupervisionRound>)
                    }
                  />
                </label>
              ))}
            </div>
            {!readonly && (
              <button
                type="button"
                className="secondary-button supervision-remove"
                onClick={() => remove(index)}
              >
                <Trash2 size={15} /> ลบการนิเทศครั้งนี้
              </button>
            )}
          </fieldset>
        );
      })}
      {!readonly && rounds.length < maxSupervisionRounds && (
        <button
          type="button"
          className="secondary-button supervision-start"
          onClick={() => setRounds([...rounds, newRound(rounds)])}
        >
          <Plus size={16} />
          {rounds.length ? "เพิ่มการนิเทศอีกครั้ง" : "เพิ่มข้อมูลการนิเทศ"}
        </button>
      )}
      {children}
    </>
  );
}
