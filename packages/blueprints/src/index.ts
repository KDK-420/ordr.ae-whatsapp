import type { Blueprint } from "@ordr/flow-schema";
import { academy } from "./academy";
import { distributor } from "./distributor";
import { events } from "./events";
import { grocery } from "./grocery";
import { resort } from "./resort";
import { restaurant } from "./restaurant";
import { retail } from "./retail";
import { sales } from "./sales";
import { salon } from "./salon";
import { sports } from "./sports";
import { travel } from "./travel";

export { academy, distributor, events, grocery, resort, restaurant, retail, sales, salon, sports, travel };

export const blueprints: Record<string, Blueprint> = {
  [restaurant.id]: restaurant,
  [salon.id]: salon,
  [retail.id]: retail,
  [grocery.id]: grocery,
  [resort.id]: resort,
  [sports.id]: sports,
  [academy.id]: academy,
  [events.id]: events,
  [sales.id]: sales,
  [distributor.id]: distributor,
  [travel.id]: travel,
};

export function getBlueprint(id: string): Blueprint | undefined {
  return blueprints[id];
}
