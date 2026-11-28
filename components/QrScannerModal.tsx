"use client";

import React, { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { X, Camera, Keyboard, Wifi, CheckCircle2, AlertTriangle } from "lucide-react";

export interface ParsedQrPair {
  host: string;
  port: number;
  code: string;
  token?: string;
  name?: string;
}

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

  const [mode, setMode] = useState<"camera" | "manual">("camera");
  const [camError, setCamError] = useState<string | null>(null);
  const [pairing, setPairing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [hostInput, setHostInput] = useState("");
  const [portInput, setPortInput] = useState("47821");
  const [codeInput, setCodeInput] = useState("");

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!open || mode !== "camera") {
      stopCamera();
      return;
    }

    let cancelled = false;
    setCamError(null);
    setStatusMsg("Point camera at the QR code on Windows SpendTrace");
    busyRef.current = false;

    const start = async () => {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error("Camera access is not available on this WebView — use Manual Code.");
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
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
              : "Could not start camera. Allow camera permission or use Manual Code."
          );
        }
      }
    };

    start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, mode, onClose, onPairSubmit]);

  if (!open) return null;

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const h = hostInput.trim().replace(/^https?:\/\//i, "").split(":")[0];
    const p = Number(portInput) || 47821;
    const c = codeInput.trim();
    if (!h || !/^\d{6}$/.test(c)) {
      setCamError("Enter the Windows IP address (e.g. 192.168.1.5) and 6-digit pairing code.");
      return;
    }
    setPairing(true);
    setCamError(null);
    try {
      await onPairSubmit({ host: h, port: p, code: c });
      onClose();
    } catch (err) {
      setCamError(err instanceof Error ? err.message : String(err));
    } finally {
      setPairing(false);
    }
  };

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

        {/* Camera vs Manual Code Switcher */}
        <div className="h-[38px] p-1 rounded-[11px] bg-[var(--bg-input)] border border-[var(--border-subtle)] grid grid-cols-2">
          <button
            type="button"
            onClick={() => {
              setCamError(null);
              setMode("camera");
            }}
            className={`rounded-[7px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              mode === "camera"
                ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <Camera size={13.5} />
            <span>Scan QR Camera</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCamError(null);
              setMode("manual");
            }}
            className={`rounded-[7px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              mode === "manual"
                ? "bg-[var(--accent-btn)] text-[var(--accent-btn-fg)]"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <Keyboard size={13.5} />
            <span>Enter Code</span>
          </button>
        </div>

        {mode === "camera" ? (
          <div className="space-y-3">
            <div className="relative w-full aspect-square max-h-[300px] mx-auto rounded-[18px] overflow-hidden bg-black border border-[var(--border-strong)]">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />
              {/* Glowing Violet Reticle */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-[68%] h-[68%] rounded-2xl border-2 border-[var(--accent)] shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
              </div>
              {pairing && (
                <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-2 text-white text-sm font-semibold">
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
        ) : (
          <form onSubmit={handleManualSubmit} className="space-y-3">
            <div className="grid grid-cols-[1fr_92px] gap-2">
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">
                  Windows Wi-Fi IP
                </label>
                <input
                  type="text"
                  value={hostInput}
                  onChange={(e) => setHostInput(e.target.value)}
                  placeholder="192.168.1.5"
                  className="m-input w-full"
                />
              </div>
              <div>
                <label className="text-xs text-[var(--text-secondary)] block mb-1">Port</label>
                <input
                  type="number"
                  value={portInput}
                  onChange={(e) => setPortInput(e.target.value)}
                  className="m-input w-full"
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-[var(--text-secondary)] block mb-1">
                6-Digit Pairing Code (shown on Windows)
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                className="m-input w-full text-center tracking-[0.35em] font-bold text-base"
              />
            </div>

            <button type="submit" disabled={pairing} className="m-btn-primary w-full">
              <CheckCircle2 size={15} />
              <span>{pairing ? "Linking & Syncing..." : "Link & Unlock Windows PC"}</span>
            </button>
          </form>
        )}

        {camError && (
          <div className="p-3 rounded-xl bg-[var(--red-soft)] border border-[var(--red)]/35 text-xs text-[var(--red)] flex items-start gap-2">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            <span>{camError}</span>
          </div>
        )}
      </div>
    </div>
  );
}
