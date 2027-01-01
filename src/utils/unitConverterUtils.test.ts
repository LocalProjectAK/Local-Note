import assert from 'node:assert/strict';
import test from 'node:test';
import {
  convertUnitValue,
  formatConvertedValue,
  HIGHLIGHT_SWATCHES,
} from './unitConverterUtils';

test('formatConvertedValue strips floating-point noise and uses scientific notation for tiny lab values', () => {
  assert.equal(formatConvertedValue(0), '0');
  assert.equal(formatConvertedValue(-0), '0');
  assert.equal(formatConvertedValue(2e-14), '0');
  assert.equal(formatConvertedValue(77.00000000000001), '77');
  assert.equal(formatConvertedValue(1.23e-6), '1.23e-6');
  assert.equal(formatConvertedValue(1.5e9), '1.5e+9');
  assert.equal(formatConvertedValue(3.1415926535), '3.141593');
});

test('temperature conversion handles standard points and warns below absolute zero', () => {
  const boil = convertUnitValue('temperature', '25', 'C', 'F');
  assert.equal(boil.formatted, '77');
  assert.equal(boil.expression, '25 °C = 77 °F');
  assert.equal(boil.warning, null);

  const absZero = convertUnitValue('temperature', '-273.15', 'C', 'K');
  assert.equal(absZero.formatted, '0');
  assert.equal(absZero.warning, null);

  const belowZero = convertUnitValue('temperature', '-300', 'C', 'K');
  assert.ok(belowZero.warning && belowZero.warning.includes('absolute zero'));
});

test('mass, volume, and length conversions produce accurate lab values', () => {
  const mass = convertUnitValue('mass', '1', 'g', 'mg');
  assert.equal(mass.expression, '1 g = 1000 mg');

  const oz = convertUnitValue('mass', '1', 'oz', 'g');
  assert.equal(oz.formatted, '28.349523');

  const vol = convertUnitValue('volume', '1', 'mL', 'uL');
  assert.equal(vol.expression, '1 mL = 1000 µL');

  const gal = convertUnitValue('volume', '1', 'gal', 'L');
  assert.equal(gal.formatted, '3.785412');

  const len = convertUnitValue('length', '1', 'in', 'mm');
  assert.equal(len.expression, '1 in = 25.4 mm');

  const nm = convertUnitValue('length', '500', 'nm', 'um');
  assert.equal(nm.expression, '500 nm = 0.5 µm');
});

test('highlight swatches expose the 4 exact pastel hex values', () => {
  assert.deepEqual(
    HIGHLIGHT_SWATCHES.map((s) => s.color),
    ['#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8'],
  );
});
