# The project folder

A folder of readable JSON that works well with git. Saving only writes the files whose content changed.

```
my-game/
  tenfold.json            name, version, screen, starting point, format version
  data/*.json             characters, skills, enemies, items, rules, theme, audio…
  maps/map1.json          standard Tiled JSON (it also opens in Tiled)
  maps/map1.meta.json     collision, regions, encounters, music
  maps/map1.events.json   events
  assets/                 images and audio
  plugins/                your own code, if any
```

Values that would be code in a hand-written game are data here: curves are formulas (`20 + level * 15`, evaluated by a
small parser, never with `eval`) and messages are templates (`{name} gets up.`).

## A game already written in code

Its maps come in through the Tiled importer. For the rest, a script can write the project's JSON straight from the game's own
data, since commands, skills, enemies and items use the engine's format, and what the game adds to the engine's scenes goes in
[plugins](plugins.md).
