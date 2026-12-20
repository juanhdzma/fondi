import { Icon } from '../../common/Icon';

export function TaskButton({ selected, onSelect, icon, label }: { selected: boolean; onSelect: () => void; icon: 'plus' | 'trend'; label: string }) {
  return (
    <button type="button" className={`btn ${selected ? 'btn-green' : 'btn-dim'}`} aria-pressed={selected} onClick={onSelect}>
      <Icon name={icon} className="ic" /> {label}
    </button>
  );
}
