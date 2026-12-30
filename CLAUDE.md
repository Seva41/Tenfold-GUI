# CLAUDE.md

Tenfold Studio: editor visual para juegos de Tenfold Engine (Electron, React, TypeScript). El código y sus comentarios van en español; la
documentación (`README.md`, `docs/`, `CHANGELOG.md`) va en inglés. Presentación en `README.md`, guía por tema en `docs/` (índice en
`docs/README.md`) y cambios por versión en `CHANGELOG.md`: lo que cambia para quien usa el editor se anota ahí y en su guía. Las
imágenes salen de la app con `npx tsx tools/readme-shots.ts`: rehacerlas cuando cambie la interfaz.

- El motor no se modifica desde aquí: es la dependencia `tenfold-engine`, de npm y con la versión exacta. `tenfold-example` es
  el código de esa misma versión, solo para las pruebas (el paquete no trae `examples/`): se suben juntas.
  Si hace falta un gancho nuevo, se propone; no se parcha en `node_modules`.
- Los comentarios y los datos no nombran un juego en particular: los juegos que usan el editor pueden ser privados.
- `packages/core` no usa DOM ni Phaser (`runtime.ts` y `cutaway.ts` traen partes del motor sin Phaser). Los tipos del proyecto
  están en `project.ts`; reutilizan los del motor.
- Un campo, comando o efecto nuevo se describe en `packages/core/src/descriptors`: de ahí salen el formulario, la revisión, la
  búsqueda y las referencias. No se hacen formularios a mano. `satisfies FieldsOf<…>` obliga a cubrir los tipos del motor.
- Todo texto que se ve va en español e inglés con `l('es', 'en')`: los del editor en `apps/editor/src/lib/strings.ts` o junto a su
  pantalla (`const T`), los de los campos en sus descriptores y los que ve el jugador en `packages/player/src/text.ts`.
- Un cambio de formato que rompa proyectos viejos sube `FORMAT_VERSION` y agrega su paso en `migrate.ts`. Abrir y guardar sin
  cambios tiene que dejar los archivos iguales byte a byte.
- Todo cambio al proyecto en la interfaz pasa por `change` (o `put`) de `lib/store.ts` y `lib/values.ts`: deshacer, revisión y
  recuperación dependen de eso.
  Una clave de trazo que empieza con `!` junta todo lo que se pinta de una vez en un solo paso de deshacer.
- Guardar, revisar y la copia de recuperación recuerdan lo de cada mapa mientras no cambie (`WeakMap` en `core/files.ts` y
  `core/validate.ts`), y solo si está congelado: un proyecto que entra al estado se congela entero. El lienzo del mapa hace lo mismo
  con sus capas (`lib/mapcache.ts`): lo que cambie cómo se ve un mapa va en su firma.
- Lo leído de `assets/` se guarda en un `Shelf` (`lib/shelf.ts`), con tope de peso: no hacer otro `Map` de imágenes o sonidos. Un
  lienzo de un mapa se mide con `cellSize` (`lib/draw.ts`), nunca con sus casillas por el tile.
- Cada parte de la ventana (`App.tsx`) se suscribe a lo suyo: `useStore()` sin selector la redibuja entera.
- Para recorrer carpetas de un proyecto, `walkFiles` (`electron/walk-files.ts`): no entra a `node_modules`.
- `core/shape.ts` revisa al abrir que cada archivo tenga la forma que el editor da por hecha; `electron/recovery.ts` guarda una copia
  por apertura y no toca las que esperan respuesta.
- Mapas: lo que cambia un mapa está en `core/mapedit.ts` y los eventos y plantillas en `core/eventedit.ts`, sin interfaz y con
  pruebas. Una casilla hereda paso, región y maleza del tile de más arriba que diga algo; lo marcado a mano se respeta.
- En qué se está trabajando (mapa, modo, herramienta, evento abierto) vive en `lib/work.ts` y no se deshace. `reveal(ruta)` lleva
  a cualquier lugar del proyecto: la usan los problemas, la búsqueda y los usos de un interruptor.
- Base de datos: crear, copiar, renombrar y recortar dibujos está en `core/dataedit.ts`; el combate de prueba y la simulación, en
  `core/trial.ts` (los corre `lib/sim.worker.ts` con el jugador automático del motor y semilla fija). Las medidas de la pantalla de
  combate del motor están en `core/descriptors/screen.ts`. Una ficha se arma con `ui/Records.tsx` (lista, detalle y costado).
- Un ajuste igual al de fábrica no se escribe en el proyecto (`put` lo quita) y un grupo de campos se escribe entero: el motor
  reemplaza el suyo, no los mezcla.
- Gráficos en `ui/Chart.tsx`: una serie, un color (`--mark`), con tabla para lectores de pantalla.
- El resumen de cada comando lo escribe `core/describe.ts` con el `summary` de su descriptor.
- Vistas previas (`ui/Preview.tsx`): el reproductor de verdad en un marco, sin plugins (`packages/player/src/preview.ts`). El marco
  de reserva se esconde con `opacity`: con `visibility` Chromium le para los cuadros y nunca avisa que está listo.
- Canciones: `core/song.ts` (formato y compases), `lib/song.worker.ts` (dibuja el sonido) y `core/ogg.ts` (archivo). El `.ogg` se
  hace al guardar o jugar si la huella `made` no calza; eso entra con `settle`, no con `change`: no se deshace ni ensucia.
- Cinemáticas: `core/cutaway.ts` dibuja (igual en el juego, en el editor y en las pruebas) y `core/cutkit.ts` da los valores de
  partida. `ui/CutawayStage.tsx` imita los sucesos de `CutawayScene` del motor: si cambian allá, cambiarlos aquí.
