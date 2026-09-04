[简体中文](./0008-i18n-and-field-maps.zh-CN.md) | **English**

# ADR-0008: In-app trilingual settings + field maps (built-in seasons and user imports)

Date: 2026-08-19 · Status: Accepted

## Background

User requirements (2026-08-19): ① Apple-style Settings (Preferences) with language selection — Simplified Chinese, Traditional Chinese, English; ② field maps importable like AdvantageScope — each season's map built in ahead of time, and users can import their own (AprilTag elements included).

Verified facts: AS's field-asset mechanism = 2D field image + corner-pixel calibration + field size (meters) + optional 3D model (.glb); season assets are downloaded online by the AdvantageScopeAssets repo (**BSD-3**); AprilTag layouts have an official WPILib JSON format (AprilTagFieldLayout, same as PhotonVision). Show environments can't assume connectivity → built in, not downloaded.

## Decision

1. **Language (§8.7)**: Preferences (⌘,) offers 简体中文 / 繁體中文 / English; default follows the system, manual override persists (localStorage in the browser era / Tauri store once packaged, remembered with the show config). Implementation via react-i18next (or equivalent); **Traditional = OpenCC auto-conversion from Simplified + a hand-reviewed robotics glossary**, to start. Data and topic/log fields are not translated. The mechanism lands at Phase 2 finish; full coverage waits for Phase 3 UI-string freeze (avoids re-translating during UI churn).
2. **Field maps (§8.8)**:
   - **Season fields built into each release** (2D image + calibration + AprilTag layout, 3D optional), sourced from WPILib's official season AprilTag JSON + the AS ecosystem (AdvantageScopeAssets, BSD-3, referenceable); **no online download** (shows are assumed offline).
   - **The stage is a field too**: a default stage template is built in; users can import their own stage floor plan.
   - **User-imported field bundles**: PNG + pixel corner calibration + size (m) + optional .glb + optional AprilTag layout (**directly compatible with the official WPILib/PhotonVision format**); the precise schema follows AS Custom Assets docs and AdvantageScopeAssets artifacts, aligned at implementation.
   - `packages/field-model` gains a `FieldMap` type (image/corners/sizeM/tags/geofence); show-protocol is untouched (robots only know world coordinates).
3. **AprilTag single source of truth**: one layout on the console serves both 2D/3D rendering and export to robot-side PhotonVision coprocessors (same file); the two sides never configure separately.

## Consequences

- Every UI change must sync three languages (AI tools are good at this, but it joins the change checklist); Traditional depends on OpenCC quality + glossary maintenance.
- Field-asset licensing: self-use is fine (ample precedent in AS/PP built-ins); if installers are publicly distributed later, the release checklist gains a "re-check season asset terms" item.
- The path editor (Phase 3) uses FieldMap as its canvas backdrop directly, no extra adaptation.
- New TODOs: Preferences window skeleton, i18n wiring, FieldMap type + import UI, season-field packaging script.
