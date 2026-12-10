"use client";

import React, { useEffect, useState } from "react";
import { CalendarDays, PackagePlus, RotateCcw, X } from "lucide-react";
import { generateAutoBatchTitle } from "@/lib/batch-utils";
import { createBatch } from "@/lib/storage";
import { Batch } from "@/types/resiscan";

interface CreateBatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (newBatch: Batch) => void;
}

export default function CreateBatchModal({
  isOpen,
  onClose,
  onCreated,
}: CreateBatchModalProps) {
  const [title, setTitle] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTitle(generateAutoBatchTitle(new Date()));
      setErrorMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleResetAutoTitle = () => {
    setTitle(generateAutoBatchTitle(new Date()));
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
        courier_filter: "SEMUA",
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
                1 batch untuk semua kurir (SPX, J&amp;T, &amp; J&amp;T Cargo)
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
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Hari, dd/mm/yyyy"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              required
            />
            <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
              <CalendarDays className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                Format otomatis: Hari, dd/mm/yyyy. Bisa langsung diedit manual
                bila diperlukan.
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
