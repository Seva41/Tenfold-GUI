// La interfaz: va encima de todo, con el tema del proyecto y el nombre del lugar. Casi todos los menús a pantalla completa
// del motor están medidos para 1152×648: `panels` los dibuja en otra escena, con la cámara alejada si la pantalla es más chica.
import Phaser from 'phaser';
import { UiScene } from 'tenfold-engine/scenes/ui';
import { resolveTheme } from 'tenfold-engine/ui/theme';
import type { UiKit, UiKitOptions } from 'tenfold-engine/ui/kit';
import { ZoneBanner } from 'tenfold-engine/ui/zone';
import { menuKeys } from '../keys';
import { session } from '../session';
import { WatchedInput, WatchedKit } from '../watch';

const kitOptions = (): UiKitOptions => ({ theme: resolveTheme(session().project.data.interface.theme, { sound: id => { session().se(id); } }), hero: () => session().save.heroName });

export class Ui extends UiScene {
  zone!: ZoneBanner;
  constructor() { super('ui'); }
  override create() {
    this.kit = new WatchedKit(this, { ...kitOptions(), input: new WatchedInput(this, menuKeys()) });
    this.zone = new ZoneBanner(this.kit);
    this.scene.launch('panels');
  }
  /** Los componentes para un menú que necesita `w`×`h`: los mismos si cabe, o los de la escena alejada. */
  panels(w = 1152, h = 648): UiKit {
    const { width, height } = this.scale;
    return width >= w && height >= h ? this.kit : (this.scene.get('panels') as Panels).fit(Math.min(width / w, height / h), this.kit);
  }
}

export class Panels extends Phaser.Scene {
  private kits = new Map<number, UiKit>();
  private zoom = 1;
  constructor() { super('panels'); }
  create() {
    this.kits.clear();
    this.cameras.main.setOrigin(0, 0);
    // El texto se dibuja ya al tamaño en que se va a ver: achicado por la cámara saldría roto.
    const text = this.add.text.bind(this.add);
    this.add.text = (x, y, s, style) => text(x, y, s, { ...style, resolution: this.zoom });
  }
  fit(zoom: number, base: UiKit): UiKit {
    this.zoom = zoom;
    this.cameras.main.setZoom(zoom);
    let kit = this.kits.get(zoom);
    if (!kit) { kit = new WatchedKit(this, { ...kitOptions(), input: base.input, width: Math.ceil(this.scale.width / zoom), height: Math.ceil(this.scale.height / zoom) }); this.kits.set(zoom, kit); }
    return kit;
  }
}
