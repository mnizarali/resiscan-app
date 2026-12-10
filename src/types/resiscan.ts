export type CourierFilter = "SEMUA" | "SPX" | "JNT" | "Lainnya";

export type DetectedCourier = "SPX" | "JNT" | "CARGO";

export type VoiceMode = "tts" | "beep";

export type DuplicateScope = "all" | "active_batch";

export interface AppSettings {
  voiceMode: VoiceMode;
  duplicateScope: DuplicateScope;
}

export interface Batch {
  id: string;
  title: string;
  courier_filter: CourierFilter;
  is_locked: boolean;
  created_at: string;
}

export interface BatchWithCount extends Batch {
  item_count: number;
}

export interface ScannedItem {
  id: string;
  batch_id: string;
  resi_number: string;
  detected_courier: DetectedCourier;
  scanned_at: string;
}

export interface ResiSearchResult {
  item: ScannedItem;
  batch_title: string;
  batch_is_locked: boolean;
}

export interface DailyStats {
  total: number;
  spx: number;
  jnt: number;
  cargo: number;
}

export interface ScanFeedbackState {
  status: "success" | "declined" | "error";
  resiNumber: string;
  detectedCourier?: DetectedCourier;
  message: string;
  duplicateInfo?: {
    batchTitle: string;
    scannedAt: string;
    batchId: string;
  };
  timestamp: number;
}
