import { LibraryShell } from "@/components/LibraryShell";
import { SchoolDirectory } from "@/components/SchoolDirectory";
export const metadata = {
  title: "คลังดิจิทัลโรงเรียน | DETWIL",
  description: "ผลงานครูแยกตามโรงเรียนในสังกัด สพม.หนองคาย",
};
export default function SchoolsPage() {
  return (
    <LibraryShell>
      <SchoolDirectory />
    </LibraryShell>
  );
}
