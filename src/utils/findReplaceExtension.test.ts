import test from 'node:test';
import assert from 'node:assert/strict';
import {findMatchesInTextSegments} from './findReplaceExtension';

test('findMatchesInTextSegments matches across inline sub/sup text nodes accurately', () => {
  // Simulates <p>Buffer H<sub>2</sub>O and H<sub>2</sub>O<sub>2</sub></p>
  // Positions: "Buffer H" @ 1..9, "2" @ 9..10, "O and H" @ 10..17, "2" @ 17..18, "O" @ 18..19, "2" @ 19..20
  const segments = [
    {text: 'Buffer H', pos: 1},
    {text: '2', pos: 9},
    {text: 'O and H', pos: 10},
    {text: '2', pos: 17},
    {text: 'O', pos: 18},
    {text: '2', pos: 19},
  ];

  const insensitive = findMatchesInTextSegments(segments, 'h2o', false);
  assert.deepEqual(insensitive, [
    {from: 8, to: 11},
    {from: 16, to: 19},
  ]);

  const sensitiveLower = findMatchesInTextSegments(segments, 'h2o', true);
  assert.deepEqual(sensitiveLower, []);

  const sensitiveExact = findMatchesInTextSegments(segments, 'H2O', true);
  assert.deepEqual(sensitiveExact, [
    {from: 8, to: 11},
    {from: 16, to: 19},
  ]);
});
