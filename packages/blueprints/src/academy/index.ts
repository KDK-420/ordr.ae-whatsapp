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
export const academy = parseBlueprint({
  ...(blueprint as Omit<BlueprintInput, "flows">),
  flows: [mainMenu, bookClass, bookService, myBookings, photos, talkToUs, language],
} as BlueprintInput);
