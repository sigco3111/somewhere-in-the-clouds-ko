# Somewhere in the Clouds

Pilot a steam courier through a miniature world of floating islands in this single-player browser game.

**[Play in your browser](https://georgevibing.github.io/somewhere-in-the-clouds/)** · Drag to steer on your phone, or tap **Scenic Flight** for a guided tour. On desktop, press **W** to fly or **T** for the tour.

![A red steam courier at Old Quay, with a passenger airship crossing the sunset above Brasswick](docs/screenshots/old-quay.webp)

## The Brasswick Run

Leave **Old Quay** as a passenger airship crosses your path. Look for the great gear turning above the city, line up with the lamps at **Brasswick Docks** and slow below 50 km/h to berth.

Take off again to explore. Skim the orchards, duck under the viaduct or follow the river to where it spills into the clouds.

<p align="center">
  <img src="docs/screenshots/pilot.webp" width="49%" alt="A goggled pilot in a red scarf at the controls">
  <img src="docs/screenshots/brasswick.webp" width="49%" alt="Approaching the glowing landing ring between the viaduct and the waterfall">
</p>

## Take off

Use Python 3.8+, Node.js 22.12+ and pnpm 12.29.0. Install Git LFS before cloning, or run `git lfs pull` if you cloned without it.

Run these commands from the project root. On Windows, use Git for Windows and replace `./dev` with `.\dev.cmd`.

```sh
./dev setup
./dev up --open
```

Press **W** to fly, **E** for autopilot or **T** for a guided scenic flight. Press **Esc** for controls and settings.

## How it works

The game builds the aircraft, city and weather in TypeScript with Three.js. It uses WebGPU with a WebGL2 fallback and synthesizes the music and engine sounds in the browser.

[Flight guide](docs/FLIGHT_GUIDE.md) · [Architecture](docs/architecture.md) · [Asset credits](licenses/ATTRIBUTION.md)

## License

The game code and original assets use the [MIT license](LICENSE). See [licensing details](docs/ASSET_PIPELINE.md#licensing) for Three.js, Earcut, the Fraunces font, the Blender script and the AI-generated artwork.

---

[Follow @georgevibing on X for more](https://x.com/georgevibing)
