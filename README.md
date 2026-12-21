# True Roll — Putting Lab

A physics-first putting simulator built with three.js, TypeScript and Vite.

## Develop
```sh
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build into dist/
npm run preview    # serve the production build
```

## Host on GitHub Pages
Push to `main` on GitHub, then Settings → Pages → Source: **GitHub Actions**. The workflow in
`.github/workflows/deploy.yml` typechecks, builds, and publishes `dist/`. The build uses a relative
base path, so it works at `user.github.io/` or `user.github.io/repo-name/`.

## Project layout
```
src/core/     physics + greens + tour cards (pure TS, no DOM)
src/render/   renderer, sky/lights, terrain shader, props, trees, overlays, post-processing (AO)
src/game/     state, camera, HUD, power slider, shots/results, aids, sessions, input
src/main.ts   entry point and frame loop
public/       textures/ (grass + sand photo maps) and sky/ (HDRI), copied as-is
```

## Modes
- **Tour Cards**: 5 cards × 5 tests (Amateur → Club → Championship → Tour → Major Champion). Bronze in every test unlocks the next card. Progress is saved in `localStorage`.
- **Practice Green**: any green, any hole location, Stimp 7–15, imperfections, ideal-line solver, heightmap import.
- **Stroke**: aim (click/←→) → set power on a slider scaled in *flat-green feet* (↑↓ to nudge) → Space to putt.
- **Draw the break**: shape a curve from the ball (drag the line to add bend points, arrow keys move the end point to where the ball would stop with the hole covered). The start line and path length become the stroke. Scored on read, pace (17″ past ideal) and result.

## Physics
- Skid → roll transition (sliding friction μ=0.35; a ball launched without topspin loses 2/7 of its speed).
- Rolling resistance from the Stimp reading (ramp exit speed 1.83 m/s → decel = v²/2d).
- A rolling ball feels 5/7 of the gravity component along the slope.
- The cup is 3-D: edge (torus), wall, and bottom are collision surfaces, and spin couples into rim contacts. Dead-center capture tops out at ~1.85 m/s, about 1.5 m/s with a quarter-cup offset, and about 1.2 m/s with a half-cup offset.
- Bermuda grain (extra lateral acceleration + direction-dependent speed) and optional random imperfections.

## Greens
The template greens are modelled on classic architecture templates (Redan, Biarritz, Punchbowl, Double Plateau, crowned turtleback, two-tier Bermuda). Hole locations sit on 1–3% slopes. The Daily Round uses only these.

### Real greens
Practice also lists real greens surveyed by airborne lidar: Torrey Pines South (San Diego), Chambers Bay (Washington) and Amsterdam Old Course (Netherlands). `tools/greens/build.mjs` builds them:

1. Green, bunker and hole outlines come from OpenStreetMap (Overpass API). Each hole line's end picks its green.
2. A bare-earth elevation crop around each green comes from USGS 3DEP (1 m lidar DEM, US) or AHN4 (0.5 m lidar DTM, Netherlands).
3. The crop is resampled onto a 0.5 m grid in the green's own frame (approach from the front), lightly smoothed to remove survey noise, and saved with the outline, bunkers and auto-chosen hole locations (≥ 3 m from the edge, slope ≤ 2.5%) to `public/greens/<id>.json`.

Run `NODE_USE_ENV_PROXY=1 node tools/greens/build.mjs [course ...]`; downloads are cached in `tools/greens/.cache`. Add a course to `COURSES` in the script with its OSM location and elevation source. Lidar resolves tiers, ridges, swales and overall tilt to about ±1–2 cm; the finest sub-inch break is below its noise.

Outlines © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL). Elevation: USGS 3D Elevation Program (public domain); AHN4, Rijkswaterstaat (CC0).

### Importing real green data
In Practice → *Import real green*:
- **PNG/JPG heightmap**: grayscale, brighter = higher. Set the green's real width (m) and total relief (m). It's blurred slightly to remove 8-bit terracing.
- **JSON grid** (recommended for survey/LiDAR data, full float precision):
```json
{ "name": "My Home Green", "width": 30, "depth": 24, "cols": 121, "rows": 97,
  "heights": [ /* rows*cols metres, row-major, first row = back (north) edge */ ],
  "stimp": 11.5, "pins": { "Sunday": [3.2, -4.0] } }
```
Pin coordinates are metres from the grid centre: x = right, z = toward the front.

Good sources: a green-mapping survey from your course (green-reading book vendors and superintendents often have 1–5 cm contour/point data), drone photogrammetry, or public LiDAR (USGS 3DEP). Public LiDAR is usually 0.5–1 m resolution, so it captures tiers and big slopes but not subtle breaks.

## Controls
`Space` stroke · `←/→` aim (`Shift` fine) · `Enter` putt/next · `A` address · `K` crouch · `V` from hole · `L` low side · `O` overhead · `B` ball cam (or `1–6`) · `P` 360° flyover · `D` flow dots · `H` heat map · `C` contours · `G` grid · `T` height tint · `S` shading · `E` relief · `F` flag · `I` ideal line · `N` new putt · `R` replay · `Esc` pause.

Settings → *High graphics* toggles ambient occlusion (turn it off on slow devices).

**Phones and tablets.** One finger orbits, pinch zooms, two fingers pan. Tap the green to aim; ◀ ▶ and − + fine-tune aim and power. In Draw the break, press and hold a point to remove it and move the end point with the End buttons. On small screens the views and aids open from **👁 Views** and practice options from **⚙ Setup**. Touch devices start with ambient occlusion off and a lower render scale. Add `?touch` to the URL to try the touch controls on a desktop browser.

## Asset credits
All CC0 (public domain): grass `Grass005`, `Grass004` from [ambientCG](https://ambientcg.com); `park_sand` texture and
`golf_course_sunrise` HDRI from [Poly Haven](https://polyhaven.com). Textures are resized to 1K for the web.
