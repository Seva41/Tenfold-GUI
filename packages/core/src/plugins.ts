// Plugins: código propio de un juego, en `plugins/<id>/`. `plugin.json` declara los comandos y ajustes (el editor los muestra
// sin correr nada) y `main.ts` dice qué hacen. El código solo corre dentro de la ventana del juego, nunca en el editor.
import type { Field, Lang } from './fields';
import type { PluginManifest, Project } from './project';
import { pluginField } from './walk';

export const PLUGIN_ID = /^[a-z][a-z0-9-]{0,39}$/;
/** Los plugins encendidos que existen, en el orden en que se cargan. */
export const activePlugins = (p: Pick<Project, 'manifest' | 'plugins'>): PluginManifest[] => p.manifest.plugins.filter(id => Object.hasOwn(p.plugins, id)).map(id => p.plugins[id]);
export const pluginPath = (id: string, file = 'plugin.json'): string => `plugins/${id}/${file}`;

/** Los ajustes que declara un plugin, como campos del editor. */
export const settingFields = (m: PluginManifest): Record<string, Field> => Object.fromEntries(Object.entries(m.settings ?? {}).map(([k, v]) => [k, pluginField(v, k)]));
/** Los valores de esos ajustes: los de fábrica con los del juego encima. */
export function settingValues(p: Pick<Project, 'data'>, m: PluginManifest): Record<string, unknown> {
  const init = Object.fromEntries(Object.entries(m.settings ?? {}).map(([k, v]) => [k, (v as { init?: unknown } | null)?.init ?? null]));
  return { ...init, ...p.data.options.plugins?.[m.id] };
}

/** Los archivos de un plugin nuevo: un comando que ya funciona, para cambiarlo. */
export function newPlugin(id: string, name: string, lang: Lang): Record<string, string> {
  const t = (es: string, en: string) => (lang === 'es' ? es : en);
  const manifest: PluginManifest = {
    id, name, version: '0.1.0', description: '', main: 'main.ts',
    commands: { greet: { label: t('Saludar', 'Greet'), icon: 'puzzle', summary: t('Saludar a {who}', 'Greet {who}'), fields: { who: { kind: 'text', label: t('A quién', 'Who'), init: t('viajero', 'traveler') } } } },
    settings: { shout: { kind: 'bool', label: t('Saludar a gritos', 'Shout the greeting'), init: false } },
  };
  return {
    'plugin.json': `${JSON.stringify(manifest, null, 2)}\n`,
    'main.ts': `// ${t('Qué hacen los comandos de este plugin. Los nombres y sus campos están en plugin.json.', 'What this plugin’s commands do. Their names and fields live in plugin.json.')}
import type { PluginApi } from '../plugin';

export default function setup(api: PluginApi) {
  // ${t('Un comando de los eventos. `c` trae los campos que se llenaron en el editor.', 'An event command. `c` holds the fields filled in the editor.')}
  api.command('greet', async c => {
    const text = \`${t('¡Hola, ${c.who}!', 'Hello, ${c.who}!')}\`;
    await api.say(api.settings.shout ? text.toUpperCase() : text);
  });

  // ${t('También se puede extender cualquier escena del motor:', 'Any engine scene can be extended too:')}
  // api.extendMap(Base => class extends Base {
  //   create() { super.create(); console.log('map', this.map.name); }
  // });
}
`,
  };
}
/** Los tipos que ve el editor de código de cada quien (\`plugins/plugin.d.ts\`): se escriben junto a los plugins. */
export const PLUGIN_TYPES_FILE = 'plugins/plugin.d.ts';
