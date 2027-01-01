import katex, {type KatexOptions} from 'katex';

export type MathEquationDisplay = 'inline' | 'block';

export type MathEquationPresetTab =
  | 'sum'
  | 'integral'
  | 'fraction'
  | 'root'
  | 'ion'
  | 'custom';

export interface MathEquationBuilderState {
  tab: MathEquationPresetTab;
  display: MathEquationDisplay;
  sumLower: string;
  sumUpper: string;
  sumBody: string;
  intLower: string;
  intUpper: string;
  intBody: string;
  fracTop: string;
  fracBottom: string;
  rootIndex: string;
  rootValue: string;
  ionBase: string;
  ionSub: string;
  ionSup: string;
  ionSide: 'right' | 'left';
  customLatex: string;
}

export interface BuiltEquation {
  latex: string;
  fallback: string;
}

const UNICODE_SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '−': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  a: 'ₐ',
  e: 'ₑ',
  h: 'ₕ',
  i: 'ᵢ',
  j: 'ⱼ',
  k: 'ₖ',
  l: 'ₗ',
  m: 'ₘ',
  n: 'ₙ',
  o: 'ₒ',
  p: 'ₚ',
  r: 'ᵣ',
  s: 'ₛ',
  t: 'ₜ',
  u: 'ᵤ',
  v: 'ᵥ',
  x: 'ₓ',
};

const UNICODE_SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '−': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  i: 'ⁱ',
  n: 'ⁿ',
};

export function toUnicodeSubscript(input: string): string {
  return Array.from(input)
    .map((ch) => UNICODE_SUBSCRIPT_MAP[ch] ?? ch)
    .join('');
}

export function toUnicodeSuperscript(input: string): string {
  return Array.from(input)
    .map((ch) => UNICODE_SUPERSCRIPT_MAP[ch] ?? ch)
    .join('');
}

export function createDefaultEquationState(
  display: MathEquationDisplay = 'inline',
): MathEquationBuilderState {
  return {
    tab: 'sum',
    display,
    sumLower: '',
    sumUpper: '',
    sumBody: '',
    intLower: '',
    intUpper: '',
    intBody: '',
    fracTop: '',
    fracBottom: '',
    rootIndex: '',
    rootValue: '',
    ionBase: '',
    ionSub: '',
    ionSup: '',
    ionSide: 'right',
    customLatex: '',
  };
}

function buildLimitExpression(
  symbolLatex: string,
  symbolUnicode: string,
  lowerRaw: string,
  upperRaw: string,
  bodyRaw: string,
): BuiltEquation {
  const lower = lowerRaw.trim();
  const upper = upperRaw.trim();
  const body = bodyRaw.trim();

  if (!lower && !upper && !body) {
    return {latex: '', fallback: ''};
  }

  let latex = `${symbolLatex}\\limits`;
  if (lower) latex += `_{${lower}}`;
  if (upper) latex += `^{${upper}}`;
  if (body) latex += ` ${body}`;

  let fallback = symbolUnicode;
  if (lower || upper) {
    fallback += `[${lower}→${upper}]`;
  }
  if (body) {
    fallback += ` ${latexToReadableFallback(body)}`;
  }

  return {latex, fallback: fallback.trim()};
}

function formatIonBaseLatex(base: string): string {
  return base.includes('\\') ? base : `\\mathrm{${base}}`;
}

