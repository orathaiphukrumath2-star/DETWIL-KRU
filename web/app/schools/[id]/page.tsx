import { LibraryShell } from "@/components/LibraryShell";
import { SchoolWorks } from "@/components/SchoolWorks";
export const metadata = {
  title: "คลังสื่อและนวัตกรรมโรงเรียน | SPMNK Innovation Hub",
};
export default async function SchoolPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <LibraryShell>
      <SchoolWorks id={id} />
    </LibraryShell>
  );
}
