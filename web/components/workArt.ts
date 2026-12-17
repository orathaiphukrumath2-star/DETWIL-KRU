import {
  Atom,
  BookOpenText,
  Brush,
  Building2,
  Calculator,
  ChartColumn,
  ClipboardList,
  Compass,
  Dumbbell,
  Earth,
  Feather,
  FlaskConical,
  GraduationCap,
  Hammer,
  HandHeart,
  HeartPulse,
  Landmark,
  Languages,
  Lightbulb,
  Map,
  MessageCircle,
  MessagesSquare,
  MonitorPlay,
  Music,
  Palette,
  PenLine,
  Pi,
  Plane,
  Rocket,
  Shapes,
  Sparkles,
  Sprout,
  Star,
  Target,
  Tent,
  Trophy,
  Users,
  Volleyball,
  Wrench,
  type LucideIcon,
} from "lucide-react";

// One large icon and three small ones for the cover of each learning area.
const coverIcons: Record<string, LucideIcon[]> = {
  ภาษาไทย: [BookOpenText, Feather, PenLine, MessageCircle],
  คณิตศาสตร์: [Calculator, Shapes, Pi, ChartColumn],
  วิทยาศาสตร์และเทคโนโลยี: [FlaskConical, Atom, Rocket, Lightbulb],
  "สังคมศึกษา ศาสนา และวัฒนธรรม": [Earth, Landmark, Map, HandHeart],
  สุขศึกษาและพลศึกษา: [HeartPulse, Dumbbell, Volleyball, Star],
  ศิลปะ: [Palette, Music, Brush, Sparkles],
  การงานอาชีพ: [Hammer, Sprout, Wrench, Lightbulb],
  ภาษาต่างประเทศ: [Languages, Plane, MessageCircle, Earth],
  กิจกรรมพัฒนาผู้เรียน: [Tent, Compass, Users, HandHeart],
};
const schoolIcons = [GraduationCap, Lightbulb, Star, BookOpenText];
const officeIcons = [Building2, Target, ChartColumn, Lightbulb];

export function coverIconsFor(subjectGroup = "", district = false) {
  return coverIcons[subjectGroup] || (district ? officeIcons : schoolIcons);
}

// Each part of the page keeps its own icon and color, wherever the owner moves it.
export const sectionArt: Record<string, { icon: LucideIcon; tone: string }> = {
  PLAN: { icon: ClipboardList, tone: "tone-blue" },
  MEDIA: { icon: MonitorPlay, tone: "tone-violet" },
  STUDENT: { icon: GraduationCap, tone: "tone-amber" },
  EVIDENCE: { icon: Trophy, tone: "tone-rose" },
};
// The optional supervision part, kept apart because it is not a file heading the owner can move.
export const supervisionArt = { icon: MessagesSquare, tone: "tone-teal" };
