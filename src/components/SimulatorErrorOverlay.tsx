import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Code2,
  Play,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { useIde } from '../state/useIdeStore';

export const SimulatorErrorOverlay: React.FC = () => {
  const {
    state,
    jumpToCodeLine,
    runAutoRepairLoop,
    autoRepairBusy,
    setSerialTab,
    clearSimError,
    runSimulator,
  } = useIde();

  const isMs = state.lang === 'ms';
  const [dismissedPassiveSig, setDismissedPassiveSig] = useState<string | null>(null);

  const compileErrors =
    state.compileResult && !state.compileResult.success ? state.compileResult.errors : [];
  const passiveSig = compileErrors
    .map((e) => `${e.file}:${e.line}:${e.message}`)
    .join('|');

  useEffect(() => {
    if (!passiveSig) {
      setDismissedPassiveSig(null);
    }
  }, [passiveSig]);

  const jumpToError = (file?: string, line?: number) => {
    const targetIdx = file
      ? state.files.findIndex((f) => f.name.toLowerCase() === file.toLowerCase())
      : -1;
    jumpToCodeLine(Math.max(1, line ?? 1), targetIdx >= 0 ? targetIdx : undefined);
  };

  if (state.simError) {
    const simErr = state.simError;
    const allErrors =
      simErr.errors.length > 0
        ? simErr.errors
        : [
            {
              severity: 'error' as const,
              message: simErr.message,
              file: simErr.file || state.files[0]?.name || 'sketch.ino',
              line: simErr.line ?? 1,
              column: 1,
            },
          ];
    const firstErr = allErrors[0];

    return (
      <div
        role="alert"
        className="absolute top-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.5rem)] max-w-lg rounded-xl border border-rose-500/75 bg-[var(--ide-panel-surface)] shadow-2xl overflow-hidden text-xs"
      >
        <div className="px-3 py-2 flex items-center justify-between gap-2 bg-rose-500/15 border-b border-rose-500/30">
          <div className="flex items-center gap-2 min-w-0">
            <AlertOctagon className="w-4 h-4 text-rose-500 shrink-0" />
            <span className="font-bold text-rose-600 dark:text-rose-300 truncate">
              {isMs ? simErr.titleMs : simErr.titleEn}
            </span>
            {allErrors.length > 1 && (
              <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[10px] font-bold shrink-0">
                {allErrors.length}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={clearSimError}
            aria-label={isMs ? 'Tutup ralat simulator' : 'Dismiss simulator error'}
            className="h-6 w-6 rounded-md flex items-center justify-center text-slate-500 hover:text-rose-500 hover:bg-rose-500/15 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-2.5 space-y-2">
          <div className="max-h-28 overflow-y-auto space-y-1">
            {allErrors.slice(0, 4).map((err, idx) => (
              <button
                key={`${err.file}-${err.line}-${idx}`}
                type="button"
                onClick={() => jumpToError(err.file, err.line)}
                className="w-full text-left px-2 py-1.5 rounded-lg bg-rose-500/8 hover:bg-rose-500/15 border border-rose-500/25 flex items-start gap-2 cursor-pointer transition-colors"
              >
                <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-600 dark:text-rose-300 font-mono-code text-[10px] font-bold shrink-0">
                  {err.file}:{err.line}
                </span>
                <span className="font-mono-code text-[11px] text-slate-800 dark:text-slate-200 break-words">
                  {err.message}
                </span>
              </button>
            ))}
            {allErrors.length > 4 && (
              <div className="text-[10.5px] text-slate-500 px-1">
                {isMs
                  ? `+${allErrors.length - 4} lagi ralat — lihat tab Compiler untuk senarai penuh.`
                  : `+${allErrors.length - 4} more errors — open Compiler tab for full list.`}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => jumpToError(firstErr?.file, firstErr?.line)}
              className="h-7 px-2.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>
                {isMs
                  ? `Baiki Baris ${firstErr?.line ?? 1}`
                  : `Go to Line ${firstErr?.line ?? 1}`}
              </span>
            </button>

            {simErr.source === 'COMPILE' && (
              <button
                type="button"
                disabled={autoRepairBusy}
                onClick={() => void runAutoRepairLoop()}
                className="h-7 px-2.5 rounded-md bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isMs ? 'Auto-Baiki' : 'Auto Repair'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSerialTab('COMPILE')}
              className="h-7 px-2.5 rounded-md border border-[var(--ide-border-subtle)] bg-[var(--ide-header-surface)] hover:border-teal-500 text-slate-700 dark:text-slate-200 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Compiler</span>
            </button>

            <button
              type="button"
              onClick={runSimulator}
              className="ml-auto h-7 px-2.5 rounded-md bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/40 text-emerald-600 dark:text-emerald-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>{isMs ? 'Cuba Semula' : 'Retry'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (compileErrors.length > 0 && passiveSig !== dismissedPassiveSig) {
    const firstErr = compileErrors[0];
    return (
      <div
        role="status"
        className="absolute top-2.5 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-1.5rem)] flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-lg border border-rose-500/60 bg-[var(--ide-panel-surface)] shadow-xl text-[11px]"
      >
        <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
        <span className="font-semibold text-rose-600 dark:text-rose-300 shrink-0">
          {isMs
            ? `Ralat Kod (${compileErrors.length})`
            : `Code Error (${compileErrors.length})`}
        </span>
        <span className="font-mono-code text-slate-700 dark:text-slate-200 truncate max-w-[240px] sm:max-w-[340px]">
          {firstErr.file}:{firstErr.line} — {firstErr.message}
        </span>
        <button
          type="button"
          onClick={() => jumpToError(firstErr.file, firstErr.line)}
          className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer shrink-0"
        >
          {isMs ? `Baris ${firstErr.line}` : `Line ${firstErr.line}`}
        </button>
        <button
          type="button"
          onClick={() => setSerialTab('COMPILE')}
          className="px-2 py-0.5 rounded border border-[var(--ide-border-subtle)] hover:border-teal-500 text-slate-700 dark:text-slate-200 font-medium cursor-pointer shrink-0"
        >
          Compiler
        </button>
        <button
          type="button"
          onClick={() => setDismissedPassiveSig(passiveSig)}
          aria-label={isMs ? 'Tutup amaran ralat kod' : 'Dismiss code error alert'}
          className="h-5 w-5 rounded flex items-center justify-center text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    );
  }

  return null;
};
