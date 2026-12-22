import {useEffect, useRef, useState} from 'react';
import {Download, Eye, EyeOff, FileJson, Upload, X} from 'lucide-react';
import type {BackupData, Note, Notebook, StoredImage} from '../types/notebook';
import {decryptBackupPayload, encryptBackupPayload} from '../utils/crypto';
import {downloadTextFile} from '../utils/exportUtils';

interface BackupModalProps {
  open: boolean;
  notebooks: Notebook[];
  notes: Note[];
  getAllImagesForBackup: () => Promise<StoredImage[]>;
  onRestoreBackup: (
    data: BackupData,
    strategy: 'merge' | 'replace',
  ) => Promise<void>;
  onRequestReplaceConfirm: (
    data: BackupData,
    proceed: () => Promise<void>,
  ) => void;
  onClose: () => void;
}

export function BackupModal({
  open,
  notebooks,
  notes,
  getAllImagesForBackup,
  onRestoreBackup,
  onRequestReplaceConfirm,
  onClose,
}: BackupModalProps) {
  const [tab, setTab] = useState<'export' | 'restore'>('export');
  const [exportPass, setExportPass] = useState('');
  const [exportConfirm, setExportConfirm] = useState('');
  const [restorePass, setRestorePass] = useState('');
  const [restoreStrategy, setRestoreStrategy] = useState<'merge' | 'replace'>(
    'merge',
  );
  const [selectedFileName, setSelectedFileName] = useState('');
  const [parsedEnvelope, setParsedEnvelope] = useState<unknown>(null);
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setError('');
    setSuccess('');
    setExportPass('');
    setExportConfirm('');
    setRestorePass('');
    setSelectedFileName('');
    setParsedEnvelope(null);
    setBusy(false);
  }, [open]);

  if (!open) return null;

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (exportPass.length < 4) {
      setError('Enter a backup passphrase (at least 4 characters).');
      return;
    }
    if (exportPass !== exportConfirm) {
      setError('Backup passphrase and confirmation do not match.');
      return;
    }
    setBusy(true);
    try {
      const images = await getAllImagesForBackup();
      const envelope = await encryptBackupPayload(exportPass, {
        notebooks,
        notes,
        ...(images.length > 0 ? {images} : {}),
      });
      const stamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(
        `Local_Note_Backup_${stamp}.json`,
        JSON.stringify(envelope, null, 2),
        'application/json',
      );
      setSuccess(
        `Encrypted backup downloaded (${notebooks.length} notebooks, ${notes.length} notes${images.length > 0 ? `, ${images.length} images` : ''}).`,
      );
      setExportPass('');
      setExportConfirm('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to create encrypted backup.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    setSuccess('');
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFileName(file.name);
    try {
      const text = await file.text();
      setParsedEnvelope(JSON.parse(text));
    } catch {
      setParsedEnvelope(null);
      setError('Could not read file as valid JSON.');
    }
  };

  const handleRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!parsedEnvelope) {
      setError('Choose a Local Note .json backup file first.');
      return;
    }
    if (!restorePass) {
      setError('Enter the passphrase used to encrypt this backup.');
      return;
    }

    setBusy(true);
    try {
      const data = await decryptBackupPayload(restorePass, parsedEnvelope);
      if (restoreStrategy === 'replace') {
        setBusy(false);
        onRequestReplaceConfirm(data, async () => {
          await onRestoreBackup(data, 'replace');
          setSuccess(
            `Restored ${data.notebooks.length} notebooks and ${data.notes.length} notes (replaced existing data).`,
          );
          setRestorePass('');
        });
        return;
      }

      await onRestoreBackup(data, 'merge');
      setSuccess(
        `Merged ${data.notebooks.length} notebooks and ${data.notes.length} notes into your workspace.`,
      );
      setRestorePass('');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to decrypt backup file.',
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
      aria-labelledby="backup-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <FileJson className="w-5 h-5 text-cyan-700 dark:text-cyan-400" />
            <h2
              id="backup-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Encrypted Backup &amp; Restore (.json)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close backup dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg mb-4">
          <button
            type="button"
            onClick={() => {
              setTab('export');
              setError('');
              setSuccess('');
            }}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
              tab === 'export'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Export Encrypted Backup
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('restore');
              setError('');
              setSuccess('');
            }}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
              tab === 'restore'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Restore from Backup
          </button>
        </div>

        {tab === 'export' ? (
          <form onSubmit={handleExport} className="space-y-3.5">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Packages all {notebooks.length} notebooks and {notes.length} notes
              (including Trash) into a single portable <code>.json</code> file
              encrypted locally with AES-GCM-256 and PBKDF2-SHA256.
            </p>

            <div>
              <label
                htmlFor="backup-export-pass"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Backup Passphrase (min. 4 characters)
              </label>
              <div className="relative">
                <input
                  id="backup-export-pass"
                  type={showPass ? 'text' : 'password'}
                  value={exportPass}
                  onChange={(e) => setExportPass(e.target.value)}
                  placeholder="Enter passphrase for this backup file"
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

            <div>
              <label
                htmlFor="backup-export-confirm"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Confirm Backup Passphrase
              </label>
              <input
                id="backup-export-confirm"
                type={showPass ? 'text' : 'password'}
                value={exportConfirm}
                onChange={(e) => setExportConfirm(e.target.value)}
                placeholder="Re-enter passphrase"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
              />
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}
            {success && (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {success}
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
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                {busy ? 'Encrypting…' : 'Download Backup (.json)'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRestore} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Select Backup File (.json)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFilePick}
                className="hidden"
                id="backup-restore-file"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center justify-between px-3 py-2.5 text-sm rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 hover:border-cyan-600"
              >
                <span className="truncate">
                  {selectedFileName || 'Choose encrypted .json backup file…'}
                </span>
                <Upload className="w-4 h-4 shrink-0 text-slate-400 ml-2" />
              </button>
            </div>

            <div>
              <label
                htmlFor="backup-restore-pass"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Backup Passphrase
              </label>
              <div className="relative">
                <input
                  id="backup-restore-pass"
                  type={showPass ? 'text' : 'password'}
                  value={restorePass}
                  onChange={(e) => setRestorePass(e.target.value)}
                  placeholder="Enter passphrase for this backup"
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

            <div>
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Restore Mode
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRestoreStrategy('merge')}
                  className={`p-2.5 text-left rounded-lg border transition-colors ${
                    restoreStrategy === 'merge'
                      ? 'border-cyan-600 bg-cyan-50/70 dark:bg-cyan-950/40'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Merge
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Keep existing notes and add/update from backup
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setRestoreStrategy('replace')}
                  className={`p-2.5 text-left rounded-lg border transition-colors ${
                    restoreStrategy === 'replace'
                      ? 'border-rose-600 bg-rose-50/70 dark:bg-rose-950/40'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Replace All
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Overwrite all local notes with backup contents
                  </div>
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}
            {success && (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {success}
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
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 disabled:opacity-60"
              >
                <Upload className="w-4 h-4" />
                {busy ? 'Decrypting…' : 'Decrypt & Restore'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
