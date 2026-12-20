import { motion } from 'motion/react';
import type { MovementRow } from '../../state/state.js';
import { staggered, reveal } from '../../theme/motion';
import { COP, fmt, fmtN0, fmtPct, signStr } from '../../utils/format.js';
import { fmtDateShort, monthYearParts, normDate } from '../../utils/dates.js';
import { withOccurrenceKeys } from '../../utils/movements.js';
import { tone } from '../../utils/tone';

type Group = { mes: string; items: MovementRow[] };

function Entry({ movement }: { movement: MovementRow }) {
  const signed = movement.tipo === 'aporte' ? movement.monto : -movement.monto;
  const time = normDate(movement.fecha).split('T')[1];
  return (
    <>
      <div className="timeline-row">
        <span className="timeline-who"><b>{movement.persona}</b> <span>· {fmtDateShort(movement.fecha)}{time ? `, ${time.slice(0, 5)}` : ''}</span></span>
        <b className={`timeline-amount ${tone(signed)}`}><span className="sr-only">{movement.tipo === 'aporte' ? 'Aporte de ' : 'Retiro de '}</span>{signStr(signed)}{fmt(movement.monto)}</b>
      </div>
      <div className="timeline-meta">
        {movement.tipo === 'retiro'
          ? `Retiró ${fmtPct(movement.saldo_pct ?? 0)}% de su saldo`
          : `${movement.monto_cop ? COP(movement.monto_cop) : '—'} · TRM ${movement.trm_dia ? fmtN0(movement.trm_dia) : '—'}`}
      </div>
    </>
  );
}

export function MovementTimeline({ groups }: { groups: Group[] }) {
  return groups.map((group, groupIndex) => {
    const [month, year] = monthYearParts(group.mes);
    return (
      <motion.div className="mov-month-group" key={group.mes} {...reveal(staggered(groupIndex))}>
        <div className="mov-month-label">
          <b>{month}</b>
          <span>{year}</span>
          <small>{group.items.length} mov.</small>
        </div>
        <ol className="timeline">
          {withOccurrenceKeys(group.items).map(({ movement, key }: { movement: MovementRow; key: string }) => (
            <li key={key} className={`timeline-item ${movement.tipo}`}>
              <Entry movement={movement} />
            </li>
          ))}
        </ol>
      </motion.div>
    );
  });
}
