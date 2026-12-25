# EVACUATION 15 — Browser Performance Strategy

> **Status**: Phase 0 — Performance Engineering Plan & Budgets  
> **Version**: 1.0.0  
> **Primary Constraint**: Deliver a smooth, responsive, visually cohesive 3D experience on **ordinary consumer laptops without dedicated gaming GPUs**, while scaling cleanly upward for modern desktops.

---

## 1. Hardware Tiers & Realistic Frame Targets

Rather than claiming universal "60 FPS everywhere", *EVACUATION 15* targets three explicitly tested tiers:

| Tier / Preset | Reference Hardware Class | Internal Resolution / DPR | Frame Rate Target | Frame Time Budget | p95 Spike Cap |
| :--- | :--- | :--- | :---: | :---: | :---: |
| **Low** *(Baseline Laptop)* | Intel i5-8250U / Ryzen 5 3500U, Intel UHD 620 / Vega 8, 8 GB RAM | `1280×720` (DPR clamped `1.0`, dynamic scale `0.75–1.0×`) | **30 FPS stable** | `33.3 ms` | `≤ 40 ms` |
| **Medium** *(Recommended)* | Intel Iris Xe / Apple M1 / GTX 1650, 16 GB RAM | `1600×900`–`1920×1080` (DPR ≤ `1.25`) | **60 FPS** | `16.6 ms` | `≤ 22 ms` |
| **High** *(Desktop / Dedicated)* | RTX 2060+ / RX 6600 / M2 Pro+, 16+ GB RAM | Native up to `2560×1440` (DPR ≤ `1.75`) | **60 FPS locked** | `16.6 ms` | `≤ 18 ms` |

*First-Run Auto-Preset*: Lightweight heuristic on boot inspects GPU renderer string (`WEBGL_debug_renderer_info` when available), CPU `hardwareConcurrency`, `deviceMemory`, and runs a tiny `100 ms` warm-up benchmark frame timing check to pick a sensible starting preset—always overridable in Settings.

---

## 2. Measurable Resource Budgets (Per Active Cell)

| Metric | Low | Medium | High | Hard Failure Gate |
| :--- | :---: | :---: | :---: | :---: |
| **Draw calls / frame** | `≤ 120` | `≤ 200` | `≤ 300` | `> 350` |
| **Triangles rendered (frustum)** | `≤ 180k` | `≤ 350k` | `≤ 600k` | `> 750k` |
| **VRAM (textures + geom + RT)** | `≤ 180 MB` | `≤ 320 MB` | `≤ 512 MB` | `> 600 MB` |
| **JS + WASM Heap** | `≤ 260 MB` | `≤ 350 MB` | `≤ 450 MB` | `> 550 MB` |
| **Dynamic shadow-casting lights** | `1` (key, `1024²`) | `2` (key `2048²` + flash `1024²`) | `3` (key `2048²` + flash `1024²` + hero) | `> 3` |
| **Active point/spot lights (non-shadow)** | `≤ 4` | `≤ 8` | `≤ 14` | `> 16` |
| **Active Rapier dynamic bodies** | `≤ 15` | `≤ 25` | `≤ 40` | `> 60` |
| **Active rigged NPCs (visible)** | `≤ 6` | `≤ 8` | `≤ 12` | `> 16` |
| **Initial download to Apt 4B interactive** | **≤ 25 MB** *(Brotli/gzip)* | **≤ 25 MB** | **≤ 25 MB** | `> 35 MB` |
| **Total Prologue download (all cells + audio)** | `≤ 55 MB` | `≤ 55 MB` | `≤ 55 MB` | `> 75 MB` |
| **Cold load Time-to-Interactive (50 Mbps)** | `≤ 8 s` | `≤ 8 s` | `≤ 8 s` | `> 12 s` |
| **Warm cached load (HTTP/SW cache)** | `≤ 2.5 s` | `≤ 2.5 s` | `≤ 2.5 s` | `> 4 s` |

---

## 3. Core Optimization Strategies

