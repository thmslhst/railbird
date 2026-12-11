# Railbird

**A scroll-driven camera rail editor for Three.js**. Build your rail, preview animation and export for use in your own Three.js projects.

![Railbird Screenshot](public/railbird-screenshot.png)

---

## Features

- **Camera Rail Editor** — Define control points to create smooth camera paths through your scene
- **Dual Viewport** — Edit in free-camera mode, preview in scroll-driven player mode
- **Scroll-Driven Playback** — Camera position mapped to scroll progress (`t ∈ [0, 1]`)
- **Export to JSON** — Portable configuration for integration into any Three.js project
- **Model-Agnostic** — Works with Gaussian Splats (`.sog`, `.spz`, `.splat`, `.ksplat`, `.ply`), and any Three.js content
- **Local Models** — Drop model files into the app or the `models/` folder; nothing needs to be hosted online

---

## For Your Team (no coding needed)

### First time only

1. Install **Node.js** (the "LTS" version) from [nodejs.org](https://nodejs.org).
2. Get the Railbird folder onto your computer (download the ZIP and unzip it, or copy it from a shared drive).

### Every time

1. Open the Railbird folder and double-click **Start Railbird**
   (`Start Railbird.command` on Mac, `Start Railbird.bat` on Windows).
2. A small terminal window opens. The first start installs Railbird, which can take a few minutes.
3. Railbird opens in your browser. **Keep the terminal window open while you work.** Close it to stop Railbird.

> **Mac: "cannot be opened because it is from an unidentified developer"?**
> Right-click **Start Railbird.command** → **Open** → **Open**. You only need to do this once.

### Adding a model

- **Drag the file** onto the Railbird window, or click **Add model** in the Model panel. It gets copied into the `models` folder and opens right away.
- Or **copy files into the `models` folder** yourself (the **Open folder** button takes you there). Switch back to the browser and they appear in the list.

Click a model in the list to switch to it. To remove a model, delete it from the `models` folder.

Your camera rail is kept when you switch models, so you can try the same path on a different version of a scene.

### Sending the result

Click **Export** to download a `<model name>-rail.json` file and send it to the web developer, along with the model file if it is new.

---

## Getting Started (developers)

### Prerequisites

- Node.js 18+
- npm or yarn

### Installation

```bash
git clone https://github.com/thmslhst/railbird.git
cd railbird
npm install
```

### Run the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

`npm run railbird` runs the same launcher as the double-click files: installs dependencies when needed, starts the dev server on `localhost` only, and opens the browser.

---

## How to Use

### 1. Load Your Scene

Pick a model from the **Model** panel. Models are plain files in the `models/` folder at the project root: drop a file onto the page, click **Add model**, or copy it into the folder. Hosted files can still be loaded with **Load from URL**.

### 2. Build Your Camera Rail

Switch to **Editor Mode** to navigate freely with orbit controls:

- **Left-click + drag** — Rotate camera
- **Right-click + drag** — Pan
- **Scroll** — Zoom

Position your camera and click **Add Control Point** to save that pose to the rail. Add multiple points to define your camera path.

### 3. Preview the Animation

Switch to **Player Mode** to see the scroll-driven preview. Scroll within the player viewport to scrub through the camera rail animation.

### 4. Export

Click **Export** to download a JSON configuration file containing your camera rail and scene reference. For local models, `scene.url` is the model's file name (e.g. `"splat_web_final.sog"`), so the site decides where it hosts the file. For models loaded from a URL, it is the absolute URL. Use this with your own Three.js setup or a future `@railbird/player` package.

---

## Tech Stack

| Technology | Purpose |
| ---------- | ------- |
| [Next.js](https://nextjs.org) | App framework (App Router) |
| [TypeScript](https://www.typescriptlang.org) | Type safety |
| [Three.js](https://threejs.org) | 3D rendering |
| [Spark.js](https://github.com/sparkjsdev/spark) | Gaussian Splatting |
| [Tailwind CSS](https://tailwindcss.com) | Styling |
| [shadcn/ui](https://ui.shadcn.com) | UI components |

---

## Architecture

Railbird separates concerns into distinct systems:

```text
src/
├── app/                    # Next.js pages and layout
├── components/             # React components (UI + view wrappers)
│   ├── EditorView.tsx      # Free-camera editing viewport
│   ├── PlayerView.tsx      # Scroll-driven preview viewport
│   ├── RailEditor.tsx      # Control points panel
│   ├── ModelPicker.tsx     # Local model list, add model, load from URL
│   └── ui/                 # shadcn/ui components
└── systems/                # Pure TypeScript, no React
    ├── scene.ts            # Three.js scene management
    ├── viewport.ts         # Base renderer + camera
    ├── editor-viewport.ts  # OrbitControls + grid
    ├── player-viewport.ts  # Rail-driven camera
    ├── content-rig.ts      # Puts content in the rail's world space
    └── camera-rail.ts      # cam/look keys + Catmull-Rom interpolation
```

**Key principles:**

- Three.js objects live in refs, not React state
- Camera rail is a pure function: `t → camera pose`
- Each viewport has its own scene + content instance (WebGL isolation)
- Rail system is content-agnostic — works with any Three.js objects

See [architecture.md](./architecture.md) for detailed technical documentation.

---

## Export Format

Each rail key is a camera position (`cam`) and the point it looks at (`look`). A key can also carry neocore-online's per-key fields — `at` (id of the page element the key is pinned to), `anchor` (`'start'` / `'end'`), `opacity`, `frame` (where the subject sits in the frame, −1 left … 1 right), `scatter` and `mark` — edited on the selected key in the Camera Rail panel. They travel with the rail but don't change the camera path; the preview shows `frame`. The camera follows a centripetal Catmull-Rom curve (tension 0.5) through the cams, aims at a second one through the looks, and reaches key *i* at t = i / (n − 1).

Content is placed in a fixed world space so rail coordinates mean the same thing everywhere: rotated by the quaternion (1, 0, 0, 0), scaled so its largest dimension is 10, and centred on its bounding box.

**Export** downloads a portable JSON configuration:

```json
{
  "version": "2.1",
  "scene": {
    "url": "https://example.com/scene.spz",
    "fit": { "rotation": [1, 0, 0, 0], "size": 10, "center": "bounding-box" }
  },
  "rail": {
    "keys": [
      { "at": "hero", "cam": [0, 3.4, 13], "look": [0.2, 2.5, 0], "opacity": 1 },
      { "at": "manifeste", "anchor": "start", "cam": [-4.6, 3.1, 7.6], "look": [0, 2.6, -0.4], "opacity": 0.92, "frame": 0.35 }
    ],
    "fov": 50,
    "interpolation": { "type": "catmull-rom", "curveType": "centripetal", "tension": 0.5, "mode": "cam-look" }
  }
}
```

**Copy RAIL** copies the same rail as neocore-online's `RAIL` constant, ready to paste into `lib/splat-rail.ts`. A key without an `at` gets the placeholder `at: 'key-n'` (and `opacity: 1`): rename it to the id of the page element that holds the key.

**Import RAIL** takes a pasted `RAIL` constant (from `lib/splat-rail.ts` or Copy RAIL) and replaces the current rail with it. The text is parsed, never evaluated.

This separates your creative work (the camera path) from the rendering implementation, allowing integration with any Three.js setup.

---

## Supported Formats

| Format | Extension |
| ------ | --------- |
| PlayCanvas SOG | `.sog` |
| Spark Compressed | `.spz` |
| Standard Splat | `.splat` |
| Luma / mkkellogg | `.ksplat` |
| Point Cloud | `.ply` |

Future support planned for `.glb`, `.gltf`, `.obj`, and other Three.js-compatible formats.

---

## Roadmap

- [x] Catmull-Rom spline interpolation for smoother paths
- [ ] Timeline scrubber with easing controls
- [ ] `@railbird/player` embeddable package
- [ ] Support for glTF/GLB models
- [ ] Multiple objects per scene
- [ ] Lighting and shader presets

---

## License

MIT
