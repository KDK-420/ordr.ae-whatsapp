import { type BlueprintInput, parseBlueprint } from "@ordr/flow-schema";
import language from "../restaurant/flows/language.json";
import talkToUs from "../restaurant/flows/talk_to_us.json";
import photos from "../salon/flows/photos.json";
import blueprint from "./blueprint.json";
import mainMenu from "./flows/main_menu.json";

/**
 * Travel agencies. The assistant takes down flights, hotels, holidays, visas and help with
 * existing bookings as numbered requests; the team prices them and the traveller accepts the
 * price in the chat. The "travel" dashboard module (apps/api/src/travel) holds the details.
 * Fares move by the minute, so nothing is ever priced or ticketed by the assistant itself.
 */
export const travel = parseBlueprint({
  ...(blueprint as Omit<BlueprintInput, "flows">),
  flows: [mainMenu, photos, talkToUs, language],
} as BlueprintInput);
