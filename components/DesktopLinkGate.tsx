"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Smartphone, RefreshCw, Wifi, ShieldCheck, Sun, Moon, ArrowUpCircle } from "lucide-react";
import { AppTheme, LanPairInfo, UpdateCheckResult } from "@/lib/types";
import { SpendTraceLogo } from "./BrandLogos";

export function DesktopLinkGate({
  theme,
  appVersion,
  availableUpdate,
  onOpenUpdate,
  onToggleTheme,
  getPairInfo,
  rotatePairInfo,
}: {
  theme: AppTheme;
  appVersion: string;
  availableUpdate?: UpdateCheckResult | null;
  onOpenUpdate?: () => void;
  onToggleTheme: () => void;
  getPairInfo: () => Promise<LanPairInfo>;
  rotatePairInfo: () => Promise<LanPairInfo>;
}) {
  const [info, setInfo] = useState<LanPairInfo | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const loadQr = async (rotate = false) => {
    setBusy(true);
    try {
      const next = rotate ? await rotatePairInfo() : await getPairInfo();
      setInfo(next);
      const url = await QRCode.toDataURL(next.qrPayload, {
        width: 240,
        margin: 2,
        color: { dark: "#090a0d", light: "#ffffff" },
      });
      setQrDataUrl(url);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    loadQr(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      style={{ position: "fixed", inset: 0 }}
      className="z-[95] material-canvas flex items-center justify-center p-6 overflow-y-auto"
    >
      <div className="fixed top-5 right-5 flex items-center gap-2 z-10">
        {availableUpdate?.updateAvailable && onOpenUpdate && (
          <button
            type="button"
            onClick={onOpenUpdate}
            className="h-10 px-4 rounded-full inline-flex items-center gap-1.5 text-xs font-bold bg-[var(--accent-soft)] border border-[var(--accent)]/50 text-[var(--accent)] hover:brightness-110 cursor-pointer shadow-lg"
          >
            <ArrowUpCircle size={15} />
            <span>Update to v{availableUpdate.latestVersion}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleTheme}
          title="Switch Theme"
          className="m-icon-btn !w-10 !h-10 !rounded-full glass-pill"
        >
          {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </div>

      <div className="m-card w-full max-w-[760px] p-7 md:p-9 shadow-2xl grid grid-cols-1 md:grid-cols-[1.15fr_1fr] gap-8 items-center">
        {/* Left Instructions */}
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <SpendTraceLogo size={42} />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-[22px] font-bold tracking-tight text-[var(--text-primary)]">
                  SpendTrace Windows
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-[var(--accent-soft)] text-[var(--accent)]">
                  v{appVersion}
                </span>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Phone-First Linked Companion (like Zovio)
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-[17px] font-bold text-[var(--text-primary)]">
              Link your Android phone to open SpendTrace
            </h2>
            <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
              Your Android phone is your primary vault. Scan this QR code on your phone to unlock Windows and sync your financial data privately over Wi-Fi.
            </p>
          </div>

          <ol className="space-y-2.5 text-[13px] text-[var(--text-secondary)]">
            <li className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <span>
                Open <strong>SpendTrace</strong> on your Android phone (connected to the same Wi-Fi)
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <span>
                Tap <strong>Settings → Linked Devices</strong> in the bottom slider
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <span>
                Tap <strong>Link Windows PC (Scan QR)</strong> and scan the QR code
              </span>
            </li>
          </ol>

          <div className="m-elevated p-3.5 flex items-center gap-2.5 text-xs text-[var(--text-secondary)]">
            <ShieldCheck size={16} className="text-[var(--green)] shrink-0" />
            <span>
              No password or Google sign-in needed on Windows — your phone unlocks and syncs this PC in real time.
            </span>
          </div>
        </div>

        {/* Right QR Code Card */}
        <div className="m-elevated p-5 flex flex-col items-center gap-4 text-center">
          <div className="p-3.5 rounded-2xl bg-white shadow-lg border border-white/20">
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt="SpendTrace Windows Pairing QR Code"
                className="w-[228px] h-[228px] block"
              />
            ) : (
              <div className="w-[228px] h-[228px] flex items-center justify-center text-slate-500 text-xs">
                Generating QR...
              </div>
            )}
          </div>

          {info && (
            <div className="w-full">
              <div className="flex items-center justify-center gap-1.5 text-[11.5px] font-medium text-[var(--green)]">
                <Wifi size={13} className="animate-pulse" />
                <span>
                  Listening on <strong>{info.ip}:{info.port}</strong>
                </span>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => loadQr(true)}
            className="m-btn-secondary w-full !h-[36px] !text-xs"
          >
            <RefreshCw size={13} className={busy ? "animate-spin" : ""} />
            <span>Refresh QR Code</span>
          </button>

          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <Smartphone size={12} />
            <span>Waiting for your Android phone to scan...</span>
          </div>
        </div>
      </div>
    </div>
  );
}
