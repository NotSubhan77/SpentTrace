"use client";

import React, { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { X, Wifi, CheckCircle2, AlertTriangle, RefreshCw } from "lucide-react";

export interface ParsedQrPair {
  host: string;
  port: number;
  code: string;
  token?: string;
  name?: string;
}

const TRANSPARENT_POSTER =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

export function QrScannerModal({
  open,
  onClose,
  onPairSubmit,
}: {
  open: boolean;
  onClose: () => void;
  onPairSubmit: (pair: ParsedQrPair) => Promise<void>;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const busyRef = useRef(false);

  const [camReady, setCamReady] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [pairing, setPairing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCamReady(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }

    let cancelled = false;
    setCamReady(false);
    setCamError(null);
    setStatusMsg("Starting camera...");
    busyRef.current = false;

    const start = async () => {
      try {
        // Request native Android CAMERA permission first so WebView getUserMedia never shows a blank/blocked feed
        const cap = (window as unknown as {
          Capacitor?: {
            Plugins?: {
              SpendTraceNative?: {
                requestCameraPermission?: () => Promise<{ granted: boolean }>;
              };
            };
          };
        }).Capacitor;
        if (cap?.Plugins?.SpendTraceNative?.requestCameraPermission) {
          const perm = await cap.Plugins.SpendTraceNative.requestCameraPermission();
          if (cancelled) return;
          if (!perm.granted) {
            throw new Error("Camera permission denied. Allow Camera access in Android Settings to scan QR codes.");
          }
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error("Camera access is not available on this device.");
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setStatusMsg("Point camera at the QR code on Windows SpendTrace");

        const tick = () => {
          if (cancelled || busyRef.current) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const found = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: "dontInvert",
              });
              if (found && found.data) {
                try {
                  const parsed = JSON.parse(found.data);
                  if (parsed && parsed.app === "SpendTrace" && parsed.host && parsed.code) {
                    busyRef.current = true;
                    stopCamera();
                    setPairing(true);
                    setStatusMsg(`Linking with ${parsed.name || parsed.host}...`);
                    onPairSubmit({
                      host: String(parsed.host),
                      port: Number(parsed.port) || 47821,
                      code: String(parsed.code),
                      token: parsed.token ? String(parsed.token) : undefined,
                      name: parsed.name ? String(parsed.name) : undefined,
                    })
                      .then(() => {
                        setPairing(false);
                        onClose();
                      })
                      .catch((err) => {
                        setPairing(false);
                        busyRef.current = false;
                        setCamError(err instanceof Error ? err.message : String(err));
                      });
                    return;
                  }
                } catch {
                  // non-SpendTrace QR, keep scanning
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch (e) {
        if (!cancelled) {
          setCamError(
            e instanceof Error
              ? e.message
              : "Could not start camera. Please allow camera permission and retry."
          );
        }
      }
    };

    start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, retryKey, onClose, onPairSubmit]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          stopCamera();
          onClose();
        }
      }}
    >
      <div className="glass-popover w-full max-w-[440px] p-5 space-y-4 shadow-2xl max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-[16px] font-bold text-[var(--text-primary)]">
              Link Windows PC
            </h3>
            <p className="text-[11.5px] text-[var(--text-muted)]">
              Scan the QR code shown on SpendTrace Windows
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="m-icon-btn !w-8 !h-8"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-3">
          <div className="relative w-full aspect-square max-h-[320px] mx-auto rounded-[20px] overflow-hidden bg-[#07080d] border border-[var(--border-strong)]">
            <video
              ref={videoRef}
              poster={TRANSPARENT_POSTER}
              autoPlay
              playsInline
              muted
              onPlaying={() => setCamReady(true)}
              className={`w-full h-full object-cover transition-opacity duration-200 ${
                camReady ? "opacity-100" : "opacity-0"
              }`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {/* Clean Liquid Glass Scanning Reticle (NO ugly default Android play icon!) */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative w-[70%] h-[70%] rounded-2xl border-2 border-[var(--accent)] shadow-[0_0_0_9999px_rgba(0,0,0,0.48)] overflow-hidden">
                {!pairing && !camError && (
                  <div
                    className="qr-scan-beam absolute left-2 right-2 h-[2px] rounded-full"
                    style={{
                      background:
                        "linear-gradient(90deg, transparent, var(--accent), #f472b6, transparent)",
                      boxShadow: "0 0 12px var(--accent)",
                    }}
                  />
                )}
              </div>
            </div>

            {!camReady && !camError && !pairing && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
                <RefreshCw size={20} className="text-[var(--accent)] animate-spin" />
                <span>Opening camera...</span>
              </div>
            )}

            {pairing && (
              <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center gap-2 text-white text-sm font-semibold">
                <CheckCircle2 size={28} className="text-[var(--green)] animate-pulse" />
                <span>{statusMsg || "Linking..."}</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-center gap-1.5 text-xs text-[var(--text-muted)] text-center">
            <Wifi size={13} className="text-[var(--accent)] shrink-0" />
            <span>Keep phone &amp; Windows PC on the same Wi-Fi network</span>
          </div>
        </div>

        {camError && (
          <div className="space-y-2.5">
            <div className="p-3 rounded-xl bg-[var(--red-soft)] border border-[var(--red)]/35 text-xs text-[var(--red)] flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>{camError}</span>
            </div>
            <button
              type="button"
              onClick={() => setRetryKey((k) => k + 1)}
              className="m-btn-primary w-full"
            >
              <RefreshCw size={14} />
              <span>Retry Camera</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
