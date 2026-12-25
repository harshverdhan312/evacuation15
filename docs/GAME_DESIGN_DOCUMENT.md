# EVACUATION 15 — Game Design Document

> **Status**: Phase 0 — Pre-Production Design Specification (Working Title)  
> **Version**: 1.0.0  
> **Platform**: Desktop Web Browsers (WebGL2, Zero-Install)  
> **Scope Tags**: `[MVP]` = Included in 10–15 min Playable Prologue | `[FULL]` = Chapters 2–6 & Post-Prologue Expansion  

---

## 1. High Concept & Vision

**EVACUATION 15** is an independent, single-player, first-person 3D sci-fi survival adventure delivered directly in desktop web browsers. Players step into the shoes of an ordinary civilian waking at 10:00 AM to sirens outside a modern apartment. What begins as an urgent, grounded escape toward **Evacuation Zone E-15** (15 km outside the city) escalates into an alien invasion, subterranean discovery, biological transformation, and a layered mystery surrounding opposing extraterrestrial factions and the true purpose of E-15.

### 1.1 Vision Statement
Deliver a commercially presentable, cinematic, slow-burn sci-fi thriller that proves browser-native 3D games can achieve cohesive atmosphere, tactile first-person interaction, disciplined pacing, and credible performance on everyday laptops without dedicated GPUs.

### 1.2 Core Pillars

| Pillar | Definition | Practical Design Rule |
| :--- | :--- | :--- |
| **1. Grounded Vulnerability** | The player is an ordinary civilian, never a soldier or superhero at the start. | No guns, no combat roll, no tactical HUD in Chapter 1. Movement feels human (weight, breath, limited stamina). Even late-game powers carry energy cost and risk. |
| **2. Atmospheric Immersion** | Tension comes from lighting, sound, environmental storytelling, and anticipation—not jump-scare spam. | Prioritize silhouette, spatial audio (sirens, helicopters, muffled neighbors), diegetic displays (laptop, phone, TV), and controlled camera motion. |
| **3. Tactile Interaction** | Every believable household and world object reinforces presence. | Opening drawers, picking up keys/batteries, closing blinds, reading the laptop broadcast, inspecting physical clues—all share one consistent, snappy interaction grammar. |
| **4. Earned Escalation** | Each chapter shifts genre texture cleanly: domestic dread → civic panic → stealth survival → underground mystery → empowered adaptation → conspiratorial climax. | Introduce at most one major new mechanic pillar per chapter; let players experience the stakes before unlocking tools to counter them. |
| **5. Browser-First Discipline** | Every design idea must survive real consumer laptop constraints. | Semi-open chapter cells, baked lighting, strict draw-call/VRAM budgets, zero-install instant loading, and progressive background asset streaming. |

### 1.3 Target Audience & Player Fantasy
- **Audience**: Fans of narrative first-person adventures and atmospheric survival thrillers (*Firewatch*, *Half-Life 2* opening sequence, *Alien: Isolation*, *Control*, *Inside*, *Portal*, *Observation*) who value mood, mystery, and polish over twitch shooting or massive open-world checklists.
- **Session Profile**:
  - **Initial Release (Prologue)**: 10–15 minutes, complete self-contained narrative arc with a strong cliffhanger.
  - **Full Episode 1 (Chapters 1–6)**: ~2.5–3.5 hours total, segmented into 20–35 minute chapter sessions with frequent checkpoints.
- **Tone**: Urgent, uncanny, intimate, cinematic. Panic happens *outside* the glass before it reaches the player.

### 1.4 Product Profile

| Attribute | Specification |
| :--- | :--- |
| Working Title | EVACUATION 15 |
| Genre | Sci-Fi / Survival / Action / Mystery / Narrative Adventure |
| Perspective | First-person 3D (physicalized hands/flashlight/graft silhouette only where justified) |
| Mode | Single-player only |
| World Structure | Chapter-based, semi-open hub/corridor environments (no continuous 15 km open map) |
| Visual Style | Atmospheric, cinematic, stylized semi-realism |
| Input | Keyboard + Mouse (Pointer Lock); configurable sensitivity, invert Y, remappable core keys |
| Business Model | Free-to-play initial release (no ads interrupting gameplay, no microtransactions in Prologue) |
| Accounts / Backend | None required for initial release; 100% client-side IndexedDB persistence |
| Accessibility Baseline | Subtitles with speaker labels, toggle/hold crouch & sprint, reduced head-bob/camera shake, FOV slider, audio mix sliders |

