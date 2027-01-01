export type UnitCategory = 'temperature' | 'mass' | 'volume' | 'length';

export interface UnitDefinition {
  id: string;
  label: string;
  symbol: string;
  /** Factor to multiply value by to convert to the category base unit (unused for temperature). */
  toBase?: number;
}

export interface UnitCategoryDefinition {
  id: UnitCategory;
  label: string;
  defaultFrom: string;
  defaultTo: string;
  units: UnitDefinition[];
}

export const UNIT_CATEGORIES: UnitCategoryDefinition[] = [
  {
    id: 'temperature',
    label: 'Temp',
    defaultFrom: 'C',
    defaultTo: 'F',
    units: [
      {id: 'C', label: 'Celsius (°C)', symbol: '°C'},
      {id: 'F', label: 'Fahrenheit (°F)', symbol: '°F'},
      {id: 'K', label: 'Kelvin (K)', symbol: 'K'},
    ],
  },
  {
    id: 'mass',
    label: 'Mass',
    defaultFrom: 'g',
    defaultTo: 'mg',
    units: [
      {id: 'ug', label: 'Microgram (µg)', symbol: 'µg', toBase: 1e-6},
      {id: 'mg', label: 'Milligram (mg)', symbol: 'mg', toBase: 1e-3},
      {id: 'g', label: 'Gram (g)', symbol: 'g', toBase: 1},
      {id: 'kg', label: 'Kilogram (kg)', symbol: 'kg', toBase: 1e3},
      {id: 'oz', label: 'Ounce (oz)', symbol: 'oz', toBase: 28.349523125},
      {id: 'lb', label: 'Pound (lb)', symbol: 'lb', toBase: 453.59237},
    ],
  },
  {
    id: 'volume',
    label: 'Volume',
    defaultFrom: 'mL',
    defaultTo: 'L',
    units: [
      {id: 'uL', label: 'Microliter (µL)', symbol: 'µL', toBase: 1e-6},
      {id: 'mL', label: 'Milliliter (mL)', symbol: 'mL', toBase: 1e-3},
      {id: 'L', label: 'Liter (L)', symbol: 'L', toBase: 1},
      {
        id: 'fl_oz',
        label: 'Fluid oz (US)',
        symbol: 'fl oz',
        toBase: 0.0295735295625,
      },
      {id: 'gal', label: 'Gallon (US)', symbol: 'gal', toBase: 3.785411784},
    ],
  },
  {
    id: 'length',
    label: 'Length',
    defaultFrom: 'mm',
    defaultTo: 'in',
    units: [
      {id: 'nm', label: 'Nanometer (nm)', symbol: 'nm', toBase: 1e-9},
      {id: 'um', label: 'Micrometer (µm)', symbol: 'µm', toBase: 1e-6},
      {id: 'mm', label: 'Millimeter (mm)', symbol: 'mm', toBase: 1e-3},
      {id: 'cm', label: 'Centimeter (cm)', symbol: 'cm', toBase: 1e-2},
      {id: 'm', label: 'Meter (m)', symbol: 'm', toBase: 1},
      {id: 'in', label: 'Inch (in)', symbol: 'in', toBase: 0.0254},
      {id: 'ft', label: 'Foot (ft)', symbol: 'ft', toBase: 0.3048},
    ],
  },
];

export const HIGHLIGHT_SWATCHES = [
  {id: 'yellow', label: 'Yellow highlight', color: '#fef08a'},
  {id: 'green', label: 'Green highlight', color: '#bbf7d0'},
  {id: 'blue', label: 'Blue highlight', color: '#bfdbfe'},
  {id: 'pink', label: 'Pink highlight', color: '#fbcfe8'},
] as const;

export interface ConversionResult {
  value: number | null;
  formatted: string;
  expression: string;
  warning: string | null;
}

const ABSOLUTE_ZERO_K = 0;
const ABSOLUTE_ZERO_EPSILON = 1e-9;

function getCategory(category: UnitCategory): UnitCategoryDefinition {
  const found = UNIT_CATEGORIES.find((c) => c.id === category);
  if (!found) {
    throw new Error(`Unknown unit category: ${category}`);
  }
  return found;
}

function toKelvin(value: number, unitId: string): number {
  if (unitId === 'C') return value + 273.15;
  if (unitId === 'F') return ((value - 32) * 5) / 9 + 273.15;
  return value;
}

function fromKelvin(kelvin: number, unitId: string): number {
  if (unitId === 'C') return kelvin - 273.15;
  if (unitId === 'F') return ((kelvin - 273.15) * 9) / 5 + 32;
  return kelvin;
}

/**
 * Formats numbers cleanly without floating-point artifacts like
 * 0.00000000000002 or 76.99999999999999, using scientific notation for
 * very small or very large lab values.
 */
export function formatConvertedValue(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0 || Math.abs(value) < 1e-12) return '0';

  const abs = Math.abs(value);
  if (abs < 1e-4 || abs >= 1e9) {
    const exp = value.toExponential(4);
    const [mantissa, exponent] = exp.split('e');
    const cleanMantissa = mantissa.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
    return `${cleanMantissa}e${exponent}`;
  }

  // Round to 10 significant digits first to scrub binary float noise, then cap decimals cleanly
  const scrubbed = Number(value.toPrecision(10));
  if (Math.abs(scrubbed) < 1e-12) return '0';
  const maxDecimals = abs >= 1000 ? 4 : abs >= 1 ? 6 : 8;
  return scrubbed
    .toFixed(maxDecimals)
    .replace(/(\.\d*?[1-9])0+$/, '$1')
    .replace(/\.0+$/, '');
}

export function convertUnitValue(
  category: UnitCategory,
  rawInput: string,
  fromUnitId: string,
  toUnitId: string,
): ConversionResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {value: null, formatted: '', expression: '', warning: null};
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return {
      value: null,
      formatted: '',
      expression: '',
      warning: 'Enter a valid number.',
    };
  }

  const cat = getCategory(category);
  const fromUnit = cat.units.find((u) => u.id === fromUnitId);
  const toUnit = cat.units.find((u) => u.id === toUnitId);
  if (!fromUnit || !toUnit) {
    return {value: null, formatted: '', expression: '', warning: null};
  }

  let warning: string | null = null;
  let result: number;

  if (category === 'temperature') {
    const kelvin = toKelvin(parsed, fromUnit.id);
    if (kelvin < ABSOLUTE_ZERO_K - ABSOLUTE_ZERO_EPSILON) {
      warning =
        'Below absolute zero (0 K / −273.15 °C / −459.67 °F). Result is theoretical.';
    }
    result = fromUnit.id === toUnit.id ? parsed : fromKelvin(kelvin, toUnit.id);
  } else {
    const fromFactor = fromUnit.toBase ?? 1;
    const toFactor = toUnit.toBase ?? 1;
    result =
      fromUnit.id === toUnit.id ? parsed : (parsed * fromFactor) / toFactor;
  }

  const formattedInput = formatConvertedValue(parsed);
  const formatted = formatConvertedValue(result);
  const expression = `${formattedInput} ${fromUnit.symbol} = ${formatted} ${toUnit.symbol}`;

  return {
    value: result,
    formatted,
    expression,
    warning,
  };
}