### 3.1 Level Streaming & Lazy Loading
- **Cell-Based Activation**: Only `cell_apt_4b` + minimal skyline backdrop load before dismissing the loading screen. `cell_bldg_interior` pre-fetches silently in background *after* wake-up; `cell_alderwood_street` pre-fetches when player enters the stairwell!
- **Chapter Code-Splitting**: Vite dynamic `import()` keeps Ch 2–6 scripts and manifests completely out of the Prologue JS bundle.
- **Audio Lazy Decode**: Ambient loops and Apt 4B SFX decode before start; street/cliffhanger audio decodes asynchronously once stairwell begins.

### 3.2 Geometry & Draw-Call Optimization
- **Static Batching / Merging**: Merge non-interactive static architectural sub-meshes sharing the same material inside each cell via Blender collections or `BufferGeometryUtils.mergeGeometries`.
- **Instanced Meshes (`InstancedMesh`)**: Use for repeated urban elements—streetlights, traffic cones, barricade slats, distant skyline blocks, apartment corridor ceiling tiles, railing balusters, smoke puffs, dust motes.
- **Meshopt Compression (`EXT_meshopt_compression`)**: Preferred over Draco for fast multi-threaded/low-latency JS decoding and smaller GPU vertex cache footprints.
- **Frustum Culling**: Enabled on every group; tighten bounding spheres on merged/instanced meshes carefully so objects never pop out prematurely.

### 3.3 Occlusion Strategies (Browser-Practical)
Three.js lacks free hardware occlusion queries on WebGL2 integrated GPUs without stalling the pipeline. Use **authoring-time cell visibility & portal culling**:
- Inside `cell_apt_4b`, `cell_bldg_interior` and `cell_alderwood_street` are `visible = false` (except tiny sky/horizon backdrop seen through balcony window).
- Inside `cell_bldg_interior`, closed floor/lobby doors toggle visibility of unseen sections.
- Fog density + curved avenue geometry act as natural distance culling planes (`camera.far = 900 m` exterior, `120 m` interior-only).

### 3.4 Level of Detail (LOD)
- **Characters**: LOD0 (`< 12 m`, `4k–8k` tris), LOD1 (`12–30 m`, `1.5k–3k` tris), freeze animation mixer ticks cleanly when outside frustum or `> 35 m` away.
- **Cars / Props**: Simple single-LOD mid-poly silhouettes (`2k–5k` tris vehicles) + instanced far traffic silhouettes (`< 300` tris).
- **Textures**: KTX2 mipmaps + anisotropic filtering scaled by preset (`1×` Low, `4×` Med, `8×` High).

### 3.5 Lighting, Shadows & Reflections
- **Baked GI Lightmaps (`uv1`)**: 85%+ of apartment/corridor/stairwell bounce lighting baked in Blender Cycles → zero runtime global illumination cost, huge realism boost on Intel UHD 620!
- **Static Shadow Freezing**: On Low/Medium presets, directional key light shadow map updates *only* on cell switch or slow interval (`renderer.shadowMap.autoUpdate = false` when no moving shadow casters are inside sun frustum!).
- **No Real-Time Planar Mirrors / SSR / Raytracing**: Use a pre-baked low-res **PMREM environment cubemap** (`256×256` face equivalent) for wet asphalt, bathroom glass, and metal highlights.
- **Emergency Strobes**: On Low preset, drive red/blue strobe via emissive vehicle bars + subtle additive wall-wash billboard/decal (0 dynamic light shader loops!). On Med/High, use 2 paired non-shadow-casting `PointLight`s.

### 3.6 Physics Optimization (Rapier3D)
- **Primitive Colliders Over Trimeshes**: Boxes, capsules, and smooth ramps wherever possible; reserve static trimeshes *only* for irregular terrain/debris (`[FULL]`).
- **Sleep Thresholds**: Static environment never wakes; inactive dynamic props sleep automatically.
- **Interaction Sensors**: Keep `INTERACTABLE` hitboxes lightweight—update animated door/drawer box positions only *while* opening/closing.
- **Raycasting Cap**: Center-screen interaction ray runs once per frame (or every 2nd frame) on `INTERACTABLE` layer only.

### 3.7 Memory Management & Leak Prevention
- **Zero-Allocation Hot Loop**: Pre-allocate scratch `THREE.Vector3`, `Quaternion`, `Matrix4`, and raycast buffers at module scope—never `new THREE.Vector3()` inside `update()`.
- **Deterministic Teardown (`AssetManager.disposeScope(cellId)`)**: Tracks every Geometry, Material, Texture, WebGLRenderTarget, AudioBuffer (when cell-exclusive), and Rapier collider handle per cell. Explicitly calls `.dispose()` / `world.removeCollider()` when leaving a cell.
- **Texture Cap**: Never load raw 4K PNG/JPGs; enforce automated build-time check failing CI if any texture exceeds `1024×1024` (or `2048` for approved single sky panorama).

