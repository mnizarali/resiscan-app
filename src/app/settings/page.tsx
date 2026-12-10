"use client";

import React, { useEffect, useState } from "react";
import {
  BellRing,
  CheckCircle2,
  Database,
  HardDrive,
  Layers,
  ShieldAlert,
  Volume2,
  Waves,
} from "lucide-react";
import AudioUnlockBanner from "@/components/AudioUnlockBanner";
import {
  playBeep,
  speakText,
  unlockBrowserAudio,
} from "@/lib/audio";
import {
  DEFAULT_SETTINGS,
  getAppSettings,
  saveAppSettings,
} from "@/lib/settings";
import { getStorageMode } from "@/lib/storage";
import { AppSettings, DuplicateScope, VoiceMode } from "@/types/resiscan";

export default function SettingsPage() {
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("local");
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [audioStatusMsg, setAudioStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setStorageMode(getStorageMode());
    setSettings(getAppSettings());
  }, []);

  const updateSettings = (partial: Partial<AppSettings>, label: string) => {
    const next: AppSettings = { ...settings, ...partial };
    setSettings(next);
    saveAppSettings(next);
    setSavedNotice(`Pengaturan "${label}" tersimpan otomatis.`);
    setTimeout(() => {
      setSavedNotice(null);
    }, 2500);
  };

  const handleVoiceModeChange = (voiceMode: VoiceMode) => {
    unlockBrowserAudio(false);
    updateSettings(
      { voiceMode },
      voiceMode === "tts" ? "Suara Kurir (TTS)" : "Beep Cepat"
    );
  };

  const handleDuplicateScopeChange = (duplicateScope: DuplicateScope) => {
    updateSettings(
      { duplicateScope },
      duplicateScope === "all" ? "Lintas Semua Batch" : "Hanya Batch Aktif"
    );
  };

  const handleTestAudio = (modeToTest: "success" | "declined") => {
    unlockBrowserAudio(false);
    if (settings.voiceMode === "beep") {
      playBeep(modeToTest);
      setAudioStatusMsg(
        modeToTest === "success"
          ? "Memutar Beep Sukses (Web Audio API oscillator)."
          : "Memutar Beep Te-tot Peringatan Duplikat."
      );
    } else {
      playBeep(modeToTest);
      speakText(
        modeToTest === "success"
          ? "Es pe eks, Je en te, Je en te kargo"
          : "Sudah di sken",
        modeToTest === "declined" ? 260 : 90
      );
      setAudioStatusMsg(
        modeToTest === "success"
          ? "Memutar tes suara TTS Kurir."
          : "Memutar tes bunyi Te-tot + TTS Sudah di sken."
      );
    }
  };

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">
            Pengaturan Aplikasi
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Preferensi tersimpan otomatis di browser (LocalStorage)
          </p>
        </div>

        {savedNotice && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {savedNotice}
          </span>
        )}
      </div>

      {/* Audio Unlock Helper Banner */}
      <AudioUnlockBanner />

      {/* 1. Mode Suara */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Volume2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Mode Suara Feedback Scan
              </h2>
              <p className="text-xs text-slate-500">
                Pilih respon audio saat resi berhasil dipindai atau terdeteksi
                duplikat
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Opsi 1: Suara Kurir (TTS) */}
          <button
            type="button"
            onClick={() => handleVoiceModeChange("tts")}
            className={`text-left p-4 rounded-xl border-2 transition-all ${
              settings.voiceMode === "tts"
                ? "border-indigo-600 bg-indigo-50/60 shadow-sm"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <BellRing className="w-4 h-4 text-indigo-600" />
                Suara Kurir (TTS)
              </span>
              {settings.voiceMode === "tts" && (
                <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                  Aktif
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Mengucapkan nama kurir otomatis (<em>&ldquo;Es pe eks&rdquo;</em>,{" "}
              <em>&ldquo;Je en te&rdquo;</em>, <em>&ldquo;Je en te kargo&rdquo;</em>) atau bunyi
              te-tot + <em>&ldquo;Sudah di sken&rdquo;</em> via Web Speech API.
            </p>
          </button>

          {/* Opsi 2: Beep Cepat */}
          <button
            type="button"
            onClick={() => handleVoiceModeChange("beep")}
            className={`text-left p-4 rounded-xl border-2 transition-all ${
              settings.voiceMode === "beep"
                ? "border-indigo-600 bg-indigo-50/60 shadow-sm"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Waves className="w-4 h-4 text-indigo-600" />
                Beep Cepat (Oscillator)
              </span>
              {settings.voiceMode === "beep" && (
                <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                  Aktif
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Menggunakan nada beep instan Web Audio API tanpa file audio
              eksternal. Cocok untuk scan sangat cepat atau area bising.
            </p>
          </button>
        </div>

        {/* Tombol Tes Suara & Unlock Audio */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleTestAudio("success")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Tes Suara Sukses</span>
            </button>

            <button
              type="button"
              onClick={() => handleTestAudio("declined")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100 transition-colors"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Tes Suara Declined</span>
            </button>
          </div>

          {audioStatusMsg && (
            <span className="text-xs text-indigo-600 font-medium">
              {audioStatusMsg}
            </span>
          )}
        </div>
      </section>

      {/* 2. Cakupan Cek Duplikat */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Cakupan Cek Duplikat Resi
            </h2>
            <p className="text-xs text-slate-500">
              Menentukan lingkup validasi anti-duplikat saat memindai resi baru
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Opsi 1: Lintas Semua Batch (Default) */}
          <button
            type="button"
            onClick={() => handleDuplicateScopeChange("all")}
            className={`text-left p-4 rounded-xl border-2 transition-all ${
              settings.duplicateScope === "all"
                ? "border-indigo-600 bg-indigo-50/60 shadow-sm"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-sm font-bold text-slate-900">
                Lintas Semua Batch (Default)
              </span>
              {settings.duplicateScope === "all" && (
                <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                  Aktif
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Menolak resi jika pernah di-scan di batch sebelumnya maupun batch
              hari lain. Paling aman untuk mencegah salah kirim ulang.
            </p>
          </button>

          {/* Opsi 2: Hanya Batch Aktif */}
          <button
            type="button"
            onClick={() => handleDuplicateScopeChange("active_batch")}
            className={`text-left p-4 rounded-xl border-2 transition-all ${
              settings.duplicateScope === "active_batch"
                ? "border-indigo-600 bg-indigo-50/60 shadow-sm"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-sm font-bold text-slate-900">
                Hanya Batch Aktif
              </span>
              {settings.duplicateScope === "active_batch" && (
                <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                  Aktif
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Hanya mengecek duplikat pada batch yang sedang dibuka. Berguna jika
              ada paket retur/kirim ulang di batch berbeda.
            </p>
          </button>
        </div>
      </section>

      {/* 3. Status Penyimpanan Data */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
          Status Penyimpanan Data
        </h2>

        {storageMode === "supabase" ? (
          <div className="flex items-start gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-200">
            <Database className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-emerald-900">
                Terhubung ke Supabase Cloud (Real-time Sync)
              </p>
              <p className="text-xs text-emerald-800 mt-0.5">
                Data batch dan resi tersimpan di PostgreSQL Supabase melalui
                konfigurasi environment aplikasi.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200">
            <HardDrive className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-amber-900">
                Mode Fallback LocalStorage Aktif
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                Variabel <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
                dan <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
                belum diisi di <code className="font-mono">.env.local</code>. Semua
                data otomatis disimpan di browser ini agar aplikasi langsung
                dapat digunakan dan dites.
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
