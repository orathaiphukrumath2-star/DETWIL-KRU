"use client";

import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Paperclip,
  Trash2,
} from "lucide-react";
import { FileDownloadButton } from "@/components/AttachmentViewer";
import { formatBytes } from "@/lib/fileClient";
import { attachmentHref, moveAttachment } from "@/lib/presentation";
import type { Attachment } from "@/lib/works";

/** The editable rows of one file group: title, note, order, publication and removal. */
export function AttachmentRows({
  workId,
  items,
  attachments,
  readonly,
  showPublic = true,
  onChange,
}: {
  workId: string;
  // The rows of this group, in page order.
  items: Attachment[];
  // Every attachment of the work; changes are made to this list.
  attachments: Attachment[];
  readonly: boolean;
  // False where the whole group is kept from the public page anyway.
  showPublic?: boolean;
  onChange: (attachments: Attachment[]) => void;
}) {
  const update = (id: string, patch: Partial<Attachment>) =>
    onChange(
      attachments.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    );
  return items.map((item, itemIndex) => {
    const href = item.fileId ? "" : attachmentHref("", item);
    return (
      <div className="attachment-row attachment-row--editable" key={item.id}>
        <Paperclip size={17} />
        <div className="attachment-fields">
          <input
            aria-label="ชื่อรายการที่แสดงในหน้าเว็บ"
            value={item.title}
            required
            maxLength={200}
            onChange={(e) => update(item.id, { title: e.target.value })}
          />
          <textarea
            aria-label={`คำอธิบายใต้ ${item.title}`}
            rows={2}
            maxLength={500}
            placeholder="คำอธิบายสั้น ๆ ใต้ไฟล์ (ไม่บังคับ)"
            value={item.note || ""}
            onChange={(e) => update(item.id, { note: e.target.value })}
          />
          <span>
            {item.fileId
              ? [item.fileName, formatBytes(item.size)]
                  .filter(Boolean)
                  .join(" · ") || "ไฟล์แนบ"
              : item.url}
          </span>
        </div>
        <div className="attachment-row-tools">
          <button
            type="button"
            className="icon-button"
            aria-label={`เลื่อน ${item.title} ขึ้น`}
            title="เลื่อนขึ้น"
            disabled={itemIndex === 0}
            onClick={() => onChange(moveAttachment(attachments, item.id, -1))}
          >
            <ArrowUp size={15} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={`เลื่อน ${item.title} ลง`}
            title="เลื่อนลง"
            disabled={itemIndex === items.length - 1}
            onClick={() => onChange(moveAttachment(attachments, item.id, 1))}
          >
            <ArrowDown size={15} />
          </button>
          {item.fileId ? (
            <FileDownloadButton workId={workId} item={item} preview />
          ) : (
            href && (
              <a
                className="resource-open"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                title={`เปิด ${item.title}`}
              >
                <ExternalLink size={17} />
                <span>เปิดเนื้อหา</span>
              </a>
            )
          )}
          {showPublic && (
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={item.isPublic}
                onChange={(e) =>
                  update(item.id, { isPublic: e.target.checked })
                }
              />
              เผยแพร่
            </label>
          )}
          {!readonly && (
            <button
              type="button"
              className="icon-button"
              aria-label={`ลบ ${item.title}`}
              title="ลบรายการ"
              onClick={() =>
                onChange(attachments.filter((a) => a.id !== item.id))
              }
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </div>
    );
  });
}
