import { PopoverMenu, type PopoverOption } from './PopoverMenu';

type Props = { options: PopoverOption[]; value: string; onChange: (value: string) => void; ariaLabel: string };

export function SelectMenu({ options, value, onChange, ariaLabel }: Props) {
  const current = options.find(option => option.value === value) ?? options[0];
  return <PopoverMenu className="select-menu" options={options} value={value} shown={current?.label ?? ''} onChange={onChange} ariaLabel={ariaLabel} align="end" minWidth={220} />;
}
