import { LibraryShell } from "@/components/LibraryShell";
import { SchoolDirectory } from "@/components/SchoolDirectory";
export const metadata = {
  title: "คลังสื่อและนวัตกรรมโรงเรียน | SPMNK Innovation Hub",
  description: "ผลงานครูแยกตามโรงเรียนในสังกัด สพม.หนองคาย",
};
export default function SchoolsPage() {
  return (
    <LibraryShell>
      <SchoolDirectory />
    </LibraryShell>
  );
}
