# EVACUATION 15 — Level Design Document

> **Status**: Phase 0 — Spatial Architecture & Chapter Layouts  
> **Version**: 1.0.0  
> **Core Principle**: Semi-open chapter cells that *feel* spacious and urban through layered skyline framing, blocked sightlines, audio scale, and verticality—while keeping actual loaded geometry tight for laptop WebGL2 performance.

---

## 1. World Structure Overview

Instead of streaming a literal 15 km open terrain, *EVACUATION 15* represents the journey from **District 4** to **Evacuation Zone E-15** through **6 curated, atmospheric chapter hubs** linked by crisp environmental transitions (stairwells, overpasses, storm tunnels, freight elevators):

```mermaid
flowchart LR
    C1["Ch 1: Alderwood Terrace & Ave [MVP]"] --> C2["Ch 2: District 4 Overpass & Strip"]
    C2 --> C3["Ch 3: Parking Deck & Alleys"]
    C3 --> C4["Ch 4: Metro Line 3 & Floodway"]
    C4 --> C5["Ch 5: Rail Yard & Substation"]
    C5 --> C6["Ch 6: Zone E-15 & Vault 15"]
```

---

## 2. Chapter 1 — The Awakening (`[MVP Prologue]`)

**Target Playtime**: 10–15 minutes  
**Estimated Playable Footprint**: ~65 m × 45 m across 3 streaming cells  
**Time / Weather**: 10:00 AM, hazy overcast autumn morning, rising city smoke plumes NE.

### 2.1 Cell Breakdown

| Cell ID | Spaces Included | Est. Dimensions | Primary Mood |
| :--- | :--- | :--- | :--- |
| **`cell_apt_4b`** | Bedroom, Living Room, Kitchen, Tiny Bathroom, Entry Hall, Balcony | ~11 m × 8.5 m (+ balcony `4 m × 1.6 m`) | Warm interior tungsten vs. cold blue overcast windows; claustrophobic safety cracking open |
| **`cell_bldg_interior`** | 4th-floor corridor, elevator bay (out of service), stairwell (4 floors down), ground-floor lobby vestibule | Corridor `22 m × 2.2 m`; Stairwell `6 m × 4 m × 14 m H`; Lobby `10 m × 8 m` | Flickering fluorescent tension, echoing concrete steps, urgency |
| **`cell_alderwood_street`** | Bounded sidewalk + 2-lane avenue block outside entrance, parked/stalled cars, police barricades, skyline gap NE | ~55 m × 24 m playable (+ low-poly backdrop to `800 m`) | Overwhelming scale, blinking red/blue strobes, crowding panic, sky cliffhanger |

### 2.2 Apartment 4B Spatial Floorplan (Leading-Line Layout)

```text
+-----------------------+---------------------------+
|                       |       BALCONY (NE View)   |
|     [Sliding Door]----+=====[Glass Rail]==========+
|                       |
|      BEDROOM          |        LIVING ROOM
|  [Bed*]  [Nightstand] |   [Sofa]     [TV Unit]
|  [Desk]               |              [Laptop Desk*]
|  [Closet]  [Door]     |   [Coffee Table]
+------------[   ]------+------------------+--------+
|   BATH     |         HALL / ENTRY        |        |
|  [Gauze]   |  [Key Hook]   [Evac Map]    | KITCHEN|
|  [Mirror]  |               [Front Door*]-+ [Counter]
+------------+---------+                   | [Fridge]
                       +-------------------+ [Drawers*]
                       ↓
              [4th-Floor Corridor → Cell 2]
```
*Design Affordances*:
1. **Wake-Up Sightline**: Player wakes facing the bedroom window/door frame glowing with cool daylight and pulsing distant siren reflections—naturally pulls attention toward leaving the bed and checking the living room / balcony.
2. **Balcony Hook**: The glass sliding door directly anchors the player's northeast vista (framing smoke, helicopter pass, strobing cruisers below). **Closed glass dampens exterior sound**; opening the door unleashes full spatial panic.
3. **Laptop Pull**: While turning back from the balcony, the laptop screen flashes bright amber/white across the dim living room with an audible alert chime.
4. **Checklist Funnel**: Front door is near the entry hallway beside the wall-pinned District 4 map and key hook—naturally guiding players to sweep kitchen drawers (flashlight/batteries/water) and bathroom (gauze) before exiting.

