# Railbird — Architecture

This document describes the technical architecture of Railbird's rendering and viewport systems.

For project context, coding guidelines, and design philosophy, see [CLAUDE.md](./CLAUDE.md).

---

## Overview

Railbird is a camera rail editor for any Three.js scene. The architecture supports two distinct views:

1. **Editor View** — Free camera navigation with OrbitControls, grid helper, for building and editing camera rails
2. **Player View** — Rail-driven camera controlled by a normalized parameter `t ∈ [0, 1]`, for previewing the final result

Each view has its **own scene and content instance** to avoid WebGL state conflicts. They share the **camera rail system** for synchronized positioning.

**The camera rail is the core product** — it works with any Three.js content (Gaussian Splats, glTF models, OBJ meshes, etc.).

---

## Directory Structure

```text
src/
├── app/
│   ├── layout.tsx          # Root layout with fonts and metadata
│   ├── page.tsx            # Main entry point, orchestrates views
│   └── globals.css         # Tailwind + CSS variables
│
├── components/
│   ├── EditorView.tsx      # React component for editor viewport
│   ├── PlayerView.tsx      # React component for player preview
│   ├── RailEditor.tsx      # Control points list panel
│   ├── ModelPicker.tsx     # Local model library + URL input for loading content
│   ├── ModelDropZone.tsx   # Drop model files anywhere on the page
│   ├── Toolbar.tsx         # Mode selection toolbar
│   └── ui/                 # shadcn/ui components
│       ├── button.tsx
│       ├── card.tsx
│       └── input.tsx
│
├── systems/
│   ├── scene.ts            # Scene management
│   ├── viewport.ts         # Base viewport (renderer + camera)
│   ├── editor-viewport.ts  # Editor viewport with OrbitControls + grid
│   ├── player-viewport.ts  # Player viewport with rail-driven camera
│   ├── camera-rail.ts      # Camera rail system (control points + interpolation)
│   └── control-point-helper.ts  # 3D visualization of control points
│
├── app/api/models/         # Local model library (list / stream / upload / open folder)
│
└── lib/
    ├── models.ts           # Model URLs + supported formats (shared)
    ├── models-server.ts    # `models/` folder access (server only)
    ├── model-library.ts    # Browser client for /api/models
    └── utils.ts            # Utility functions (cn for classnames)
```

Local models live as plain files in `models/` at the project root. The editor
refers to them by URL (`/api/models/<file name>`), so the scene and camera
systems keep treating content as "a URL to load" and stay format-agnostic.

---

## Systems Architecture

### Scene System (`src/systems/scene.ts`)

The scene system owns a `THREE.Scene` instance. Each view creates its own scene to avoid WebGL state conflicts with content that has renderer-specific state.

```typescript
interface SceneSystem {
  scene: THREE.Scene;
  add: (object: THREE.Object3D) => void;
  remove: (object: THREE.Object3D) => void;
  dispose: () => void;
}
```

**Key principle**: Editor and Player have **isolated scenes** with separate content instances. This prevents renderer-specific WebGL state from bleeding between viewports.

---

### Viewport System (`src/systems/viewport.ts`)

The base viewport manages a renderer, camera, and animation loop. It takes an external scene reference — it does not own the scene.

```typescript
interface Viewport {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  container: HTMLElement;
  start: () => void;
  stop: () => void;
  dispose: () => void;
  resize: () => void;
}

interface ViewportOptions {
  container: HTMLElement;
  scene: THREE.Scene;      // External scene reference
  fov?: number;
  near?: number;
  far?: number;
  onFrame?: (time: number) => void;
}
```

**Key principle**: Viewports are composable. The base viewport provides the foundation; specialized viewports extend it with additional features.

---

### Editor Viewport (`src/systems/editor-viewport.ts`)

Extends the base viewport with editor-specific features:

- **OrbitControls** — Smooth camera navigation with damping
- **GridHelper** — 20×20 Unity-style grid centered at origin
- **Camera position** — Starts at `(5, 5, 5)` looking at origin

