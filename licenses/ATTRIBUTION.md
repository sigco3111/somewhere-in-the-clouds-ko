# Attribution

Generated from `asset_licenses.json` by `tools/assets/registry.py`; edit the registry, never this
file. The game ships the credits file the registry names in `credits_out`.

## Credits required (shown in the game's credits)

| Asset | Credit line | Licence | Licence text | Source |
|---|---|---|---|---|
| Clouds Korean (`apps/game/public/assets/dispatch/clouds-ko.woff`) | Clouds Korean: Hangul subset of Noto Serif KR, © 2017–2024 Adobe, SIL Open Font License 1.1. | OFL-1.1 | `apps/game/public/licenses/clouds-ko-OFL.txt` | https://github.com/notofonts/noto-cjk/tree/main/Serif |
| Earcut 3.0.2 (`apps/game/public/licenses/earcut-LICENSE.txt`) | Earcut, copyright 2024 Mapbox. ISC license. | ISC | `apps/game/public/licenses/earcut-LICENSE.txt` | https://github.com/mapbox/earcut/tree/v3.0.2 |
| Fraunces (`apps/game/public/assets/dispatch/fraunces.woff2`) | Fraunces © 2020 The Fraunces Project Authors, SIL Open Font License 1.1 | OFL-1.1 | `apps/game/public/licenses/fraunces-OFL.txt` | https://cdn.jsdelivr.net/npm/@fontsource-variable/fraunces@5.3.1/files/fraunces-latin-wght-normal.woff2 |
| Three.js r187 (`apps/game/public/licenses/three-LICENSE.txt`) | Three.js, copyright 2010–2026 Three.js authors. MIT license. | MIT | `apps/game/public/licenses/three-LICENSE.txt` | https://github.com/mrdoob/three.js/tree/r187 |

## Third party, no attribution required (listed for the record)

(none)

## AI-generated (project-owned)

For store disclosures (e.g. Steam's AI content survey). The prompts are in the registry.

| Asset | Tool | Used for |
|---|---|---|
| Somewhere in the Clouds hero (`apps/game/public/assets/dispatch/hero.webp`) | OpenAI imagegen (built-in) | Title screen and loading illustration, based on in-game departure capture |
| Somewhere in the Clouds hurt (`apps/game/public/assets/dispatch/hurt.webp`) | OpenAI imagegen (built-in) | Flight instrument pilot reaction on impact |
| Somewhere in the Clouds loss (`apps/game/public/assets/dispatch/loss.webp`) | OpenAI imagegen (built-in) | Illustrated flight loss and recovery |
| Somewhere in the Clouds title (`apps/game/public/assets/dispatch/title.webp`) | OpenAI imagegen (built-in) | Title and loading screen lettering |

## Made by the project

| Asset | Generator / author | Used for |
|---|---|---|
| Airships and shipping lanes (`apps/game/src/features/traffic`) | `apps/game/src/features/traffic/index.ts` | Real-time generation in the game client |
| Aviator instrument portrait (`apps/game/public/instruments/aviator.png`) | `apps/game/tools/capture.mjs` | HUD portrait |
| Boiler exhaust (`apps/game/src/features/world/steam.ts`) | `apps/game/src/features/world/steam.ts` | Real-time generation in the game client |
| Brass flight instruments (`apps/game/src/features/hud`) | `apps/game/src/features/hud/instruments.ts` | Real-time generation in the game client |
| Brasswick basin and ports (`apps/game/src/features/city`) | `apps/game/src/features/city/index.ts` | Real-time generation in the game client |
| Brasswick waterfall (`apps/game/src/features/world/cascade.ts`) | `apps/game/src/features/world/cascade.ts` | Real-time generation in the game client |
| Courier flight effects (`apps/game/src/features/world/flight-effects.ts`, `apps/game/src/features/world/wing-wake.ts`, `apps/game/src/features/world/impact.ts`) | `apps/game/src/features/world/flight-effects.ts` | Exhaust, wing vortices, contact bursts, repairs and docking |
| Courier instrument voices and cues (`apps/game/src/platform/audio-cues.ts`, `apps/game/src/platform/audio-voices.ts`) | `apps/game/src/platform/audio.ts` | Interactive flight and menu sounds |
| Dock tower ironwork (`apps/game/public/assets/dock-ironwork.glb`) | `apps/game/tools/dock-ironwork.py` | Cast bronze window surrounds, sills, balconies and fluted piers at Brasswick Docks |
| Impact sparks (`apps/game/src/features/world/sparks.ts`) | `apps/game/src/features/world/sparks.ts` | Real-time generation in the game client |
| Mooring shadow (`apps/game/src/features/world/mooring.ts`) | `apps/game/src/features/world/mooring.ts` | Docked courier shadow |
| Music and soundscape (`apps/game/src/platform/audio.ts`) | `apps/game/src/platform/audio.ts` | Real-time generation in the game client |
| Plume relief atlas (`apps/game/src/features/world/billows.ts`) | `apps/game/src/features/world/billows.ts` | Real-time generation in the game client |
| Sky radiance panorama (`apps/game/src/render/skylight.ts`) | `apps/game/src/render/skylight.ts` | Real-time generation in the game client |
| Steam courier and pilot (`apps/game/src/features/aircraft`) | `apps/game/src/features/aircraft/index.ts` | Real-time generation in the game client |
| Volumetric weather field (`apps/game/src/render/atmosphere.ts`, `apps/game/src/render/cloud-volume.ts`, `apps/game/src/render/cloud-clearance.ts`) | `apps/game/src/render/cloud-volume.ts` | Cloud density, clearance and erosion in the game client |

## Reference only (not shipped)

| Asset | Licence | Tool / author |
|---|---|---|
| Somewhere in the Clouds screenshots (`docs/screenshots/*.webp`) | Project-owned (procedural) |  |
| WebGPU review frames (`docs/qa/*.png`) | Project-owned (procedural) |  |
