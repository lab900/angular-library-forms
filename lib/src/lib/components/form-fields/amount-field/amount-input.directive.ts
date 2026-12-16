import {
  computed,
  Directive,
  ElementRef,
  forwardRef,
  HostListener,
  inject,
  input,
  LOCALE_ID,
  Renderer2,
  signal,
} from '@angular/core';
import {
  formatAmountWithoutRounding,
  getAmountFormatter,
  getDecimalSeparator,
  getThousandSeparator,
} from './amount.helpers';
import { normalizePastedAmount } from './amount-paste';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { LAB900_FORM_MODULE_SETTINGS } from '../../../models/Lab900FormModuleSettings';

/** What the input may hold while it is edited: an optional minus, digits and one comma or point. */
const EDIT_TEXT = /^-?\d*([.,]\d*)?$/;
/** The most decimals shown while editing a value without `maxDecimals`, which hides floating point noise. */
const MAX_EDIT_DECIMALS = 15;
/** A string value the directive reads: an optional minus, digits and one comma or point as the decimal separator. */
const NUMBER_STRING = /^-?\d+([.,]\d+)?$/;
/** Writes a number in full with a point and no grouping, e.g. `1234.5`. */
const PLAIN_NUMBER = new Intl.NumberFormat('en-US', { useGrouping: false, maximumFractionDigits: 20 });

/** Reads text that matches `EDIT_TEXT`: `null` when it holds no digit, e.g. `''`, `-` or `,`. */
function editTextToNumber(text: string): number | null {
  return /\d/.test(text) ? +text.replace(',', '.') : null;
}

/**
 * Turns a text input into an amount input. The control value is a `number` (or `null` when empty). The input
 * stays `type="text"` with `inputmode="decimal"`, so the browser's language never decides how the text is read:
 * a typed comma or point is always the decimal separator, decimals beyond `maxDecimals` are cut as they are typed,
 * and a keystroke that would make the text unreadable is refused. While focused the input shows the plain number
 * with the locale's decimal separator; on blur it shows the formatted amount.
 *
 * The `decimal` keypad of iOS and many Android devices has no minus key, so a negative amount can't be typed there.
 */
@Directive({
  selector: 'input[lab900AmountInput]',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => AmountInputDirective),
      multi: true,
    },
  ],
  host: { inputmode: 'decimal' },
})
export class AmountInputDirective implements ControlValueAccessor {
  private readonly appLocale = inject(LOCALE_ID);
  private readonly settings = inject(LAB900_FORM_MODULE_SETTINGS, { optional: true });
  private readonly locale = this.settings?.amountField?.locale ?? this.appLocale;
  private readonly renderer = inject(Renderer2);
  private readonly elementRef: ElementRef<HTMLInputElement> = inject(ElementRef<HTMLInputElement>);

  /**
   * The most decimals the value is formatted to. Defaults to
   * `provideLab900Forms({ amountField: { maxDecimals } })`.
   */
  public readonly maxDecimals = input<number | undefined>(this.settings?.amountField?.maxDecimals);
  /**
   * The fewest decimals the value is padded to. Defaults to
   * `provideLab900Forms({ amountField: { minDecimals } })`.
   */
  public readonly minDecimals = input<number | undefined>(this.settings?.amountField?.minDecimals);
  public readonly focused = signal(false);

  private readonly decimalSeparator: ',' | '.' = getDecimalSeparator(this.locale) === ',' ? ',' : '.';
  /** The locale's thousand separator when it is a comma or a point, e.g. the point of `nl-BE`. */
  private readonly groupSeparator = this.getGroupSeparator();
  private value: number | null = null;
  /** The last edit text that could be read, restored when a keystroke is refused. */
  private editText = '';

  private readonly formatter = computed<Intl.NumberFormat>(() =>
    getAmountFormatter(this.locale, {
      maxDecimals: this.maxDecimals(),
      minDecimals: this.minDecimals(),
    })
  );

