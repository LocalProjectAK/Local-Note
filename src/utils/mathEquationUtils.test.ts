import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEquationFromState,
  createDefaultEquationState,
  parseLatexToBuilderState,
  renderLatexToHtml,
} from './mathEquationUtils.ts';
import {
  htmlToFormattedPlainText,
  htmlToMarkdown,
  htmlToPlainText,
  htmlToRtf,
} from './exportUtils.ts';

test('buildEquationFromState generates expected LaTeX and Unicode fallbacks for all presets', () => {
  const sum = buildEquationFromState({
    ...createDefaultEquationState('block'),
    tab: 'sum',
    sumLower: '4',
    sumUpper: '5',
    sumBody: '',
  });
  assert.equal(sum.latex, '\\sum\\limits_{4}^{5}');
  assert.equal(sum.fallback, '∑[4→5]');

  const integral = buildEquationFromState({
    ...createDefaultEquationState('inline'),
    tab: 'integral',
    intLower: '3',
    intUpper: '4',
    intBody: 'x dx',
  });
  assert.equal(integral.latex, '\\int\\limits_{3}^{4} x dx');
  assert.equal(integral.fallback, '∫[3→4] x dx');

  const frac = buildEquationFromState({
    ...createDefaultEquationState('inline'),
    tab: 'fraction',
    fracTop: 'a',
    fracBottom: 'b',
  });
  assert.equal(frac.latex, '\\frac{a}{b}');
  assert.equal(frac.fallback, '(a)/(b)');

  const root = buildEquationFromState({
    ...createDefaultEquationState('inline'),
    tab: 'root',
    rootIndex: '3',
    rootValue: '27',
  });
  assert.equal(root.latex, '\\sqrt[3]{27}');
  assert.equal(root.fallback, '³√(27)');

  const ion = buildEquationFromState({
    ...createDefaultEquationState('inline'),
    tab: 'ion',
    ionSide: 'right',
    ionBase: 'SO',
    ionSub: '4',
    ionSup: '2-',
  });
  assert.equal(ion.latex, '\\mathrm{SO}_{4}^{2-}');
  assert.equal(ion.fallback, 'SO₄²⁻');

  const isotope = buildEquationFromState({
    ...createDefaultEquationState('inline'),
    tab: 'ion',
    ionSide: 'left',
    ionBase: 'U',
    ionSub: '92',
    ionSup: '235',
  });
  assert.equal(isotope.latex, '{}_{92}^{235}\\mathrm{U}');
  assert.equal(isotope.fallback, '²³⁵₉₂U');

  const custom = buildEquationFromState({
    ...createDefaultEquationState('block'),
    tab: 'custom',
    customLatex: 'E = mc^{2}',
  });
  assert.equal(custom.latex, 'E = mc^{2}');
  assert.equal(custom.fallback, 'E = mc²');
});

test('parseLatexToBuilderState round-trips every preset back into the right tab', () => {
  const sum = parseLatexToBuilderState('\\sum\\limits_{i=1}^{n} x_i', 'block');
  assert.equal(sum.tab, 'sum');
  assert.equal(sum.display, 'block');
  assert.equal(sum.sumLower, 'i=1');
  assert.equal(sum.sumUpper, 'n');
  assert.equal(sum.sumBody, 'x_i');

  const integral = parseLatexToBuilderState('\\int_{0}^{1} f(x)dx', 'inline');
  assert.equal(integral.tab, 'integral');
  assert.equal(integral.intLower, '0');
  assert.equal(integral.intUpper, '1');
  assert.equal(integral.intBody, 'f(x)dx');

  const frac = parseLatexToBuilderState('\\frac{x^{2}+1}{y_{0}}', 'inline');
  assert.equal(frac.tab, 'fraction');
  assert.equal(frac.fracTop, 'x^{2}+1');
  assert.equal(frac.fracBottom, 'y_{0}');

  const root = parseLatexToBuilderState('\\sqrt[4]{x}', 'inline');
  assert.equal(root.tab, 'root');
  assert.equal(root.rootIndex, '4');
  assert.equal(root.rootValue, 'x');

  const ion = parseLatexToBuilderState('\\mathrm{SO}_{4}^{2-}', 'inline');
  assert.equal(ion.tab, 'ion');
  assert.equal(ion.ionSide, 'right');
  assert.equal(ion.ionBase, 'SO');
  assert.equal(ion.ionSub, '4');
  assert.equal(ion.ionSup, '2-');

  const isotope = parseLatexToBuilderState('{}_{92}^{235}\\mathrm{U}', 'inline');
  assert.equal(isotope.tab, 'ion');
  assert.equal(isotope.ionSide, 'left');
  assert.equal(isotope.ionBase, 'U');
  assert.equal(isotope.ionSub, '92');
  assert.equal(isotope.ionSup, '235');

  const custom = parseLatexToBuilderState('\\alpha + \\beta = \\gamma', 'block');
  assert.equal(custom.tab, 'custom');
  assert.equal(custom.customLatex, '\\alpha + \\beta = \\gamma');
});

test('renderLatexToHtml renders deterministic offline KaTeX markup safely', () => {
  const html = renderLatexToHtml('\\frac{a}{b}', 'block');
  assert.ok(html.includes('katex-display'));
  assert.ok(html.includes('katex'));

  const bad = renderLatexToHtml('\\frac{a}{', 'inline');
  assert.ok(bad.includes('katex'));
});

test('export converters preserve equation Unicode fallback text', () => {
  const sampleHtml =
    '<p>Result: <span data-math-equation="true" data-latex="\\mathrm{SO}_{4}^{2-}" data-display="inline" data-fallback="SO₄²⁻" class="ln-math-equation">SO₄²⁻</span></p>' +
    '<p><span data-math-equation="true" data-latex="\\sum\\limits_{4}^{5}" data-display="block" data-fallback="∑[4→5]" class="ln-math-equation ln-math-block">∑[4→5]</span></p>';

  assert.ok(htmlToPlainText(sampleHtml).includes('SO₄²⁻'));
  assert.ok(htmlToPlainText(sampleHtml).includes('∑[4→5]'));
  assert.ok(htmlToMarkdown(sampleHtml).includes('SO₄²⁻'));
  assert.ok(htmlToMarkdown(sampleHtml).includes('∑[4→5]'));
  assert.ok(htmlToFormattedPlainText(sampleHtml).includes('SO₄²⁻'));
  assert.ok(htmlToFormattedPlainText(sampleHtml).includes('∑[4→5]'));
  const rtf = htmlToRtf(
    [{title: 'Equations', updatedAt: 1700000000000, contentHtml: sampleHtml}],
    'Equations',
  );
  // ∑ is U+2211 (8721)
  assert.ok(rtf.includes('\\u8721?'));
});
