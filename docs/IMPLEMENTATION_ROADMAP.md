# EVACUATION 15 — Implementation Roadmap

> **Status**: Phase 0 — Milestone Plan (Awaiting Approval Before Milestone 1)  
> **Approach**: Prologue-first vertical delivery. Every milestone produces a **playable, independently testable build** with strict exit criteria before advancing.

---

## 1. Prologue Milestone Dependency Flow

```mermaid
flowchart LR
    M0["M0: Docs Sign-Off"] --> M1["M1: Core Shell & Bench"]
    M1 --> M2["M2: Player & Physics Gym"]
    M2 --> M3["M3: Interact, Inv & Save"]
    M3 --> M4["M4: Apt 4B Vertical Slice"]
    M4 --> M5["M5: Corridor, Stairs & Lobby"]
    M5 --> M6["M6: Street, NPCs & Cliffhanger"]
    M4 --> M7["M7: Audio & Spatial Pass"]
    M6 --> M8["M8: Art, Baking & Post-FX"]
    M7 --> M8
    M8 --> M9["M9: UI, Settings & Loading"]
    M9 --> M10["M10: Perf QA & Launch"]
```

---

## 2. Prologue Milestones (M0–M10)

> *Effort estimates assume a focused solo developer working steadily with AI-assisted coding and sourced/light-custom assets.*

### M0 — Pre-Production Documentation *(Current Phase — Complete)*
- **Deliverables**: All 10 `/docs/*.md` files reviewed and approved.
- **Gate**: User approves technical stack, Prologue scope, unresolved design decisions, and authorizes M1.

### M1 — Project Bootstrap, Core Architecture & Benchmark Harness
- **Est. Duration**: 3–5 days
- **Dependencies**: M0
- **Deliverables**:
  - Vite + TypeScript strict + ESLint (`no-cycle`, zero-unused) + Vitest scaffold.
  - `GameCore`, `GameLoop` (fixed-step + `dt` clamp), `EventBus`, `Settings`, `RenderManager` (WebGL2 + context-loss handlers + capability check), `AssetManager` (GLB/Meshopt/KTX2 stubs), `DebugTools` (FPS, draw calls, tris, memory).
  - Minimal lit test scene with rotating cube & plane confirming DPR clamping + quality preset switching.
- **Testing & Exit Criteria**:
  - [ ] `npm run build` succeeds with zero TypeScript/lint errors; production bundle excludes `DebugTools`.
  - [ ] Simulated tab-switch (`visibilitychange`) and `WEBGL_lose_context` recover cleanly without NaN physics or console errors.
  - [ ] Telemetry accurately reports draw calls, triangles, and texture count.

### M2 — Player Controller, Rapier Physics & Greybox Gym
- **Est. Duration**: 5–7 days
- **Dependencies**: M1
- **Deliverables**:
  - `@dimforge/rapier3d-compat` WASM async bootstrap + collision layer constants.
  - `InputManager` (Pointer Lock, `pointerlockchange` resilience, remappable action map).
  - `PlayerController` (walk/sprint/crouch/jump, stamina, smooth stair ramp, ceiling uncrouch check, head-bob, Reduced Motion).
  - Greybox test gym (`stairs`, `low crouch tunnel`, `slopes`, `ledge`, `doorway clearances`).
- **Testing & Exit Criteria**:
  - [ ] Zero wall/floor tunneling during rapid sprinting/jumping against corners and stairs.
  - [ ] Uncrouching under low tunnel ceiling stays blocked until clear.
  - [ ] Smooth `60 FPS` on Medium, `30+ FPS` on Low; unit tests verify stamina drain/regen hysteresis and input buffering.

### M3 — Interaction Framework, Inventory MVP, Narrative Core & Save Stub
- **Est. Duration**: 6–8 days
- **Dependencies**: M2
- **Deliverables**:
  - `InteractionSystem` (layer raycast, sticky focus, prompt events, hinged door/sliding drawer archetypes).
  - `InventorySystem` (8-slot + keyring, stacking, item JSON catalog, `F` flashlight toggle).
  - `NarrativeSystem` + `ObjectiveSystem` (story flags, triggers, cancellable sequence runner, subtitles).
  - `SaveManager` (IndexedDB schema v1, save/load snapshot, schema migration stub).
  - Interactive greybox test room proving drawer-gates-loot, locked-door-uses-key, and save/reload restores door + inventory state.
