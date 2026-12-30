# Characters, items and battles

## Characters

Characters have stats that grow by level, skills to learn and starting equipment. *Levels* holds the experience curve,
and *Artwork* cuts characters, faces and icons out of your images.

## Items

Items are consumables, weapons, armor and accessories, plus any equipment slot of your own.

## Battle

| Tab | What it holds |
| --- | --- |
| Skills | Cost, target and effects, with a chart of what the skill does as its user levels up. |
| Enemies | Artwork, weaknesses, actions with their odds, phases, rewards, and their stats at any level. |
| Troops | Who fights together. Drag each enemy to its place on the battle screen. |
| Statuses, Elements, Rules | Everything the engine lets you tune. A changed value shows a button to restore it. |
| Screen | Positions, background and effects of the battle screen, with a preview. |
| Simulator | Fights hundreds or thousands of battles in the background: wins, rounds, health left, wins by level and what each member did. |

*Try the battle* plays any troop on the real engine, without reaching it in the game. Renaming an id updates every place that
uses it, and each entry lists those places.

## Balancing a fight

![The battle simulator](images/simulator.png)

1. In *Troops*, pick the fight and press **Simulate**.
2. Set the party's level and equipment, and how many battles to run.
3. Look at the wins by level: the chart shows when the fight stops being a risk.
4. Change the enemy and come back. The same setup always gives the same result, so any difference comes from your change.

The engine's automatic player fights: it hits weaknesses, heals and guards. Take its numbers as a guide, not as what every
player will get.
