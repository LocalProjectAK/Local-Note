import {useEffect, useMemo, useState} from 'react';
import {createPortal} from 'react-dom';
import {X} from 'lucide-react';
import {
  buildEquationFromState,
  createDefaultEquationState,
  parseLatexToBuilderState,
  renderLatexToHtml,
  type MathEquationBuilderState,
  type MathEquationDisplay,
  type MathEquationPresetTab,
} from '../utils/mathEquationUtils';
import {SymbolPicker} from './SymbolPicker';

type ModalTab = MathEquationPresetTab | 'symbols';

interface EquationBuilderModalProps {
  open: boolean;
  initialLatex?: string | null;
  initialDisplay?: MathEquationDisplay;
  isEditing?: boolean;
  recentSymbols: string[];
  onSelectSymbol: (char: string) => void;
  onSaveEquation: (payload: {
    latex: string;
    display: MathEquationDisplay;
    fallback: string;
  }) => void;
  onClose: () => void;
}

const MODAL_TABS: Array<{id: ModalTab; label: string; symbol: string}> = [
  {id: 'sum', label: 'Sum', symbol: '∑'},
  {id: 'integral', label: 'Integral', symbol: '∫'},
  {id: 'fraction', label: 'Fraction', symbol: 'a/b'},
  {id: 'root', label: 'Root', symbol: '√'},
  {id: 'ion', label: 'Ion / Isotope', symbol: 'X⁺'},
  {id: 'custom', label: 'TeX Custom', symbol: 'TeX'},
  {id: 'symbols', label: 'Symbols', symbol: 'Ω'},
];

const inputClass =
  'w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-600/40';

const labelClass =
  'block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1';

