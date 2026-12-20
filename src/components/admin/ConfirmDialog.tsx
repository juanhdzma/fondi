import { useEffect, useId, useRef } from 'react';

export function ConfirmDialog({ open, onOpenChange, title, description, action, onConfirm }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  action: string;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={dialogRef} className="dialog-content" aria-labelledby={titleId} aria-describedby={descriptionId} onCancel={() => onOpenChange(false)} onClose={() => onOpenChange(false)}>
      <div className="dialog-layout">
        <div className="dialog-header">
          <h2 className="dialog-title" id={titleId}>{title}</h2>
          <p className="dialog-description" id={descriptionId}>{description}</p>
        </div>
        <div className="dialog-footer">
          <button className="btn btn-dim" type="button" onClick={() => onOpenChange(false)}>Cancelar</button>
          <button className="btn btn-danger" type="button" onClick={onConfirm}>{action}</button>
        </div>
      </div>
    </dialog>
  );
}
