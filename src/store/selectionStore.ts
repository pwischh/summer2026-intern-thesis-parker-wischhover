"use client";

import { create } from "zustand";

export interface SelectionStore {
  selectedCompany: string | null;
  setSelectedCompany: (slug: string | null) => void;
  clearSelection: () => void;
}

export const useSelectionStore = create<SelectionStore>()((set) => ({
  selectedCompany: null,
  setSelectedCompany: (selectedCompany) => set({ selectedCompany }),
  clearSelection: () => set({ selectedCompany: null }),
}));
