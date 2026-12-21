import { Skeleton } from '../common/Skeleton';

export function SummarySkeleton() {
  return (
    <div className="resumen-grid" role="status" aria-busy="true" aria-label="Cargando resumen">
      <div className="resumen-main">
        <div className="value-tiles">
          {[0, 1, 2].map(index => (
            <div className="total-tile skeleton-card" key={index}>
              <Skeleton width="45%" height={11} />
              <Skeleton width="70%" height={26} top={8} />
              <Skeleton width="100%" height={30} top={14} />
            </div>
          ))}
        </div>
        <section className="chart-card summary-hero skeleton-card">
          <Skeleton width="55%" height={18} />
          <Skeleton width="100%" height={300} top={18} round="lg" />
          <Skeleton width="100%" height={44} top={12} round="lg" />
        </section>
        <div className="totals-tiles">
          {[0, 1, 2, 3].map(index => (
            <div className="total-tile skeleton-card" key={index}>
              <Skeleton width="50%" height={11} />
              <Skeleton width="70%" height={18} top={6} />
              <Skeleton width="100%" height={30} top={8} />
            </div>
          ))}
        </div>
      </div>
      <section className="participants-card skeleton-card">
        <Skeleton width="40%" height={16} />
        <Skeleton width="100%" height={12} top={14} />
        {[0, 1, 2].map(index => (
          <div className="skeleton-row" key={index}>
            <Skeleton width={36} height={36} round="full" />
            <span className="skeleton-stack"><Skeleton width="45%" height={12} /><Skeleton width="30%" height={10} /></span>
            <Skeleton width={80} height={16} />
          </div>
        ))}
      </section>
    </div>
  );
}
