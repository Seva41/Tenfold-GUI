# Maps and events

![A map with an event open](images/maps-light.png)

## Maps

The map has four modes. Switch between them with keys `1` to `4`.

| Mode | What it does |
| --- | --- |
| Events | Click a tile to add a blank event or one from a template (person, sign, chest, door, shopkeeper, companion, boss, bed, pushable block or pressure plate). Drag an event to move it. You can also copy it and paste it into another map or project. |
| Paint | Paint on layers with the pencil (`B`), rectangle (`R`), fill (`G`) and eraser (`E`). Right-click the map to pick up a tile. |
| Passage | Set where the player can walk, for a whole tile or for one side of it. Painted tiles use the passage set in their tileset. |
| Zones | Mark regions for random battles and ice, ambience (such as water, lava, leaves or butterflies), counters the player can talk across, and tall grass. The map's weather is here too. |

Press `P` and click a tile to start the game there. Use the mouse wheel to scroll, or hold Cmd/Ctrl to zoom.

## Events

An event has one or more pages. Each page has its own conditions, graphic, trigger and commands, and all of the engine's event
commands are available. You can draw movement routes on the map, and dialogue has a preview with its colors and buttons.

In the command list, use the arrow keys to move between commands and Alt + arrow keys to reorder them. Copy, cut, paste and
Delete also work.

## Tilesets

Set each tile's properties in the tileset. When you change them, every map that uses the tileset is updated, except for tiles you
changed by hand on a map. Automatic brushes use a 47-piece template of 10 × 5 tiles.

## Story

The *Story* section has the common events and a list of every switch and variable, with the places that use each one. Renaming a
switch or variable updates all of them.

*Test the story* goes through the game automatically, without graphics and winning every battle. It reports how far it got, which
maps it didn't visit and which events didn't run.

## Importing from Tiled

Use the import button above the map list to import `.tmx` and `.json` maps with their images. Embedded and external tilesets,
infinite maps, layer groups and every encoding except Zstandard are supported. If there is a `.meta.json` or `.events.json` file
in the engine's format next to the map, it's imported too. When the import finishes, the editor lists anything it had to leave
out.

If the map uses an image or a tileset from outside its own folder, the editor asks before copying it into the project. Only say yes
if you know the map. Files on another computer are never loaded.
