import { participantColorStyle } from '../../utils/participant-color';

const RADIUS = 25;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function ShareRing({ name, share }: { name: string; share: number }) {
  return (
    <span className="person-ring" style={participantColorStyle(name)}>
      <svg viewBox="0 0 56 56" aria-hidden="true">
        <circle cx="28" cy="28" r={RADIUS} className="person-ring-track" />
        {share > 0 && <circle cx="28" cy="28" r={RADIUS} className="person-ring-arc" strokeDasharray={`${CIRCUMFERENCE * Math.min(share, 100) / 100} ${CIRCUMFERENCE}`} transform="rotate(-90 28 28)" />}
      </svg>
      <span className="p-avatar">{name.charAt(0).toUpperCase()}</span>
    </span>
  );
}
