// How many of a school's teachers sent works, as a percentage of the teachers the district counted.
// The district counts twice a year: round 1 on 10 June and round 2 on 10 November.
export type TeacherRound = { year: number; round: number };
export type ParticipationData = {
  canEdit: boolean;
  academicYear: number;
  // The newest round whose date has arrived.
  latest: TeacherRound;
  maxTeachers: number;
  maxYears: number;
  // "2569-1" -> school -> number of teachers
  counts: Record<string, Record<string, number>>;
  // year -> "all" or a work type -> number of different teachers who sent a work
  schools: {
    id: string;
    name: string;
    joined: Record<string, Record<string, number>>;
  }[];
};
export type YearRate = {
  year: number;
  joined: number;
  // null while no count of teachers can be used
  teachers: number | null;
  // The round that "teachers" comes from.
  basis: TeacherRound | null;
  // The expected round has no count yet, so an earlier one is used.
  late: boolean;
};
export type ParticipationRow = {
  id: string;
  name: string;
  joined: number;
  teachers: number | null;
  rate: number | null;
  years: YearRate[];
};
export type ParticipationReport = {
  rows: ParticipationRow[];
  joined: number;
  teachers: number;
  rate: number | null;
  // Schools that have a rate; only these are part of the totals.
  counted: number;
};

const order = ({ year, round }: TeacherRound) => year * 2 + round;
const fromOrder = (value: number): TeacherRound => ({
  year: Math.floor((value - 1) / 2),
  round: ((value - 1) % 2) + 1,
});

export function roundKey({ year, round }: TeacherRound) {
  return `${year}-${round}`;
}
export function roundDate({ year, round }: TeacherRound) {
  return `10 ${round === 1 ? "มิ.ย." : "พ.ย."} ${year}`;
}
export function previousRound(round: TeacherRound) {
  return fromOrder(order(round) - 1);
}

/** Every round the district can fill in, newest first. */
export function roundList(data: ParticipationData): TeacherRound[] {
  const years = [...reportYears(data), data.latest.year - 2];
  const oldest = Math.max(Math.min(...years), data.latest.year - data.maxYears);
  const list: TeacherRound[] = [];
  for (let at = order(data.latest); at >= oldest * 2 + 1; at--)
    list.push(fromOrder(at));
  return list;
}

/** Academic years with works or counts, and the current one; newest first. */
export function reportYears(data: ParticipationData) {
  const years = new Set([data.academicYear]);
  for (const key of Object.keys(data.counts))
    if (Object.keys(data.counts[key]).length)
      years.add(Number(key.slice(0, 4)));
  for (const school of data.schools)
    for (const year of Object.keys(school.joined)) years.add(Number(year));
  return [...years].sort((a, b) => b - a);
}

/**
 * The count in force for an academic year: during June to November the June count, then the
 * November count. A year that is over keeps its November count. When that round is not filled
 * in, the newest earlier count of the same year is used. Only the current year may also use a
 * count of the year before, because its own rounds may not have come yet.
 */
export function teachersInForce(
  data: ParticipationData,
  schoolId: string,
  year: number,
): Omit<YearRate, "year" | "joined"> {
  const expected = Math.min(order(data.latest), order({ year, round: 2 }));
  const oldest = year < data.academicYear ? year : year - 1;
  for (let at = expected; at >= order({ year: oldest, round: 1 }); at--) {
    const basis = fromOrder(at);
    const teachers = data.counts[roundKey(basis)]?.[schoolId];
    if (teachers) return { teachers, basis, late: at !== expected };
  }
  return { teachers: null, basis: null, late: false };
}

const percent = (joined: number, teachers: number) => (joined / teachers) * 100;

/**
 * One academic year, or every year together: the teachers who took part in each year are added up
 * and divided by the teachers of those years. A year without a count of teachers is left out.
 */
export function participationReport(
  data: ParticipationData,
  year: number | "all",
  type = "all",
): ParticipationReport {
  const years = year === "all" ? reportYears(data) : [year];
  const rows = data.schools.map((school) => {
    const list = years.map((item) => ({
      year: item,
      joined: school.joined[item]?.[type] || 0,
      ...teachersInForce(data, school.id, item),
    }));
    const known = list.filter((item) => item.teachers !== null);
    const teachers = known.reduce((sum, item) => sum + (item.teachers || 0), 0);
    const joined = (known.length ? known : list).reduce(
      (sum, item) => sum + item.joined,
      0,
    );
    return {
      id: school.id,
      name: school.name,
      joined,
      teachers: known.length ? teachers : null,
      rate: known.length ? percent(joined, teachers) : null,
      years: list,
    };
  });
  const counted = rows.filter((row) => row.teachers !== null);
  // Without any count there is no rate, but the teachers who took part are still shown.
  const joined = (counted.length ? counted : rows).reduce(
    (sum, row) => sum + row.joined,
    0,
  );
  const teachers = counted.reduce((sum, row) => sum + (row.teachers || 0), 0);
  return {
    rows,
    joined,
    teachers,
    rate: teachers ? percent(joined, teachers) : null,
    counted: counted.length,
  };
}

export type ParticipationSort = "high" | "low" | "name";
/** Schools without a rate always come last. */
export function sortRows(rows: ParticipationRow[], sort: ParticipationSort) {
  const byName = (a: ParticipationRow, b: ParticipationRow) =>
    a.name.localeCompare(b.name, "th");
  return rows.slice().sort((a, b) => {
    if (sort === "name") return byName(a, b);
    if (a.rate === null || b.rate === null)
      return Number(a.rate === null) - Number(b.rate === null) || byName(a, b);
    return (
      (sort === "high" ? b.rate - a.rate : a.rate - b.rate) || byName(a, b)
    );
  });
}
