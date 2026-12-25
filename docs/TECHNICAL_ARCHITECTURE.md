# EVACUATION 15 — Technical Architecture

> **Status**: Phase 0 — Architecture Specification  
> **Version**: 1.0.0  
> **Core Principle**: Clean, maintainable, solo-developer-friendly modular architecture with strict separation of simulation, rendering, content data, and UI—zero over-engineering, zero unnecessary dependencies.

---

## 1. Technology Stack Evaluation

| Layer | Proposed Choice | Verdict | Technical Justification & Notes |
| :--- | :--- | :---: | :--- |
| **Language** | **TypeScript 5.x** (`strict: true`) | **Approved** | Catch contract mismatches across modules, JSON schemas, and Three.js refs at compile time. Zero runtime cost. |
| **3D Engine** | **Three.js** (r170+, WebGL2) | **Approved** | Mature ecosystem, smallest mental overhead for custom optimizations, top-tier GLTF/KTX2/Meshopt loaders, fine-grained culling & shader control. *Alternative rejected*: Babylon.js (heavier default runtime bundle, unnecessary editor tooling), PlayCanvas (engine lock-in), WebGPU-first (still inconsistent on older integrated laptop drivers). Keep material interfaces clean so a future WebGPU renderer swap remains viable. |
| **Build Tool** | **Vite** | **Approved** | Instant HMR, native ES modules, clean Rollup code-splitting (separate chunks per chapter and lazy WASM initialization), asset hashing. |
| **Physics** | **`@dimforge/rapier3d-compat`** | **Approved** | WASM speed, built-in `KinematicCharacterController` (auto-step, slopes, sliding, ceiling bump), reliable raycasts/shapecasts, sensors, collision groups, CCD. *Mitigation*: ~500–650 KB Brotli-compressed WASM loaded asynchronously during initial loading screen. *Alternative rejected*: `cannon-es` (unstable trimesh/character sliding, slower GC-heavy JS), Ammo.js (larger ~1.6 MB+, clumsy C++ binding API). |
| **Audio** | **Web Audio API + Three.js `PositionalAudio`** *(custom thin bus mixer)* | **Refined Recommendation** | All target desktop browsers fully support Web Audio + Opus/MP3/OGG + HRTF panning. Using Three.js `PositionalAudio` attached to `AudioListener` avoids maintaining two separate `AudioContext` instances and keeps 3D attenuation native. Wrap in a small `AudioManager` with gain buses (`master`, `sfx`, `ambience`, `music`, `voice`, `ui`). *Fallback option*: `howler.js` (~10 KB gzip) only if complex audio-sprite management or legacy fallback issues arise; not required by default. |
| **3D Format** | **GLTF 2.0 / GLB** + **Meshopt** + **KTX2 (Basis Universal)** | **Approved** | Industry standard web pipeline. Prefer `EXT_meshopt_compression` over Draco for geometry: dramatically faster decode speed (less main-thread stutter during chapter streaming) and comparable gzipped size. Use KTX2 (`ETC1S` for albedo/roughness/AO, `UASTC` for normal maps & sharp decals). |
| **Asset Authoring** | **Blender 4.x LTS** + **`glTF-Transform` CLI** | **Approved** | Free, scriptable Python export tools, Cycles lightmap baking to secondary UV (`uv1`), repeatable build-time optimization CLI. |
| **Menus & HUD** | **Vanilla HTML5 + CSS3 + Lightweight TS UI Controllers** | **Approved** | Zero framework overhead during 60 FPS loop, crisp typography at any DPI, native accessibility (keyboard focus, ARIA), CSS Custom Properties for theming. *Note*: Avoid React/Vue for Prologue. Re-evaluate **Preact** (`~3 KB`) only if post-Prologue inventory/dialogue screens grow deeply stateful. |
| **Save Data** | **IndexedDB** (thin wrapper or `idb` ~1.2 KB) + `localStorage` boot hints | **Approved** | Asynchronous, generous quota (>50 MB+), structured cloning for save slots, autosave checkpoints, metadata thumbnails. Keep tiny synchronous `localStorage` mirror *only* for instant volume/preset read before IndexedDB initializes (single source of truth stays IndexedDB). |
| **Validation** | **Zod** *(optional dev/load-time schema check)* or manual TS type guards | **Optional** | Tiny schema checks catch malformed narrative/item JSON early during dev builds; strip or keep minimal in prod. |
| **Testing** | **Vitest** (unit/logic) + **Playwright** (smoke/FPS E2E) | **Recommended** | Unit-test inventory, flags, save migrations, objective DAG, and interaction filters without launching WebGL. Run headless/headed Chromium smoke tests for Prologue release gates. |

