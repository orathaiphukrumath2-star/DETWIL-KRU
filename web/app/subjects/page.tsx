import { LibraryShell } from "@/components/LibraryShell";
import { SubjectLibrary } from "@/components/SubjectLibrary";
export const metadata = {
  title: "คลังสื่อกลุ่มสาระการเรียนรู้ | SPMNK Innovation Hub",
  description:
    "ผลงานครูที่เผยแพร่แล้ว แยกตาม 8 กลุ่มสาระการเรียนรู้และกิจกรรมพัฒนาผู้เรียน จัดตามระดับชั้นและภาคเรียน สพม.หนองคาย",
};
export default function SubjectsPage() {
  return (
    <LibraryShell>
      <SubjectLibrary />
    </LibraryShell>
  );
}
