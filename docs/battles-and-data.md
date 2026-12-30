# Characters, items and battles

## Characters

Each character has stats that grow by level, skills to learn and starting equipment. The experience curve is in *Levels*. In
*Artwork*, you can cut characters, faces and icons out of your images.

## Items

An item can be a consumable, a weapon, armor, an accessory or a key item. You can also define your own equipment slots.

## Battle

| Tab | What it holds |
| --- | --- |
| Skills | Cost, target and effects, with a chart of the skill's effect at each level. |
| Enemies | Artwork, stats at any level, weaknesses, phases, rewards, and actions with their chances. |
| Troops | Groups of enemies that fight together. Drag each enemy into position on the battle screen. |
| Statuses, Elements, Rules | The engine's battle settings. Values you change have a button to reset them. |
| Screen | Positions, background and effects of the battle screen, with a preview. |
| Simulator | Runs hundreds or thousands of battles in the background and shows wins, rounds, HP left, wins by level and results by character. |

*Test battle* starts a battle against any troop, so you don't have to reach it in the game. Each entry lists the places that
use it, and renaming its id updates all of them.

## Balancing a fight

![The battle simulator](images/simulator.png)

1. In *Troops*, select a troop and press **Simulate**.
2. Set the party's level and equipment, and how many battles to run.
3. Check the chart of wins by level to see when the battle becomes too easy or too hard.
4. Change the enemy and run the simulation again. The same setup always gives the same result, so any difference comes from
   your change.

Battles are played by the engine's automatic player, which targets weaknesses, heals and guards. Use the results as a guide,
since real players will do better or worse.
