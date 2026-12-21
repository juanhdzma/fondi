import { motion } from 'motion/react';
import type { MovementGroup, MovementRow } from '../../state/state';
import { staggered, reveal } from '../../theme/motion';
import { fmt, fmtSigned } from '../../utils/format';
import { movementTypeInfo } from '../../utils/movement-types';
import { tone } from '../../utils/tone';

const itemTone = (movement: MovementRow) => movementTypeInfo(movement.tipo)?.tono ?? (movement.monto_firmado < 0 ? 'neg' : 'pos');

function Entry({ movement }: { movement: MovementRow }) {
  return (
    <>
      <div className="timeline-row">
        <span className="timeline-who"><b>{movement.persona}</b> <span>· {movement.cuando}</span></span>
        <b className={`timeline-amount ${tone(movement.monto_firmado, fmt)}`}><span className="sr-only">{movement.etiqueta_tipo} de </span>{fmtSigned(movement.monto_firmado, fmt)}</b>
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
        {group.items.map(movement => (
          <li key={movement.id} className={`timeline-item ${itemTone(movement)}`}>
            <Entry movement={movement} />
          </li>
        ))}
      </ol>
    </motion.div>
  ));
}
