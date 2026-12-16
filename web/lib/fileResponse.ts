export const allowedFileMimes = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
];

// Browsers build Blobs from this value, so anything unexpected becomes an inert download.
export function trustedFileMime(mime: string) {
  return allowedFileMimes.includes(mime) ? mime : "application/octet-stream";
}

export function fileResponseHeaders(
  name: string,
  mime: string,
  inline: boolean,
) {
  const canInline =
    inline &&
    ["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(mime);
  const encoded = encodeURIComponent(name.replace(/[\r\n]/g, "")).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return {
    "Content-Type": canInline ? mime : "application/octet-stream",
    "Content-Disposition": `${canInline ? "inline" : "attachment"}; filename*=UTF-8''${encoded}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox",
  };
}