> **Backend & Cost Check**: Initial release requires **zero backend servers, zero databases, zero paid APIs, and zero accounts**. Static hosting only (e.g., Cloudflare Pages, Netlify, GitHub Pages, or S3+CDN) with proper MIME types (`application/wasm`, `model/gltf-binary`, `image/ktx2`), Brotli compression, and immutable cache headers.

---

## 2. Architectural Style Decision: Modular Service Architecture vs. ECS

| Criterion | Full ECS (e.g., `bitECS`, `ecsy`) | Modular Service + Component-Light Entities *(Chosen)* |
| :--- | :--- | :--- |
| Best suited for | 5,000–50,000 homogeneous simulated entities (RTS, voxel, bullet hell) | 1–20 active NPCs, 50–150 interactive props, bespoke narrative sequences |
| Three.js / Rapier ergonomic fit | Awkward syncing of Object3Ds, animation mixers, colliders via numeric IDs | Natural encapsulation with explicit `dispose()` ownership |
| Narrative / scripted sequence ergonomics | Verbose tag-query choreography | Straightforward async/stateful triggers & sequence runner |
| Solo-dev velocity & debuggability | Higher boilerplate & cognitive load | Fast iteration, readable stack traces, easy unit testing |
| Performance at target scale | Overkill—JS overhead is negligible vs. GPU draw calls at <200 entities | Negligible CPU footprint (<1–2 ms/frame for all game logic) |

**Decision**: Use a **Modular Service-Oriented Architecture** with:
1. A central **`GameCore`** composition root holding strictly typed references to singleton engines/services.
2. A **typed `EventBus`** for decoupled cross-module notifications (zero circular imports).
3. A **thin Entity/Actor model** (`InteractiveObject`, `NPCActor`, `TriggerVolume`, `WorldProp`) for stateful scene objects—no deep inheritance chains.
4. **Data-driven JSON definitions** for items, dialogues, chapters, objectives, and interaction rules.

---

## 3. High-Level Module Architecture

```mermaid
flowchart TD
    Main["main.ts (Bootstrap & Error Boundary)"] --> Core["GameCore (Composition Root)"]
    Core --> Loop["GameLoop (Fixed Physics + Variable Render)"]
    Core --> Bus["EventBus (Typed Pub/Sub)"]

    subgraph CoreEngine["Engine Layer"]
        Renderer["RenderManager (Three.js, Quality Presets, PostFX)"]
        Physics["PhysicsWorld (Rapier3D WASM)"]
        Input["InputManager (PointerLock, Keys, Bindings)"]
        Assets["AssetManager (GLB, KTX2, Meshopt, Cache, Dispose)"]
        Audio["AudioManager (Web Audio Buses, PositionalAudio)"]
        Scenes["SceneManager (Chapter Lifecycle, Streaming, Transitions)"]
    end

    subgraph Gameplay["Gameplay Layer"]
        Entities["EntityManager (Registry, Lifecycle, Culling Tags)"]
        Player["PlayerController (FPS Cam, Move, Stamina, Health)"]
        Interact["InteractionSystem (Raycast, Prompts, Actions)"]
        Inventory["InventorySystem (Slots, Items, Inspect, Equipment)"]
        Objectives["ObjectiveSystem (Tasks, Sub-tasks, Checkpoints)"]
        Narrative["NarrativeSystem (Flags, Triggers, Sequences, Dialogue)"]
        NPC["NPCManager (FSM, NavMesh/Waypoints, Stealth AI)"]
        Abilities["AbilitySystem [FULL] (Perception, TK, Pulse, Shield)"]
    end

    subgraph PersistenceAndUI["Persistence, UI & Dev"]
        Save["SaveManager (IndexedDB Slots, Autosave, Migrations)"]
        UI["UIManager (HUD, Prompts, Menus, Subtitles, Laptop Overlay)"]
        Debug["DebugTools (Dev-only Stats, Colliders, Teleports, Flags)"]
    end

    Core --> CoreEngine
    Core --> Gameplay
    Core --> PersistenceAndUI
    Gameplay --> Bus
    Bus --> UI
    Bus --> Audio
    Bus --> Objectives
```

