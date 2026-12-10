import { CourierFilter } from "@/types/resiscan";

const HARI_INDONESIA = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
];

export type TimeShift = "PAGI" | "SIANG" | "SORE" | "MALAM";

/**
 * Menentukan waktu shift sesuai spesifikasi PRD:
 * Pagi: 05-10, Siang: 11-14, Sore: 15-17, Malam: 18-04
 */
export function getTimeShift(date: Date = new Date()): TimeShift {
  const hour = date.getHours();
  if (hour >= 5 && hour <= 10) return "PAGI";
  if (hour >= 11 && hour <= 14) return "SIANG";
  if (hour >= 15 && hour <= 17) return "SORE";
  return "MALAM";
}

export function formatCourierLabel(courier: CourierFilter): string {
  return courier === "Lainnya" ? "LAINNYA" : courier;
}

/**
 * Menghasilkan judul batch otomatis dengan format:
 * Hari, dd/mm/yyyy, [PAGI/SIANG/SORE/MALAM], [KURIR]
 */
export function generateAutoBatchTitle(
  courier: CourierFilter,
  date: Date = new Date()
): string {
  const hari = HARI_INDONESIA[date.getDay()];
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  const shift = getTimeShift(date);
  const courierText = formatCourierLabel(courier);

  return `${hari}, ${dd}/${mm}/${yyyy}, ${shift}, ${courierText}`;
}

/**
 * Memperbarui bagian kurir pada judul batch ketika dropdown kurir diganti,
 * tetap mempertahankan edit manual pengguna jika ada.
 */
export function updateCourierInBatchTitle(
  currentTitle: string,
  newCourier: CourierFilter,
  referenceDate: Date = new Date()
): string {
  const trimmed = currentTitle.trim();
  if (!trimmed) {
    return generateAutoBatchTitle(newCourier, referenceDate);
  }

  const newLabel = formatCourierLabel(newCourier);
  const suffixRegex = /,\s*(SPX|JNT|LAINNYA|Lainnya)\s*$/i;

  if (suffixRegex.test(trimmed)) {
    return trimmed.replace(suffixRegex, `, ${newLabel}`);
  }

  return `${trimmed}, ${newLabel}`;
}

export function isTodayLocal(isoString: string, now: Date = new Date()): boolean {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export function formatTimeWIB(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatDateTimeID(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
