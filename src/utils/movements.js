// Clave estable: fecha + persona + tipo + monto, con un contador solo para duplicados exactos.
export function withOccurrenceKeys(movs) {
  const seen = new Map();
  return movs.map(movement => {
    const base = `${movement.fecha}|${movement.persona}|${movement.tipo}|${movement.monto}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return { movement, key: count ? `${base}#${count}` : base };
  });
}
