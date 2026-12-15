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
  amountToNumber,
  formatAmountWithoutRounding,
  getAmountFormatter,
  getDecimalSeparator,
  getThousandSeparator,
  normalizePastedAmount,
} from './amount.helpers';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { LAB900_FORM_MODULE_SETTINGS } from '../../../models/Lab900FormModuleSettings';

/** What the input may hold while it is edited: an optional minus, digits and one comma or point. */
const EDIT_TEXT = /^-?\d*([.,]\d*)?$/;
/** The most decimals shown while editing a value without `maxDecimals`, which hides floating point noise. */
const MAX_EDIT_DECIMALS = 15;

/**
 * Turns a text input into an amount input. The control value is a `number` (or `null` when empty). The input
 * stays `type="text"` with `inputmode="decimal"`, so the browser's language never decides how the text is read:
 * a comma and a point are both the decimal separator, and a keystroke that would make the text unreadable is
 * refused. While focused the input shows the plain number with the locale's decimal separator; on blur it shows
 * the formatted amount.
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
  /** Thousands typed the way the locale shows them, then the decimal separator: `1.234,5` in `nl-BE`. */
  private readonly groupedDecimalText = this.groupedPattern(`\\${this.decimalSeparator}\\d*`);
  /** A second thousand separator typed: `1.234.5` in `nl-BE`, read as the whole number 12345. */
  private readonly groupingText = this.groupedPattern(`\\${this.groupSeparator}\\d{0,3}`);
  /**
   * One thousand separator that may still turn into thousands (`1.23` in `nl-BE`). It is read as the decimal
   * separator, but its digits are not cut to `maxDecimals` yet, so `1.234,5` can still be typed.
   */
  private readonly maybeGroupedText = this.groupSeparator
    ? new RegExp(`^-?[1-9]\\d{0,2}\\${this.groupSeparator}\\d{0,3}$`)
    : null;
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
      this.setText(amount == null && typeof value === 'string' ? value : this.toDisplayText(amount));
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
      target.value = text;
    }
    this.editText = text;
    this.value = this.groupingText?.test(text)
      ? amountToNumber(text.split(this.groupSeparator as string).join(''))
      : amountToNumber(this.truncateDecimals(text));
    this.onChange(this.value);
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
      const text = current.slice(0, start) + pasted + current.slice(end);
      if (this.readEditText(text) == null) {
        return;
      }
      target.value = text;
      this.onInput(text, target);
      const caret = Math.min(start + pasted.length, target.value.length);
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

  /** Puts the last readable text back and keeps the caret where the refused characters were typed. */
  private refuse(v: string, target: HTMLInputElement): void {
    const caret = target.selectionStart;
    target.value = this.editText;
    if (caret != null) {
      const position = Math.max(0, Math.min(caret - (v.length - this.editText.length), this.editText.length));
      target.setSelectionRange(position, position);
    }
  }

  /**
   * The text to keep for what was typed, or `null` to refuse it. Thousands typed before the decimal separator
   * are dropped, so `1.234,5` becomes `1234,5`. Decimals beyond `maxDecimals` are cut, except after a
   * separator that may still be a thousand separator.
   */
  private readEditText(v: string): string | null {
    if (EDIT_TEXT.test(v)) {
      return this.maybeGroupedText?.test(v) ? v : this.truncateDecimals(v);
    }
    if (this.groupedDecimalText?.test(v)) {
      return this.truncateDecimals(v.split(this.groupSeparator as string).join(''));
    }
    if (this.groupingText?.test(v)) {
      return v;
    }
    return null;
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
    if (typeof value === 'string') {
      const amount = amountToNumber(value.trim());
      const normalized = amount == null ? normalizePastedAmount(value, this.groupSeparator ?? undefined) : null;
      return amount ?? (normalized != null ? Number(normalized) : null);
    }
    return null;
  }

  /**
   * The plain number with the locale's decimal separator and no grouping, cut to `maxDecimals` like the
   * formatted amount, e.g. `1234,5`.
   */
  private toEditText(value: number | null): string {
    if (value == null) {
      return '';
    }
    const plain = value.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 });
    const cut = this.truncateDecimals(plain, this.maxDecimals() ?? MAX_EDIT_DECIMALS);
    return (cut.includes('.') ? cut.replace(/\.?0+$/, '') : cut).replace('.', this.decimalSeparator);
  }

  private getGroupSeparator(): ',' | '.' | null {
    const separator = getThousandSeparator(this.locale);
    return (separator === ',' || separator === '.') && separator !== this.decimalSeparator ? separator : null;
  }

  /** Thousands the way the locale groups them (`1.234.567`), then `tail`. `null` without a usable separator. */
  private groupedPattern(tail: string): RegExp | null {
    return this.groupSeparator ? new RegExp(`^-?[1-9]\\d{0,2}(\\${this.groupSeparator}\\d{3})+${tail}$`) : null;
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
