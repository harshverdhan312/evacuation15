# EVACUATION 15 — Gameplay Systems Design

> **Status**: Phase 0 — Detailed Systems Specification  
> **Version**: 1.0.0  
> **Scope Tags**: `[MVP]` = Prologue | `[FULL]` = Chapters 2–6  

Every system lists its **purpose, tuning parameters, edge cases, state flow, and dependencies**.

---

## 1. Player Systems (`PlayerController`)

### 1.1 First-Person Camera & Feel `[MVP]`
- **Capsule Dimensions**: Standing height `1.78 m`, radius `0.32 m`, eye height `1.62 m`. Crouched height `1.08 m`, eye height `0.96 m`.
- **Smooth Crouch Transition**: Eye height & collider interpolate over `0.22 s` (ease-out). Uncrouch blocked if Rapier ceiling shapecast hits within `0.72 m` above crouched capsule top (prevents head clipping through desks/ducts).
- **FOV**: Default `72°` vertical? *(No—vertical FOV `62°–68°` ≈ `90°–98°` horizontal at 16:9; default vertical FOV `65°`, configurable `55°–80°`).* Sprint adds subtle `+4°` dynamic FOV shift (disabled if *Reduced Motion* is on).
- **Look Controls**: Pitch clamped to `[-82°, +82°]`. Zero mouse acceleration/smoothing by default (crisp PC feel).
- **Camera Effects**:
  - Subtle figure-eight head-bob synced to footstep phase (configurable `0%–100%`, default `60%`, `0%` under Reduced Motion).
  - Landing dip scaled by vertical impact speed (`max -0.14 m`).
  - Wake-up vignette/eyelid blink & gentle tilt during Ch 1 intro sequence (temporary camera rig offset—releases full control smoothly).
  - Light breathing sway when stamina `< 25%` or during Ch 3–6 dread states.
  - `[FULL]` Subtle hit punch + crimson radial pulse on damage; brief harmonic lens ripple when Alien Perception activates.

### 1.2 Movement, Gravity & Physics `[MVP]`
| Parameter | Default Value | Notes |
| :--- | :--- | :--- |
| Walk speed | `3.1 m/s` | Grounded civilian pace |
| Sprint speed | `5.3 m/s` | Requires stamina > `15%` to start after exhaustion |
| Crouch speed | `1.55 m/s` | Low footstep radius/volume |
| Backward / strafe modifier | `0.85×` / `0.95×` | Natural weight |
| Acceleration / Deceleration | `18 m/s²` / `22 m/s²` | Snappy yet weighted |
| Air control | `0.30×` | Slight steering; no bunny-hop exploits |
| Jump height | `0.95 m` | Coyote time `0.12 s`, jump buffer `0.10 s` |
| Gravity | `-20.0 m/s²` | Tighter than `-9.81` to avoid floaty browser feel |
| Auto-step height (stairs) | `0.32 m` | Handled by Rapier `KinematicCharacterController` + smooth ramp collider for staircases |
| Max walkable slope | `42°` | Prevents sliding up vertical props |

*Staircase Design Rule*: Visual steps are detailed geometry; physics uses smooth invisible ramp colliders (`≤ 35°`) so movement never jitters vertically.

### 1.3 Stamina & Health `[MVP / FULL]`
- **Stamina (`[MVP]`)**: `0–100`. Drains `16/s` while sprinting, `10` flat cost per jump. Regenerates `18/s` after `0.8 s` delay while walking/idle, `24/s` while crouching. Reaching `0` forces walk until stamina recovers to `20%` (prevents stutter-sprint). Audible soft heavy breathing below `25%`.
- **Health (`[MVP]` data field / `[FULL]` active threat)**: `0–100`. No fall damage from normal steps; scaled fall damage only for drops `> 4.5 m` in `[FULL]`. Restored by bandages (`+35 HP`) and medkits (`+80 HP`). No passive auto-regen to full in Ch 3–6 (light recovery up to `25 HP` floor prevents frustrating permanent soft-lock).

### 1.4 Footstep Audio & Surface Detection `[MVP]`
Each floor collider carries a `surfaceType` metadata tag (`wood`, `tile`, `carpet`, `concrete`, `metal_grate`, `asphalt`, `water`). Every footstep cycle fires `audio:footstep` with `{ surfaceType, intensity, isCrouched, position }`, playing pitch/gain-randomized variants (3–4 samples per surface, never repeating the same clip twice in a row).