export function latexToReadableFallback(latex: string): string {
  let out = latex.trim();
  if (!out) return '';

  // Handle \sum / \int with optional \limits and sub/sup
  out = out.replace(
    /\\(sum|int)(?:\\limits)?\s*(?:_\{([^{}]*)\}|_([^\s^\\]))?\s*(?:\^\{([^{}]*)\}|\^([^\s_\\]))?/g,
    (_, op: string, subB?: string, subC?: string, supB?: string, supC?: string) => {
      const sym = op === 'sum' ? '∑' : '∫';
      const lo = (subB ?? subC ?? '').trim();
      const hi = (supB ?? supC ?? '').trim();
      return lo || hi ? `${sym}[${lo}→${hi}]` : sym;
    },
  );

  // Handle \frac{a}{b} (non-nested fast pass)
  out = out.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '($1)/($2)');
  // Handle \sqrt[n]{x} and \sqrt{x}
  out = out.replace(/\\sqrt\s*\[([^\]]*)\]\s*\{([^{}]*)\}/g, (_, n: string, x: string) =>
    n.trim() ? `${toUnicodeSuperscript(n.trim())}√(${x})` : `√(${x})`,
  );
  out = out.replace(/\\sqrt\s*\{([^{}]*)\}/g, '√($1)');

  // Unwrap \mathrm{...} / \text{...}
  out = out.replace(/\\(?:mathrm|text|mathbf|mathit)\s*\{([^{}]*)\}/g, '$1');

  // Common symbols
  const replacements: Array<[RegExp, string]> = [
    [/\\infty\b/g, '∞'],
    [/\\pi\b/g, 'π'],
    [/\\alpha\b/g, 'α'],
    [/\\beta\b/g, 'β'],
    [/\\gamma\b/g, 'γ'],
    [/\\delta\b/g, 'δ'],
    [/\\Delta\b/g, 'Δ'],
    [/\\lambda\b/g, 'λ'],
    [/\\mu\b/g, 'µ'],
    [/\\sigma\b/g, 'σ'],
    [/\\theta\b/g, 'θ'],
    [/\\Omega\b/g, 'Ω'],
    [/\\pm\b/g, '±'],
    [/\\times\b/g, '×'],
    [/\\cdot\b/g, '·'],
    [/\\div\b/g, '÷'],
    [/\\leq?\b/g, '≤'],
    [/\\geq?\b/g, '≥'],
    [/\\neq\b/g, '≠'],
    [/\\approx\b/g, '≈'],
    [/\\rightarrow\b|\\to\b/g, '→'],
    [/\\rightleftharpoons\b/g, '⇌'],
    [/\\partial\b/g, '∂'],
    [/\\degree\b/g, '°'],
    [/\\limits\b/g, ''],
    [/\\left\b|\\right\b/g, ''],
    [/\\,/g, ' '],
  ];
  for (const [re, sym] of replacements) {
    out = out.replace(re, sym);
  }

  // Convert remaining simple _{...} / ^{...} to Unicode scripts
  out = out.replace(/_\{([^{}]*)\}/g, (_, s: string) => toUnicodeSubscript(s));
  out = out.replace(/\^\{([^{}]*)\}/g, (_, s: string) => toUnicodeSuperscript(s));
  out = out.replace(/\{\}/g, '');
  out = out.replace(/\s+/g, ' ').trim();
  return out || latex.trim();
}

export function buildEquationFromState(
  state: MathEquationBuilderState,
): BuiltEquation {
  switch (state.tab) {
    case 'sum':
      return buildLimitExpression(
        '\\sum',
        '∑',
        state.sumLower,
        state.sumUpper,
        state.sumBody,
      );
    case 'integral':
      return buildLimitExpression(
        '\\int',
        '∫',
        state.intLower,
        state.intUpper,
        state.intBody,
      );
    case 'fraction': {
      const top = state.fracTop.trim();
      const bottom = state.fracBottom.trim();
      if (!top && !bottom) return {latex: '', fallback: ''};
      return {
        latex: `\\frac{${top}}{${bottom}}`,
        fallback: `(${latexToReadableFallback(top)})/(${latexToReadableFallback(bottom)})`,
      };
    }
    case 'root': {
      const idx = state.rootIndex.trim();
      const val = state.rootValue.trim();
      if (!val && !idx) return {latex: '', fallback: ''};
      if (idx) {
        return {
          latex: `\\sqrt[${idx}]{${val}}`,
          fallback: `${toUnicodeSuperscript(idx)}√(${latexToReadableFallback(val)})`,
        };
      }
      return {
        latex: `\\sqrt{${val}}`,
        fallback: `√(${latexToReadableFallback(val)})`,
      };
    }
    case 'ion': {
      const base = state.ionBase.trim();
      const sub = state.ionSub.trim();
      const sup = state.ionSup.trim();
      if (!base && !sub && !sup) return {latex: '', fallback: ''};
      const baseLatex = base ? formatIonBaseLatex(base) : '';
      const subUnicode = toUnicodeSubscript(sub);
      const supUnicode = toUnicodeSuperscript(sup);

      if (state.ionSide === 'left') {
        const scriptsLatex =
          (sub ? `_{${sub}}` : '') + (sup ? `^{${sup}}` : '');
        const latex = `{}${scriptsLatex}${baseLatex}`;
        const fallback = `${supUnicode}${subUnicode}${base}`;
        return {latex, fallback};
      }

      const scriptsLatex = (sub ? `_{${sub}}` : '') + (sup ? `^{${sup}}` : '');
      const latex = `${baseLatex}${scriptsLatex}`;
      const fallback = `${base}${subUnicode}${supUnicode}`;
      return {latex, fallback};
    }
    case 'custom': {
      const latex = state.customLatex.trim();
      if (!latex) return {latex: '', fallback: ''};
      return {
        latex,
        fallback: latexToReadableFallback(latex),
      };
    }
  }
}

