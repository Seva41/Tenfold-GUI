// Un error que no deja empezar se muestra en la página: una pantalla negra no le dice nada a quien está haciendo el juego.
export function fail(err: unknown) {
  console.error(err);
  const box = document.createElement('pre');
  box.className = 'problem';
  box.textContent = err instanceof Error ? err.message : String(err);
  document.body.appendChild(box);
}
