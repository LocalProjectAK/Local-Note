import {useEffect, useState} from 'react';
import {NodeViewWrapper, type NodeViewProps} from '@tiptap/react';
import {BarChart3} from 'lucide-react';
import type {StoredImage} from '../types/notebook';
import {parseChartSpec, type ChartSpec} from '../utils/chartUtils';
import {editorImageUrlRegistry, parseLocalImageId} from '../utils/imageUtils';

export function LocalImageNodeView({
  node,
  selected,
  extension,
  editor,
  getPos,
}: NodeViewProps) {
  const rawSrc = (node.attrs.src as string | null) ?? '';
  const dataId = (node.attrs.imageId as string | null) ?? '';
  const imageId = dataId || parseLocalImageId(rawSrc) || '';
  const alt = (node.attrs.alt as string | null) ?? 'Embedded image';
  const chartSpecRaw = (node.attrs.chartSpec as string | null) ?? '';
  const parsedChartSpec = chartSpecRaw ? parseChartSpec(chartSpecRaw) : null;

  const {getImage, onEditChart} = extension.options as {
    getImage?: (id: string) => Promise<StoredImage | null>;
    onEditChart?: (pos: number, spec: ChartSpec) => void;
  };
  const canEditChart = Boolean(
    parsedChartSpec && onEditChart && editor?.isEditable,
  );

  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() => {
    if (imageId) {
      return editorImageUrlRegistry.getCached(imageId) ?? null;
    }
    if (rawSrc && !rawSrc.startsWith('local-img://')) {
      return rawSrc;
    }
    return null;
  });
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (!imageId) {
      if (rawSrc && !rawSrc.startsWith('local-img://')) {
        setResolvedUrl(rawSrc);
        setMissing(false);
      } else {
        setResolvedUrl(null);
        setMissing(true);
      }
      return;
    }

    const cached = editorImageUrlRegistry.getCached(imageId);
    if (cached) {
      setResolvedUrl(cached);
      setMissing(false);
      return;
    }

    if (!getImage) {
      setMissing(true);
      return;
    }

    let active = true;
    setMissing(false);
    getImage(imageId)
      .then((img) => {
        if (!active) return;
        if (!img) {
          setResolvedUrl(null);
          setMissing(true);
          return;
        }
        const objectUrl = editorImageUrlRegistry.acquire(img);
        setResolvedUrl(objectUrl);
      })
      .catch(() => {
        if (active) {
          setResolvedUrl(null);
          setMissing(true);
        }
      });

    return () => {
      active = false;
    };
  }, [imageId, rawSrc, getImage]);

  return (
    <NodeViewWrapper
      as="div"
      className={`my-3 select-none ${selected ? 'ring-2 ring-cyan-600/70 rounded-lg' : ''}`}
      data-drag-handle=""
    >
      {resolvedUrl ? (
        <div className="group relative inline-block max-w-full">
          <img
            src={resolvedUrl}
            alt={alt}
            className="max-w-full h-auto rounded-lg border border-slate-200 dark:border-slate-800 block"
            draggable={false}
          />
          {canEditChart && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const pos = typeof getPos === 'function' ? getPos() : undefined;
                if (typeof pos === 'number' && parsedChartSpec && onEditChart) {
                  onEditChart(pos, parsedChartSpec);
                }
              }}
              aria-label="Edit Chart"
              className={`no-print absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 shadow-sm text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-opacity ${
                selected
                  ? 'opacity-100'
                  : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100'
              }`}
            >
              <BarChart3
                className="w-3.5 h-3.5 text-cyan-700 dark:text-cyan-400"
                aria-hidden="true"
              />
              <span>Edit Chart</span>
            </button>
          )}
        </div>
      ) : missing ? (
        <div className="inline-flex items-center px-3 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-500 dark:text-slate-400">
          Local image unavailable
        </div>
      ) : (
        <div className="inline-flex items-center px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-400">
          Loading image…
        </div>
      )}
    </NodeViewWrapper>
  );
}
