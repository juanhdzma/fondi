import { fmtMoneyInput, pastedAsLocalDecimal, typedDotToComma } from '../../../utils/money-input';

export function MoneyInput({ id, value, onChange, decimals = 2, suffix, prefix = '$', placeholder = '0,00', describedBy }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  decimals?: number;
  suffix?: string;
  prefix?: '$' | 'US$';
  placeholder?: string;
  describedBy?: string;
}) {
  return (
    <div className={`money-wrap${suffix ? ' money-wrap-suffix' : ''}${prefix === 'US$' ? ' money-wrap-usd' : ''}`}>
      <span className="currency-pfx">{prefix}</span>
      <input
        className="form-input"
        type="text"
        inputMode={decimals ? 'decimal' : 'numeric'}
        id={id}
        value={value}
        placeholder={placeholder}
        aria-describedby={describedBy}
        onChange={event => {
          typedDotToComma(event.currentTarget, (event.nativeEvent as InputEvent).data, decimals);
          fmtMoneyInput(event.currentTarget, decimals);
          onChange(event.currentTarget.value);
        }}
        onPaste={event => {
          const local = pastedAsLocalDecimal(event.clipboardData.getData('text'));
          if (local === null) return;
          event.preventDefault();
          event.currentTarget.value = local;
          fmtMoneyInput(event.currentTarget, decimals);
          onChange(event.currentTarget.value);
        }}
      />
      {suffix && <span className="currency-sfx">{suffix}</span>}
    </div>
  );
}
