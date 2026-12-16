import {
  BadgeCheck,
  Building2,
  EyeOff,
  ListOrdered,
  School,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import {
  approvalLabel,
  categoryLabelsFor,
  isDistrictOffice,
  subjectTags,
  type Work,
} from "@/lib/works";
import type { CSSProperties } from "react";
import {
  lockedSections,
  pageSections,
  presentation,
  viewerGroups,
} from "@/lib/presentation";
import { isGalleryItem } from "@/lib/viewer";
import { AttachmentViewer } from "@/components/AttachmentViewer";
import { PhotoGallery } from "@/components/PhotoGallery";

// The work website is generated from the attached files: one section per file group,
// in the teacher's chosen order, with an automatic table of contents.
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
  const sections = pageSections(
    c,
    preview,
    categoryLabelsFor(c.schoolName),
    district ? [] : lockedSections,
  );
  return (
    <article
      className={`work-document theme-${style.theme.code}`}
      style={
        {
          "--work-accent": style.color.color,
          "--work-tint": style.color.tint,
        } as CSSProperties
      }
    >
      <header className="work-cover">
        <div className="work-cover-top">
          <span className="work-eyebrow">DETWIL / ผลงานการจัดการเรียนรู้</span>
          <img
            src="/images/agency-logos.png"
            alt="ตราหน่วยงาน สพม.หนองคาย"
            width={128}
            height={72}
          />
        </div>
        <h1>{c.title}</h1>
        <div className="work-byline">
          <span>
            <UserRound size={16} />
            {c.authorName}
          </span>
          <span>
            {district ? <Building2 size={16} /> : <School size={16} />}
            {c.schoolName}
          </span>
        </div>
        <div className="work-tags">
          {subjectTags(c).map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
          <span>ปีการศึกษา {c.academicYear}</span>
          <span className="approval-badge">
            <BadgeCheck size={15} />
            {approvalLabel(work.approvalStatus, c.schoolName)}
          </span>
        </div>
      </header>
      {preview && (
        <div className="preview-banner">
          <ShieldCheck size={18} />
          ฉบับสำหรับผู้จัดทำและผู้ตรวจ · รวมไฟล์และหัวข้อที่ไม่เผยแพร่สาธารณะ
        </div>
      )}
      {sections.length > 1 && (
        <nav className="work-toc" aria-label="สารบัญ">
          <strong>
            <ListOrdered size={17} /> สารบัญ
          </strong>
          <ol>
            {sections.map((section) => (
              <li key={section.category}>
                <a href={`#section-${section.category}`}>{section.label}</a>
                <span>{section.items.length} รายการ</span>
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="work-body">
        {c.description && (
          <section className="document-section">
            <h2>ภาพรวมการจัดการเรียนรู้</h2>
            <p className="preserve-text">{c.description}</p>
          </section>
        )}
        {c.objectives && (
          <section className="document-section">
            <h2>วัตถุประสงค์การเรียนรู้</h2>
            <p className="preserve-text">{c.objectives}</p>
          </section>
        )}
        {sections.map((section, index) => (
          <section
            className="document-section"
            id={`section-${section.category}`}
            key={section.category}
          >
            <div className="document-section-heading">
              <span className="section-number">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h2>{section.label}</h2>
              {section.hidden && (
                <span className="hidden-section-badge">
                  <EyeOff size={14} /> ซ่อนในหน้าเผยแพร่
                </span>
              )}
              <span>{section.items.length} รายการ</span>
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
        ))}
        {!sections.length && (
          <section className="document-section">
            <p className="muted">ยังไม่มีไฟล์หรือลิงก์ในชุดผลงานนี้</p>
          </section>
        )}
        {c.results && (
          <section className="document-section">
            <h2>ผลการจัดการเรียนรู้และการสะท้อนผล</h2>
            <p className="preserve-text">{c.results}</p>
          </section>
        )}
      </div>
      <footer className="work-document-footer">
        DETWIL · สำนักงานเขตพื้นที่การศึกษามัธยมศึกษาหนองคาย
      </footer>
    </article>
  );
}
