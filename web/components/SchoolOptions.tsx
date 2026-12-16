import { isDistrictOffice, type School } from "@/lib/works";

/** Options for a school picker: the district office is listed apart from the schools. */
export function SchoolOptions({ schools }: { schools: School[] }) {
  const groups = [
    {
      label: "สำนักงานเขตพื้นที่ (บุคลากรเขต)",
      items: schools.filter((school) => isDistrictOffice(school.name)),
    },
    {
      label: "โรงเรียนในสังกัด",
      items: schools.filter((school) => !isDistrictOffice(school.name)),
    },
  ];
  return groups
    .filter((group) => group.items.length)
    .map((group) => (
      <optgroup key={group.label} label={group.label}>
        {group.items.map((school) => (
          <option key={school.id} value={school.id}>
            {school.name}
          </option>
        ))}
      </optgroup>
    ));
}