---

## 2. Core Gameplay Loops

### 2.1 Macro Loop (Full Game)
```
Observe & Assess  →  Prepare & Scavenge  →  Navigate Blocked Space
       ↑                                            ↓
Story Revelation  ←  Adapt (Stealth / Abilities)  ←  Encounter Crisis
```

### 2.2 Micro Loop — Early Game (Chapters 1–3) `[MVP for Ch 1]`
1. **Listen / Spot Cue**: Siren pitch shift, blinking prompt, phone vibration, muffled yell behind a door, helicopter shadow.
2. **Explore & Inspect**: Check rooms, drawers, laptops, signage, and blocked exits for context and essential items.
3. **Collect & Prioritize**: Fit supplies into limited backpack slots (flashlight, batteries, keycard, water/medkit, transit map).
4. **Commit & Advance**: Unlock exit, choose safe path or side interaction, trigger scripted environmental transition.

### 2.3 Micro Loop — Late Game (Chapters 4–6) `[FULL]`
1. **Scan (`Alien Perception`)**: Read energy trails, hidden conduits, patrol cones, and biological weaknesses.
2. **Plan Approach**: Bypass, manipulate physics (`Telekinesis`), stun/push (`Energy Pulse`), or weather exposure (`Energy Shield`).
3. **Execute Under Budget**: Manage limited Graft energy and regenerating/risk-based exposure (invader tracking spikes when powers fire).
4. **Discover & Decode**: Uncover Remnant logs, Directorate 9 caches, and vault architecture to drive story choices.

### 2.4 Risk–Reward & Failure Philosophy
- **No Early Frustration Death `[MVP]`**: The Prologue has zero combat death states; tension is purely environmental, temporal (soft audio/lighting urgency without an unfair fail timer), and cinematic.
- **Checkpoint Recovery `[FULL]`**: In Chapters 3–6, hostile encounters kill in 2–3 hits (fragile civilian) unless mitigated by stealth or Energy Shield. Checkpoints are placed immediately before major threat beats so reloads occur within < 2 seconds without losing exploration progress.
- **Power Use Attracts Attention `[FULL]`**: Starting Chapter 5, high-energy alien abilities emit a bio-signature pulse. Aggressive power usage speeds up puzzles/combat but draws Directive hunter units closer—tying mechanics directly to the narrative premise that the invaders are searching for the protagonist.

---

## 3. Player Fantasy Progression & Chapter Arc

| Chapter | Title | Core Player State | Signature Mechanics Introduced | Scope |
| :---: | :--- | :--- | :--- | :---: |
| **1** | **The Awakening** | Disoriented civilian | Movement, look, contextual interact, drawers/doors, diegetic laptop/phone/TV, basic inventory, flashlight, scripted vista & cliffhanger | `[MVP]` *(Prologue)* + extended transition |
| **2** | **The Evacuation** | Stranded commuter | Semi-open street navigation, branching detours, NPC conversation choices, environmental locks/barricades, first clear spacecraft sighting | `[FULL]` |
| **3** | **First Contact** | Hunted survivor | Crouch-stealth, line-of-sight hiding (vehicles/alcoves), distraction throws, stamina panic pacing, health/bandages/medkits | `[FULL]` |
| **4** | **The Discovery** | Reluctant witness | Underground darkness/battery management, Remnant tech inspection, injured alien encounter, **Symbiotic Graft integration** | `[FULL]` |
| **5** | **The Transformation** | Marked carrier | Alien Perception, Telekinesis, Energy Pulse, Energy Shield, ability energy gauge, environmental puzzles, hunter-seeker evasion/combat, hidden caches | `[FULL]` |
| **6** | **The Truth** | Catalyst | Full ability synthesis, E-15 facility infiltration, faction climax choice, Episode 2 cliffhanger | `[FULL]` |

*Detailed narrative beats live in [NARRATIVE_AND_WORLD_DESIGN.md](NARRATIVE_AND_WORLD_DESIGN.md); spatial layouts live in [LEVEL_DESIGN_DOCUMENT.md](LEVEL_DESIGN_DOCUMENT.md).*

---

## 4. Controls & Input Design

Default bindings follow universal desktop first-person conventions so players feel oriented within 3 seconds.

