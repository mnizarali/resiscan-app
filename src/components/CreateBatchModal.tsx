"use client";

import React, { useEffect, useState } from "react";
import { Clock, PackagePlus, RotateCcw, Truck, X } from "lucide-react";
import {
  generateAutoBatchTitle,
  getTimeShift,
  updateCourierInBatchTitle,
} from "@/lib/batch-utils";
import { createBatch } from "@/lib/storage";
import { Batch, CourierFilter } from "@/types/resiscan";

interface CreateBatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (newBatch: Batch) => void;
}

const COURIER_OPTIONS: { value: CourierFilter; label: string }[] = [
  { value: "SPX", label: "SPX (Shopee Express)" },
  { value: "JNT", label: "JNT (J&T Express / Cargo)" },
  { value: "Lainnya", label: "Lainnya" },
];

export default function CreateBatchModal({
  isOpen,
  onClose,
  onCreated,
}: CreateBatchModalProps) {
  const [courier, setCourier] = useState<CourierFilter>("SPX");
  const [title, setTitle] = useState<string>("");
  const [isManuallyEdited, setIsManuallyEdited] = useState<boolean>(false);
  const [referenceDate, setReferenceDate] = useState<Date>(new Date());
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const now = new Date();
      const defaultCourier: CourierFilter = "SPX";
      setReferenceDate(now);
      setCourier(defaultCourier);
      setTitle(generateAutoBatchTitle(defaultCourier, now));
      setIsManuallyEdited(false);
      setErrorMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCourierChange = (newCourier: CourierFilter) => {
    setCourier(newCourier);
    const now = new Date();
    setReferenceDate(now);
    if (!isManuallyEdited) {
      setTitle(generateAutoBatchTitle(newCourier, now));
    } else {
      setTitle((prev) => updateCourierInBatchTitle(prev, newCourier, now));
    }
  };

  const handleResetAutoTitle = () => {
    const now = new Date();
    setReferenceDate(now);
    setTitle(generateAutoBatchTitle(courier, now));
    setIsManuallyEdited(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg("Judul batch wajib diisi.");
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const created = await createBatch({
        title: title.trim(),
        courier_filter: courier,
      });
      onCreated(created);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal membuat batch baru."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentShift = getTimeShift(referenceDate);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-batch-title"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-2xl shadow-xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header Modal */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <PackagePlus className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="create-batch-title"
                className="text-base font-bold text-slate-900"
              >
                Tambah Batch Serah Terima Baru
              </h2>
              <p className="text-xs text-slate-500">
                Judul otomatis menyesuaikan waktu perangkat ({currentShift})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Tutup modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 font-medium">
              {errorMsg}
            </div>
          )}

          {/* Dropdown Pilih Kurir */}
          <div>
            <label
              htmlFor="batch-courier"
              className="block text-sm font-semibold text-slate-700 mb-1.5"
            >
              Pilih Kurir
            </label>
            <div className="relative">
              <Truck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="batch-courier"
                value={courier}
                onChange={(e) =>
                  handleCourierChange(e.target.value as CourierFilter)
                }
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              >
                {COURIER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.value} — {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Input Judul Batch Otomatis & Bisa Diedit */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="batch-title"
                className="block text-sm font-semibold text-slate-700"
              >
                Judul Batch
              </label>
              <button
                type="button"
                onClick={handleResetAutoTitle}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Otomatis
              </button>
            </div>
            <input
              id="batch-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setIsManuallyEdited(true);
              }}
              placeholder="Hari, dd/mm/yyyy, SHIFT, KURIR"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              required
            />
            <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                Format waktu: Pagi (05-10), Siang (11-14), Sore (15-17), Malam
                (18-04). Bisa diedit manual.
              </span>
            </p>
          </div>

          {/* Tombol Aksi */}
          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-60 shadow-sm transition-colors"
            >
              {isSubmitting ? "Menyimpan..." : "Buat Batch"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
