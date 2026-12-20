import { fmtMoneyInput } from '../../utils/money-input.js';

export function MoneyInput({ id, value, onChange, decimals = 2, suffix, placeholder = '0,00' }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  decimals?: number;
  suffix?: string;
  placeholder?: string;
}) {
  return (
    <div className={`money-wrap${suffix ? ' money-wrap-suffix' : ''}`}>
      <span className="currency-pfx">$</span>
      <input
        className="form-input"
        type="text"
        inputMode={decimals ? 'decimal' : 'numeric'}
        id={id}
        value={value}
        placeholder={placeholder}
        onChange={event => {
          fmtMoneyInput(event.currentTarget, decimals);
          onChange(event.currentTarget.value);
        }}
      />
      {suffix && <span className="currency-sfx">{suffix}</span>}
    </div>
  );
}