| Action | Primary Key / Input | Secondary / Notes | Scope |
| :--- | :--- | :--- | :---: |
| Move | `W` `A` `S` `D` | Arrow keys fallback | `[MVP]` |
| Look | Mouse (Pointer Lock) | Configurable sensitivity & Y-invert | `[MVP]` |
| Sprint | `Shift` (Hold/Toggle option) | Consumes stamina | `[MVP]` |
| Crouch | `C` or `Ctrl` (Toggle default) | Reduces height, footstep noise | `[MVP]` |
| Jump | `Space` | Low civilian hop; coyote time 0.12 s | `[MVP]` |
| Interact / Pick Up / Use | `E` | Left-click alternate only when focused prompt active | `[MVP]` |
| Inventory | `Tab` or `I` | Unlocks pointer, pauses or slows sim (configurable; default soft-pause) | `[MVP]` |
| Flashlight | `F` | Toggle; requires flashlight item in inventory | `[MVP]` |
| Pause Menu | `Esc` | Handles browser Pointer Lock exit cleanly without soft-locking | `[MVP]` |
| Dialogue Choice Select | `1` / `2` / `3` or Mouse | Unlocks pointer during branching choice if needed | `[FULL]` |
| Alien Perception | `Q` | Toggle vision mode; drains energy slowly | `[FULL]` |
| Telekinesis | `Right-Click` (Hold) | Pull/hold/release physics objects; `Left-Click` launches | `[FULL]` |
| Energy Pulse | `R` (or `Left-Click` in combat mode) | Short-range knockback/disrupt wave | `[FULL]` |
| Energy Shield | `V` or `Middle-Click` | Brief directional deflection barrier | `[FULL]` |
| Quick Heal / Consumable | `H` | Uses best available bandage/medkit | `[FULL]` |

> **Browser Pointer Lock UX Note**: In desktop browsers, pressing `Esc` exits Pointer Lock *before* or *alongside* dispatching keydown events. The input manager listens to `pointerlockchange` as the authoritative source for opening the Pause Menu, and displays a sleek one-click "Click to Resume" overlay when returning from alt-tab or browser UI interruption.

---

## 5. Progression, Economy & Replayability

### 5.1 Survival Resources (No Bloated RPG Grinding)
There are **no XP bars, skill trees, crafting benches, or currency shops**.
- **Backpack Capacity `[MVP]`**: Fixed grid/slot budget (8 slots in Prologue, expandable to 12 via a utility backpack in Chapter 2). Quest items either occupy marked lightweight slots or a dedicated key-ring pocket so players are never soft-locked out of critical progression.
- **Consumables `[MVP/FULL]`**:
  - *Bottled Water / Ration* (`[MVP]` collectible + optional stamina boost in `[FULL]`).
  - *AAA / Lithium Batteries* (`[MVP]` collectible; powers flashlight drainage starting Ch 2–4).
  - *First-Aid Gauze / Medkit* (`[MVP]` collectible; restores health starting Ch 3).
- **Equipment `[MVP]`**: Flashlight, Phone (diegetic notifications/messages/compass), Utility Backpack, Access Keycards.

### 5.2 Alien Ability Progression `[FULL]`
Unlocked linearly through story resonance nodes in Chapters 4–5 (zero arbitrary grinding):
1. **Alien Perception** (Ch 4 end / Ch 5 start) — Read electrical flows, footprints, threats, hidden alcoves.
2. **Telekinesis** (Ch 5 Act 1) — Move debris, bridge gaps, redirect power cells, throw props as distractions.
3. **Energy Pulse** (Ch 5 Act 2) — Interrupt Directive drones, shatter cracked conduits, clear organic barriers.
4. **Energy Shield** (Ch 5 Act 3) — Absorb projectile bursts and shockwaves during high-stakes encounters.

Optional **Remnant Resonance Shards** hidden off main paths grant modest efficiency upgrades (e.g., −15% energy cost, longer Perception range) to reward exploration without making hidden items mandatory.

### 5.3 Meaningful Narrative Choices `[FULL]`
Choices change dialogue tone, resource availability, survivor trust flags, and Chapter 6 ending nuances—never requiring expensive duplicate level builds:
- Whether to share a medkit or water with **Maya Lin** (Ch 1 extended / Ch 2) or keep it.
- Warning a trapped maintenance crew vs. silently slipping past a patrol (Ch 3).
- How openly the player trusts **Vael**'s warning about E-15 (Ch 4–5).
- Climax decision in the Relay Vault (Ch 6): **Seal**, **Broadcast**, or **Siphon/Override**.

