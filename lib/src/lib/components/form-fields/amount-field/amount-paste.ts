import { getSeparatorCount } from './amount.helpers';

/**
 * Reads a pasted amount, whose separators may follow any locale, into digits with an optional leading minus and
 * a point as the decimal separator. Spaces and apostrophes are grouping. With both a comma and a point, the last
 * one is the decimal separator; a separator that occurs more than once is grouping. A single one is the decimal
 * separator, the same as when typing, unless it is the locale's `groupSeparator` between a whole number of one to
 * three digits and exactly three digits, the way the locale shows a thousand. Returns `null` when the text is not
 * a number. Internal to `AmountInputDirective`, not exported from the library.
 *
 * @example
 * normalizePastedAmount('1.234,56'); // '1234.56'
 * normalizePastedAmount('0,84'); // '0.84'
 * normalizePastedAmount('1.500', '.'); // '1500'
 * normalizePastedAmount('1.500', ','); // '1.5'
 */
export function normalizePastedAmount(value: string, groupSeparator?: string): string | null {
  const text = value?.replace(/[\s'’]/g, '') ?? '';
  const commaCount = getSeparatorCount(text, ',');
  const pointCount = getSeparatorCount(text, '\\.');
  let decimal: ',' | '.' | null = null;
  if (commaCount && pointCount) {
    decimal = text.lastIndexOf(',') > text.lastIndexOf('.') ? ',' : '.';
  } else if (commaCount + pointCount === 1) {
    const separator = commaCount ? ',' : '.';
    const isThousand = separator === groupSeparator && /^-?[1-9]\d{0,2}[.,]\d{3}$/.test(text);
    decimal = isThousand ? null : separator;
  }
  if (decimal && getSeparatorCount(text, decimal === '.' ? '\\.' : ',') > 1) {
    return null;
  }
  const normalized = [...text].map(c => (c === decimal ? '.' : c === ',' || c === '.' ? '' : c)).join('');
  return /^-?(\d+(\.\d*)?|\.\d+)$/.test(normalized) ? normalized : null;
}