---

## 4. Directory Structure (Target Layout for Future Implementation)

```text
/
├── public/
│   ├── assets/                 # GLB, KTX2, audio (.ogg/.opus), HDR/env maps
│   ├── decoders/               # meshopt / basis_transcoder wasm
│   └── data/                   # JSON chapters, items, dialogue, locales (en.json)
├── src/
│   ├── main.ts                 # Boot, WebGL check, error recovery mount
│   ├── core/
│   │   ├── GameCore.ts         # Service wiring & state machine (Boot/Menu/Loading/Playing/Paused/Cutscene)
│   │   ├── GameLoop.ts         # requestAnimationFrame, fixed-step accumulator, dt clamp
│   │   ├── EventBus.ts         # Strongly typed pub/sub event map
│   │   ├── Settings.ts         # Quality presets, audio levels, controls, accessibility
│   │   └── Types.ts            # Shared interfaces & branded IDs
│   ├── engine/
│   │   ├── RenderManager.ts    # WebGLRenderer, resize, shadows, post-FX, context loss
│   │   ├── PhysicsWorld.ts     # Rapier init, bodies, colliders, raycasts, layers
│   │   ├── InputManager.ts     # Keyboard/mouse, Pointer Lock state, action mapping
│   │   ├── AssetManager.ts     # Cached loaders, progress tracking, ref-counted disposal
│   │   ├── AudioManager.ts     # Gain buses, Spatial Audio, crossfades, tension param
│   │   └── SceneManager.ts     # Chapter mount/unmount, background streaming, fade transitions
│   ├── gameplay/
│   │   ├── EntityManager.ts    # Active entity registry, fixed/frame updates
│   │   ├── PlayerController.ts # Kinematic FPS controller, camera rig, bob/FOV/breath
│   │   ├── InteractionSystem.ts# Focused raycast, contextual handler dispatch
│   │   ├── InventorySystem.ts  # Slot rules, consumables, equipment, inspection data
│   │   ├── ObjectiveSystem.ts  # Active/completed objectives, sub-objectives
│   │   ├── NarrativeSystem.ts  # Story flags, triggers, scripted timeline runner, dialogue
│   │   ├── NPCManager.ts       # Civilian & hostile FSMs, pathing, LOS detection
│   │   └── AbilitySystem.ts    # [FULL] Stub/interface only in Prologue
│   ├── persistence/
│   │   └── SaveManager.ts      # IndexedDB schema, slot CRUD, autosave, version migrations
│   ├── scenes/
│   │   ├── BaseChapterScene.ts # Abstract contract for chapter modules
│   │   └── prologue/           # Lazy-loaded chunk: Apt 4B, Corridor, Stairwell, Street
│   ├── ui/
│   │   ├── UIManager.ts        # Connects EventBus -> DOM components
│   │   ├── components/         # HUD, Prompts, InventoryUI, Menus, LaptopView, LoadingScreen
│   │   └── styles/             # CSS variables, typography, responsive layout
│   └── debug/
│       └── DebugTools.ts       # Tree-shaken behind import.meta.env.DEV
├── docs/                       # This documentation suite
└── tests/                      # Vitest unit tests + Playwright smoke checks
```

---

## 5. Module Responsibilities, Dependencies & Interfaces