---

## 6. UI/UX & Diegetic Design Philosophy

- **Minimalist Diegetic HUD `[MVP]`**:
  - Idle exploration: clean screen with only a tiny subtle center reticle dot (`4 px`, fades to `30%` opacity when no interactable is near).
  - Contextual prompt appears *only* within raycast range (`2.4 m`): small frosted dark pill showing `[E] Open Drawer`, `[E] Read Laptop`, etc.
  - **No permanent mini-map, no quest log wall, no ammo counter, no floating giant 3D arrows.**
  - Objectives appear briefly as a clean top-left toast (`CURRENT OBJECTIVE: Check the balcony`) and can be recalled on `Tab` / Inventory overlay.
  - Stamina bar fades in near bottom-center only when below `100%`; health vignette/indicator only when damaged (`[FULL]`).
- **Diegetic Information Delivery**:
  - Apartment TV muted weather/breaking-news loop.
  - Laptop renders a crisp in-world HTML/CSS-style canvas texture or sleek screen overlay when focused so text is razor sharp at any resolution.
  - Mobile phone displays incoming civil-defense push alerts and missed texts from family/coworkers.
- **Visual Language**: Modern civil-defense amber (`#E89D3C`), slate-charcoal glass (`rgba(14,18,24,0.78)`), muted cyan highlights (`#5CC2D8`) reserved later for Remnant/Graft UI—visually mirroring the protagonist's transformation from human survival to alien integration.

---

## 7. MVP vs. Full Game Boundary

| Feature Area | Prologue `[MVP]` (10–15 min) | Full Game `[FULL]` (Ch 2–6) |
| :--- | :--- | :--- |
| Environments | Apt 4B (bedroom, living, kitchen, bath optional locked/tiny, balcony), 4th-floor corridor, stairwell, lobby exit, 1 bounded block of Alderwood Ave | Outer city avenues, overpass, alleys/garage, metro tunnels, substation, E-15 Relay Vault |
| Narrative Sequence | Wake-up, sirens, balcony panic vista, laptop broadcast, supplies, neighbor beat, exit, scripted alien spacecraft cliffhanger | Full 6-chapter arc, branching flags, radio drama, endings |
| Inventory | 8-slot backpack, collect/inspect/equip flashlight, quest items (keys, wallet/ID, phone) + consumables | Full consumption effects, keycard hierarchy, Remnant shards, audio logs |
| NPCs | 1 interior neighbor + 4–6 bounded street civilians + emergency vehicle responders (scripted/simple patrol) | Dynamic crowd clusters, dialogue trees, hostile Directive patrols & hunter-seekers |
| Combat & Abilities | **None** | Stealth, distractions, Telekinesis, Alien Perception, Energy Pulse, Energy Shield |
| Persistence | Settings + auto-checkpoint per Prologue phase + basic manual Continue | 3 manual save slots + autosave ring + persistent cross-chapter flags |
| Accounts / Multiplayer | **None** | Single-player (optional cloud save only if ever requested later) |

---

## 8. Locked Design Decisions (Approved — Audience-First Direction)

1. **Protagonist Identity**: **Daniel "Dan" Mercer** (age 29, municipal drafting & utility technician) — grounded internal monologue via restrained subtitles only so player immersion stays intimate without over-scripting or heavy VO costs.
2. **Inventory Pause Behavior**: Opening Inventory (`Tab`) **soft-pauses** gameplay physics/simulation while keeping **muffled exterior sirens** alive so dread persists uninterrupted.
3. **Bathroom in Apartment 4B**: **Enterable compact room** with static baked frosted mirror (zero expensive planar reflection), faucet prop, and first-aid gauze—maximizes domestic believability and environmental storytelling.
4. **Prologue Cliffhanger Timing**: **12–15 s escalating street blackout**—sirens bend and stutter, NPCs freeze pointing NE, clouds part silently around the massive Directive scout craft, one chest-rattling resonant pulse kills streetlights and car horns simultaneously, followed by `1.5 s` of eerie silence, one faint radio static whisper, and a hard cut to the **EVACUATION 15** title card.
5. **Localization Scope**: English-only for Prologue backed by externalized JSON string tables (`public/data/i18n/en.json`) ready for future translations.
