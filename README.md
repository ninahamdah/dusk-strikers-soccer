# Dusk Strikers — 5v5, Stamina 100, 90:00

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/ninahamdah/dusk-strikers-soccer/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/ninahamdah/dusk-strikers-soccer/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A night match under the floodlights: 5-a-side, 90 match minutes in 150 real seconds, stamina sprint, and one decision that matters — shoot now, or cut back? Every shot is priced by expected goals, and the banner shows both numbers while the ball is in flight.

The scene is one whole painted illustration: four state variants of the same night match (kickoff, attack, shot, goal) with the players and the ball painted into the illustration. The code draws only the interface over them — scoreboard, clock, stamina, threat tags, the xG dilemma banner, goal banners and the full-time ledger. The four screenshots tell one match in order: a goal at 84:00 puts DUSK 3–2 up, the cover is the 89:06 shot to kill the game, and the ledger is that same match played out to the whistle.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. No build step, no network requests: `game/` is plain static files.

## Play

- **WASD / arrow keys** — move the controlled player (auto-switches to the home player nearest the ball)
- **Space** — shoot at the goal (or click on the pitch to shoot towards the click)
- **X** — pass to the best-placed mate
- **Shift** — sprint (drains stamina 100, regens when you stop)
- **P** — pause, **M** — mute, **Enter** — start

The away side is driven by the AI: pressing, tackling, passing, shooting, goalkeeping with saves. Throw-ins, corners and goal kicks all restart play; the match ends at 90:00 with a full-time ledger (score, shots, on target, saves, xG, possession).

## Screenshots

`?shot=start|action|goal|end` stages a scene from the real rules (same seed gives the same frame): kickoff under the title screen, the 89th-minute shot with the xG dilemma banner, the goal, and the same match played out to the ledger. The four screenshots in `screenshots/` are renders of those scenes in a desktop browser.

---

<sub>Entered on [make.fun](https://make.fun/?ref=vdsf53gd&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
