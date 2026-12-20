type SkeletonWidth = '25%' | '30%' | '35%' | '40%' | '45%' | '50%' | '55%' | '70%' | '100%' | 36 | 48 | 80 | 90;
type SkeletonHeight = 10 | 11 | 12 | 16 | 18 | 26 | 30 | 32 | 36 | 44 | 300;
type SkeletonOffset = 6 | 8 | 12 | 14 | 18;

type SkeletonProps = {
  width: SkeletonWidth;
  height: SkeletonHeight;
  top?: SkeletonOffset;
  round?: 'lg' | 'full';
};

export function Skeleton({ width, height, top, round }: SkeletonProps) {
  const classes = ['skeleton', `sk-w-${String(width).replace('%', 'p')}`, `sk-h-${height}`];
  if (top) classes.push(`sk-mt-${top}`);
  if (round) classes.push(`sk-round-${round}`);
  return <span className={classes.join(' ')} />;
}
