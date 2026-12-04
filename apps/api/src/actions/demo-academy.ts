import type { Category, Offering, Resource, WeeklyHours } from "@ordr/domain";
import type { ClassPlan, ClassSchedule } from "../classes/types";

export interface AcademyDemo {
  categories: Category[];
  offerings: Offering[];
  resources: Resource[];
  schedules: ClassSchedule[];
  plans: ClassPlan[];
  /** Facts and details the assistant may share, so a demo academy answers like a real one. */
  settings: Record<string, unknown>;
}

/**
 * Demo fencing academy: a free trial and private lessons booked with a coach, three group class
 * programs on a weekly timetable with seats and age limits, and the passes it sells. Ids are
 * stable so tests can use them.
 */
export function demoAcademy(tenantId: string): AcademyDemo {
  const categories: Category[] = [
    { id: "cat_lessons", tenantId, name: { en: "Trials and private lessons", ar: "الحصص التجريبية والخاصة" }, sortOrder: 1, isActive: true },
    { id: "cat_classes", tenantId, name: { en: "Group classes", ar: "الحصص الجماعية" }, sortOrder: 2, isActive: true },
  ];

  const offering = (id: string, type: Offering["type"], categoryId: string, name: Offering["name"], priceMinor: number, durationMinutes: number, sortOrder: number, description: Offering["description"]): Offering => ({ id, tenantId, categoryId, type, name, description, priceMinor, currency: "AED", durationMinutes, sortOrder, isActive: true, modifierGroups: [] });

  const offerings: Offering[] = [
    offering("svc_trial", "service", "cat_lessons", { en: "Trial session", ar: "حصة تجريبية" }, 0, 45, 1, { en: "A first session with a coach. All equipment provided.", ar: "حصة أولى مع المدرب. جميع المعدات متوفرة." }),
    offering("svc_private_30", "service", "cat_lessons", { en: "Private lesson 30 min", ar: "حصة خاصة 30 دقيقة" }, 18000, 30, 2, { en: "One to one with a coach.", ar: "حصة فردية مع المدرب." }),
    offering("svc_private_60", "service", "cat_lessons", { en: "Private lesson 60 min", ar: "حصة خاصة 60 دقيقة" }, 32000, 60, 3, { en: "One to one with a coach.", ar: "حصة فردية مع المدرب." }),
    offering("cls_kids_foil", "class", "cat_classes", { en: "Kids Foil Beginners", ar: "الشيش للأطفال المبتدئين" }, 9000, 60, 4, { en: "Footwork, games and first bouts for children new to fencing.", ar: "حركة القدمين وألعاب ومبارزات أولى للأطفال الجدد." }),
    offering("cls_junior_epee", "class", "cat_classes", { en: "Junior Épée", ar: "سيف المبارزة للناشئين" }, 11000, 75, 5, { en: "Technique and sparring for juniors with some experience.", ar: "تقنية ومبارزة للناشئين ذوي الخبرة." }),
    offering("cls_adult_sabre", "class", "cat_classes", { en: "Adult Sabre", ar: "السابر للكبار" }, 12000, 75, 6, { en: "For adults at any level. Fast, tactical, good exercise.", ar: "للكبار من جميع المستويات. سريعة وتكتيكية." }),
  ];

  const evening = { start: "14:00", end: "21:00" };
  const morning = { start: "09:00", end: "13:00" };
  const hours: WeeklyHours = { sun: [evening], mon: [evening], tue: [evening], wed: [evening], thu: [evening], sat: [morning, { start: "15:00", end: "19:00" }] };
  const lessons = ["svc_trial", "svc_private_30", "svc_private_60"];
  const resources: Resource[] = [
    { id: "res_coach_omar", tenantId, type: "staff", name: { en: "Coach Omar", ar: "المدرب عمر" }, hours, skills: lessons, sortOrder: 1, isActive: true },
    { id: "res_coach_elena", tenantId, type: "staff", name: { en: "Coach Elena", ar: "المدربة إيلينا" }, hours, skills: lessons, sortOrder: 2, isActive: true },
  ];

  const slot = (id: string, offeringId: string, resourceId: string, weekday: number, startTime: string, durationMinutes: number, capacity: number, ages: { minAge?: number; maxAge?: number }, level: string): ClassSchedule => ({ id, tenantId, offeringId, resourceId, weekday, startTime, durationMinutes, capacity, ...ages, level, isActive: true });
  const schedules: ClassSchedule[] = [
    slot("cls_kids_mon", "cls_kids_foil", "res_coach_omar", 1, "17:00", 60, 12, { minAge: 7, maxAge: 11 }, "Beginner"),
    slot("cls_kids_wed", "cls_kids_foil", "res_coach_omar", 3, "17:00", 60, 12, { minAge: 7, maxAge: 11 }, "Beginner"),
    slot("cls_kids_sat", "cls_kids_foil", "res_coach_elena", 6, "10:00", 60, 12, { minAge: 7, maxAge: 11 }, "Beginner"),
    slot("cls_junior_tue", "cls_junior_epee", "res_coach_elena", 2, "18:00", 75, 10, { minAge: 12, maxAge: 17 }, "Intermediate"),
    slot("cls_junior_thu", "cls_junior_epee", "res_coach_elena", 4, "18:00", 75, 10, { minAge: 12, maxAge: 17 }, "Intermediate"),
    slot("cls_adult_mon", "cls_adult_sabre", "res_coach_elena", 1, "19:30", 75, 14, { minAge: 18 }, "All levels"),
    slot("cls_adult_wed", "cls_adult_sabre", "res_coach_elena", 3, "19:30", 75, 14, { minAge: 18 }, "All levels"),
  ];

  const plans: ClassPlan[] = [
    { id: "plan_10", tenantId, name: { en: "10 sessions", ar: "10 حصص" }, sessions: 10, validDays: 90, priceMinor: 80000, offeringIds: [], sortOrder: 1, isActive: true },
    { id: "plan_month", tenantId, name: { en: "Monthly unlimited", ar: "شهري غير محدود" }, sessions: null, validDays: 30, priceMinor: 65000, offeringIds: [], sortOrder: 2, isActive: true },
    { id: "plan_term", tenantId, name: { en: "Term, twice a week", ar: "فصل دراسي، مرتين أسبوعياً" }, sessions: 24, validDays: 100, priceMinor: 168000, offeringIds: [], sortOrder: 3, isActive: true },
  ];

  const settings: Record<string, unknown> = {
    profile: { address: "Sports Hall, Level 1, Example Sports Centre, Dubai", hours: "Sun to Thu 14:00 to 21:00, Sat 09:00 to 19:00" },
    facts: [
      "The first trial session is free and all equipment is provided.",
      "Wear sportswear, indoor trainers and long trousers. Bring water.",
      "Group classes are paid per session at the venue or with a pass. Passes are bought at the front desk.",
      "A class place can be cancelled up to 2 hours before it starts to get the session back on the pass.",
      "Parents are welcome to watch from the seating area.",
    ],
  };

  return { categories, offerings, resources, schedules, plans, settings };
}
