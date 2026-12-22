import {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  BarChart3,
  LineChart,
  PieChart,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  createDefaultChartRows,
  normalizeChartRows,
  renderChartToCanvas,
  type ChartDataRow,
  type ChartSpec,
  type ChartType,
} from '../utils/chartUtils';

interface ChartBuilderModalProps {
  open: boolean;
  initialSpec?: ChartSpec | null;
  isEditing?: boolean;
  onInsertChart: (spec: ChartSpec) => Promise<void> | void;
  onClose: () => void;
}

const CHART_TYPE_OPTIONS: Array<{
  id: ChartType;
  label: string;
  subtitle: string;
  Icon: typeof BarChart3;
}> = [
  {
    id: 'bar',
    label: 'Bar Chart',
    subtitle: 'Compare items side by side',
    Icon: BarChart3,
  },
  {
    id: 'line',
    label: 'Line Graph',
    subtitle: 'Show trends over steps or time',
    Icon: LineChart,
  },
  {
    id: 'pie',
    label: 'Pie Chart',
    subtitle: 'Show shares of a whole',
    Icon: PieChart,
  },
];

let nextRowSeq = 100;
function makeRowId(): string {
  nextRowSeq += 1;
  return `chart_row_${nextRowSeq}`;
}

export function ChartBuilderModal({
  open,
  initialSpec = null,
  isEditing = false,
  onInsertChart,
  onClose,
}: ChartBuilderModalProps) {
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [title, setTitle] = useState('');
  const [unit, setUnit] = useState('');
  const [rows, setRows] = useState<ChartDataRow[]>(createDefaultChartRows);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialSpec) {
      setChartType(initialSpec.type);
      setTitle(initialSpec.title);
      setUnit(initialSpec.unit);
      setRows(
        initialSpec.rows.map((r, idx) => ({
          id: `init_row_${idx}_${Date.now()}`,
          label: r.label,
          value: String(r.value),
        })),
      );
    } else {
      setChartType('bar');
      setTitle('');
      setUnit('');
      setRows(createDefaultChartRows());
    }
    setError('');
    setSaving(false);
  }, [open, initialSpec]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const {validRows, invalidRowIds} = useMemo(
    () => normalizeChartRows(rows),
    [rows],
  );
  const invalidSet = useMemo(() => new Set(invalidRowIds), [invalidRowIds]);

  const previewSpec: ChartSpec = useMemo(
    () => ({
      version: 1,
      type: chartType,
      title,
      unit,
      rows: validRows,
    }),
    [chartType, title, unit, validRows],
  );

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    renderChartToCanvas(canvasRef.current, previewSpec, 720, 440, 2);
  }, [open, previewSpec]);

  if (!open) return null;

  const handleRowChange = (
    id: string,
    field: 'label' | 'value',
    nextVal: string,
  ) => {
    setRows((prev) =>
      prev.map((row) => (row.id === id ? {...row, [field]: nextVal} : row)),
    );
    setError('');
  };

  const handleAddRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: makeRowId(),
        label: `Item ${prev.length + 1}`,
        value: '25',
      },
    ]);
    setError('');
  };

  const handleDeleteRow = (id: string) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((row) => row.id !== id));
    setError('');
  };

  const handleInsert = async () => {
    if (validRows.length === 0) {
      setError('Please enter at least one row with a valid number.');
      return;
    }
    if (chartType === 'pie' && validRows.every((r) => r.value <= 0)) {
      setError('Pie charts need at least one value greater than 0.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onInsertChart(previewSpec);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not render chart image.',
      );
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chart-builder-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div>
            <h2
              id="chart-builder-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {isEditing ? 'Edit Chart' : 'Chart Builder'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Pick a chart style, type your numbers, and preview it live — saved
              100% offline.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chart builder"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Step 1: Choose Chart Type */}
          <div>
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
              1. Choose Chart Type
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {CHART_TYPE_OPTIONS.map(({id, label, subtitle, Icon}) => {
                const active = chartType === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setChartType(id);
                      setError('');
                    }}
                    aria-pressed={active}
                    className={`flex items-center gap-3 px-3.5 py-3 rounded-xl border text-left transition-colors ${
                      active
                        ? 'border-cyan-600 bg-cyan-50/80 dark:bg-cyan-950/50 text-slate-900 dark:text-white shadow-xs'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                        active
                          ? 'bg-cyan-700 text-white'
                          : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold leading-tight">
                        {label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2 & 3 Split: Easy Data Table + Live Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.15fr] gap-5 items-start">
            {/* Easy Data Table */}
            <div className="space-y-3.5">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                2. Enter Labels &amp; Numbers
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_130px] gap-2.5">
                <div>
                  <label
                    htmlFor="chart-title-input"
                    className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Chart Title (optional)
                  </label>
                  <input
                    id="chart-title-input"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Reaction Yield, Q4 Budget"
                    className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
                  />
                </div>
                <div>
                  <label
                    htmlFor="chart-unit-input"
                    className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Unit (optional)
                  </label>
                  <input
                    id="chart-unit-input"
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="%, mg/L, $"
                    className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
                  />
                </div>
              </div>

              {/* 2-Column Data Rows */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="grid grid-cols-[1fr_110px_36px] gap-2 px-3 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <span>Label (Words)</span>
                  <span>Value (Numbers)</span>
                  <span className="sr-only">Delete</span>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
                  {rows.map((row, idx) => {
                    const isBadNumber =
                      row.value.trim() !== '' && invalidSet.has(row.id);
                    return (
                      <div
                        key={row.id}
                        className="grid grid-cols-[1fr_110px_36px] gap-2 items-center px-3 py-2 bg-white dark:bg-slate-900"
                      >
                        <input
                          type="text"
                          value={row.label}
                          onChange={(e) =>
                            handleRowChange(row.id, 'label', e.target.value)
                          }
                          placeholder={`Item ${idx + 1}`}
                          aria-label={`Row ${idx + 1} label`}
                          className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600/40"
                        />
                        <input
                          type="text"
                          inputMode="decimal"
                          value={row.value}
                          onChange={(e) =>
                            handleRowChange(row.id, 'value', e.target.value)
                          }
                          placeholder="0"
                          aria-label={`Row ${idx + 1} value`}
                          className={`w-full px-2.5 py-1.5 text-sm font-mono tabular-nums rounded-md border bg-slate-50/60 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 ${
                            isBadNumber
                              ? 'border-rose-400 dark:border-rose-600 focus:ring-rose-500/40'
                              : 'border-slate-200 dark:border-slate-700 focus:ring-cyan-600/40'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => handleDeleteRow(row.id)}
                          disabled={rows.length <= 1}
                          aria-label={`Delete row ${idx + 1}`}
                          title="Delete row"
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30 disabled:pointer-events-none flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="px-3 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={handleAddRow}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-cyan-700 dark:text-cyan-400 hover:bg-cyan-50 dark:hover:bg-cyan-950/50 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Row</span>
                  </button>
                </div>
              </div>

              {error && (
                <p
                  role="alert"
                  className="text-xs text-rose-600 dark:text-rose-400"
                >
                  {error}
                </p>
              )}
            </div>

            {/* Live Preview */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                <span>3. Live Preview</span>
                <span className="font-normal text-[11px] text-slate-500 dark:text-slate-400">
                  Updates as you type
                </span>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3">
                <canvas
                  ref={canvasRef}
                  data-testid="chart-live-preview-canvas"
                  aria-label="Live chart preview"
                  className="w-full h-auto rounded-lg block bg-white shadow-xs"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleInsert()}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 text-white disabled:opacity-50 transition-colors"
          >
            {saving
              ? 'Saving Chart…'
              : isEditing
                ? 'Update Chart'
                : 'Insert Chart'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
