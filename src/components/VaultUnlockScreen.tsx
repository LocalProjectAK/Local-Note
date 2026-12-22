import {useState} from 'react';
import {Eye, EyeOff, Lock, Moon, Sun} from 'lucide-react';
import type {ThemeMode} from '../types/notebook';

interface VaultUnlockScreenProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onUnlock: (passphrase: string) => Promise<void>;
}

export function VaultUnlockScreen({
  theme,
  onToggleTheme,
  onUnlock,
}: VaultUnlockScreenProps) {
  const [passphrase, setPassphrase] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passphrase) {
      setError('Enter your passphrase or PIN to unlock.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onUnlock(passphrase);
      setPassphrase('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Incorrect passphrase or PIN.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <img
            src={`${import.meta.env.BASE_URL}icon.svg`}
            alt="Local Note"
            className="w-7 h-7 rounded-md"
          />
          <span className="text-base font-bold tracking-tight">Local Note</span>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={
            theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
          }
          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4" />
          ) : (
            <Moon className="w-4 h-4" />
          )}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-4">
            <Lock className="w-5 h-5 text-cyan-700 dark:text-cyan-400" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Local Vault Locked
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Your notebooks and notes are encrypted locally with AES-GCM-256.
            Enter your passphrase or PIN to decrypt in memory.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="vault-unlock-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Passphrase or PIN
              </label>
              <div className="relative">
                <input
                  id="vault-unlock-input"
                  type={showPass ? 'text' : 'password'}
                  value={passphrase}
                  onChange={(e) => {
                    setPassphrase(e.target.value);
                    setError('');
                  }}
                  autoFocus
                  autoComplete="current-password"
                  placeholder="Enter passphrase or PIN"
                  className="w-full px-3 py-2.5 pr-10 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Hide passphrase' : 'Show passphrase'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  {showPass ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {error && (
                <p
                  role="alert"
                  className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400"
                >
                  {error}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 transition-colors disabled:opacity-60"
            >
              {busy ? 'Deriving Key & Decrypting…' : 'Unlock Notebook'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
