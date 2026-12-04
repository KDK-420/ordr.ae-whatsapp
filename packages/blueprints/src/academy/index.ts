import { type BlueprintInput, parseBlueprint } from "@ordr/flow-schema";
import language from "../restaurant/flows/language.json";
import talkToUs from "../restaurant/flows/talk_to_us.json";
import bookService from "../salon/flows/book_service.json";
import photos from "../salon/flows/photos.json";
import blueprint from "./blueprint.json";
import bookClass from "./flows/book_class.json";
import mainMenu from "./flows/main_menu.json";
import myBookings from "./flows/my_bookings.json";

/**
 * Academies, studios and schools. Trial sessions and private lessons are appointments with a
 * coach on the salon's booking engine, confirmed on the spot. Group classes with seats, passes
 * and attendance are the "classes" dashboard module (apps/api/src/classes): the guided menu
 * books a place step by step, and the natural-language assistant does the same in conversation.
 */
/** The salon's booking steps with an academy's words: lessons and coaches instead of services and staff. */
const LESSON_WORDS: Record<string, Record<string, string>> = {
  pick_service: { en: "Which lesson would you like?", ar: "أي حصة تود حجزها؟" },
  pick_staff: { en: "{{service.title}}: which coach would you like?", ar: "{{service.title}}: مع أي مدرب تود الحجز؟" },
  no_staff: { en: "No coach is available for that lesson at the moment. Send \"agent\" and we will help.", ar: "لا يوجد مدرب متاح لهذه الحصة حالياً. أرسل \"موظف\" وسنساعدك." },
};
const bookLesson = {
  ...bookService,
  nodes: bookService.nodes.map((n) => {
    const words = LESSON_WORDS[n.id];
    if (!words) return n;
    return "prompt" in n ? { ...n, prompt: words } : { ...n, text: words };
  }),
};

export const academy = parseBlueprint({
  ...(blueprint as Omit<BlueprintInput, "flows">),
  flows: [mainMenu, bookClass, bookLesson, myBookings, photos, talkToUs, language],
} as BlueprintInput);
