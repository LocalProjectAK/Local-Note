import {useCallback, useEffect, useState} from 'react';
import {HardDrive} from 'lucide-react';
import {getStorageRecordCounts} from '../db/storage';
import {
  computeStorageUsagePercent,
  formatStorageBytes,
} from '../utils/convenienceUtils';

interface LocalStorageMeterProps {
  refreshToken: number;
}

interface StorageSnapshot {
  supported: boolean;
  usage: number;
  quota: number | null;
  noteCount: number | null;
  imageCount: number | null;
}

export function LocalStorageMeter({refreshToken}: LocalStorageMeterProps) {
  const [snapshot, setSnapshot] = useState<StorageSnapshot>({
    supported: true,
    usage: 0,
    quota: null,
    noteCount: null,
    imageCount: null,
  });
  const [refreshing, setRefreshing] = useState(false);

  const measure = useCallback(async () => {
    setRefreshing(true);
    try {
      let supported = false;
      let usage = 0;
      let quota: number | null = null;

      if (
        typeof navigator !== 'undefined' &&
        navigator.storage &&
        typeof navigator.storage.estimate === 'function'
      ) {
        supported = true;
        const estimate = await navigator.storage.estimate();
        usage = typeof estimate.usage === 'number' ? estimate.usage : 0;
        quota =
          typeof estimate.quota === 'number' && estimate.quota > 0
            ? estimate.quota
            : null;
      }

      let noteCount: number | null = null;
      let imageCount: number | null = null;
      try {
        const counts = await getStorageRecordCounts();
        noteCount = counts.noteCount;
        imageCount = counts.imageCount;
      } catch {
        // Ignore count errors if DB is temporarily busy.
      }

      setSnapshot({supported, usage, quota, noteCount, imageCount});
    } catch {
      setSnapshot((prev) => ({
        ...prev,
        supported: false,
      }));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void measure();
  }, [measure, refreshToken]);

  const percent = computeStorageUsagePercent(
    snapshot.usage,
    snapshot.quota ?? undefined,
  );

  const usageLabel = snapshot.supported
    ? snapshot.quota
      ? `${formatStorageBytes(snapshot.usage)} / ${formatStorageBytes(snapshot.quota)}`
      : `${formatStorageBytes(snapshot.usage)} used`
    : 'Local storage active';

  const countSuffix =
    snapshot.noteCount !== null && snapshot.imageCount !== null
      ? `${snapshot.noteCount} ${snapshot.noteCount === 1 ? 'note' : 'notes'} • ${snapshot.imageCount} ${snapshot.imageCount === 1 ? 'image' : 'images'}`
      : null;

  const hoverTitle = [
    'Click to refresh local storage usage',
    countSuffix,
  ]
    .filter(Boolean)
    .join(' — ');

  return (
    <div className="shrink-0 border-t border-slate-200 px-3 py-2.5 dark:border-slate-800">
      <button
        type="button"
        onClick={() => void measure()}
        title={hoverTitle}
        aria-label={`Local storage usage: ${usageLabel}. Click to refresh.`}
        className="group w-full rounded-md px-1.5 py-1 text-left transition hover:bg-slate-200/60 dark:hover:bg-slate-800/70">
        <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-600 dark:text-slate-400">
          <span className="flex items-center gap-1.5 truncate">
            <HardDrive
              className={`h-3 w-3 shrink-0 text-slate-400 transition group-hover:text-cyan-600 dark:text-slate-500 dark:group-hover:text-cyan-400 ${
                refreshing ? 'animate-pulse' : ''
              }`}
            />
            <span className="truncate">Storage</span>
          </span>
          <span className="shrink-0 tabular-nums text-[10.5px] text-slate-500 dark:text-slate-400">
            {usageLabel}
          </span>
        </div>
        {snapshot.supported && (
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-cyan-600/80 transition-[width] duration-300 dark:bg-cyan-500/80"
              style={{width: `${percent}%`}}
            />
          </div>
        )}
      </button>
    </div>
  );
}
