# Blocky Rush

A tiny voxel sandbox that runs entirely in the browser — explore a blocky island, break blocks, place them back, and build whatever you like.

No build step and no game assets. The island (grass, dirt, stone, wood and leaves) is generated in code and rendered with Three.js as a single merged mesh.

## How to play

1. **Click to play** — the game grabs your mouse so you can look around. Press `Esc` to let go.
2. **Explore** — wander the island: gentle hills, stone boulders and a few blocky trees on a 32×32 island floating in the sky.
3. **Break blocks** — aim at a block (it gets an outline) and left-click to remove it.
4. **Place blocks** — right-click to set the block you are holding against the face you are aiming at.
5. **Pick a block** — keys `1`–`5` (or the mouse wheel) choose between grass, dirt, stone, wood and leaves.
6. **Build** — a hut, a tower, a bridge off the edge. No goal but yours. Fell off the island? You respawn at the centre.

Want a different island? The **New island** button generates a fresh one.

## Controls

- **Mouse** — look around (after clicking to lock the pointer)
- **Move** — `W` `A` `S` `D`
- **Jump** — `Space`
- **Break block** — left click
- **Place block** — right click
- **Choose block** — `1`–`5` or mouse wheel
- **Release mouse** — `Esc`

Blocky Rush needs a keyboard and mouse — there are no touch controls.

## Tech used

- **Three.js** (r160, loaded from CDN) — WebGL rendering: one merged `BufferGeometry` for the whole island with hidden faces culled, vertex colours instead of textures, flat per-face shading, hemisphere + directional light, sky-blue fog and drifting blocky clouds
- **Vanilla JavaScript** — seeded terrain generation, AABB-vs-voxel player physics (gravity, jumping, axis-by-axis collision), and an Amanatides & Woo voxel raycast for aiming
- **Vanilla HTML/CSS** — neo-brutalist page design (cream paper, ink borders, hard offset shadows), crosshair and hotbar UI, responsive layout, zero build output

## Run it locally

No build step:

1. Clone or download this repo.
2. Open `index.html` in any modern browser — or serve the folder with any static server, e.g. `npm start` (Python's `http.server` on port 8080).

That's it. One note: Three.js is loaded from the cdnjs CDN, so the first load needs an internet connection.

## Credits

Built by **Remike Dev** (GitHub: [@kirax-12](https://github.com/kirax-12)) — UI/UX designer & game developer.
