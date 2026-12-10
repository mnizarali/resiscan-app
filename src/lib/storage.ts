import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { isTodayLocal } from "@/lib/batch-utils";
import { normalizeResi } from "@/lib/scanner-utils";
import {
  Batch,
  BatchWithCount,
  CourierFilter,
  DailyStats,
  DetectedCourier,
  DuplicateScope,
  ResiSearchResult,
  ScannedItem,
} from "@/types/resiscan";

const LS_BATCHES_KEY = "resiscan_batches_v1";
const LS_ITEMS_KEY = "resiscan_scanned_items_v1";

function generateUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function readLocalBatches(): Batch[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LS_BATCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalBatches(batches: Batch[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LS_BATCHES_KEY, JSON.stringify(batches));
}

function readLocalItems(): ScannedItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LS_ITEMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalItems(items: ScannedItem[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LS_ITEMS_KEY, JSON.stringify(items));
}

export function getStorageMode(): "supabase" | "local" {
  return isSupabaseConfigured && supabase ? "supabase" : "local";
}

function computeTodayStats(items: ScannedItem[]): DailyStats {
  const now = new Date();
  const stats: DailyStats = {
    total: 0,
    spx: 0,
    jnt: 0,
    cargo: 0,
  };

  for (const item of items) {
    if (isTodayLocal(item.scanned_at, now)) {
      stats.total += 1;
      if (item.detected_courier === "SPX") stats.spx += 1;
      else if (item.detected_courier === "JNT") stats.jnt += 1;
      else if (item.detected_courier === "CARGO") stats.cargo += 1;
    }
  }

  return stats;
}

export async function getDashboardData(): Promise<{
  batches: BatchWithCount[];
  todayStats: DailyStats;
}> {
  if (isSupabaseConfigured && supabase) {
    const [batchesRes, itemsRes] = await Promise.all([
      supabase
        .from("batches")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("scanned_items")
        .select("id, batch_id, resi_number, detected_courier, scanned_at"),
    ]);

    if (batchesRes.error) throw new Error(batchesRes.error.message);
    if (itemsRes.error) throw new Error(itemsRes.error.message);

    const batches = (batchesRes.data ?? []) as Batch[];
    const items = (itemsRes.data ?? []) as ScannedItem[];

    const countsByBatch = new Map<string, number>();
    for (const item of items) {
      countsByBatch.set(
        item.batch_id,
        (countsByBatch.get(item.batch_id) ?? 0) + 1
      );
    }

    const batchesWithCount: BatchWithCount[] = batches.map((b) => ({
      ...b,
      item_count: countsByBatch.get(b.id) ?? 0,
    }));

    return {
      batches: batchesWithCount,
      todayStats: computeTodayStats(items),
    };
  }

  // Fallback LocalStorage
  const batches = readLocalBatches().sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  const items = readLocalItems();

  const countsByBatch = new Map<string, number>();
  for (const item of items) {
    countsByBatch.set(
      item.batch_id,
      (countsByBatch.get(item.batch_id) ?? 0) + 1
    );
  }

  const batchesWithCount: BatchWithCount[] = batches.map((b) => ({
    ...b,
    item_count: countsByBatch.get(b.id) ?? 0,
  }));

  return {
    batches: batchesWithCount,
    todayStats: computeTodayStats(items),
  };
}

export async function createBatch(input: {
  title: string;
  courier_filter: CourierFilter;
}): Promise<Batch> {
  const cleanTitle = input.title.trim();
  if (!cleanTitle) {
    throw new Error("Judul batch tidak boleh kosong.");
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("batches")
      .insert({
        title: cleanTitle,
        courier_filter: input.courier_filter,
        is_locked: false,
      })
      .select("*")
      .single();

    if (error) throw new Error(error.message);
    return data as Batch;
  }

  const newBatch: Batch = {
    id: generateUUID(),
    title: cleanTitle,
    courier_filter: input.courier_filter,
    is_locked: false,
    created_at: new Date().toISOString(),
  };

  const current = readLocalBatches();
  writeLocalBatches([newBatch, ...current]);
  return newBatch;
}

export async function getBatchById(batchId: string): Promise<Batch | null> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("batches")
      .select("*")
      .eq("id", batchId)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return (data as Batch | null) ?? null;
  }

  const batches = readLocalBatches();
  return batches.find((b) => b.id === batchId) ?? null;
}

export async function getScannedItemsByBatch(
  batchId: string
): Promise<ScannedItem[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("scanned_items")
      .select("*")
      .eq("batch_id", batchId)
      .order("scanned_at", { ascending: false });

    if (error) throw new Error(error.message);
    return (data ?? []) as ScannedItem[];
  }

  return readLocalItems()
    .filter((i) => i.batch_id === batchId)
    .sort(
      (a, b) =>
        new Date(b.scanned_at).getTime() - new Date(a.scanned_at).getTime()
    );
}

