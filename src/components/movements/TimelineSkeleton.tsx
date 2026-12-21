import { Skeleton } from '../common/Skeleton';

export function TimelineSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Cargando movimientos">
      {[0, 1, 2, 3].map(index => (
        <div className="skeleton-row" key={index}>
          <Skeleton width={48} height={32} />
          <span className="skeleton-stack"><Skeleton width="35%" height={12} /><Skeleton width="25%" height={10} /></span>
          <Skeleton width={90} height={16} />
        </div>
      ))}
    </div>
  );
}
