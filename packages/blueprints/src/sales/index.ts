import { type BlueprintInput, parseBlueprint } from "@ordr/flow-schema";
import language from "../restaurant/flows/language.json";
import blueprint from "./blueprint.json";
import mainMenu from "./flows/main_menu.json";

/**
 * Sales Desk: the WhatsApp number is used by the company's own sales team, not by its customers.
 * A registered team member talks to the back-office assistant; the guided flow is only the
 * fallback shown when the assistant is unavailable.
 */
export const sales = parseBlueprint({
  ...(blueprint as Omit<BlueprintInput, "flows">),
  flows: [mainMenu, language],
} as BlueprintInput);