### 2.3 Building Interior & Stairwell Flow
- **4th-Floor Corridor**: Player spawns outside Apt 4B. Apt 4A (adjacent) opens briefly for **Maya Lin** beat (*"Did you see the laptop alert? Elevators are out—take the stairwell before the lobby locks up."*). One far door slightly ajar with spilled groceries; distant thuds/radio chatter behind closed doors.
- **Elevator Bay**: Out-of-order sign (*"Maintenance Tue–Thu"*) + dark indicator—believable non-gamey lock forcing stairwell descent.
- **Stairwell (4 → 1)**: Switchback concrete landings (`3.2 m` floor height × 3 drops = `9.6 m` descent). Window slit on landing 2 shows helicopter banking past smoke; ambient footsteps echo below; small pickup battery on utility shelf optional.
- **Ground Lobby**: Glass push-bar exit doors reveal police strobes and hurried silhouettes outside. Entering vestibule finishes street cell activation and safely queues `cell_apt_4b` disposal.

### 2.4 Alderwood Avenue (Bounded Street Slice)
- **Sightline Framing**: Tall opposing mid-rises + curved road + smoke haze naturally obscure map edges. Police barricades/tape, stopped box truck, and ambulance physically block left/right street ends without invisible floating walls.
- **Landmarks**:
  - Directly ahead/diagonal: Police cruiser blocking intersection, strobing red/blue against asphalt puddles.
  - Up street (NE, clear sky gap!): **Framing corridor for the Directive Scout Craft**.
- **NPC Placement (6 total)**:
  - 1 officer gesturing commuters near barricade.
  - 2 hurried pedestrians exiting lobby ahead of player.
  - 3 civilians gathered near stalled cars / looking down street / holding phones.
- **Cliffhanger Trigger**: Walking past the curb trigger zone (~`12 m` past lobby exit) locks onto the final scripted beat: civilians freeze and point upward, siren pitch bends/stutters, cloud layer splits directly down the NE street canyon, angular **Directive scout craft** glides smoothly into silhouette, emits resonant shockwave, **streetlights & car horns die simultaneously** → brief silence → cut to black + title card.

### 2.5 Prologue Objectives Flow
1. *Investigate the sirens* → Approach balcony & slide open door.
2. *Check the emergency alert* → Interact with laptop in living room (triggers broadcast).
3. *Prepare to evacuate* → Sub-objectives: Take Flashlight, Keys/Phone, Grab Water or Supplies *(at least 1 consumable + required gear)*.
4. *Leave the apartment building* → Exit Apt 4B → Speak briefly with Maya (optional/auto-triggered near 4A) → Descend stairwell → Exit lobby.
5. *Reach Alderwood Avenue* → Step onto street → Trigger cliffhanger sequence.

---

## 3. Post-Prologue Chapter Layouts (`[FULL]`)

### Chapter 2 — The Evacuation
- **Space**: Semi-open city avenue (`~160 m × 70 m`) split into 2 cells: *Commercial Strip* & *Overpass Approach*.
- **Flow**: Player navigates jammed traffic corridors around two major blockades (police cordon & jackknifed tanker). Side path through unlocked corner pharmacy/clinic holds **optional trauma kit** for Maya's subplot.
- **Transitions**: Highway overpass collapses under distant concussion/gridlock, forcing detour through Marcus Hale's service yard gate into Ch 3.
- **Key Interaction**: Working civic payphone/radio booth broadcasting conflicting instructions; first clear panoramic sighting of 3 distant Directive craft deploying vertical scan beams over downtown towers.

### Chapter 3 — First Contact
- **Space**: Layered verticality across *Multi-Level Parking Deck* (3 levels) + *Loading Dock Alleys* + *Print Shop Cut-Through*.
- **Design Focus**: **Stealth Geometry**—every open crossing offers low cover (cars, concrete pillars, dumpsters) spaced `≤ 6 m` apart, flanking side paths, dark alcoves for hiding, and throwable bottles/cans at key corners.
- **Encounter Pacing**:
  1. Level 3 Roof: Witness distant orbital pod impact (zero danger—safe teaching beat).
  2. Level 2 Ramp: One lone *Observer Drone* sweeps beams between concrete bays (teaches crouch + flashlight-off + cover timing).
  3. Ground Alley: One *Stalker* patrols near choke gate; requires distraction throw to draw away while unlocking heavy **Metro Service Hatch**.
- **Transition**: Hatch slams shut behind player as Marcus distracts pursuers (branching survivor fate flag).

