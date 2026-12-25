# EVACUATION 15 — Project Risks, Constraints and Mitigations

> **Status**: Phase 0 — Risk Register & Constraints Analysis  
> **Version**: 1.0.0  

---

## 1. Risk Matrix Summary

Likelihood (`L`) & Impact (`I`): **Low / Medium / High**

| ID | Category | Risk Description | L | I | Priority |
| :---: | :--- | :--- | :---: | :---: | :---: |
| **R-01** | **Asset Quality** | Sourced/AI assets look visually mismatched ("asset flip") or fail quality bar | High | High | **CRITICAL** |
| **R-02** | **Performance** | Integrated-GPU laptops choke on draw calls, shadows, post-FX, or VRAM | High | High | **CRITICAL** |
| **R-03** | **Scope Creep** | Expanding Prologue toward full city, combat, or alien powers stalls solo dev | High | High | **CRITICAL** |
| **R-04** | **Download Size** | Uncompressed GLBs/PNGs/WAVs bloat initial load beyond player patience (> 10 s) | Medium | High | **HIGH** |
| **R-05** | **Lighting Pipeline** | Blender Cycles lightmap bake + glTF `uv1` export bugs slow M8 severely | Medium | High | **HIGH** |
| **R-06** | **Browser Quirks** | Pointer Lock exit/re-lock, AudioContext autoplay, Safari WebGL2 shader glitches | Medium | Medium | **MEDIUM** |
| **R-07** | **Memory Leaks** | Undisposed textures/geometries/Rapier bodies crash browser tabs on restart/chapter swap | Medium | High | **HIGH** |
| **R-08** | **Character Animation** | Awkward humanoid rigging/clip blending breaks immersion in Maya/street beats | Medium | Medium | **MEDIUM** |
| **R-09** | **Physics Jitter** | Staircase snagging, door clipping, or fast-sprint corner tunneling | Medium | Medium | **MEDIUM** |
| **R-10** | **Voice Acting / Narrative** | Unnatural TTS or missing VO makes broadcast/Maya feel hollow | Medium | Medium | **MEDIUM** |
| **R-11** | **Licensing Errors** | Accidental inclusion of non-commercial or unattributed Sketchfab/audio assets | Low | High | **MEDIUM** |
| **R-12** | **Zero-Budget Hosting** | Unexpected bandwidth spikes if Prologue goes viral on social media/Reddit | Low | Medium | **LOW** |

---

## 2. Detailed Risk Analysis & Mitigation Strategies

### R-01: Mismatched Assets & "AI-Only" Fallacy *(CRITICAL)*
- **Root Cause**: Procedural primitives and mismatched marketplace kits destroy commercial feel.
- **Mitigation**:
  1. Lock strict **palette + material roughness rules** in [ASSET_AND_ART_DIRECTION.md](ASSET_AND_ART_DIRECTION.md) *before* importing props.
  2. Re-author/tint sourced asset textures through a consistent Blender shader/ORM pass and unify lighting via baked lightmaps + subtle ACES grading.
  3. Keep camera framing purposeful—invest custom Blender polish ONLY where players look closely (Apt 4B hero corner, laptop/balcony, Scout Craft silhouette).

### R-02: Consumer Laptop GPU Bottlenecks *(CRITICAL)*
- **Root Cause**: Real-time shadows, bloom, high DPR (`2.0×` Retina displays!), and excessive draw calls overwhelm Intel UHD 620 / Vega 8 / MacBook Air base configs.
- **Mitigation**:
  1. Clamp DPR explicitly (`1.0` Low / `1.25` Med / `1.75` High) from Day 1.
  2. Rely on baked GI + single directional shadow + frozen static shadow updates.
  3. Disable post-processing entirely on Low preset.
  4. Enforce automated draw-call/tri telemetry checks in M4, M6, M8, M10 rather than optimizing only at the end.

### R-03: Solo-Developer Scope Creep *(CRITICAL)*
- **Root Cause**: First-person sci-fi adventure invites endless feature sprawl (full body animation, weapons, open-world driving, crafting, voice trees).
- **Mitigation**:
  1. Hard-freeze Prologue boundary (`PROLOGUE_FEATURE_SPECIFICATION.md`). Anything marked `[FULL]` is blocked until Prologue ships publicly.
  2. No animated player arms/legs in Prologue (subtle camera-linked flashlight parallax suffices).
  3. No combat, no AI stealth, no multi-km city, no accounts/backend in `v0.1.0`.

### R-04: Slow Cold-Start Download & High Bounce Rate *(HIGH)*
- **Root Cause**: Browser players abandon tabs if loading exceeds `8–12 s`.
- **Mitigation**:
  1. Mandatory `glTF-Transform` pipeline: **Meshopt** geometry + **KTX2 (`ETC1S`/`UASTC`)** textures + mono **Opus `.ogg`** audio.
  2. Progressive cell loading: boot **only** Apt 4B (`≤ 25 MB` wire); silently stream corridor, stairwell, and street while the player explores the apartment!
  3. Show honest byte-weighted progress + ambient title screen immediately on first paint (`< 1 s`).

### R-05: Lightmap Baking Workflow Friction *(HIGH)*
- **Root Cause**: glTF UV2 channel flipping, color-space mismatch (`sRGB` vs `Linear`), and Three.js `lightMapIntensity` surprises.
- **Mitigation**:
  1. Prototype a single-room Cycles lightmap bake **early inside M4** (tiny throwaway box test) before building/texturing all cells.
  2. Fallback plan: If baked Cycles GI proves too slow to iterate on a solo schedule, combine clean `HemisphereLight` + **Baked Ambient Occlusion (`aoMap`)** + targeted static point lights + subtle `PMREM` environment lighting—fast to adjust and visually strong with stylized semi-realism!