  public writeValue(value: number | string | null | undefined): void {
    const amount = this.toAmount(value);
    if (this.focused()) {
      // Leave the text alone when it already holds this value, e.g. "0," while the user types 0,84.
      if (amount !== this.value) {
        this.value = amount;
        this.editText = this.toEditText(amount);
        this.setText(this.editText);
      }
    } else {
      this.value = amount;
      // A string that is no number is shown as it is rather than hidden.
      this.setText(amount == null && typeof value === 'string' && value.trim() ? value : this.toDisplayText(amount));
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-empty-function,@typescript-eslint/no-unused-vars
  public onChange = (_: number | null): void => {};
  // eslint-disable-next-line @typescript-eslint/no-empty-function
  public onTouched = (): void => {};

  public registerOnChange(fn: (_: number | null) => void): void {
    this.onChange = fn;
  }

  public registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  public setDisabledState(isDisabled: boolean): void {
    this.renderer.setProperty(this.elementRef.nativeElement, 'disabled', isDisabled);
  }

  @HostListener('input', ['$event'])
  public onInputEvent(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.onInput(target.value, target);
  }

  @HostListener('focus', ['$event'])
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  public onFocusEvent(_event?: Event): void {
    this.onFocus();
  }

  @HostListener('blur', ['$event'])
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  public onBlurEvent(_event?: Event): void {
    this.onBlur();
  }

  public onInput(v: string, target: HTMLInputElement): void {
    const text = this.readEditText(v ?? '');
    if (text == null) {
      this.refuse(v ?? '', target);
      return;
    }
    if (text !== v) {
      const caret = target.selectionStart;
      target.value = text;
      if (caret != null) {
        const position = Math.min(caret, text.length);
        target.setSelectionRange(position, position);
      }
    }
    this.accept(text);
  }

  @HostListener('paste', ['$event'])
  public onPaste(event: ClipboardEvent): void {
    if (this.canUpdate() && event.clipboardData) {
      event.preventDefault();
      const pasted = normalizePastedAmount(
        event.clipboardData.getData('text/plain'),
        this.groupSeparator ?? undefined
      )?.replace('.', this.decimalSeparator);
      if (pasted == null) {
        return;
      }
      const target = this.elementRef.nativeElement;
      const current = target.value ?? '';
      const start = target.selectionStart ?? current.length;
      const end = target.selectionEnd ?? start;
      const text = this.readEditText(current.slice(0, start) + pasted + current.slice(end));
      if (text == null) {
        return;
      }
      target.value = text;
      this.accept(text);
      const caret = Math.min(start + pasted.length, text.length);
      target.setSelectionRange(caret, caret);
      this.onTouched();
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  public onFocus(_value?: string): void {
    if (!this.focused() && this.canUpdate()) {
      this.focused.set(true);
      this.editText = this.toEditText(this.value);
      this.setText(this.editText);
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  public onBlur(_value?: number): void {
    if (this.focused() && this.canUpdate()) {
      this.focused.set(false);
      this.setText(this.toDisplayText(this.value));
      this.onTouched();
    }
  }

  /** Keeps the edit text and updates the control only when the number changed, so not for `2,` after `2`. */
  private accept(text: string): void {
    this.editText = text;
    const value = editTextToNumber(text);
    if (value !== this.value) {
      this.value = value;
      this.onChange(value);
    }
  }

  /** Puts the last readable text back and keeps the caret where the refused characters were typed. */
  private refuse(v: string, target: HTMLInputElement): void {
    const caret = target.selectionStart;
    target.value = this.editText;
    if (caret != null) {
      const position = Math.max(0, Math.min(caret - (v.length - this.editText.length), this.editText.length));
      target.setSelectionRange(position, position);
    }
  }

  /** The text to keep for what was typed, cut to `maxDecimals`, or `null` to refuse it. */
  private readEditText(v: string): string | null {
    return EDIT_TEXT.test(v) ? this.truncateDecimals(v) : null;
  }

  private truncateDecimals(text: string, max = this.maxDecimals()): string {
    const separatorIndex = text.search(/[.,]/);
    if (separatorIndex >= 0 && typeof max === 'number' && max >= 0) {
      return text.slice(0, separatorIndex + max + 1);
    }
    return text;
  }

  private toAmount(value: number | string | null | undefined): number | null {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : null;
    }
    const text = typeof value === 'string' ? value.trim() : '';
    return NUMBER_STRING.test(text) ? editTextToNumber(text) : null;
  }

  /**
   * The plain number with the locale's decimal separator and no grouping, cut to `maxDecimals` like the
   * formatted amount, e.g. `1234,5`.
   */
  private toEditText(value: number | null): string {
    if (value == null) {
      return '';
    }
    const plain = PLAIN_NUMBER.format(value);
    const cut = this.truncateDecimals(plain, this.maxDecimals() ?? MAX_EDIT_DECIMALS);
    return (cut.includes('.') ? cut.replace(/\.?0+$/, '') : cut).replace('.', this.decimalSeparator);
  }

  private getGroupSeparator(): ',' | '.' | null {
    const separator = getThousandSeparator(this.locale);
    return (separator === ',' || separator === '.') && separator !== this.decimalSeparator ? separator : null;
  }

  private toDisplayText(value: number | null): string {
    return value != null ? formatAmountWithoutRounding(value, this.formatter(), this.maxDecimals()) : '';
  }

  private setText(text: string): void {
    this.renderer.setProperty(this.elementRef.nativeElement, 'value', text);
  }

  private canUpdate(): boolean {
    return !this.elementRef.nativeElement?.readOnly && !this.elementRef.nativeElement?.disabled;
  }
}