```typescript
interface EditorViewport extends Viewport {
  controls: OrbitControls;
  gridHelper: THREE.GridHelper;
}
```

---

### Player Viewport (`src/systems/player-viewport.ts`)

Extends the base viewport with rail-driven camera:

- **Rail camera** — Position and rotation interpolated along the camera rail
- **Parameter `t`** — Normalized progress `[0, 1]` along the rail
- **No user camera controls** — Camera is fully deterministic

```typescript
interface PlayerViewport extends Viewport {
  setProgress: (t: number) => void;
  getProgress: () => number;
}
```

---

### Camera Rail System (`src/systems/camera-rail.ts`)

The camera rail manages control points that define the camera path. It maps `t ∈ [0, 1]` to a camera pose. Each point stores the camera position (`cam`) and the point it looks at (`look`) — the same keys neocore-online's `RAIL` uses.

```typescript
interface ControlPoint {
  id: string;
  cam: THREE.Vector3;
  look: THREE.Vector3;
}

interface CameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;   // camera.lookAt(target)
}

interface CameraRailSystem {
  controlPoints: ControlPoint[];
  fov: number;             // degrees, default 50

  // Control point management
  addPoint: (cam: THREE.Vector3, look: THREE.Vector3) => ControlPoint;
  removePoint: (id: string) => void;
  updatePoint: (id: string, patch: { cam?: THREE.Vector3; look?: THREE.Vector3 }) => void;
  getPoint: (id: string) => ControlPoint | undefined;
  reorderPoint: (id: string, newIndex: number) => void;
  applyMatrix4: (matrix: THREE.Matrix4) => void;

  // Rail interpolation
  getPose: (t: number, out?: CameraPose) => CameraPose | null;

  // Serialization
  toJSON: () => RailData;  // { fov, points: [{ id, cam: [x,y,z], look: [x,y,z] }] }
  fromJSON: (data: RailData) => void;

  dispose: () => void;
}
```

**Key principle**: The rail maps `t → camera pose`. It knows nothing about scroll, UI, React, or scene content. This enables:

- Scroll-driven playback (scroll position → t → camera pose)
- UI scrubbing (slider value → t → camera pose)
- Animation export (keyframes at regular t intervals)

**Interpolation**: two centripetal Catmull-Rom curves (`THREE.CatmullRomCurve3`, tension 0.5), one through the cams and one through the looks, sampled with `getPoint(t)`. That parametrisation is per segment, so key *i* sits at t = i / (n − 1). This is exactly what neocore-online does, so a rail moves the camera identically there.

**World space**: content sits under a rig (`src/systems/content-rig.ts`) rotated by the quaternion (1, 0, 0, 0), scaled so the content's largest bounding-box dimension is 10, with the content re-centred on its bounding box — the same placement as neocore-online. Rail coordinates are in this space.

**Storage**: the rail is saved in localStorage under `railbird:cameraRail` in a versioned envelope (`src/lib/storage.ts`). Version 1 rails (position + quaternion, unscaled world) are migrated on read: the look target is placed along the camera's forward vector at its distance from the origin, and the editor moves the rail into the rig's space once a model has loaded.

---

## Data Flow

