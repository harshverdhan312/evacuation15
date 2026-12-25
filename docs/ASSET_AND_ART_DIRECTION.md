# EVACUATION 15 — Asset and Art Direction

> **Status**: Phase 0 — Visual Bible & Production Pipeline  
> **Version**: 1.0.0  
> **Visual Target**: *Atmospheric, cinematic, stylized semi-realism*—think grounded architectural proportions with slightly simplified, painterly-clean PBR textures (inspired by *Firewatch* clarity meets *Half-Life: Alyx* / *Control* mood), avoiding uncanny photorealism traps.

---

## 1. Aesthetic Identity & Pillars

1. **Believable Geometry, Stylized Restraint**: Real-world scale (`1 unit = 1 meter`) with subtle bevels and clean silhouettes. Avoid ultra-noisy micro-detail that shimmers under compressed browser textures.
2. **Value & Temperature Storytelling**: Use lighting contrast—not cluttered high-poly geometry—to create cinematic impact. Warm human spaces vs. cool impersonal crisis vs. sharp obsidian/cyan (**Directive**) vs. luminous amber-jade (**Remnant**).
3. **Cohesive Readability**: Keep background wall albedo values restrained (`15%–55%` sRGB luminance) so props, doors, interactables, and distant alien silhouettes pop effortlessly.

---

## 2. Color Palettes & Lighting Arc

| Context | Dominant Palette | Key Light / Accent | Mood |
| :--- | :--- | :--- | :--- |
| **Apt 4B Morning `[MVP]`** | Warm walnut `#6B4D38`, matte plaster `#C8C2B8`, faded navy fabric `#313E4E`, sunlit haze `#A8B7C2` | Cool overcast sky through windows (`#9CB8D4`) + warm bedside/kitchen tungsten (`#F0B06A`) | Intimate, ordinary, quietly unsettled |
| **Corridor & Stairwell `[MVP]`** | Institutional sage-grey `#6E7471`, weathered concrete `#5A5E62`, muted rust doors `#633C32` | Overhead cool-green fluorescent (`#CFE6D6`) + red exit sign glow (`#D83A2E`) | Liminal, urgent, echoing |
| **Alderwood Ave `[MVP]`** | Wet slate asphalt `#2F343B`, brick/stucco `#7D695D`, hazy sky `#8694A2` | Strobing police red (`#FF2E3A`) & blue (`#2E7BFF`), amber street hazards (`#E89D3C`), distant grey smoke | Exposed, chaotic, monumental |
| **Metro & Remnant `[FULL]`** | Damp ceramic tile `#3A4346`, dark rust `#45322A`, obsidian wet rock `#212529` | Backup red `#C4332C` transitioning to **Remnant jade-amber** (`#3FD1B2` / `#F2B65A`) | Eerie, wondrous, ancient |
| **Directive Presence `[FULL]`** | Matte obsidian `#171B21`, forged gunmetal `#3B424D` | Stark icy cyan (`#6EE2FF`) & piercing scan-amber (`#FF9F2E`) | Cold, clinical, hostile |

---

## 3. Architectural, Prop & Character Direction

### 3.1 Architecture & Environments
- **Modular Kitbashing** (`Blender 4.x`): Snap-grid pieces (`2 m / 4 m` walls, `0.5 m` trim, `3.2 m` ceiling height in apartments, `3.6–4.0 m` in commercial/lobby).
- **City Backdrop**: Ultra-low-poly skyline blocks with emissive window grid atlas + layered vertical atmospheric fog (`FogExp2` or distance linear fog tuned carefully per cell).

### 3.2 Material & Shader Guidelines
- **Base Material**: `MeshStandardMaterial` (metal/roughness workflow) — **packed ORM texture** (`R` = AO, `G` = Roughness, `B` = Metallic) to reduce texture bind slots by 3×!
- **Max Texture Resolutions** (exported pre-mipmapped KTX2):
  - Walls / floors / large facades (tiled trim sheets): `1024×1024` (Med/High) / `512×512` (Low auto-mip drop).
  - Hero interactive props (laptop, phone, flashlight, keycard): `1024×1024` or `512×512`.
  - Small clutter (mugs, books, bottles, cans): `256×256`–`512×512` (or shared prop atlas!).
  - Characters / NPCs: `1024×1024` diffuse + `512×512` ORM/normal.
  - Lightmaps (baked HDR/RGBM per cell): `1024×1024` atlas (max 1–2 per cell).
- **Roughness Variety**: Slight puddle gloss on Alderwood asphalt & wet metro tiles sells cinematic lighting *cheaply* without raytracing or real-time planar reflections (use baked PMREM cubemap `envMap`!).

