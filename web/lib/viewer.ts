import type { Attachment } from "./works";
import { embedOf } from "./embed";
import { fileKind } from "./files";

/** Uploaded photos and direct image links are shown together in a photo grid. */
export function isGalleryItem(item: Attachment) {
  return item.fileId
    ? fileKind(item.mime) === "image"
    : embedOf(item.url)?.kind === "image";
}

/** A title the system took from the file name says nothing to a reader of the page. */
export function photoCaption(item: Attachment) {
  const automatic = (item.fileName || "").replace(/\.[^.]+$/, "").slice(0, 200);
  return item.title === automatic ? "" : item.title;
}