```text
┌─────────────────────────────────────────────────────────────────────┐
│                          React Layer                                 │
│                                                                      │
│  ┌──────────────┐                                                    │
│  │   page.tsx   │ ─── manages state: contentUrl, editorMode, rail   │
│  └──────┬───────┘                                                    │
│         │                                                            │
│         ├────────────────────┬───────────────────────┐               │
│         ▼                    ▼                       ▼               │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────────┐       │
│  │ EditorView   │    │ PlayerView   │    │ UI Panels        │       │
│  │   .tsx       │    │   .tsx       │    │ (RailEditor,     │       │
│  │              │    │              │    │  SplatLoader,    │       │
│  │              │    │              │    │  Toolbar)        │       │
│  └──────┬───────┘    └──────┬───────┘    └──────────────────┘       │
│         │                   │                                        │
└─────────│───────────────────│────────────────────────────────────────┘
          │                   │
          ▼                   ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        Systems Layer                                 │
│                                                                      │
│  ┌──────────────────┐              ┌──────────────────┐             │
│  │  Editor Scene    │              │  Player Scene    │             │
│  │  • 3D Content    │              │  • 3D Content    │             │
│  │  • GridHelper    │              │  (own instance)  │             │
│  │  • ControlPoint  │              │                  │             │
│  │    helpers       │              │                  │             │
│  └────────┬─────────┘              └────────┬─────────┘             │
│           │                                 │                        │
│           ▼                                 ▼                        │
│  ┌──────────────────┐              ┌──────────────────┐             │
│  │ EditorViewport   │              │ PlayerViewport   │             │
│  │ • OrbitControls  │              │ • setProgress(t) │             │
│  │ • GridHelper     │              │ • Rail-driven    │             │
│  └──────────────────┘              └──────────────────┘             │
│                                                                      │
│                    ┌──────────────────────┐                         │
│                    │   CameraRailSystem   │ ◄─── SHARED             │
│                    │   • controlPoints[]  │                         │
│                    │   • getPose(t)       │                         │
│                    └──────────────────────┘                         │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
```

**Key insight**: The camera rail is the only shared system between Editor and Player. Each has its own scene, content, and renderer to avoid WebGL conflicts.

---

## React Integration

React is used for **lifecycle orchestration only**. Three.js objects are stored in refs, never in state (except for objects needed for conditional rendering).

```typescript
// EditorView.tsx pattern
const sceneRef = useRef<SceneSystem | null>(null);
const viewportRef = useRef<EditorViewport | null>(null);
const contentRef = useRef<THREE.Object3D | null>(null);

useEffect(() => {
  // Initialize systems once
  const sceneSystem = createSceneSystem();
  const viewport = createEditorViewport({ container, scene: sceneSystem.scene });
  // ...
  return () => {
    viewport.dispose();
    sceneSystem.dispose();
  };
}, []);
```

**Exception**: The `CameraRailSystem` is stored in React state at the page level because PlayerView's rendering depends on its presence.

---

## PlayerView Architecture

PlayerView is a self-contained preview component:

- **Card UI** at bottom-left with aspect-ratio viewport
- **Scroll-bound animation**: scroll within the card maps to `t ∈ [0, 1]`
- **Fullscreen mode**: expands to fill screen, scroll controls playback
- **Own scene + content**: isolated from editor to prevent WebGL conflicts

```typescript
interface PlayerViewProps {
  splatUrl: string;           // Loads own content instance
  rail: CameraRailSystem;     // Shared rail for camera positioning
}
```

---

## Content Integration

Content is loaded as first-class Three.js objects. Currently supports Gaussian Splats via Spark.js:

```typescript
import { SplatMesh } from "@sparkjsdev/spark";

const rig = createContentRig();          // quaternion (1, 0, 0, 0)
sceneSystem.add(rig);

const splat = new SplatMesh({ url: "/model.spz" });
rig.add(splat);
await splat.initialized;
fitContentToRig(rig, splat, splat.getBoundingBox()); // size 10, centred
```

**Key principle**: Content loaders (Spark.js, GLTFLoader, etc.) are **implementation details**. The architecture does not depend on any specific format — all content behaves like standard `THREE.Object3D`.

**Important**: Some content types have renderer-specific WebGL state. Multiple renderers cannot share the same instance. Each viewport that needs to display content must load its own instance.

Supported formats: `.spz`, `.splat`, `.ply` (Gaussian Splats)

Future: `.glb`, `.gltf`, `.obj`, and other Three.js-compatible formats.

---

## Export Strategy

Railbird's export is designed for **scroll-driven storytelling on websites** (landing pages, portfolios, etc.).

### The Core Question: JSON Config vs. Scene Bundle?

