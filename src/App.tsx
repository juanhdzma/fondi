import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { fetchAll } from './api/backend.js';
import { Admin } from './components/admin/Admin';
import { Movements } from './components/movements/Movements';
import { Summary } from './components/summary/Summary';
import { Icon, type IconName } from './components/common/Icon';
import { LoadError } from './components/common/States';
import { useRovingTabs } from './components/common/useRovingTabs';
import { S } from './state/state.js';
import { quickTransition, springTransition, revealWhen } from './theme/motion';
import { applyTheme, currentTheme, type Theme } from './theme/theme';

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
  const [error, setError] = useState('');
  const [trmCached, setTrmCached] = useState(false);
  const [theme, setTheme] = useState<Theme>(currentTheme);

  const refresh = useCallback(async (options?: { trm?: boolean }) => {
    const result = await fetchAll(options);
    setError(result.error || '');
    if (result.trm) setTrmCached(result.trm.cached);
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

  const tabKeys = useRovingTabs(TAB_IDS, setTab, id => `nav-${id}`);

  const loadError = error && !loading && (
    <LoadError message={error} hasData={S.historial.length > 0} onRetry={retry} />
  );

  const chooseTheme = (next: Theme) => {
    applyTheme(next);
    setTheme(next);
  };

  return (
    <>
      <header className="header">
        <div className="header-left">
          <img className="logo" src="/fondi.svg" width="32" height="32" alt="Fondi" />
          <span className="header-title">Fondi</span>
        </div>
        <nav className="header-nav" role="tablist" aria-label="Secciones">
          {tabs.map((item, index) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                className={`nav-btn${active ? ' active' : ''}`}
                role="tab"
                id={`nav-${item.id}`}
                aria-controls={`tab-${item.id}`}
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(item.id)}
                onKeyDown={tabKeys(index)}
              >
                {active && <motion.span className="nav-active" layoutId="active-navigation" transition={springTransition} />}
                <Icon name={item.icon} className="nav-icon" />
                <span className="nav-label">{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="header-right">
          <div className="theme-toggle" role="group" aria-label="Tema">
            <button type="button" aria-pressed={theme === 'light'} aria-label="Tema claro" onClick={() => chooseTheme('light')}>
              <Icon name="sun" />
            </button>
            <button type="button" aria-pressed={theme === 'dark'} aria-label="Tema oscuro" onClick={() => chooseTheme('dark')}>
              <Icon name="moon" />
            </button>
          </div>
        </div>
      </header>

      <main className="main">
        <motion.section id="tab-resumen" className={`tab-content${tab === 'resumen' ? ' active' : ''}`} role="tabpanel" aria-labelledby="nav-resumen" hidden={tab !== 'resumen'} {...revealWhen(tab === 'resumen', quickTransition)}>
          {loadError}
          {!(error && !S.historial.length) && <Summary loading={loading} trmCached={trmCached} onGoAdmin={() => setTab('admin')} />}
        </motion.section>
        <motion.section id="tab-movimientos" className={`tab-content${tab === 'movimientos' ? ' active' : ''}`} role="tabpanel" aria-labelledby="nav-movimientos" hidden={tab !== 'movimientos'} {...revealWhen(tab === 'movimientos', quickTransition)}>
          {loadError}
          {!(error && !S.historial.length) && <Movements loading={loading} revision={revision} />}
        </motion.section>
        <motion.section id="tab-admin" className={`tab-content${tab === 'admin' ? ' active' : ''}`} role="tabpanel" aria-labelledby="nav-admin" hidden={tab !== 'admin'} {...revealWhen(tab === 'admin', quickTransition)}>
          <Admin onRefresh={reloadAfterSave} />
        </motion.section>
      </main>

    </>
  );
}