| Module | Single Responsibility | Allowed Dependencies | Must NOT Touch |
| :--- | :--- | :--- | :--- |
| **`GameCore`** | App state machine (`BOOT` → `MENU` → `LOADING` → `PLAYING` → `PAUSED` → `CUTSCENE` → `ERROR`), lifecycle orchestration | All services | Direct DOM styling, raw GL calls |
| **`GameLoop`** | Single `requestAnimationFrame` driver, delta clamping (`max 0.05 s`), fixed-step physics accumulator (`1/60 s`) | `GameCore` callbacks | Specific gameplay rules |
| **`EventBus`** | Typed event dispatch (`emit`, `on`, `once`, `off`) with zero allocation hot-path option | None | Any service |
| **`RenderManager`** | Three.js `WebGLRenderer`, camera, DPR clamp, shadow map budgets, optional post-processing, `webglcontextlost` recovery | `Settings`, `EventBus` | Physics, narrative, DOM UI |
| **`PhysicsWorld`** | Rapier world, collision layers/groups, kinematic character controller helper, raycasts/shapecasts, debug wireframe export | None (pure wrapper) | Three.js materials, audio, UI |
| **`InputManager`** | Action state (`pressed`, `justPressed`, `justReleased`), mouse delta, Pointer Lock lifecycle, remapping | `Settings`, `EventBus` | Directly moving camera/player |
| **`AssetManager`** | GLTF/KTX2/Meshopt/Audio/JSON loading with concurrency cap, progress callback, cache registry, explicit `dispose()` | `RenderManager` (KTX2 renderer support) | Scene graph insertion logic |
| **`AudioManager`** | Web Audio context unlock on gesture, 5 buses, `PositionalAudio` helpers, ambient loops, dynamic tension parameter (`0..1`), radio filter | `Settings`, `AssetManager`, `EventBus` | Gameplay logic |
| **`SceneManager`** | Async chapter chunk import, cell visibility/streaming, transition fades, guaranteed teardown/disposal of prior chapter | `AssetManager`, `PhysicsWorld`, `EntityManager`, `RenderManager`, `EventBus` | UI markup |
| **`EntityManager`** | Owns active `GameEntity` instances (`init`, `fixedUpdate`, `update`, `dispose`) | `EventBus` | Persistence |
| **`PlayerController`** | Movement, gravity, jump/crouch, stamina, health, flashlight socket, camera feel (head-bob, breath, landing dip, look-at override for cutscenes) | `PhysicsWorld`, `InputManager`, `Settings`, `EventBus` | Inventory UI, save format |
| **`InteractionSystem`** | Center-screen raycast (`2.4 m`), highlight/prompt event emission, dispatching `use()` onto target `Interactable` | `PhysicsWorld`, `InputManager`, `EntityManager`, `EventBus` | Hardcoded chapter names |
| **`InventorySystem`** | Slot array, weight/capacity rules, add/remove/use/equip/inspect queries | Data definitions, `EventBus` | Rendering 3D inspect preview directly (uses dedicated small viewport helper) |
| **`ObjectiveSystem`** | Directed objective graph, completion flags, toast triggers | `NarrativeSystem` / `EventBus` | Physics |
| **`NarrativeSystem`** | Persistent key-value story flags, trigger volumes, async cancellable scripted sequence runner (door lock, sirens, laptop broadcast, spacecraft flyover), dialogue state | `EventBus`, `InventorySystem` (read predicates), `ObjectiveSystem` | Low-level WebGL |
| **`NPCManager`** | Waypoint/NavMesh steering, civilian/panic FSM, `[FULL]` LOS stealth & chase AI | `PhysicsWorld`, `EntityManager`, `EventBus` | UI rendering |
| **`SaveManager`** | Versioned IndexedDB save records (player transform, chapter ID, cell ID, inventory, flags, objectives, settings) | `Settings`, `EventBus` | Three.js object serialization (plain JSON snapshots only!) |
| **`UIManager`** | DOM view synchronization driven purely by `EventBus` events & immutable snapshots | `EventBus`, `Settings` | Direct mutation of simulation state (emits user-intent events instead) |
| **`DebugTools`** | FPS/frame-time graph, draw-call/VRAM readout, Rapier collider wireframes, noclip, teleport markers, flag toggles | Core services | Stripped in production builds via `import.meta.env.DEV` |

