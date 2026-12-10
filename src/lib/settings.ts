import { AppSettings } from "@/types/resiscan";

const LS_SETTINGS_KEY = "resiscan_settings_v1";

export const DEFAULT_SETTINGS: AppSettings = {
  voiceMode: "tts",
  duplicateScope: "all",
};

export function getAppSettings(): AppSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(LS_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      voiceMode: parsed.voiceMode === "beep" ? "beep" : "tts",
      duplicateScope:
        parsed.duplicateScope === "active_batch" ? "active_batch" : "all",
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveAppSettings(next: AppSettings): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(next));
}
