import {
  amountToNumber,
  formatAmountWithoutRounding,
  getAmountFormatter,
  getDecimalSeparator,
  getSeparatorCount,
  getThousandSeparator,
  normalizePastedAmount,
} from './amount.helpers';

describe('Amount Helpers', () => {
  it('getSeparatorCount returns correct count for commas', () => {
    expect(getSeparatorCount('1,234,567', ',')).toBe(2);
  });

  it('getSeparatorCount returns correct count for periods', () => {
    expect(getSeparatorCount('1.234.567', '\\.')).toBe(2);
  });

  it('amountToNumber converts valid string with comma to number', () => {
    expect(amountToNumber('1,234')).toBe(1.234);
  });

  it('amountToNumber converts valid string with period to number', () => {
    expect(amountToNumber('1.234')).toBe(1.234);
  });

  it('amountToNumber returns null for string with multiple separators', () => {
    expect(amountToNumber('1,234.567')).toBeNull();
  });

  it('amountToNumber returns null for invalid number string', () => {
    expect(amountToNumber('abc')).toBeNull();
  });

  it('amountToNumber returns null for empty string', () => {
    expect(amountToNumber('')).toBeNull();
  });

  it('getAmountFormatter formats number correctly with default options', () => {
    const formatter = getAmountFormatter('en-US');
    expect(formatter.format(1234.56)).toBe('1,234.56');
  });

  it('formatAmountWithoutRounding formats number without rounding', () => {
    const formatter = getAmountFormatter('en-US', { maxDecimals: 2 });
    expect(formatAmountWithoutRounding(1234.567, formatter, 2)).toBe('1,234.56');
  });

  it('getDecimalSeparator returns correct separator for locale', () => {
    expect(getDecimalSeparator('en-US')).toBe('.');
  });

  it('getThousandSeparator returns correct separator for locale', () => {
    expect(getThousandSeparator('en-US')).toBe(',');
  });

  describe('normalizePastedAmount', () => {
    it.each([
      ['0,84', '0.84'],
      ['0.84', '0.84'],
      ['1.234,56', '1234.56'],
      ['1,234.56', '1234.56'],
      ['1.234.567', '1234567'],
      ['1,234,567', '1234567'],
      ['1 234,56', '1234.56'],
      ['1 234,56', '1234.56'],
      ['1 234,56', '1234.56'],
      ["1'234.56", '1234.56'],
      [' 12 ', '12'],
      ['-12,5', '-12.5'],
      [',5', '.5'],
      ['5,', '5.'],
    ])('reads "%s" as "%s"', (value, expected) => {
      expect(normalizePastedAmount(value)).toBe(expected);
    });

    it.each([
      ['1.500', '.', '1500'],
      ['1,500', ',', '1500'],
      ['-12.345', '.', '-12345'],
      ['999.000', '.', '999000'],
      ['1.500', ',', '1.500'],
      ['1,500', '.', '1.500'],
      ['0.500', '.', '0.500'],
      ['1.5000', '.', '1.5000'],
      ['1.50', '.', '1.50'],
      ['1234.567', '.', '1234.567'],
    ])('reads "%s" with group separator "%s" as "%s"', (value, groupSeparator, expected) => {
      expect(normalizePastedAmount(value, groupSeparator)).toBe(expected);
    });

    it.each(['', '  ', 'abc', '12a', '€12', '1,2,3.4.5', '1.2.3,4,5', '--1', '1-2', ',', '-'])(
      'returns null for "%s"',
      value => {
        expect(normalizePastedAmount(value)).toBeNull();
      }
    );
  });
});