function readBraceGroup(
  input: string,
  startIndex: number,
): {content: string; endIndex: number} | null {
  if (input[startIndex] !== '{') return null;
  let depth = 0;
  for (let i = startIndex; i < input.length; i++) {
    const ch = input[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return {
          content: input.slice(startIndex + 1, i),
          endIndex: i + 1,
        };
      }
    }
  }
  return null;
}

function skipSpaces(input: string, index: number): number {
  let i = index;
  while (i < input.length && /\s/.test(input[i])) i++;
  return i;
}

function parseOptionalScripts(
  input: string,
  startIndex: number,
): {sub: string; sup: string; endIndex: number} {
  let i = startIndex;
  let sub = '';
  let sup = '';
  for (let pass = 0; pass < 2; pass++) {
    i = skipSpaces(input, i);
    const ch = input[i];
    if (ch !== '_' && ch !== '^') break;
    const next = skipSpaces(input, i + 1);
    const group = readBraceGroup(input, next);
    if (!group) break;
    if (ch === '_') {
      if (sub) break;
      sub = group.content;
    } else {
      if (sup) break;
      sup = group.content;
    }
    i = group.endIndex;
  }
  return {sub, sup, endIndex: i};
}

export function parseLatexToBuilderState(
  rawLatex: string,
  display: MathEquationDisplay,
): MathEquationBuilderState {
  const latex = rawLatex.trim();
  const base = createDefaultEquationState(display);
  if (!latex) return base;

  const limitMatch = latex.match(/^\\(sum|int)(?:\\limits)?(?=\s|_|\^|$)/);
  if (limitMatch) {
    const op = limitMatch[1];
    const scripts = parseOptionalScripts(latex, limitMatch[0].length);
    const body = latex.slice(scripts.endIndex).trim();
    if (op === 'sum') {
      return {
        ...base,
        tab: 'sum',
        sumLower: scripts.sub,
        sumUpper: scripts.sup,
        sumBody: body,
      };
    }
    return {
      ...base,
      tab: 'integral',
      intLower: scripts.sub,
      intUpper: scripts.sup,
      intBody: body,
    };
  }

  if (latex.startsWith('\\frac')) {
    const topStart = skipSpaces(latex, 5);
    const topGroup = readBraceGroup(latex, topStart);
    if (topGroup) {
      const botStart = skipSpaces(latex, topGroup.endIndex);
      const botGroup = readBraceGroup(latex, botStart);
      if (botGroup && skipSpaces(latex, botGroup.endIndex) === latex.length) {
        return {
          ...base,
          tab: 'fraction',
          fracTop: topGroup.content,
          fracBottom: botGroup.content,
        };
      }
    }
  }

  if (latex.startsWith('\\sqrt')) {
    let i = skipSpaces(latex, 5);
    let rootIndex = '';
    if (latex[i] === '[') {
      const closeBracket = latex.indexOf(']', i + 1);
      if (closeBracket !== -1) {
        rootIndex = latex.slice(i + 1, closeBracket);
        i = skipSpaces(latex, closeBracket + 1);
      }
    }
    const valGroup = readBraceGroup(latex, i);
    if (valGroup && skipSpaces(latex, valGroup.endIndex) === latex.length) {
      return {
        ...base,
        tab: 'root',
        rootIndex,
        rootValue: valGroup.content,
      };
    }
  }

  // Isotope: {}_{sub}^{sup}\mathrm{Base}
  if (latex.startsWith('{}')) {
    const scripts = parseOptionalScripts(latex, 2);
    const rest = latex.slice(scripts.endIndex).trim();
    const rmMatch = rest.match(/^\\mathrm\{([^{}]*)\}$/);
    const atomMatch = rmMatch
      ? rmMatch[1]
      : /^[A-Za-z0-9]+$/.test(rest)
        ? rest
        : null;
    if (atomMatch !== null && (scripts.sub || scripts.sup)) {
      return {
        ...base,
        tab: 'ion',
        ionSide: 'left',
        ionBase: atomMatch,
        ionSub: scripts.sub,
        ionSup: scripts.sup,
      };
    }
  }

  // Ion: \mathrm{Base}_{sub}^{sup}
  if (latex.startsWith('\\mathrm{')) {
    const baseGroup = readBraceGroup(latex, 7);
    if (baseGroup) {
      const scripts = parseOptionalScripts(latex, baseGroup.endIndex);
      if (
        skipSpaces(latex, scripts.endIndex) === latex.length &&
        (scripts.sub || scripts.sup || baseGroup.content)
      ) {
        return {
          ...base,
          tab: 'ion',
          ionSide: 'right',
          ionBase: baseGroup.content,
          ionSub: scripts.sub,
          ionSup: scripts.sup,
        };
      }
    }
  }

  return {
    ...base,
    tab: 'custom',
    customLatex: latex,
  };
}

