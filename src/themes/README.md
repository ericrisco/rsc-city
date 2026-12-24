# RSC City styles

A style is a file `src/themes/<id>.js` whose default export is an object with these parts.
The layout (grid, streets, traffic, walking routes, the inside of the HQ) is shared: the style only **draws**.
The full reference is `space.js` (Spaceport). Choose one with `?style=<id>`.

Units: 1 = ~1 metre. Lot `LOT = 22`, street `ROAD = 6`, step `P = 28`. The ground of the lots
is at `y = 0.26` (everything placed on a lot starts from there). People measure ~1.9 × 1.25.

| Key | What it is |
| --- | --- |
| `id`, `name`, `icon` | identifier, name (`say('English name')`, with its Spanish in `src/i18n/es.js`) and icon of the selector (a name from `src/icons.js`) |
| `css` | CSS background of the `body` (the canvas is transparent: the sky is this + `backdrop`) |
| `lights` | `{ hemi: [sky, ground, int], rim: [colour, int], sun: [colour, int], exposure }` |
| `bloom` | `[strength, radius, threshold]` of the UnrealBloomPass (high threshold = only neon glows) |
| `fog` | `null` or `[colour, near, far]` |
| `backdrop()` | optional: `{ group, clouds, bands, update(dt, zoom, halfHeight) }`, the sky drawn flat on a sheet of 1120 × 520. `src/sky.js` hangs it from the world: `clouds` (`{ o, v }`, v = how fast they drift) float around the city, `bands` go all along the horizon |
| `vehicleY`, `hover`, `vehicleSpeed` | height of the vehicles, whether they float (sway and lean) and base speed |
| `accents` | accent colours per project |
| `ground(ctx)` | the base of the city (island, platform, terrain) and moving things in the background |
| `roads(ctx)` | streets and markings. Vertical streets at `roadX(k)`, k=0..n (width ROAD, length D+ROAD); horizontal ones at `roadZ(k)`, k=0..m |
| `lot(ctx, x, z, residential)` | the ground of a lot centred at (x, z); `residential` = row of houses |
| `lamps(ctx)` | street lamps or torches on the corners; returns an array. Skip the crossings the campus has swallowed: `ctx.skipNode(a, b)` |
| `house(r)` | an agent's house: `{ group, winMat }`. Door facing **+z** at ~3.2 from the centre, footprint ≤ 6×6. `winMat.emissiveIntensity` goes to 1.4 when somebody is in |
| `vehicle(r)` | a vehicle (Object3D) facing **+z**, ~1.6 × 3.4, origin on the vehicle's ground |
| `facility(lot, r, idx, animated)` | what fills an empty lot (park, square…); returns a Group placed at (lot.x, 0.26, lot.z) |
| `boundary(ctx)` | optional: the edge of the city (seafront, wall, force field, fence). Whatever can be bumped into goes to `ctx.obstacles` (boxes `{minX,maxX,minZ,maxZ,h}` or circles `{circle,x,z,r}` in world coordinates). Play mode adds invisible walls on the edge as well |
| `tree(r, scale)` | a tree |
| `tower({ shell, W, floors, accent, r, FLOOR_H })` | the floors of a building in the districts (FLOOR_H = 2.6, base at y = 0.3, door at +z). Returns `{ facade, lit }` |
| `glass` | `{ color, opacity, emissive }` of the HQ windows |
| `officeWall(len, { OFFICE_H, WALL_T, accent, facade, glassMat })` | a stretch of the HQ facade (height OFFICE_H = 4.3), centred on x, thickness WALL_T |
| `roof(lid, { W, r, accent })` | the roof of a building in the districts. It has to cover W+0.3 |

`ctx` = `{ group, r, animated, n, m, W, D, sw, sd, margin, lotX, lotZ, roadX, roadZ, LOT, ROAD, P, obstacles, maxFloors, skipNode }`. `n`×`m` is the whole grid (the HQ campus in the middle, rings of districts around it).
`animated.push((dt, t) => …)` for whatever moves. `r()` is a seeded random (always use `r`, never `Math.random`).

Helpers in `src/kit.js`: `mat`, `box`, `cyl`, `at`, `neon`, `neonBox`, `neonFrame`, `pick`, `rng`, `deckMat`.
Performance: use `InstancedMesh` for repeated things (cobbles, windows, tiles) and shared materials (`mat()` already caches them).
Never robots: people are people.

The HQ colours of each style (floor, furniture, court) are in `src/hq/style.js`.
