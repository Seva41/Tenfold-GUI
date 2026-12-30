// Lo que un juego hecho con Tenfold Studio tiene que mostrar. Es el único lugar que lo decide.
import type { Bundle } from './bundle';

/**
 * Si el juego empieza con la presentación de Tenfold Engine: hoy, siempre. Más adelante, `license` podrá traer un texto firmado,
 * atado al id del juego, que se comprueba aquí sin conexión y con una clave pública. Mientras no exista esa comprobación, lo que
 * diga `license` no cambia nada.
 */
export const needsEngineSplash = (_bundle: Pick<Bundle, 'license'>): boolean => true;