### R-06: Browser Platform Quirks *(MEDIUM)*
- **Mitigation**:
  - **Pointer Lock**: Drive Pause state off `pointerlockchange` event rather than raw `Esc` keydown; support seamless one-click resume overlay (Chrome imposes a brief `~1.2 s` cooldown before JS may re-request pointer lock immediately after `Esc`—handle gracefully!).
  - **Safari Audio/WebGL2**: Test early on macOS Safari; keep MP3/AAC fallback note handy if older Safari build shows Opus hiccups inside Web Audio `decodeAudioData`.
  - **Software WebGL (`SwiftShader`)**: Detect renderer string and warn user kindly with Low preset forced.

### R-07: GPU & WASM Memory Leaks *(HIGH)*
- **Mitigation**:
  - Centralize resource creation/tracking inside `AssetManager` scoped by `cellId`.
  - Run mandatory `5×` restart soak test in M10 asserting `textures`/`geometries` return to baseline (`±2%`).
  - Explicitly call `.free()` on Rapier WASM queries/characters if re-instantiated.

### R-08: Character Animation Quality *(MEDIUM)*
- **Mitigation**:
  - Keep Prologue human NPCs brief, slightly backlit/atmospheric, and motion-motivated (Mixamo locomotion + head-look tracking)—no tight close-up lip-sync cutscenes in MVP!
  - Reserve custom rigging budget for **Vael** (`[FULL]` Ch 4), where alien silhouette disguises non-photoreal motion naturally.

### R-09: Physics Edge Cases *(MEDIUM)*
- **Mitigation**:
  - Always use **smooth invisible ramp colliders** for stairs instead of step-mesh collisions.
  - Validate corridor/doorway minimum widths (`≥ 1.1 m` door, `≥ 2.2 m` corridor) against player capsule (`0.64 m` diameter).
  - Run `MAX_SUBSTEPS = 3` + `dt <= 0.05 s` clamping to prevent tunneling on frame hitches.

### R-10: Audio / Voice Quality *(MEDIUM)*
- **Mitigation**:
  - Budget either: (a) a single affordable freelance voice actor for **Elena Vance**'s 60-second broadcast + **Maya**'s 3 lines (huge ROI for indie polish!), OR (b) radio-filtered crisp human recording by developer/friends. **Avoid obviously robotic AI text-to-speech on the hero emotional broadcast** unless heavily stylized as an automated civil-defense synthesizer notice.

### R-11: Third-Party Asset Licensing *(MEDIUM)*
- **Mitigation**:
  - Maintain `/docs/ASSET_CREDITS_LEDGER.md` from the first imported file.
  - Default strictly to **CC0** (Poly Haven, Kenney, Quaternius, Freesound CC0) or verified commercial-OK licenses; reject "Editorial Only" or "Non-Commercial" assets immediately.

### R-12: Viral Bandwidth Cost *(LOW)*
- **Mitigation**:
  - Host static build on **Cloudflare Pages** (generous/unlimited static bandwidth tier for standard sites) or CDN with aggressive immutable caching (`max-age=31536000`) and Brotli compression so repeat visits cost ~0 egress.

---

## 3. Structural Project Constraints

| Constraint | Description | Implication |
| :--- | :--- | :--- |
| **Zero-Install Web Delivery** | Players enter via URL without launcher/installer | Every asset, shader, and WASM payload competes against instant web bounce rates |
| **Desktop-First Input** | Mouse Pointer Lock + WASD keyboard | Mobile/touch controls explicitly excluded from Prologue & Episode 1 scope; show polite desktop-recommended banner on phones |
| **Solo-Developer Throughput** | Single primary engineer/designer coordinating art/audio | Prefer composition, modularity, short tight chapters, and smart illusion over AAA brute force |
| **No Backend / Zero Mandatory Accounts** | Offline-capable client-side saves via IndexedDB | Clearing browser site data deletes local progress (add optional JSON Save Export/Import button in `[FULL]`!) |
| **No Paid APIs Required** | Entire build runs 100% locally / static CDN | Zero ongoing monthly inference/server burn rate |

---

## 4. Approved Pre-Production Decisions (Locked for Milestone 1+)

1. **Tech Stack**: `TypeScript 5 + Three.js (WebGL2) + Vite + Rapier3D-compat + custom Web Audio/PositionalAudio (no Howler) + Vanilla HTML/CSS UI + IndexedDB + Blender/glTF-Transform`.
2. **Protagonist & Voice Approach**: Named protagonist (**Daniel Mercer**, restrained internal subtitles) + human-recorded/freelance-ready civil-defense broadcast slot for **Elena Vance** (radio-filtered placeholder until M7).
3. **Bathroom & Cliffhanger Timing**: Compact enterable bathroom in Apt 4B + `12–15 s` street shockwave, blackout silence, radio whisper, and hard cut title card cliffhanger.
4. **Asset Strategy Budget**: Curated **CC0** packs (Poly Haven, Quaternius, Kenney, Freesound CC0, Sonniss) + custom Blender **Apt 4B** & **Directive Scout Craft** (`$0` mandatory paid asset spend).
5. **Target Hosting Provider**: **Cloudflare Pages** (static `dist/` bundle + `_headers` for immutable caching, MIME types, and zero-cost viral bandwidth tolerance).
6. **Licensing Posture**: Free-to-play Prologue with strict attribution ledger keeping commercial Episode 1 / desktop wrapper options cleanly open.
