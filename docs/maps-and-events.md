# Maps and events

![A map with an event open](images/maps-light.png)

## Maps

Four modes over the same canvas (keys `1` to `4`):

| Mode | What it does |
| --- | --- |
| Events | Click a tile to place an event from a template (person, sign, chest, door, shopkeeper, companion, boss, bed, pushable block, pressure plate) or a blank one. Drag to move it, copy and paste it into any map or project. |
| Paint | Layers with pencil (`B`), rectangle (`R`), fill (`G`) and eraser (`E`). Right-click takes a tile from the map. |
| Passage | Where you can walk, by whole tiles or one side at a time. Painted tiles already bring their own passage. |
| Zones | Regions for random battles and ice, ambience (water, lava, leaves, butterflies…) with the map's weather, counters to talk over, and tall grass. |

`P` and a click start the game on any tile. The wheel moves the view; with Ctrl or Cmd it zooms.

## Events

Events have pages with conditions, a graphic, a trigger and a list of commands that covers the engine's whole event
language. Routes can be drawn on the map, and dialogue shows a preview with its colors and buttons. In the command list,
the arrows move, Alt with the arrows reorders, and copy, cut, paste and Delete work as usual.

## Tilesets

Tilesets say what each tile does once, and every map that uses it is updated, except tiles changed by hand on a map.
Automatic brushes take a 47-piece template of 10 × 5 tiles.

## Story

Story holds common events, and lists every switch and variable with the places that use it. Renaming one updates them all.
*Try the story* plays the game on its own, without graphics and winning every battle, and reports how far it got, the maps it
never reached and the events that never ran.

## Importing from Tiled

The import button over the map list reads `.tmx` and `.json` maps (embedded or external tilesets, any encoding except Zstandard,
infinite maps, layer groups), with their images. If a `.meta.json` or `.events.json` in the engine's format sits beside
the map, it comes along. Whatever can't be brought is listed at the end.
