import { type BlueprintInput, parseBlueprint } from "@ordr/flow-schema";
import language from "../restaurant/flows/language.json";
import talkToUs from "../restaurant/flows/talk_to_us.json";
import bookService from "../salon/flows/book_service.json";
import myBookings from "../salon/flows/my_bookings.json";
import photos from "../salon/flows/photos.json";
import blueprint from "./blueprint.json";
import mainMenu from "./flows/main_menu.json";

/**
 * Academies, studios and schools. Trial sessions and private lessons are appointments with a
 * coach on the salon's booking engine, confirmed on the spot. Group classes with seats, passes
 * and attendance are the "classes" dashboard module (apps/api/src/classes); the guided menu
 * sends class questions to the team, the natural-language assistant books seats itself.
 */
export const academy = parseBlueprint({
  ...(blueprint as Omit<BlueprintInput, "flows">),
  flows: [mainMenu, bookService, myBookings, photos, talkToUs, language],
} as BlueprintInput);
