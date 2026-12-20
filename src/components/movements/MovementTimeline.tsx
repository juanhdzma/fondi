import { motion } from 'motion/react';
import type { MovementGroup, MovementRow } from '../../state/state';
import { staggered, reveal } from '../../theme/motion';
import { fmt, signStr } from '../../utils/format';
import { withOccurrenceKeys } from './occurrence-keys';
import { tone } from '../../utils/tone';

function Entry({ movement }: { movement: MovementRow }) {
  return (
    <>
      <div className="timeline-row">
        <span className="timeline-who"><b>{movement.persona}</b> <span>· {movement.cuando}</span></span>
        <b className={`timeline-amount ${tone(movement.monto_firmado)}`}><span className="sr-only">{movement.etiqueta_tipo} de </span>{signStr(movement.monto_firmado)}{fmt(movement.monto)}</b>
      </div>
      <div className="timeline-meta">{movement.detalle}</div>
    </>
  );
}

export function MovementTimeline({ groups }: { groups: MovementGroup[] }) {
  return groups.map((group, groupIndex) => (
    <motion.div className="mov-month-group" key={group.mes} {...reveal(staggered(groupIndex))}>
      <div className="mov-month-label">
        <b>{group.titulo}</b>
        <span>{group.anio}</span>
        <small>{group.conteo}</small>
      </div>
      <ol className="timeline">
        {withOccurrenceKeys(group.items).map(({ movement, key }) => (
          <li key={key} className={`timeline-item ${movement.tipo}`}>
            <Entry movement={movement} />
          </li>
        ))}
      </ol>
    </motion.div>
  ));
}
