// Clave estable: fecha + persona + tipo + monto, con un contador solo para duplicados exactos.
type Keyable = { fecha: string; persona: string; tipo: string; monto: number };

export function withOccurrenceKeys<T extends Keyable>(movs: T[]) {
  const seen = new Map<string, number>();
  return movs.map(movement => {
    const base = `${movement.fecha}|${movement.persona}|${movement.tipo}|${movement.monto}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return { movement, key: count ? `${base}#${count}` : base };
  });
}
