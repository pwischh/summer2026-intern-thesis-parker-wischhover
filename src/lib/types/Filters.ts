import type { AssetStatus, AssetSource, EnergyType } from "./Asset";

export interface Filters {
  companies: string[];                         // canonical slugs; empty = all
  statuses: AssetStatus[];                     // empty = all statuses
  oecdFilter: "all" | "oecd" | "non_oecd";
  energyTypes: EnergyType[];                   // empty = all types
  sources: AssetSource[];                      // empty = both GOGET + PowerTracker
  colorMode: "type" | "oecd";                  // map point color scheme
}

export const DEFAULT_FILTERS: Filters = {
  companies: [],
  statuses: [],
  oecdFilter: "all",
  energyTypes: [],
  sources: [],
  colorMode: "type",
};
