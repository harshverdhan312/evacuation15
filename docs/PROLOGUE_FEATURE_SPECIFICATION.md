# EVACUATION 15 — Prologue Feature Specification

> **Status**: Phase 0 — Initial Public Release Specification (`v0.1.0-prologue`)  
> **Target Playtime**: 10–15 minutes  
> **Primary Goal**: A polished, cohesive, commercially presentable vertical slice that hooks players emotionally and validates every core engine system before building Chapters 2–6.

---

## 1. Release Scope Summary

### Included in Prologue Release (`IN SCOPE`)
- Fully explorable **Apartment 4B** (bedroom, living room, kitchen, compact bathroom, entry hall, balcony)
- 10:00 AM **wake-up sequence** with emergency sirens & camera reveal
- **Balcony vista** with muffled-to-open spatial audio sweep, police strobes, stalled traffic, helicopter flyover, distant smoke
- **Interactive laptop** with emergency government broadcast (crisp overlay + transcript + audio glitch)
- **Interactive phone, TV, doors, drawers, cupboards, light switches, lore notes**
- **Basic inventory** (8-slot backpack + keyring pocket, collect, view description, equip flashlight)
- **Essential supplies** (flashlight, batteries, keys, phone, bottled water, first-aid gauze)
- **Apartment exit** into **4th-floor corridor**, brief live neighbor beat (**Maya Lin**), **stairwell descent**, ground **lobby vestibule**
- **Limited city street slice** (Alderwood Ave bounded block, 4–6 civilian NPCs, police officer, emergency vehicles with strobing lights)
- **Scripted spacecraft appearance & blackout cliffhanger** + title card (*EVACUATION 15 — End of Prologue*)
- **Main Menu**, **Pause Menu**, **Graphics Settings**, **Audio Settings**, **Controls/Accessibility Settings**, **Loading Screen**, **IndexedDB Auto-Checkpoint & Continue**

### Explicitly Excluded (`OUT OF SCOPE`)
- Advanced combat, weapons, shooting, damage-death loops
- Alien powers / Graft / Alien Perception / Telekinesis / Energy Pulse / Energy Shield
- Hostile alien creatures or stealth chase AI
- Continuous 15-km open world or Chapters 2–6
- User accounts, cloud saves, multiplayer, leaderboards, analytics tracking pixels, monetization/ads

---

## 2. Detailed Feature Acceptance Criteria

Every feature below maps directly to testable pass/fail criteria.

### F-01: Wake-Up Sequence & Bedroom Opening
- **Description**: Clicking *Start Prologue* fades from loading screen into a lying/getting-up camera tilt in Apt 4B bedroom at 10:00 AM. Distant siren + muffled helicopter wash + buzzing phone draw focus.
- **Acceptance Criteria**:
  - [ ] Total sequence duration `4–6 s`; player regains full WASD + mouse look cleanly with zero camera snap/jerk.
  - [ ] Pressing `E` or `Space` does not break animation state or unlock Pointer Lock prematurely.
  - [ ] Phone vibration sound originates spatially from nightstand (`PositionalAudio`).

### F-02: First-Person Movement & Collision
- **Acceptance Criteria**:
  - [ ] Player can walk, sprint (`Shift`), crouch (`C`/`Ctrl`), and jump (`Space`) smoothly at `30–60 FPS` without clipping through walls, balcony railing, furniture, or stairwell landings.
  - [ ] Stairs ascend/descend smoothly without vertical camera jitter.
  - [ ] Uncrouching underneath table/low ledge is blocked cleanly until clearance exists.
  - [ ] Footstep surface audio changes correctly between wood/carpet (Apt), tile (Kitchen/Bath/Lobby), concrete (Stairwell), and asphalt (Street).

### F-03: Contextual Interaction Framework
- **Acceptance Criteria**:
  - [ ] Center reticle subtly highlights and displays `[E] <Action>` only within `2.4 m` raycast distance.
  - [ ] Drawers slide open smoothly; items nested inside drawers cannot be picked up until the drawer is opened.
  - [ ] Hinged doors swing open without colliding/launching the player out of bounds.
  - [ ] Locked doors play distinct rattle sound + brief `"Locked"` feedback.
  - [ ] All interactable text comes from `data/i18n/en.json` (no hardcoded strings inside 3D logic).

### F-04: Balcony Interaction & Audio Occlusion
- **Acceptance Criteria**:
  - [ ] Balcony sliding door opens/closes cleanly via `E`.
  - [ ] While closed, exterior city sirens/traffic run through low-pass filter (`~650 Hz`); opening sweeps smoothly to full clarity (`18 kHz`) in `< 0.5 s`.
  - [ ] Approaching balcony rail triggers one-time helicopter flyover + subtle camera shake (respects Reduced Motion) + objective completion (`Check the sirens` → `Check your laptop`).
  - [ ] Visible street vista below displays flashing red/blue emergency lights, stalled cars, distant smoke plume, and tiny moving silhouettes.

