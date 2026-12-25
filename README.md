# EVACUATION 15 — Playable Prologue (`v0.1.0-prologue`)

An independent, zero-install, browser-based first-person 3D sci-fi survival adventure built with **TypeScript, Three.js, Rapier3D WASM, Web Audio API, and IndexedDB**.

> **10:00 AM, Port Halcyon.** You wake to civil-defense sirens outside your apartment and an emergency broadcast ordering everyone to **Evacuation Zone E-15** — 15 kilometres northeast. Gather your supplies, leave the building, and step onto Alderwood Avenue.

---

## Controls

| Key | Action |
| :--- | :--- |
| `W A S D` / Arrows | Move |
| `Mouse` | Look (Pointer Lock) |
| `Shift` | Sprint (Hold/Toggle in Settings) |
| `C` / `Ctrl` | Crouch (Toggle/Hold in Settings) |
| `Space` | Jump |
| `E` | Interact (Doors, Drawers, Items, Laptop, Phone, TV, Notes) |
| `F` | Toggle Flashlight (once collected) |
| `Tab` / `I` | Open Backpack & Documents |
| `M` | Mute / Unmute Audio |
| `F5` / `F9` | Quick Save / Quick Load (IndexedDB) |
| `Esc` | Pause Menu / Close Overlay |

---

## Local Development & Verification

```bash
npm install
npm run dev          # Start Vite dev server (http://localhost:5173)
npm run typecheck    # Strict TypeScript check
npm run lint         # ESLint + zero-circular-import enforcement
npm test             # Vitest unit tests
npm run build        # Production build (dist/, strips DebugTools)
npm run preview      # Preview production bundle locally
```

*Note*: During `npm run dev`, a developer telemetry overlay (`M6`) provides FPS/frame-time p95, draw calls, triangles, quality presets (`Low / Med / High`), Rapier collider wireframes, save controls, WebGL context-loss testing, and instant cell jump shortcuts (`→ Bldg`, `→ Street`). It is completely tree-shaken out of production builds (`dist/`).

---

## Architecture & Documentation

All design, narrative, technical, performance, and roadmap specifications live in [`/docs`](./docs):

- [`GAME_DESIGN_DOCUMENT.md`](./docs/GAME_DESIGN_DOCUMENT.md)
- [`NARRATIVE_AND_WORLD_DESIGN.md`](./docs/NARRATIVE_AND_WORLD_DESIGN.md)
- [`TECHNICAL_ARCHITECTURE.md`](./docs/TECHNICAL_ARCHITECTURE.md)
- [`GAMEPLAY_SYSTEMS.md`](./docs/GAMEPLAY_SYSTEMS.md)
- [`LEVEL_DESIGN_DOCUMENT.md`](./docs/LEVEL_DESIGN_DOCUMENT.md)
- [`ASSET_AND_ART_DIRECTION.md`](./docs/ASSET_AND_ART_DIRECTION.md)
- [`PERFORMANCE_STRATEGY.md`](./docs/PERFORMANCE_STRATEGY.md)
- [`PROLOGUE_FEATURE_SPECIFICATION.md`](./docs/PROLOGUE_FEATURE_SPECIFICATION.md)
- [`IMPLEMENTATION_ROADMAP.md`](./docs/IMPLEMENTATION_ROADMAP.md)
- [`PROJECT_RISKS_AND_CONSTRAINTS.md`](./docs/PROJECT_RISKS_AND_CONSTRAINTS.md)
- [`ASSET_CREDITS_LEDGER.md`](./docs/ASSET_CREDITS_LEDGER.md)

---

## Deployment (Zero-Backend Static Hosting)

Built for **Cloudflare Pages** (or any static CDN):
- **Build command**: `npm run build`
- **Output directory**: `dist`
- Proper MIME & immutable cache headers are preconfigured in [`public/_headers`](./public/_headers).
- **No accounts, servers, or paid APIs required.** All progress and settings persist locally in the browser via IndexedDB.
