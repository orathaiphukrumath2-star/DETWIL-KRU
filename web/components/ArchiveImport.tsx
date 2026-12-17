"use client";

import { useEffect, useState } from "react";
import {
  CircleAlert,
  CircleCheck,
  Download,
  FileSpreadsheet,
  History,
  LoaderCircle,
  Trash2,
  Upload,
} from "lucide-react";
import {
  archiveSheetName,
  archiveTemplate,
  readArchiveRows,
  type ArchiveRow,
} from "@/lib/archive";
import { memberApi as api } from "@/lib/workClient";
import {
  semesterLabels,
  subjectGroups,
  typeLabels,
  workTypes,
  type School,
} from "@/lib/works";
import { readCsv, readXlsx, SpreadsheetError, writeXlsx } from "@/lib/xlsx";

type ArchiveData = {
  lastYear: number;
  maxRows: number;
  schools: School[];
  batches: {
    id: string;
    fileName: string;
    count: number;
    createdAt: string;
    createdBy: string;
  }[];
};
type RowResult = { status: "ready" | "duplicate" | "error"; message: string };
type ImportResult = {
  rows: RowResult[];
  ready: number;
  duplicates: number;
  errors: number;
  imported?: number;
};
type Chosen = {
  fileName: string;
  rows: { line: number; data: ArchiveRow }[];
  result: ImportResult;
};
const maxSheetBytes = 5 * 1024 * 1024;
const statusLabels = {
  ready: "พร้อมนำเข้า",
  duplicate: "ซ้ำ ข้ามแถวนี้",
  error: "ต้องแก้ไข",
};

function dateText(value: string) {
  const date = new Date(value);
  return isNaN(date.getTime())
    ? ""
    : date.toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });
}

