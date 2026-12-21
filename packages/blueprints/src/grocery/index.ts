import { type BlueprintInput, parseBlueprint } from "@ordr/flow-schema";
import language from "../restaurant/flows/language.json";
import talkToUs from "../restaurant/flows/talk_to_us.json";
import blueprint from "./blueprint.json";
import mainMenu from "./flows/main_menu.json";

/**
 * A grocery or supermarket. The catalog is too long for menus of buttons, so it runs in the natural
 * conversation style: the customer sends a shopping list and Claude builds the basket through tools.
 * Orders use the restaurant's states (placed, accepted, preparing, out for delivery) and are paid on
 * delivery. The only guided flows are the fallbacks used when the model is unavailable.
 */
export const grocery = parseBlueprint({
  ...(blueprint as Omit<BlueprintInput, "flows">),
  flows: [mainMenu, talkToUs, language],
} as BlueprintInput);