- **Dependencies**: `PhysicsWorld`, `InputManager`, `Settings`, `EventBus`.

---

## 2. Interaction Systems (`InteractionSystem`)

### 2.1 Detection & Prompt Rules `[MVP]`
- Raycast forward from camera center (`max 2.4 m`, `INTERACTABLE` collision layer).
- **Sticky Focus**: Small `0.08 s` hysteresis avoids prompt flicker on thin edges/handles.
- **Prompt Pill**: Displays icon/key glyph (`[E]`) + concise verb-noun (`Open Drawer`, `Take Flashlight`, `Inspect Note`, `Read Laptop`, `Locked — Needs Key`).
- **Two Interaction Modes**:
  1. **Instant**: Picks up items, toggles light switches/TV, pushes doors open, uses keypad.
  2. **Focused View** *(Laptop, Phone, TV Close-up, Note Inspection)*: Softly lerps camera (or dims screen into crisp HTML/CSS overlay while unlocking pointer), lets player read/scroll cleanly, exits via `Esc` / `E` / `Right-Click`.

### 2.2 Supported Interactable Archetypes

| Archetype | Behavior | Scope |
| :--- | :--- | :---: |
| **Doors** | Hinged pivot (`0° → 92°` eased `0.55 s`) or sliding balcony door; supports `locked`, `requiresItemId`, `oneWay`, `ajar`, and subtle handle-jiggle feedback when locked. Audio cue synced to start/latch. | `[MVP]` |
| **Drawers & Cupboards** | Local-axis linear slide (`0.38 m`) or dual-hinge swing; child loot items automatically enable their `INTERACTABLE` raycast collider *only when open* (prevents grabbing through wood!). | `[MVP]` |
| **Computers & Laptops** | Dedicated high-legibility HTML overlay mirroring the in-world emissive screen (emergency broadcast, video/text transcript, glitch effect, email inbox). | `[MVP]` |
| **Mobile Phone** | Toggleable quick-view or nightstand pickup; displays emergency push alerts, unread family/Maya texts, and (in Ch 2+) battery/signal bars. | `[MVP]` |
| **Televisions** | Toggle power/mute; loops stylized static/breaking-news canvas frame texture with soft spatial broadcast audio. | `[MVP]` |
| **Collectible Items** | Plays pickup chime, subtle scale/lerp-toward-camera snap (`0.15 s`), inserts into `InventorySystem`, persists looted state in `entityStates`. | `[MVP]` |
| **Environmental Switches / Props** | Light switches, blinds, faucet, intercom buzzers, circuit breakers (`[FULL]`), distraction cans/bottles (`[FULL]`). | `[MVP/FULL]` |
| **Interactive NPCs** | Trigger dialogue beat (`[MVP]` brief neighbor exchange), branching choices (`[FULL]`). | `[MVP/FULL]` |

- **Edge Case — Door Clipping**: Hinged doors pause/push away cleanly if player capsule overlaps swing arc; never launch player out of the world.
- **Dependencies**: `PhysicsWorld`, `InputManager`, `EntityManager`, `InventorySystem`, `NarrativeSystem`, `EventBus`.

---

## 3. Inventory Systems (`InventorySystem`)

### 3.1 Structure & Capacity `[MVP]`
- **Slot-Based Backpack**: `8` slots in Prologue (no Tetris rotation micromanagement); expandable to `12` in Ch 2.
- **Dedicated Keyring / Quest Pocket**: Essential progression items (e.g., *Apt Keys*, *Building Fob*, *Transit Map*, *Phone*) do **not** block survival supply slots—eliminating inventory soft-locks.
- **Stack Rules**: Batteries stack up to `4`; water/gauze stack up to `3`; unique equipment/quest items are `1` per slot.

### 3.2 Item Categories
| Category | Prologue `[MVP]` Examples | Full Game `[FULL]` Additions |
| :--- | :--- | :--- |
| **Equipment** | Flashlight (`F`), Smartphone | Utility Backpack (+4 slots), Radio Scanner |
| **Consumables** | Bottled Water, AA/Lithium Battery, First-Aid Gauze | Trauma Medkit, Flare/Glowstick |
| **Quest Items** | Apt/Stairwell Keys, Wallet/ID Card, Folded Evac Map | Metro Service Keycard, Directorate Pass, Vault Core Key |
| **Collectibles / Lore** | Draft Blueprint Note, Neighbor Note | Remnant Resonance Shards, Audio Logs |

