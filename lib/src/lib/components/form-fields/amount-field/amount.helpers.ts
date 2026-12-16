import { AmountOptions } from './amount-field.model';

export function getSeparatorCount(value: string, separator: string): number {
  return value?.match(new RegExp(separator, 'g'))?.length ?? 0;
}

export function amountToNumber(value: string): number | null {
  if (value?.length) {
    const commaCount = getSeparatorCount(value, ',');
    const pointCount = getSeparatorCount(value, '\\.');
    // the input value can only contain one separator sign
    if (commaCount + pointCount > 1) {
      return null;
    }
    // replace comma by point to validate the string as a valid number
    if (!pointCount && commaCount) {
      value = value.replace(',', '.');
    }
    if (Number.isNaN(+value)) {
      return null;
    }
    return +value;
  }
  return null;
}

/** Formatters per locale and decimals, so a grid with hundreds of amounts builds each one once. */
const formatters = new Map<string, Intl.NumberFormat>();
/** The decimal and thousand separator per locale. */
const separators = new Map<string, { decimal: string; group: string }>();

/** A shared formatter for the locale and decimals. */
export function getAmountFormatter(locale: string, options?: AmountOptions): Intl.NumberFormat {
  const key = `${locale}|${options?.maxDecimals}|${options?.minDecimals}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      maximumFractionDigits: options?.maxDecimals,
      minimumFractionDigits: options?.minDecimals,
    });
    formatters.set(key, formatter);
  }
  return formatter;
}

export function formatAmountWithoutRounding(value: number, formatter: Intl.NumberFormat, max = 0): string {
  const re = new RegExp('^-?\\d+(?:\\.\\d{0,' + (max || -1) + '})?');
  const match = value.toString().match(re);
  return match ? formatter.format(+match[0]) : '';
}

/**
 * Reads the separators from a formatted million: some locales, such as `es-ES` and `pl`, don't group 4 digits, so
 * `1000` holds no thousand separator.
 */
function getSeparators(locale: string): { decimal: string; group: string } {
  let result = separators.get(locale);
  if (!result) {
    const parts = new Intl.NumberFormat(locale).formatToParts(1000000.1);
    result = {
      decimal: parts.find(part => part.type === 'decimal')?.value ?? '.',
      group: parts.find(part => part.type === 'group')?.value ?? '',
    };
    separators.set(locale, result);
  }
  return result;
}

export function getDecimalSeparator(locale: string): string {
  return getSeparators(locale).decimal;
}

/** The locale's thousand separator, or an empty string when the locale doesn't group. */
export function getThousandSeparator(locale: string): string {
  return getSeparators(locale).group;
}
