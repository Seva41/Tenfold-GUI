# The project folder

A project is a folder of readable JSON files. Saving only writes the files that changed, which keeps git diffs small.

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

Some values that would be code in a hand-written game are stored as text. Curves are formulas such as `20 + level * 15`, which are
evaluated by a small parser and never with `eval`. Messages are templates such as `{name} gets up.`

## Importing a game written in code

Use the Tiled importer for the maps. Commands, skills, enemies and items use the engine's format, so you can write a script that
converts the game's data to the project's JSON. Anything the game adds to the engine's scenes has to be moved to
[plugins](plugins.md).
