import { renderHook } from '@testing-library/react';
import { vi } from 'vitest';
import type { Participant } from '../state/state';
import { useAdminActions } from '../components/admin/shared/useAdminActions';
import { useMovementForm } from '../components/admin/movement/useMovementForm';

export const APORTE = { valor: 'aporte', etiqueta: 'Aporte', etiqueta_filtro: 'Aportes', requiere_conversion: true, permite_retiro_total: false, tono: 'pos' as const };
export const RETIRO = { valor: 'retiro', etiqueta: 'Retiro', etiqueta_filtro: 'Retiros', requiere_conversion: false, permite_retiro_total: true, tono: 'neg' as const };

export const person = (nombre: string, monto: number): Participant => ({
  nombre, activo: true, oculto: false, elegible: true, cuotas: monto, valor_actual: monto, posicion: 0,
  retiro_total: { monto, valor_total_despues: 1100 - monto },
});

export function mount() {
  const onRefresh = vi.fn(async () => {});
  const hook = renderHook(() => {
    const actions = useAdminActions(onRefresh);
    return { actions, form: useMovementForm(actions, 'key') };
  });
  return { ...hook, onRefresh };
}