export async function searchResiGlobal(
  query: string
): Promise<ResiSearchResult[]> {
  const q = query.trim();
  if (!q) return [];

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("scanned_items")
      .select(
        "id, batch_id, resi_number, detected_courier, scanned_at, batches(title, is_locked)"
      )
      .ilike("resi_number", `%${q}%`)
      .order("scanned_at", { ascending: false })
      .limit(25);

    if (error) throw new Error(error.message);

    type RowWithBatch = ScannedItem & {
      batches?:
        | { title: string; is_locked: boolean }
        | { title: string; is_locked: boolean }[]
        | null;
    };

    return ((data ?? []) as unknown as RowWithBatch[]).map((row) => {
      const batchObj = Array.isArray(row.batches)
        ? row.batches[0]
        : row.batches;
      return {
        item: {
          id: row.id,
          batch_id: row.batch_id,
          resi_number: row.resi_number,
          detected_courier: row.detected_courier,
          scanned_at: row.scanned_at,
        },
        batch_title: batchObj?.title ?? "Batch Tidak Diketahui",
        batch_is_locked: batchObj?.is_locked ?? false,
      };
    });
  }

  const lowerQ = q.toLowerCase();
  const batches = readLocalBatches();
  const batchMap = new Map(batches.map((b) => [b.id, b]));
  const items = readLocalItems()
    .filter((item) => item.resi_number.toLowerCase().includes(lowerQ))
    .sort(
      (a, b) =>
        new Date(b.scanned_at).getTime() - new Date(a.scanned_at).getTime()
    )
    .slice(0, 25);

  return items.map((item) => {
    const batch = batchMap.get(item.batch_id);
    return {
      item,
      batch_title: batch?.title ?? "Batch Tidak Diketahui",
      batch_is_locked: batch?.is_locked ?? false,
    };
  });
}

// Helper untuk Phase 2: Cek duplikat, simpan scan, hapus item, dan kunci batch
export async function checkDuplicateResi(
  resiNumber: string,
  activeBatchId: string,
  scope: DuplicateScope
): Promise<ResiSearchResult | null> {
  const cleanResi = normalizeResi(resiNumber);
  if (!cleanResi) return null;

  if (isSupabaseConfigured && supabase) {
    let query = supabase
      .from("scanned_items")
      .select(
        "id, batch_id, resi_number, detected_courier, scanned_at, batches(title, is_locked)"
      )
      .ilike("resi_number", cleanResi)
      .order("scanned_at", { ascending: false })
      .limit(1);

    if (scope === "active_batch") {
      query = query.eq("batch_id", activeBatchId);
    }

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    type RowWithBatch = ScannedItem & {
      batches?:
        | { title: string; is_locked: boolean }
        | { title: string; is_locked: boolean }[]
        | null;
    };

    const row = ((data ?? []) as unknown as RowWithBatch[])[0];
    if (!row) return null;

    const batchObj = Array.isArray(row.batches) ? row.batches[0] : row.batches;
    return {
      item: {
        id: row.id,
        batch_id: row.batch_id,
        resi_number: row.resi_number,
        detected_courier: row.detected_courier,
        scanned_at: row.scanned_at,
      },
      batch_title: batchObj?.title ?? "Batch Sebelumnya",
      batch_is_locked: batchObj?.is_locked ?? false,
    };
  }

  const batches = readLocalBatches();
  const batchMap = new Map(batches.map((b) => [b.id, b]));
  const items = readLocalItems();

  const found = items.find((item) => {
    const resiMatch = normalizeResi(item.resi_number) === cleanResi;
    if (!resiMatch) return false;
    if (scope === "active_batch") {
      return item.batch_id === activeBatchId;
    }
    return true;
  });

  if (!found) return null;
  const batch = batchMap.get(found.batch_id);
  return {
    item: found,
    batch_title: batch?.title ?? "Batch Sebelumnya",
    batch_is_locked: batch?.is_locked ?? false,
  };
}

export async function addScannedItem(input: {
  batchId: string;
  resiNumber: string;
  detectedCourier: DetectedCourier;
}): Promise<ScannedItem> {
  const cleanResi = normalizeResi(input.resiNumber);
  if (!cleanResi) {
    throw new Error("Nomor resi tidak valid.");
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("scanned_items")
      .insert({
        batch_id: input.batchId,
        resi_number: cleanResi,
        detected_courier: input.detectedCourier,
      })
      .select("*")
      .single();

    if (error) throw new Error(error.message);
    return data as ScannedItem;
  }

  const newItem: ScannedItem = {
    id: generateUUID(),
    batch_id: input.batchId,
    resi_number: cleanResi,
    detected_courier: input.detectedCourier,
    scanned_at: new Date().toISOString(),
  };

  const current = readLocalItems();
  writeLocalItems([newItem, ...current]);
  return newItem;
}

export async function deleteScannedItem(itemId: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from("scanned_items")
      .delete()
      .eq("id", itemId);
    if (error) throw new Error(error.message);
    return;
  }

  const current = readLocalItems();
  writeLocalItems(current.filter((item) => item.id !== itemId));
}

export async function setBatchLocked(
  batchId: string,
  isLocked: boolean
): Promise<Batch> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from("batches")
      .update({ is_locked: isLocked })
      .eq("id", batchId)
      .select("*")
      .single();

    if (error) throw new Error(error.message);
    return data as Batch;
  }

  const batches = readLocalBatches();
  let updated: Batch | null = null;
  const nextBatches = batches.map((b) => {
    if (b.id === batchId) {
      updated = { ...b, is_locked: isLocked };
      return updated;
    }
    return b;
  });

  if (!updated) {
    throw new Error("Batch tidak ditemukan.");
  }
  writeLocalBatches(nextBatches);
  return updated;
}

export { writeLocalItems, readLocalItems };
