"use client";

import { useEffect, useRef, useState } from "react";
import {
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  LoaderCircle,
  Maximize2,
  Presentation,
  RotateCcw,
} from "lucide-react";
import type { Attachment } from "@/lib/works";
import { attachmentHref } from "@/lib/presentation";
import {
  downloadFileBlob,
  driveOpenUrl,
  driveViewerUrl,
  fileKind,
  formatBytes,
  saveBlob,
} from "@/lib/fileClient";
import { memberApi } from "@/lib/workClient";

type Loaded = {
  status: "idle" | "loading" | "ready" | "error";
  progress: number;
  url: string;
  mime: string;
  message: string;
};
const idle: Loaded = { status: "idle", progress: 0, url: "", mime: "", message: "" };

export function FileDownloadButton({
  workId,
  item,
  preview,
  label = "ดาวน์โหลด",
}: {
  workId: string;
  item: Attachment;
  preview: boolean;
  label?: string;
}) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  if (!workId || !item.fileId) return null;
  return (
    <>
      <button
        type="button"
        className="resource-open"
        disabled={progress !== null}
        title={`ดาวน์โหลด ${item.fileName || item.title}`}
        onClick={async () => {
          setError("");
          setProgress(0);
          try {
            const file = await downloadFileBlob(workId, item.fileId, {
              preview,
              onProgress: setProgress,
            });
            saveBlob(file.blob, item.fileName || file.name);
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : "ดาวน์โหลดไม่สำเร็จ");
          } finally {
            setProgress(null);
          }
        }}
      >
        {progress === null ? (
          <Download size={17} />
        ) : (
          <LoaderCircle className="spin" size={17} />
        )}
        <span>
          {progress === null ? label : `${Math.round(progress * 100)}%`}
        </span>
      </button>
      {error && (
        <span className="viewer-error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}

export function AttachmentViewer({
  workId,
  item,
  preview,
}: {
  workId: string;
  item: Attachment;
  preview: boolean;
}) {
  const kind = fileKind(item.mime);
  const publicViewer = !preview ? driveViewerUrl(item.viewerId) : "";
  // Private drafts render through the checked file route, loaded when scrolled near.
  const privateFile = preview && Boolean(item.fileId && workId);
  const holder = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>(idle);

  useEffect(() => {
    if (!privateFile || !holder.current) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    observer.observe(holder.current);
    return () => observer.disconnect();
  }, [privateFile]);

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    let url = "";
    void (async () => {
      setLoaded({ ...idle, status: "loading" });
      try {
        let variant: "original" | "pdf" = "original";
        let mime = item.mime || "";
        if (!["pdf", "image"].includes(fileKind(mime))) {
          // DOCX/PPTX are shown as a PDF that Google makes once and keeps private.
          const info = await memberApi<{ variant: string; mime: string }>(
            "filePreview",
            { id: workId, fileId: item.fileId },
          );
          variant = info.variant === "pdf" ? "pdf" : "original";
          mime = variant === "pdf" ? "application/pdf" : info.mime;
        }
        if (controller.signal.aborted) return;
        if (!["pdf", "image"].includes(fileKind(mime))) {
          setLoaded({
            ...idle,
            status: "error",
            message: "ไฟล์ชนิดนี้แสดงในหน้าไม่ได้ กรุณาดาวน์โหลด",
          });
          return;
        }
        const file = await downloadFileBlob(workId, item.fileId, {
          preview: true,
          variant,
          signal: controller.signal,
          onProgress: (progress) =>
            setLoaded((previous) => ({ ...previous, progress })),
        });
        url = URL.createObjectURL(file.blob);
        setLoaded({ status: "ready", progress: 1, url, mime: file.mime, message: "" });
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoaded({
          ...idle,
          status: "error",
          message:
            error instanceof Error ? error.message : "แสดงไฟล์ไม่สำเร็จ กรุณาลองใหม่",
        });
      }
    })();
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [visible, attempt, workId, item.fileId, item.mime]);

  const Icon = !item.fileId
    ? Link2
    : kind === "image"
      ? ImageIcon
      : kind === "slides"
        ? Presentation
        : FileText;
  const meta = item.fileId
    ? [item.fileName, formatBytes(item.size)].filter(Boolean).join(" · ") ||
      "ไฟล์แนบ"
    : "ลิงก์ภายนอก";
  const link = item.fileId ? "" : attachmentHref(workId, item);
  const frameKind = kind === "slides" ? "slides" : kind === "image" ? "image" : "document";

  return (
    <figure className="attachment-viewer">
      <figcaption className="attachment-viewer-head">
        <Icon size={22} aria-hidden="true" />
        <div>
          <strong>{item.title}</strong>
          <span>
            {meta}
            {preview && !item.isPublic ? " · ไม่เผยแพร่สาธารณะ" : ""}
          </span>
          {item.note && <p className="preserve-text">{item.note}</p>}
        </div>
        <div className="attachment-viewer-actions">
          {link && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="resource-open"
              aria-label={`เปิด ${item.title}`}
            >
              <ExternalLink size={17} />
              <span>เปิดเนื้อหา</span>
            </a>
          )}
          {publicViewer && (
            <a
              href={driveOpenUrl(item.viewerId)}
              target="_blank"
              rel="noopener noreferrer"
              className="resource-open"
              aria-label={`เปิด ${item.title} เต็มจอ`}
            >
              <Maximize2 size={17} />
              <span>เปิดเต็มจอ</span>
            </a>
          )}
          {loaded.status === "ready" && (
            <a
              href={loaded.url}
              target="_blank"
              rel="noopener"
              className="resource-open"
              aria-label={`เปิด ${item.title} ในแท็บใหม่`}
            >
              <ExternalLink size={17} />
              <span>แท็บใหม่</span>
            </a>
          )}
          {item.fileId && !publicViewer && (
            <FileDownloadButton workId={workId} item={item} preview={preview} />
          )}
        </div>
      </figcaption>
      {publicViewer && (
        <iframe
          className={`file-frame frame-${frameKind}`}
          src={publicViewer}
          title={`ตัวแสดงไฟล์ ${item.title}`}
          loading="lazy"
          allow="fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      )}
      {privateFile && (
        <div ref={holder} className={`file-stage frame-${frameKind}`}>
          {loaded.status === "ready" ? (
            fileKind(loaded.mime) === "image" ? (
              <img src={loaded.url} alt={item.title} className="file-image" />
            ) : (
              <iframe
                className={`file-frame frame-${frameKind}`}
                src={loaded.url}
                title={`ตัวอย่างไฟล์ ${item.title}`}
              />
            )
          ) : loaded.status === "error" ? (
            <div className="file-placeholder" role="status">
              <span>{loaded.message}</span>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setAttempt((value) => value + 1)}
              >
                <RotateCcw size={16} /> ลองอีกครั้ง
              </button>
            </div>
          ) : (
            <div className="file-placeholder" role="status">
              <LoaderCircle className="spin" size={22} />
              <span>
                {loaded.status === "loading" && loaded.progress > 0
                  ? `กำลังโหลดไฟล์ ${Math.round(loaded.progress * 100)}%`
                  : kind === "document" || kind === "slides"
                    ? "กำลังเตรียมตัวอย่างเอกสาร (ครั้งแรกอาจใช้เวลาครู่หนึ่ง)"
                    : "กำลังเตรียมไฟล์"}
              </span>
              {loaded.status === "loading" && loaded.progress > 0 && (
                <progress value={loaded.progress} max={1} />
              )}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}
