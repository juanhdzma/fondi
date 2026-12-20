import { PopoverMenu } from './PopoverMenu';

type Props = { names: string[]; value: string; onChange: (value: string) => void; labelledBy?: string };

export function ParticipantPicker({ names, value, onChange, labelledBy }: Props) {
  const options = names.map(name => ({ value: name, label: name }));
  return (
    <PopoverMenu
      options={options}
      value={value}
      shown={value || names[0] || 'Sin participantes disponibles'}
      onChange={onChange}
      ariaLabel="Seleccionar participante"
      menuLabel="Participante"
      labelledBy={labelledBy}
      align="start"
      minWidth={240}
      disabled={!names.length}
    />
  );
}
