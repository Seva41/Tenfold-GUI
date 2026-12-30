// Lo que se ve cuando una pantalla falla. Sin esto React saca todo de la ventana y queda en blanco, con el trabajo adentro.
import { l } from '@tenfold-studio/core';
import { Component, type ReactNode } from 'react';
import { keepCopy, undo, useStore } from '../lib/store';
import { S } from '../lib/strings';

const T = {
  title: l('Esta pantalla no se pudo mostrar', 'This screen couldn’t be shown'),
  part: l('Tu trabajo sigue abierto: puedes guardar, ir a otra sección o deshacer el último cambio.', 'Your work is still open: you can save, go to another section or undo the last change.'),
  whole: l('Al volver a cargar el editor podrás abrir el proyecto y recuperar los cambios que no guardaste.', 'After reloading the editor, you can open the project and restore the changes you hadn’t saved.'),
  retry: l('Volver a intentar', 'Try again'), reload: l('Volver a cargar el editor', 'Reload the editor'),
};

/** `whole`: es la ventana entera, así que no queda nada más donde ir. */
export class Boundary extends Component<{ children: ReactNode; whole?: boolean }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(e: unknown) { return { error: e instanceof Error ? e : new Error(String(e)) }; }
  override render() {
    const { error } = this.state, { whole, children } = this.props;
    return error ? <Broken error={error} whole={whole} again={() => { this.setState({ error: null }); }} /> : children;
  }
}

function Broken({ error, whole, again }: { error: Error; whole?: boolean; again: () => void }) {
  const lang = useStore(s => s.lang), undoable = useStore(s => s.past.length > 0);
  return (
    <div className="broken" role="alert">
      <h1>{T.title[lang]}</h1>
      <p>{T[whole ? 'whole' : 'part'][lang]}</p>
      <p className="help">{error.message}</p>
      <div className="actions">
        {whole ? <button type="button" className="primary" onClick={() => { void keepCopy().finally(() => { location.reload(); }); }}>{T.reload[lang]}</button> : <>
          {undoable && <button type="button" onClick={() => { undo(); again(); }}>{S.undo[lang]}</button>}
          <button type="button" className="primary" onClick={again}>{T.retry[lang]}</button>
        </>}
      </div>
    </div>
  );
}
