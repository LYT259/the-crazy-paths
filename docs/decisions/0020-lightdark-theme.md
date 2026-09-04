[简体中文](./0020-lightdark-theme.zh-CN.md) | **English**

# ADR-0020: Light/dark dual themes (upgraded from optional to a formal spec)

Date: 2026-08-27 · Status: Accepted (revises ADR-0010 §10.4-9's positioning: from "optional light item" to formal)

## Background

User instruction (2026-08-27): the software needs both dark and light UI; by default it follows the system's appearance automatically; changeable in Preferences (follow-system default, or manual light/dark). v1.8 already had "dark theme (optional light item)" (§10.4-9); this ADR upgrades it and writes the full spec.

## Decision

1. **Both themes are first-class**: light and dark fully adapted across all views (2D canvas, 3D scene, telemetry charts, nameplates, timeline, replay, Preferences, observer, simulation mode).
2. **Three-state setting** (Preferences, same section as language §8.7): **follow system (default) / light / dark**; a manual choice overrides the system and persists (Tauri store, remembered with the show config, same mechanism as language).
3. **Follow-system = instant**: the app tracks macOS appearance switches live (`prefers-color-scheme` media query + change listener), no restart. Implementation: dual palettes on CSS variables + root `data-theme` (auto/light/dark three-state mapping), a single style source.
4. **Exceptions & details**: the big-screen output view (§10.2-5) can set its own (show blackout defaults to always-dark); exports like show reports/screenshots default light for readability; the 3D scene background and lighting presets follow the theme.
5. Phasing: Phase 3 (light — the mechanism rides the §8.7 Preferences skeleton; can move up to Phase 2 finish).

## Consequences

- ADR-0010's body is not edited (its §10 matrix positioning is superseded by note); the roadmap's Phase 3 "dark theme (optional)" becomes "light/dark dual themes (formal)";
- All later UI component development must pass dual-theme acceptance (added to the change checklist);
- The observer/big-screen/export boundary policies are fixed here, preventing ad-hoc inventions at implementation.
