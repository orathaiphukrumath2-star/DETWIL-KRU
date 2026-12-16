"use client";

import { useState } from "react";
import {
  Download,
  ExternalLink,
  FileArchive,
  FileText,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Link2,
  LoaderCircle,
  Maximize2,
  Music,
  Presentation,
  RotateCcw,
  Table2,
  Video,
  type LucideIcon,
} from "lucide-react";
import { useCheckedFile } from "@/components/useCheckedFile";
import type { Attachment } from "@/lib/works";
import { attachmentHref } from "@/lib/presentation";
import { embedOf, linkHost } from "@/lib/embed";
import {
  downloadFileBlob,
  driveOpenUrl,
  driveViewerUrl,
  fileKind,
  formatBytes,
  saveBlob,
  type FileKind,
} from "@/lib/fileClient";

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
            setError(
              cause instanceof Error ? cause.message : "ดาวน์โหลดไม่สำเร็จ",
            );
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

const kindIcons: Record<FileKind, LucideIcon> = {
  pdf: FileText,
  image: ImageIcon,
  document: FileText,
  sheet: Table2,
  slides: Presentation,
  video: Video,
  audio: Music,
  other: FileArchive,
};

// Shows the content itself inside the page: uploaded files, and links to services that allow it.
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
  const isFile = Boolean(item.fileId);
  const showable = isFile && kind !== "other";
  // A published file is shared with Google's viewer; drafts go through the checked file route.
  const publicViewer =
    !preview && showable ? driveViewerUrl(item.viewerId) : "";
  const checked = showable && !publicViewer && Boolean(workId);
  const { holder, loaded, retry } = useCheckedFile<HTMLDivElement>(
    workId,
    item,
    checked,
    preview,
  );
  const [unplayable, setUnplayable] = useState(false);

  const link = isFile ? "" : attachmentHref(workId, item);
  const embed = link ? embedOf(link) : null;
  const Icon = isFile
    ? kindIcons[kind]
    : embed
      ? {
          image: ImageIcon,
          document: FileText,
          slides: Presentation,
          video: Video,
          folder: FolderOpen,
          form: FileText,
        }[embed.kind]
      : Link2;
  const meta = isFile
    ? [item.fileName, formatBytes(item.size)].filter(Boolean).join(" · ") ||
      "ไฟล์แนบ"
    : embed?.source || linkHost(link) || "ลิงก์ภายนอก";
  const frame = isFile
    ? {
        pdf: "document",
        document: "document",
        sheet: "document",
        slides: "slides",
        image: "image",
        video: "video",
        audio: "audio",
        other: "document",
      }[kind]
    : embed?.kind || "document";
  const loadedKind = fileKind(loaded.mime);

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
          {link && embed && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="resource-open"
              aria-label={`เปิด ${item.title} เต็มจอ`}
            >
              <Maximize2 size={17} />
              <span>เต็มจอ</span>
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
              <span>เต็มจอ</span>
            </a>
          )}
          {loaded.status === "ready" && loadedKind === "pdf" && (
            <a
              href={loaded.url}
              target="_blank"
              rel="noopener"
              className="resource-open"
              aria-label={`เปิด ${item.title} เต็มจอ`}
            >
              <Maximize2 size={17} />
              <span>เต็มจอ</span>
            </a>
          )}
          {isFile && !publicViewer && (
            <FileDownloadButton workId={workId} item={item} preview={preview} />
          )}
        </div>
      </figcaption>
      {embed && (
        <>
          <iframe
            className={`file-frame frame-${frame}`}
            src={embed.src}
            title={item.title}
            loading="lazy"
            allow="fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
          {preview && embed.needsSharing && (
            <p className="viewer-hint">
              ถ้าไม่เห็นเนื้อหา ให้เปิดแชร์ใน {embed.source} เป็น “ทุกคนที่มีลิงก์ดูได้”
            </p>
          )}
        </>
      )}
      {link && !embed && (
        <a
          className="link-card"
          href={link}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Globe size={28} aria-hidden="true" />
          <span>
            <strong>{linkHost(link)}</strong>
            เว็บไซต์นี้ไม่อนุญาตให้แสดงในหน้าผลงาน กดเพื่อเปิดในแท็บใหม่
          </span>
          <ExternalLink size={18} aria-hidden="true" />
        </a>
      )}
      {isFile && !showable && (
        <p className="viewer-hint">
          ไฟล์ชนิดนี้เปิดดูในหน้าเว็บไม่ได้ กดดาวน์โหลดเพื่อเปิดในเครื่อง
        </p>
      )}
      {publicViewer && (
        <iframe
          className={`file-frame frame-${frame}`}
          src={publicViewer}
          title={`ตัวแสดงไฟล์ ${item.title}`}
          loading="lazy"
          allow="fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      )}
      {checked && (
        <div ref={holder} className={`file-stage frame-${frame}`}>
          {loaded.status === "ready" && !unplayable ? (
            loadedKind === "image" ? (
              <img src={loaded.url} alt={item.title} className="file-image" />
            ) : loadedKind === "video" ? (
              <video
                className="file-video"
                src={loaded.url}
                controls
                playsInline
                onError={() => setUnplayable(true)}
              />
            ) : loadedKind === "audio" ? (
              <audio
                className="file-audio"
                src={loaded.url}
                controls
                onError={() => setUnplayable(true)}
              />
            ) : (
              <iframe
                className={`file-frame frame-${frame}`}
                src={loaded.url}
                title={`ตัวอย่างไฟล์ ${item.title}`}
              />
            )
          ) : loaded.status === "error" || unplayable ? (
            <div className="file-placeholder" role="status">
              <span>
                {unplayable
                  ? "เบราว์เซอร์นี้เล่นไฟล์นี้ไม่ได้ กรุณาดาวน์โหลด"
                  : loaded.message}
              </span>
              {!unplayable && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={retry}
                >
                  <RotateCcw size={16} /> ลองอีกครั้ง
                </button>
              )}
            </div>
          ) : (
            <div className="file-placeholder" role="status">
              <LoaderCircle className="spin" size={22} />
              <span>
                {loaded.status === "loading" && loaded.progress > 0
                  ? `กำลังโหลดไฟล์ ${Math.round(loaded.progress * 100)}%`
                  : ["document", "sheet", "slides"].includes(kind)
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
