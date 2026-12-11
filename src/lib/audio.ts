import { getCourierSpeechLabel } from "@/lib/scanner-utils";
import { getAppSettings } from "@/lib/settings";
import { DetectedCourier } from "@/types/resiscan";

let sharedAudioCtx: AudioContext | null = null;
let audioUnlockedInSession = false;
let ttsUnlockedInSession = false;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let speakTimer: ReturnType<typeof setTimeout> | null = null;
let cachedIdVoice: SpeechSynthesisVoice | null | undefined = undefined;
let voicesListenerAttached = false;
const unlockListeners = new Set<(unlocked: boolean) => void>();

function notifyUnlockListeners(unlocked: boolean): void {
  unlockListeners.forEach((cb) => {
    try {
      cb(unlocked);
    } catch {
      // noop
    }
  });
}

export function subscribeAudioUnlock(
  cb: (unlocked: boolean) => void
): () => void {
  unlockListeners.add(cb);
  return () => {
    unlockListeners.delete(cb);
  };
}

export function isAudioUnlocked(): boolean {
  if (typeof window === "undefined") return true;
  if (sharedAudioCtx) {
    return audioUnlockedInSession && sharedAudioCtx.state === "running";
  }
  return audioUnlockedInSession;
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
    sharedAudioCtx.onstatechange = () => {
      if (!sharedAudioCtx) return;
      if (sharedAudioCtx.state === "running") {
        audioUnlockedInSession = true;
        notifyUnlockListeners(true);
      } else {
        notifyUnlockListeners(false);
      }
    };
  }
  return sharedAudioCtx;
}

export function syncAudioAfterCameraStart(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if ((ctx.state as string) !== "running") {
    ctx.resume().catch(() => {});
  }
  if (ctx.state === "running") {
    audioUnlockedInSession = true;
    notifyUnlockListeners(true);
  }
}

export function playBeep(type: "success" | "declined"): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  if ((ctx.state as string) === "suspended") {
    ctx.resume().catch(() => {});
  }
  if (ctx.state !== "running") return;

  try {
    const now = ctx.currentTime;
    if (type === "success") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(1046.5, now); // C6 crisp beep
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } else {
      // Nada "Te-tot" menurun khas error/duplikat
      const tones = [
        { offset: 0, freq: 270, duration: 0.11 },
        { offset: 0.13, freq: 195, duration: 0.17 },
      ];
      for (const tone of tones) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(tone.freq, now + tone.offset);
        gain.gain.setValueAtTime(0.28, now + tone.offset);
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          now + tone.offset + tone.duration
        );
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + tone.offset);
        osc.stop(now + tone.offset + tone.duration + 0.01);
      }
    }
  } catch {
    // Abaikan jika browser memblokir audio sebelum interaksi
  }
}

function resolveIndonesianVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return null;
  }
  try {
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) {
      return null;
    }
    return voices.find((v) => v.lang.toLowerCase().startsWith("id")) ?? null;
  } catch {
    return null;
  }
}

function pickIndonesianVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return null;
  }
  if (!voicesListenerAttached) {
    voicesListenerAttached = true;
    try {
      window.speechSynthesis.onvoiceschanged = () => {
        cachedIdVoice = resolveIndonesianVoice();
      };
    } catch {
      // noop
    }
  }
  if (cachedIdVoice !== undefined) {
    return cachedIdVoice;
  }
  const found = resolveIndonesianVoice();
  if (found) {
    cachedIdVoice = found;
  }
  return found;
}

export function speakText(text: string, delayMs = 0): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return;
  }

  try {
    if (speakTimer) {
      clearTimeout(speakTimer);
      speakTimer = null;
    }

    const isBusy =
      window.speechSynthesis.speaking || window.speechSynthesis.pending;

    if (isBusy) {
      window.speechSynthesis.cancel();
    }

    const runSpeak = () => {
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "id-ID";
        const voice = pickIndonesianVoice();
        if (voice) utterance.voice = voice;
        utterance.rate = 1.05;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;
        activeUtterance = utterance;
        utterance.onend = () => {
          if (activeUtterance === utterance) activeUtterance = null;
        };
        utterance.onerror = () => {
          if (activeUtterance === utterance) activeUtterance = null;
        };
        window.speechSynthesis.speak(utterance);
      } catch {
        // noop
      }
    };

    const effectiveDelay = isBusy ? Math.max(delayMs, 70) : delayMs;
    if (effectiveDelay > 0) {
      speakTimer = setTimeout(runSpeak, effectiveDelay);
    } else {
      runSpeak();
    }
  } catch {
    // Abaikan error speechSynthesis di browser tertentu
  }
}

export function unlockBrowserAudio(withConfirmationSound = false): boolean {
  let unlocked = false;

  const ctx = getAudioContext();
  if (ctx) {
    try {
      if ((ctx.state as string) !== "running") {
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.03);
      unlocked = true;
    } catch {
      // noop
    }
  }

  // Penting untuk Chrome Android & iOS Safari:
  // speechSynthesis WAJIB dipanggil sinkron di dalam klik/sentuhan user pertama
  // dengan kata nyata (bukan string kosong) agar TTS terbuka untuk seluruh sesi.
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    const settings = getAppSettings();
    if (settings.voiceMode === "tts") {
      if (withConfirmationSound || !ttsUnlockedInSession) {
        speakText(withConfirmationSound ? "Audio aktif" : "Siap", 0);
        ttsUnlockedInSession = true;
      }
    }
    unlocked = true;
  }

  if (unlocked) {
    audioUnlockedInSession = true;
    notifyUnlockListeners(true);
    if (withConfirmationSound) {
      playBeep("success");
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
      // Putar bunyi "Te-tot" terlebih dahulu, lalu ucapkan "Sudah di sken"
      playBeep("declined");
      speakText("Sudah di sken", 250);
    } else {
      playBeep("success");
      speakText(getCourierSpeechLabel(result.courier), 0);
    }
  } else {
    playBeep(result.type === "declined" ? "declined" : "success");
  }
}
