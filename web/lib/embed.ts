// Turns a link a teacher pasted into a viewer that shows the content inside the page.
// Only services known to allow framing are embedded; any other link stays a link card.
// No imports on purpose: Node's test runner loads this file directly.

export type EmbedKind =
  "image" | "document" | "slides" | "video" | "folder" | "form";
export type Embed = {
  kind: EmbedKind;
  src: string;
  /** The service that hosts the content, shown next to the title. */
  source: string;
  /** Google Drive content shows only when its owner shared the link. */
  needsSharing?: boolean;
};

const id = "([A-Za-z0-9_-]{6,200})";
const match = (path: string, pattern: string) =>
  path.match(new RegExp(pattern))?.[1] || "";

function googleDocs(url: URL): Embed | null {
  const path = url.pathname.replace(/^\/a\/[^/]+/, "").replace(/\/u\/\d+/, "");
  const base = "https://docs.google.com";
  // "Publish to web" links carry a different id and are always public.
  const published = path.match(
    /^\/(document|presentation|spreadsheets|forms)\/d\/e\/([A-Za-z0-9_-]{10,300})/,
  );
  if (published) {
    const [, app, key] = published;
    if (app === "document")
      return {
        kind: "document",
        source: "Google Docs",
        src: `${base}/document/d/e/${key}/pub?embedded=true`,
      };
    if (app === "presentation")
      return {
        kind: "slides",
        source: "Google Slides",
        src: `${base}/presentation/d/e/${key}/embed`,
      };
    if (app === "spreadsheets")
      return {
        kind: "document",
        source: "Google Sheets",
        src: `${base}/spreadsheets/d/e/${key}/pubhtml?widget=true&headers=false`,
      };
    return {
      kind: "form",
      source: "Google Forms",
      src: `${base}/forms/d/e/${key}/viewform?embedded=true`,
    };
  }
  const doc = path.match(
    /^\/(document|presentation|spreadsheets|forms)\/d\/([A-Za-z0-9_-]{10,200})/,
  );
  if (!doc) return null;
  const [, app, key] = doc;
  if (app === "document")
    return {
      kind: "document",
      source: "Google Docs",
      src: `${base}/document/d/${key}/preview`,
      needsSharing: true,
    };
  if (app === "presentation")
    return {
      kind: "slides",
      source: "Google Slides",
      src: `${base}/presentation/d/${key}/embed`,
      needsSharing: true,
    };
  if (app === "spreadsheets")
    return {
      kind: "document",
      source: "Google Sheets",
      src: `${base}/spreadsheets/d/${key}/preview`,
      needsSharing: true,
    };
  return {
    kind: "form",
    source: "Google Forms",
    src: `${base}/forms/d/${key}/viewform?embedded=true`,
  };
}

function googleDrive(url: URL): Embed | null {
  const folder =
    match(url.pathname, `/folders/${id}`) ||
    (url.pathname === "/folderview"
      ? match(url.searchParams.get("id") || "", `^${id}$`)
      : "");
  if (folder)
    return {
      kind: "folder",
      source: "โฟลเดอร์ Google Drive",
      src: `https://drive.google.com/embeddedfolderview?id=${folder}#grid`,
      needsSharing: true,
    };
  const file =
    match(url.pathname, `/file/(?:u/\\d+/)?d/${id}`) ||
    (/^\/(?:u\/\d+\/)?(open|uc)$/.test(url.pathname)
      ? match(url.searchParams.get("id") || "", `^${id}$`)
      : "");
  if (!file) return null;
  const key = match(
    url.searchParams.get("resourcekey") || "",
    "^([A-Za-z0-9_-]{4,80})$",
  );
  return {
    kind: "document",
    source: "Google Drive",
    src: `https://drive.google.com/file/d/${file}/preview${key ? `?resourcekey=${key}` : ""}`,
    needsSharing: true,
  };
}

function youtube(url: URL, host: string): Embed | null {
  const video =
    host === "youtu.be"
      ? match(url.pathname, "^/([A-Za-z0-9_-]{11})")
      : match(url.searchParams.get("v") || "", "^([A-Za-z0-9_-]{11})$") ||
        match(url.pathname, "^/(?:shorts|live|embed)/([A-Za-z0-9_-]{11})");
  const list = match(
    url.searchParams.get("list") || "",
    "^([A-Za-z0-9_-]{10,80})$",
  );
  const base = "https://www.youtube-nocookie.com/embed/";
  if (video) return { kind: "video", source: "YouTube", src: base + video };
  if (list)
    return {
      kind: "video",
      source: "YouTube",
      src: `${base}videoseries?list=${list}`,
    };
  return null;
}

export function embedOf(value: string): Embed | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.replace(/^(www|m)\./, "");
  if (host === "docs.google.com") return googleDocs(url);
  if (host === "drive.google.com") return googleDrive(url);
  if (["youtube.com", "youtu.be", "youtube-nocookie.com"].includes(host))
    return youtube(url, host);
  if (host === "vimeo.com") {
    const video = match(url.pathname, "^/(\\d{6,12})(?:/|$)");
    return video
      ? {
          kind: "video",
          source: "Vimeo",
          src: `https://player.vimeo.com/video/${video}`,
        }
      : null;
  }
  if (host === "canva.com") {
    const design = url.pathname.match(
      /^\/design\/([A-Za-z0-9_-]{6,40})(?:\/([A-Za-z0-9_-]{6,80}))?\/(?:view|watch|edit)$/,
    );
    return design
      ? {
          kind: "slides",
          source: "Canva",
          src: `https://www.canva.com/design/${design[1]}/${design[2] ? `${design[2]}/` : ""}view?embed`,
          needsSharing: true,
        }
      : null;
  }
  const extension = match(url.pathname.toLowerCase(), "\\.([a-z0-9]{2,5})$");
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(extension))
    return { kind: "image", source: host, src: url.href };
  if (["pdf", "docx", "doc", "xlsx", "xls", "pptx", "ppt"].includes(extension))
    return {
      kind: extension.startsWith("ppt") ? "slides" : "document",
      source: host,
      src: `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(url.href)}`,
    };
  return null;
}

/** The site name on a link card. */
export function linkHost(value: string) {
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
