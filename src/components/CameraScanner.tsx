"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  RefreshCw,
  Video,
} from "lucide-react";
import { syncAudioAfterCameraStart, unlockBrowserAudio } from "@/lib/audio";

interface CameraDevice {
  id: string;
  label: string;
}

export type CameraScanStatus = "idle" | "success" | "failed";

interface CameraScannerProps {
  onDetected: (decodedText: string) => void;
  disabled?: boolean;
  paused?: boolean;
  autoStart?: boolean;
  compact?: boolean;
  scanStatus?: CameraScanStatus;
}

type Html5QrcodeInstance = import("html5-qrcode").Html5Qrcode;

export default function CameraScanner({
  onDetected,
  disabled = false,
  paused = false,
  autoStart = false,
  compact = false,
  scanStatus = "idle",
}: CameraScannerProps) {
  const rawId = useId();
  const containerId = `resiscan-cam-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const scannerRef = useRef<Html5QrcodeInstance | null>(null);
  const onDetectedRef = useRef(onDetected);
  const lastScanRef = useRef<{ code: string; time: number; anyTime: number }>({
    code: "",
    time: 0,
    anyTime: 0,
  });
  const isMountedRef = useRef(true);

  const [isScanning, setIsScanning] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  const stopScanner = useCallback(async () => {
    const instance = scannerRef.current;
    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      // Abaikan error saat cleanup kamera
    } finally {
      scannerRef.current = null;
      if (isMountedRef.current) {
        setIsScanning(false);
        setTorchOn(false);
        setTorchSupported(false);
      }
    }
  }, []);

  const checkTorchSupport = useCallback((instance: Html5QrcodeInstance) => {
    try {
      const capabilities = instance.getRunningTrackCameraCapabilities();
      const torchFeature = capabilities.torchFeature();
      const supported = torchFeature.isSupported();
      if (isMountedRef.current) {
        setTorchSupported(supported);
      }
    } catch {
      if (isMountedRef.current) {
        setTorchSupported(false);
      }
    }
  }, []);

  const startScanner = useCallback(
    async (explicitCameraId?: string) => {
      if (disabled || paused || isStarting) return;
      unlockBrowserAudio();
      setIsStarting(true);
      setCameraError(null);

      try {
        await stopScanner();
        const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import(
          "html5-qrcode"
        );

        if (!isMountedRef.current) return;

        // Deteksi daftar kamera untuk switcher
        let deviceIdToUse = explicitCameraId || selectedCameraId;
        try {
          const devices = await Html5Qrcode.getCameras();
          if (isMountedRef.current && devices.length > 0) {
            setCameras(
              devices.map((d, index) => ({
                id: d.id,
                label: d.label || `Kamera ${index + 1}`,
              }))
            );
            if (!deviceIdToUse) {
              // Prioritaskan kamera belakang jika ada label back/rear/environment
              const rearCam = devices.find((d) =>
                /back|rear|environment/i.test(d.label)
              );
              if (rearCam) {
                deviceIdToUse = rearCam.id;
                setSelectedCameraId(rearCam.id);
              }
            }
          }
        } catch {
          // Fallback menggunakan facingMode environment
        }

        // Batasi ke format barcode resi pengiriman agar decoding ringan & tidak hang di HP
        const formatsToSupport = [
          Html5QrcodeSupportedFormats.CODE_128,
          Html5QrcodeSupportedFormats.CODE_39,
          Html5QrcodeSupportedFormats.ITF,
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.QR_CODE,
        ];

        const instance = new Html5Qrcode(containerId, {
          formatsToSupport,
          verbose: false,
        });
        scannerRef.current = instance;

        const cameraConfig: string | MediaTrackConstraints = deviceIdToUse
          ? { deviceId: { exact: deviceIdToUse } }
          : { facingMode: "environment" };

        await instance.start(
          cameraConfig,
          {
            fps: 8,
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const width = Math.min(
                Math.floor(viewfinderWidth * 0.84),
                360
              );
              const height = Math.min(
                Math.floor(viewfinderHeight * 0.52),
                200
              );
              return {
                width: Math.max(width, 180),
                height: Math.max(height, 110),
              };
            },
            aspectRatio: compact ? 1.5 : 1.333334,
            videoConstraints: deviceIdToUse
              ? {
                  deviceId: { exact: deviceIdToUse },
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                }
              : {
                  facingMode: "environment",
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                },
          },
          (decodedText) => {
            const now = Date.now();
            const normalized = decodedText.trim().toUpperCase();
            if (!normalized) return;

            // Jeda minimal 550ms antar semua scan agar main thread mobile tidak padat
            if (now - lastScanRef.current.anyTime < 550) {
              return;
            }

            // Cegah pembacaan berulang pada barcode yang sama dalam 2.5 detik
            if (
              lastScanRef.current.code === normalized &&
              now - lastScanRef.current.time < 2500
            ) {
              return;
            }
            lastScanRef.current = { code: normalized, time: now, anyTime: now };

            // Jalankan di macrotask terpisah agar loop frame kamera html5-qrcode tidak terblokir
            setTimeout(() => {
              if (isMountedRef.current) {
                onDetectedRef.current(decodedText);
              }
            }, 0);
          },
          () => {
            // Abaikan frame tanpa barcode
          }
        );

        if (!isMountedRef.current) {
          await stopScanner();
          return;
        }

        setIsScanning(true);
        checkTorchSupport(instance);
        // Sinkronkan status AudioContext setelah kamera aktif tanpa blocking
        syncAudioAfterCameraStart();
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Tidak dapat mengakses kamera perangkat.";
        if (isMountedRef.current) {
          setCameraError(
            msg.includes("Permission") || msg.includes("NotAllowed")
              ? "Izin kamera ditolak. Harap izinkan akses kamera pada browser dan pastikan menggunakan koneksi HTTPS / localhost."
              : `Gagal membuka kamera: ${msg}`
          );
          setIsScanning(false);
        }
      } finally {
        if (isMountedRef.current) {
          setIsStarting(false);
        }
      }
    },
    [
      checkTorchSupport,
      compact,
      containerId,
      disabled,
      paused,
      isStarting,
      selectedCameraId,
      stopScanner,
    ]
  );

  const toggleTorch = async () => {
    const instance = scannerRef.current;
    if (!instance || !isScanning || !torchSupported) return;

    const nextTorch = !torchOn;
    try {
      const capabilities = instance.getRunningTrackCameraCapabilities();
      const torchFeature = capabilities.torchFeature();
      await torchFeature.apply(nextTorch);
      setTorchOn(nextTorch);
    } catch {
      try {
        await instance.applyVideoConstraints({
          // @ts-expect-error torch constraint didukung Chrome Android MediaTrackConstraints
          advanced: [{ torch: nextTorch }],
        });
        setTorchOn(nextTorch);
      } catch {
        setCameraError("Perangkat ini tidak mendukung kontrol senter browser.");
        setTorchSupported(false);
      }
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    if (autoStart && !disabled) {
      startScanner();
    }
    return () => {
      isMountedRef.current = false;
      stopScanner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if ((disabled || paused) && isScanning) {
      stopScanner();
    }
  }, [disabled, paused, isScanning, stopScanner]);

  const handleCameraChange = async (newId: string) => {
    setSelectedCameraId(newId);
    if (isScanning) {
      await startScanner(newId);
    }
  };

  return (
    <div className="space-y-3">
      {/* Toolbar Kontrol Kamera */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {!isScanning ? (
            <button
              type="button"
              onClick={() => startScanner()}
              disabled={disabled || paused || isStarting}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 shadow-sm transition-colors"
            >
              {isStarting ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              <span>{isStarting ? "Membuka Kamera..." : "Aktifkan Kamera"}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopScanner}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 text-white text-sm font-semibold hover:bg-slate-900 shadow-sm transition-colors"
            >
              <CameraOff className="w-4 h-4" />
              <span>Matikan Kamera</span>
            </button>
          )}

          {/* Tombol Senter / Flashlight */}
          <button
            type="button"
            onClick={toggleTorch}
            disabled={!isScanning || !torchSupported}
            title={
              !isScanning
                ? "Aktifkan kamera terlebih dahulu"
                : !torchSupported
                  ? "Kamera/browser ini tidak mendukung fitur senter"
                  : torchOn
                    ? "Matikan Senter"
                    : "Nyalakan Senter"
            }
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold border transition-colors ${
              torchOn
                ? "bg-amber-400 text-slate-950 border-amber-500 shadow-sm"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed"
            }`}
          >
            {torchOn ? (
              <Flashlight className="w-4 h-4" />
            ) : (
              <FlashlightOff className="w-4 h-4" />
            )}
            <span>{torchOn ? "Senter ON" : "Senter"}</span>
          </button>
        </div>

        {/* Pilihan Kamera (Jika lebih dari 1 kamera tersedia) */}
        {cameras.length > 1 && (
          <div className="flex items-center gap-1.5">
            <Video className="w-4 h-4 text-slate-400 shrink-0" />
            <select
              value={selectedCameraId}
              onChange={(e) => handleCameraChange(e.target.value)}
              disabled={disabled || paused || isStarting}
              aria-label="Pilih Kamera"
              className="max-w-[190px] px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">Otomatis (Belakang)</option>
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.id}>
                  {cam.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Pesan Error Kamera */}
      {cameraError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 font-medium">
          {cameraError}
        </div>
      )}

      {/* Viewport Video Kamera */}
      <div
        className={`relative overflow-hidden rounded-2xl bg-slate-950 transition-all duration-150 ${
          scanStatus === "failed"
            ? "border-4 border-red-500 ring-4 ring-red-500/35 scanner-state-failed"
            : scanStatus === "success"
              ? "border-4 border-emerald-500 ring-4 ring-emerald-500/35 scanner-state-success"
              : "border border-slate-200"
        }`}
      >
        {isScanning && scanStatus !== "idle" && (
          <div
            className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1 rounded-full text-xs font-extrabold tracking-wide uppercase shadow-md ${
              scanStatus === "failed"
                ? "bg-red-600 text-white"
                : "bg-emerald-600 text-white"
            }`}
          >
            {scanStatus === "failed"
              ? "GAGAL • SUDAH DI-SCAN"
              : "BERHASIL DI-SCAN"}
          </div>
        )}

        <div
          id={containerId}
          className={`w-full ${
            isScanning
              ? compact
                ? "min-h-[220px]"
                : "min-h-[260px] sm:min-h-[320px]"
              : "h-0 overflow-hidden"
          }`}
        />

        {!isScanning && (
          <div
            className={`flex flex-col items-center justify-center text-center px-4 ${
              compact ? "py-8" : "py-12"
            } bg-slate-900 text-slate-300`}
          >
            <div className="w-12 h-12 rounded-2xl bg-slate-800 text-indigo-400 flex items-center justify-center mb-3">
              <Camera className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-white">
              {disabled
                ? "Batch Sudah Dikunci (Selesai Pickup)"
                : "Kamera Scanner Siap Digunakan"}
            </p>
            <p className="text-xs text-slate-400 mt-1 max-w-sm">
              {disabled
                ? "Penambahan scan dinonaktifkan karena batch sudah selesai pickup."
                : "Mendukung Barcode 1D (Code-128, Code-39) dan QR 2D. Tekan tombol Aktifkan Kamera di atas atau gunakan Scanner USB."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
