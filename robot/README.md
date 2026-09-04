[简体中文](./README.zh-CN.md) | **English**

# robot/ — Robot-side code (roboRIO / WPILib 2026)

**Status: compiles + 10/10 unit tests** (2026-08-21, local Gradle 8.11 + GradleRIO 2026.1.1 + Zulu JDK 17; `gradle test` under src/test). Before first deployment, still run Build + deploy once inside WPILib VS Code (ADR-0004 frozen stack).

## Project layout

```
ghpaths-robot/
├── build.gradle                  GradleRIO 2026.1.1 (deploy DSL per the real 2026 API; see engineering log 2026.8.28 cont. 3)
├── gradle.properties             teamNumber (deploy target's team number)
├── vendordeps/PathplannerLib.json (2026.1.2, official coordinates; domain/artifactId fixes ibid.)
├── src/main/java/frc/ghpaths/
│   ├── Main.java / Robot.java    entry + 20 ms main loop
│   ├── Constants.java            topics/stage/fence/safety limits (aligned with show-protocol, field-model)
│   └── show/
│       ├── ShowClock.java          show-clock consumption (clock loss → stop / jump guard / hold semantics)
│       ├── ShowCommandReceiver.java arm/start/hold/resume/stop (at-start check, late-start rejection)
│       ├── ShowCoordinator.java    motion-permission chain + geofence + at-start check
│       ├── ShowTrajectory.java     trajectory layer: anchor-exact trapezoid planning with hard speed/accel limits (Phase 2)
│       ├── KinematicDrive.java     hardware-free DriveInterface (clamped servo + pose integration; real robots swap in DriveSubsystem)
│       └── TelemetryPublisher.java pose [tShowUs,x,y,heading] + health JSON publishing
└── src/test/java/frc/ghpaths/show/  10 JUnit cases (trajectory contract + drive behavior; `gradle test`)
```

## Interface to the console (only the NT4 topics defined by show-protocol)

- Subscribes: `/ghpaths/clock` (show clock), `/ghpaths/<team>/cmd` (show commands)
- Publishes: `/ghpaths/<team>/pose` (double[], 20 ms), `/ghpaths/<team>/health` (JSON)
- Semantics **exactly match** sim/fake-robot (same probe-verified behavior: clock loss 750 ms → stop, jump latch, 0.15 m at-start check, fence → immediate stop)

## Show safety items (report §6.4; written into Constants and enforced by ShowTrajectory/KinematicDrive)

- Max speed 1.5 m/s, max acceleration 1.0 m/s² (far below competition performance; double-clamped in both planning and servo)
- Geofence: circumscribed circle inset + 0.05 m margin; leaving it stops immediately + fault reported
- Clock loss 750 ms → stop; clock jumps rejected (hold in place); DS disable/estop naturally break enable
- Unreachable trajectory anchor (budget < time-optimal) → safe slowdown + warning, never over the limits

## Phase progress

1. ~~**Phase 0 (first compile)**~~ ✓ 2026-08-21 (GradleRIO DSL fix + PathPlannerLib coordinate fix)
2. ~~**Phase 2 (hardware-free part)**~~ ✓ 2026-08-21: ShowTrajectory layer + KinematicDrive injection + at-start check enabled (10 unit tests)
   - **PathPlannerLib decision**: its `generateTrajectory` needs a real `RobotConfig` (mass/drivetrain parameters) — using it without hardware specs would be false precision, so the trajectory layer is hand-written (anchor-exact + hard-limited trapezoid). Revisit with measured parameters once real robots arrive. The vendordep stays (Path file loading etc. still usable).
3. **Real-robot stage** (waiting on hardware): KinematicDrive → real DriveSubsystem (odometry + motor closed loop, interface unchanged); arm no longer teleports pose (at-start check gates it)
4. **Team-number config**: change TeamNumberProvider.java + gradle.properties together (Phase 0 may switch to reading the roboRIO web dashboard)

## Vendordep version pins (ADR-0004 frozen stack)

WPILib 2026, PathPlannerLib 2026.x — **no season upgrades**; upgrading is a deliberate decision and must come with protocol regression tests (probe eight gates + ds-probe four gates).

## Hardware profile (§10.15, ADR-0016)

`HardwareReporter.java`: at robotInit reads the device-tree / image-version files → NT topic `<team>/hardware` (JSON `{rioModel, rioImage}`).
- roboRIO 1.0 vs 2.0: distinguished by the `/proc/device-tree/compatible` string (1.x contains `ni,roborio-1.0`; 2.x contains `roborio-2`/`lx2160`);
- Image version: 2.x reads `/etc/natinst/share/scs_image_info.txt`, 1.x reads `/etc/natinst/share/ni-rt.ini`;
- radioModel is entered on the console side via robot profiles (not probed robot-side; §10.15 three-layer design);
- Published once at power-up — consumed by the console card 🖥 icon + hover + topic browser.