- **Testing & Exit Criteria**:
  - [ ] Vitest unit suite covers Inventory capacity/stacking, Objective DAG progression, Flag predicates, and SaveSnapshot round-trip.
  - [ ] Item inside closed drawer cannot be raycast/collected until drawer opens.
  - [ ] Refreshing browser restores exact player position, flags, looted items, and open doors from IndexedDB.

### M4 — Apartment 4B Vertical Slice (Greybox → Playable Sequence)
- **Est. Duration**: 8–12 days
- **Dependencies**: M3
- **Deliverables**:
  - **Apt 4B** architectural layout (real proportions: bedroom, living, kitchen, bath, balcony, entry) using modular greybox first, swapping in sourced/Blender furniture & clutter.
  - Wake-up camera reveal, balcony sliding door, exterior skyline placeholder vista (strobing lights, smoke, passing helicopter).
  - Crisp **Laptop Broadcast** HTML overlay + Phone alerts + TV breaking-news canvas.
  - Supply pickup flow + gentle front-door readiness check.
- **Testing & Exit Criteria**:
  - [ ] Full Apt 4B loop playable start-to-door in `5–7 minutes` with clear wayfinding and zero dead-ends.
  - [ ] Draw calls and tris within [PERFORMANCE_STRATEGY.md](PERFORMANCE_STRATEGY.md) limits (`≤ 200` Med).
  - [ ] First-time playtester understands sirens → balcony → laptop → supplies without verbal coaching.

### M5 — Building Interior (Corridor, Stairwell, Lobby) & Cell Streaming
- **Est. Duration**: 6–9 days
- **Dependencies**: M4
- **Deliverables**:
  - `SceneManager` cell activation/background preload + disposal tracking.
  - 4th-floor corridor, out-of-order elevator bay, switchback stairwell (smooth physics ramps), ground lobby vestibule.
  - First NPC (**Maya Lin**) with Mixamo-style idle/urgent animation & short narrative beat.
  - Environmental storytelling pass (spilled groceries, maintenance notice, hallway emergency sign).
- **Testing & Exit Criteria**:
  - [ ] Background preload of `cell_bldg_interior` causes zero noticeable gameplay freeze (`< 100 ms`).
  - [ ] Exiting Apt 4B cleanly disposes/unloads non-shared apartment assets when entering lobby vestibule.
  - [ ] Maya animation triggers cleanly once and never blocks stairwell doorway.

### M6 — Alderwood Street Slice, NPCs, Emergency Vehicles & Cliffhanger
- **Est. Duration**: 8–12 days
- **Dependencies**: M5
- **Deliverables**:
  - Bounded `cell_alderwood_street` layout with barricades, stalled vehicles, police cruiser + ambulance with synchronized red/blue strobes, sky/smoke haze, low-poly skyline backdrop.
  - `NPCManager` waypoint/panic FSM with 4–6 bounded civilians + traffic officer.
  - **Directive Scout Craft** model, spline approach, volumetric-style fade beams, streetlight power-cut blackout, title card ending.
- **Testing & Exit Criteria**:
  - [ ] Street looks richly framed with zero visible world drop-offs or invisible wall awkwardness.
  - [ ] Full Prologue playthrough executes seamlessly from Wake-Up to Title Card (`10–15 min`).
  - [ ] Restart Prologue cleanly resets all triggers, lights, NPCs, audio, and story flags.

### M7 — Spatial Audio, Soundscape & Dynamic Tension Pass
- **Est. Duration**: 5–7 days *(can begin in parallel with M5/M6)*
- **Dependencies**: M4
- **Deliverables**:
  - Full `AudioManager` 5-bus mixer + HRTF `PositionalAudio`.
  - Surface-mapped footstep variations, doors/drawers/pickups/flashlight foley, distant sirens, helicopter flyover, fridge hum, TV news loop, radio/broadcast audio.
  - Balcony sliding-door low-pass occlusion sweep (`650 Hz ↔ 18 kHz`).
  - 3-stem dynamic tension music drone + dramatic cliffhanger sub-bass pulse + audio silence cut.
- **Testing & Exit Criteria**:
  - [ ] AudioContext unlocks reliably on Chrome, Edge, Firefox, Safari.
  - [ ] Opening/closing balcony door produces immediately convincing acoustic shift.
  - [ ] Volume sliders independently adjust their respective buses; mute/tab-out behaves cleanly.