### 3.3 Item Inspection `[MVP]`
Selecting an item in the Inventory UI displays:
- Crisp title, category tag, weightless concise description, quantity, and **Inspect** toggle (rotates a lightweight 3D preview *or* high-res rendered icon/document card—prefer crisp document HTML overlay for notes/maps and optional dedicated offscreen Three.js viewer only when memory allows; **document cards + high-res icon renders suffice for Prologue MVP** to keep VRAM low!).

### 3.4 Flashlight Mechanic `[MVP / FULL]`
- Attached as a damped spot light trailing the camera slightly (`0.12 m` right, `-0.10 m` down) for believable hand-held parallax.
- **Battery**: Infinite/100% cosmetic in Prologue daylight-interior exploration so players aren't punished; drains slowly (`~3–4 min` continuous use per battery) in dark Ch 3–4 tunnels `[FULL]`.
- Toggle emits crisp click audio and subtle AI detection boost in Ch 3–5 stealth `[FULL]`.

- **Dependencies**: Item JSON catalog, `EventBus`, `SaveManager` (snapshot serialization).

---

## 4. Narrative Systems (`NarrativeSystem` & `ObjectiveSystem`)

### 4.1 Core Primitives
1. **Story Flags** (`Map<string, boolean | number | string>`): Single flat key-value store (e.g., `prologue.woke_up`, `prologue.balcony_seen`, `prologue.broadcast_watched`, `prologue.supplies_ready`, `ch2.helped_maya`).
2. **Objectives & Sub-Objectives (`ObjectiveSystem`)**:
   - Defined in JSON with `id`, `titleKey`, `descriptionKey`, `prerequisiteFlag`, `completionFlag`, optional `subObjectives[]`.
   - At most **1 primary objective** and **2–3 concise sub-objectives** active at a time.
3. **Narrative Triggers**: Box/sphere Rapier sensor volumes (`TRIGGER` layer) firing `onEnterOnce` or `onEnter`. Examples: approaching balcony window triggers helicopter flyover + siren swell; stepping onto lobby mat triggers spacecraft cliffhanger timeline.
4. **Scripted Sequence Runner**: Lightweight async/abortable timeline step system (`wait(sec)`, `playAudio(id)`, `setFlag(k,v)`, `triggerAnim(entityId, clip)`, `fadeScreen(to, dur)`, `cameraLookHint(target, dur)`, `showSubtitle(key, dur)`). Supports clean cancellation on pause/unload/restart.
5. **Dialogue & Subtitles**: Non-blocking bottom-center subtitles with speaker name and subtle background pill. Branching dialogue choices (`[FULL]`) display 2–3 concise options with prerequisite flag/item checks (`[Requires Medkit]`).
6. **Checkpoints & Save/Load**:
   - `[MVP]` Automatic checkpoint written to IndexedDB whenever major Prologue phases flip (`apt_start` → `broadcast_done` → `corridor_enter` → `street_exit`). Manual *Continue* and *Restart Chapter* from menu.
   - `[FULL]` 3 manual save slots + rolling autosave + cross-chapter flag carry-over.

- **Dependencies**: `EntityManager`, `InventorySystem` (read predicates), `ObjectiveSystem`, `AudioManager`, `SaveManager`, `EventBus`.

---

## 5. NPC Systems (`NPCManager`)

### 5.1 Civilian & Evacuation Behavior `[MVP / FULL]`
- **Lightweight Finite State Machine (FSM)**:
  - `IDLE_ALERT` (checking phone, looking skyward, shielding ears).
  - `WAIT_CUE` (Maya waiting by Apt 4A doorway until player enters radius).
  - `MOVE_WAYPOINT` (moving along sidewalk/corridor spline nodes toward barricades).
  - `PANIC_FLEE` (accelerated jog away from loud pulse/spacecraft cue, simple separation force from other NPCs and player).
