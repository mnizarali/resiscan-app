"use client";

import React, { useCallback, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  FileSearch,
  FileText,
  ListChecks,
  Plus,
  RotateCcw,
  ScanSearch,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import CameraScanner from "@/components/CameraScanner";
import { playBeep } from "@/lib/audio";
import {
  comparePdfWithBatch,
  comparePhysicalAudit,
  PdfLostScanResult,
  PhysicalAuditDiff,
} from "@/lib/audit-utils";
import { formatDateTimeID, formatTimeWIB } from "@/lib/batch-utils";
import { extractResiFromPdfFile } from "@/lib/pdf-extractor";
import { getCourierBadgeLabel, normalizeResi } from "@/lib/scanner-utils";
import { checkDuplicateResi } from "@/lib/storage";
import { Batch, ResiSearchResult, ScannedItem } from "@/types/resiscan";

type AuditTab = "quick_check" | "physical_audit" | "pdf_import";

interface AuditLostScanModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeBatch: Batch;
  systemItems: ScannedItem[];
  onQuickAddToBatch: (resiNumber: string) => Promise<ScannedItem | null>;
}

export default function AuditLostScanModal({
  isOpen,
  onClose,
  activeBatch,
  systemItems,
  onQuickAddToBatch,
}: AuditLostScanModalProps) {
  const [activeTab, setActiveTab] = useState<AuditTab>("quick_check");

  // --- TAB 1: Cek Resi Cepat ---
  const [quickInput, setQuickInput] = useState("");
  const [quickChecking, setQuickChecking] = useState(false);
  const [quickAdding, setQuickAdding] = useState(false);
  const [quickResult, setQuickResult] = useState<{
    resi: string;
    found: ResiSearchResult | null;
  } | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);

  // --- TAB 2: Audit Fisik (Temporary Array) ---
  const [tempInput, setTempInput] = useState("");
  const [tempResis, setTempResis] = useState<string[]>([]);
  const [tempLastAdded, setTempLastAdded] = useState<string | null>(null);
  const [physicalDiff, setPhysicalDiff] = useState<PhysicalAuditDiff | null>(
    null
  );
  const tempInputRef = useRef<HTMLInputElement | null>(null);

  // --- TAB 3: Import PDF Resi ---
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfFileName, setPdfFileName] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfResult, setPdfResult] = useState<PdfLostScanResult | null>(null);
  const [copiedLost, setCopiedLost] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // --- Handler Tab 1: Cek Resi Cepat ---
  const handleQuickCheck = useCallback(
    async (rawCode: string) => {
      const clean = normalizeResi(rawCode);
      if (!clean) return;

      setQuickChecking(true);
      setQuickError(null);
      try {
        // Selalu cek lintas semua batch tanpa menyimpan data
        const found = await checkDuplicateResi(clean, activeBatch.id, "all");
        setQuickResult({ resi: clean, found });
        playBeep(found ? "success" : "declined");
      } catch (err) {
        setQuickError(
          err instanceof Error ? err.message : "Gagal memeriksa status resi."
        );
      } finally {
        setQuickChecking(false);
      }
    },
    [activeBatch.id]
  );

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = quickInput;
    if (!val.trim()) return;
    setQuickInput("");
    await handleQuickCheck(val);
  };

  const handleShortcutAddToBatch = async () => {
    if (!quickResult || quickResult.found || activeBatch.is_locked) return;
    setQuickAdding(true);
    setQuickError(null);
    try {
      const added = await onQuickAddToBatch(quickResult.resi);
      if (added) {
        setQuickResult({
          resi: added.resi_number,
          found: {
            item: added,
            batch_title: activeBatch.title,
            batch_is_locked: activeBatch.is_locked,
          },
        });
      }
    } catch (err) {
      setQuickError(
        err instanceof Error
          ? err.message
          : "Gagal memasukkan resi ke batch ini."
      );
    } finally {
      setQuickAdding(false);
    }
  };

  // --- Handler Tab 2: Audit Fisik (Temporary Array) ---
  const handleAddTemporaryScan = useCallback((rawCode: string) => {
    const clean = normalizeResi(rawCode);
    if (!clean) return;

    setTempResis((prev) => {
      if (prev.includes(clean)) {
        return prev;
      }
      return [clean, ...prev];
    });
    setTempLastAdded(clean);
    setPhysicalDiff(null);
    playBeep("success");
  }, []);

  const handleTempSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tempInput.trim()) return;
    handleAddTemporaryScan(tempInput);
    setTempInput("");
    tempInputRef.current?.focus();
  };

  const handleComparePhysical = () => {
    const diff = comparePhysicalAudit(systemItems, tempResis);
    setPhysicalDiff(diff);
  };

  // --- Handler Tab 3: Import PDF Resi ---
  const handlePdfFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setPdfLoading(true);
    setPdfError(null);
    setPdfFileName(file.name);
    setPdfResult(null);
    setCopiedLost(false);

    try {
      const extracted = await extractResiFromPdfFile(file);
      const comparison = comparePdfWithBatch(
        extracted.extractedResis,
        systemItems
      );
      setPdfResult({
        totalPages: extracted.totalPages,
        ...comparison,
      });
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? `Gagal membaca PDF: ${err.message}`
          : "Terjadi kesalahan saat membaca file PDF."
      );
    } finally {
      setPdfLoading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleCopyAllLostResis = async () => {
    if (!pdfResult || pdfResult.lostScanResis.length === 0) return;
    const text = pdfResult.lostScanResis.join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLost(true);
      setTimeout(() => setCopiedLost(false), 2500);
    } catch {
      // Fallback textarea copy
      const textarea = document.createElement("textarea");
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopiedLost(true);
      setTimeout(() => setCopiedLost(false), 2500);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="audit-modal-title"
    >
      <div className="w-full sm:max-w-3xl max-h-[92vh] bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header Modal */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <ScanSearch className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="audit-modal-title"
                className="text-base font-bold text-slate-900 truncate"
              >
                Cek Resi &amp; Audit Lost Scan
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Batch: {activeBatch.title} ({systemItems.length} paket di sistem)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition-colors shrink-0"
            aria-label="Tutup modal audit"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigasi 3 Tab */}
        <div className="px-4 sm:px-5 pt-3 border-b border-slate-200 bg-white shrink-0 overflow-x-auto">
          <div className="flex gap-1.5 min-w-max">
            <button
              type="button"
              onClick={() => setActiveTab("quick_check")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
                activeTab === "quick_check"
                  ? "border-indigo-600 text-indigo-700 bg-indigo-50/50 rounded-t-xl"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileSearch className="w-4 h-4" />
              <span>1. Cek Resi Cepat</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("physical_audit")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
                activeTab === "physical_audit"
                  ? "border-indigo-600 text-indigo-700 bg-indigo-50/50 rounded-t-xl"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              <ListChecks className="w-4 h-4" />
              <span>2. Audit Fisik ({tempResis.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("pdf_import")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
                activeTab === "pdf_import"
                  ? "border-indigo-600 text-indigo-700 bg-indigo-50/50 rounded-t-xl"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>3. Import PDF Resi</span>
            </button>
          </div>
        </div>

        {/* Body Konten Tab */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
          {/* ================= TAB 1: CEK RESI CEPAT ================= */}
          {activeTab === "quick_check" && (
            <div className="space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600">
                Pindai atau ketik 1 nomor resi untuk mengecek apakah paket sudah
                pernah di-scan di sistem <strong>tanpa menyimpan data</strong>.
              </div>

              <form onSubmit={handleQuickSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={quickInput}
                  onChange={(e) => setQuickInput(e.target.value)}
                  placeholder="Scan USB atau ketik nomor resi lalu Enter..."
                  autoComplete="off"
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={quickChecking || !quickInput.trim()}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-45 shrink-0"
                >
                  {quickChecking ? "Cek..." : "Cek"}
                </button>
              </form>

              {quickError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 font-medium">
                  {quickError}
                </div>
              )}

              {/* Kartu Hasil Cek Resi Cepat */}
              {quickResult && (
                <div>
                  {quickResult.found ? (
                    <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-400 p-4 space-y-2">
                      <div className="flex items-center gap-2 text-emerald-800">
                        <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                        <span className="text-sm sm:text-base font-extrabold tracking-wide uppercase">
                          SUDAH DI-SCAN
                        </span>
                      </div>
                      <p className="font-mono text-base font-bold text-slate-900 break-all">
                        {quickResult.resi}
                      </p>
                      <div className="text-xs sm:text-sm text-emerald-900 space-y-0.5 pt-1 border-t border-emerald-200">
                        <p>
                          Nama Batch:{" "}
                          <strong>{quickResult.found.batch_title}</strong>
                        </p>
                        <p className="inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-emerald-700" />
                          <span>
                            Jam Scan:{" "}
                            <strong>
                              {formatTimeWIB(quickResult.found.item.scanned_at)}
                            </strong>{" "}
                            ({formatDateTimeID(quickResult.found.item.scanned_at)})
                          </span>
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-amber-50 border-2 border-amber-400 p-4 space-y-3">
                      <div className="flex items-center gap-2 text-amber-900">
                        <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0" />
                        <span className="text-sm sm:text-base font-extrabold tracking-wide uppercase">
                          BELUM DI-SCAN
                        </span>
                      </div>
                      <p className="font-mono text-base font-bold text-slate-900 break-all">
                        {quickResult.resi}
                      </p>
                      <p className="text-xs sm:text-sm text-amber-800">
                        Resi ini belum ditemukan di riwayat batch mana pun.
                      </p>

                      {!activeBatch.is_locked ? (
                        <button
                          type="button"
                          onClick={handleShortcutAddToBatch}
                          disabled={quickAdding}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-600 text-white text-xs sm:text-sm font-semibold hover:bg-amber-700 disabled:opacity-50 shadow-sm"
                        >
                          <Plus className="w-4 h-4" />
                          <span>
                            {quickAdding
                              ? "Menambahkan..."
                              : "+ Masukkan ke Batch Ini"}
                          </span>
                        </button>
                      ) : (
                        <p className="text-xs font-semibold text-slate-600">
                          Batch aktif sudah dikunci (Selesai Pickup), tidak
                          dapat menambah resi baru.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <CameraScanner
                onDetected={handleQuickCheck}
                compact
              />
            </div>
          )}

          {/* ================= TAB 2: AUDIT FISIK (TEMPORARY) ================= */}
          {activeTab === "physical_audit" && (
            <div className="space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600">
                Scan seluruh paket fisik yang ada di karung/tumpukan saat ini.
                Data masuk ke <strong>daftar sementara (tidak tersimpan ke database)</strong>{" "}
                untuk dicocokkan dengan {systemItems.length} resi di batch aktif.
              </div>

              <form onSubmit={handleTempSubmit} className="flex gap-2">
                <input
                  ref={tempInputRef}
                  type="text"
                  value={tempInput}
                  onChange={(e) => setTempInput(e.target.value)}
                  placeholder="Scan USB atau ketik resi fisik sementara + Enter..."
                  autoComplete="off"
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={!tempInput.trim()}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 text-white text-sm font-semibold hover:bg-slate-900 disabled:opacity-45 shrink-0"
                >
                  Tambah
                </button>
              </form>

              {tempLastAdded && (
                <div className="px-3.5 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-800 flex items-center justify-between">
                  <span>
                    Terakhir masuk daftar fisik:{" "}
                    <strong className="font-mono">{tempLastAdded}</strong>
                  </span>
                  <span className="font-bold">Total: {tempResis.length}</span>
                </div>
              )}

              <CameraScanner
                onDetected={handleAddTemporaryScan}
                compact
              />

              {/* Action Bar & Temporary List */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleComparePhysical}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-xs sm:text-sm font-semibold hover:bg-indigo-700 shadow-sm"
                  >
                    <ClipboardCheck className="w-4 h-4" />
                    <span>Proses &amp; Bandingkan</span>
                  </button>

                  {tempResis.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTempResis([]);
                        setTempLastAdded(null);
                        setPhysicalDiff(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset
                    </button>
                  )}
                </div>

                <span className="text-xs font-semibold text-slate-500">
                  Fisik sementara: {tempResis.length} • Sistem:{" "}
                  {systemItems.length}
                </span>
              </div>

              {/* Daftar Temporary Scan */}
              {tempResis.length > 0 && !physicalDiff && (
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 text-xs font-semibold text-slate-600">
                    Daftar Scan Fisik Sementara ({tempResis.length})
                  </div>
                  <ul className="divide-y divide-slate-100 max-h-40 overflow-y-auto">
                    {tempResis.map((resi) => (
                      <li
                        key={resi}
                        className="px-3.5 py-2 flex items-center justify-between text-xs"
                      >
                        <span className="font-mono font-semibold text-slate-800">
                          {resi}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setTempResis((prev) =>
                              prev.filter((r) => r !== resi)
                            )
                          }
                          className="p-1 text-slate-400 hover:text-red-600"
                          aria-label={`Hapus ${resi}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Hasil Perbandingan 2 Kolom Selisih */}
              {physicalDiff && (
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      Hasil Perbandingan Audit Fisik
                    </h3>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {physicalDiff.matchedCount} Paket Cocok
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Kolom 1: Ada di sistem, fisik tidak ada */}
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/50 overflow-hidden flex flex-col">
                      <div className="px-3.5 py-2.5 bg-amber-100/80 border-b border-amber-200">
                        <p className="text-xs font-extrabold text-amber-950">
                          Ada di sistem, fisik tidak ada (
                          {physicalDiff.missingInPhysical.length})
                        </p>
                        <p className="text-[11px] text-amber-800">
                          Potensi paket tertinggal / tercecer
                        </p>
                      </div>
                      {physicalDiff.missingInPhysical.length === 0 ? (
                        <div className="p-4 text-xs text-emerald-700 font-medium text-center">
                          Semua resi di sistem ada fisiknya.
                        </div>
                      ) : (
                        <ul className="divide-y divide-amber-200/60 max-h-48 overflow-y-auto p-1">
                          {physicalDiff.missingInPhysical.map((item) => (
                            <li
                              key={item.id}
                              className="px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="font-mono font-bold text-slate-900 break-all">
                                {item.resi_number}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-white border border-amber-200 text-[10px] font-bold text-amber-900 shrink-0">
                                {getCourierBadgeLabel(item.detected_courier)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Kolom 2: Ada di fisik, belum di-scan */}
                    <div className="rounded-2xl border border-red-200 bg-red-50/50 overflow-hidden flex flex-col">
                      <div className="px-3.5 py-2.5 bg-red-100/80 border-b border-red-200">
                        <p className="text-xs font-extrabold text-red-950">
                          Ada di fisik, belum di-scan (
                          {physicalDiff.missingInSystem.length})
                        </p>
                        <p className="text-[11px] text-red-800">
                          Paket terlewat scan (Lost Scan)
                        </p>
                      </div>
                      {physicalDiff.missingInSystem.length === 0 ? (
                        <div className="p-4 text-xs text-emerald-700 font-medium text-center">
                          Tidak ada paket fisik yang terlewat scan.
                        </div>
                      ) : (
                        <ul className="divide-y divide-red-200/60 max-h-48 overflow-y-auto p-1">
                          {physicalDiff.missingInSystem.map((resi) => (
                            <li
                              key={resi}
                              className="px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="font-mono font-bold text-red-900 break-all">
                                {resi}
                              </span>
                              {!activeBatch.is_locked && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const added =
                                      await onQuickAddToBatch(resi);
                                    if (added) {
                                      setPhysicalDiff((prev) => {
                                        if (!prev) return null;
                                        return {
                                          ...prev,
                                          matchedCount: prev.matchedCount + 1,
                                          missingInSystem:
                                            prev.missingInSystem.filter(
                                              (r) => r !== resi
                                            ),
                                        };
                                      });
                                    }
                                  }}
                                  className="px-2 py-1 rounded-lg bg-red-600 text-white text-[11px] font-semibold hover:bg-red-700 shrink-0"
                                >
                                  + Scan
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================= TAB 3: IMPORT PDF RESI ================= */}
          {activeTab === "pdf_import" && (
            <div className="space-y-4">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 space-y-1">
                <p>
                  Unggah file PDF label pengiriman (Shopee, J&amp;T, JNT Cargo).
                  Sistem membaca teks PDF langsung di browser menggunakan{" "}
                  <code className="font-mono">pdfjs-dist</code> tanpa mengirim
                  file ke server.
                </p>
                <p className="text-[11px] text-slate-500">
                  Pola terdeteksi: <code className="font-mono">SPX[A-Z0-9]+</code>,{" "}
                  <code className="font-mono">J[A-Z]\d+</code>, dan deretan angka
                  cargo 10-16 digit.
                </p>
              </div>

              {/* Dropzone / File Input */}
              <label className="flex flex-col items-center justify-center border-2 border-dashed border-indigo-300 bg-indigo-50/40 hover:bg-indigo-50/80 rounded-2xl p-6 cursor-pointer transition-colors text-center">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handlePdfFileChange}
                  className="hidden"
                />
                <div className="w-11 h-11 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center mb-2.5">
                  <Upload className="w-5 h-5" />
                </div>
                <p className="text-sm font-bold text-slate-900">
                  {pdfLoading
                    ? "Membaca & Mengekstrak Resi PDF..."
                    : "Pilih File PDF Label Pengiriman"}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {pdfFileName
                    ? `File terakhir: ${pdfFileName}`
                    : "Klik untuk memilih file .pdf dari perangkat Anda"}
                </p>
              </label>

              {pdfError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 font-medium">
                  {pdfError}
                </div>
              )}

              {pdfResult && (
                <div className="space-y-3">
                  {/* Ringkasan Ekstraksi PDF */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-center">
                      <span className="block text-[11px] text-slate-500 font-semibold">
                        Halaman PDF
                      </span>
                      <span className="text-base font-extrabold text-slate-900">
                        {pdfResult.totalPages}
                      </span>
                    </div>
                    <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-2.5 text-center">
                      <span className="block text-[11px] text-indigo-700 font-semibold">
                        Resi di PDF
                      </span>
                      <span className="text-base font-extrabold text-indigo-700">
                        {pdfResult.extractedResis.length}
                      </span>
                    </div>
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-center">
                      <span className="block text-[11px] text-emerald-700 font-semibold">
                        Sudah Di-scan
                      </span>
                      <span className="text-base font-extrabold text-emerald-700">
                        {pdfResult.alreadyScannedCount}
                      </span>
                    </div>
                    <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-center">
                      <span className="block text-[11px] text-red-700 font-semibold">
                        Lost Scan
                      </span>
                      <span className="text-base font-extrabold text-red-700">
                        {pdfResult.lostScanResis.length}
                      </span>
                    </div>
                  </div>

                  {/* Daftar Belum Di-scan (Lost Scan) */}
                  <div className="rounded-2xl border border-slate-200 overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                          Daftar Resi Belum Di-scan (Lost Scan:{" "}
                          {pdfResult.lostScanResis.length})
                        </h3>
                      </div>

                      <button
                        type="button"
                        onClick={handleCopyAllLostResis}
                        disabled={pdfResult.lostScanResis.length === 0}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-45 transition-colors"
                      >
                        {copiedLost ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Tersalin!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Salin Semua Resi</span>
                          </>
                        )}
                      </button>
                    </div>

                    {pdfResult.extractedResis.length === 0 ? (
                      <div className="p-5 text-center text-xs sm:text-sm text-amber-800 bg-amber-50">
                        Tidak ada nomor resi yang cocok ditemukan pada teks PDF
                        ini (pastikan PDF bukan hasil scan gambar murni tanpa
                        teks).
                      </div>
                    ) : pdfResult.lostScanResis.length === 0 ? (
                      <div className="p-5 text-center text-xs sm:text-sm text-emerald-700 bg-emerald-50 font-semibold">
                        Mantap! Seluruh {pdfResult.extractedResis.length} resi
                        dari PDF sudah masuk di batch ini.
                      </div>
                    ) : (
                      <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto bg-white">
                        {pdfResult.lostScanResis.map((resi, index) => (
                          <li
                            key={resi}
                            className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="text-xs font-semibold text-slate-400 w-5">
                                {index + 1}.
                              </span>
                              <span className="font-mono font-bold text-red-700 break-all">
                                {resi}
                              </span>
                            </div>
                            <span className="px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-[10px] font-bold text-red-700 shrink-0">
                              LOST SCAN
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
