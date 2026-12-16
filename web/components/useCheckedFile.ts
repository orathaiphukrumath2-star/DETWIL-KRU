"use client";

import { useEffect, useRef, useState } from "react";
import type { Attachment } from "@/lib/works";
import { downloadFileBlob, fileKind, officeMimes } from "@/lib/fileClient";
import { memberApi } from "@/lib/workClient";

export type LoadedFile = {
  status: "idle" | "loading" | "ready" | "error";
  progress: number;
  url: string;
  mime: string;
  message: string;
};
const idle: LoadedFile = {
  status: "idle",
  progress: 0,
  url: "",
  mime: "",
  message: "",
};

// Loads a file through the permission-checked route once its holder scrolls near the screen.
export function useCheckedFile<T extends HTMLElement>(
  workId: string,
  item: Attachment,
  enabled: boolean,
  preview: boolean,
) {
  const holder = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<LoadedFile>(idle);

  useEffect(() => {
    if (!enabled || !holder.current) return;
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
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !visible) return;
    const controller = new AbortController();
    let url = "";
    void (async () => {
      setLoaded({ ...idle, status: "loading" });
      try {
        let variant: "original" | "pdf" = "original";
        if (officeMimes.includes(item.mime || "")) {
          // The private PDF copy exists for signed-in owners and reviewers only.
          const info = preview
            ? await memberApi<{ variant: string }>("filePreview", {
                id: workId,
                fileId: item.fileId,
              })
            : null;
          if (info?.variant !== "pdf")
            throw new Error("ไฟล์นี้แสดงในหน้าไม่ได้ กรุณาดาวน์โหลด");
          variant = "pdf";
        }
        if (controller.signal.aborted) return;
        const file = await downloadFileBlob(workId, item.fileId, {
          preview,
          variant,
          signal: controller.signal,
          onProgress: (progress) =>
            setLoaded((previous) => ({ ...previous, progress })),
        });
        if (fileKind(file.mime) === "other")
          throw new Error("ไฟล์นี้แสดงในหน้าไม่ได้ กรุณาดาวน์โหลด");
        url = URL.createObjectURL(file.blob);
        setLoaded({
          status: "ready",
          progress: 1,
          url,
          mime: file.mime,
          message: "",
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoaded({
          ...idle,
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "แสดงไฟล์ไม่สำเร็จ กรุณาลองใหม่",
        });
      }
    })();
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [enabled, visible, attempt, workId, item.fileId, item.mime, preview]);

  return { holder, loaded, retry: () => setAttempt((value) => value + 1) };
}
