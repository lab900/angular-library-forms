import { normalizePastedAmount } from './amount-paste';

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
