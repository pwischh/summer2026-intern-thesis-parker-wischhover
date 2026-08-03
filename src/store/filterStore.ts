"use client";

import { create } from "zustand";
import type { Filters } from "@/lib/types/Filters";
import type { AssetStatus, AssetSource, EnergyType } from "@/lib/types/Asset";
import { DEFAULT_FILTERS } from "@/lib/types/Filters";

export interface FilterStore {
  filters: Filters;
  setCompanies: (companies: string[]) => void;
  setStatuses: (statuses: AssetStatus[]) => void;
  setOecdFilter: (filter: "all" | "oecd" | "non_oecd") => void;
  setEnergyTypes: (types: EnergyType[]) => void;
  setSources: (sources: AssetSource[]) => void;
  setColorMode: (mode: "type" | "oecd") => void;
  resetFilters: () => void;
}

export const useFilterStore = create<FilterStore>()((set) => ({
  filters: DEFAULT_FILTERS,
  setCompanies: (companies) =>
    set((s) => ({ filters: { ...s.filters, companies } })),
  setStatuses: (statuses) =>
    set((s) => ({ filters: { ...s.filters, statuses } })),
  setOecdFilter: (oecdFilter) =>
    set((s) => ({ filters: { ...s.filters, oecdFilter } })),
  setEnergyTypes: (energyTypes) =>
    set((s) => ({ filters: { ...s.filters, energyTypes } })),
  setSources: (sources) =>
    set((s) => ({ filters: { ...s.filters, sources } })),
  setColorMode: (colorMode) =>
    set((s) => ({ filters: { ...s.filters, colorMode } })),
  resetFilters: () => set({ filters: DEFAULT_FILTERS }),
}));

export { DEFAULT_FILTERS };
