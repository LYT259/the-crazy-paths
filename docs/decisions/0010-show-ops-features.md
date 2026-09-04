[简体中文](./0010-show-ops-features.zh-CN.md) | **English**

# ADR-0010: Show-operations feature set — 9 in, 4 explicitly out

Date: 2026-08-21 · Status: Accepted (two exclusions were later narrowed by subsequent ADRs: "dual-machine hot standby" was revised 2026-08-26 by ADR-0014 into a bounded multi-device scheme (only "zero-downtime seamless takeover" remains excluded); "real-time collaborative editing" was revised 2026-08-26 by ADR-0018 (only the "leaderless P2P/offline-merge" shape remains excluded))

## Background

§9 (ADR-0009) settled "what's worth taking from the three tools"; the user then asked for "what the show scenario itself still lacks" (2026-08-21, all confirmed into the record). Everything below is absent from the three tools and unique to GHPaths as a show system. Repo status verified: battery monitoring is already implemented (DS status-packet voltage + replay stats) and is not listed here.

## Decision (9 items in; mapping in report §10)

1. **Rehearsal speed scaling** (0.25x/0.5x/0.75x/1.0x): realized by the show clock publishing a step rate; zero robot-side changes; real shows force 1.0x with an explicit notice. → Phase 3 (the mechanism is cheap, can land early)
2. **Subset / segment rehearsal mode**: first-class UI for enabling a subset and running a chosen segment. → Phase 3
3. **Fast crash recovery**: one-click scene restore after restart (reconnect → re-arm → return to hold; show time never rewinds). → Phase 4
4. **Music sync + OSC timecode output**: timeline tracks play on the show clock (auto-resync on drift; the clock is master); OSC/UDP timecode (MIDI optional) feeds the lighting desk/QLab. → Phase 4
5. **Director / big-screen output view**: a second window with clean rendering for wing monitors / audience screens. → Phase 3 optional ~ Phase 4
6. **Show project file**: field + paths + timeline + events + profiles + music + fence in one archive; version snapshots, export/share, multi-show management, automatic rehearsal snapshots. → Phase 3
7. **Robot profiles**: team/name/color/chassis type/max speed & accel/footprint/3D model; collision detection and constraints per real-robot parameters; sim config remnants fold in. → Phase 3
8. **Map annotation layer**: prop positions / actor zones / safety zones / wings (field-model annotation type). → Phase 3 optional
9. **Dark theme**: follow system + manual (Preferences). → Phase 3 optional

## Decision (4 explicitly out, with reasons)

- **Dual-machine hot-standby console**: conflicts with the "single master clock" constraint; complexity ≫ benefit; the lost-link-stops safety chain already covers it.
- **Real-time collaborative editing**: single-director mode + project-file sharing suffices.
- **Runtime dynamic replanning**: determinism principle (restating ADR-0009 §9.3).
- **Audience-interaction features**: no requirement has appeared; uncontrollable input sources violate show determinism.

## Consequences

- Phase 3 load rises markedly: multi-robot canvas core > project file/robot profiles > event markers > the rest; development sessions sequence by "minimum viable show path" first;
- Speed scaling and music sync both depend on show-clock semantics; before implementing, show-protocol must define "rate" and "audio track";
- Exclusions as in ADR-0009: not permanent promises; requirement changes reopen via new ADRs.
