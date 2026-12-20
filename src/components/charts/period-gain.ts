// Ganancia del período sobre el capital en juego (valor inicial + aportes netos del período):
// capital = valorFinal - ganado. Con valor inicial 0 coincide con ganancia / aportado.
export function periodGainPct(startGain: number, endGain: number, endValue: number) {
  const gained = endGain - startGain;
  const capital = endValue - gained;
  return capital > 0 ? gained / capital * 100 : null;
}
