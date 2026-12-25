# EVACUATION 15 — Complete Episode 1 (`v1.0.0-episode1`)

An independent, zero-install, browser-based first-person 3D sci-fi survival adventure spanning **Chapters 1–6** — built with **TypeScript, Three.js, Rapier3D WASM, Web Audio API, and IndexedDB**.

> **10:00 AM, Port Halcyon.** You wake to civil-defense sirens outside your apartment and an emergency broadcast ordering everyone to **Evacuation Zone E-15** — 15 kilometres northeast. Fight through the evacuation, survive first contact, bond with an alien scout's bio-technology, and uncover the hidden truth buried beneath **Vault 15**.

## Chapters

1. **Chapter 1 — The Awakening** (`10:00 AM`): Apt 4B wake-up, balcony helicopter vista, Elena Vance laptop broadcast, hallway & Maya Lin, stairwell, Alderwood Avenue blackout cliffhanger.
2. **Chapter 2 — The Evacuation** (`10:25 AM`): Civic radio booth, optional corner pharmacy Trauma Kit for Maya, triage bus, Marcus Hale pass gate, 3 Directive craft deploying scan beams.
3. **Chapter 3 — First Contact** (`11:15 AM`): Parking deck stealth against an **Observer Drone** & **Stalker** AI, detection meter, `[G]` distraction throw, `[H]` healing, Metro Service Hatch escape.
4. **Chapter 4 — The Discovery** (`12:40 PM`): Flooded Metro Line 3 breakers, crashed Remnant survey pod, **Vael**, and **Symbiotic Graft** integration.
5. **Chapter 5 — The Transformation** (`02:00 PM`): Industrial railyard & substation, 4 Graft ability puzzles (**Perception / Telekinesis / Pulse / Shield**), hidden Resonance Shard, Hunter-Seeker bursts.
6. **Chapter 6 — The Truth** (`04:30 PM`): Evacuation Zone E-15 & **Vault 15** cathedral, **Directive Warden** boss encounter, **3 ending choices (`SEAL` / `BROADCAST` / `OVERRIDE`)**, and **Episode 2 orbital cliffhanger**.

---

## Controls

| Key | Action |
| :--- | :--- |
| `W A S D` / Arrows | Move |
| `Mouse` | Look (Pointer Lock) |
| `Shift` | Sprint (Hold/Toggle in Settings) |
| `C` / `Ctrl` | Crouch (Toggle/Hold in Settings) |
| `Space` | Jump |
| `E` | Interact (Doors, Drawers, Items, Laptop, NPCs, Pylons, Console) |
| `F` | Toggle Flashlight (once collected) |
| `G` | Throw Distraction *(Chapter 3)* |
| `H` | Quick Heal — Gauze / Trauma Medkit *(Chapters 3–6)* |
| `Q` | Alien Perception *(Chapters 4–6)* |
| `R` | Energy Pulse Shockwave *(Chapters 4–6)* |
| `V` (Hold) | Energy Shield *(Chapters 4–6)* |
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
