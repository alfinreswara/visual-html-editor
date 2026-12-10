"use client";

import { useMemo } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import type {
  RunnerConsoleEvent,
  RunnerNetworkEvent,
} from "@/lib/runner-messages";
import { cn } from "@/lib/utils";

export default function RunMonitorPanel({
  consoleErrors,
  networkEvents,
  allowedDomains,
  onAllowDomain,
  onRevokeDomain,
  onClear,
  onClose,
}: {
  consoleErrors: RunnerConsoleEvent[];
  networkEvents: RunnerNetworkEvent[];
  allowedDomains: string[];
  onAllowDomain: (domain: string) => void;
  onRevokeDomain: (domain: string) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const blockedDomains = useMemo(() => {
    const allowedSet = new Set(allowedDomains.map((d) => d.toLowerCase()));
    const counts = new Map<string, number>();
    for (const ev of networkEvents) {
      if (ev.kind !== "blocked") continue;
      const domain = ev.domain.toLowerCase();
      if (!domain || allowedSet.has(domain)) continue;
      counts.set(domain, (counts.get(domain) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([domain, count]) => ({
      domain,
      count,
    }));
  }, [allowedDomains, networkEvents]);

  return (
    <div
      data-testid="run-monitor-panel"
      className="flex max-h-64 shrink-0 flex-col border-t border-white/[0.09] bg-[#0e0e13] text-zinc-200"
    >
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#131319] px-3">
        <div className="flex items-center gap-2 text-[10.5px] font-semibold text-zinc-200">
          <Terminal className="size-3.5 text-emerald-400" />
          <span>Pemantauan Mode Jalankan</span>
          <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9px] text-zinc-400">
            {consoleErrors.length} error konsol · {networkEvents.length} request
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onClear}
            className="flex h-5 items-center gap-1 rounded px-1.5 text-[9.5px] text-zinc-400 transition hover:bg-white/10 hover:text-white"
            title="Bersihkan log pemantauan"
          >
            <Trash2 className="size-3" />
            <span>Bersihkan</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="grid size-5 place-items-center rounded text-zinc-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Tutup panel pemantauan"
          >
            <X className="size-3" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 border-b border-amber-500/20 bg-amber-500/[0.07] px-3 py-1.5 text-[10px] text-amber-200/90">
        <ShieldAlert className="size-3.5 shrink-0 text-amber-400" />
        <span>
          Peringatan keamanan: memuat script situs orang lain tetap berisiko,
          meskipun dijalankan di origin preview yang terisolasi.
        </span>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-white/[0.06] overflow-y-auto md:grid-cols-3 md:divide-x md:divide-y-0">
        {/* Column 1: Domain Allowlist */}
        <div className="flex min-h-0 flex-col p-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-wider text-zinc-400">
            <span>Domain Eksternal (Default Blokir)</span>
            <span>{blockedDomains.length} diblokir</span>
          </div>
          <div className="space-y-1.5 overflow-y-auto text-[10px]">
            {blockedDomains.length === 0 && allowedDomains.length === 0 ? (
              <p className="text-zinc-500">
                Belum ada request ke luar origin preview.
              </p>
            ) : null}

            {blockedDomains.map((item) => (
              <div
                key={item.domain}
                className="flex items-center justify-between gap-2 rounded-md border border-amber-500/25 bg-amber-500/[0.06] px-2 py-1"
              >
                <div className="min-w-0">
                  <div className="truncate font-mono text-[10px] text-amber-200">
                    {item.domain}
                  </div>
                  <div className="text-[9px] text-amber-300/70">
                    {item.count} request diblokir
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onAllowDomain(item.domain)}
                  data-testid={`allow-domain-${item.domain}`}
                  className="shrink-0 rounded bg-emerald-500/20 px-2 py-0.5 text-[9.5px] font-medium text-emerald-300 transition hover:bg-emerald-500/30"
                >
                  Izinkan
                </button>
              </div>
            ))}

            {allowedDomains.map((domain) => (
              <div
                key={domain}
                className="flex items-center justify-between gap-2 rounded-md border border-emerald-500/25 bg-emerald-500/[0.06] px-2 py-1"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <ShieldCheck className="size-3 shrink-0 text-emerald-400" />
                  <span className="truncate font-mono text-[10px] text-emerald-200">
                    {domain}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onRevokeDomain(domain)}
                  className="shrink-0 rounded bg-white/10 px-2 py-0.5 text-[9.5px] text-zinc-300 transition hover:bg-red-500/25 hover:text-red-200"
                >
                  Blokir
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Column 2: Console Errors */}
        <div className="flex min-h-0 flex-col p-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-wider text-zinc-400">
            <span>Error Konsol Iframe</span>
            <span>{consoleErrors.length}</span>
          </div>
          <div className="space-y-1 overflow-y-auto font-mono text-[9.5px]">
            {consoleErrors.length === 0 ? (
              <div className="flex items-center gap-1.5 font-sans text-[10px] text-zinc-500">
                <CheckCircle2 className="size-3 text-emerald-500/70" />
                <span>Tidak ada error konsol.</span>
              </div>
            ) : (
              consoleErrors.map((err) => (
                <div
                  key={err.id}
                  className="rounded border border-red-500/20 bg-red-500/[0.07] px-2 py-1 text-red-200"
                >
                  <div className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0 text-red-400" />
                    <span className="break-all">{err.message}</span>
                  </div>
                  {err.source ? (
                    <div className="mt-0.5 truncate pl-4.5 text-[8.5px] text-red-300/70">
                      {err.source}
                      {err.line ? `:${err.line}` : ""}
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Column 3: Blocked / Failed Requests */}
        <div className="flex min-h-0 flex-col p-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-wider text-zinc-400">
            <span>Request Gagal / Diblokir</span>
            <span>{networkEvents.length}</span>
          </div>
          <div className="space-y-1 overflow-y-auto font-mono text-[9.5px]">
            {networkEvents.length === 0 ? (
              <div className="flex items-center gap-1.5 font-sans text-[10px] text-zinc-500">
                <CheckCircle2 className="size-3 text-emerald-500/70" />
                <span>Semua request lokal berhasil.</span>
              </div>
            ) : (
              networkEvents.map((ev) => (
                <div
                  key={ev.id}
                  className={cn(
                    "rounded border px-2 py-1",
                    ev.kind === "blocked"
                      ? "border-amber-500/20 bg-amber-500/[0.06] text-amber-200"
                      : "border-red-500/20 bg-red-500/[0.06] text-red-200",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1 font-sans text-[9px] font-semibold uppercase">
                      <WifiOff className="size-2.5" />
                      {ev.kind === "blocked"
                        ? "Diblokir"
                        : `Gagal${ev.status ? ` (${ev.status})` : ""}`}
                    </span>
                    <span className="text-[8.5px] opacity-75">
                      {ev.resourceType}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate" title={ev.url}>
                    {ev.url}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
