[简体中文](./0028-nine-language-ui-ordering.zh-CN.md) | **English**

# ADR-0028: Nine-language UI — registry, English-name sort key, RTL boundary

Date: 2026-09-24 · Status: Accepted

## Background

ADR-0008 (§8.7) shipped three languages (zh-CN / zh-TW / en-US) with a typed string catalog. The v1.30 roadmap added `es-MX` + `fr-CA` (batch 1) and `tr-TR` / `pt-BR` / `he-IL` / `ja-JP` (batch 2), originally scheduled "with the Phase 3 copy freeze". On 2026-09-24 the user asked to implement them now and, separately, that the language picker must be sorted alphabetically — leaving open *which* alphabet.

## Decision

1. **All six languages implemented**: one hand-written pack each (`strings-es|fr|tr|pt|he|ja.ts`), typed as `Strings` so a missing key is a compile error (412 keys each); zh-TW stays OpenCC-derived from zh-CN.
2. **One registry**: `apps/console/src/langs.ts` holds per language `{ code, englishName, endonym, dir, base }`. Adding a language = one row + one pack + one `PREFERENCE_STRINGS` entry; the picker, the detection chain and the RTL flag follow automatically.
3. **Ordering and display**: the **sort key is the English name** (fixed, never re-sorted at runtime); the **display label is the language's own name** (简体中文, English, Français (Canada), עברית, 日本語, Português (Brasil), Español (América Latina), Türkçe); the pseudo-option "follow system" is pinned first and does not participate. Rejected alternatives: pinyin sorting (unreadable to most of the audience), and re-sorting by the translated name in the current UI language (the list would reshuffle every time the user switches language, breaking muscle memory and documentation, and relying on ICU collation that differs between WKWebView and Node). Endonym + stable English sort key is also what Apple, Google, Microsoft, VS Code and Figma do.
4. **Detection chain**: exact region/script → base language → `en-US` fallback, so `es-AR`/`es-419` land on the es-MX pack, `fr-FR` and `fr-CA` on fr-CA, `pt-PT` on pt-BR, while `zh-Hant|TW|HK|MO` keeps resolving to zh-TW.
5. **RTL boundary (he-IL)**: mirroring is done with `<html dir="rtl">` plus CSS logical properties (`*-inline-start/end`, `text-align: start|end`, `inset-inline-*`). Three things deliberately stay physical: the macOS window-button insets, **spatial content** (field canvas, 3D view, timeline — `svg, canvas { direction: ltr }`, because "+x to the right" is a coordinate convention, not a reading order), and robot heading geometry drawn in SVG.
6. **Field names split into copy vs data**: console-defined built-in names are product copy and are localized at display time only (`fieldName.ts`, id → string key); user-imported names and everything written to bundles/diagnostics stay the raw `map.name`. Season packs keep their official names (generated file — known gap, listed below).
7. **Gates**: `i18n-check` now walks all seven hand packs for key parity, function shape, **untranslated residue** (a value byte-identical to zh-CN that contains Han characters fails; ASCII terms like `Enable`/`YOLO`/`2D` are naturally exempt), registry order/direction and detection-chain samples. `i18n-gui-smoke` switches each new language, asserts `lang`/`dir`, the pinned-first list order, RTL geometry and the detection chain in a real browser.

## Consequences & discipline

- The roadmap deferred full translation to the Phase 3 copy freeze to avoid re-translating churn; implementing early accepts that cost now (8 packs to touch on every copy change). Mitigation: the parity + residue gates turn a forgotten translation into a build failure, and `docs/i18n-glossary.md` is the single terminology contract (add a row whenever a new key introduces a term).
- Translation quality is assistant-produced and **not yet reviewed by native speakers**; community review is the follow-up, and the glossary plus the per-language pack files are where it lands.
- Known gaps: season built-in field names keep the generator's wording (some carry a Chinese gloss, e.g. "（Andymark 场）"), and long labels were audited for clipping only on the controls the smoke suite measures.
- Bundle size: the six eager packs take the main chunk from 522 kB → 651 kB raw (173 kB → 210 kB gzipped, +21 %). Acceptable for a desktop/Tauri shell; if it ever matters, non-default packs move behind a dynamic import — the registry keeps that a local change.
- Numbering discipline: max ADR number across all local branches was 0027 before creation, so this takes 0028.