### 3.3 Character & Alien Visual Design
- **Human Civilians (`[MVP]` — Maya + Street NPCs)**:
  - Stylized realistic proportions (slightly clean facial geometry, subtle stylized clothing folds), distinct readable jackets/coats so silhouettes read instantly from `15 m`.
  - Rig target: **≤ 45 bones** (standard Mixamo-compatible humanoid skeleton!).
  - Polycount: `4k–8k` tris (LOD0 hero Maya), `1.5k–3k` tris (LOD1 street crowd).
  - Zero complex facial blendshapes required in Prologue (head-look + subtle posture carry emotion cleanly at indie scope!).
- **The Directive (`[FULL]` units + `[MVP]` Scout Craft)**:
  - *Scout Craft (`[MVP]` Cliffhanger)*: Massive brutalist obsidian chevron/split-wedge (~`85 m` wingspan, floating silently `~110 m` up), carved recess seams with faint pulsing cold-cyan core strip. Low-to-medium tri count (`< 4k` tris) because crisp silhouette + lighting + atmospheric mist sell scale better than millions of greebles!
  - *Observer Drone*: Floating polyhedral lens ring + triple articulated stabilizer fins.
  - *Stalker / Harvester*: Low quadrupedal-bipedal predatory frame, matte ceramic plates, jittery mechanical head-mount.
- **The Remnant (`[FULL]` — Vael & Pod)**:
  - Curved, ribbed porcelain-bronze carapace reminiscent of ancient nautical/botanical architecture; faint pulsating jade-amber veins along chest/forearms; smooth organic gliding animations.

### 3.4 Animation Requirements
| Asset | Required Clips | Scope |
| :--- | :--- | :---: |
| Player Hands *(optional minimal —flashlight/graft)* | *Note*: Prologue uses subtle floating flashlight parallax (`no full animated first-person body` needed—huge scope saver!). Add stylized forearm mesh only in Ch 4–6 for the Graft/abilities. | `[MVP]` simple / `[FULL]` forearm |
| Maya Lin (Apt 4A) | `idle_nervous`, `talk_urgent`, `wave_gesture`, `walk_hurried` | `[MVP]` |
| Street Civilians | `walk_brisk`, `jog_panic`, `idle_phone`, `look_up_shock` | `[MVP]` |
| Police Officer | `idle_wave_traffic`, `look_up_shock` | `[MVP]` |
| Directive Craft | Procedural spline transform + banking (no skeletal rig!) | `[MVP]` |
| Doors / Drawers | Procedural code-driven tween (`rotation.y` / `position.z`) | `[MVP]` |
| Directive AI (`[FULL]`) | `patrol`, `alert_scan`, `chase`, `attack_lunge`, `stunned` | `[FULL]` |
| Vael (`[FULL]`) | `injured_breathe`, `reach_out`, `project_glyph`, `slump` | `[FULL]` |

### 3.5 Visual Effects (Budget-Friendly)
- **Additive Depth-Faded Cones** for helicopter searchlights, cruiser washes, and Directive beams.
- **Animated Billboards** for smoke columns (flipbook or soft stacked drifting alpha cards) and sunlit dust motes.
- **Post-FX (Med/High only)**: Single-pass combined *Selective Bloom* (emissive sirens/laptop/alien cores only) + *ACES Filmic Tone Mapping* + subtle *Vignette* + barely perceptible *Film Grain* (`2%–3%`) to blend low-res textures cleanly.
- **HUD & Menu Aesthetic**: Clean architectural sans-serif (`Inter` or `IBM Plex Sans` + monospace `JetBrains Mono` for coordinates/timestamps/alerts—self-hosted `.woff2` to eliminate external Google Fonts network calls!), frosted dark slate panels, crisp `1 px` amber/slate borders, subtle radar/telemetry linework without noisy cyberpunk clutter.

---

## 4. Asset Production Strategy: Procedural vs. External vs. Custom

> **Honesty Rule**: Code alone cannot generate compelling characters, animations, or hero environments. Budget real asset sourcing/authoring time honestly.

| Category | Approach | Examples |
| :--- | :--- | :--- |
| **Procedural / Code-Generated** | Three.js primitives, instancing, canvas textures, shaders | Bounding box skyline silhouettes, dust/smoke particles, volumetric beam cones, emissive strobe cycling, dynamic laptop/phone UI screens (canvas/HTML), rain/spark streaks (`[FULL]`), collision ramps |
| **External Licensed 3D Assets** *(CC0 / Commercial-OK)* | Source, audit license, decimate, repack ORM, re-export via Blender | Household furniture (bed, sofa, coffee table, fridge, cabinets), clutter (mugs, books, bottles, cardboard boxes), streetlights, traffic cones, barricade fences, parked civilian cars & police cruiser base, humanoid NPC meshes & Mixamo-style animations |
| **Custom Blender Creation** | Tailored to narrative & hero framing | **Apt 4B exact floorplan/trim shell**, corridor & stairwell modular kit, **Directive Scout Craft silhouette**, hero flashlight/keys/Graft forearm (`[FULL]`), **Vael & Remnant Pod** (`[FULL]`), **Vault 15** architectural centerpiece (`[FULL]`) |