### Chapter 4 — The Discovery
- **Space**: Linear-with-loops underground network: *Flooded Metro Line 3 Platform* → *Breaker Control Room* → *Collapsed Storm-Drain Cavern*.
- **Lighting Shift**: Oppressive darkness pierced by red emergency exit fixtures, wet concrete reflections, and eventually **warm amber-jade bioluminescence** radiating from the damaged Remnant pod.
- **Interactions**: Restoring auxiliary track power via 2 breaker switches (no heavy puzzle yet—pure exploration + battery tension); inspecting damaged curved alien hull; wordless encounter with **Vael**; scripted **Graft integration** sequence culminating in first involuntary flash of *Alien Perception* revealing breaching Directive units behind steel bulkhead.
- **Transition**: Vertical service ladder/lift escape up into storm-darkened industrial yard.

### Chapter 5 — The Transformation
- **Space**: Broad semi-open industrial hub (`~180 m × 110 m`, 2–3 cells): *Rain-Slicked Rail Yard* + *Hydroelectric Substation* + *Elevated Utility Catwalks*.
- **Puzzle & Ability Teaching Progression**:
  1. *Alien Perception Gate*: Follow glowing conduit behind cracked drywall to locate dead relay box.
  2. *Telekinesis Gate*: Pull heavy fallen girder/power-core cell across electrified gap to energize crane bridge.
  3. *Energy Pulse Gate*: Shatter overgrown Directive node seal / repel rushing Stalker pack in tight catwalk bottleneck.
  4. *Energy Shield Gate*: Cross exposed rail bridge under periodic drone suppression bursts to reach evacuation transport road.
- **Optional Secrets**: 3 tucked-away Remnant Resonance Shards behind perception-revealed service doors (+energy efficiency upgrades).
- **Escalation**: Dynamic *Hunter-Seeker* drops actively triangulate toward last heavy power discharge location.

### Chapter 6 — The Truth
- **Space**: Contrast between sterile human bureaucracy and ancient alien monumentality: *E-15 Floodlit Perimeter* → *Empty Quarantine Tents* → *Industrial Freight Descent* → **Vault 15 Core Chamber** (tiered circular arena with 3 outer pylon alcoves + elevated console ring).
- **Key Beat**: Freight elevator descent (`~25 s` playable claustrophobic ride with dramatic radio/revelation audio, hiding subsurface scene load seamlessly!).
- **Climax Structure**:
  - Phase 1: Evade/disable **Directive Warden** shields using `Alien Perception` (locate exposed harmonic conduits) + `Telekinesis` (seat energy relays).
  - Phase 2: Survive sweeping energy arcs with `Energy Shield` & interrupt summons with `Energy Pulse`.
  - Phase 3: Narrative stillness—choose **Seal**, **Broadcast**, or **Override** at Vault Console → surface elevator / cliffhanger vista overlooking dusk Port Halcyon as orbital beacons ignite.

---

## 4. Universal Spatial & Readability Standards

- **Corridor Min Width**: `2.2 m` (comfortably avoids NPC/player snagging); doorways `1.0–1.15 m` wide × `2.2 m` tall.
- **Cover Height (`[FULL]`)**: Low crouch-cover `1.15 m`, full standing cover `≥ 2.0 m`.
- **Natural Wayfinding Rules** (no floating objective beams):
  1. **Light pulls eye**: Warm practical lamps or emergency exit greens highlight intended exits against darker neutral walls.
  2. **Leading lines**: Floor baseboards, carpet runners, power cables, police cones, hanging ceiling conduits point forward.
  3. **Motion draws eye**: Flickering tube, drifting curtain, blinking laptop LED, waving officer, rising smoke.
  4. **Clear Color Separation**: Interactive pickups feature slightly higher albedo value/subtle sheen + crisp contextual prompt at `2.4 m`—never neon outlines breaking realism.

---

## 5. Level-Loading & Occlusion Seams

| Transition Pair | Masking Technique |
| :--- | :--- |
| `apt_4b` ↔ `bldg_interior` | Closed heavy apartment door + tiny entry vestibule |
| `bldg_interior` ↔ `alderwood_street` | Double lobby vestibule doors + glass haze fade |
| `Ch 2` ↔ `Ch 3` | Service yard gate + alley L-bend |
| `Ch 3` ↔ `Ch 4` | Vertical maintenance hatch ladder / short fade transition |
| `Ch 4` ↔ `Ch 5` | Subterranean stairwell rise into bright storm air |
| `Ch 5` ↔ `Ch 6` | Highway tunnel checkpoint airlock + **Freight Elevator into Vault 15** |
