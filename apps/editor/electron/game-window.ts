// La ventana donde corre un juego: en su propia sesión, sin preload y sin salida a otra página. La usan «Jugar» y los agentes.
import { BrowserWindow, screen, session, shell, type WebContents } from 'electron';
import { GAME, gameHandler } from './protocol';

/** Una página no abre ventanas ni se va a otra dirección. `links`: sus enlaces se abren en el navegador; el juego, que puede ser de otra persona, no lo abre nunca. */
export function fence(web: WebContents, origin: string, links = false) {
  web.setWindowOpenHandler(({ url }) => { if (links && /^https:\/\//.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  const stay = (e: { preventDefault(): void }, url: string) => { if (!url.startsWith(origin)) e.preventDefault(); };
  web.on('will-navigate', stay); web.on('will-redirect', stay);
  web.on('will-attach-webview', e => { e.preventDefault(); });
}

interface Options { partition: string; serve: Parameters<typeof gameHandler>[0]; screen: { width: number; height: number }; title: string; /** Se abre sin quitarle el teclado a quien está trabajando. */ quiet?: boolean; onError: (message: string) => void }
export function gameWindow(o: Options): BrowserWindow {
  const ses = session.fromPartition(o.partition);
  if (!ses.protocol.isProtocolHandled(GAME)) {
    ses.protocol.handle(GAME, gameHandler(o.serve));
    ses.setPermissionRequestHandler((_, permission, done) => { done(permission === 'fullscreen'); });
    ses.setPermissionCheckHandler((_, permission) => permission === 'fullscreen');
    ses.on('will-download', e => { e.preventDefault(); });
  }
  const area = screen.getPrimaryDisplay().workAreaSize, { width, height } = o.screen, fit = Math.min(1, (area.width - 80) / width, (area.height - 80) / height);
  const w = new BrowserWindow({
    width: Math.round(width * fit), height: Math.round(height * fit), useContentSize: true, show: !o.quiet, title: o.title, backgroundColor: '#000000', autoHideMenuBar: true,
    webPreferences: { partition: o.partition, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false },
  });
  if (o.quiet) w.showInactive();
  fence(w.webContents, `${GAME}://play/`);
  w.webContents.on('console-message', d => { if (d.level === 'error') o.onError(String(d.message).slice(0, 500)); });
  return w;
}
