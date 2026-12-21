// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';

const showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute('open', ''); });
const show = vi.fn();

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = showModal;
  HTMLDialogElement.prototype.show = show;
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.removeAttribute('open'); };
  showModal.mockClear();
  show.mockClear();
});
afterEach(cleanup);

const dialog = (props: Partial<Parameters<typeof ConfirmDialog>[0]> = {}) => (
  <ConfirmDialog open title="Reemplazar todos los datos" description="Se borra todo" action="Importar" onOpenChange={() => {}} onConfirm={() => {}} {...props} />
);

describe('ConfirmDialog', () => {
  it('opens as a modal, never as a plain dialog, so the rest of the page cannot be clicked', () => {
    render(dialog());
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(show).not.toHaveBeenCalled();
  });

  it('paints a destructive confirmation red and a plain one like the primary action', () => {
    const { rerender } = render(dialog());
    expect(screen.getByRole('button', { name: 'Importar', hidden: true }).className).toBe('btn btn-danger');
    rerender(dialog({ tone: 'primary' }));
    expect(screen.getByRole('button', { name: 'Importar', hidden: true }).className).toBe('btn btn-green');
  });

  it('stays closed while open is false', () => {
    render(dialog({ open: false }));
    expect(showModal).not.toHaveBeenCalled();
  });

  it('runs the action only from the confirm button', () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    render(dialog({ onConfirm, onOpenChange }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar', hidden: true }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: 'Importar', hidden: true }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
