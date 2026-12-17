import {
  FlaskConical,
  Images,
  MonitorSmartphone,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { typeLabels, workTypes } from "@/lib/works";

// Each type keeps the same icon and color in every list and chart.
const art: Record<string, { icon: LucideIcon; tone: string }> = {
  media: { icon: Images, tone: "teal" },
  classroom: { icon: MonitorSmartphone, tone: "blue" },
  research: { icon: FlaskConical, tone: "rose" },
  bestpractice: { icon: Trophy, tone: "amber" },
};
export const workTypeList = workTypes.map((key) => ({
  key,
  label: typeLabels[key],
  ...art[key],
}));
export function workTypeArt(type: string) {
  return art[type] || { icon: Images, tone: "violet" };
}
