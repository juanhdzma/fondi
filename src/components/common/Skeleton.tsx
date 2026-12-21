type SkeletonProps = {
  width: number | `${number}%`;
  height: number;
  top?: number;
  round?: 'lg' | 'full';
};

const RADIUS = { lg: 12, full: 18 };

export function Skeleton({ width, height, top, round }: SkeletonProps) {
  return <span className="skeleton" style={{ width, height, marginTop: top, borderRadius: round && RADIUS[round] }} />;
}