The PlayerView forms what looks like a complete, exportable scene — content + camera rail + scroll binding. Why not bundle and export the whole thing?

**The scene isn't actually portable.**

What looks like "the scene" is really: Three.js + loaders + specific WebGL state + render loop timing. Export that as a bundle and consumers are locked to exact dependency versions. When libraries ship breaking changes, exported bundles break.

**Shaders and lighting make bundling worse, not better.**

Future features like GLSL shaders and lighting *strengthen* the case for JSON. A shader is uniforms + source code. Lighting is parameters. These are **data**, not implementations. Export them as config, and the consumer's player interprets them — maybe they use a different shader compiler, maybe they're on WebGPU.

**The real product isn't the scene — it's the camera rail.**

What Railbird creates that's *actually valuable* is the camera rail. The content already exists elsewhere (hosted asset). The consumer already has Three.js. What they *don't* have is a good way to author scroll-driven camera animation. That's the export.

**The right mental model: Figma → CSS, not Figma → static image.**

Figma doesn't export a "rendered website." It exports design tokens, specs, and code snippets that developers integrate. Railbird should do the same: export the *creative intent* (rail, timing, content reference), let the consumer handle rendering.

---

### Export Format: JSON Configuration

```typescript
interface RailbirdExport {
  version: string;
  scene: {
    url: string;              // Content asset URL (hosted separately)
    fit: {                    // How content is placed; rail coordinates assume it
      rotation: [number, number, number, number];  // [1, 0, 0, 0]
      size: number;           // largest bounding-box dimension: 10
      center: "bounding-box";
    };
  };
  rail: {                     // Shaped like neocore-online's RAIL constant
    keys: { cam: [number, number, number]; look: [number, number, number] }[];
    fov: number;
    interpolation: {
      type: "catmull-rom"; curveType: "centripetal"; tension: 0.5; mode: "cam-look";
    };
  };
  // Future extensions:
  // shaders?: { ... };
  // lighting?: { ... };
}
```

### Why JSON over Scene Bundle?

1. **Separation of data vs. implementation**: The rail is pure data. The rendering implementation (Three.js version, loaders, custom shaders) is the consumer's choice.

2. **Future-proofing**: Adding shaders, lighting, post-processing — these are config options, not bundled code. The consumer's player can interpret them.

3. **Size**: Content files can be 10-100MB+. They should be hosted as assets, not bundled in exports.

4. **Flexibility**: Consumers can customize playback behavior, add their own effects, or use different content libraries.

5. **Longevity**: JSON configs remain valid across library upgrades. Bundled WebGL code doesn't.

---

### What Gets Shipped

```text
Export: railbird-config.json (~5KB)
├── rail: control points, interpolation mode
├── scene: { url: "https://cdn.../model.spz", transform: {...} }
└── meta: { version, createdAt }

+ @railbird/player (tree-shakeable, ~30KB gzipped)
    └── drop-in scroll-driven player
```

The consumer either uses the player package, or reads the JSON and rolls their own. Either way, they're not locked to Railbird's implementation choices.

---

### Embeddable Player (Future)

A lightweight `@railbird/player` package that consumes the JSON config:

```html
<script type="module">
  import { RailbirdPlayer } from '@railbird/player';

  const player = new RailbirdPlayer({
    container: document.getElementById('hero'),
    config: '/path/to/export.json',
    scrollContainer: window,  // or a specific element
  });
</script>
```

This keeps Railbird (the editor) separate from the runtime (the player), enabling independent evolution of both.

---

## Future Roadmap

1. **Rail Interpolation**
   - Easing functions per segment

2. **Export System**
   - JSON config export
   - Embeddable player library

3. **Enhanced Rail Editor**
   - Timeline/progress scrubber
   - Keyframe easing controls
   - Path preview visualization

4. **Multi-Format Support**
   - glTF/GLB models
   - OBJ meshes
   - Multiple objects per scene

5. **Scene Enhancements**
   - Basic lighting controls
   - GLSL shader presets
