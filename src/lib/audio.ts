import { getCourierSpeechLabel } from "@/lib/scanner-utils";
import { getAppSettings } from "@/lib/settings";
import { DetectedCourier } from "@/types/resiscan";

let sharedAudioCtx: AudioContext | null = null;
let audioUnlockedInSession = false;
const unlockListeners = new Set<() => void>();

function notifyUnlockListeners(): void {
  unlockListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // noop
    }
  });
}

export function subscribeAudioUnlock(cb: () => void): () => void {
  unlockListeners.add(cb);
  return () => {
    unlockListeners.delete(cb);
  };
}

export function isAudioUnlocked(): boolean {
  if (typeof window === "undefined") return true;
  if (audioUnlockedInSession && sharedAudioCtx?.state === "running") {
    return true;
  }
  return audioUnlockedInSession && !sharedAudioCtx;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playBeep(type: "success" | "declined"): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    if (type === "success") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(1046.5, now); // C6 crisp beep
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } else {
      // Double low-buzz warning beep for declined/duplicate
      [0, 0.16].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(240, now + offset);
        gain.gain.setValueAtTime(0.18, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.13);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.14);
      });
    }
  } catch {
    // Abaikan jika browser memblokir audio sebelum interaksi
  }
}

export function speakText(text: string): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return;
  }

  try {
    // Wajib cancel antrean suara sebelumnya agar tidak menumpuk saat scan cepat
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "id-ID";
    utterance.rate = 1.08;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Abaikan error speechSynthesis di browser tertentu
  }
}

export function unlockBrowserAudio(withConfirmationSound = false): boolean {
  let unlocked = false;
  const ctx = getAudioContext();
  if (ctx) {
    try {
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.02);
      unlocked = true;
    } catch {
      // noop
    }
  }

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
      const silentUtterance = new SpeechSynthesisUtterance("");
      silentUtterance.volume = 0;
      window.speechSynthesis.speak(silentUtterance);
      unlocked = true;
    } catch {
      // noop
    }
  }

  if (unlocked) {
    audioUnlockedInSession = true;
    notifyUnlockListeners();
    if (withConfirmationSound) {
      const settings = getAppSettings();
      playBeep("success");
      if (settings.voiceMode === "tts") {
        speakText("Audio aktif");
      }
    }
  }

  return unlocked;
}

export function triggerScanFeedbackAudio(
  result:
    | { type: "declined" }
    | { type: "success"; courier: DetectedCourier }
): void {
  const settings = getAppSettings();

  if (settings.voiceMode === "beep") {
    playBeep(result.type === "declined" ? "declined" : "success");
    return;
  }

  // Mode TTS Suara Kurir
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    if (result.type === "declined") {
      playBeep("declined");
      speakText("Declined, sudah discan");
    } else {
      playBeep("success");
      speakText(getCourierSpeechLabel(result.courier));
    }
  } else {
    playBeep(result.type === "declined" ? "declined" : "success");
  }
}
