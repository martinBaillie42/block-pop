# Block Pop — Gameplay Spec

How Block Pop plays: an ad-free block-placing puzzle game for the iPhone home screen.

## Board
- The board is an 8×8 grid.
- Pieces are placed directly onto the board. Nothing falls (no gravity) and there is no timer.

## Pieces
- The player gets a tray of **three** block shapes at a time.
- All three must be placed before a new set of three is dealt.
- **No rotation in Classic.** Pieces are placed exactly as shown. In **Spin**, a tap turns a piece (see **Modes**).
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
- **Spin:** Classic, but pieces can be turned. The board, pieces, scoring and fair deals are the same.
  - **Tap** a piece in the tray to turn it a quarter turn clockwise. Four taps bring it back round.
  - **Drag** a piece to place it, as in Classic. The piece lifts once the finger moves. A finger that wobbles a little (under 10px) and lifts still counts as a tap.
  - Turning never flips a piece over: an L never becomes a J, and an S never becomes a Z.
  - A piece that only fits once turned is shown half faded. One that can't fit any way round is faded, as in Classic.
  - The game ends when no piece in the tray fits any way round.
- **Switching:** a **Classic | Spin** switch sits under the score. Each mode keeps its own game in progress and its own best score, so switching puts the current game away and picks up the other mode's game where it was left. The game opens in the mode played last.
- **Adventure:** set puzzles with goals, such as clearing gems or revealing a picture. **Deferred until after Classic** (see `docs/decisions.md`).

## Difficulty tuning notes
- How the pieces are dealt decides how hard the game feels. Good play rewards:
  - keeping the board open, especially the middle
  - avoiding single-cell gaps
  - setting up multi-line clears