- Lo que se copia del motor porque importarlo traería Phaser (teclas en `core/keys.ts`, nombres de sonidos en `core/sounds.ts`) lo
  compara `tests/engine.test.ts` con el instalado.
- Plugins: viven en el disco y se escriben al momento (`electron/plugins.ts`); el proyecto guarda cuáles están encendidos y sus
  ajustes. Se compilan con esbuild sin correrlos, y solo pueden importar lo suyo, Phaser y el motor. Su API está en
  `packages/player/src/plugin-api.d.ts`: un cambio ahí puede romper plugins ajenos.
- Agentes (`docs/agents.md`): las herramientas están una sola vez en `packages/agent`, sobre `AgentHost`; los dos hosts son
  `src/lib/agent.ts` (editor abierto) y `electron/agent-folder.ts` (carpeta). Lo que lee un agente va solo en inglés, corto y con tope
  (`tests/agent.test.ts`): el detalle va en `schema` y `docs`, no en las descripciones de `defs.ts`. `server.ts` no se importa desde la
  interfaz: el SDK arma código al vuelo y la CSP lo bloquea. Un cambio entra por `applyOps`, que lo prueba en una copia y rechaza
  lo que deje errores nuevos (`validate` y `core/fieldcheck.ts`). Ninguna herramienta evalúa código ni sale de la carpeta. A la
  ventana de juego de un agente solo se le piden `state` y `act` (`packages/player/src/agent.ts`).
- Un ícono nuevo de un descriptor se agrega en `ui/icons.ts` (`tests/icons.test.ts` avisa si falta).
- La presentación de Tenfold Engine es obligatoria (`LICENSE`): va primero, siempre igual y no se salta. Solo `core/license.ts` decide si
  va; no se agrega un ajuste, un comando ni una función de plugins que la cambie. `player/src/scenes/engine-splash.ts` la muestra en un juego
  propio que termina antes de cargar los plugins. Un juego exportado ignora `from`, `trial` y `preview` (`player/src/release.ts`).
- Sello: `stageGame` escribe `seal.json` (`core/seal.ts`) y el juego exportado no parte si algo cambió. Lo que se escriba en la carpeta
  después del sello lo rompe. Los archivos sueltos de la app instalada los cuida `electron/own-files.ts`, con huellas que `build.ts` deja
  en `main.cjs`: por eso el reproductor se compila antes que la app.
- Exportar: `electron/export.ts` arma el juego en un proceso aparte (`export-worker.ts`, que `exporter.ts` lanza y corta) con
  `@electron/packager` y la plantilla de escritorio del motor. Ese proceso y sus módulos van fuera del `.asar` (`asarUnpack`), porque
  apaga la lectura de `.asar`. Lo puro (nombres, versiones, página) está en `core/release.ts`. «Jugar» usa la misma política de
  contenido que el juego exportado: no aflojar una sola.
- Instaladores: `tools/dist.ts` y `apps/editor/electron-builder.config.mjs`. Nunca firmar con un certificado que no se pidió: sin
  `CSC_LINK` ni `CSC_NAME`, `identity: null`. Lo que cambie en `electron/` o en el empaquetado se prueba también con la app
  empaquetada (`tools/check-export.ts <carpeta> <ejecutable>`): hay fallas que solo aparecen ahí.
  `@electron/packager` descompone las tildes de los nombres (NFD): macOS no lo nota y Windows no encuentra el archivo. Un nombre
  se compara letra por letra (`readdirSync`), no con `existsSync`. Las pruebas cierran la app con `endTree` (`tools/processes.ts`).
- `overrides` de `package.json`: `electron-builder` 26 pide versiones de `tar`, `minimatch` y `semver` con fallas conocidas. Se quitan
  al pasar a la 27, que ya pide las corregidas. npm 11.6 los ignora si el `package-lock.json` ya existe: después de subir
  `electron-builder`, revisar con `npm audit` que no hayan vuelto (con `npx npm@12 install --package-lock-only` se aplican).
- Seguridad: la interfaz no toca el disco, lo pide por `electron/api.ts`; toda ruta pasa por `ProjectFolder.resolve`. La ventana
  del juego va con `sandbox`, sin preload, en su propia sesión y con CSP sin `unsafe-eval`. Las pruebas evalúan con funciones,
  no con texto, porque la CSP lo bloquea.
- Los menús del motor están medidos para 1152×648: en pantallas menores van en la escena `panels` (`Ui.panels()`), con la
  cámara alejada. Las caras e íconos de un menú se dibujan en esa misma escena.
- Estilo de la interfaz: marco gris, hoja blanca, sin sombras en reposo; el color es de los dibujos del juego y el acento marca
  lo elegido. Variables en `styles.css` con `light-dark()`: no hay reglas aparte para el tema oscuro.
- La marca está en `apps/editor/src/lib/brand.ts` (nombre y puntero plegado); después de tocarla, `npx tsx tools/make-icon.ts` y
  `npx tsx tools/readme-shots.ts`. En macOS va además `build/icon.icon`, con su versión oscura (lo compila Xcode 26 o posterior;
  sin él, avisa y sale el `.icns`). El juego exportado sin ícono propio lleva el del motor, no el del editor. La carpeta de datos se
  llama `Tenfold` a propósito (`electron/main.ts`): si siguiera al nombre de la app se perderían los recientes y la recuperación.
- `templates/village` se genera: `npx tsx tools/make-templates.ts`. No editarla a mano.
- Verificar: `npm run check`; después de tocar el reproductor, `npm run check:player`; después de tocar la app, `npm run build &&
  npm run check:editor && npm run check:agent` (la del editor acepta un escenario: `npx tsx tools/check-editor.ts <carpeta> making`). Mirar las capturas.
- Commits: agregar los archivos por nombre o carpeta, no con `git add -A`.
