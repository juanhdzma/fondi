import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { fetchAll } from './api/backend';
import { Admin } from './components/admin/Admin';
import { Movements } from './components/movements/Movements';
import { Summary } from './components/summary/Summary';
import { Icon, type IconName } from './components/common/Icon';
import { LoadError } from './components/common/States';
import { useRovingTabs } from './components/common/useRovingTabs';
import { quickTransition, springTransition, revealWhen } from './theme/motion';
import { applyTheme, useTheme } from './theme/theme';

type Tab = 'resumen' | 'movimientos' | 'admin';

const tabs: Array<{ id: Tab; label: string; icon: IconName }> = [
  { id: 'resumen', label: 'Resumen', icon: 'summary' },
  { id: 'movimientos', label: 'Movimientos', icon: 'movements' },
  { id: 'admin', label: 'Admin', icon: 'admin' },
];
const TAB_IDS = tabs.map(item => item.id);

export function App() {
  const [tab, setTab] = useState<Tab>('resumen');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [trmCached, setTrmCached] = useState(false);
  const theme = useTheme();

  const refresh = useCallback(async (options?: { trm?: boolean }) => {
    const result = await fetchAll({ ...options, onTrm: () => setRevision(value => value + 1) });
    if (result.superseded) return '';
    setError(result.error || '');
    if (!result.error) setLoaded(true);
    void result.trm.then(info => info && setTrmCached(info.cached));
    setRevision(value => value + 1);
    setLoading(false);
    return result.error || '';
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  const reloadAfterSave = async () => {
    const failure = await refresh({ trm: false });
    if (failure) throw new Error(failure);
  };

  const retry = () => {
    setLoading(true);
    void refresh();
  };

  const { tabProps } = useRovingTabs(TAB_IDS, setTab, id => `nav-${id}`);

  const blocked = Boolean(error) && !loaded;
  const loadError = error && !loading && (
    <LoadError message={error} hasData={!blocked} onRetry={retry} />
  );
  const panel = (id: Tab, content: ReactNode) => (
    <motion.section id={`tab-${id}`} className={`tab-content${tab === id ? ' active' : ''}`} role="tabpanel" aria-labelledby={`nav-${id}`} hidden={tab !== id} {...revealWhen(tab === id, quickTransition)}>
      {loadError}
      {!blocked && content}
    </motion.section>
  );

  return (
    <>
      <header className="header">
        <div className="header-left">
          <img className="logo" src="/fondi.svg" width="32" height="32" alt="" />
          <span className="header-title">Fondi</span>
        </div>
        <nav className="header-nav" aria-label="Principal">
          <div className="nav-tabs" role="tablist" aria-label="Secciones">
            {tabs.map((item, index) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  className={`nav-btn${active ? ' active' : ''}`}
                  {...tabProps(item.id, index, active, `tab-${item.id}`)}
                  onClick={() => setTab(item.id)}
                >
                  {active && <motion.span className="nav-active" layoutId="active-navigation" transition={springTransition} />}
                  <Icon name={item.icon} className="nav-icon" />
                  <span className="nav-label">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
        <div className="header-right">
          <div className="theme-toggle" role="group" aria-label="Tema">
            <button type="button" aria-pressed={theme === 'light'} aria-label="Tema claro" onClick={() => applyTheme('light')}>
              <Icon name="sun" />
            </button>
            <button type="button" aria-pressed={theme === 'dark'} aria-label="Tema oscuro" onClick={() => applyTheme('dark')}>
              <Icon name="moon" />
            </button>
          </div>
        </div>
      </header>

      <main className="main">
        {panel('resumen', <Summary loading={loading} trmCached={trmCached} onGoAdmin={() => setTab('admin')} />)}
        {panel('movimientos', <Movements loading={loading} revision={revision} active={tab === 'movimientos'} />)}
        {panel('admin', <Admin loading={loading} onRefresh={reloadAfterSave} />)}
      </main>

    </>
  );
}
