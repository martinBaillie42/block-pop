# Block Pop — Gameplay Spec

How Block Pop plays: an ad-free block-placing puzzle game for the iPhone home screen.

## Board
- The board is an 8×8 grid.
- Pieces are placed directly onto the board. Nothing falls (no gravity) and there is no timer.

## Pieces
- The player gets a tray of **three** block shapes at a time.
- All three must be placed before a new set of three is dealt.
- **No rotation.** Pieces are placed exactly as shown.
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
- The game ends when **none of the remaining pieces in the tray fits anywhere** on the board.
- Placement order matters: one bad placement can leave the other pieces with nowhere to go.

## Modes
- **Classic:** endless play for a high score. **This is the first mode to build.**
- **Adventure:** set puzzles with goals, such as clearing gems or revealing a picture. **Deferred until after Classic** (see `docs/decisions.md`).

## Difficulty tuning notes
- How the pieces are dealt decides how hard the game feels. Good play rewards:
  - keeping the board open, especially the middle
  - avoiding single-cell gaps
  - setting up multi-line clears
