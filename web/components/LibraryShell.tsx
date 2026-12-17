import Image from "next/image";
import Link from "next/link";
import { BookCopy, House, LogIn, School } from "lucide-react";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/DeveloperCredit";

/** Frame of the public school library pages: one bar on top, the page, then the footer. */
export function LibraryShell({ children }: { children: ReactNode }) {
  return (
    <div className="library-shell">
      <a className="skip-link" href="#main-content">
        ข้ามไปยังเนื้อหา
      </a>
      <header className="library-bar">
        <Link href="/" className="library-brand">
          <Image
            src="/images/agency-logos.png"
            alt="ตราหน่วยงาน สพม.หนองคาย"
            width={86}
            height={48}
          />
          <strong>
            SPMNK<span> Innovation Hub</span>
          </strong>
        </Link>
        <nav aria-label="เมนูคลังสื่อและนวัตกรรม">
          <Link href="/" title="หน้าหลัก">
            <House size={17} aria-hidden="true" />
            <span>หน้าหลัก</span>
          </Link>
          <Link href="/schools" title="คลังสื่อและนวัตกรรมโรงเรียน">
            <School size={17} aria-hidden="true" />
            <span>คลังสื่อและนวัตกรรมโรงเรียน</span>
          </Link>
          <Link href="/subjects" title="คลังสื่อกลุ่มสาระการเรียนรู้">
            <BookCopy size={17} aria-hidden="true" />
            <span>คลังสื่อกลุ่มสาระการเรียนรู้</span>
          </Link>
          <Link href="/studio" className="primary-button">
            <LogIn size={16} aria-hidden="true" />
            <span>เข้าสู่ระบบ / สมัครสมาชิก</span>
          </Link>
        </nav>
      </header>
      <main id="main-content" className="library-main">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}

/** One large number with its name; a dash while the number is not known. */
export function LibraryStat({
  value,
  label,
}: {
  value: number | undefined;
  label: string;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value === undefined ? "—" : value.toLocaleString("th-TH")}</dd>
    </div>
  );
}
