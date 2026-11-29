"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import QRCode from "qrcode";
import { Smartphone, RefreshCw, ShieldCheck, Sun, Moon, ArrowUpCircle } from "lucide-react";
import { AppTheme, LanPairInfo, UpdateCheckResult } from "@/lib/types";
import { SpendTraceLogo } from "./BrandLogos";
import BlurText from "./react-bits/BlurText";
import SpotlightCard from "./react-bits/SpotlightCard";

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
            className="h-10 px-4 rounded-full inline-flex items-center gap-1.5 text-xs font-medium bg-[var(--accent-soft)] border border-[var(--accent)]/40 text-[var(--accent)] hover:brightness-110 cursor-pointer"
          >
            <ArrowUpCircle size={15} />
            <span>Update to v{availableUpdate.latestVersion}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleTheme}
          title="Switch theme"
          className="m-icon-btn !w-10 !h-10 !rounded-full glass-pill"
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-[780px]"
      >
        <SpotlightCard
          theme={theme === "light" ? "light" : "dark"}
          intensity={0.08}
          borderGlow={0.24}
          spotlightSize={320}
          flare={false}
          style={
            {
              "--spotlight-card-surface": "var(--glass-card-bg)",
              "--spotlight-card-border": "var(--border-outer)",
              "--spotlight-card-shadow": "var(--card-shadow)",
            } as React.CSSProperties
          }
          className="!rounded-[20px] !p-7 md:!p-10 grid grid-cols-1 md:grid-cols-[1.15fr_1fr] gap-8 items-center"
        >
          {/* Left Instructions */}
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <SpendTraceLogo size={40} />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[18px] font-semibold tracking-tight text-[var(--text-primary)]">
                    SpendTrace Windows
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-mono-code bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)]">
                    v{appVersion}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  Phone-first companion over local Wi-Fi
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <BlurText
                text="Link your Android phone to open SpendTrace"
                trigger="load"
                animateBy="words"
                direction="bottom"
                delay={45}
                stepDuration={0.28}
                blur={5}
                distance={8}
                className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)] leading-snug"
              />
              <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed">
                Your phone holds your primary offline vault. Scan this QR code to unlock Windows and sync changes over local Wi-Fi.
              </p>
            </div>

            <ol className="space-y-2.5 text-[13px] text-[var(--text-secondary)]">
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-outer)] text-[var(--text-primary)] text-[11px] font-mono-code flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>
                  Open <strong className="font-medium text-[var(--text-primary)]">SpendTrace</strong> on your Android phone on the same Wi-Fi
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-outer)] text-[var(--text-primary)] text-[11px] font-mono-code flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span>
                  Open <strong className="font-medium text-[var(--text-primary)]">Settings &rarr; Linked Devices</strong>
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-outer)] text-[var(--text-primary)] text-[11px] font-mono-code flex items-center justify-center shrink-0 mt-0.5">
                  3
                </span>
                <span>
                  Tap <strong className="font-medium text-[var(--text-primary)]">Link Windows PC</strong> and scan this code
                </span>
              </li>
            </ol>

            <div className="m-elevated p-3.5 flex items-center gap-2.5 text-xs text-[var(--text-secondary)]">
              <ShieldCheck size={16} className="text-[var(--green)] shrink-0" />
              <span>
                No password or Google sign-in needed on Windows. Your phone unlocks and syncs this PC privately.
              </span>
            </div>
          </div>

          {/* Right QR Code Card */}
          <div className="m-elevated p-5 flex flex-col items-center gap-4 text-center">
            <div className="p-3.5 rounded-[14px] bg-white border border-black/10">
              {qrDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrDataUrl}
                  alt="SpendTrace Windows Pairing QR Code"
                  className="w-[224px] h-[224px] block"
                />
              ) : (
                <div className="w-[224px] h-[224px] flex items-center justify-center text-slate-500 text-xs">
                  Generating QR...
                </div>
              )}
            </div>

            {info && (
              <div className="w-full">
                <div className="flex items-center justify-center gap-2 text-[11.5px] font-mono-code text-[var(--green)]">
                  <span className="w-2 h-2 rounded-full bg-[var(--green)] shrink-0" />
                  <span>
                    Listening on {info.ip}:{info.port}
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
              <span>Refresh QR code</span>
            </button>

            <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
              <Smartphone size={12} />
              <span>Waiting for Android camera scan</span>
            </div>
          </div>
        </SpotlightCard>
      </motion.div>
    </div>
  );
}
