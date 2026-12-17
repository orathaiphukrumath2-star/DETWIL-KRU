import Link from "next/link";
import {
  ArrowUpRight,
  Building2,
  Globe2,
  History,
  School,
  UsersRound,
} from "lucide-react";
import { isDistrictOffice, type SchoolSummary } from "@/lib/works";
import { workTypeList } from "@/components/workTypeArt";

const tones = ["teal", "blue", "violet", "amber", "rose"];
/** The same school always gets the same color, whatever the order of the cards. */
export function schoolTone(id: string) {
  let sum = 0;
  for (const letter of id) sum = (sum * 31 + letter.charCodeAt(0)) % 9973;
  return tones[sum % tones.length];
}

// Schools with the most works first; schools without works follow in Thai alphabetical order.
export function bySubmitted(a: SchoolSummary, b: SchoolSummary) {
  return b.submitted - a.submitted || a.name.localeCompare(b.name, "th");
}

export function SchoolCard({ school }: { school: SchoolSummary }) {
  const office = isDistrictOffice(school.name);
  const Icon = office ? Building2 : School;
  const types = workTypeList.filter((type) => school.counts[type.key]);
  return (
    <li className={`school-card tone-${schoolTone(school.id)}`}>
      <div className="school-card-head">
        <span className="school-card-icon">
          <Icon size={24} aria-hidden="true" />
        </span>
        <h3>
          <Link href={`/schools/${school.id}`}>{school.name}</Link>
        </h3>
        <ArrowUpRight size={18} aria-hidden="true" />
      </div>
      <p className="school-card-number">
        <strong>{school.submitted.toLocaleString("th-TH")}</strong>
        <span>{office ? "ผลงานที่ส่ง" : "ผลงานที่ครูส่ง"}</span>
      </p>
      <ul className="school-card-facts">
        <li>
          <UsersRound size={16} aria-hidden="true" />
          {office ? "บุคลากร" : "ครู"} {school.teachers.toLocaleString("th-TH")}{" "}
          คน
        </li>
        <li>
          <Globe2 size={16} aria-hidden="true" />
          เผยแพร่แล้ว {school.published.toLocaleString("th-TH")}
        </li>
        {school.archived > 0 && (
          <li>
            <History size={16} aria-hidden="true" />
            ปีก่อน {school.archived.toLocaleString("th-TH")}
          </li>
        )}
      </ul>
      <p className="school-card-types">
        {types.length
          ? types
              .map((type) => `${type.label} ${school.counts[type.key]}`)
              .join(" · ")
          : school.submitted
            ? "อยู่ระหว่างตรวจรับรอง"
            : "ยังไม่มีผลงานในคลัง"}
      </p>
    </li>
  );
}