### M8 — Art Pass, Baked Lightmaps, Asset Pipeline & Post-FX
- **Est. Duration**: 10–14 days *(highest visual polish leverage)*
- **Dependencies**: M6, M7
- **Deliverables**:
  - Automated `glTF-Transform` script (Meshopt + KTX2 `ETC1S`/`UASTC` + ORM packing check + max-res guard).
  - Blender Cycles GI lightmap baking for `cell_apt_4b` & `cell_bldg_interior` (`uv1`).
  - Unified color palette grading, roughness tuning (wet asphalt puddles, warm wood, frosted glass), particles (dust motes, smoke plumes).
  - Optional single-pass selective Bloom + Vignette + subtle Grain on Medium/High; zero composer overhead on Low.
  - Finalized `/docs/ASSET_CREDITS_LEDGER.md`.
- **Testing & Exit Criteria**:
  - [ ] Initial Apt 4B wire download **`≤ 25 MB`**; total Prologue **`≤ 55 MB`**.
  - [ ] Visual review screenshots pass coherent *stylized semi-realism* bar (no raw untextured greybox or harsh mismatched poly packs).
  - [ ] Low preset disables post-FX cleanly while preserving readable lighting and atmosphere.

### M9 — Menus, HUD Polish, Accessibility, Loading & Error Recovery
- **Est. Duration**: 5–7 days
- **Dependencies**: M8
- **Deliverables**:
  - Production **Main Menu** (subtle live/panning ambient scene backdrop), **Pause Menu**, **End-of-Prologue Screen**, **Credits**.
  - Complete **Settings UI** (Graphics, Audio, Controls, Subtitles, Reduced Motion, Auto-Scale Resolution).
  - Byte-weighted **Loading Screen** with warm-up shader compile pass before fade-in.
  - Clean user-facing error screens for unsupported WebGL2, context loss, or network failure.
- **Testing & Exit Criteria**:
  - [ ] Every Prologue acceptance criterion in [PROLOGUE_FEATURE_SPECIFICATION.md](PROLOGUE_FEATURE_SPECIFICATION.md) passes 100%.
  - [ ] Keyboard navigation works across menus; Pointer Lock transitions never trap cursor or hide UI unexpectedly.
  - [ ] Cold start on simulated `50 Mbps` finishes loading within `≤ 8 s`.

### M10 — Performance Optimization, Cross-Browser QA & Public Release
- **Est. Duration**: 5–8 days
- **Dependencies**: M9
- **Deliverables**:
  - Profile via Chrome DevTools + Spector.js; eliminate GC spikes, redundant material binds, and shader compile hitches.
  - `5×` restart memory leak soak verification.
  - Cross-browser & low-spec hardware pass (integrated GPU laptop test).
  - External playtest with 3–5 fresh players; fix top pacing/UX friction points.
  - Static CDN deployment bundle with Brotli/MIME/cache headers.
- **Testing & Exit Criteria**:
  - [ ] Zero critical/high bugs; all [PERFORMANCE_STRATEGY.md](PERFORMANCE_STRATEGY.md) hard gates satisfied.
  - [ ] Live hosted URL playable zero-install in incognito browser session.

**Estimated Total Prologue Schedule**: ~`8–12 weeks` focused solo production *(excluding extended custom modeling/voice-over delays)*.

---

## 3. Post-Prologue Roadmap (Episode 1: Chapters 2–6) `[FULL]`

Only initiated *after* Prologue public release validation & player feedback:
1. **P1 — Chapter 2 (The Evacuation)**: Semi-open avenue, pharmacy side-quest, Marcus Hale, radio contradictions, multi-ship horizon reveal.
2. **P2 — Chapter 3 (First Contact)**: NavMesh (`recast-navigation-js`/`three-pathfinding`), Observer Drone & Stalker AI, stealth/hiding/distraction throws, health/medkits, orbital pod impacts.
3. **P3 — Chapter 4 (The Discovery)**: Metro Line 3 & floodway cavern, battery drainage loop, custom **Vael** rig & Remnant pod, **Symbiotic Graft** sequence.
4. **P4 — Chapter 5 (The Transformation)**: `AbilitySystem` (Perception, Telekinesis, Energy Pulse, Energy Shield), Hunter-Seeker bio-signature tracking, railyard/substation puzzle design.
5. **P5 — Chapter 6 (The Truth)**: E-15 perimeter, Freight Elevator descent, **Vault 15** boss/encounter climax, 3 ending choices + Episode 2 cliffhanger, 3 manual save slots.
6. **P6 — Episode 1 Polish & Release**: Full-game balance, accessibility audit, trailer capture, optional localization.
