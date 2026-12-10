import { getCourierSpeechLabel } from "@/lib/scanner-utils";
import { getAppSettings } from "@/lib/settings";
import { DetectedCourier } from "@/types/resiscan";

let sharedAudioCtx: AudioContext | null = null;
let audioUnlockedInSession = false;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let speakTimer: ReturnType<typeof setTimeout> | null = null;
const unlockListeners = new Set<(unlocked: boolean) => void>();

function setPlaybackAudioSession(): void {
  if (typeof navigator === "undefined") return;
  try {
    const nav = navigator as Navigator & {
      audioSession?: { type: string };
    };
    if (nav.audioSession && nav.audioSession.type !== "playback") {
      nav.audioSession.type = "playback";
    }
  } catch {
    // Abaikan di browser yang tidak mendukung navigator.audioSession
  }
}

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

async function ensureAudioContextRunning(): Promise<AudioContext | null> {
  setPlaybackAudioSession();
  const ctx = getAudioContext();
  if (!ctx) return null;

  if ((ctx.state as string) !== "running") {
    try {
      await ctx.resume();
    } catch {
      // iOS Safari bisa menolak resume di luar user gesture jika belum unlock
    }
  }
  return ctx;
}

export async function syncAudioAfterCameraStart(): Promise<void> {
  setPlaybackAudioSession();
  const ctx = await ensureAudioContextRunning();
  if (ctx && ctx.state === "running") {
    audioUnlockedInSession = true;
    notifyUnlockListeners(true);
  } else {
    notifyUnlockListeners(false);
  }
}

export async function playBeep(type: "success" | "declined"): Promise<void> {
  const ctx = await ensureAudioContextRunning();
  if (!ctx || ctx.state !== "running") return;

  try {
    const now = ctx.currentTime;
    if (type === "success") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(1046.5, now); // C6 crisp beep
      gain.gain.setValueAtTime(0.35, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    } else {
      // Double low-buzz warning beep for declined/duplicate
      [0, 0.17].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(240, now + offset);
        gain.gain.setValueAtTime(0.32, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.15);
      });
    }
  } catch {
    // Abaikan jika browser memblokir audio sebelum interaksi
  }
}

function pickIndonesianVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;
  return (
    voices.find((v) => v.lang.toLowerCase().startsWith("id")) ??
    voices.find((v) => v.lang.toLowerCase().startsWith("en")) ??
    null
  );
}

export function speakText(text: string, immediate = false): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return;
  }

  setPlaybackAudioSession();

  try {
    if (speakTimer) {
      clearTimeout(speakTimer);
      speakTimer = null;
    }

    const wasBusy =
      window.speechSynthesis.speaking || window.speechSynthesis.pending;

    // Wajib cancel antrean suara sebelumnya agar tidak menumpuk saat scan cepat
    window.speechSynthesis.cancel();

    const runSpeak = () => {
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "id-ID";
        const voice = pickIndonesianVoice();
        if (voice) utterance.voice = voice;
        utterance.rate = 1.05;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;
        // Simpan referensi di module-level agar tidak di-GC di tengah suara oleh Safari iOS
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

    // Pada iOS WebKit, memanggil speak() tepat setelah cancel() yang masih aktif
    // sering membuat utterance baru ikut terbatalkan; jeda 60ms mengatasi bug tersebut.
    if (wasBusy && !immediate) {
      speakTimer = setTimeout(runSpeak, 60);
    } else {
      runSpeak();
    }
  } catch {
    // Abaikan error speechSynthesis di browser tertentu
  }
}

export function unlockBrowserAudio(withConfirmationSound = false): boolean {
  setPlaybackAudioSession();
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

  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
      // iOS Safari mengabaikan utterance kosong "", gunakan minimal spasi/kata singkat
      if (withConfirmationSound) {
        const settings = getAppSettings();
        if (settings.voiceMode === "tts") {
          speakText("Audio aktif", true);
        }
      } else {
        const warmUp = new SpeechSynthesisUtterance(" ");
        warmUp.lang = "id-ID";
        warmUp.volume = 0.01;
        activeUtterance = warmUp;
        window.speechSynthesis.speak(warmUp);
      }
      unlocked = true;
    } catch {
      // noop
    }
  }

  if (unlocked) {
    audioUnlockedInSession = true;
    notifyUnlockListeners(true);
    if (withConfirmationSound) {
      void playBeep("success");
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
    void playBeep(result.type === "declined" ? "declined" : "success");
    return;
  }

  // Mode TTS Suara Kurir
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    if (result.type === "declined") {
      void playBeep("declined");
      speakText("Declined, sudah discan");
    } else {
      void playBeep("success");
      speakText(getCourierSpeechLabel(result.courier));
    }
  } else {
    void playBeep(result.type === "declined" ? "declined" : "success");
  }
}
