import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { S, type Participant } from '../../../state/state';
import { ParticipantsPanel } from './ParticipantsPanel';
import type { ParticipantsState } from './useParticipants';

const person = (nombre: string, over: Partial<Participant> = {}): Participant => ({
  nombre, activo: true, oculto: false, elegible: true, cuotas: 1, valor_actual: 1, posicion: 0, retiro_total: null, ...over,
});

function state(over: Partial<ParticipantsState> = {}): ParticipantsState {
  return {
    open: true, setOpen: vi.fn(), newName: '', setNewName: vi.fn(), removeName: '', setRemoveName: vi.fn(), active: [person('Ana'), person('Beto', { oculto: true })],
    add: vi.fn(), toggleVisibility: vi.fn(), remove: vi.fn(), ...over,
  } as unknown as ParticipantsState;
}

beforeEach(() => {
  S.participantesResumen = '2 activos · 1 oculto';
});

describe('ParticipantsPanel', () => {
  it('shows the summary line the backend wrote', () => {
    expect(renderToStaticMarkup(<ParticipantsPanel state={state({ open: false })} busy={false} />)).toContain('<small>2 activos · 1 oculto</small>');
  });

  it('lists the participants with their visibility when open', () => {
    const html = renderToStaticMarkup(<ParticipantsPanel state={state()} busy={false} />);
    expect(html).toContain('Ana');
    expect(html).toContain('Beto');
    expect(html).toContain('Nuevo participante');
  });

  it('the toggle points at the panel it opens', () => {
    const html = renderToStaticMarkup(<ParticipantsPanel state={state()} busy={false} />);
    expect(html).toContain('aria-controls="settings-participants"');
    expect(html).toContain('id="settings-participants"');
  });

  it('invites to add the first participant when there are none', () => {
    expect(renderToStaticMarkup(<ParticipantsPanel state={state({ active: [] })} busy={false} />)).toContain('Sin participantes — agrega el primero abajo.');
  });

  it('keeps the export link pointing at the backend', () => {
    expect(renderToStaticMarkup(<ParticipantsPanel state={state({ open: false })} busy={false} />)).toMatch(/href="[^"]*\/api\/export"/);
  });
});
