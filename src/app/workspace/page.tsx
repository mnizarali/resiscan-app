"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertOctagon,
  ArrowLeft,
  Box,
  CheckCircle2,
  Clock,
  Download,
  Keyboard,
  Lock,
  ScanBarcode,
  ScanLine,
  ScanSearch,
  Search,
  ShieldCheck,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import AuditLostScanModal from "@/components/AuditLostScanModal";
import CameraScanner, { CameraScanStatus } from "@/components/CameraScanner";
import { triggerScanFeedbackAudio, unlockBrowserAudio } from "@/lib/audio";
import { formatDateTimeID, formatTimeWIB } from "@/lib/batch-utils";
import {
  detectCourierFromResi,
  exportBatchItemsToCSV,
  getCourierBadgeLabel,
  getCourierDisplayName,
  normalizeResi,
} from "@/lib/scanner-utils";
import { getAppSettings } from "@/lib/settings";
import {
  addScannedItem,
  checkDuplicateResi,
  deleteScannedItem,
  getBatchById,
  getDashboardData,
  getScannedItemsByBatch,
  setBatchLocked,
} from "@/lib/storage";
import {
  Batch,
  BatchWithCount,
  DetectedCourier,
  ScanFeedbackState,
  ScannedItem,
} from "@/types/resiscan";

function getCourierBadgeClass(courier: DetectedCourier): string {
  switch (courier) {
    case "SPX":
      return "bg-orange-50 text-orange-700 border-orange-200";
    case "JNT":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "CARGO":
      return "bg-red-50 text-red-700 border-red-200";
  }
}

function WorkspaceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const batchIdParam = searchParams.get("batchId");

  const [selectedBatch, setSelectedBatch] = useState<Batch | null>(null);
  const [recentBatches, setRecentBatches] = useState<BatchWithCount[]>([]);
  const [items, setItems] = useState<ScannedItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [pageError, setPageError] = useState<string | null>(null);

  // USB / Manual Input
  const [manualInput, setManualInput] = useState<string>("");
  const usbInputRef = useRef<HTMLInputElement | null>(null);

  // Processing guard agar scan cepat tidak memproses resi identik secara bersamaan
  const inFlightResiRef = useRef<Set<string>>(new Set());

  // Banner Feedback (Success / Declined / Error)
  const [feedback, setFeedback] = useState<ScanFeedbackState | null>(null);
  const [cameraStatus, setCameraStatus] = useState<CameraScanStatus>("idle");
  const cameraStatusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  useEffect(() => {
    return () => {
      if (cameraStatusTimerRef.current) {
        clearTimeout(cameraStatusTimerRef.current);
      }
    };
  }, []);

  const flashCameraStatus = useCallback((nextStatus: CameraScanStatus) => {
    if (cameraStatusTimerRef.current) {
      clearTimeout(cameraStatusTimerRef.current);
    }
    setCameraStatus(nextStatus);
    if (nextStatus !== "idle") {
      cameraStatusTimerRef.current = setTimeout(() => {
        setCameraStatus("idle");
      }, 2200);
    }
  }, []);

  // Locking, Delete & History Search states
  const [isLocking, setIsLocking] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState<boolean>(false);
  const [historySearchQuery, setHistorySearchQuery] = useState<string>("");
  const [activeSettingsSummary, setActiveSettingsSummary] = useState<{
    voiceMode: string;
    duplicateScope: string;
  }>({ voiceMode: "TTS Kurir", duplicateScope: "Lintas Semua Batch" });

  useEffect(() => {
    const s = getAppSettings();
    setActiveSettingsSummary({
      voiceMode: s.voiceMode === "beep" ? "Beep Cepat" : "TTS Kurir",
      duplicateScope:
        s.duplicateScope === "active_batch"
          ? "Hanya Batch Aktif"
          : "Lintas Semua Batch",
    });
  }, []);

  const loadWorkspace = useCallback(async () => {
    setIsLoading(true);
    setPageError(null);
    try {
      const dashboard = await getDashboardData();
      setRecentBatches(dashboard.batches);

      let targetBatch: Batch | null = null;
      if (batchIdParam) {
        targetBatch = await getBatchById(batchIdParam);
      } else {
        targetBatch =
          dashboard.batches.find((b) => !b.is_locked) ??
          dashboard.batches[0] ??
          null;
      }

      if (targetBatch) {
        setSelectedBatch(targetBatch);
        setHistorySearchQuery("");
        const batchItems = await getScannedItemsByBatch(targetBatch.id);
        setItems(batchItems);
      } else {
        setSelectedBatch(null);
        setItems([]);
      }
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Gagal memuat data batch."
      );
    } finally {
      setIsLoading(false);
    }
  }, [batchIdParam]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  // Statistik per kurir di batch aktif
  const batchBreakdown = useMemo(() => {
    const counts = { total: items.length, spx: 0, jnt: 0, cargo: 0 };
    for (const item of items) {
      if (item.detected_courier === "SPX") counts.spx += 1;
      else if (item.detected_courier === "JNT") counts.jnt += 1;
      else if (item.detected_courier === "CARGO") counts.cargo += 1;
    }
    return counts;
  }, [items]);

  // Filter cepat riwayat scan di batch aktif
  const filteredHistoryItems = useMemo(() => {
    const indexed = items.map((item, idx) => ({
      item,
      sequenceNumber: items.length - idx,
    }));
    const q = historySearchQuery.trim().toLowerCase();
    if (!q) return indexed;

    return indexed.filter(({ item }) => {
      const label = getCourierBadgeLabel(item.detected_courier).toLowerCase();
      return (
        item.resi_number.toLowerCase().includes(q) ||
        item.detected_courier.toLowerCase().includes(q) ||
        label.includes(q)
      );
    });
  }, [historySearchQuery, items]);

  const handleProcessResi = useCallback(
    async (rawCode: string) => {
      if (!selectedBatch) return;

      if (selectedBatch.is_locked) {
        setFeedback({
          status: "error",
          resiNumber: normalizeResi(rawCode),
          message:
            "Batch sudah dikunci (Selesai Pickup). Tidak dapat menambah scan baru.",
          timestamp: Date.now(),
        });
        return;
      }

      const cleanResi = normalizeResi(rawCode);
      if (!cleanResi) return;

      if (inFlightResiRef.current.has(cleanResi)) {
        return;
      }
      inFlightResiRef.current.add(cleanResi);

      try {
        const settings = getAppSettings();

        // 1. Cek duplikat sesuai pengaturan cakupan (Lintas Semua Batch / Hanya Batch Aktif)
        const duplicate = await checkDuplicateResi(
          cleanResi,
          selectedBatch.id,
          settings.duplicateScope
        );

        if (duplicate) {
          triggerScanFeedbackAudio({ type: "declined" });
          flashCameraStatus("failed");
          setFeedback({
            status: "declined",
            resiNumber: cleanResi,
            message: "DECLINED • RESI SUDAH DI-SCAN",
            duplicateInfo: {
              batchTitle: duplicate.batch_title,
              scannedAt: duplicate.item.scanned_at,
              batchId: duplicate.item.batch_id,
            },
            timestamp: Date.now(),
          });
          return;
        }

        // 2. Deteksi kurir otomatis & simpan ke database / LocalStorage
        const detectedCourier = detectCourierFromResi(cleanResi);
        const savedItem = await addScannedItem({
          batchId: selectedBatch.id,
          resiNumber: cleanResi,
          detectedCourier,
        });

        setItems((prev) => [savedItem, ...prev]);
        setRecentBatches((prev) =>
          prev.map((b) =>
            b.id === selectedBatch.id
              ? { ...b, item_count: b.item_count + 1 }
              : b
          )
        );

        triggerScanFeedbackAudio({ type: "success", courier: detectedCourier });
        flashCameraStatus("success");
        setFeedback({
          status: "success",
          resiNumber: savedItem.resi_number,
          detectedCourier,
          message: `BERHASIL • ${getCourierDisplayName(detectedCourier)}`,
          timestamp: Date.now(),
        });
      } catch (err) {
        flashCameraStatus("failed");
        setFeedback({
          status: "error",
          resiNumber: cleanResi,
          message:
            err instanceof Error
              ? err.message
              : "Terjadi kesalahan saat memproses resi.",
          timestamp: Date.now(),
        });
      } finally {
        inFlightResiRef.current.delete(cleanResi);
      }
    },
    [flashCameraStatus, selectedBatch]
  );

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = manualInput;
    if (!raw.trim()) return;
    unlockBrowserAudio();
    setManualInput("");
    await handleProcessResi(raw);
    usbInputRef.current?.focus();
  };

  const handleLockBatch = async () => {
    if (!selectedBatch || selectedBatch.is_locked || isLocking) return;

    const confirmed = window.confirm(
      `Kunci batch "${selectedBatch.title}" sebagai Selesai Pickup? Setelah dikunci, data resi tidak dapat ditambah atau dihapus.`
    );
    if (!confirmed) return;

    setIsLocking(true);
    try {
      const updated = await setBatchLocked(selectedBatch.id, true);
      setSelectedBatch(updated);
      setRecentBatches((prev) =>
        prev.map((b) => (b.id === updated.id ? { ...b, is_locked: true } : b))
      );
      setFeedback({
        status: "success",
        resiNumber: "-",
        message: "Batch berhasil dikunci (Selesai Pickup).",
        timestamp: Date.now(),
      });
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Gagal mengunci batch."
      );
    } finally {
      setIsLocking(false);
    }
  };

  const handleDeleteItem = async (item: ScannedItem) => {
    if (!selectedBatch || selectedBatch.is_locked || deletingId) return;
    setDeletingId(item.id);
    try {
      await deleteScannedItem(item.id);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      setRecentBatches((prev) =>
        prev.map((b) =>
          b.id === selectedBatch.id
            ? { ...b, item_count: Math.max(0, b.item_count - 1) }
            : b
        )
      );
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : "Gagal menghapus item resi."
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCSV = () => {
    if (!selectedBatch) return;
    exportBatchItemsToCSV(selectedBatch.title, items);
  };

  const handleQuickAddToBatch = useCallback(
    async (resiNumber: string): Promise<ScannedItem | null> => {
      if (!selectedBatch || selectedBatch.is_locked) return null;
      const cleanResi = normalizeResi(resiNumber);
      if (!cleanResi) return null;

      const settings = getAppSettings();
      const duplicate = await checkDuplicateResi(
        cleanResi,
        selectedBatch.id,
        settings.duplicateScope
      );
      if (duplicate) {
        triggerScanFeedbackAudio({ type: "declined" });
        throw new Error(
          `Resi ${cleanResi} sudah di-scan di batch "${duplicate.batch_title}".`
        );
      }

      const detectedCourier = detectCourierFromResi(cleanResi);
      const savedItem = await addScannedItem({
        batchId: selectedBatch.id,
        resiNumber: cleanResi,
        detectedCourier,
      });

      setItems((prev) => [savedItem, ...prev]);
      setRecentBatches((prev) =>
        prev.map((b) =>
          b.id === selectedBatch.id
            ? { ...b, item_count: b.item_count + 1 }
            : b
        )
      );
      triggerScanFeedbackAudio({ type: "success", courier: detectedCourier });
      return savedItem;
    },
    [selectedBatch]
  );

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        Memuat Workspace Scan...
      </div>
    );
  }

  if (!selectedBatch) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
          <ScanLine className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Belum Ada Batch Dipilih
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Silakan buat atau pilih batch terlebih dahulu melalui halaman
            Dashboard.
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Bar: Navigasi Kembali & Switch Batch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-indigo-600"
        >
          <ArrowLeft className="w-4 h-4" />
          Daftar Batch
        </Link>

        {recentBatches.length > 1 && (
          <div className="flex items-center gap-2">
            <label
              htmlFor="batch-switcher"
              className="text-xs font-semibold text-slate-500 hidden sm:inline"
            >
              Ganti Batch:
            </label>
            <select
              id="batch-switcher"
              value={selectedBatch.id}
              onChange={(e) =>
                router.push(`/workspace?batchId=${e.target.value}`)
              }
              className="max-w-[240px] sm:max-w-xs px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {recentBatches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.is_locked ? "[Selesai] " : "[Aktif] "}
                  {b.title} ({b.item_count})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {pageError && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-700 font-medium">
          {pageError}
        </div>
      )}

      {/* Header Batch Aktif & Tombol Aksi */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {selectedBatch.is_locked ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                  <Lock className="w-3 h-3" />
                  Selesai Pickup (Terkunci)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3" />
                  Aktif Siap Scan
                </span>
              )}
            </div>

            <h1 className="text-lg sm:text-xl font-bold text-slate-900 break-words">
              {selectedBatch.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>Dibuat pada {formatDateTimeID(selectedBatch.created_at)}</span>
              <span>•</span>
              <Link
                href="/settings"
                className="text-indigo-600 hover:underline font-medium"
              >
                Suara: {activeSettingsSummary.voiceMode} • Cek Duplikat:{" "}
                {activeSettingsSummary.duplicateScope}
              </Link>
            </div>
          </div>

          {/* Tombol Cek Resi / Lost Scan, Export CSV & Selesai Pickup */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsAuditModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs sm:text-sm font-semibold hover:bg-indigo-100 transition-colors"
            >
              <ScanSearch className="w-4 h-4" />
              <span>Cek Resi / Lost Scan</span>
            </button>

            <button
              type="button"
              onClick={handleExportCSV}
              disabled={items.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 disabled:opacity-45 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>

            {!selectedBatch.is_locked && (
              <button
                type="button"
                onClick={handleLockBatch}
                disabled={isLocking}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 shadow-sm transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{isLocking ? "Mengunci..." : "Selesai Pickup"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Ringkasan Hitungan Batch */}
        <div className="grid grid-cols-4 gap-2 pt-3 border-t border-slate-100">
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2 text-center">
            <span className="block text-[11px] font-semibold text-slate-500">
              Total
            </span>
            <span className="text-lg sm:text-xl font-extrabold text-slate-900">
              {batchBreakdown.total}
            </span>
          </div>
          <div className="rounded-xl bg-orange-50/70 border border-orange-200/70 px-3 py-2 text-center">
            <span className="block text-[11px] font-semibold text-orange-700">
              SPX
            </span>
            <span className="text-lg sm:text-xl font-extrabold text-orange-700">
              {batchBreakdown.spx}
            </span>
          </div>
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 px-3 py-2 text-center">
            <span className="block text-[11px] font-semibold text-emerald-700">
              J&amp;T
            </span>
            <span className="text-lg sm:text-xl font-extrabold text-emerald-700">
              {batchBreakdown.jnt}
            </span>
          </div>
          <div className="rounded-xl bg-red-50/70 border border-red-200/70 px-3 py-2 text-center">
            <span className="block text-[11px] font-semibold text-red-700">
              J&amp;T Cargo
            </span>
            <span className="text-lg sm:text-xl font-extrabold text-red-700">
              {batchBreakdown.cargo}
            </span>
          </div>
        </div>
      </section>

      {/* Banner Hasil Scan Terakhir (Wajib Jelas & Mencolok untuk Anti-Lost Scan) */}
      {feedback && (
        <section
          key={feedback.timestamp}
          role="status"
          aria-live="assertive"
          className={`rounded-2xl p-4 sm:p-5 border-2 shadow-sm transition-all ${
            feedback.status === "declined" || feedback.status === "error"
              ? "bg-red-600 text-white border-red-700"
              : "bg-emerald-600 text-white border-emerald-700"
          }`}
        >
          <div className="flex items-start gap-3">
            <div className="shrink-0 mt-0.5">
              {feedback.status === "declined" || feedback.status === "error" ? (
                <AlertOctagon className="w-7 h-7 text-white" />
              ) : (
                <CheckCircle2 className="w-7 h-7" />
              )}
            </div>
            <div className="space-y-1 min-w-0 flex-1">
              <p className="text-sm sm:text-base font-extrabold tracking-wide uppercase">
                {feedback.message}
              </p>
              {feedback.resiNumber !== "-" && (
                <p className="font-mono text-base sm:text-lg font-bold break-all">
                  {feedback.resiNumber}
                </p>
              )}
              {feedback.duplicateInfo && (
                <div className="mt-1.5 pt-1.5 border-t border-red-400/50 text-xs sm:text-sm text-red-50 space-y-0.5">
                  <p>
                    Pernah di-scan di batch:{" "}
                    <strong className="text-white">
                      {feedback.duplicateInfo.batchTitle}
                    </strong>
                  </p>
                  <p>
                    Jam scan sebelumnya:{" "}
                    <strong className="text-white">
                      {formatTimeWIB(feedback.duplicateInfo.scannedAt)} (
                      {formatDateTimeID(feedback.duplicateInfo.scannedAt)})
                    </strong>
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Area Scanner Kamera + Input USB Scanner */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Kolom Kiri: Kamera & USB Scanner */}
        <section className="lg:col-span-6 space-y-4">
          {/* Input USB Scanner / Manual */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-indigo-600" />
                <h2 className="text-sm font-bold text-slate-900">
                  Scanner USB / Input Manual
                </h2>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                <Volume2 className="w-3.5 h-3.5 text-indigo-500" />
                Auto-Suara Kurir
              </span>
            </div>

            <form onSubmit={handleManualSubmit} className="flex gap-2">
              <input
                ref={usbInputRef}
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                disabled={selectedBatch.is_locked}
                placeholder={
                  selectedBatch.is_locked
                    ? "Batch sudah dikunci..."
                    : "Arahkan kursor ke sini lalu tembak scanner USB / ketik resi + Enter..."
                }
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
              />
              <button
                type="submit"
                disabled={selectedBatch.is_locked || !manualInput.trim()}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-45 shrink-0 transition-colors"
              >
                Scan
              </button>
            </form>
            <p className="text-xs text-slate-500">
              Scanner USB otomatis menekan <kbd className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px]">Enter</kbd>{" "}
              dan langsung memvalidasi duplikat + suara kurir.
            </p>
          </div>

          {/* Kamera 1D & 2D + Flashlight */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScanBarcode className="w-4 h-4 text-indigo-600" />
                <h2 className="text-sm font-bold text-slate-900">
                  Kamera Barcode 1D &amp; QR 2D
                </h2>
              </div>
              <span className="text-[11px] font-medium text-slate-500">
                SPX • J&amp;T • J&amp;T Cargo
              </span>
            </div>

            <CameraScanner
              onDetected={handleProcessResi}
              disabled={selectedBatch.is_locked}
              paused={isAuditModalOpen}
              scanStatus={cameraStatus}
            />
          </div>
        </section>

        {/* Kolom Kanan: Daftar Resi Ter-scan di Batch Ini */}
        <section className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Box className="w-4 h-4 text-indigo-600" />
                <h2 className="text-sm font-bold text-slate-900">
                  Riwayat Scan Batch Ini ({items.length})
                </h2>
              </div>
              <span className="text-xs text-slate-500">
                {historySearchQuery.trim()
                  ? `${filteredHistoryItems.length} dari ${items.length} cocok`
                  : "Terbaru di atas"}
              </span>
            </div>

            {items.length > 0 && (
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={historySearchQuery}
                  onChange={(e) => setHistorySearchQuery(e.target.value)}
                  placeholder="Cari resi atau kurir (SPX / J&T / Cargo)..."
                  className="w-full pl-9 pr-9 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
                {historySearchQuery && (
                  <button
                    type="button"
                    onClick={() => setHistorySearchQuery("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                    aria-label="Bersihkan filter riwayat scan"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {items.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 flex-1 flex flex-col items-center justify-center">
              <ScanLine className="w-8 h-8 text-slate-300 mb-2" />
              <p className="font-semibold text-slate-700">
                Belum ada paket di-scan
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Mulai pindai resi menggunakan kamera HP/webcam atau scanner USB
                untuk merekam serah terima.
              </p>
            </div>
          ) : filteredHistoryItems.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 flex-1 flex flex-col items-center justify-center">
              <Search className="w-7 h-7 text-slate-300 mb-2" />
              <p className="font-semibold text-slate-700">
                Tidak ada resi yang cocok
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Pencarian &ldquo;{historySearchQuery.trim()}&rdquo; tidak
                ditemukan di batch ini.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {filteredHistoryItems.map(({ item, sequenceNumber }) => (
                <li
                  key={item.id}
                  className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-slate-400 w-6">
                        #{sequenceNumber}
                      </span>
                      <span className="font-mono font-bold text-sm text-slate-900 break-all">
                        {item.resi_number}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${getCourierBadgeClass(
                          item.detected_courier
                        )}`}
                      >
                        {getCourierBadgeLabel(item.detected_courier)}
                      </span>
                    </div>
                    <div className="pl-8 flex items-center gap-1.5 text-xs text-slate-500">
                      <Clock className="w-3 h-3 text-slate-400" />
                      <span>{formatTimeWIB(item.scanned_at)}</span>
                    </div>
                  </div>

                  {!selectedBatch.is_locked && (
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item)}
                      disabled={deletingId === item.id}
                      title="Hapus resi ini"
                      className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-40 transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Modal Phase 3: Cek Resi & Audit Lost Scan (3 Mode Lengkap) */}
      <AuditLostScanModal
        isOpen={isAuditModalOpen}
        onClose={() => setIsAuditModalOpen(false)}
        activeBatch={selectedBatch}
        systemItems={items}
        onQuickAddToBatch={handleQuickAddToBatch}
      />
    </div>
  );
}

export default function WorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Memuat halaman Workspace...
        </div>
      }
    >
      <WorkspaceContent />
    </Suspense>
  );
}
