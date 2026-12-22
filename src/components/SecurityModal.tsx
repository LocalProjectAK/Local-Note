import {useEffect, useState} from 'react';
import {AlertTriangle, Eye, EyeOff, Lock, ShieldCheck, Unlock, X} from 'lucide-react';
import type {AutoLockMinutes, SecurityMeta} from '../types/notebook';

interface SecurityModalProps {
  open: boolean;
  security: SecurityMeta;
  onEnableOrChangePassphrase: (
    currentPassphrase: string,
    newPassphrase: string,
    autoLockMinutes: AutoLockMinutes,
  ) => Promise<void>;
  onRemovePassphrase: (currentPassphrase: string) => Promise<void>;
  onUpdateAutoLock: (minutes: AutoLockMinutes) => Promise<void>;
  onLockNow: () => void;
  onOpenBackup: () => void;
  onClose: () => void;
}

const AUTO_LOCK_OPTIONS: Array<{value: AutoLockMinutes; label: string}> = [
  {value: 0, label: 'Off (manual lock only)'},
  {value: 1, label: 'After 1 minute'},
  {value: 5, label: 'After 5 minutes'},
  {value: 15, label: 'After 15 minutes'},
  {value: 30, label: 'After 30 minutes'},
];

export function SecurityModal({
  open,
  security,
  onEnableOrChangePassphrase,
  onRemovePassphrase,
  onUpdateAutoLock,
  onLockNow,
  onOpenBackup,
  onClose,
}: SecurityModalProps) {
  const [mode, setMode] = useState<'set' | 'change' | 'remove'>('set');
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [autoLock, setAutoLock] = useState<AutoLockMinutes>(
    security.autoLockMinutes,
  );
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    if (!open) return;
    setMode(security.enabled ? 'change' : 'set');
    setCurrentPass('');
    setNewPass('');
    setConfirmPass('');
    setAutoLock(security.autoLockMinutes);
    setShowPass(false);
    setBusy(false);
    setError('');
    setStatusMessage('');
  }, [open, security]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');

    if (mode === 'remove') {
      if (!currentPass) {
        setError('Enter your current passphrase or PIN to remove vault lock.');
        return;
      }
      setBusy(true);
      try {
        await onRemovePassphrase(currentPass);
        setStatusMessage(
          'Vault lock removed. Notes are now stored unencrypted locally.',
        );
        setCurrentPass('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to remove lock.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (security.enabled && !currentPass) {
      setError('Enter your current passphrase or PIN.');
      return;
    }
    if (newPass.length < 4) {
      setError('Passphrase or PIN must be at least 4 characters.');
      return;
    }
    if (newPass !== confirmPass) {
      setError('New passphrase and confirmation do not match.');
      return;
    }

    setBusy(true);
    try {
      await onEnableOrChangePassphrase(currentPass, newPass, autoLock);
      setStatusMessage(
        'Local AES-GCM encryption is active. All notes are encrypted at rest.',
      );
      setCurrentPass('');
      setNewPass('');
      setConfirmPass('');
      setMode('change');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not update passphrase.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="security-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            {security.enabled ? (
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Lock className="w-5 h-5 text-slate-600 dark:text-slate-300" />
            )}
            <h2
              id="security-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Local Vault Security (AES-GCM 256)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close security settings"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status summary */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5 mb-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Vault Encryption Status
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
              {security.enabled
                ? 'Enabled — PBKDF2 (310,000 rounds) + AES-GCM'
                : 'Off — Notes saved unencrypted in browser IndexedDB'}
            </div>
          </div>
          {security.enabled && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onLockNow();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white dark:bg-cyan-600 text-xs font-medium hover:bg-slate-800 dark:hover:bg-cyan-700 whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock Now
            </button>
          )}
        </div>

        {/* Honest No-Recovery Notice */}
        <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 mb-4 flex items-start gap-2.5">
          <AlertTriangle
            className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
            <strong>Important:</strong> Local Note runs 100% offline with no cloud
            server. Your passphrase or PIN is never stored anywhere—if forgotten,
            locked notes <strong>cannot be recovered</strong>. Please save
            encrypted{' '}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBackup();
              }}
              className="underline font-semibold hover:text-amber-700 dark:hover:text-amber-100"
            >
              .json backups
            </button>{' '}
            regularly.
          </div>
        </div>

        {security.enabled && (
          <div className="mb-4">
            <label
              htmlFor="autolock-select"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Auto-Lock Inactivity Timer
            </label>
            <select
              id="autolock-select"
              value={autoLock}
              onChange={(e) => {
                const next = Number(e.target.value) as AutoLockMinutes;
                setAutoLock(next);
                void onUpdateAutoLock(next);
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
            >
              {AUTO_LOCK_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {security.enabled && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg mb-4">
            <button
              type="button"
              onClick={() => {
                setMode('change');
                setError('');
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === 'change'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Change Passphrase / PIN
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('remove');
                setError('');
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === 'remove'
                  ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Remove Lock
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {security.enabled && (
            <div>
              <label
                htmlFor="sec-current-pass"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Current Passphrase or PIN
              </label>
              <div className="relative">
                <input
                  id="sec-current-pass"
                  type={showPass ? 'text' : 'password'}
                  value={currentPass}
                  onChange={(e) => setCurrentPass(e.target.value)}
                  autoComplete="current-password"
                  className="w-full px-3 py-2 pr-10 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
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
            </div>
          )}

          {mode !== 'remove' && (
            <>
              <div>
                <label
                  htmlFor="sec-new-pass"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {security.enabled
                    ? 'New Passphrase or PIN'
                    : 'Set Passphrase or PIN (min. 4 characters)'}
                </label>
                <div className="relative">
                  <input
                    id="sec-new-pass"
                    type={showPass ? 'text' : 'password'}
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    autoComplete="new-password"
                    className="w-full px-3 py-2 pr-10 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
                  />
                  {!security.enabled && (
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label={
                        showPass ? 'Hide passphrase' : 'Show passphrase'
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showPass ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="sec-confirm-pass"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Confirm Passphrase or PIN
                </label>
                <input
                  id="sec-confirm-pass"
                  type={showPass ? 'text' : 'password'}
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  autoComplete="new-password"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
                />
              </div>

              {!security.enabled && (
                <div>
                  <label
                    htmlFor="autolock-init-select"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Auto-Lock Inactivity Timer
                  </label>
                  <select
                    id="autolock-init-select"
                    value={autoLock}
                    onChange={(e) =>
                      setAutoLock(Number(e.target.value) as AutoLockMinutes)
                    }
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
                  >
                    {AUTO_LOCK_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}

          {error && (
            <p
              role="alert"
              className="text-xs font-medium text-rose-600 dark:text-rose-400"
            >
              {error}
            </p>
          )}
          {statusMessage && (
            <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {statusMessage}
            </p>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg text-white transition-colors disabled:opacity-60 ${
                mode === 'remove'
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-slate-900 hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700'
              }`}
            >
              {mode === 'remove' ? (
                <>
                  <Unlock className="w-4 h-4" />
                  {busy ? 'Decrypting…' : 'Remove Vault Lock'}
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  {busy
                    ? 'Encrypting…'
                    : security.enabled
                      ? 'Update Passphrase'
                      : 'Enable Vault Lock'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
