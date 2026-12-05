# Block Pop — Decisions

## Name: Block Pop
- **Date:** 2026-11-28
- **Decision:** The game is called **Block Pop**. The repo name is `block-pop`.
- **Why:**
  - It's short, easy for a child to say, and fits under a home-screen icon without being cut off.
  - It's an original name rather than one borrowed from an existing game, which matters because the repo is public.

## Scope: Classic mode first
- **Date:** 2026-11-28
- **Decision:** Build **Classic mode** first: endless play for a high score.
- **Deferred:** Adventure mode (set puzzles with goals, such as clearing gems or revealing a picture) will come later, once Classic is done.
- **Update (2026-12-04):** Classic is built. A second endless mode, **Spin** (pieces can be turned), now sits beside it: see **Spin mode** below. Adventure is still deferred.

## Platform: web app, not native iOS
- **Date:** 2026-11-28
- **Decision:** Build Block Pop as a web app (HTML/JavaScript) that is added to the iPhone home screen through Safari (Share → Add to Home Screen). It is not a native Swift app.
- **Why:**
  - A native iOS app needs a Mac with Xcode to build and install.
  - Apps installed with a free Apple ID stop working after 7 days.
  - A web app can be built and tested entirely through Claude Code, works offline once installed, and never expires.
- **Note:** The app needs a small "update available" check so the copy saved on the phone picks up new deploys.

## Hosting: public GitHub repo + GitHub Pages
- **Date:** 2026-11-28
- **Decision:** Host the code in a **public GitHub repo** and serve it with **GitHub Pages**. Every push to the main branch redeploys automatically.
- **Why:** It's the simplest setup: one account, nothing else to connect, and it's free. The usage limits (about 100 GB a month of bandwidth and about 10 builds an hour, both soft limits) are far beyond what this game needs.
- **Trade-off accepted:** The source code is publicly visible.

### Alternatives considered
- **Cloudflare Pages (with a private repo)**
  - Considered but not chosen this time, **purely to keep things simple**. It was otherwise a strong option.
  - It keeps the code private and has generous free limits: 500 builds a month and unlimited bandwidth.
  - Every branch or pull request gets its own preview link.
  - It needs a one-off link to GitHub.
  - It's a good fallback if private code or preview links become important.
- **Netlify:** Rejected. The free plan allows about 20 production deploys a month (300 credits, 15 per deploy), and sites pause when the credits run out.

## Scoring
- **Date:** 2026-11-28
- **Decision:**
  - **1 point per block placed** (a 2×2 square is 4 points).
  - **Lines:** `20 × lines² × streak`. One line is 20, two at once is 80, three is 180, four is 320. Rows and columns count the same.
  - **Streak (combo):** goes up by 1 on every placement that clears at least one line and multiplies the line points (streak 1 = ×1, streak 2 = ×2, ...). It resets only after **3 placements in a row with no clear**.
  - **All clear:** +300 bonus when a move empties the whole board.
