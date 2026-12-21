import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StatusText } from './StatusText';

describe('StatusText', () => {
  it('keeps its live region mounted even with nothing to say, so the next message is announced', () => {
    expect(renderToStaticMarkup(<StatusText />)).toContain('aria-live="polite"');
    expect(renderToStaticMarkup(<StatusText status={{ message: '', tone: '' }} />)).toContain('aria-live="polite"');
  });

  it('says an error as an alert and any other message inside the live region', () => {
    const error = renderToStaticMarkup(<StatusText status={{ message: 'Falló', tone: 'err' }} />);
    expect(error).toContain('role="alert"');
    expect(error.match(/role="(alert|status)"/g)).toHaveLength(1);
    expect(error).toContain('Falló');
    const saved = renderToStaticMarkup(<StatusText status={{ message: 'Guardado', tone: 'ok' }} />);
    expect(saved).toContain('form-status ok');
    expect(saved).not.toContain('role="alert"');
  });
});