// Administrators add works of previous years from a spreadsheet: check first, import after.
export function ArchiveImport() {
  const [data, setData] = useState<ArchiveData | null>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  // What the page is doing now, shown to the user; "" when it waits for them.
  const [working, setWorking] = useState("กำลังโหลดข้อมูล");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run(label: string, task: () => Promise<void>) {
    setWorking(label);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "ทำรายการไม่สำเร็จ กรุณาลองใหม่",
      );
    } finally {
      setWorking("");
    }
  }
  const load = async () => setData(await api<ArchiveData>("archiveData"));
  useEffect(() => {
    void run("กำลังโหลดข้อมูล", load);
  }, []);

  function downloadTemplate() {
    if (!data) return;
    const url = URL.createObjectURL(
      writeXlsx(
        archiveTemplate({
          schools: data.schools.map((school) => school.name),
          types: workTypes.map((type) => typeLabels[type]),
          semesters: ["1", "2", "all"].map((code) => semesterLabels[code]),
          groups: subjectGroups,
          lastYear: data.lastYear,
          maxRows: data.maxRows,
        }),
      ),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "แบบฟอร์มนำเข้าผลงานปีก่อน.xlsx";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function checkFile(file: File) {
    setChosen(null);
    void run("กำลังตรวจไฟล์", async () => {
      if (!data) throw new Error("ยังโหลดรายชื่อโรงเรียนไม่สำเร็จ กรุณาลองใหม่");
      if (/\.xls$/i.test(file.name))
        throw new Error(
          "ไฟล์นี้เป็น Excel รุ่นเก่า (.xls) กรุณาเปิดใน Excel แล้วบันทึกเป็น .xlsx",
        );
      if (file.size > maxSheetBytes)
        throw new Error("ไฟล์ใหญ่เกิน 5 MB กรุณาแบ่งเป็นหลายไฟล์");
      const bytes = new Uint8Array(await file.arrayBuffer());
      let table: string[][];
      try {
        table = /\.(csv|txt)$/i.test(file.name)
          ? readCsv(bytes)
          : await readXlsx(bytes, archiveSheetName);
      } catch (cause) {
        throw cause instanceof SpreadsheetError
          ? cause
          : new Error("อ่านไฟล์นี้ไม่ได้ กรุณาบันทึกเป็น .xlsx แล้วลองใหม่");
      }
      const { rows, error: problem } = readArchiveRows(table, subjectGroups);
      if (problem) throw new Error(problem);
      if (rows.length > data.maxRows)
        throw new Error(
          `ไฟล์นี้มี ${rows.length} ผลงาน นำเข้าได้ครั้งละ ${data.maxRows} กรุณาแบ่งเป็นหลายไฟล์`,
        );
      const result = await api<ImportResult>("archiveImport", {
        check: true,
        fileName: file.name.slice(0, 180),
        rows: rows.map((row) => row.data),
      });
      setChosen({ fileName: file.name.slice(0, 180), rows, result });
    });
  }

  function importRows() {
    if (!chosen) return;
    void run("กำลังนำเข้าผลงาน", async () => {
      const result = await api<ImportResult>("archiveImport", {
        fileName: chosen.fileName,
        rows: chosen.rows.map((row) => row.data),
      });
      setChosen(null);
      await load();
      setNotice(
        `นำเข้า ${result.imported} ผลงานแล้ว ดูได้ในคลังสื่อและนวัตกรรมโรงเรียน`,
      );
    });
  }

  function removeBatch(batch: ArchiveData["batches"][number]) {
    if (
      !window.confirm(
        `ลบผลงาน ${batch.count} รายการที่นำเข้าจาก “${batch.fileName || "ไฟล์"}” ออกจากคลังหรือไม่?`,
      )
    )
      return;
    void run("กำลังลบ", async () => {
      const { removed } = await api<{ removed: number }>("archiveDelete", {
        id: batch.id,
      });
      await load();
      setNotice(`ลบผลงานที่นำเข้า ${removed} รายการแล้ว`);
    });
  }

  const busy = Boolean(working);
  return (
    <div className="archive-import" aria-busy={busy}>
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
      <ol className="import-steps">
        <li className="import-step">
          <h2>
            <span className="section-number">1</span> กรอกแบบฟอร์ม Excel
          </h2>
          <p>
            ดาวน์โหลดแบบฟอร์ม กรอก 1 แถวต่อ 1 ผลงาน
            มีรายชื่อโรงเรียนและประเภทผลงานให้เลือกในไฟล์
            {data && ` ใช้กับผลงานถึงปีการศึกษา ${data.lastYear}`}
          </p>
          <button
            className="secondary-button"
            disabled={busy || !data}
            onClick={downloadTemplate}
          >
            <Download size={17} aria-hidden="true" /> ดาวน์โหลดแบบฟอร์ม
          </button>
        </li>
        <li className="import-step">
          <h2>
            <span className="section-number">2</span> เลือกไฟล์ที่กรอกแล้ว
          </h2>
          <p>
            ระบบตรวจทุกแถวให้ดูก่อน ยังไม่บันทึกจนกว่าจะกดนำเข้า รับไฟล์ .xlsx และ .csv
            {data && ` ครั้งละไม่เกิน ${data.maxRows} ผลงาน`}
          </p>
          <label
            className={`primary-button import-file ${busy || !data ? "is-disabled" : ""}`}
          >
            {working === "กำลังตรวจไฟล์" ? (
              <LoaderCircle className="spin" size={17} aria-hidden="true" />
            ) : (
              <Upload size={17} aria-hidden="true" />
            )}
            {working === "กำลังตรวจไฟล์" ? working : "เลือกไฟล์ Excel"}
            <input
              type="file"
              accept=".xlsx,.csv,.xls"
              disabled={busy || !data}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) checkFile(file);
              }}
            />
          </label>
        </li>
      </ol>
      {chosen && (
        <section className="import-result" aria-labelledby="import-title">
          <h2 id="import-title">
            <FileSpreadsheet size={21} aria-hidden="true" /> ผลการตรวจ{" "}
            {chosen.fileName}
          </h2>
          <ul className="import-summary">
            <li className="import-ready">
              พร้อมนำเข้า {chosen.result.ready} แถว
            </li>
            {chosen.result.duplicates > 0 && (
              <li className="import-duplicate">
                ซ้ำ {chosen.result.duplicates} แถว
              </li>
            )}
            {chosen.result.errors > 0 && (
              <li className="import-error">
                ต้องแก้ไข {chosen.result.errors} แถว
              </li>
            )}
          </ul>
          <div
            className="import-table"
            tabIndex={0}
            role="region"
            aria-label="ผลการตรวจแต่ละแถว"
          >
            <table>
              <thead>
                <tr>
                  <th>แถว</th>
                  <th>ผลการตรวจ</th>
                  <th>ปี</th>
                  <th>โรงเรียน</th>
                  <th>ครู</th>
                  <th>ชื่อผลงาน</th>
                  <th>ประเภท</th>
                </tr>
              </thead>
              <tbody>
                {/* Rows that need attention come first. */}
                {["error", "duplicate", "ready"].flatMap((status) =>
                  chosen.rows.map(({ line, data: row }, index) => {
                    const result = chosen.result.rows[index];
                    if (result?.status !== status) return null;
                    return (
                      <tr key={line}>
                        <td>{line}</td>
                        <td>
                          <span className={`import-${result.status}`}>
                            {statusLabels[result.status]}
                          </span>
                          {result.status === "error" && (
                            <div>{result.message}</div>
                          )}
                        </td>
                        <td>{row.year}</td>
                        <td>{row.school}</td>
                        <td>{row.teacher}</td>
                        <td>{row.title}</td>
                        <td>{typeLabels[row.type] || row.type}</td>
                      </tr>
                    );
                  }),
                )}
              </tbody>
            </table>
          </div>
          <div className="import-actions">
            <button
              className="primary-button"
              disabled={busy || !chosen.result.ready}
              onClick={importRows}
            >
              {working === "กำลังนำเข้าผลงาน" ? (
                <LoaderCircle className="spin" size={17} aria-hidden="true" />
              ) : (
                <Upload size={17} aria-hidden="true" />
              )}
              นำเข้า {chosen.result.ready} ผลงาน
            </button>
            <button
              className="secondary-button"
              disabled={busy}
              onClick={() => setChosen(null)}
            >
              ยกเลิก
            </button>
          </div>
        </section>
      )}
      <section className="import-batches" aria-labelledby="batches-title">
        <h2 id="batches-title">
          <History size={21} aria-hidden="true" /> ชุดที่นำเข้าแล้ว
        </h2>
        {data?.batches.length ? (
          <ul>
            {data.batches.map((batch) => (
              <li key={batch.id}>
                <div>
                  <strong>{batch.fileName || "ไฟล์นำเข้า"}</strong>
                  <span>
                    {[
                      `${batch.count} ผลงาน`,
                      dateText(batch.createdAt),
                      batch.createdBy,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                <button
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => removeBatch(batch)}
                >
                  <Trash2 size={16} aria-hidden="true" /> ลบทั้งชุด
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">
            {data ? "ยังไม่มีชุดที่นำเข้า" : working || "ยังโหลดรายการที่นำเข้าไม่ได้"}
          </p>
        )}
      </section>
    </div>
  );
}