- **Why:**
  - Squaring the line count makes multi-line clears clearly worth setting up, which the spec asks for.
  - A strict "clear on every single placement" streak is very hard to keep going, especially for a child. Allowing up to two misses (roughly one tray's worth of setting up) keeps combos achievable while still rewarding steady clearing.
  - Block points are small so lines and streaks are where big scores come from.
- **Tuning:** the numbers live at the top of `js/logic.js`.

## Piece dealing
- **Date:** 2026-11-28
- **Decision:**
  - 32 shapes (each way round is its own shape: Classic has no rotation, and turning a piece in Spin swaps it for another of these shapes): bars of 4 and 5, 2×2 and 3×3 squares, 3×2 and 2×3 rectangles, small and large corners, L, T and S/Z shapes.
  - Each shape has a weight; small and simple shapes (2×2, 4-long bars) come up more often than 3×3 squares, 5-long bars and awkward shapes. Spin has its own weights, which favour the big pieces (see **Spin mode: harder deals**).
  - **Fair deals:** a new tray of three is only dealt if all three pieces can be placed on the current board in *some* order (line clears included). Up to 40 random trays are tried; if none works (very crowded board), each piece is at least one that fits somewhere on its own. A tray of three identical shapes is rerolled.
  - Each piece gets a random colour from seven. Colour is only decoration.
- **Why:** the game should only end because of the player's choices (placement order, leaving gaps), never because of an impossible deal. That feels fair to a child, and the player still has to find the order that works.
- **Update (2026-11-28):** removed the single block and the 2- and 3-long bars (both orientations). Martin asked for this. A saved game whose tray holds a removed shape keeps its board and score and gets a fresh tray.
- **Update (2026-11-28):** added a 3×2 rectangle (3 wide, 2 tall) and a 2×3 rectangle (2 wide, 3 tall), at Martin's request. Each comes up as often as the 3×3 square.
- **Deferred:** a difficulty ramp (harder shapes as the score rises). Revisit after playtesting. (Spin got one on 2026-12-05: see **Spin mode: trays where order matters**. Classic still has none.)

## Visuals and feel
- **Date:** 2026-11-28 (revised the same day: the first "candy" look was replaced, see below)
- **Decision:**
  - **Bold pop-art look.** Plain mid blue background (`#2563d9`) (no stripes or background animation). The board sits on a dark blue panel with a darker blue outline and no drop shadow. The three pieces to choose from sit straight on the background, with no panel around them. Blocks are square with a four-sided bevel around a flat face: a pale top edge, a slightly lighter left edge, a slightly darker right edge, a darker bottom edge and a thin dark outline in a deep shade of the block's own colour, with no shine spot. in seven strong colours: red, blue, yellow, green, orange, purple and cyan. (Revised 2026-11-28: Martin asked to drop the shine spot, the sliding stripes and the tray panel, and for a pale blue background and a dark blue grid instead of black. Revised again the same day: Martin asked to remove the black drop shadows from the grid, text and icons, and then for a background blue that passes accessibility contrast with the white text. `#2563d9` gives white text a 5.4:1 contrast ratio, above the WCAG AA 4.5:1 needed even for the small "Best" label, and is clearly lighter and brighter than the dark blue board. Revised again the same day: Martin shared a reference picture and asked for its block shading style (four bevelled sides, each its own shade, and a dark coloured outline instead of black) while keeping our colours.)
  - **No rounded corners anywhere**: blocks, board, buttons, dialogs and particles are all square. Text is heavy italic system type with no drop shadows: the score bar text is white, and pop-up words keep a thick black outline so they stand out over the board. The restart button, app icon, pop-up boxes, their buttons and the update banner have no drop shadow either; buttons shrink slightly when tapped. The only shadow left is the soft one under a piece while it's being dragged. One HTML canvas draws the board and tray; the score, buttons and pop-ups are plain HTML.
  - Dragging: touch a piece in the tray and drag it. On touch, the piece floats **above the finger** so it isn't hidden, leans in the direction it's moving and casts a hard shadow. A faint "ghost" shows where it will land, and lines that would clear flicker in the piece's colour.
  - Placing a piece slams it down (it lands slightly oversized and snaps to size). New trays spin in.
  - **Line clears go big:** the screen (board, tray and score bar) **shakes**, harder for more lines and hardest for an all clear; laser beams shoot along each cleared line across the whole screen; the screen flashes white; square shockwaves spin out from the piece; every cleared block swells, flashes white and is blasted off the board, tumbling under gravity, in a ripple outwards from the piece; confetti flies everywhere; the score jumps. A word slams in for every clear ("POP!", "BAM!", "WOW!", "BOOM!" for one line; "GREAT!", "AMAZING!", "INCREDIBLE!", "UNREAL!" for more; "ALL CLEAR!"), plus "COMBO xN" on a streak.
  - If the phone has **Reduce Motion** on, there's no shake, flying blocks, confetti, or shockwaves; blocks simply fade out with a short flash.
  - A piece in the tray that can't go on the board the way it faces is drawn hollow (a flat outline in its own colour, with the background showing through the middle) and can't be picked up: trying to pick it up just makes it shake, with a soft "uh-uh". It fills in once it fits. In Spin that includes a piece that would fit turned, which fills in once it's turned a way that fits. (Revised 2026-12-05: such pieces used to be faded, which was hard to spot, and then grey, which made them look dead. See **Clearer pieces that won't fit, and squares don't turn**.)
  - Sound effects: see **Sound** below. iPhone Safari has no vibration API, so no haptics.
- **Why:** Martin asked for a more dynamic design, more primary colours, no rounded corners, a screen shake on line clears and a much more over-the-top clear animation. Big flat blocks with strong outlines are still easy for a child to see and grab, and the ghost and line flicker make it clear what will happen before letting go.

## App icon
- **Date:** 2026-11-28
- **Decision:** the home-screen icon is drawn by `tools/make-icons.cjs` in the same style as the game: the plain mid blue background (`#2563d9`), a small 3x3 board on the dark blue panel with its darker blue outline and blue empty cells, and blocks with the same four-sided bevel and dark coloured outline. A T of blocks sits on the board with a cyan block tumbling off the corner. (Revised 2026-11-28: the icon still showed the old striped background, black board and black-outlined blocks with a shine spot, so it was redrawn to match the new look.)
- **Why:** the icon is the first thing she sees on the home screen, so it should look like the game it opens.

## Sound
- **Date:** 2026-11-28
- **Decision:**
  - Every sound is **made in code** with the Web Audio API (`js/sound.js`), with no sound files. Nothing extra to download or cache, it works offline, and it needs no third-party scripts.
  - Sounds: a blip on picking up a piece, a boing when it's dropped off the board and goes back, a swish and click when a piece turns (Spin), a soft, low "uh-uh" when a piece won't go (added 2026-12-05), a thunk on placing (deeper for bigger pieces), and a laser zap, a ripple of pops and a rising jingle on a line clear (longer and higher for more lines, with a boom for two or more). A streak raises the pitch of the clear and adds a climbing "whoop". An all clear adds a boom and a trumpet fanfare. A new set of pieces whooshes and ticks in. Game over plays a gentle, silly "wah wah wahhh", followed by a sparkly run if it's a new best score.
  - A **sound on/off button** (speaker icon) sits in the top-left corner, with restart in the top-right corner and the score in the middle with the best score underneath. (Revised 2026-11-28: it first sat beside restart, but Martin felt that corner looked crowded and lopsided.) The choice is saved on the phone. Turning sound on plays a short "ding-ding" so it's clear it worked.
  - iPhone only allows audio to start inside a tap, so every touch wakes the audio up. The game respects the Ring/Silent switch and mixes with any music already playing, like other games.
  - (Revised 2026-11-28: sound didn't work when the app was first opened.) iPhone only starts sound after a real tap (a click), and dragging a piece doesn't count, so a player who only drags never hears anything until they tap a button. A first try, starting the sound when a finger lifts off the board, didn't help on Martin's daughter's phone; turning the sound button off and on did. So the game first showed a start screen with a Play button, which worked. (Revised 2026-11-28: Martin preferred something lighter.) Now a message, **"Tap anywhere to play"**, sits in the empty space under the pieces instead, and the game shows behind it. Pieces can't be picked up until the first tap anywhere, which starts the sound and clears the message. (Revised 2026-11-28: play was first allowed behind the message, but a player who only drags never taps, so it stayed up with no sound. Martin asked for play to be blocked until the tap.) It only appears when sound is on and not already playing: not when the sound button is off, not behind the game-over box, and again after coming back to the app only if iOS has paused the sound.
  - A compressor sits after the master volume so lots of sounds at once (a big clear plus a combo) don't distort. Small, frequent sounds (pick up, place) are quieter than the big moments.
  - The score text shrinks once it reaches 5 digits, and a little more on small phones (iPhone SE), so a long score still fits between the two buttons. (Fixed 2026-12-04: the score's line now keeps its height when the text shrinks. It used to get about 15px shorter, but the board wasn't laid out again for the extra room, so it was drawn slightly stretched and pieces could land a little away from where they were dropped. Switching mode would have made this happen more often.)
- **Why:** Martin asked for sounds. Making them in code keeps the game small and offline-friendly, and lets each sound change with the size of the clear and the streak, so bigger moves sound bigger. The mute button means it can be played quietly without finding the silent switch.

## Space under the status bar
- **Date:** 2026-11-28
- **Decision:** the top bar (sound button, score, restart) starts 24px below the iPhone's safe area instead of 10px.
- **Why:** on iOS 26, home-screen web apps get a soft blur that fades in under the status bar and reaches a little past the safe area. It made the top of the score and buttons look blurry. A web page can't turn the blur off, so the bar sits below it.

## Saving
- **Date:** 2026-11-28
- **Decision:** the game in progress and the best score are saved in the browser's `localStorage` after every move. Closing the app (or iOS closing it in the background) resumes the same game. A finished game stays saved until a new one starts, so the final score still shows if the app is closed right after the last move. A loaded game is checked first: an empty tray is refilled and game over is worked out again. The restart button asks before throwing away a game with points.
- **Update (2026-12-04, Spin mode):** each mode saves its own game and best score. Classic keeps the original keys (`blockpop.game.v1` and `blockpop.best`), so games and best scores from before there were modes carry on; a saved game with no mode is a Classic game. Spin uses `blockpop.spin.game.v3` and `blockpop.spin.best.v3` (v1 keys until Spin's scores were first reset on 2026-12-05, then v2 keys until the second reset later that day), and `blockpop.mode` remembers the mode played last. Switching to a mode whose last game had ended starts a new game there, because that game's end was already shown.

## Offline and updates
- **Date:** 2026-11-28
- **Decision:**
  - A service worker (`sw.js`) caches every file of the game, so it starts instantly and works with no signal.
  - When a new version is deployed, the installed copy downloads it in the background (checked when the app comes back to the foreground and every 30 minutes) and shows **"A new version is ready. Tap to update."** Tapping it reloads onto the new version; the game in progress is kept.
  - It never updates in the middle of a game without asking.
- **Release rule:** change `VERSION` at the top of `sw.js` in any push that changes the game's files, otherwise installed copies won't notice the update.
- **Update (2026-12-04):** Martin found the home-screen app said it needed a network connection when the phone had no signal. The service worker now guards against known Safari quirks: it stores a clean copy of any file that came through a redirect (Safari won't show those offline), looks files up with `ignoreVary` (GitHub Pages sends `Vary: Accept-Encoding`), searches every Block Pop cache rather than only the newest one, and serves the game's page for any opening address (query strings included). The page also asks the phone to keep its stored files (`navigator.storage.persist()`). On iPhone the home-screen app has its own storage, separate from Safari: the app has to be opened once from the home-screen icon with a connection before it can work offline, and removing and re-adding the icon starts it from scratch.

## "Add to Home Screen" tip in the browser
- **Date:** 2026-12-04
- **Decision:** when the game is opened in a phone's browser tab (not from the home-screen icon), a white tip titled **"Add Block Pop to your Home Screen"** sits at the bottom of the screen. The pieces move up to stay clear of it. An **×** button hides it, and that choice is remembered in that browser. It never shows in the home-screen app or on a computer. If the "new version is ready" banner appears, it takes the tip's place.
  - **iPhone/iPad:** a web page can't install itself on iOS, so the tip gives the steps: "Tap Share, then Add to Home Screen. On iOS 26, Share is in the … menu."
  - **Android:** Chrome can offer its own install prompt to the page. When it does, the tip says "Play full screen, even with no signal." with a big **Install** button that opens Chrome's prompt (Chrome's own small install bar is held back so there aren't two). Installing hides the tip for good. If the player says no, or the browser never offers a prompt (e.g. Firefox), the tip gives the steps instead: "Tap the ⋮ menu, then Add to Home screen or Install." The tip waits up to 3 seconds for Chrome before showing, so it doesn't change under the player's eyes.
- **How it knows:** the home-screen app reports `display-mode: standalone` (and the older iOS-only `navigator.standalone`). A browser tab reports neither. The phone type comes from the browser's user agent.
- **Why:** Martin asked for it on iPhone, then on Android Chrome too. The home-screen app works offline and fills the screen. On iPhone it also keeps its own saved game and best score, separate from Safari's, so a score made in Safari doesn't carry over. On Android the installed app shares Chrome's storage, so scores do carry over.

## Spin mode: pieces that turn
- **Date:** 2026-12-04
- **Decision:** a second mode, **Spin**, where pieces can be turned. Classic plays exactly as before.
  - **Tap to turn:** tapping a piece in the tray turns it a quarter turn clockwise. It swings round with a swish-and-click sound, and four taps bring it back round. Dragging places it, as in Classic. In Spin a piece is picked up once the finger moves 10px, not as soon as it's touched, so a slightly wobbly tap still turns the piece instead of lifting it. A touched piece shrinks a little, like a button. (Revised 2026-12-05: the 2×2 and 3×3 squares look the same turned, so they no longer turn; a tap makes them shake instead. See **Clearer pieces that won't fit, and squares don't turn**.)
  - **Turning, not flipping:** an L never becomes a J, and an S never becomes a Z. Turned, the 32 shapes make 12 different pieces.
  - **Hints:** a piece that doesn't fit the way it faces is hollow, as in Classic, whether or not it would fit turned. It fills in once it's turned a way that fits. The game ends only when nothing in the tray fits any way round. (Revised 2026-12-05: at first a piece that only fitted once turned was half faded, and one that couldn't fit any way round was faded. For a short while after that, such pieces were grey. See **Clearer pieces that won't fit, and squares don't turn**.)
  - **Fair deals:** the same rule as Classic, except that the check that all three pieces can be placed in some order lets them be turned. Pieces arrive the way round they were picked; turning them is up to the player. Three of the same piece is rerolled, and a piece turned counts as the same piece. (Revised 2026-12-05: Spin was too easy, so it now deals bigger pieces and the hardest of a few fair sets. See **Spin mode: harder deals**.)
  - **Switch:** a **Classic | Spin** switch sits in a row of its own under the score, with the chosen mode in yellow. Switching to Spin slams "SPIN!" onto the board with "TAP A PIECE TO SPIN IT" under it; switching back shows "CLASSIC!". The game opens in the mode played last.
  - **Separate games and best scores:** each mode keeps its own game in progress and its own best score (see **Saving**). Switching puts the current game away and picks up the other mode's game where it was left.
  - The switch does nothing between a game's last move and the "No more room!" box (about a second), so that game's final score is always shown. The box then covers the switch until a new game starts.
  - **Layout:** the switch makes the top bar about 42px taller. The board shrinks a little on short screens so the space under the pieces for "Tap anywhere to play" is always kept: on an iPhone SE (2nd or 3rd generation) home screen its squares are 40px instead of 42px. On taller iPhones the board's size is set by the screen's width, so it hasn't changed.
- **Why:**
  - Martin passed on a request for pieces that can be rotated, as a separate mode so the current game stays as it is.
  - "Spin" is one short word a child can read, and it says what's different.
  - A tap is the simplest touch there is. Turn buttons on each piece would be small targets and would crowd the tray. Turning one way only means there's no direction to choose: keep tapping until it looks right.
  - Turning makes the game easier, so Spin scores would beat Classic best scores unfairly. Separate best scores keep both worth chasing, and separate saved games mean trying the other mode never costs a game in progress.
  - Hollow pieces show at a glance which pieces can't go the way they face, without giving away where anything goes, and a hollow piece fills in once it's turned a way that fits. (At first, a piece that only fitted once turned was half faded instead. See **Clearer pieces that won't fit, and squares don't turn**.)
  - The fair-deal check allows turns because the player can turn: a tray that only works with a piece turned is still fair in Spin, and it gives turning something to do.
  - The switch is always on screen and one tap away, with no menu to find.

## Spin mode: harder deals
- **Date:** 2026-12-05
- **Decision:** Spin deals harder trays than Classic. Classic deals exactly as before.
  - **Bigger pieces:** each shape has a second weight for Spin (`spin`, next to Classic's `w` in `js/logic.js`). Compared with Classic, the Spin weights favour big corners, 5-long bars, 3×3 squares and rectangles most, give L, J, T, S and Z shapes a little more weight, and give 2×2 squares, small corners and 4-long bars much less.
  - **Harder sets:** Spin still only deals three pieces that can all be placed in some order (turning allowed). Instead of the first such set it finds, it finds up to **four** and deals the one with the **least room**. A piece's room is the number of spots on the board where it fits, averaged over its ways round; a set's room is its three pieces' room added up.
  - In play this works out at about 5.4 blocks a piece in Spin, against 4.3 in Classic. About a fifth of Spin's pieces are big corners and another fifth are 5-long bars. L, J, T, S and Z shapes come up a little less often than in Classic (the harder sets favour big pieces), and 2×2 squares and small corners almost never come up (fewer than 1 piece in 100).
- **Why:**
  - Martin found Spin too easy. Turning lets most pieces fit somewhere, and with Classic's deals Spin was close to endless: in simulations, computer players were still going after 1,000 moves in two thirds to three quarters of Spin games. Their typical Classic game lasts 65–95 moves.
  - Small pieces fit almost anywhere once they can turn, and turning helps most with big, awkward pieces. Dealing more big pieces makes Spin harder and keeps turning worth doing.
  - Bigger pieces alone weren't enough. On a crowded board the fair-deal check kept handing out whichever small pieces fit, so some games still ran very long. Dealing the set with the least room out of a few fair ones stops that, and still never deals a set that can't be placed.
  - Room is averaged over each piece's ways round. Adding up every way round instead made pieces that turn look roomy, and Spin almost stopped dealing L, J and T shapes and corners, which are the pieces turning is for.
  - Aim: a player who turns well should still last a bit longer in Spin than in Classic, since turning is meant to help, but not forever. Computer players now last about 1.1 to 1.5 times as many moves in Spin as in Classic (1.3 on average). A child probably gains less from turning than a computer that tries every piece every way round in every spot, which is why the aim is a bit above Classic rather than equal to it. (Revised 2026-12-05: Spin is played by an adult, not a child. See **Spin mode: who plays it**.)
  - Classic is left alone: only Spin was too easy.
  - **Rejected:** a limit on turns (it would break "keep tapping until it looks right"), and dropping the fair-deal check in Spin (simulated: almost no effect, because turned pieces nearly always fit).
  - **Simulations** (moves until game over, 100 games each unless noted):

    | Computer player | Classic (median / mean) | Spin before | Spin now (median / mean) |
    |---|---|---|---|
    | Careful: keeps the board open and avoids gaps | 65 / 90 | still going after 1,000 moves in 23 of 30 games | 107 / 135 |
    | Tidy: clears lines and keeps edges neat | 83 / 111 | still going after 1,000 moves in 20 of 30 games | 98 / 126 |
    | The unit tests' player (`playWell`) | 95 / 109 | still going after 1,000 moves in 8 of 12 games | 113 / 142 |

- **Tuning:** the `spin` weights on each shape and `hardestOf` in `MODES`, at the top of `js/logic.js`. A bigger `hardestOf` makes Spin harder. With the same weights, finding 3 sets instead of 4 made Spin games about a third longer.
- **Still deferred:** a difficulty ramp (harder deals as the score rises; see **Piece dealing**). (Done for Spin later that day: see **Spin mode: trays where order matters**.)
- **Spin scores reset:** Martin asked for the Spin best score to be reset, since it was set with the easier deals. Spin now saves under new keys (`blockpop.spin.game.v2` and `blockpop.spin.best.v2`) and the old ones are deleted, so the Spin game in progress starts afresh too (its score came from the easier deals as well). Classic's game and best score are untouched. (Reset again later that day, with v3 keys: see **Spin mode: trays where order matters**.)

## Spin mode: who plays it
- **Date:** 2026-12-05
- **Decision:** Spin is for Martin's wife, an adult. Classic is still for his daughter. Spin's difficulty is tuned for an adult; Classic's stays tuned for a child.
- **Why:** Martin said Spin is for his wife to play. The aim in **Spin mode: harder deals** (a player who turns well should last only a bit longer in Spin than in Classic) assumed a child plays Spin. An adult is likely to think further ahead, for example about which order to place the three pieces in, so Spin can be harder than that aim.
- The first change made for this: **Spin mode: trays where order matters**.

## Spin mode: trays where order matters
- **Date:** 2026-12-05
- **Decision:** as a Spin game goes on, more and more trays are ones where the order the pieces are placed in matters. Classic deals exactly as before.
  - A tray of three can be placed in up to 6 orders (fewer when two pieces are the same, since swapping them changes nothing). Spin counts the trays dealt in each game. Up to tray 10 (about move 30) it deals as before. After that, a growing share of trays (half at tray 20, all from tray 30, about move 90) are picked from fair sets where at least one order doesn't work: of up to four such sets, the one that works in the fewest orders, then the one with the least room. If none turns up among the sets it tries (at most 40), it deals as before.
  - Every tray can still all be placed in at least one order, so a game still only ends through the player's choices.
  - On an open board every order works, so these trays only come once the board gets crowded. Even with the ramp covering every tray, about 1 late tray in 6 turned out to be one where order matters (1 in 30 before).
  - The game in progress keeps its tray count (`trays` in the saved game). A game saved before trays were counted starts counting from there.
  - **Spin scores reset again:** Spin now saves under `blockpop.spin.game.v3` and `blockpop.spin.best.v3`, and the v2 keys are deleted: a best score from the easier deals would be very hard to beat. Classic's game and best score are untouched.
- **Why:**
  - Spin is played by an adult (see **Spin mode: who plays it**), who will think about the order to place the pieces in. These trays punish getting that order wrong, which is the mistake a good player still makes.
  - Martin suggested two ideas: trays that can only be placed in one order, coming more and more often once the board gets full; and trays that can be placed in fewer and fewer orders as the game goes on. Simulated, each had a problem on its own, and putting them together fixes both:
    - One order only: such trays are rare. Even on a crowded board, one turned up only about 1 time in 20 that the dealer looked for one, so the effect was smaller: the best-single-move player's median game went from 119 to 89 moves, against 73 with both ideas together.
    - Fewer and fewer orders: the dealer can't choose how many orders a tray works in, only take what turns up. So whatever the target, after tray 10 it dealt a tray where order matters whenever it found one: the game went from easy to fully hard at once instead of building up (that player's median game: 59 moves).
    - Together: "more and more often" from the first idea builds the difficulty up steadily, and "fewer orders" from the second picks, of the sets where order matters, the one that works in the fewest orders.
  - **Rejected:**
    - Other ways to get harder as the game goes on: picking from more fair sets, dealing more big pieces, or picking the set with the smallest share of first moves after which the other two pieces can still be placed. None was stronger. The last matched this ramp but made a typical deal about ten times slower; the others did less.
    - Dropping the "can all be placed" check late in a game. It would add losses that aren't the player's fault, and it did little: even with a quarter of late trays unchecked, only 8 of 2,530 couldn't be placed by a strong player.
  - **Simulations** (moves until game over, median of 200–300 games, 40 for the last row; "1,000+" means most games were still going when stopped at 1,000 moves):

    | Computer player | Spin before | Spin now |
    |---|---|---|
    | Best single move (the unit tests' `playWell`) | 122 | 71 |
    | Glances ahead: after each move, each other piece still fits somewhere | 197 | 80 |
    | Plans the whole tray, but slips on 1 move in 7 | 542 | 209 |
    | Plans the whole tray, but slips on 1 move in 20 | 1,000+ | 476 |
    | Plans the whole tray and never slips | 1,000+ | 1,000+ |

    The better the player, the more the ramp cuts their game, unless they never slip. The best-single-move player's median Classic game is 92 moves, so for that player Spin is now shorter than Classic. That's fine: Spin is for an adult, who will plan more than that player does.
  - A computer player that plans every tray and never slips still goes on and on (39 of 40 games were still going at 1,000 moves). None of the fair ways of dealing that were tried could stop it.
  - Deals stay quick: about 0.1 ms each typically, and at most about 30 ms in simulated games.
- **Tuning:** `orderRamp` in `MODES`, at the top of `js/logic.js`. `from` is the tray after which the ramp starts and `to` the tray from which it covers every tray. A smaller `to` makes Spin harder sooner: simulated, reaching every tray by tray 60 instead of 30 left the best-single-move player's median game at 89 moves instead of 73.

## Clearer pieces that won't fit, and squares don't turn
- **Date:** 2026-12-05
- **Decision:**
  - **Hollow:** a piece in the tray that can't go on the board the way it faces is drawn hollow. Each of its blocks is a flat frame in the piece's own colour, a fifth of the block wide, with a thin dark line round the outside and round the hole. Nothing is drawn in the middle, so the background shows through. In Spin that includes a piece that would fit turned. A piece that can't fit any way round stays hollow however it's turned. (Revised 2026-12-05: at first such pieces were grey, and then for a short while the frame was bevelled around a dark blue middle. See **Why**.)
  - **Filling in:** a hollow piece fills in as soon as it fits: when a clear makes room, or in Spin once it's turned a way that fits. The other way round, a move can leave a piece with nowhere to go, and it hollows out. Filling in, the hole closes up and the bevel fades back in. The change takes about a quarter of a second, and is instant with Reduce Motion on. A newly dealt piece arrives already hollow or solid.
  - **Hollow pieces can't be picked up.** Trying to pick one up makes it shake from side to side and play a soft, low "uh-uh". In Classic that happens as soon as a finger touches it. In Spin it happens once the finger starts to drag (moves 10px), because a tap turns the piece, hollow or not. With Reduce Motion on, the piece dims for a moment instead of shaking.
  - **Squares don't turn (Spin):** the 2×2 and 3×3 squares look the same after a quarter turn, so a tap no longer turns them. It gives the same shake and "uh-uh" instead. Every other piece turns as before.
  - The thick black outline on pop-up words can no longer grow long spikes at very sharp letter corners. Some fonts have such corners; in testing the spikes showed on "ALL CLEAR!".
- **Why:**
  - Martin found the old hint (a fade) not obvious enough. A faded piece still showed its own colour, just paler, and against the blue background that was easy to miss.
  - Grey came next. It stood out, but Martin found it made pieces look dead rather than inactive. A hollow piece keeps its own colour, so it still looks like the same piece, just switched off for now, and it fills in once it fits.
  - Four looks were mocked up on a real board, all keeping the piece's own colour: **small** (the piece shrinks to about 60% and grows back with a bounce when it fits), **outline** (hollow), **frosted** (a pale, icy version of its colour that thaws when it fits) and **loose** (its blocks spread apart and snap together when it fits). Martin chose outline.
  - Left out before the mock-ups: a plain fade (the old look that was easy to miss), a darker version of the piece (blue pieces almost disappeared against the blue background), and stripes (they looked like a warning sign).
  - **The outline, revised:** at first its frame was bevelled like a solid block, and its middle was dark blue, the colour of the board's panel, because with an open middle a blue piece hardly stood out against the blue background. Martin asked for the middle to be the background's colour and the frame to be flat. The middle is now left undrawn, so it always matches whatever is behind it. The thin dark line round the hole keeps a blue piece clear: without it, a blue piece's frame and middle ran together, because its blue is close to the background's.
  - Before, a piece that couldn't go anywhere could still be dragged around the board, only to bounce back. Refusing it straight away, with a shake and a sound, tells the player at once. The shake is a head-shake "no", and the sound is gentle: it's a hint, not a telling-off.
  - As Martin pointed out, turning a square made no sense: it swung round with the swish-and-click sound and ended up looking exactly the same. The shake shows the tap was felt, but there's nothing to turn.
  - Only the squares look the same after a quarter turn. Bars, rectangles and S and Z shapes look the same after a half turn, but a quarter turn changes them, so they still turn.
  - **Tried and removed:** a white turn arrow on a Spin piece that would fit once turned, and words popping up over a piece that didn't fit when it was touched ("NO ROOM!", or "TAP TO SPIN" for a Spin piece that would fit once turned). Martin asked for them to be removed.
- **Tuning:** in `js/main.js`: the hollow look (`bevelSquare`: the hole's size, now 0.6 of the block, and the dark line round it), how long filling in takes (`FILL_MS`) and the shake (`NUDGE_MS`). The "uh-uh" is `nope` in `js/sound.js`.

## Testing
- **Date:** 2026-11-28
- **Decision:** `npm test` runs unit tests of the game rules (Node's built-in test runner, no dependencies). `npm run test:e2e` plays the game in a headless browser at iPhone size with real touch drags and checks line clears, scoring, game over, saving, offline start, the update banner and sound (the right sounds play, mute works and is saved, and every sound renders audibly without clipping). Most checks run as the home-screen app (the test fakes `navigator.standalone`); the iPhone SE check runs as a Safari tab and checks the "Add to Home Screen" tip shows, stays clear of the pieces and stays hidden once closed. An Android (Pixel 7) check runs as a Chrome tab, stands in for Chrome's install prompt, and checks the menu steps, the Install button, saying no, and installing. Run both before pushing.
- **Update (2026-12-04, Spin mode):** the unit tests check that every shape turns into another dealt shape, that four turns come back round and nothing is ever flipped, that only Spin allows turning, that Spin deals fair trays quickly, and they play random Spin games to the end. The browser test plays Spin on its own as the home-screen app: new players start in Classic, switching keeps the Classic game, taps turn pieces (small wobbles included), a turned piece can be dragged in to clear a line, a tap doesn't turn pieces in Classic, the Spin game, the mode played last and both best scores survive a reload, and the switch does nothing just after a game ends. It also checks that the space for "Tap anywhere to play" is kept on the iPhone SE.
- **Update (2026-12-05, Spin's harder deals):** the unit tests check that Spin deals bigger pieces than Classic and that a tray's room is counted correctly. A simple computer player (`playWell`) plays 10 games of each mode: Spin's median game must be under 400 moves (with the old deals most were still going at 1,000) and longer than Classic's.
- **Update (2026-12-05, Spin's order ramp):** the unit tests check that orders are counted correctly (two of the same piece count once, turned pieces count as the same piece), that the ramp starts at tray 10 and covers every tray from tray 30 in Spin only, that late Spin trays on crowded boards are far more often ones where order matters and can still all be placed, that dealing stays fast with the ramp on, and that games count their trays (saved games included). `playWell`'s Spin games must now be shorter with the ramp than without it, instead of longer than Classic. The browser test checks that Spin's saves from before the reset are deleted.
- **Update (2026-12-05, clearer pieces that won't fit):** the unit tests check that only the two squares look the same turned (so only they don't turn), and that each tray piece is marked correctly as fitting as it is, fitting only once turned (Spin only) or not fitting at all. The browser test checks that a piece that doesn't fit isn't picked up and plays the "uh-uh" (in Classic, and in Spin for a piece that only fits once turned), that tapping a square in Spin doesn't turn it, and that a piece that only fits once turned fits after a tap.
- **Update (2026-12-05, hollow pieces):** the browser test reads the screen's pixels to check that a piece that doesn't fit is hollow (nothing is drawn in the middle of a block, and the side of its frame is flat, in the piece's own colour), that a piece that fits is solid in its own colour, and that a Spin piece fills in once it's turned a way that fits.