- **Navigation**:
  - `[MVP]` Hand-authored **Waypoint Graph** + lightweight local obstacle avoidance (`≤ 8` NPCs total). Zero heavy runtime NavMesh overhead in Prologue.
  - `[FULL]` Pre-baked NavMesh (`three-pathfinding` or `recast-navigation-js`) for multi-room chase/search spaces.
- **Contextual Reactions `[MVP]`**: Street civilians turn gaze slightly toward the player when passing within `3 m`, gasp/look up synchronously toward the sky vector during the cliffhanger spacecraft arrival.

### 5.2 Hostile Extraterrestrial AI `[FULL]`
| State | Trigger | Behavior |
| :--- | :--- | :--- |
| **`PATROL`** | Default | Follows NavMesh loop; sweeps optical scanner cone (`~55°` FOV, `16 m` day / `10 m` dark, shorter if crouched/flashlight off). |
| **`SUSPICIOUS`** | Brief LOS, thrown distraction, running footstep within noise radius, nearby light | Pauses, shifts tone to amber, rotates toward stimulus, moves to last known point. |
| **`SEARCH`** | Arrived at stimulus with no visual | Scans left/right for `6–10 s`, checks nearby flanks, slowly decays suspicion. |
| **`CHASE`** | Confirmed LOS or close bio-signature spike | High-pitched harmonic alert, sprints/hover-lunges directly toward player; triggers tension music spike. |
| **`STUNNED`** | Hit by `Energy Pulse` | `2.5–3.5 s` stagger with sparks/distortion; lets player flee or bypass. |

- **Fairness Rules**: Enemies have a short **detection fill meter** (`0.6–1.2 s` depending on distance/crouch) instead of instant unfair 1-frame aggro. Hearing uses exact raycast occlusion reduction through closed doors/walls.
- **Dependencies**: `PhysicsWorld` (LOS & hearing raycasts), `EntityManager`, `AudioManager`, `PlayerController`, `EventBus`.

---

## 6. Alien Ability Systems (`AbilitySystem`) `[FULL — Ch 4–6 Only]`

> **Prologue Boundary**: Only an empty typed interface stub is present during Milestones 1–10. Zero alien ability code/assets ship in the Prologue build.

### 6.1 Graft Energy Economy
- **Pool**: `100` Harmonic Energy (shown diegetically via subtle forearm/reticle arc when non-full).
- **Regeneration**: Slow passive regen (`6/s`) after `2.5 s` idle cooldown, ensuring player is never permanently stuck on a puzzle. Instant top-up via **Remnant Capacitors** scattered near set pieces.
- **Heat / Bio-Signature Trade-Off**: Every heavy ability use raises a hidden/diegetic *Exposure* ping that briefly narrows Hunter-Seeker search radii in Ch 5.

### 6.2 Ability Matrix

| Ability | Unlock | Input | Cost | Mechanics & Environmental Use |
| :--- | :--- | :--- | :---: | :--- |
| **Alien Perception** | Ch 4 end / Ch 5 start | `Q` (toggle) | `5/s` | Shifts world grading toward slate-indigo with glowing **jade/amber** overlays: live power cables behind walls, Remnant glyphs, hidden caches, enemy LOS arcs & weak points. |
| **Telekinesis** | Ch 5 Act 1 | `RMB` hold / `LMB` launch | `12` grab + `4/s` hold + `15` throw | Pulls/levitates designated metallic/debris `DYNAMIC_PROP` bodies (`≤ 80 kg` in-world proxy); opens jammed grates, bridges switches with power cores, hurls crates as distractions or staggers. |
| **Energy Pulse** | Ch 5 Act 2 | `R` | `30` flat | `7 m` directional shockwave (`45°` cone); knocks back Stalker units, briefly interrupts Observer Drones, cracks fractured conduits/barriers. Cooldown `2.5 s`. |
| **Energy Shield** | Ch 5 Act 3 | `V` / `MMB` hold | `15/s` + `18` per blocked hit | Forward translucent hexagonal-organic shimmer blocking frontal projectiles/debris/shockwaves; leaves rear/flanks exposed. |

---

## 7. World Systems (`SceneManager` & Environment)

