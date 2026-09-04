[简体中文](./0022-dark-neutral-palette.zh-CN.md) | **English**

# ADR-0022: Dark palette redo — neutral grays, dropping the "AI-generated" deep-blue base

- Status: Accepted (2026-08-28)
- Related: ADR-0020 (light/dark spec §10.4-9); feasibility report v1.20

## Background

User feedback (2026-08-28): the current dark UI "looks too AI — obviously AI-generated" — the base is a blue-tinted dark set (GitHub Dark style: #0d1117/#161b22/#232932 family) with lots of pale-blue accents, an overall "deep blue feeling", plus excessive visual density.

## Decision

1. **The dark palette is redone as neutral grays** (no color bias): bases/panels/borders all pure grays (the Xcode dark ~#1e1e1e / Safari dark ~#1d1d1f family), no blue-tinted bases; the accent collapses to a single restrained blue used only for interaction states (selected/link/active), never large fills.
2. **Reference set**: Codex, Typeless, Xcode, Safari native dark modes — shared traits: neutral gray bases, low saturation, hierarchy by luminance rather than hue, quiet controls.
3. **Simplicity principles**: one border/divider/radius/shadow language per screen; inactive information demoted to gray; color kept only for semantics (success/warning/danger/six-robot distinguishers).
4. The light theme shares the same token scheme (Apple light family: #f5f5f7 base / #ffffff surface / #d2d2d7 border); both are first-class (carrying ADR-0020's three states).
5. The six-robot distinguishers keep hue separation but get a per-theme set (bright on dark, deep on light) for contrast.

## Impact

- styles.css migrates wholesale to dual-palette CSS variables; the 3D scene background/floor/grid follows the theme; chart series colors pick per theme.
- New UI takes colors from tokens only; hardcoded hex is forbidden again — the regression checklist gains a check (grep for new hardcoded colors).
