export type SymbolCategoryId =
  | 'chemistry'
  | 'greek'
  | 'math'
  | 'scripts';

export interface ScientificSymbol {
  char: string;
  label: string;
  keywords: string;
  category: SymbolCategoryId;
}

export const SYMBOL_CATEGORIES: Array<{
  id: SymbolCategoryId;
  label: string;
}> = [
  {id: 'chemistry', label: 'Chemistry & Reactions'},
  {id: 'greek', label: 'Greek Letters'},
  {id: 'math', label: 'Math & Lab Units'},
  {id: 'scripts', label: 'Unicode Sub / Superscripts'},
];

export const SCIENTIFIC_SYMBOLS: ScientificSymbol[] = [
  // Chemistry & Reactions
  {char: '→', label: 'Right reaction arrow', keywords: 'arrow forward yields reaction', category: 'chemistry'},
  {char: '←', label: 'Left reaction arrow', keywords: 'arrow reverse back', category: 'chemistry'},
  {char: '↔', label: 'Resonance / double arrow', keywords: 'resonance arrow double', category: 'chemistry'},
  {char: '⇌', label: 'Equilibrium harpoons', keywords: 'equilibrium reversible reaction', category: 'chemistry'},
  {char: '⇄', label: 'Bidirectional arrows', keywords: 'equilibrium bidirectional', category: 'chemistry'},
  {char: '↑', label: 'Gas evolved', keywords: 'gas up precipitate arrow', category: 'chemistry'},
  {char: '↓', label: 'Precipitate formed', keywords: 'precipitate down solid arrow', category: 'chemistry'},
  {char: 'Δ', label: 'Heat / Delta change', keywords: 'delta heat change enthalpy', category: 'chemistry'},
  {char: '°C', label: 'Degrees Celsius', keywords: 'celsius temperature degree', category: 'chemistry'},
  {char: '°F', label: 'Degrees Fahrenheit', keywords: 'fahrenheit temperature degree', category: 'chemistry'},
  {char: 'K', label: 'Kelvin', keywords: 'kelvin temperature absolute', category: 'chemistry'},
  {char: '≡', label: 'Triple bond / identical', keywords: 'triple bond identical alkyne', category: 'chemistry'},
  {char: '·', label: 'Hydrate dot / radical', keywords: 'hydrate center dot radical electron', category: 'chemistry'},
  {char: '⊕', label: 'Positive charge / direct sum', keywords: 'positive charge plus circle', category: 'chemistry'},
  {char: '⊖', label: 'Negative charge / standard', keywords: 'negative charge minus circle', category: 'chemistry'},
  {char: '‡', label: 'Transition state', keywords: 'transition state activated complex dagger', category: 'chemistry'},

  // Greek Letters
  {char: 'α', label: 'alpha', keywords: 'alpha greek', category: 'greek'},
  {char: 'β', label: 'beta', keywords: 'beta greek', category: 'greek'},
  {char: 'γ', label: 'gamma', keywords: 'gamma greek', category: 'greek'},
  {char: 'δ', label: 'delta (lowercase)', keywords: 'delta partial greek', category: 'greek'},
  {char: 'ε', label: 'epsilon', keywords: 'epsilon greek', category: 'greek'},
  {char: 'ζ', label: 'zeta', keywords: 'zeta greek', category: 'greek'},
  {char: 'η', label: 'eta', keywords: 'eta viscosity efficiency greek', category: 'greek'},
  {char: 'θ', label: 'theta', keywords: 'theta angle greek', category: 'greek'},
  {char: 'λ', label: 'lambda', keywords: 'lambda wavelength greek', category: 'greek'},
  {char: 'µ', label: 'mu (micro)', keywords: 'mu micro greek', category: 'greek'},
  {char: 'ν', label: 'nu', keywords: 'nu frequency stoichiometric greek', category: 'greek'},
  {char: 'π', label: 'pi', keywords: 'pi bond constant greek', category: 'greek'},
  {char: 'ρ', label: 'rho', keywords: 'rho density resistivity greek', category: 'greek'},
  {char: 'σ', label: 'sigma', keywords: 'sigma bond standard deviation greek', category: 'greek'},
  {char: 'τ', label: 'tau', keywords: 'tau time constant torque greek', category: 'greek'},
  {char: 'φ', label: 'phi', keywords: 'phi phase quantum yield greek', category: 'greek'},
  {char: 'χ', label: 'chi', keywords: 'chi mole fraction electronegativity greek', category: 'greek'},
  {char: 'ψ', label: 'psi', keywords: 'psi wavefunction greek', category: 'greek'},
  {char: 'ω', label: 'omega (lowercase)', keywords: 'omega angular frequency greek', category: 'greek'},
  {char: 'Δ', label: 'Delta (uppercase)', keywords: 'delta uppercase change greek', category: 'greek'},
  {char: 'Σ', label: 'Sigma (uppercase)', keywords: 'sigma uppercase sum greek', category: 'greek'},
  {char: 'Ω', label: 'Omega (uppercase / Ohm)', keywords: 'omega ohm resistance uppercase greek', category: 'greek'},
  {char: 'Φ', label: 'Phi (uppercase)', keywords: 'phi uppercase flux greek', category: 'greek'},
  {char: 'Ψ', label: 'Psi (uppercase)', keywords: 'psi uppercase wavefunction greek', category: 'greek'},

  // Math & Lab Units
  {char: '±', label: 'Plus-minus', keywords: 'plus minus tolerance error uncertainty', category: 'math'},
  {char: '≈', label: 'Approximately equal', keywords: 'approx approximate', category: 'math'},
  {char: '≠', label: 'Not equal', keywords: 'not equal inequality', category: 'math'},
  {char: '≤', label: 'Less than or equal', keywords: 'less equal', category: 'math'},
  {char: '≥', label: 'Greater than or equal', keywords: 'greater equal', category: 'math'},
  {char: '∞', label: 'Infinity', keywords: 'infinity infinite', category: 'math'},
  {char: '×', label: 'Multiply / cross', keywords: 'multiply times cross', category: 'math'},
  {char: '÷', label: 'Divide', keywords: 'divide division', category: 'math'},
  {char: '√', label: 'Square root', keywords: 'square root radical', category: 'math'},
  {char: '∫', label: 'Integral', keywords: 'integral calculus', category: 'math'},
  {char: '∑', label: 'Summation', keywords: 'sum summation', category: 'math'},
  {char: '∂', label: 'Partial derivative', keywords: 'partial derivative', category: 'math'},
  {char: '∇', label: 'Nabla / gradient', keywords: 'nabla del gradient', category: 'math'},
  {char: '∝', label: 'Proportional to', keywords: 'proportional', category: 'math'},
  {char: '°', label: 'Degree', keywords: 'degree angle temperature', category: 'math'},
  {char: '‰', label: 'Per mille', keywords: 'permille parts per thousand', category: 'math'},
  {char: 'µL', label: 'Microliter', keywords: 'microliter volume unit', category: 'math'},
  {char: 'µg', label: 'Microgram', keywords: 'microgram mass unit', category: 'math'},
  {char: 'µm', label: 'Micrometer / micron', keywords: 'micrometer micron length unit', category: 'math'},
  {char: 'Å', label: 'Angstrom', keywords: 'angstrom wavelength bond length unit', category: 'math'},

  // Unicode Sub/Superscripts
  {char: '₀', label: 'Subscript 0', keywords: 'subscript zero 0', category: 'scripts'},
  {char: '₁', label: 'Subscript 1', keywords: 'subscript one 1', category: 'scripts'},
  {char: '₂', label: 'Subscript 2', keywords: 'subscript two 2', category: 'scripts'},
  {char: '₃', label: 'Subscript 3', keywords: 'subscript three 3', category: 'scripts'},
  {char: '₄', label: 'Subscript 4', keywords: 'subscript four 4', category: 'scripts'},
  {char: '₅', label: 'Subscript 5', keywords: 'subscript five 5', category: 'scripts'},
  {char: '₆', label: 'Subscript 6', keywords: 'subscript six 6', category: 'scripts'},
  {char: '₇', label: 'Subscript 7', keywords: 'subscript seven 7', category: 'scripts'},
  {char: '₈', label: 'Subscript 8', keywords: 'subscript eight 8', category: 'scripts'},
  {char: '₉', label: 'Subscript 9', keywords: 'subscript nine 9', category: 'scripts'},
  {char: '₊', label: 'Subscript +', keywords: 'subscript plus', category: 'scripts'},
  {char: '₋', label: 'Subscript -', keywords: 'subscript minus', category: 'scripts'},
  {char: '⁰', label: 'Superscript 0', keywords: 'superscript zero 0', category: 'scripts'},
  {char: '¹', label: 'Superscript 1', keywords: 'superscript one 1', category: 'scripts'},
  {char: '²', label: 'Superscript 2', keywords: 'superscript two 2 squared', category: 'scripts'},
  {char: '³', label: 'Superscript 3', keywords: 'superscript three 3 cubed', category: 'scripts'},
  {char: '⁴', label: 'Superscript 4', keywords: 'superscript four 4', category: 'scripts'},
  {char: '⁵', label: 'Superscript 5', keywords: 'superscript five 5', category: 'scripts'},
  {char: '⁶', label: 'Superscript 6', keywords: 'superscript six 6', category: 'scripts'},
  {char: '⁷', label: 'Superscript 7', keywords: 'superscript seven 7', category: 'scripts'},
  {char: '⁸', label: 'Superscript 8', keywords: 'superscript eight 8', category: 'scripts'},
  {char: '⁹', label: 'Superscript 9', keywords: 'superscript nine 9', category: 'scripts'},
  {char: '⁺', label: 'Superscript +', keywords: 'superscript plus cation', category: 'scripts'},
  {char: '⁻', label: 'Superscript -', keywords: 'superscript minus anion', category: 'scripts'},
];
