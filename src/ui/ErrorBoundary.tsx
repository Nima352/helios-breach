import React from 'react';
import { AlertTriangle, RotateCcw, Download, Sliders } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering fault.',
    };
  }

  private handleResetGraphics = (): void => {
    try {
      localStorage.setItem(
        'helios_breach_graphics_v1',
        JSON.stringify({ preset: 'low', cameraShakeEnabled: true }),
      );
    } catch {
      // Ignore storage quota issues
    }
    window.location.reload();
  };

  private handleExportBackup = (): void => {
    try {
      const payload: Record<string, string | null> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('helios_breach')) {
          payload[key] = localStorage.getItem(key);
        }
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `helios-breach-backup-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Best-effort backup download
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="fixed inset-0 bg-[#080b11] text-slate-100 flex items-center justify-center p-6 font-mono">
        <div className="max-w-lg w-full border border-[#ff2e4c]/70 bg-[#0c111b] p-6 shadow-2xl">
          <div className="flex items-center gap-2 text-[#ff2e4c] text-xs font-bold tracking-[0.18em]">
            <AlertTriangle className="w-4 h-4" />
            <span>SYSTEM FAULT // RECOVERY MODE</span>
          </div>
          <h1 className="mt-2 text-xl font-bold tracking-[0.08em]">
            HELIOS BREACH ENCOUNTERED A DISPLAY ERROR
          </h1>
          <p className="mt-2 text-xs text-slate-400 break-words">{this.state.errorMessage}</p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={this.handleResetGraphics}
              className="flex items-center gap-2 px-4 py-2.5 bg-[#ff6a00] text-[#080b11] font-bold text-xs tracking-[0.12em] cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              RESET GRAPHICS TO LOW
            </button>
            <button
              type="button"
              onClick={this.handleExportBackup}
              className="flex items-center gap-2 px-4 py-2.5 border border-slate-600 text-slate-200 text-xs tracking-[0.12em] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              EXPORT SAVE BACKUP
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex items-center gap-2 px-4 py-2.5 border border-[#00e5ff] text-[#00e5ff] text-xs tracking-[0.12em] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              RELOAD
            </button>
          </div>
        </div>
      </div>
    );
  }
}
