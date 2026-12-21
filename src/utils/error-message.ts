const OFFLINE = 'No pude conectar con el servidor; revisa tu conexión.';
const TOO_SLOW = 'El servidor tardó demasiado en responder; intenta de nuevo.';

export function errorMessage(error: unknown) {
  if (error instanceof DOMException && error.name === 'TimeoutError') return TOO_SLOW;
  if (error instanceof TypeError) return OFFLINE;
  return error instanceof Error ? error.message : String(error);
}
