import { type BlueprintInput, parseBlueprint } from "@ordr/flow-schema";
import language from "../restaurant/flows/language.json";
import talkToUs from "../restaurant/flows/talk_to_us.json";
import photos from "../salon/flows/photos.json";
import blueprint from "./blueprint.json";
import bookEvent from "./flows/book_event.json";
import mainMenu from "./flows/main_menu.json";
import myBookings from "./flows/my_bookings.json";
import packages from "./flows/packages.json";

/**
 * Event businesses that come to the customer: mobile coffee stations, catering, event services.
 * A package is a service offering with a duration, a station (or cart, or crew vehicle) is a
 * resource of type "asset", so the booking engine keeps two events off the same station. A
 * booking starts as a request; staff confirm it once the advance payment is in. The "staffing"
 * dashboard module (apps/api/src/staffing) works out who is needed and invites the team.
 */
export const events = parseBlueprint({
  ...(blueprint as Omit<BlueprintInput, "flows">),
  flows: [mainMenu, packages, bookEvent, myBookings, photos, talkToUs, language],
} as BlueprintInput);