### 3.8 Asset Caching & Loading Experience
- **Immutable HTTP Caching**: Content-hashed filenames (`env_apt_4b.8f3a1c.glb`) served with `Cache-Control: public, max-age=31536000, immutable`.
- **Optional Service Worker (`Workbox` / lightweight SW)**: Post-Prologue or M9 consideration to cache large `.glb`/`.wasm`/`.ktx2` for near-instant repeat visits—strictly versioned to avoid stale deploys.
- **Progressive Loading Screen**: Real byte-weighted progress bar (not fake spinner), subtle ambient lore card / control tip, and instant audio-unlock button (`"PLAY PROLOGUE"`) once ready—prevents frozen black frames while compiling shaders (`renderer.compileAsync` / warm-up render pass before fade-in!).

---

## 4. Graphics Quality Presets

| Setting | Low | Medium | High |
| :--- | :--- | :--- | :--- |
| Resolution Scale | `0.85×` (adjustable `0.6–1.0`) | `1.0×` | `1.0×` |
| Max Device Pixel Ratio | `1.0` | `1.25` | `1.75` |
| Anti-Aliasing | Off (`antialias: false`) | FXAA or MSAA light | MSAA / SMAA |
| Shadow Quality | Off / `1024` baked+key | `2048` PCFSoft | `2048` PCFSoft + flash shadow |
| Dynamic Strobe Lights | Fake emissive/decal | Real PointLights (no shadow) | Real PointLights |
| Post-Processing | **Disabled** (native ACES tone map) | Selective Bloom + Vignette | Bloom + Vignette + Subtle Grain |
| Particles (Smoke/Dust) | `40%` density | `75%` density | `100%` density |
| Texture Anisotropy | `1×` | `4×` | `8×` |
| NPC Animation Rate | `15–20 Hz` distant | `30–60 Hz` | `60 Hz` |

*Dynamic Resolution Option*: Toggleable **Auto-Scale Resolution** (off by default on High, optional on Low) gently lowers internal pixel ratio down to `0.65×` if rolling 60-frame average drops below `28 FPS` for >3 seconds.

---

## 5. Browser Compatibility Matrix & Testing Methodology

### 5.1 Supported Desktop Browsers
- **Chrome / Edge (Chromium)** — Latest 2 major releases *(Primary target; ANGLE/D3D11/Metal)*
- **Firefox** — Latest 2 major releases *(Check Pointer Lock quirk & AudioContext resume)*
- **Safari (macOS)** — Latest 2 major releases *(Verify KTX2/UASTC, WebGL2 shader precision, WASM heap & Opus/MP3 audio fallback)*

### 5.2 Profiling & Verification Protocol
1. **Built-In Dev Telemetry (`DebugTools`)**:
   - FPS, min/max/p95 frame time (`ms`), CPU JS update ms vs. GPU render calls (`renderer.info.render.calls`, `triangles`), active geometries/textures count, heap snapshot (`performance.memory` where supported).
2. **External Profilers**:
   - Chrome DevTools Performance tab (detect GC pauses & long main-thread tasks `> 16 ms` / `> 50 ms`).
   - **Spector.js** (inspect actual draw-call sequence, redundant shader binds, overdraw).
   - **Network Throttling Test**: Simulate `Fast 3G / 10 Mbps` & `Regular Broadband / 50 Mbps` to verify loading progress bar accuracy and background cell streaming hitches.
3. **Soak / Leak Check**: Run a scripted restart loop (`Start Prologue → Apartment → Street → Restart` × `5 cycles`) and confirm `renderer.info.memory.textures` and `geometries` return within `±2%` of Cycle 1 baseline.
4. **Low-Spec Hardware Gate**: Every major visual milestone (M4, M6, M8, M10) must be tested on either a real integrated-GPU laptop (e.g., Intel UHD/Iris Xe, MacBook Air M1) or documented CPU/GPU throttled profile before sign-off.
