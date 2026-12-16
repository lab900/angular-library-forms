import { Component, LOCALE_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { AmountInputDirective } from './amount-input.directive';

@Component({
  template: `<input type="text" lab900AmountInput [formControl]="control" [maxDecimals]="maxDecimals" />`,
  imports: [ReactiveFormsModule, AmountInputDirective],
})
class AmountHostComponent {
  public readonly control = new FormControl<number | string | null | undefined>(null);
  public maxDecimals: number | undefined = 4;
}

/**
 * The input used to switch to `type="number"` on focus and read `valueAsNumber` on blur, so the browser's
 * language decided how a typed comma was read: in an English Chromium "0,84" was kept as 84. These specs type,
 * paste and blur the way a user does and check the control value and the text.
 */
describe('AmountInputDirective', () => {
  let fixture: ComponentFixture<AmountHostComponent>;
  let host: AmountHostComponent;
  let input: HTMLInputElement;

  const setup = (locale: string, maxDecimals: number | undefined = 4): void => {
    TestBed.configureTestingModule({
      imports: [AmountHostComponent],
      providers: [{ provide: LOCALE_ID, useValue: locale }],
    });
    fixture = TestBed.createComponent(AmountHostComponent);
    host = fixture.componentInstance;
    host.maxDecimals = maxDecimals;
    fixture.detectChanges();
    input = fixture.debugElement.query(By.css('input')).nativeElement;
  };

  const focus = (): void => {
    input.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
  };

  const blur = (): void => {
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };

  /** Types the text one character at a time, appending to what the input holds. */
  const type = (text: string): void => {
    for (const char of text) {
      input.value += char;
      input.setSelectionRange(input.value.length, input.value.length);
      input.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();
  };

  const clear = (): void => {
    input.value = '';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  const paste = (text: string): Event => {
    const event = new Event('paste', { cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
    input.dispatchEvent(event);
    fixture.detectChanges();
    return event;
  };

  describe.each([
    { locale: 'nl-BE', separator: ',', formatted: '1.234,5' },
    { locale: 'en-US', separator: '.', formatted: '1,234.5' },
  ])('in $locale', ({ locale, separator, formatted }) => {
    beforeEach(() => setup(locale));

    it('reads a typed comma as the decimal separator', () => {
      focus();
      type('0,84');
      expect(host.control.value).toBe(0.84);
      blur();
      expect(host.control.value).toBe(0.84);
      expect(input.value).toBe(`0${separator}84`);
    });

    it('reads a typed point as the decimal separator', () => {
      focus();
      type('0.85');
      expect(host.control.value).toBe(0.85);
      blur();
      expect(input.value).toBe(`0${separator}85`);
    });

    it('updates the control as it is typed, before blur', () => {
      focus();
      type('2,');
      expect(host.control.value).toBe(2);
      type('5');
      expect(host.control.value).toBe(2.5);
    });

    it('updates the control only when the number changes', () => {
      focus();
      type('2');
      const changes: unknown[] = [];
      host.control.valueChanges.subscribe(v => changes.push(v));
      type(',50');
      expect(changes).toEqual([2.5]);
    });

    it('never switches the input to type="number"', () => {
      expect(input.type).toBe('text');
      expect(input.getAttribute('inputmode')).toBe('decimal');
      focus();
      expect(input.type).toBe('text');
      expect(input.hasAttribute('step')).toBe(false);
      blur();
      expect(input.type).toBe('text');
    });

    it('shows the plain number with the locale separator while focused and the formatted amount on blur', () => {
      host.control.setValue(1234.5);
      fixture.detectChanges();
      expect(input.value).toBe(formatted);
      focus();
      expect(input.value).toBe(`1234${separator}5`);
      blur();
      expect(input.value).toBe(formatted);
      expect(host.control.value).toBe(1234.5);
    });

    it('keeps the value when the field is focused and left without typing', () => {
      host.control.setValue(0.84);
      fixture.detectChanges();
      focus();
      blur();
      expect(host.control.value).toBe(0.84);
      expect(input.value).toBe(`0${separator}84`);
    });

    it('accepts a negative amount', () => {
      focus();
      type('-1,5');
      expect(host.control.value).toBe(-1.5);
    });

    it('reads a minus or a separator on its own as empty', () => {
      focus();
      type('-');
      expect(host.control.value).toBeNull();
      clear();
      type(',');
      expect(host.control.value).toBeNull();
      blur();
      expect(input.value).toBe('');
    });

    it('sets the control to null when the text is cleared', () => {
      host.control.setValue(12);
      fixture.detectChanges();
      focus();
      clear();
      expect(host.control.value).toBeNull();
      blur();
      expect(host.control.value).toBeNull();
      expect(input.value).toBe('');
    });

    it('marks the control as touched on blur', () => {
      focus();
      expect(host.control.touched).toBe(false);
      blur();
      expect(host.control.touched).toBe(true);
    });
  });

  describe('refusing input that cannot be read', () => {
    beforeEach(() => setup('nl-BE'));

    it.each(['a', 'e', ' ', '+', '€'])('refuses "%s"', char => {
      focus();
      type('12');
      type(char);
      expect(input.value).toBe('12');
      expect(host.control.value).toBe(12);
    });

    it('refuses a second decimal separator', () => {
      focus();
      type('1,2,');
      expect(input.value).toBe('1,2');
      type('.');
      expect(input.value).toBe('1,2');
      expect(host.control.value).toBe(1.2);
    });

    it('refuses a minus that is not in front', () => {
      focus();
      type('12-');
      expect(input.value).toBe('12');
      expect(host.control.value).toBe(12);
    });

    it.each([
      ['1,5.', '1,5', 1.5],
      ['1.234,', '1.234', 1.234],
      ['1.234.', '1.234', 1.234],
    ])('refuses the second separator of "%s"', (typed, text, value) => {
      focus();
      type(typed);
      expect(input.value).toBe(text);
      expect(host.control.value).toBe(value);
    });

    it('puts the caret back where the refused character was typed', () => {
      focus();
      type('125');
      input.value = '1x25';
      input.setSelectionRange(2, 2);
      input.dispatchEvent(new Event('input'));
      expect(input.value).toBe('125');
      expect(input.selectionStart).toBe(1);
      expect(host.control.value).toBe(125);
    });

    it('does not emit a value when a keystroke is refused', () => {
      focus();
      type('7');
      const changes: unknown[] = [];
      host.control.valueChanges.subscribe(v => changes.push(v));
      type('x');
      expect(changes).toEqual([]);
    });
  });

  /** A typed point or comma is always the decimal separator, also where the locale groups thousands with it. */
  describe('typing the thousand separator of the locale', () => {
    it('reads a point in nl-BE as the decimal separator', () => {
      setup('nl-BE');
      focus();
      type('1.234');
      expect(host.control.value).toBe(1.234);
      blur();
      expect(input.value).toBe('1,234');
    });

    it('reads a comma in en-US as the decimal separator', () => {
      setup('en-US');
      focus();
      type('1,234');
      expect(host.control.value).toBe(1.234);
      blur();
      expect(input.value).toBe('1.234');
    });

    it('cuts "1.234,5" in a 2-decimal field to 1.23', () => {
      setup('nl-BE', 2);
      focus();
      type('1.234,5');
      expect(input.value).toBe('1.23');
      expect(host.control.value).toBe(1.23);
    });

    it('reads a separator in a whole-number field as the decimal separator and cuts what follows', () => {
      setup('nl-BE', 0);
      focus();
      type('1.234');
      expect(input.value).toBe('1.');
      expect(host.control.value).toBe(1);
      blur();
      expect(input.value).toBe('1');
    });
  });

  describe('maxDecimals', () => {
    it('cuts the decimals typed after the maximum', () => {
      setup('nl-BE', 2);
      focus();
      type('1,2345');
      expect(input.value).toBe('1,23');
      expect(host.control.value).toBe(1.23);
      blur();
      expect(input.value).toBe('1,23');
    });

    it('cuts decimals after a point the same way', () => {
      setup('en-US', 2);
      focus();
      type('1.2345');
      expect(input.value).toBe('1.23');
      expect(host.control.value).toBe(1.23);
    });

    it('keeps the integer part with maxDecimals 0 instead of joining the decimals to it', () => {
      setup('nl-BE', 0);
      focus();
      type('2,5');
      expect(input.value).toBe('2,');
      expect(host.control.value).toBe(2);
      blur();
      expect(input.value).toBe('2');
    });

    it('reads "2,50" in an en-US field with maxDecimals 0 as 2, not 250', () => {
      setup('en-US', 0);
      focus();
      type('2,50');
      expect(host.control.value).toBe(2);
      blur();
      expect(input.value).toBe('2');
    });

    it('keeps the caret after a digit typed in the decimals when the last one is cut', () => {
      setup('nl-BE', 2);
      focus();
      type('1,23');
      input.value = '1,523';
      input.setSelectionRange(3, 3);
      input.dispatchEvent(new Event('input'));
      expect(input.value).toBe('1,52');
      expect(input.selectionStart).toBe(3);
      expect(host.control.value).toBe(1.52);
    });

    it('cuts the digits after a point straight away', () => {
      setup('nl-BE', 2);
      focus();
      type('1.234');
      expect(input.value).toBe('1.23');
      expect(host.control.value).toBe(1.23);
      blur();
      expect(input.value).toBe('1,23');
    });

    it('formats a written value to the maximum without rounding', () => {
      setup('nl-BE', 2);
      host.control.setValue(1.239);
      fixture.detectChanges();
      expect(input.value).toBe('1,23');
    });

    it('shows the same decimals while focused as on blur, and keeps the value when nothing is typed', () => {
      setup('nl-BE', 2);
      host.control.setValue(1.239);
      fixture.detectChanges();
      focus();
      expect(input.value).toBe('1,23');
      blur();
      expect(host.control.value).toBe(1.239);
    });

    it('drops trailing zeroes from the edit text', () => {
      setup('nl-BE', 4);
      host.control.setValue(1.5);
      fixture.detectChanges();
      focus();
      expect(input.value).toBe('1,5');
    });

    it('hides floating point noise while focused without maxDecimals', () => {
      setup('nl-BE');
      host.maxDecimals = undefined;
      fixture.detectChanges();
      host.control.setValue(0.1 + 0.2);
      fixture.detectChanges();
      focus();
      expect(input.value).toBe('0,3');
    });
  });

  describe('writeValue', () => {
    beforeEach(() => setup('nl-BE'));

    it.each([null, undefined])('shows %s as an empty input', value => {
      host.control.setValue(12);
      fixture.detectChanges();
      host.control.setValue(value);
      fixture.detectChanges();
      expect(input.value).toBe('');
    });

    it('shows NaN as an empty input', () => {
      host.control.setValue(Number.NaN);
      fixture.detectChanges();
      expect(input.value).toBe('');
    });

    it('reads a numeric string', () => {
      host.control.setValue('12.5');
      fixture.detectChanges();
      expect(input.value).toBe('12,5');
      focus();
      expect(input.value).toBe('12,5');
    });

    it('reads a numeric string with spaces around it', () => {
      host.control.setValue(' 1500 ');
      fixture.detectChanges();
      expect(input.value).toBe('1.500');
    });

    it.each(['', '  '])('shows the empty string "%s" as an empty input', value => {
      host.control.setValue(value);
      fixture.detectChanges();
      expect(input.value).toBe('');
    });

    it('reads a string with a decimal comma, also once focused', () => {
      host.control.setValue('0,84');
      fixture.detectChanges();
      expect(input.value).toBe('0,84');
      focus();
      expect(input.value).toBe('0,84');
      blur();
      expect(input.value).toBe('0,84');
    });

    it.each(['n/a', '1.234,5', '1e3', '0x10'])('shows "%s", which is no JavaScript number, as it is', value => {
      host.control.setValue(value);
      fixture.detectChanges();
      expect(input.value).toBe(value);
      expect(host.control.value).toBe(value);
    });

    it('leaves the text alone when the control is set to the value it already holds while typing', () => {
      focus();
      type('0,');
      host.control.setValue(0);
      fixture.detectChanges();
      expect(input.value).toBe('0,');
      type('84');
      expect(host.control.value).toBe(0.84);
    });

    it('shows a new value as edit text when the control changes while focused', () => {
      focus();
      type('1');
      host.control.setValue(2.5);
      fixture.detectChanges();
      expect(input.value).toBe('2,5');
      type('7');
      expect(host.control.value).toBe(2.57);
    });
  });

  describe('paste', () => {
    it.each([
      ['0.84', 0.84, '0,84'],
      ['0,84', 0.84, '0,84'],
      ['1.234,56', 1234.56, '1234,56'],
      ['1,234.56', 1234.56, '1234,56'],
      ['1 234,56', 1234.56, '1234,56'],
      ['1 234,56', 1234.56, '1234,56'],
      ['1.234.567', 1234567, '1234567'],
      ['-12,5', -12.5, '-12,5'],
    ])('reads "%s" as %s', (pasted, value, text) => {
      setup('nl-BE');
      focus();
      const event = paste(pasted);
      expect(event.defaultPrevented).toBe(true);
      expect(host.control.value).toBe(value);
      expect(input.value).toBe(text);
    });

    it.each([
      ['nl-BE', 0, '1.500', 1500],
      ['nl-BE', 4, '1.500', 1500],
      ['nl-BE', 4, '1,500', 1.5],
      ['en-US', 0, '1,500', 1500],
      ['en-US', 4, '1.500', 1.5],
      // es-ES doesn't group 4 digits, so its thousand separator must be read from a larger number.
      ['es-ES', 4, '1.500', 1500],
    ])('in %s with maxDecimals %s reads a pasted "%s" as %s', (locale, maxDecimals, pasted, value) => {
      setup(locale, maxDecimals);
      focus();
      paste(pasted);
      expect(host.control.value).toBe(value);
    });

    it('shows a pasted amount with the point of an en-US locale', () => {
      setup('en-US');
      focus();
      paste('0,84');
      expect(input.value).toBe('0.84');
      expect(host.control.value).toBe(0.84);
    });

    it.each(['abc', '1,2,3.4.5', '12a', ''])('refuses "%s"', pasted => {
      setup('nl-BE');
      host.control.setValue(5);
      fixture.detectChanges();
      focus();
      paste(pasted);
      expect(host.control.value).toBe(5);
      expect(input.value).toBe('5');
    });

    it('inserts the pasted amount at the selection', () => {
      setup('nl-BE');
      focus();
      type('19');
      input.setSelectionRange(1, 1);
      paste('2,5');
      expect(input.value).toBe('12,59');
      expect(host.control.value).toBe(12.59);
      expect(input.selectionStart).toBe(4);
    });

    it('refuses a paste that would make the text unreadable', () => {
      setup('nl-BE');
      focus();
      type('1,5');
      paste('2,5');
      expect(input.value).toBe('1,5');
      expect(host.control.value).toBe(1.5);
    });

    it('cuts pasted decimals to maxDecimals', () => {
      setup('nl-BE', 2);
      focus();
      paste('3,14159');
      expect(input.value).toBe('3,14');
      expect(host.control.value).toBe(3.14);
    });
  });

  describe('readonly and disabled', () => {
    beforeEach(() => setup('nl-BE'));

    it('keeps the formatted amount when a readonly input is focused', () => {
      host.control.setValue(1234.5);
      fixture.detectChanges();
      input.readOnly = true;
      focus();
      expect(input.value).toBe('1.234,5');
      expect(paste('9').defaultPrevented).toBe(false);
      expect(host.control.value).toBe(1234.5);
    });

    it('disables the input with the control', () => {
      host.control.disable();
      fixture.detectChanges();
      expect(input.disabled).toBe(true);
    });
  });
});