### F-05: Interactive Laptop & Emergency Broadcast
- **Acceptance Criteria**:
  - [ ] Interacting with laptop opens crisp, responsive HTML/CSS desktop overlay (pointer unlocks automatically) with breaking civil-defense alert from **Elena Vance**.
  - [ ] Broadcast audio plays with subtle screen video/waveform animation, synchronized subtitles, and ends with a brief distorted harmonic glitch.
  - [ ] Mentions **Evacuation Zone E-15 (15 km northeast)** clearly.
  - [ ] Closing overlay (`Esc` / `E` / button) cleanly restores game state, re-locks pointer smoothly (or offers one-click resume), marks `prologue.broadcast_watched = true`, and updates objective to gather supplies.
  - [ ] Laptop remains re-interactive afterward to re-read alert text.

### F-06: Phone, TV & Environmental Storytelling
- **Acceptance Criteria**:
  - [ ] Phone displays civil-defense SMS push + 2 missed personal messages; inspectable from bedside or inventory.
  - [ ] TV toggles power/mute cleanly with animated breaking-news canvas texture and spatial sound.
  - [ ] At least 6 environmental storytelling props placed naturally (drafting tubes/blueprint, fridge notes, coffee mug, hallway elevator maintenance sign, spilled groceries by ajar door, District 4 evacuation map).

### F-07: Basic Inventory & Flashlight
- **Acceptance Criteria**:
  - [ ] Pressing `Tab`/`I` toggles sleek 8-slot backpack + keyring pocket overlay, pausing physics cleanly while preserving subtle ambient audio.
  - [ ] Required pickup items before exiting apartment (or gently enforced via contextual reminder at front door): *Keys*, *Phone*, *Flashlight*, and at least *1 consumable* (water/battery/gauze).
  - [ ] Selecting an item shows concise name, icon, quantity, and description.
  - [ ] Pressing `F` toggles flashlight once collected (crisp click audio + dynamic spotlight on Med/High or smooth light cone on Low).

### F-08: Apartment Exit, Corridor, Stairwell & Lobby
- **Acceptance Criteria**:
  - [ ] Apt 4B front door checks essential gear; if missing, plays subtle reminder (`"Better grab my keys and flashlight first"`) and highlights remaining sub-objective without frustrating dead-ends.
  - [ ] Entering 4th-floor corridor triggers brief **Maya Lin** encounter (NPC animation + concise spoken/subtitled warning about elevators & lobby crowds).
  - [ ] Elevator button displays non-functional buzz + maintenance sign cue.
  - [ ] Descending stairwell loads `cell_alderwood_street` silently in background with zero noticeable freeze (`< 100 ms` frame hitch max).
  - [ ] Lobby exit vestibule unloads `cell_apt_4b` cleanly and releases GPU memory.

### F-09: City Street Slice & Cliffhanger Sequence
- **Acceptance Criteria**:
  - [ ] Bounded Alderwood Ave block feels convincingly framed by buildings, barricades, box truck, stalled cars, smoke, and skyline—no visible void edges or floating walls.
  - [ ] 1–2 emergency vehicles display crisp alternating red/blue light bars; ambulance/cruiser ambient audio plays spatially.
  - [ ] 4–6 civilian NPCs animate naturally (walking/checking phones/waving/looking up).
  - [ ] Crossing street trigger starts uninterruptible `12–16 s` scripted cliffhanger: sirens warble, NPCs freeze/point NE, clouds part, **Directive scout craft** glides into view emitting resonant sub-bass pulse, streetlights cut out → brief dark silence → **EVACUATION 15** title card + *"End of Prologue — Thank you for playing"* + buttons (*Replay Prologue* / *Main Menu*).

### F-10: Menus, Settings, Loading Screen & Persistence
- **Acceptance Criteria**:
  - [ ] **Main Menu**: Full-bleed atmospheric live/static 3D apartment-window backdrop (throttled low power), crisp title, *Play / Continue* (if checkpoint exists), *Settings*, *Credits*.
  - [ ] **Pause Menu**: Triggered cleanly on `Esc` / `pointerlockchange`; *Resume*, *Restart Checkpoint*, *Settings*, *Return to Menu*.
  - [ ] **Graphics Settings**: Preset (`Low` / `Medium` / `High`), Resolution Scale (`0.6–1.0×`), FOV (`55°–80°`), Reduced Motion toggle. Persists in IndexedDB.
  - [ ] **Audio Settings**: `Master`, `Music`, `Ambience`, `SFX`, `Voice` sliders + Subtitles toggle.
  - [ ] **Controls Settings**: Mouse sensitivity, Invert Y, Toggle/Hold Sprint & Crouch.
  - [ ] **Loading Screen**: Weighted progress percentage, crisp stage label (*"Loading Engine…"*, *"Loading Apartment…"*, *"Preparing Audio…"*), zero raw unstyled flash.
  - [ ] **Error Screen**: Friendly recovery prompt if WebGL2 unavailable, WebGL context lost, or asset fetch fails after retries.

---

## 3. Non-Functional Quality Gates

- Zero uncaught JS console errors or unhandled promise rejections across full 15-minute playthrough.
- Meets all **Low**, **Medium**, and **High** budgets defined in [PERFORMANCE_STRATEGY.md](PERFORMANCE_STRATEGY.md).
- Playable end-to-end by a first-time tester without verbal hints in `10–15 minutes`.
- Verified in latest **Chrome**, **Edge**, and **Firefox** (plus **Safari macOS** if hardware available).
- Memory leak check: `5×` restart cycle stays within `±2%` GPU texture/geometry baseline.
- `CREDITS.md` lists attribution for every CC-BY / third-party asset used.
