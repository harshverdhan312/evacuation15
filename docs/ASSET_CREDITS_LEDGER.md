# EVACUATION 15 — Asset & Third-Party Credits Ledger

> **Release**: `v0.1.0-prologue`  
> **Policy**: Every external 3D model, texture, font, or audio clip added post-Prologue MUST be audited for commercial-OK licensing and recorded here before commit.

---

## 1. Runtime Engine & Toolchain Licenses

| Dependency | Purpose | License | Attribution Required |
| :--- | :--- | :--- | :---: |
| **Three.js** | WebGL2 3D rendering | MIT | Notice in Credits |
| **@dimforge/rapier3d-compat** | WASM 3D physics & character controller | Apache-2.0 | Notice in Credits |
| **Vite / TypeScript / ESLint / Vitest** | Build, typecheck, lint & tests (dev only) | MIT | No |

## 2. Prologue Visual & Audio Assets (`v0.1.0-prologue`)

| Asset Category | Source | License | Notes |
| :--- | :--- | :--- | :--- |
| Architectural & Prop Geometry (Apt 4B, Corridor, Stairwell, Street, Vehicles, NPCs, Scout Craft) | Custom Procedural Three.js (in-repo) | Original / Owned | Zero external `.glb` downloads required for Prologue build |
| Surface Textures (Wood, Plaster, Tile, Rug, Evac Map, Sticky Notes, Skyline Windows, Smoke) | Custom Canvas PBR Generator ([ProceduralTextures.ts](file:///c:/development/game/src/engine/ProceduralTextures.ts)) | Original / Owned | Generated client-side at boot (`256×256`–`512×512`) |
| Soundscape & Foley (Sirens, Rotor Wash, Footsteps, Glitch, Directive Pulse, Power Cut) | Custom Web Audio Synthesizer ([AudioManager.ts](file:///c:/development/game/src/engine/AudioManager.ts)) | Original / Owned | Zero external audio downloads |
| Placeholder Spoken Voiceover | Browser Web Speech API | OS/Browser Built-in | Replaceable by recorded `.ogg` VO post-Prologue |
| Typography | System UI sans/monospace stack | OS Built-in | Zero external font network calls |

## 3. Post-Prologue External Asset Import Template

Add one row per imported file when beginning the Blender/CC0 polish pass:

| File Name | Source URL | Author | License Type | Modifications | Attr Required (`Y/N`) |
| :--- | :--- | :--- | :--- | :--- | :---: |
| *example: `prp_sofa_modern.glb`* | *https://polyhaven.com/…* | *Author* | *CC0* | *Decimated + KTX2 ORM* | *N* |
