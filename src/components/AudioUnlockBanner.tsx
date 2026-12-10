"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Volume2, X } from "lucide-react";
import {
  isAudioUnlocked,
  subscribeAudioUnlock,
  unlockBrowserAudio,
} from "@/lib/audio";

export default function AudioUnlockBanner() {
  const [unlocked, setUnlocked] = useState<boolean>(true);
  const [dismissed, setDismissed] = useState<boolean>(false);
  const [justUnlocked, setJustUnlocked] = useState<boolean>(false);

  useEffect(() => {
    setUnlocked(isAudioUnlocked());
    const unsub = subscribeAudioUnlock((isNowUnlocked) => {
      setUnlocked(isNowUnlocked);
      if (!isNowUnlocked) {
        // Jika iOS Safari menjeda audio setelah kamera aktif, tampilkan lagi banner unlock
        setDismissed(false);
        setJustUnlocked(false);
      }
    });
    return unsub;
  }, []);

  if (dismissed) return null;

  if (justUnlocked && unlocked) {
    return (
      <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm text-emerald-800">
        <div className="flex items-center gap-2 font-semibold">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Audio &amp; Suara Kurir aktif!</span>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="p-1 rounded-lg text-emerald-600 hover:bg-emerald-100"
          aria-label="Tutup notifikasi audio"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  if (unlocked) return null;

  const handleUnlock = () => {
    unlockBrowserAudio(true);
    setJustUnlocked(true);
    setTimeout(() => {
      setDismissed(true);
    }, 3000);
  };

  return (
    <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start sm:items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
          <Volume2 className="w-4 h-4" />
        </div>
        <div className="text-xs sm:text-sm text-amber-950">
          <p className="font-bold">Aktifkan Audio Browser Mobile (iOS / Android)</p>
          <p className="text-amber-800 text-xs">
            Ketuk <strong>Aktifkan Suara</strong> setelah kamera menyala, lalu
            pastikan mode senyap (Silent Switch) HP tidak aktif &amp; volume media naik.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
        <button
          type="button"
          onClick={handleUnlock}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 shadow-sm transition-colors"
        >
          <Volume2 className="w-3.5 h-3.5" />
          <span>Aktifkan Suara</span>
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="p-2 rounded-lg text-amber-700 hover:bg-amber-100"
          aria-label="Abaikan banner audio"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
