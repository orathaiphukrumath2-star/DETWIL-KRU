import {
  ArrowUpRight,
  BadgeCheck,
  BookOpenText,
  Building2,
  CalendarDays,
  CircleCheck,
  EyeOff,
  Files,
  Globe,
  GraduationCap,
  History,
  LibraryBig,
  Lightbulb,
  MessagesSquare,
  School,
  ShieldCheck,
  Sparkles,
  Target,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import {
  activityGroup,
  approvalLabel,
  categoryLabelsFor,
  isDistrictOffice,
  isFileOnly,
  termLabel,
  typeLabels,
  type Work,
} from "@/lib/works";
import type { CSSProperties } from "react";
import {
  lockedSections,
  pageSections,
  presentation,
  safeLink,
  viewerGroups,
} from "@/lib/presentation";
import { embedOf, linkHost } from "@/lib/embed";
import { isGalleryItem } from "@/lib/viewer";
import {
  coverIconsFor,
  sectionArt,
  supervisionArt,
} from "@/components/workArt";
import { supervisionView, thaiDate } from "@/lib/supervision";
import { AttachmentViewer } from "@/components/AttachmentViewer";
import { PhotoGallery } from "@/components/PhotoGallery";

// The work website: built from the attached files in the owner's order,
// or a front page that leads to the website the owner already made.
export function WorkView({
  work,
  preview = false,
}: {
  work: Work;
  preview?: boolean;
}) {
  const c = work.content;
  const style = presentation(c.themeCode, c.colorCode);
  const district = isDistrictOffice(c.schoolName);
  const ownSite = c.siteMode === "own";
  const archived = work.approvalStatus === "ARCHIVED";
  const fileOnly = isFileOnly(c.workType);
  const labels = categoryLabelsFor(c.schoolName, c.workType);
  const sections = pageSections(
    c,
    preview,
    labels,
    district || ownSite || fileOnly ? [] : lockedSections,
  );
  const supervision = supervisionView(c, preview);
  // The table of contents lists the file headings, then the supervision part.
  const toc = [
    ...sections.map((section) => ({
      id: section.category,
      label: section.label,
      count: `${section.items.length} รายการ`,
      ...sectionArt[section.category],
    })),
    ...(supervision
      ? [
          {
            id: "SUPERVISION",
            label: "ข้อมูลการนิเทศ",
            count: supervision.rounds.length
              ? `${supervision.rounds.length} ครั้ง`
              : `${supervision.files.length} รายการ`,
            ...supervisionArt,
          },
        ]
      : []),
  ];
  const [MainIcon, ...smallIcons] = coverIconsFor(c.subjectGroup, district);
  // The learning area comes before the subject.
  const facts = [
    {
      label: "กลุ่มสาระการเรียนรู้",
      value: c.subjectGroup,
      icon: LibraryBig,
      tone: "tone-blue",
    },
    {
      label: district
        ? "เรื่อง / งานที่เกี่ยวข้อง"
        : c.subjectGroup === activityGroup
          ? "กิจกรรม"
          : "รายวิชา",
      value: c.subject === c.subjectGroup ? "" : c.subject,
      icon: BookOpenText,
      tone: "tone-violet",
    },
    {
      label: "ระดับชั้น",
      value: c.gradeLevel,
      icon: GraduationCap,
      tone: "tone-amber",
    },
    {
      label: "ช่วงเวลา",
      value: termLabel(c),
      icon: CalendarDays,
      tone: "tone-teal",
    },
  ].filter((fact) => fact.value);
  const [start, middle, end] = style.color.cover;

  return (
    <article
      className={`work-document theme-${style.theme.code}`}
      style={
        {
          "--work-accent": style.color.color,
          "--work-tint": style.color.tint,
          "--cover-1": start,
          "--cover-2": middle,
          "--cover-3": end,
        } as CSSProperties
      }
    >
      <header className="work-cover">
        <div className="cover-shapes" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
        <div className="work-cover-top">
          <span className="work-eyebrow">
            <Sparkles size={15} aria-hidden="true" />
            {typeLabels[c.workType] || "ผลงานการจัดการเรียนรู้"}
          </span>
          <img
            src="/images/agency-logos.png"
            alt="ตราหน่วยงาน สพม.หนองคาย"
            width={128}
            height={72}
          />
        </div>
        <div className="work-cover-main">
          <div>
            <h1>{c.title || "ชื่อชุดผลงาน"}</h1>
            <div className="work-byline">
              <span>
                <UserRound size={16} aria-hidden="true" />
                {c.authorName}
              </span>
              <span>
                {district ? (
                  <Building2 size={16} aria-hidden="true" />
                ) : (
                  <School size={16} aria-hidden="true" />
                )}
                {preview || !c.schoolId ? (
                  c.schoolName
                ) : (
                  <Link href={`/schools/${c.schoolId}`}>{c.schoolName}</Link>
                )}
              </span>
              <span className="work-approval">
                {archived ? (
                  <History size={16} aria-hidden="true" />
                ) : (
                  <BadgeCheck size={16} aria-hidden="true" />
                )}
                {approvalLabel(work.approvalStatus, c.schoolName)}
              </span>
            </div>
          </div>
          <div className="cover-art" aria-hidden="true">
            <span className="cover-art-main">
              <MainIcon size={76} strokeWidth={1.6} />
            </span>
            {smallIcons.map((Icon, index) => (
              <span key={index} className="cover-art-small">
                <Icon size={26} strokeWidth={2} />
              </span>
            ))}
          </div>
        </div>
        <svg
          className="cover-wave"
          viewBox="0 0 1200 70"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M0 44C150 4 320 4 520 32s420 40 680-10v48H0Z" />
        </svg>
      </header>
      {preview && (
        <div className="preview-banner">
          <ShieldCheck size={18} aria-hidden="true" />
          {ownSite
            ? "ฉบับสำหรับผู้จัดทำและผู้ตรวจ · ผู้ตรวจกรุณาเปิดเว็บไซต์ของผู้จัดทำเพื่อตรวจเนื้อหา"
            : "ฉบับสำหรับผู้จัดทำและผู้ตรวจ · รวมไฟล์และหัวข้อที่ไม่เผยแพร่สาธารณะ"}
        </div>
      )}
      <dl className="work-facts">
        {facts.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className={tone}>
            <span className="work-tile">
              <Icon size={20} aria-hidden="true" />
            </span>
            <div>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          </div>
        ))}
      </dl>
      {ownSite && <OwnWebsite work={work} labels={labels} />}
      {toc.length > 1 && (
        <nav className="work-toc" aria-label="สารบัญ">
          {toc.map(({ id, label, count, icon: Icon, tone }, index) => (
            <a key={id} href={`#section-${id}`} className={tone}>
              <span className="work-tile">
                <Icon size={22} aria-hidden="true" />
              </span>
              <span>
                <small>ส่วนที่ {index + 1}</small>
                <strong>{label}</strong>
                <small>{count}</small>
              </span>
            </a>
          ))}
        </nav>
      )}
      <div className="work-body">
        {(c.description || c.objectives) && (
          <div className="work-intro">
            {c.description && (
              <section className="work-note tone-teal">
                <h2>
                  <span className="work-tile">
                    <Lightbulb size={20} aria-hidden="true" />
                  </span>
                  ภาพรวมการจัดการเรียนรู้
                </h2>
                <p className="preserve-text">{c.description}</p>
              </section>
            )}
            {c.objectives && (
              <section className="work-note tone-violet">
                <h2>
                  <span className="work-tile">
                    <Target size={20} aria-hidden="true" />
                  </span>
                  วัตถุประสงค์การเรียนรู้
                </h2>
                <p className="preserve-text">{c.objectives}</p>
              </section>
            )}
          </div>
        )}
        {sections.map((section, index) => {
          const { icon: Icon, tone } = sectionArt[section.category];
          return (
            <section
              className={`document-section ${tone}`}
              id={`section-${section.category}`}
              key={section.category}
            >
              <div className="document-section-heading">
                <span className="work-tile">
                  <Icon size={26} aria-hidden="true" />
                </span>
                <div>
                  <small>ส่วนที่ {index + 1}</small>
                  <h2>{section.label}</h2>
                </div>
                {section.hidden && (
                  <span className="hidden-section-badge">
                    <EyeOff size={14} aria-hidden="true" /> ซ่อนในหน้าเผยแพร่
                  </span>
                )}
                <span className="section-count">
                  {section.items.length} รายการ
                </span>
              </div>
              <div className="viewer-list">
                {viewerGroups(section.items, isGalleryItem).map((group) =>
                  group.gallery ? (
                    <PhotoGallery
                      key={group.items[0].id}
                      workId={work.id}
                      items={group.items}
                      preview={preview}
                    />
                  ) : (
                    <AttachmentViewer
                      key={group.items[0].id}
                      workId={work.id}
                      item={group.items[0]}
                      preview={preview}
                    />
                  ),
                )}
              </div>
            </section>
          );
        })}
        {!sections.length && !ownSite && (
          <div className="work-empty">
            <Files size={40} aria-hidden="true" />
            <strong>
              {archived
                ? "ผลงานนี้มีเฉพาะข้อมูลในทะเบียน"
                : "ยังไม่มีไฟล์หรือลิงก์ในชุดผลงานนี้"}
            </strong>
            <p>
              {archived
                ? "นำเข้าจากทะเบียนผลงานปีก่อน ซึ่งไม่ได้ใส่ลิงก์เอกสารไว้"
                : "เมื่อแนบไฟล์แล้ว เอกสาร วิดีโอ และรูปภาพจะแสดงตรงนี้"}
            </p>
          </div>
        )}
        {supervision && (
          <section
            className={`document-section supervision-section ${supervisionArt.tone}`}
            id="section-SUPERVISION"
          >
            <div className="document-section-heading">
              <span className="work-tile">
                <MessagesSquare size={26} aria-hidden="true" />
              </span>
              <div>
                <small>ส่วนที่ {sections.length + 1}</small>
                <h2>ข้อมูลการนิเทศ</h2>
              </div>
              {!supervision.isPublic && (
                <span className="hidden-section-badge">
                  <EyeOff size={14} aria-hidden="true" /> ไม่เผยแพร่สาธารณะ
                </span>
              )}
              {supervision.rounds.length > 0 && (
                <span className="section-count">
                  {supervision.rounds.length} ครั้ง
                </span>
              )}
            </div>
            {supervision.rounds.length > 0 && (
              <div className="supervision-rounds">
                {supervision.rounds.map((round, index) => (
                  <article className="supervision-card" key={index}>
                    <header>
                      <strong>การนิเทศครั้งที่ {round.roundNo}</strong>
                      {thaiDate(round.date) && (
                        <span>
                          <CalendarDays size={15} aria-hidden="true" />
                          {thaiDate(round.date)}
                        </span>
                      )}
                    </header>
                    <dl>
                      {[
                        ["ผู้นิเทศ", round.supervisors],
                        ["ประเด็นการนิเทศ", round.focus],
                        ["จุดเด่น", round.strengths],
                        ["สิ่งที่ปรับปรุง", round.change],
                        ["ผลที่เกิดขึ้น", round.result],
                      ]
                        .filter(([, text]) => String(text || "").trim())
                        .map(([label, text]) => (
                          <div key={label}>
                            <dt>{label}</dt>
                            <dd className="preserve-text">{text}</dd>
                          </div>
                        ))}
                    </dl>
                  </article>
                ))}
              </div>
            )}
            {supervision.files.length > 0 && (
              <div className="viewer-list">
                {viewerGroups(supervision.files, isGalleryItem).map((group) =>
                  group.gallery ? (
                    <PhotoGallery
                      key={group.items[0].id}
                      workId={work.id}
                      items={group.items}
                      preview={preview}
                    />
                  ) : (
                    <AttachmentViewer
                      key={group.items[0].id}
                      workId={work.id}
                      item={group.items[0]}
                      preview={preview}
                    />
                  ),
                )}
              </div>
            )}
          </section>
        )}
        {c.results && (
          <section className="work-note tone-teal">
            <h2>
              <span className="work-tile">
                <CircleCheck size={20} aria-hidden="true" />
              </span>
              ผลการจัดการเรียนรู้และการสะท้อนผล
            </h2>
            <p className="preserve-text">{c.results}</p>
          </section>
        )}
      </div>
      <footer className="work-document-footer">
        <strong>SPMNK Innovation Hub</strong>
        <span>สำนักงานเขตพื้นที่การศึกษามัธยมศึกษาหนองคาย</span>
      </footer>
    </article>
  );
}