export function renderLatexToHtml(
  latex: string,
  display: MathEquationDisplay,
  options?: {output?: KatexOptions['output']},
): string {
  const trimmed = latex.trim();
  if (!trimmed) return '';
  return katex.renderToString(trimmed, {
    throwOnError: false,
    displayMode: display === 'block',
    trust: false,
    strict: 'ignore',
    output: options?.output ?? 'htmlAndMathml',
  });
}

export function renderMathEquationsInHtml(
  html: string,
  options?: {output?: KatexOptions['output']},
): string {
  if (!html || !html.includes('data-math-equation')) return html;
  if (typeof DOMParser === 'undefined') return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  renderMathEquationsInContainer(doc.body, options);
  return doc.body.innerHTML;
}

/** MathML needs no fonts or CSS, so equations also show in the exported file. */
export function renderMathForHtmlFile(html: string): string {
  return renderMathEquationsInHtml(html, {output: 'mathml'});
}

export function renderMathEquationsInContainer(
  container: HTMLElement,
  options?: {output?: KatexOptions['output']},
): void {
  const nodes = container.querySelectorAll('[data-math-equation]');
  if (nodes.length === 0) return;
  for (const el of Array.from(nodes)) {
    const latex = el.getAttribute('data-latex') ?? '';
    const display: MathEquationDisplay =
      el.getAttribute('data-display') === 'block' ? 'block' : 'inline';
    const rendered = renderLatexToHtml(latex, display, options);
    if (rendered) {
      el.innerHTML = rendered;
      el.classList.add('ln-math-equation');
      if (display === 'block') {
        el.classList.add('ln-math-block');
      }
    }
  }
}

function resolveCssUrls(cssText: string, baseHref: string): string {
  return cssText.replace(/url\((['"]?)([^'")]+)\1\)/g, (match, quote, rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (
      !trimmed ||
      trimmed.startsWith('data:') ||
      trimmed.startsWith('blob:') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('#')
    ) {
      return match;
    }
    try {
      const resolved = new URL(trimmed, baseHref).href;
      return `url(${quote}${resolved}${quote})`;
    } catch {
      return match;
    }
  });
}

/**
 * Extracts loaded KaTeX CSS rules and local `@font-face` declarations from
 * `document.styleSheets` for the PDF and print copies. Tailwind rules are left
 * out because of their `oklch()` colors.
 */
export function collectKatexCssFromDocument(): string {
  if (typeof document === 'undefined') return '';
  const chunks: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    const baseHref = sheet.href || window.location.href;
    for (const rule of Array.from(rules)) {
      const text = rule.cssText;
      if (
        text.includes('KaTeX_') ||
        text.includes('.katex') ||
        text.includes('.ln-math-')
      ) {
        chunks.push(resolveCssUrls(text, baseHref));
      }
    }
  }
  return chunks.join('\n');
}
