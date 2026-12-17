"use client";

import type { CSSProperties } from "react";
import {
  Check,
  CircleCheck,
  ExternalLink,
  Link2,
  Palette,
  WandSparkles,
} from "lucide-react";
import {
  lockedSections,
  presentation,
  safeLink,
  workColors,
  workThemes,
} from "@/lib/presentation";
import {
  categoryLabelsFor,
  isDistrictOffice,
  isFileOnly,
  type WorkContent,
} from "@/lib/works";
import { sectionArt } from "@/components/workArt";

type Change = <K extends keyof WorkContent>(
  key: K,
  value: WorkContent[K],
) => void;
type SiteMode = NonNullable<WorkContent["siteMode"]>;

const modes: {
  code: SiteMode;
  icon: typeof Link2;
  tone: string;
  title: string;
  points: string[];
}[] = [
  {
    code: "system",
    icon: WandSparkles,
    tone: "tone-teal",
    title: "ให้ระบบสร้างเว็บให้",
    points: [
      "แนบไฟล์ รูปภาพ หรือลิงก์",
      "ระบบจัดเป็นหน้าเว็บสวยงามให้ทันที",
      "เลือกธีมและสีได้เอง",
    ],
  },
  {
    code: "own",
    icon: Link2,
    tone: "tone-violet",
    title: "มีเว็บผลงานของตัวเองแล้ว",
    points: [
      "วางลิงก์เว็บไซต์ที่ทำไว้",
      "เช่น Google Sites, Canva, Wix",
      "เว็บต้องมีแผนการสอนและสื่อครบ (ยกเว้นงานวิจัยและ Best Practice)",
    ],
  },
];

/** The first question of a new work: does the system build the website, or does the owner have one? */
export function SiteModePicker({
  value,
  anyFile,
  onChange,
}: {
  value?: SiteMode;
  // No lesson plan or media is asked for, so the cards do not mention them.
  anyFile: boolean;
  onChange: (mode: SiteMode) => void;
}) {
  return (
    <div className="mode-cards">
      {modes.map(({ code, icon: Icon, tone, title, points }) => (
        <label key={code} className={`mode-card ${tone}`}>
          <input
            type="radio"
            name="site-mode"
            value={code}
            checked={value === code}
            onChange={() => onChange(code)}
          />
          <span className="work-tile">
            <Icon size={28} aria-hidden="true" />
          </span>
          <strong>{title}</strong>
          <ul>
            {points.slice(0, code === "own" && anyFile ? 2 : 3).map((point) => (
              <li key={point}>
                <Check size={15} aria-hidden="true" /> {point}
              </li>
            ))}
          </ul>
          <span className="mode-choice">
            {value === code ? (
              <>
                <CircleCheck size={17} aria-hidden="true" /> เลือกแบบนี้แล้ว
              </>
            ) : (
              "เลือกแบบนี้"
            )}
          </span>
        </label>
      ))}
    </div>
  );
}

export function OwnSiteFields({
  content,
  schoolName,
  change,
}: {
  content: WorkContent;
  schoolName: string;
  change: Change;
}) {
  const district = isDistrictOffice(schoolName);
  const labels = categoryLabelsFor(schoolName);
  const chosen = content.siteParts || [];
  const href = safeLink(content.siteUrl);
  return (
    <>
      <label>
        ลิงก์เว็บไซต์ผลงาน
        <input
          type="url"
          value={content.siteUrl || ""}
          onChange={(event) => change("siteUrl", event.target.value)}
          required
          pattern="https://.+"
          title="ลิงก์ต้องขึ้นต้นด้วย https://"
          placeholder="https://sites.google.com/view/..."
          maxLength={2000}
        />
        <span className="muted">ตั้งค่าเว็บไซต์ให้ทุกคนเปิดดูได้ก่อนส่งตรวจ</span>
      </label>
      {href && (
        <a
          className="text-link"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLink size={16} aria-hidden="true" /> ลองเปิดลิงก์นี้
        </a>
      )}
      {!isFileOnly(content.workType) && (
        <fieldset className="site-parts">
          <legend>
            {district
              ? "เว็บไซต์ของฉันมีเนื้อหาเหล่านี้ (ไม่บังคับ)"
              : "เว็บไซต์ของฉันมีครบตามนี้ (ต้องมีแผนและสื่อก่อนส่งตรวจ)"}
          </legend>
          {Object.entries(sectionArt).map(([key, { icon: Icon, tone }]) => (
            <label key={key} className={`checkbox-label ${tone}`}>
              <input
                type="checkbox"
                checked={chosen.includes(key)}
                onChange={(event) =>
                  change(
                    "siteParts",
                    event.target.checked
                      ? [...chosen, key]
                      : chosen.filter((part) => part !== key),
                  )
                }
              />
              <Icon size={18} aria-hidden="true" />
              <span>{labels[key]}</span>
              {!district && lockedSections.includes(key) && (
                <small className="required-mark">จำเป็น</small>
              )}
            </label>
          ))}
        </fieldset>
      )}
    </>
  );
}

export function StylePicker({
  content,
  change,
}: {
  content: WorkContent;
  change: Change;
}) {
  const { theme, color } = presentation(content.themeCode, content.colorCode);
  const [start, middle, end] = color.cover;
  return (
    <div
      className="style-picker"
      style={
        {
          "--cover-1": start,
          "--cover-2": middle,
          "--cover-3": end,
          "--work-accent": color.color,
          "--work-tint": color.tint,
        } as CSSProperties
      }
    >
      <fieldset>
        <legend>ธีมหน้าเว็บไซต์</legend>
        <div className="theme-cards">
          {workThemes.map((item) => (
            <label key={item.code} className="theme-card">
              <input
                type="radio"
                name="work-theme"
                value={item.code}
                checked={theme.code === item.code}
                onChange={() => change("themeCode", item.code)}
              />
              <span
                className={`theme-sketch theme-sketch--${item.code}`}
                aria-hidden="true"
              >
                <i />
                <i />
                <i />
                <i />
              </span>
              <strong>{item.name}</strong>
              <small>{item.about}</small>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>
          <Palette size={16} aria-hidden="true" /> สีหน้าปก
        </legend>
        <div className="color-swatches">
          {workColors.map((item) => (
            <label key={item.code}>
              <input
                type="radio"
                name="work-color"
                value={item.code}
                checked={color.code === item.code}
                onChange={() => change("colorCode", item.code)}
              />
              <span
                className="color-dot"
                style={{
                  background: `linear-gradient(120deg, ${item.cover.join(", ")})`,
                }}
              />
              <span>{item.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