### 5.1 Communication Rules (Preventing Spaghetti)
1. **Downward Commands**: `GameCore` / `UIManager` dispatch explicit commands (e.g., `command:pause`, `command:itemUse`, `command:loadSlot`).
2. **Upward Events**: Gameplay systems broadcast facts (`player:movedCell`, `item:collected`, `interaction:focusChanged`, `narrative:flagSet`, `audio:playCue`, `objective:updated`).
3. **Zero Circular Imports**: Enforced via ESLint `import/no-cycle` rule from Day 1.
4. **No Frame-Loop Allocation**: Event payloads on per-frame paths (e.g., mouse delta, reticle focus) avoid creating new objects/closures each tick; prefer dirty-flag emission (`emit` only when state changes).

---

## 6. Game Loop & Frame Timing Design

```text
requestAnimationFrame(now)
  1. rawDt = (now - lastTime) / 1000
  2. dt = Math.min(rawDt, 0.05)            // Hard clamp prevents tunneling on tab switch
  3. InputManager.beginFrame()
  4. If AppState === 'PLAYING' or 'CUTSCENE':
       accumulator += dt
       steps = 0
       while accumulator >= FIXED_DT (1/60) and steps < MAX_SUBSTEPS (3):
           PhysicsWorld.step(FIXED_DT)
           PlayerController.fixedUpdate(FIXED_DT)
           EntityManager.fixedUpdate(FIXED_DT)
           accumulator -= FIXED_DT
           steps++
       // Variable-rate smooth updates
       PlayerController.update(dt)          // Camera look, smoothing, FOV, bob
       InteractionSystem.update(dt)         // Raycast throttling (every 1–2 frames OK)
       NarrativeSystem.update(dt)           // Script timers & sequence steps
       NPCManager.update(dt)                // Animation mixers, LOD culling, steering
       AudioManager.update(dt, listener)    // HRTF sync, crossfades
       SceneManager.update(dt)              // Animated emissives, vehicle strobes, particles
  5. RenderManager.render(scene, camera)
  6. UIManager.updateDynamic(dt)            // Only cheap throttled updates (e.g., stamina fade)
  7. InputManager.endFrame()                // Clear justPressed / justReleased / deltas
```

- **Tab Visibility (`visibilitychange`)**: Automatically pauses loop/audio attenuation when hidden and resets `lastTime` on return so no massive `dt` spike occurs.
- **No Unbounded Spiral of Death**: `MAX_SUBSTEPS = 3` guarantees physics never freezes a weak laptop under load.

---

## 7. Scene & Cell Architecture (Chapter-Based Semi-Open World)

Rather than one massive world scene:
- Each **Chapter** is an independent lazy-loaded JS module + manifest JSON (`prologue.manifest.json`).
- Inside a chapter, spatial **Cells** (e.g., `apt_4b`, `bldg_interior`, `alderwood_street`) load progressively:
  - **Active Cell**: Full geometry, physics colliders, dynamic lights, NPCs, audio.
  - **Adjacent Preload Cell**: GLB/textures pre-fetched in background idle slices without compiling shaders or adding heavy physics until threshold approach (e.g., player inspects front door → corridor & stairwell finish streaming).
  - **Far Backdrop / Sky Vista**: Always-loaded ultra-low-poly city skyline shell (instanced boxes/cards + smoke billboards + directional haze).
- **Hard Boundary Transitions**: Stairwell ground-floor push-bar door or lobby vestibule smoothly masks street cell activation/apartment unloading (guaranteed low peak VRAM on 8 GB laptops).

---

## 8. Key Technical Interfaces (Representative Contracts)

```ts
// Conceptual interface contracts — NOT implementation code
export interface Interactable {
  readonly id: string;
  readonly promptKey: string;         // Localized label key e.g. "interact.open_drawer"
  readonly maxDistance: number;       // Default 2.4 m
  canInteract(ctx: InteractionContext): boolean;
  getPromptText(ctx: InteractionContext): string;
  onFocus?(ctx: InteractionContext): void;
  onBlur?(ctx: InteractionContext): void;
  onInteract(ctx: InteractionContext): void;
}

export interface SaveSnapshot {
  schemaVersion: number;              // Enables clean forward migrations
  slotId: string;
  savedAtIso: string;
  chapterId: string;
  cellId: string;
  checkpointId: string;
  playtimeSeconds: number;
  player: {
    position: [number, number, number];
    yaw: number;
    pitch: number;
    crouched: boolean;
    health: number;
    stamina: number;
    flashlightOn: boolean;
    flashlightBattery: number;
  };
  inventory: { itemId: string; qty: number; slot: number }[];
  flags: Record<string, boolean | number | string>;
  objectives: { active: string[]; completed: string[] };
  entityStates: Record<string, Record<string, boolean | number>>; // Opened doors, looted props
}

export interface ChapterManifest {
  id: string;
  initialCellId: string;
  spawnPointId: string;
  preloadAssets: AssetEntry[];        // Required before dismissing loading screen
  streamedCells: Record<string, AssetEntry[]>;
  audioBanks: string[];
  nextChapterId?: string;
}
```

