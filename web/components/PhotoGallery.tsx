"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ImageOff,
  LoaderCircle,
  RotateCcw,
  X,
} from "lucide-react";
import { useCheckedFile } from "@/components/useCheckedFile";
import type { Attachment } from "@/lib/works";
import { attachmentHref } from "@/lib/presentation";
import { driveImageUrl } from "@/lib/fileClient";
import { photoCaption } from "@/lib/viewer";

type Source = { small: string; large: string };

function Photo({
  workId,
  item,
  preview,
  onSource,
  onOpen,
}: {
  workId: string;
  item: Attachment;
  preview: boolean;
  onSource: (id: string, source: Source) => void;
  onOpen: () => void;
}) {
  // Published photos come from Google's image server. If it refuses, use the checked file route.
  const [sharedFailed, setSharedFailed] = useState(false);
  const [broken, setBroken] = useState(false);
  const shared =
    !preview && !sharedFailed && item.fileId
      ? {
          small: driveImageUrl(item.viewerId, 900),
          large: driveImageUrl(item.viewerId, 2000),
        }
      : { small: "", large: "" };
  const link = item.fileId ? "" : attachmentHref(workId, item);
  const { holder, loaded, retry } = useCheckedFile<HTMLDivElement>(
    workId,
    item,
    Boolean(item.fileId && workId && !shared.small),
    preview,
  );
  const small = shared.small || link || loaded.url;
  const large = shared.large || link || loaded.url;
  useEffect(() => {
    onSource(item.id, { small, large });
  }, [item.id, small, large, onSource]);
  // The page arrives with the image already loading. If it fails before React attaches onError,
  // that error is lost and the photo stays broken, so load it once more now that the handler is there.
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const element = image.current;
    if (element?.complete && element.naturalWidth === 0) element.src = small;
  }, [small]);
  const caption = photoCaption(item);

  return (
    <figure className="photo">
      <div ref={holder} className="photo-frame">
        {broken || loaded.status === "error" ? (
          <div className="photo-status" role="status">
            <ImageOff size={22} aria-hidden="true" />
            <span>{broken ? "เบราว์เซอร์นี้แสดงภาพนี้ไม่ได้" : loaded.message}</span>
            {!broken && (
              <button
                type="button"
                className="icon-button"
                aria-label="ลองโหลดภาพอีกครั้ง"
                onClick={retry}
              >
                <RotateCcw size={16} />
              </button>
            )}
          </div>
        ) : small ? (
          <button
            type="button"
            onClick={onOpen}
            aria-label={`ดูภาพ ${item.title}`}
          >
            <img
              ref={image}
              src={small}
              alt={item.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() =>
                shared.small ? setSharedFailed(true) : setBroken(true)
              }
            />
          </button>
        ) : (
          <div className="photo-status" role="status">
            <LoaderCircle className="spin" size={22} />
            {loaded.progress > 0 && (
              <span>{Math.round(loaded.progress * 100)}%</span>
            )}
          </div>
        )}
      </div>
      {(caption || item.note || (preview && !item.isPublic)) && (
        <figcaption>
          {caption && <strong>{caption}</strong>}
          {item.note && <span className="preserve-text">{item.note}</span>}
          {preview && !item.isPublic && <em>ไม่เผยแพร่สาธารณะ</em>}
        </figcaption>
      )}
    </figure>
  );
}

// Photos in rows of three. Tapping one opens it large, with the others one step away.
export function PhotoGallery({
  workId,
  items,
  preview,
}: {
  workId: string;
  items: Attachment[];
  preview: boolean;
}) {
  const [sources, setSources] = useState<Record<string, Source>>({});
  const [open, setOpen] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const report = useRef((id: string, source: Source) =>
    setSources((previous) =>
      previous[id]?.small === source.small &&
      previous[id]?.large === source.large
        ? previous
        : { ...previous, [id]: source },
    ),
  );
  useEffect(() => {
    if (open !== null && !dialog.current?.open) dialog.current?.showModal();
  }, [open]);
  const current = open === null ? null : items[open];
  const step = (delta: number) =>
    setOpen((value) =>
      value === null ? value : (value + delta + items.length) % items.length,
    );

  return (
    <>
      <div className="photo-grid">
        {items.map((item, index) => (
          <Photo
            key={item.id}
            workId={workId}
            item={item}
            preview={preview}
            onSource={report.current}
            onOpen={() => setOpen(index)}
          />
        ))}
      </div>
      {current && (
        <dialog
          ref={dialog}
          className="photo-viewer"
          aria-label={`ภาพ ${current.title}`}
          onClose={(event) => {
            event.stopPropagation();
            setOpen(null);
          }}
          onClick={(event) => {
            if (event.target === dialog.current) dialog.current?.close();
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") step(-1);
            if (event.key === "ArrowRight") step(1);
          }}
        >
          <div className="photo-viewer-bar">
            <span>
              {photoCaption(current) || "ภาพประกอบ"}
              {items.length > 1 && ` · ${(open || 0) + 1}/${items.length}`}
            </span>
            <button
              type="button"
              className="icon-button"
              aria-label="ปิดภาพ"
              onClick={() => dialog.current?.close()}
            >
              <X size={20} />
            </button>
          </div>
          {sources[current.id]?.large ? (
            <img
              src={sources[current.id].large}
              alt={current.title}
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="photo-status" role="status">
              <LoaderCircle className="spin" size={26} />
              <span>กำลังโหลดภาพ</span>
            </div>
          )}
          {items.length > 1 && (
            <>
              <button
                type="button"
                className="photo-step photo-step--previous"
                aria-label="ภาพก่อนหน้า"
                onClick={() => step(-1)}
              >
                <ChevronLeft size={26} />
              </button>
              <button
                type="button"
                className="photo-step photo-step--next"
                aria-label="ภาพถัดไป"
                onClick={() => step(1)}
              >
                <ChevronRight size={26} />
              </button>
            </>
          )}
        </dialog>
      )}
    </>
  );
}
