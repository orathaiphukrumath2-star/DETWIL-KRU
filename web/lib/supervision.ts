// Type-only imports: Node's test runner loads this file directly and cannot resolve "./works".
import type { Attachment, SupervisionRound, WorkContent } from "./works";

// The optional record of the times a teacher was supervised. The fields follow NK SISM
// (round_no, held_at, focus, strengths, change) so the two systems can be linked later.
// Must match DETWIL_SUPERVISION_MAX and the SUPERVISION key of DETWIL_ATTACHMENT_KEYS.
export const maxSupervisionRounds = 6;
export const supervisionCategory = "SUPERVISION";

export function isSupervisionFile(item: Attachment) {
  return item.category === supervisionCategory;
}

/** A year typed in the Buddhist era (2400 or later) becomes the year of the Christian era that the date field keeps. */
export function gregorianDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  if (!match || Number(match[1]) < 2400) return value;
  return `${Number(match[1]) - 543}-${match[2]}-${match[3]}`;
}

/** "17 ธันวาคม 2569", or "" for anything that is not a real date. */
export function thaiDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  if (!match) return "";
  const date = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  if (date.toISOString().slice(0, 10) !== value) return "";
  return date.toLocaleDateString("th-TH", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Today on the member's own clock, as the date field writes it. */
export function todayIso(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}

export function newRound(rounds: SupervisionRound[]): SupervisionRound {
  const last = Math.max(
    0,
    ...rounds.map((round) => Number(round.roundNo) || 0),
  );
  return {
    roundNo: Math.min(99, last + 1),
    date: "",
    supervisors: "",
    focus: "",
    strengths: "",
    change: "",
    result: "",
  };
}

/** What the work page shows of the supervision record, or null when there is nothing to show. */
export function supervisionView(content: WorkContent, includePrivate: boolean) {
  const value = content.supervision;
  if (!value || (!includePrivate && value.isPublic !== true)) return null;
  const rounds = Array.isArray(value.rounds) ? value.rounds : [];
  const files = (content.attachments || []).filter(isSupervisionFile);
  if (!rounds.length && !files.length) return null;
  return { isPublic: value.isPublic === true, rounds, files };
}