---

## 9. WebGL Compatibility, Error Handling & Recovery

1. **Pre-Boot Capability Check**: Verify WebGL2 context creation, `EXT_color_buffer_float` / compressed texture extensions (`WEBGL_compressed_texture_etc`, `EXT_texture_compression_bptc`), WebAssembly support, and IndexedDB availability.
2. **Graceful Degradation**: If compressed KTX2 hardware formats are unavailable, Basis transcoder falls back cleanly to software-compatible RGBA/ASTC/DXT formats; post-FX (bloom/AO) automatically disables on Low preset or software renderers (`SwiftShader` / `llvmpipe` detection).
3. **`webglcontextlost` / `webglcontextrestored`**: Pause loop cleanly, preserve current `SaveSnapshot` in memory, show clean overlay *"Graphics context interrupted — recovering..."*, rebuild GPU resources or offer one-click safe reload from last checkpoint.
4. **Global Error Boundary**: Capture unhandled promise rejections (e.g., failed asset fetch on flaky network) with bounded retry (2 exponential retries) and an actionable user message instead of a frozen black canvas.
5. **Strict GPU Disposal**: Every chapter unload traverses meshes/materials/textures/geometries/AudioNodes/Rapier handles and tracks disposal counts in `DebugTools` to verify zero leak across repeated chapter restarts.

---

## 10. Physics Collision Layers (Bitmask Convention)

| Bit | Group Name | Interacts With | Purpose |
| :---: | :--- | :--- | :--- |
| `0` | `WORLD_STATIC` | Player, Dynamic, NPC, Raycast | Walls, floors, stairs, barricades, vehicles |
| `1` | `PLAYER` | World Static, Dynamic, Triggers, NPC | Kinematic character capsule |
| `2` | `DYNAMIC_PROP` | World Static, Player, Dynamic, Raycast | Drawers (if kinematic), throwables, debris (`[FULL]`) |
| `3` | `INTERACTABLE` | Raycast (center-screen sensor) | Fine-tuned interaction hitboxes independent of render mesh |
| `4` | `TRIGGER` | Player, NPC | Narrative zones, cell preload lines, footsteps surface overrides |
| `5` | `NPC` | World Static, Player, Triggers, Raycast | Civilian & hostile capsule colliders |

---

## 11. Unresolved Technical Decisions

1. **Raycasting Cost for Interaction**: Use Rapier shapecast/raycast against dedicated `INTERACTABLE` layer (fast, clean) vs. Three.js mesh Raycaster (accurate to moving door animation frames). *(Recommendation: Rapier collision box updated by animated door/drawer transform—never raycast high-poly visual meshes.)*
2. **Lighting Bake Workflow**: Confirm Blender Cycles lightmap bake pipeline into glTF `uv1` + runtime `lightMap` attachment convention in M1/M4 (`MeshStandardMaterial` vs. lightweight custom shader patch for specular preservation under baked lightmaps).
3. **Hostile Pathfinding (`[FULL]`)**: Pre-baked lightweight `navmesh` JSON (`three-pathfinding`) vs. simple waypoint graph with obstacle steering. *(Recommendation: waypoint graph for Prologue civilians; `recast-navigation-js` or `three-pathfinding` NavMesh for Ch 3–6 stealth/chase AI.)*
4. **Post-Processing Library**: Built-in minimal custom composite pass vs. `postprocessing` (`pmndrs`) library. *(Recommendation: `pmndrs/postprocessing` ONLY on Medium/High presets, merged into a single pass—Bloom + subtle ACES/Vignette/FilmGrain; zero post-FX composer overhead on Low preset.)*
