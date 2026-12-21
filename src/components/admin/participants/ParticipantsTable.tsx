import { S, type Participant } from '../../../state/state';
import { participantColorStyle } from '../../../utils/participant-color';
import { Icon } from '../../common/Icon';

export function ParticipantsTable({ participants, disabled, onToggle, onRemove }: { participants: Participant[]; disabled: boolean; onToggle: (participant: Participant) => void; onRemove: (name: string) => void }) {
  return (
    <table className="admin-table">
      <thead><tr><th>Nombre</th><th>Estado</th><th>Visible</th><th><span className="sr-only">Quitar</span></th></tr></thead>
      <tbody>
        {participants.map(participant => {
          const { nombre: name, oculto: hidden } = participant;
          return (
            <tr key={name}>
              <td><span className="name-cell"><span className="chip-dot" style={participantColorStyle(name)} />{name}</span></td>
              <td><span className={`status-pill${hidden ? '' : ' on'}`}>{hidden ? S.meta.etiquetas_participante.oculto : S.meta.etiquetas_participante.activo}</span></td>
              <td><button type="button" role="switch" className="switch" aria-checked={!hidden} disabled={disabled} aria-label={`Mostrar a ${name} en resumen y movimientos`} onClick={() => onToggle(participant)}><span /></button></td>
              <td className="cell-end"><button type="button" className="btn-remove-participant" disabled={disabled} title="Quitar" aria-label={`Quitar a ${name}`} onClick={() => onRemove(name)}><Icon name="close" /></button></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
