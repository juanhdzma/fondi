const OFFLINE = 'No pude conectar con el servidor; revisa tu conexión.';
const TOO_SLOW = 'El servidor tardó demasiado en responder; intenta de nuevo.';

const WRITE_UNKNOWN = 'No supe si se guardó: no llegó una respuesta clara. Repite la acción con los mismos datos en los próximos minutos y sin recargar la página; si ya estaba guardada, no se duplica.';

// A write whose answer never arrived (dropped connection, timeout, a 5xx from a proxy, an unreadable 2xx body)
// may have been committed. Only writes sent with an Idempotency-Key raise this: repeating them is safe.
export class UnknownOutcomeError extends Error {}

// The import carries no Idempotency-Key (multipart), so repeating it is not detected as a duplicate.
export class ImportOutcomeUnknownError extends Error {}

// What `fetch` throws when there is no answer at all. A TypeError from our own code is a bug and keeps its message.
export class NetworkError extends TypeError {}

const IMPORT_UNKNOWN = 'No supe si se importó: no llegó una respuesta clara. Recarga la página y revisa los datos antes de repetirlo; repetirlo no se detecta como duplicado y reemplaza todo otra vez.';

export const writeErrorMessage = (error: unknown) =>
  error instanceof UnknownOutcomeError ? WRITE_UNKNOWN : error instanceof ImportOutcomeUnknownError ? IMPORT_UNKNOWN : errorMessage(error);

export function errorMessage(error: unknown) {
  if (error instanceof DOMException && error.name === 'TimeoutError') return TOO_SLOW;
  if (error instanceof NetworkError) return OFFLINE;
  return error instanceof Error ? error.message : String(error);
}
