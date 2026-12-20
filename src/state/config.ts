// En dev (`npm run dev`) el backend corre aparte en :8000; en el build de producción
// ambos quedan en el mismo container/origen, así que las requests van relativas.
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? 'http://localhost:8000' : '');

export const PARTICIPANT_COLOR_COUNT = 7;
