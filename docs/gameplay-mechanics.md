# Block Pop — Gameplay Spec

How Block Pop plays: an ad-free block-placing puzzle game for the iPhone home screen.

## Board
- The board is an 8×8 grid.
- Pieces are placed directly onto the board. Nothing falls (no gravity) and there is no timer.

## Pieces
- The player gets a tray of **three** block shapes at a time.
- All three must be placed before a new set of three is dealt.
- **No rotation in Classic.** Pieces are placed exactly as shown. In **Spin**, a tap turns a piece (see **Modes**).
- A piece in the tray that can't go anywhere on the board the way it faces is drawn **hollow**: a flat outline in its own colour, with the background showing through the middle. It can't be picked up: trying just makes it shake, with a soft "uh-uh". It fills in again as soon as it fits, for example when a clear makes room.
- The set of shapes includes 2×2 and 3×3 squares, 3×2 and 2×3 rectangles, straight bars of 4 and 5 (no single blocks or shorter bars), small and large corners, L-shapes, T-shapes and S/Z-shapes.

## Clearing lines
- A completely filled **row or column** clears.
- Rows and columns can clear together in the same move.
- Clearing several lines at once scores bonus points.

## Scoring and combos
- Points for each block placed, plus points for each line cleared.
- Multi-line clears score more than single clears.
- Clearing lines on back-to-back placements builds a **combo/streak multiplier**. This is the main way to get high scores.

## Game over
- The game ends when **none of the remaining pieces in the tray fits anywhere** on the board (in Spin: any way round).
- Placement order matters: one bad placement can leave the other pieces with nowhere to go.

## Modes
- **Classic:** endless play for a high score. Pieces are placed exactly as dealt. This was the first mode built.
- **Spin:** Classic, but pieces can be turned. The board, the shapes and scoring are the same, but the deals are harder, because turning makes every piece easier to fit.
  - **Tap** a piece in the tray to turn it a quarter turn clockwise. Four taps bring it back round. The 2×2 and 3×3 squares look the same turned, so they don't turn: a tap makes them shake instead.
  - **Drag** a piece to place it, as in Classic. The piece lifts once the finger moves. A finger that wobbles a little (under 10px) and lifts still counts as a tap.
  - Turning never flips a piece over: an L never becomes a J, and an S never becomes a Z.
  - A piece that doesn't fit the way it faces is hollow, as in Classic, even if it would fit turned. Trying to drag a hollow piece just makes it shake, but a tap still turns it. It fills in once it's turned a way that fits.
  - The game ends when no piece in the tray fits any way round.
  - **Bigger pieces:** Spin deals big corners, 5-long bars, 3×3 squares and rectangles far more often than Classic. L, J, T, S and Z shapes come up a little less often, 4-long bars are rare, and 2×2 squares and small corners almost never come up.
  - **Harder sets:** every set of three can still all be placed (turning allowed), but Spin looks at up to four such sets and deals the one with the least room on the board.
  - **Order matters more as a game goes on:** a set of three can be placed in up to 6 orders. From about move 30, more and more often, Spin deals a set where some of those orders don't work (on a crowded board, where such sets turn up): of up to four, the one that works in the fewest orders. From about move 90 it does this whenever it can. At least one order always works.
- **Switching:** a **Classic | Spin** switch sits under the score. Each mode keeps its own game in progress and its own best score, so switching puts the current game away and picks up the other mode's game where it was left. The game opens in the mode played last.
- **Adventure:** set puzzles with goals, such as clearing gems or revealing a picture. **Deferred until after Classic** (see `docs/decisions.md`).

## Difficulty tuning notes
- How the pieces are dealt decides how hard the game feels. Good play rewards:
  - keeping the board open, especially the middle
  - avoiding single-cell gaps
  - setting up multi-line clears
- Spin is played by an adult (Classic by a child), so it is dealt harder than Classic, and it gets harder as a game goes on. It rewards thinking about which order to place the three pieces in. A player who places pieces well but doesn't plan the order can expect shorter games in Spin than in Classic. The settings are in `js/logic.js` (see "Spin mode: harder deals" and "Spin mode: trays where order matters" in `docs/decisions.md`).
