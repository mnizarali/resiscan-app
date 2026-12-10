import { normalizeResi } from "@/lib/scanner-utils";
import { ScannedItem } from "@/types/resiscan";

export interface PhysicalAuditDiff {
  /** Ada di sistem (batch aktif), fisik tidak ada -> potensi tertinggal/tercecer */
  missingInPhysical: ScannedItem[];
  /** Ada di fisik (temporary scan), belum di-scan di batch aktif -> paket terlewat scan */
  missingInSystem: string[];
  /** Cocok di sistem dan fisik */
  matchedCount: number;
}

/**
 * Mencocokkan daftar scan fisik sementara dengan data resi pada batch aktif.
 */
export function comparePhysicalAudit(
  systemItems: ScannedItem[],
  physicalResiList: string[]
): PhysicalAuditDiff {
  const physicalSet = new Set(
    physicalResiList.map((r) => normalizeResi(r)).filter(Boolean)
  );
  const systemSet = new Set(
    systemItems.map((item) => normalizeResi(item.resi_number)).filter(Boolean)
  );

  const missingInPhysical = systemItems.filter(
    (item) => !physicalSet.has(normalizeResi(item.resi_number))
  );

  const missingInSystem = Array.from(physicalSet).filter(
    (resi) => !systemSet.has(resi)
  );

  const matchedCount = systemItems.length - missingInPhysical.length;

  return {
    missingInPhysical,
    missingInSystem,
    matchedCount,
  };
}

export interface PdfLostScanResult {
  totalPages: number;
  extractedResis: string[];
  alreadyScannedCount: number;
  lostScanResis: string[];
}

/**
 * Membandingkan daftar resi hasil ekstraksi PDF dengan data resi di batch aktif.
 */
export function comparePdfWithBatch(
  extractedResis: string[],
  systemItems: ScannedItem[]
): Omit<PdfLostScanResult, "totalPages"> {
  const systemSet = new Set(
    systemItems.map((item) => normalizeResi(item.resi_number)).filter(Boolean)
  );

  const uniqueExtracted = Array.from(
    new Set(extractedResis.map((r) => normalizeResi(r)).filter(Boolean))
  );

  const lostScanResis = uniqueExtracted.filter((resi) => !systemSet.has(resi));
  const alreadyScannedCount = uniqueExtracted.length - lostScanResis.length;

  return {
    extractedResis: uniqueExtracted,
    alreadyScannedCount,
    lostScanResis,
  };
}
