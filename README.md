# Emuworld

A home page with a card for each emulator, and the PS2 Web Player in `public/ps2/`.

## Add an emulator

1. Put it in its own folder in `public/`, for example `public/gba/`.
2. Add a tall picture to `public/art/`, about 820 x 1180.
3. Add an entry to `public/emulators.json`. Entries need a comma between them.

| Field | What it is |
|---|---|
| `name` | Name in the white strip |
| `about` | Small line under the name |
| `folder` | Where it opens, ending in `/` |
| `picture` | The large picture |
| `logo` | Small square picture in the strip |
| `version` | A file of the emulator with its version number in it. The first number like `1.2.3` is shown. |

The picture and the logo can be any image file, so replace them in `emulators.json` whenever you like.

## PS2 Web Player

Plays PS2 disc images in the browser using the [Play!](https://github.com/jpd002/Play-) core.
Games are read from your drive in 1 MB chunks and never uploaded.

## Run it

Needs Node 18 or newer. There is nothing to install.

    node server.js

Open http://localhost:8080 in Chrome or Edge, choose the PS2 card, then choose `test-disc.iso`.
You should see a white square moving across a coloured screen. Then try a disc image you own.

Opening `index.html` directly won't work: the core needs headers that `server.js` sends.

## If a game runs slowly

- Close other browser tabs and apps. They share the same graphics chip, and this can make the biggest difference.
- Turn on **Frame skip** in the side panel. When graphics can't keep up, it draws fewer pictures so the game stays closer to full speed. It only works with games that draw into alternating buffers, and it's off by default.
- Look at the line in the top left corner. The higher of `PS2 CPU` and `graphics` is what's holding the game back. Frame skip only helps with `graphics`.
- **Use another core for 3D (experimental)** runs the PS2's VU1 processor on its own core. It's on by default when the computer or phone has at least 4 cores, and changes are used the next time a game starts. Turn it off if a game freezes or draws something wrong.
- When a game stays under full speed, the core log gets a "Performance" line every few seconds. It says which part of the PS2 takes the time. **Capture frame** saves it too, in `performance.txt` inside the zip, with the core log, browser and graphics chip.

## Files

| File | Job |
|---|---|
| `server.js` | Static server with the COOP/COEP headers |
| `public/ps2/js/disc-worker.js` | Reads 1 MB chunks into the core's memory when it asks |
| `public/ps2/js/disc-device.js` | Connects the core to the worker |
| `public/ps2/js/disc-info.js` | Reads the game ID from the disc |
| `public/ps2/js/input.js` | Keyboard fixes |
| `public/ps2/js/gamepad.js` | Reads controllers and applies the button mapping |
| `public/ps2/js/gamepad-dialog.js` | The Controller window |
| `public/ps2/js/touch.js` | On-screen controller for phones |
| `public/ps2/js/mobile.js` | Fullscreen on phones, sound and screen handling |
| `public/ps2/js/memory-card.js` | Keeps the PS2 memory cards in the browser |
| `public/ps2/js/zip.js` | Reads and writes the file for moving saves |
| `public/ps2/js/code-cache.js` | Saves translated game code in the browser |
| `public/ps2/js/slow-notice.js` | The message about stutters in parts that run for the first time |
| `public/ps2/js/main.js` | Page logic |
| `public/sw.js` | The same file, from when the player was at the root. Keep it: browsers that visited then still use it |
| `public/ps2/sw.js` | Adds the needed headers on hosts that can't send them |
| `public/ps2/core/` | Play! compiled to WebAssembly |

## Controllers

Connect a controller and press a button on it. The first one is player 1, the second is player 2.
The **Controller** button opens the mapping window. Mappings are saved in the browser for each
controller model. Sticks are analog. The keyboard keeps working for player 1.

## Saves

Save inside the game as usual. **Saved** shows over the game when the browser has it, usually 2 or 3 seconds after
the game is done writing. Wait for it before closing the page.

Saves belong to one browser on one device. To move them, use **Download saves**, then **Load saves** on the other
device before choosing a disc. Clearing the site's data deletes them, so download a copy now and then. The file is a
normal zip with the `mc0` and `mc1` folders, which are memory card slots 1 and 2.

On iPhones, Safari can delete a site's data after a week without visiting it. Playing from the Home Screen avoids
that, but the icon and Safari don't share their saves.

## Phones and tablets

The game goes fullscreen when it starts, with an on-screen controller. Turn the phone sideways for a bigger
picture, or hold it upright to have the controller below the game. The ✕ at the top leaves fullscreen.
The on-screen controller hides when a real one is connected; **Touch controls** in the side panel changes that.

iPhones only allow videos in fullscreen, so the game covers the page instead. To hide Safari's bars too, tap
Share, then **Add to Home Screen**, and play from the new icon. It keeps its own saved data, so the first
session there translates the game's code again.

## Putting it on a website

Copy everything inside `public/` to the root of your site. Keep the `CNAME` file there.
This works on hosts that only serve files, such as GitHub Pages. The site needs HTTPS.

Threads need two headers (see `server.js`). When the host doesn't send them, the player installs
`sw.js` in the browser to add them, and reloads once. It only affects the player's own folder.
The player can't be shown inside a frame of another page.

Don't upload games. Visitors choose a disc image from their own computer, and it never leaves it.

Every file's address includes the version, so that browsers never mix old and new files. When you change something,
change the version in `public/ps2/js/version.js`, `public/ps2/index.html` and `package.json`.

## Saved code

The core translates the game's code for the browser the first time each part of it runs, which causes
short freezes. The result is saved in the browser (IndexedDB, up to 128 MB for each game) and loaded in
one go next time, so the second visit is much smoother. It's per browser and per site address, isn't
sent anywhere, and starts over when the core changes. Clearing the site's data removes it.

The list of shaders a game uses is saved too (`js/shader-cache.js`), and they're all created before the game starts. `js/known-shaders.js` has a starter list for games that were captured, so even the first visit has most of them.

## Performance panel

- **PS2 processor busy** and **PS2 graphics busy**: near 100% means that part is what limits the speed.
- **Translating game code**: new parts of the game being converted for the browser.
- **Waiting for disc**: the game is stopped until your drive answers.

When the game freezes, the core log gets a `Slow frame` line saying where the time went: `disc` (waiting for the drive), `graphics` (waiting for the GPU), `compiling` (translating game code, and how many pieces) and `other` (running the game, or the browser itself).

## Versions

The version is shown in the top right corner and set in `public/ps2/js/version.js`. If the core is
rebuilt, also change `getCoreVersion()` in `Source/ui_js/Main.cpp`; the page warns if they differ.

## Rebuilding the core

The core is Play! commit `fcca0c4` built with Emscripten 4.0.9 and `core-src/play-core.patch`.

    git clone --recurse-submodules https://github.com/jpd002/Play-.git
    cd Play-
    git checkout fcca0c4
    git submodule update --init --recursive
    patch -p1 < ../core-src/play-core.patch
    emcmake cmake --preset wasm-ninja
    cmake --build build_cmake/build/wasm-ninja --config Release --target Play

Copy `Play.js` and `Play.wasm` from `build_cmake/build/wasm-ninja/Source/ui_js/Release/`
into `public/ps2/core/`.

The patch renders on the graphics thread instead of the browser's main thread, uses native
WebAssembly exceptions, and fixes alpha-indexed textures, in-place frame effects, replayed
audio buffers and slow dual-layer detection. It also keeps the 64 MB disc cache inside the core,
paces frames by deadline, can record frames, and draws palettes made by the graphics chip in PS2
memory so that games like Budokai Tenkaichi can load them. It also adds destination alpha tests, forced alpha bits (used by health bars),
alpha test fail modes, integer depth, depth-based effects such as fog, and PS2 pixel sampling
positions to the WebGL renderer.

## Capture frame

Press the button, or C while playing. It saves the graphics commands of four frames as `ps2-frame-capture.zip`, for replaying a visual bug.
It contains textures from the game, so only share it privately for debugging.

## Known limits

- No save states, only the game's own saves.
- Game compatibility is whatever Play! supports.
