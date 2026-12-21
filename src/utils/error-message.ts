const OFFLINE = 'No pude conectar con el servidor; revisa tu conexión.';

export function errorMessage(error: unknown) {
  if (error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError')) return OFFLINE;
  return error instanceof Error ? error.message : String(error);
}
