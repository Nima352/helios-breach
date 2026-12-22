# HELIOS BREACH — Release v1.0

**A 100% procedural 3D Isometric Sci-Fi Action-RPG Shooter built with React, TypeScript, Three.js WebGL2, custom GLSL shaders, and a synthesized Web Audio HRTF engine.**

Zero external 3D models, zero texture PNGs, zero `.mp3` files. Every PBR material, GLSL atmosphere shader, articulated mech boss, UI SVG emblem, reverb impulse response, and adaptive music stem is synthesized at runtime.

---

## Core Modes

1. **Story Campaign (9 Missions / 3 Acts / 3 Endings)** — Full progression across 5 procedural PBR biomes (*Orbital Rain Deck, Cryo Vault, Bio-Hydroponics, Reactor Core, Obsidian Archive*), multi-stage interactive objectives, 6 encrypted Black-Box Logs, tactical radio comms, 3 bespoke multi-phase Act Bosses (`WARDEN-07`, `SERAPH-NULL`, `HELIOS PRIME`), and **NG+ Overdrive**.
2. **Rift Extraction** — Endless risk/reward horde mode featuring **Unsecured Stash** multiplier escalation (`1.0x` → `1.5x` → `2.25x` → `3.5x`), 6 rotating Rift Mutators, biome shifts every 5 waves, a 3D Orbital Extraction Beacon decision (`EXTRACT NOW` vs `PUSH DEEPER`), and 50% salvage penalty on KIA.
3. **Apex Boss Rush** — Timed back-to-back 3-boss speedrun gauntlet with live `MM:SS.mmm` splits, Green/Crimson PB deltas, 12s intermission resupply, and Bronze / Silver / Gold / Platinum medal persistence.
4. **Skirmish & Ballistic Calibration Range** — Instant sandbox combat and DPS telemetry deck.

---

## Technical Highlights

- **Procedural Rendering (`src/engine/materials`, `src/engine/rendering`)** — Runtime-generated albedo/roughness/metalness/normal PBR maps, `UnrealBloomPass` + custom ACES Filmic post-processing pipeline, wet conductive rain puddles with ripples, and 4 graphics presets (`LOW / MEDIUM / HIGH / ULTRA`) plus live `[F3]` Telemetry Profiler.
- **Arsenal & Physics (`src/engine/weapons`, `src/engine/combat`)** — 6 distinct weapons with **Active Reload** sweet-spots, Overlord mythic prototypes, Kinetic Melee parry/deflect, Frag & Singularity grenades, destructible multi-stage cover, object-pooled VFX/projectiles/decals, and hit-stop/chromatic pulses.
- **AI Ecosystem & Navigation (`src/engine/enemies`, `src/engine/bosses`)** — 6 biomechanical archetypes (`SWARM_HUSK`, `STALKER`, `ACID_SPITTER`, `RIOT_MECH`, `SHIELD_DRONE`, `APEX_BRUTE`), Elite Affixes, flow-field pathfinding rebuilt live on cover destruction, spatial hash boids steering, and posture-break Act bosses.
- **Action-RPG Core (`src/engine/rpg`)** — Leveling 1–50, 3D loot beams, 18-node / 3-branch Skill Tree (including deployable `[C]` Sentinel Auto-Turret), gear forging & weapon modding inside **The Bastion**, 3-slot `localStorage` persistence with backward-compatible migration and JSON export/import.
- **Procedural 3D Spatial Audio (`src/engine/audio`)** — Zero-asset Web Audio API engine with HRTF panning, procedural convolution reverb profiles, dynamic low-pass DSP for bullet-time & low-HP heartbeat, and multi-stem adaptive music per Act, horror sector, boss phase, and ending.
- **Release v1.0 Extras** — Skippable 3D **Drop-Pod Cold Open** cinematic (`DropPodColdOpen.ts`), 20-Achievement **Archives & Tactical Bestiary** hub, `[P]` **Photo / Portfolio Showcase Mode** with free orbit/roll/FOV/bloom/exposure controls and PNG capture download, and React `ErrorBoundary` recovery.

---

## Controls

| Key | Action |
| --- | --- |
| `WASD` | Move Operative |
| `Mouse` / `LMB` | Aim & Fire |
| `RMB` / `F` / `V` | Plasma Blade Melee & Projectile Parry |
| `Space` / `Shift` | Jet-Dash (Perfect Evade i-frames) |
| `1–6` / `Scroll` / `Q` | Switch / Cycle Weapons |
| `R` | Reload / Active Reload Sweet-Spot |
| `G` / `T` | Throw / Swap Grenade (Frag / Singularity) |
| `C` | Deploy Sentinel Auto-Turret |
| `E` | Context Interact / Collect Loot / Decrypt Log |
| `Tab` | Open **The Bastion** Armory & Skill Tree |
| `P` | Toggle **Photo / Showcase Mode** (H hide UI) |
| `B` | Toggle **Combat Director Lab** Drawer |
| `F3` | Toggle **Engineering Telemetry Profiler** |
| `M` | Mute / Unmute Procedural Audio |
| `Esc` | Pause / Close Active Overlay |

---

## Local Development & Deployment

```bash
npm install
npm run dev      # Start development server
npm run lint     # Type-check with TypeScript (tsc --noEmit)
npm run build    # Build production bundle into ./dist (base: './')
```

Because `vite.config.ts` uses `base: './'` and splits `three` into its own `vendor-three` chunk, `./dist` deploys directly to **GitHub Pages**, **Vercel**, or **Netlify** with zero configuration changes.
