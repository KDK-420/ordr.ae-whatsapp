import { type BlueprintInput, parseBlueprint } from "@ordr/flow-schema";
import language from "../restaurant/flows/language.json";
import blueprint from "./blueprint.json";
import mainMenu from "./flows/main_menu.json";

/**
 * A distributor or wholesaler. Its customers keep ordering as they do today; the product is the
 * order desk in the dashboard, where orders pasted or uploaded as text, PDF and Excel are read into
 * drafts against the company's own product list. The WhatsApp number is not connected to the desk
 * yet, so the only guided flow hands a message to the order team.
 */
export const distributor = parseBlueprint({
  ...(blueprint as Omit<BlueprintInput, "flows">),
  flows: [mainMenu, language],
} as BlueprintInput);
