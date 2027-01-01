import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNiceAxisBounds,
  computePieSlices,
  formatChartValue,
  normalizeChartRows,
  parseChartSpec,
  parseNumericValue,
  serializeChartSpec,
} from './chartUtils';

test('parseNumericValue handles commas, currency signs, decimals, negatives, and rejects blanks', () => {
  assert.equal(parseNumericValue('42'), 42);
  assert.equal(parseNumericValue(' 1,250.5 '), 1250.5);
  assert.equal(parseNumericValue('$99.25'), 99.25);
  assert.equal(parseNumericValue('-12.5'), -12.5);
  assert.equal(parseNumericValue(''), null);
  assert.equal(parseNumericValue('abc'), null);
  assert.equal(parseNumericValue('3,5'), 3.5);
  assert.equal(parseNumericValue('0,1234'), 0.1234);
  assert.equal(parseNumericValue('1,250'), 1250);
  assert.equal(parseNumericValue('1,250,000'), 1250000);
});

test('formatChartValue formats prefix currencies, tight suffixes, and spaced scientific units', () => {
  assert.equal(formatChartValue(42, '%'), '42%');
  assert.equal(formatChartValue(37.5, '°C'), '37.5°C');
  assert.equal(formatChartValue(125.5, '$'), '$125.5');
  assert.equal(formatChartValue(-20, '$'), '-$20');
  assert.equal(formatChartValue(18.2, 'mg/L'), '18.2 mg/L');
  assert.equal(formatChartValue(10, ''), '10');
});

test('computeNiceAxisBounds anchors non-negative charts at 0 and generates monotonic ticks', () => {
  const b1 = computeNiceAxisBounds([12, 48, 67]);
  assert.equal(b1.min, 0);
  assert.ok(b1.max >= 67);
  assert.equal(b1.ticks[0], 0);
  assert.ok(b1.ticks[b1.ticks.length - 1] >= 67);

  const b2 = computeNiceAxisBounds([-15, 30]);
  assert.ok(b2.min <= -15);
  assert.ok(b2.max >= 30);
  assert.ok(b2.ticks.includes(0));
});

test('computePieSlices produces percentages summing to 100 and ignores empty/zero totals', () => {
  const slices = computePieSlices([
    {label: 'A', value: 25},
    {label: 'B', value: 75},
  ]);
  assert.equal(slices.length, 2);
  assert.equal(slices[0].percent, 25);
  assert.equal(slices[1].percent, 75);
  assert.ok(Math.abs(slices[1].endAngle - slices[0].startAngle - Math.PI * 2) < 1e-9);

  assert.deepEqual(computePieSlices([{label: 'Zero', value: 0}]), []);
});

test('serializeChartSpec and parseChartSpec round-trip cleanly and reject invalid input', () => {
  const raw = serializeChartSpec({
    version: 1,
    type: 'line',
    title: '  Yield Curve  ',
    unit: ' % ',
    rows: [
      {label: 'Run 1', value: 82.5},
      {label: 'Run 2', value: 91},
    ],
  });
  const parsed = parseChartSpec(raw);
  assert.ok(parsed);
  assert.equal(parsed.type, 'line');
  assert.equal(parsed.title, 'Yield Curve');
  assert.equal(parsed.unit, '%');
  assert.equal(parsed.rows.length, 2);
  assert.equal(parseChartSpec('not json'), null);
  assert.equal(parseChartSpec('{"type":"radar","rows":[]}'), null);
});

test('normalizeChartRows fills blank labels and tracks invalid rows', () => {
  const res = normalizeChartRows([
    {id: '1', label: '', value: '15'},
    {id: '2', label: 'Bad', value: 'nope'},
  ]);
  assert.deepEqual(res.validRows, [{label: 'Item 1', value: 15}]);
  assert.deepEqual(res.invalidRowIds, ['2']);
});
