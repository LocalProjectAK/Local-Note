import {
  CheckCircle2,
  Download,
  FileJson,
  HardDrive,
  Lock,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sun,
  WifiOff,
} from 'lucide-react';
import type {ThemeMode} from '../types/notebook';
import type {UpdateCheckStatus} from '../utils/pwaUpdateUtils';

interface AppHeaderProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  isOnline: boolean;
  offlineReady: boolean;
  vaultEnabled: boolean;
  onLock: () => void;
  onOpenBackup: () => void;
  onOpenSecurity: () => void;
  runsAsApp: boolean;
  updateStatus: UpdateCheckStatus;
  hasWaitingUpdate: boolean;
  onCheckForUpdate: () => void;
  onInstall: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function AppHeader({
  sidebarOpen,
  onToggleSidebar,
  isOnline,
  offlineReady,
  vaultEnabled,
  onLock,
  onOpenBackup,
  onOpenSecurity,
  runsAsApp,
  updateStatus,
  hasWaitingUpdate,
  onCheckForUpdate,
  onInstall,
  theme,
  onToggleTheme,
}: AppHeaderProps) {
  return (
    <header className="no-print h-14 shrink-0 flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={
            sidebarOpen
              ? 'Collapse notebooks sidebar'
              : 'Expand notebooks sidebar'
          }
          title={
            sidebarOpen
              ? 'Collapse notebooks sidebar'
              : 'Expand notebooks sidebar'
          }
          aria-expanded={sidebarOpen}
          data-testid="sidebar-toggle-btn"
          className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
        >
          {sidebarOpen ? (
            <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
          ) : (
            <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <img
            src={`${import.meta.env.BASE_URL}icon.svg`}
            alt="Local Note"
            className="w-7 h-7 rounded-md shrink-0"
          />
          <span className="text-sm sm:text-base font-bold tracking-tight whitespace-nowrap truncate">
            Local Note
          </span>
        </div>

        <span className="hidden md:inline-block text-slate-300 dark:text-slate-700">
          ·
        </span>

        <div
          className="hidden md:flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
          data-testid="offline-status-badge"
        >
          {!isOnline ? (
            <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
              <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Offline Mode</span>
            </span>
          ) : offlineReady ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Offline Ready</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
              <HardDrive className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Local Storage</span>
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {vaultEnabled && (
          <button
            type="button"
            onClick={onLock}
            aria-label="Lock Vault Now"
            title="Lock Vault Now"
            data-testid="instant-lock-btn"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenBackup}
          aria-label="Backup"
          className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          title="Encrypted .json Backup & Restore"
        >
          <FileJson className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Backup</span>
        </button>

        <button
          type="button"
          onClick={onOpenSecurity}
          aria-label="Security"
          className={`inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
            vaultEnabled
              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/70'
              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
          title="Vault Encryption & Lock Settings"
        >
          {vaultEnabled ? (
            <ShieldCheck className="w-3.5 h-3.5" />
          ) : (
            <Shield className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline">Security</span>
        </button>

        {runsAsApp ? (
          <button
            type="button"
            onClick={onCheckForUpdate}
            disabled={
              updateStatus === 'checking' ||
              updateStatus === 'downloading' ||
              updateStatus === 'ready-to-reload' ||
              updateStatus === 'applying'
            }
            aria-label={hasWaitingUpdate ? 'Update available' : 'Update'}
            data-testid="app-update-btn"
            className="relative inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
            title={
              hasWaitingUpdate
                ? 'A new version is ready. Click to review.'
                : 'Check for app updates'
            }
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400 ${
                updateStatus === 'checking' ||
                updateStatus === 'downloading' ||
                updateStatus === 'applying'
                  ? 'animate-spin'
                  : ''
              }`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">
              {updateStatus === 'checking' ? 'Checking…' : 'Update'}
            </span>
            {hasWaitingUpdate && (
              <span
                data-testid="update-waiting-dot"
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900"
              />
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={onInstall}
            aria-label="Install App"
            className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
            title="Install Local Note as an app"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Install App</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={
            theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
          }
          title={
            theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
          }
          className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4" />
          ) : (
            <Moon className="w-4 h-4" />
          )}
        </button>
      </div>
    </header>
  );
}
