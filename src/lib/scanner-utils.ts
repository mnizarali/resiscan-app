import { formatDateTimeID } from "@/lib/batch-utils";
import { DetectedCourier, ScannedItem } from "@/types/resiscan";

/**
 * Membersihkan hasil bacaan scanner kamera/USB dari spasi, newline, atau karakter kontrol.
 */
export function normalizeResi(raw: string): string {
  return raw.replace(/[\r\n\t\s]+/g, "").trim().toUpperCase();
}

/**
 * Logika deteksi kurir sesuai PRD Phase 2:
 * - Diawali 'SPX' -> 'SPX'
 * - Full angka saja (^\d+$) -> 'CARGO'
 * - Selain pola di atas (JX, JY, JP, dll.) -> 'JNT'
 */
export function detectCourierFromResi(resi: string): DetectedCourier {
  const clean = normalizeResi(resi);
  if (clean.startsWith("SPX")) {
    return "SPX";
  }
  if (/^\d+$/.test(clean)) {
    return "CARGO";
  }
  return "JNT";
}

export function getCourierSpeechLabel(courier: DetectedCourier): string {
  switch (courier) {
    case "SPX":
      return "Es pe eks";
    case "CARGO":
      return "Je en te kargo";
    case "JNT":
      return "Je en te";
  }
}

export function getCourierDisplayName(courier: DetectedCourier): string {
  switch (courier) {
    case "SPX":
      return "SPX (Shopee)";
    case "CARGO":
      return "J&T Cargo";
    case "JNT":
      return "J&T Express";
  }
}

export function getCourierBadgeLabel(courier: DetectedCourier): string {
  switch (courier) {
    case "SPX":
      return "SPX";
    case "CARGO":
      return "J&T Cargo";
    case "JNT":
      return "J&T";
  }
}

function escapeCsvCell(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportBatchItemsToCSV(
  batchTitle: string,
  items: ScannedItem[]
): void {
  const headers = [
    "No",
    "Nomor Resi",
    "Kurir Terdeteksi",
    "Waktu Scan",
    "Nama Batch",
  ];

  // Urutkan kronologis dari yang pertama di-scan untuk laporan serah terima
  const chronological = [...items].sort(
    (a, b) =>
      new Date(a.scanned_at).getTime() - new Date(b.scanned_at).getTime()
  );

  const rows = chronological.map((item, idx) => [
    String(idx + 1),
    item.resi_number,
    item.detected_courier,
    formatDateTimeID(item.scanned_at),
    batchTitle,
  ]);

  const csvLines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((r) => r.map(escapeCsvCell).join(",")),
  ];

  // Tambahkan UTF-8 BOM agar Excel langsung membaca kolom & karakter dengan rapi
  const csvContent = "\uFEFF" + csvLines.join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const safeSlug = batchTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", `resiscan-${safeSlug || "batch"}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
