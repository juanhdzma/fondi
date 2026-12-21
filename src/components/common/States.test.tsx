import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EmptyState, InlineError, LoadError, SetupSteps } from './States';

describe('LoadError', () => {
  it('without data shows the message as the backend or the client wrote it, with no prefix of its own', () => {
    const html = renderToStaticMarkup(<LoadError message="No pude conectar con el servidor; revisa tu conexión." hasData={false} onRetry={() => {}} />);
    expect(html).toContain('<p>No pude conectar con el servidor; revisa tu conexión.</p>');
    expect(html).not.toContain('El servidor no respondió');
    expect(html).toContain('Reintentar');
  });

  it('with data keeps the last figures and only says the refresh failed', () => {
    const html = renderToStaticMarkup(<LoadError message="boom" hasData onRetry={() => {}} />);
    expect(html).toContain('No se pudo actualizar; se muestran los últimos datos cargados.');
    expect(html).not.toContain('boom');
  });
});

describe('SetupSteps', () => {
  const steps = [{ etiqueta: 'Uno', hecho: true }, { etiqueta: 'Dos', hecho: false }, { etiqueta: 'Tres', hecho: false }];

  it('prints the title it is given and marks only the first pending step as next', () => {
    const html = renderToStaticMarkup(<SetupSteps title="Configura el fondo en 3 pasos" steps={steps} onAction={() => {}} />);
    expect(html).toContain('<h2>Configura el fondo en 3 pasos</h2>');
    expect(html.match(/class="next"/g)).toHaveLength(1);
    expect(html).toContain('(hecho)');
  });
});

describe('small states', () => {
  it('InlineError offers a retry and EmptyState omits an absent text', () => {
    expect(renderToStaticMarkup(<InlineError message="falló" onRetry={() => {}} />)).toContain('Reintentar');
    expect(renderToStaticMarkup(<EmptyState title="Vacío" />)).not.toContain('empty-text');
  });
});
