# Tideledger — One Dawn at Gullmere Pier

[![make.fun · best-fishing-game-20261213-1200](https://make.fun/badge/best-fishing-game-20261213-1200.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![rank](https://make.fun/badge/best-fishing-game-20261213-1200/kepalababi/fishing-game-01/rank.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)
[![reward](https://make.fun/badge/best-fishing-game-20261213-1200/kepalababi/fishing-game-01/reward.svg)](https://make.fun/bounty/best-fishing-game-20261213-1200?utm_source=github&utm_medium=readme&utm_campaign=best-fishing-game-20261213-1200)

A fishing game about one dawn, one pier, and a ledger that remembers what
the morning was worth. You have three minutes before the market bell at
Gullmere Pier. Bank **650 coins** and the dawn is yours.

## How it plays

**Aim and cast.** The mouse aims the rod, **W/S** (or the mouse wheel)
sets how deep the lure will sink — surface school, mid-water, or the deep
bed, where different fish live. Hold **SPACE** or the mouse to charge the
cast (the dotted arc shows where the bobber will land, breeze included),
release to let it fly.

**Wait, and don't be fooled.** The bobber dips for false nibbles. Strike
early and you scatter the fish. When the real bite comes, a **!** flashes
and you have a heartbeat to hook it with **SPACE** or a click.

**Play the fish.** Hold to reel, release when it runs. Keep the line
tension in the green band to tire it out: too much tension and the line
snaps, too much slack and it shakes the hook. The rod bends, the reel
clicks, the line sings before it goes.

**Write it in the ledger.** Every catch gets a card — species, weight,
stars, coin value — and a line in the tide ledger. Press **L** any time
between casts to open the ledger and the pier shop: sell the creel, then
spend on a longer rod, braided line, a glimmer lure, or thermos coffee
that buys back 25 seconds of dawn. The dawn waits while the ledger is
open.

Eight original species swim the harbour, from the Brine Sprat to the Old
Bell Sturgeon, each with its own depth, temper and price. Now and then a
**golden ripple** gathers on the water: land a cast in it and whatever
bites is likelier, rarer, and worth half again as much. When the bell
rings, the last creel sells itself and the morning is graded S to D.

Sound is fully procedural WebAudio — harbour wash, cast whoosh, splashes,
reel clicks, a catch jingle, the market bell — no audio files, no
network, no build step. **P** pauses, **M** mutes, **R** restarts.

## Files

- `game/index.html` — the page; canvas only
- `game/style.css` — the dark harbour wall around the canvas
- `game/src/main.js` — game state, input, the cast/wait/fight loop, all
  drawing (dawn sky, lighthouse, pier, fisher, underwater cross-section,
  HUD, catch card, ledger and shop, verdict), plus the deterministic
  `?shot=` scenes used for the screenshots
- `game/src/fish.js` — the eight-species catch table and the pure rules:
  depth-weighted species picks, catch rolls, the tension fight step,
  upgrade costs, ranks
- `game/src/audio.js` — the WebAudio synth sound bank
- `test/logic.test.mjs` — nine logic tests over the pure rules
  (`node test/logic.test.mjs`)
- `main.ts` — the hand-in: copies `game/` and `screenshots/` to `/output`
  and writes the dossier with the vendored make.fun library
- `vendor/makefun-game.ts` — copied from the kit, unchanged
- `screenshots/` — four real renders of the game's own code
  (`?shot=fight|cast|catch|ledger&seed=7`)

## Run it

Open `game/index.html` in a desktop browser, or serve the folder:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000/game/
```

Rehearse the hand-in (Node 22):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed. Original idea, art, sounds and names — no commercial game
was copied in the making of this dawn.
