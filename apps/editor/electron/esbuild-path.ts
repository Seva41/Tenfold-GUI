// esbuild es un programa aparte y lee dónde está al cargarse. Instalada la app, va junto a los recursos (no cabe en el `.asar`):
// este archivo se importa antes que cualquiera que use esbuild.
import { app } from 'electron';
import path from 'node:path';

if (app.isPackaged) process.env.ESBUILD_BINARY_PATH = path.join(process.resourcesPath, 'esbuild', process.platform === 'win32' ? 'esbuild.exe' : 'esbuild');