### 4.1 Recommended Sourcing & Licensing Rules
*Zero unverified scraping or uncertain licenses.* Only use verified commercial-friendly sources:
- **Poly Haven** (CC0) — PBR textures, HDRI sky environments, select high-quality furniture props.
- **Quaternius / Kenney** (CC0) — Clean stylized modular fillers/prototyping (re-texture for unified look).
- **Sketchfab (CC-BY / CC0)** or **Fab / CGTrader** (verify individual license explicitly; log attribution for CC-BY in `CREDITS.md`!).
- **Mixamo** — Free humanoid rigging & locomotion animations (review Adobe terms; allowed for embedded/compiled game use, cannot redistribute raw asset files standalone).
- **Freesound.org** (CC0 / CC-BY) & **Sonniss GDC Free Audio Bundles** (royalty-free commercial use) — sirens, footsteps, city ambience, rotor washes, UI clicks.
- **Self-hosted Fonts** (OFL — `Inter`, `IBM Plex Sans`, `JetBrains Mono`).

**Mandatory License Ledger**: Maintain `/docs/ASSET_CREDITS_LEDGER.md` (created in M1/M4 when assets enter repo) logging: Asset Name, Source URL, Author, License Type, Modifications Made, Attribution Required (`Y/N`).

---

## 5. Asset Naming Conventions

Strict lowercase `snake_case` across every file and Blender object:

```text
<category>_<set>_<name>_<variant>.<ext>
```

| Prefix | Meaning | Example |
| :--- | :--- | :--- |
| `env_` | Modular architectural piece | `env_apt_wall_window_4m.glb` |
| `prp_` | Static or interactive prop | `prp_apt_laptop_open.glb` |
| `itm_` | Collectible pickup item | `itm_survival_flashlight.glb` |
| `veh_` | Vehicles & spacecraft | `veh_city_police_cruiser.glb`, `veh_dir_scout_craft.glb` |
| `chr_` | Rigged human/alien character | `chr_npc_maya_lod0.glb`, `chr_remnant_vael.glb` |
| `vfx_` | Effect sprites/flipbooks | `vfx_smoke_plume_01.ktx2` |
| `tex_` | Standalone PBR maps / atlases | `tex_asphalt_wet_orm.ktx2` |
| `lm_` | Baked lightmap atlas | `lm_apt_4b_01.ktx2` |
| `sfx_` / `amb_` / `mus_` / `vo_` | Audio clips | `sfx_door_wood_open_01.ogg`, `amb_city_sirens_loop.ogg` |

**Collider Tagging Inside Blender** (parsed automatically by scene loader):
- `COL_BOX_<name>` / `COL_RAMP_<name>` / `COL_MESH_<name>` → converted to hidden Rapier static colliders.
- `INT_<id>` → creates `INTERACTABLE` sensor box.
- `TRG_<id>` → creates `TRIGGER` narrative volume.
- `SPN_<id>` → marks player/NPC spawn transform.
- `LGT_<type>_<id>` → hint marker for dynamic light attachment.

---

## 6. Automated Asset Import Pipeline

```text
Blender 4.x (.blend source stored outside /public)
   │  1. Apply scale/rotation, check normals, unwrap uv0 (tile) + uv1 (lightmap)
   │  2. Bake Cycles GI lightmap (optional per cell) + pack ORM texture
   │  3. Export raw .glb
   ▼
glTF-Transform CLI (build script)
   │  4. Weld vertices, prune unused nodes, dedup materials/accessors
   │  5. Compress textures → KTX2 (ETC1S color/ORM, UASTC normal/UI-decals)
   │  6. Compress geometry → Meshopt (EXT_meshopt_compression)
   ▼
/public/assets/<chapter>/  (+ updated manifest byte sizes & SHA hash)
   │
   ▼
AssetManager (runtime browser)
   └── KTX2Loader + MeshoptDecoder + ref-counted GPU disposal
```

*Audio Pipeline*: Source `.wav` → batch `ffmpeg` → mono `.ogg` (Opus 64–96 kbps) for spatial 3D SFX/VO, stereo `.ogg` (Opus 96–128 kbps) for music/ambience loops; verify seamless loop points.