function OwnWebsite({
  work,
  labels,
}: {
  work: Work;
  labels: Record<string, string>;
}) {
  const c = work.content;
  const href = safeLink(c.siteUrl);
  const embed = href ? embedOf(href) : null;
  // A research or Best Practice website is not asked which parts it holds.
  const parts = isFileOnly(c.workType)
    ? []
    : Object.keys(sectionArt).filter((key) => c.siteParts?.includes(key));
  return (
    <section className="own-site">
      {embed ? (
        <iframe
          className="file-frame frame-document"
          src={embed.src}
          title={`เว็บไซต์ผลงาน ${c.title}`}
          loading="lazy"
          allow="fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <div className="site-window" aria-hidden="true">
          <div>
            <i />
            <i />
            <i />
            <span>{linkHost(href) || "เว็บไซต์ผลงาน"}</span>
          </div>
          <Globe size={72} strokeWidth={1.2} />
        </div>
      )}
      <div className="own-site-copy">
        <h2>เว็บไซต์ผลงาน</h2>
        <p>เนื้อหาทั้งหมดอยู่ในเว็บไซต์ที่ {c.authorName || "ผู้จัดทำ"} สร้างไว้</p>
        {parts.length > 0 && (
          <ul aria-label="เนื้อหาในเว็บไซต์ตามที่ผู้จัดทำยืนยัน">
            {parts.map((key) => {
              const { icon: Icon, tone } = sectionArt[key];
              return (
                <li key={key} className={tone}>
                  <Icon size={17} aria-hidden="true" /> {labels[key]}
                </li>
              );
            })}
          </ul>
        )}
        {href ? (
          <a
            className="own-site-button"
            href={href}
            target="_blank"
            rel="noopener noreferrer"
          >
            เปิดเว็บไซต์ผลงาน
            <ArrowUpRight size={20} aria-hidden="true" />
          </a>
        ) : (
          <p className="muted">ยังไม่ได้ใส่ลิงก์เว็บไซต์</p>
        )}
      </div>
    </section>
  );
}
