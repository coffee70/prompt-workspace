import { create } from "zustand";

type RightTab = "fields" | "preview" | "warnings" | "history";

type UiState = {
  selectedTemplatePath: string | null;
  activeRightTab: RightTab;
  setSelectedTemplatePath: (path: string | null) => void;
  setActiveRightTab: (tab: RightTab) => void;
};

export const useUiStore = create<UiState>((set) => ({
  selectedTemplatePath: null,
  activeRightTab: "fields",
  setSelectedTemplatePath: (selectedTemplatePath) => set({ selectedTemplatePath }),
  setActiveRightTab: (activeRightTab) => set({ activeRightTab }),
}));
