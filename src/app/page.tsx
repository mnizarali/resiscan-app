"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Box,
  CheckCircle2,
  ChevronRight,
  Clock,
  Container,
  FolderOpen,
  Lock,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Truck,
  X,
} from "lucide-react";
import CreateBatchModal from "@/components/CreateBatchModal";
import { formatDateTimeID, formatTimeWIB } from "@/lib/batch-utils";
import { getDashboardData, searchResiGlobal } from "@/lib/storage";
import {
  Batch,
  BatchWithCount,
  CourierFilter,
  DailyStats,
  DetectedCourier,
  ResiSearchResult,
} from "@/types/resiscan";

function getCourierBadgeClass(courier: CourierFilter | DetectedCourier): string {
  switch (courier) {
    case "SPX":
      return "bg-orange-50 text-orange-700 border-orange-200";
    case "JNT":
      return "bg-rose-50 text-rose-700 border-rose-200";
    case "CARGO":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export default function DashboardPage() {
  const [batches, setBatches] = useState<BatchWithCount[]>([]);
  const [todayStats, setTodayStats] = useState<DailyStats>({
    total: 0,
    spx: 0,
    jnt: 0,
    cargo: 0,
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modal Tambah Batch Baru
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);

  // Global Search Bar State
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchResults, setSearchResults] = useState<ResiSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState<boolean>(false);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const data = await getDashboardData();
      setBatches(data.batches);
      setTodayStats(data.todayStats);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal memuat data dashboard."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Debounced Global Search
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setHasSearched(false);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const results = await searchResiGlobal(trimmed);
        setSearchResults(results);
        setHasSearched(true);
      } catch {
        setSearchResults([]);
        setHasSearched(true);
      } finally {
        setIsSearching(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleBatchCreated = (newBatch: Batch) => {
    setBatches((prev) => [{ ...newBatch, item_count: 0 }, ...prev]);
  };

  return (
    <div className="space-y-6">
      {/* 1. Global Search Bar (Paling Atas) */}
      <section aria-label="Pencarian Resi Global" className="space-y-2.5">
        <div className="relative">
          <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nomor resi di seluruh riwayat batch (contoh: SPXID048..., JX192...)..."
            className="w-full pl-11 pr-11 py-3.5 rounded-2xl bg-white border border-slate-200 shadow-sm text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-shadow"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              aria-label="Bersihkan pencarian"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Panel Hasil Pencarian Global */}
        {searchQuery.trim() !== "" && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600">
                Hasil Pencarian Lintas Batch &ldquo;{searchQuery.trim()}&rdquo;
              </span>
              {isSearching ? (
                <span className="text-xs text-indigo-600 font-medium">
                  Mencari...
                </span>
              ) : (
                <span className="text-xs text-slate-500">
                  {searchResults.length} ditemukan
                </span>
              )}
            </div>

            {!isSearching && hasSearched && searchResults.length === 0 ? (
              <div className="p-5 text-center text-sm text-slate-500">
                Nomor resi{" "}
                <span className="font-mono font-semibold text-slate-800">
                  {searchQuery.trim()}
                </span>{" "}
                belum ditemukan di riwayat batch manapun.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {searchResults.map((res) => (
                  <li key={res.item.id}>
                    <Link
                      href={`/workspace?batchId=${res.item.batch_id}`}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-indigo-50/40 transition-colors"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-sm text-slate-900">
                            {res.item.resi_number}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${getCourierBadgeClass(
                              res.item.detected_courier
                            )}`}
                          >
                            {res.item.detected_courier}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 font-medium">
                          Batch:{" "}
                          <span className="text-slate-900 font-semibold">
                            {res.batch_title}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
                        <span className="inline-flex items-center gap-1 bg-slate-100 px-2.5 py-1 rounded-lg font-medium text-slate-700">
                          <Clock className="w-3.5 h-3.5 text-indigo-600" />
                          Jam Scan: {formatTimeWIB(res.item.scanned_at)} (
                          {formatDateTimeID(res.item.scanned_at)})
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-400 hidden sm:block" />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-700 font-medium">
          {errorMsg}
        </div>
      )}

      {/* 2. Kartu Ringkasan Hari Ini */}
      <section aria-labelledby="daily-summary-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h1
              id="daily-summary-heading"
              className="text-lg sm:text-xl font-bold text-slate-900"
            >
              Ringkasan Hari Ini
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Statistik paket ter-scan berdasarkan waktu hari ini
            </p>
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`}
            />
            Segarkan
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {/* Kartu 1: Total Ter-scan */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-semibold text-slate-500">
                Total Ter-scan
              </span>
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Package className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                {todayStats.total}
              </span>
              <span className="ml-1.5 text-xs text-slate-500 font-medium">
                paket
              </span>
            </div>
          </div>

          {/* Kartu 2: SPX (Shopee) */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-semibold text-slate-500">
                SPX (Shopee)
              </span>
              <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
                <ShoppingBag className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl sm:text-3xl font-extrabold text-orange-600">
                {todayStats.spx}
              </span>
              <span className="ml-1.5 text-xs text-slate-500 font-medium">
                paket
              </span>
            </div>
          </div>

          {/* Kartu 3: J&T (JX/JY) */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-semibold text-slate-500">
                J&amp;T (JX/JY)
              </span>
              <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                <Truck className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl sm:text-3xl font-extrabold text-rose-600">
                {todayStats.jnt}
              </span>
              <span className="ml-1.5 text-xs text-slate-500 font-medium">
                paket
              </span>
            </div>
          </div>

          {/* Kartu 4: JNT Cargo */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-semibold text-slate-500">
                JNT Cargo
              </span>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Container className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl sm:text-3xl font-extrabold text-emerald-600">
                {todayStats.cargo}
              </span>
              <span className="ml-1.5 text-xs text-slate-500 font-medium">
                paket
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Daftar Batch & Tombol + Batch Baru */}
      <section aria-labelledby="batch-list-heading" className="space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2
              id="batch-list-heading"
              className="text-lg sm:text-xl font-bold text-slate-900"
            >
              Daftar Batch Serah Terima
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Diurutkan dari batch paling baru di atas
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsCreateModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 shadow-sm transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>+ Batch Baru</span>
          </button>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((skeleton) => (
              <div
                key={skeleton}
                className="h-24 rounded-2xl bg-white border border-slate-200 p-4 animate-pulse"
              >
                <div className="h-4 w-2/3 bg-slate-200 rounded mb-3" />
                <div className="h-3 w-1/3 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : batches.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 sm:p-10 text-center">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-3">
              <FolderOpen className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">
              Belum Ada Batch Serah Terima
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto mt-1 mb-5">
              Buat batch baru sebelum mulai memindai resi paket agar setiap sesi
              serah terima kurir tercatat rapi.
            </p>
            <button
              type="button"
              onClick={() => setIsCreateModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 shadow-sm transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>+ Batch Baru</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {batches.map((batch) => (
              <Link
                key={batch.id}
                href={`/workspace?batchId=${batch.id}`}
                className="group block bg-white rounded-2xl border border-slate-200 hover:border-indigo-300 hover:shadow-sm p-4 transition-all"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-xs font-bold border ${getCourierBadgeClass(
                          batch.courier_filter
                        )}`}
                      >
                        {batch.courier_filter}
                      </span>

                      {batch.is_locked ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                          <Lock className="w-3 h-3" />
                          Selesai Pickup
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          Aktif
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-indigo-700 transition-colors truncate">
                      {batch.title}
                    </h3>

                    <p className="text-xs text-slate-500">
                      Dibuat: {formatDateTimeID(batch.created_at)}
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80">
                      <Box className="w-4 h-4 text-indigo-600" />
                      <span className="text-sm font-bold text-slate-900">
                        {batch.item_count}
                      </span>
                      <span className="text-xs font-medium text-slate-500">
                        Paket
                      </span>
                    </div>

                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 group-hover:translate-x-0.5 transition-transform">
                      Buka Scan
                      <ChevronRight className="w-4 h-4" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Modal Tambah Batch Baru */}
      <CreateBatchModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onCreated={handleBatchCreated}
      />
    </div>
  );
}