- **Modular Kit Architecture**: Reusable wall/floor/door/window/facade segments sharing trimmed atlases to keep draw calls low and instancing effective.
- **Dynamic Lighting Strategy**: Baked lightmaps carry 85%+ of mood; real-time dynamic lights strictly limited to sun/key directional shadow, strobing police light pairs (fake emissive + point light on Med/High *or* pure shader/blob projection on Low!), flickering corridor fluorescent, and flashlight.
- **Emergency Vehicle Lights `[MVP]`**: Red/blue dual-phase alternating emissive material + subtle wall-wash projection decal/spot (zero extra shadow casters!).
- **Particles & Atmosphere `[MVP]`**: Lightweight billboard/instanced systems only: distant smoke column sprites, floating sunlit apartment dust motes, drifting city haze particles, optional sparks (`[FULL]`).
- **Scripted Spacecraft `[MVP]`**: Animated spline flight path + bank/roll easing, cloud-parting fade shader, volumetric-style fake beam cones (additive depth-faded meshes—no expensive raymarched volumetrics!), paired with synchronized low-frequency audio pulse and streetlight power-cut event.
- **Destructible / Reactive Props**: Keep selective (`[FULL]` cracked glass/conduits swapped via pre-fractured state + particle burst—avoid real-time Voronoi fracturing in browser).

---

## 8. Audio Systems (`AudioManager`)

### 8.1 Bus Architecture
```
[Master Gain]
   ├── music       (Cinematic drones, dynamic tension stems)
   ├── ambience    (City hum, sirens, wind, corridor fluorescent buzz, distant choppers)
   ├── sfx         (Footsteps, doors, drawers, pickups, physics bumps, alien clicks)
   ├── voice       (Broadcast anchor, radio static chatter, NPC lines)
   └── ui          (Subtle menu ticks, inventory rustle, objective chime)
```
User sliders expose: `Master`, `Music`, `Ambience`, `SFX`, `Voice` (UI follows SFX).

### 8.2 Spatialization & Tension Layering
- **HRTF `PositionalAudio`** for sirens outside balcony, apartment fridge hum, muted TV, Maya's doorway knock, helicopter overhead flyover, pulsing Remnant pod (`[FULL]`).
- **Low-Pass Occlusion (Lightweight)**: Balcony sliding door *closed* applies `BiquadFilterNode` (`~650 Hz` cutoff) to exterior city ambience bus; opening the door smoothly sweeps cutoff up to `18,000 Hz` over `0.45 s`—massive cinematic payoff for almost zero CPU cost!
- **Dynamic Tension Parameter (`0.0 → 1.0`)**: Crossfades 3 looped stem layers (*Calm/Eerie* → *Uneasy Pulse* → *Urgent Drone*). Driven in Prologue by narrative beats (wake-up `0.15` → balcony `0.45` → broadcast `0.60` → cliffhanger `1.0`); driven in Ch 3–6 by AI suspicion/chase states.
- **Radio / Intercom Filter**: Optional band-pass (`350–3,200 Hz`) + soft pink-noise crackle bus for phone calls and degraded Ch 2–5 broadcasts.
- **Browser Autoplay Gate**: AudioContext created on boot in suspended state and unlocked reliably on the very first click/keypress ("Start Prologue" / "Click to Enter").

---

## 9. System Dependency Matrix

| System | Depends On | Emits Events For |
| :--- | :--- | :--- |
| `PlayerController` | `PhysicsWorld`, `InputManager`, `Settings` | `AudioManager`, `UI`, `NarrativeSystem` |
| `InteractionSystem` | `PhysicsWorld`, `InputManager`, `EntityManager` | `UI`, `InventorySystem`, `NarrativeSystem`, `AudioManager` |
| `InventorySystem` | Item JSON | `UI`, `NarrativeSystem`, `SaveManager`, `AudioManager` |
| `NarrativeSystem` | `InventorySystem`, `ObjectiveSystem` | `UI`, `AudioManager`, `SceneManager`, `SaveManager` |
| `NPCManager` | `PhysicsWorld`, `EntityManager` | `AudioManager`, `NarrativeSystem`, `PlayerController` |
| `AbilitySystem` `[FULL]` | `PhysicsWorld`, `InputManager`, `PlayerController` | `AudioManager`, `NPCManager`, `UI`, `RenderManager` |
| `SaveManager` | `Settings` (plain snapshots) | `UI`, `GameCore` |
