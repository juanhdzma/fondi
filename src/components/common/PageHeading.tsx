import type { ReactNode } from 'react';
import { S } from '../../state/state';
import { greeting } from '../../utils/dates';

export function PageHeading({ title, children }: { title: string; children?: ReactNode }) {
  const freshness = S.fondo.frescura;
  return (
    <div className="page-heading page-heading-actions">
      <div>
        <div className="page-greeting">{greeting()}</div>
        <h1>{title}</h1>
        {freshness && <div className={`page-freshness${freshness.obsoleta ? ' stale' : ''}`}>{freshness.texto}</div>}
      </div>
      {children}
    </div>
  );
}
