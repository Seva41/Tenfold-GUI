# CLAUDE.md

Editor visual para juegos de Tenfold Engine (Electron, React, TypeScript). El código y sus comentarios van en español; la
documentación (`README.md`) va en inglés. Presentación y estructura en `README.md`.

- El motor no se modifica desde aquí: es la dependencia `tenfold-engine`, fijada a un commit hasta que la 0.16.0 esté en npm.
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
- Seguridad: la interfaz no toca el disco, lo pide por `electron/api.ts`; toda ruta pasa por `ProjectFolder.resolve`. La ventana
  del juego va con `sandbox`, sin preload, en su propia sesión y con CSP sin `unsafe-eval`. Las pruebas evalúan con funciones,
  no con texto, porque la CSP lo bloquea.
- Los menús del motor están medidos para 1152×648: en pantallas menores van en la escena `panels` (`Ui.panels()`), con la
  cámara alejada. Las caras e íconos de un menú se dibujan en esa misma escena.
- Estilo de la interfaz: marco gris, hoja blanca, sin sombras en reposo; el color es de los dibujos del juego y el acento marca
  lo elegido. Variables en `styles.css` con `light-dark()`: no hay reglas aparte para el tema oscuro.
- `templates/village` se genera: `npx tsx tools/make-templates.ts`. No editarla a mano.
- Verificar: `npm run check`; después de tocar el reproductor, `npm run check:player`; después de tocar la app, `npm run build &&
  npm run check:editor`. Mirar las capturas.
- Commits: agregar los archivos por nombre o carpeta, no con `git add -A`.