export function EquationBuilderModal({
  open,
  initialLatex = null,
  initialDisplay = 'inline',
  isEditing = false,
  recentSymbols,
  onSelectSymbol,
  onSaveEquation,
  onClose,
}: EquationBuilderModalProps) {
  const [state, setState] = useState<MathEquationBuilderState>(() =>
    createDefaultEquationState('inline'),
  );
  const [activeTab, setActiveTab] = useState<ModalTab>('sum');
  const [lastInsertedSymbol, setLastInsertedSymbol] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (!open) return;
    setLastInsertedSymbol(null);
    if (initialLatex) {
      const parsed = parseLatexToBuilderState(initialLatex, initialDisplay);
      setState(parsed);
      setActiveTab(parsed.tab);
    } else {
      const defaults = createDefaultEquationState('inline');
      setState(defaults);
      setActiveTab(defaults.tab);
    }
  }, [open, initialLatex, initialDisplay]);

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

  const built = useMemo(() => buildEquationFromState(state), [state]);
  const previewHtml = useMemo(
    () =>
      activeTab === 'symbols'
        ? ''
        : renderLatexToHtml(built.latex, state.display),
    [activeTab, built.latex, state.display],
  );

  if (!open) return null;

  const isSymbolsTab = activeTab === 'symbols';

  const update = <K extends keyof MathEquationBuilderState>(
    key: K,
    value: MathEquationBuilderState[K],
  ) => {
    setState((prev) => ({...prev, [key]: value}));
  };

  const handleSelectTab = (tabId: ModalTab) => {
    setActiveTab(tabId);
    setLastInsertedSymbol(null);
    if (tabId !== 'symbols') {
      update('tab', tabId);
    }
  };

  const handlePickSymbol = (char: string) => {
    onSelectSymbol(char);
    setLastInsertedSymbol(char);
  };

  const handleSubmit = () => {
    if (isSymbolsTab || !built.latex) return;
    onSaveEquation({
      latex: built.latex,
      display: state.display,
      fallback: built.fallback,
    });
  };

  const handleFieldKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing && built.latex) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="equation-builder-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between px-6 pt-5 pb-3 shrink-0">
          <div>
            <h2
              id="equation-builder-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {isEditing ? 'Edit Equation' : 'Symbols / Equation'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Offline scientific symbols &amp; textbook math powered by bundled KaTeX.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Symbols / Equation"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-5">
          {/* 7-Tab Bar */}
          <div
            className="grid grid-cols-4 sm:grid-cols-7 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 mb-4"
            role="tablist"
            aria-label="Symbols and equation type"
          >
            {MODAL_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectTab(tab.id)}
                  className={`px-1.5 py-1.5 rounded-md text-center transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-cyan-700 dark:text-cyan-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <div className="text-xs font-semibold leading-tight">
                    {tab.symbol}
                  </div>
                  <div className="text-[10px] leading-snug mt-0.5 truncate">
                    {tab.label}
                  </div>
                </button>
              );
            })}
          </div>

          {isSymbolsTab ? (
            <SymbolPicker
              recentSymbols={recentSymbols}
              onSelectSymbol={handlePickSymbol}
              autoFocusSearch
            />
          ) : (
            <>
              {/* Active Preset Form */}
              <div className="space-y-3 mb-4">
                {state.tab === 'sum' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="eq-sum-lower" className={labelClass}>
                        Lower limit
                      </label>
                      <input
                        id="eq-sum-lower"
                        type="text"
                        value={state.sumLower}
                        onChange={(e) => update('sumLower', e.target.value)}
                        onKeyDown={handleFieldKeyDown}
                        placeholder="e.g. i=1 or 4"
                        autoFocus
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="eq-sum-upper" className={labelClass}>
                        Upper limit
                      </label>
                      <input
                        id="eq-sum-upper"
                        type="text"
                        value={state.sumUpper}
                        onChange={(e) => update('sumUpper', e.target.value)}
                        onKeyDown={handleFieldKeyDown}
                        placeholder="e.g. n or 5"
                        className={inputClass}
                      />
                    </div>
                    <div className="col-span-2">
                      <label htmlFor="eq-sum-body" className={labelClass}>
                        Body{' '}
                        <span className="text-slate-400 font-normal">
                          (optional)
                        </span>
                      </label>
                      <input
                        id="eq-sum-body"
                        type="text"
                        value={state.sumBody}
                        onChange={(e) => update('sumBody', e.target.value)}
                        onKeyDown={handleFieldKeyDown}
                        placeholder="e.g. x_i or 2i + 1"
                        className={inputClass}
                      />
                    </div>
                  </div>
                )}

                {state.tab === 'integral' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="eq-int-lower" className={labelClass}>
                        Lower limit
                      </label>
                      <input
                        id="eq-int-lower"
                        type="text"
                        value={state.intLower}
                        onChange={(e) => update('intLower', e.target.value)}
                        onKeyDown={handleFieldKeyDown}
                        placeholder="e.g. 0 or 3"
                        autoFocus
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="eq-int-upper" className={labelClass}>
                        Upper limit
                      </label>
                      <input
                        id="eq-int-upper"
                        type="text"
                        value={state.intUpper}
                        onChange={(e) => update('intUpper', e.target.value)}
                        onKeyDown={handleFieldKeyDown}
                        placeholder="e.g. \infty or 4"
                        className={inputClass}
                      />
                    </div>
                    <div className="col-span-2">
                      <label htmlFor="eq-int-body" className={labelClass}>
                        Body{' '}
                        <span className="text-slate-400 font-normal">
                          (optional)
                        </span>
                      </label>
                      <input
                        id="eq-int-body"
                        type="text"
                        value={state.intBody}
                        onChange={(e) => update('intBody', e.target.value)}
                        onKeyDown={handleFieldKeyDown}
                        placeholder="e.g. f(x)\,dx"
                        className={inputClass}
                      />
                    </div>
                  </div>
                )}

                {state.tab === 'fraction' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="eq-frac-top" className={labelClass}>
                        Top (numerator)
                      </label>
                      <input
                        id="eq-frac-top"
                        type="text"
                        value={state.fracTop}
                        onChange={(e) => update('fracTop', e.target.value)}
                        onKeyDown={handleFieldKeyDown}
                        placeholder="e.g. a + b"
                        autoFocus
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="eq-frac-bottom" className={labelClass}>
                        Bottom (denominator)
                      </label>
                      <input
                        id="eq-frac-bottom"
                        type="text"
                        value={state.fracBottom}
                        onChange={(e) => update('fracBottom', e.target.value)}
                        onKeyDown={handleFieldKeyDown}
                        placeholder="e.g. 2"
                        className={inputClass}
                      />
                    </div>
                  </div>
                )}

                {state.tab === 'root' && (
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="eq-root-index" className={labelClass}>
                        Index{' '}
                        <span className="text-slate-400 font-normal">(opt.)</span>
                      </label>
                      <input
                        id="eq-root-index"
                        type="text"
                        value={state.rootIndex}
                        onChange={(e) => update('rootIndex', e.target.value)}
                        onKeyDown={handleFieldKeyDown}
                        placeholder="e.g. 3"
                        className={inputClass}
                      />
                    </div>
                    <div className="col-span-2">
                      <label htmlFor="eq-root-value" className={labelClass}>
                        Value
                      </label>
                      <input
                        id="eq-root-value"
                        type="text"
                        value={state.rootValue}
                        onChange={(e) => update('rootValue', e.target.value)}
                        onKeyDown={handleFieldKeyDown}
                        placeholder="e.g. x^2 + 1"
                        autoFocus
                        className={inputClass}
                      />
                    </div>
                  </div>
                )}

                {state.tab === 'ion' && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => update('ionSide', 'right')}
                        className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                          state.ionSide === 'right'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Right (Ion — e.g. SO₄²⁻)
                      </button>
                      <button
                        type="button"
                        onClick={() => update('ionSide', 'left')}
                        className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                          state.ionSide === 'left'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Left (Isotope — e.g. ²³⁵₉₂U)
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label htmlFor="eq-ion-base" className={labelClass}>
                          Base
                        </label>
                        <input
                          id="eq-ion-base"
                          type="text"
                          value={state.ionBase}
                          onChange={(e) => update('ionBase', e.target.value)}
                          onKeyDown={handleFieldKeyDown}
                          placeholder={
                            state.ionSide === 'left' ? 'e.g. U' : 'e.g. SO'
                          }
                          autoFocus
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label htmlFor="eq-ion-sub" className={labelClass}>
                          Subscript
                        </label>
                        <input
                          id="eq-ion-sub"
                          type="text"
                          value={state.ionSub}
                          onChange={(e) => update('ionSub', e.target.value)}
                          onKeyDown={handleFieldKeyDown}
                          placeholder={
                            state.ionSide === 'left' ? 'e.g. 92' : 'e.g. 4'
                          }
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label htmlFor="eq-ion-sup" className={labelClass}>
                          Superscript
                        </label>
                        <input
                          id="eq-ion-sup"
                          type="text"
                          value={state.ionSup}
                          onChange={(e) => update('ionSup', e.target.value)}
                          onKeyDown={handleFieldKeyDown}
                          placeholder={
                            state.ionSide === 'left' ? 'e.g. 235' : 'e.g. 2-'
                          }
                          className={inputClass}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {state.tab === 'custom' && (
                  <div>
                    <label htmlFor="eq-custom-latex" className={labelClass}>
                      LaTeX expression
                    </label>
                    <textarea
                      id="eq-custom-latex"
                      rows={3}
                      value={state.customLatex}
                      onChange={(e) => update('customLatex', e.target.value)}
                      placeholder="e.g. E = mc^2 \quad \text{or} \quad \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"
                      autoFocus
                      className={`${inputClass} font-mono text-xs resize-y`}
                    />
                  </div>
                )}
              </div>

              {/* Display Mode Toggle */}
              <div className="mb-4">
                <div className={labelClass}>Placement</div>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => update('display', 'inline')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      state.display === 'inline'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Inline
                  </button>
                  <button
                    type="button"
                    onClick={() => update('display', 'block')}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      state.display === 'block'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Block (Centered)
                  </button>
                </div>
              </div>

              {/* Live KaTeX Preview */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Live Preview
                  </span>
                  {built.fallback && (
                    <span
                      className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[65%]"
                      title={`Plain-text export fallback: ${built.fallback}`}
                    >
                      Export fallback: {built.fallback}
                    </span>
                  )}
                </div>
                <div
                  data-testid="equation-live-preview"
                  className={`min-h-[88px] flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 px-4 py-4 overflow-x-auto text-slate-900 dark:text-slate-100 ${
                    state.display === 'block'
                      ? 'justify-center'
                      : 'justify-start'
                  }`}
                >
                  {previewHtml ? (
                    <span
                      className={
                        state.display === 'block'
                          ? 'w-full text-center'
                          : 'text-lg'
                      }
                      dangerouslySetInnerHTML={{__html: previewHtml}}
                    />
                  ) : (
                    <span className="text-xs text-slate-400">
                      Fill in the fields above to preview your equation…
                    </span>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Fixed Footer */}
        <div className="flex items-center justify-between gap-2.5 px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
          {isSymbolsTab ? (
            <>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {lastInsertedSymbol
                  ? `Inserted "${lastInsertedSymbol}" at cursor`
                  : 'Click any symbol to insert at cursor'}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 transition-colors"
              >
                Done
              </button>
            </>
          ) : (
            <div className="flex items-center justify-end gap-2.5 w-full">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!built.latex}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-cyan-600 dark:hover:bg-cyan-700 transition-colors disabled:opacity-40 disabled:pointer-events-none"
              >
                {isEditing ? 'Update Equation' : 'Insert Equation'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
