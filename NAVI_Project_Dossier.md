# NAVI — Project Dossier

**Navigation Assistant for Visitor Interaction** · Everything in one place · December 2026

An autonomous quadcopter that leads first-time visitors on foot across the VIT Chennai campus, and delivers small items. Problem, history, hardware, parts, wiring, campus data, algorithms, software, safety, build, tests, roadmap and references.

![NAVI image](assets/img/cad-exploded.webp)

- **Team**: Sayanjeet Das · N Arun · Muhammed Farhan (SCOPE) · Utkarsh Dilipkumar Ghorpade (SENSE) · Carollo Aradhan V (SMEC)
- **Institution**: Vellore Institute of Technology, Chennai
- **Stage**: 30% review complete · no flight yet
- **Website**: sayanjeet-s211.github.io/navivit

## Contents

- [1 · NAVI at a glance](#1--navi-at-a-glance)
- [2 · Team and roles](#2--team-and-roles)
- [3 · Problem, users and related work](#3--problem-users-and-related-work)
- [4 · Scope and design constraints](#4--scope-and-design-constraints)
- [5 · How the design evolved](#5--how-the-design-evolved)
- [6 · Concepts and alternatives considered](#6--concepts-and-alternatives-considered)
- [7 · System architecture](#7--system-architecture)
- [8 · Hardware: airframe, components and parts list](#8--hardware-airframe-components-and-parts-list)
- [8a · Component reference (design model)](#8a--component-reference-design-model)
- [9 · Wiring and ArduPilot configuration](#9--wiring-and-ardupilot-configuration)
- [10 · Endurance and the 350 m leg limit](#10--endurance-and-the-350-m-leg-limit)
- [11 · Campus data and analysis](#11--campus-data-and-analysis)
- [12 · Launch pads and the 95% guided-coverage rule](#12--launch-pads-and-the-95-guided-coverage-rule)
- [13 · Algorithms](#13--algorithms)
- [14 · The NAVI visitor app](#14--the-navi-visitor-app)
- [15 · NAVI Drop: small-item delivery](#15--navi-drop-small-item-delivery)
- [16 · Operator console and mock ground station](#16--operator-console-and-mock-ground-station)
- [17 · The MAVLink bridge to ArduPilot](#17--the-mavlink-bridge-to-ardupilot)
- [18 · Safety design](#18--safety-design)
- [19 · Build checklist (12 stages)](#19--build-checklist-12-stages)
- [20 · Testing and verification status](#20--testing-and-verification-status)
- [21 · Roadmap and next actions](#21--roadmap-and-next-actions)
- [22 · Risks and outstanding measurements](#22--risks-and-outstanding-measurements)
- [23 · Questions reviewers ask](#23--questions-reviewers-ask)
- [24 · Documents, files and links](#24--documents-files-and-links)
- [25 · References](#25--references)
- [A · Appendix A · The 45 proposed pads](#a--appendix-a--the-45-proposed-pads)
- [B · Appendix B · Glossary](#b--appendix-b--glossary)

Sources: the repository (website data, visitor app and its README, coverage report, MAVLink bridge, CAD), the Review 1 comprehensive report, the 20% and 30% review decks, the shared build checklist, and the parts research done shop by shop in December 2026. Figures labelled estimate have not been measured. Prices are as seen on the listed shops and change often.

## 1 · NAVI at a glance

NAVI is an autonomous quadcopter that physically leads a first-time visitor on foot, at walking pace, from where they are to the building they want on the 42-hectare VIT Chennai campus. The same aircraft and software also run **NAVI Drop**, a small-item delivery service. The visitor needs nothing but a phone browser; a safety pilot with an RC transmitter can always take over.

| Item            | Detail                                                                                                                                                  |
|-----------------|---------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Full name**   | NAVI: Navigation Assistant for Visitor Interaction. An autonomous follow-me (strictly, lead-me) micro aerial vehicle for outdoor campus wayfinding      |
| **Institution** | Vellore Institute of Technology, Chennai. Interdisciplinary project across SCOPE, SENSE and SMEC                                                        |
| **Team**        | Five members (section 2)                                                                                                                                |
| **Stage**       | 30% work-completion review (December 2026). Software well ahead; drone hardware build started; **no flight has been made yet**                          |
| **Aircraft**    | F450 quadcopter (450 mm), A2212 1000 KV motors, 30 A ESCs, 1045 props, 3S LiPo, ArduPilot Copter on an F405 flight controller                           |
| **Software**    | Visitor web app (PWA), operator console, mock ground station, MAVLink bridge to ArduPilot, showcase website                                             |
| **Website**     | [sayanjeet-s211.github.io/navivit](https://sayanjeet-s211.github.io/navivit/) · demo app: [/navivit/app](https://sayanjeet-s211.github.io/navivit/app/) |
| **Repository**  | [github.com/Sayanjeet-S211/navivit](https://github.com/Sayanjeet-S211/navivit)                                                                          |

### The numbers that define the project

- **≥95%** — of every visitor's walk drone-guided (unrounded)
- **350 m** — longest guided leg on one battery (provisional)
- **45** — proposed launch pads (6 original + 39 added)
- **1,580 / 1,580** — test routes meet the 95% rule
- **36** — campus destinations
- **260** — flight-graph nodes, one connected network
- **500 m · 30 m** — max range from pilot · max height
- **≈ ₹20,600** — likely build cost with the parts now chosen

### Status in one table

| Area                                  | Progress | State                                                                                   |
|---------------------------------------|----------|-----------------------------------------------------------------------------------------|
| Problem analysis and requirements     | 90%      | Settled; six constraints fixed (section 4)                                              |
| Concept and system design             | 70%      | F450 + ArduPilot selected; four-layer architecture                                      |
| Software: app, ground station, bridge | 55%      | Built and tested in simulation; 50 unit tests + 34 browser checks + 9 bridge tests pass |
| Drone hardware build                  | 10%      | F450 kit bought (₹4,496); remaining parts chosen, being ordered                         |
| Flight tests and field trials         | 0%       | None yet                                                                                |

Progress percentages are the team's own effort-weighted estimate presented at the 30% review.

## 2 · Team and roles

| Member                      | Reg. no.  | School      | Role                          | Owns                                                                                                                      |
|-----------------------------|-----------|-------------|-------------------------------|---------------------------------------------------------------------------------------------------------------------------|
| Sayanjeet Das               | 26BCE5502 | SCOPE (CSE) | Interface and validation lead | Visitor app, operator console, NAVI Drop, MAVLink bridge, phone GPS intake, documentation, budget tracking                |
| N Arun                      | 26BCE1550 | SCOPE (CSE) | Autonomy lead                 | ArduPilot configuration, sensor calibration, MAVLink scripting, SITL simulation, pacing-controller logic; FC and receiver |
| Muhammed Farhan             | 26BCE1551 | SCOPE (CSE) | Mapping and planning lead     | Campus route-graph processing, Dijkstra planner, launch-pad set cover, geofence                                           |
| Utkarsh Dilipkumar Ghorpade | 26BEC1215 | SENSE (ECE) | Electronics and link lead     | Power wiring, GPS/compass, ESP-01 Wi-Fi telemetry (SiK later), LiPo charging and care                                     |
| Carollo Aradhan V           | 26BMH1173 | SMEC (Mech) | Airframe lead                 | Assembly, landing gear, motor/ESC mounting, vibration isolation, weight and thrust budget, CAD                            |

Three of five members are from Computer Science. The defence: the software divides cleanly into three independent areas (flight autonomy; mapping and planning; the visitor-facing system), and each contribution is separately identifiable. The disciplines behind the project: mechanical (airframe, propulsion, vibration), electronics (power, GNSS, telemetry), computer science (graph, planning, MAVLink, apps), human factors (how a stranger reads a flying guide), safety and regulation (geofence, failsafes, risk), and survey and mapping (paths, obstructions).

The build follows a two-person rule: one builds, one checks and ticks; roles swap every stage. In flight the builder becomes the pilot (holding the FS-i6) and the checker the spotter.

## 3 · Problem, users and related work

**The problem.** First-time visitors to a large campus routinely get lost. A visitor knows a building's name but not the campus. The journey has five steps: arrive, read a map, **find "me" on the map**, translate the map into turns, then arrive or ask. Step three, self-localisation, is where people get stuck, and every existing aid requires it.

| Existing aid                                       | Why it falls short                                                                                                                       |
|----------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------|
| Signage and boards                                 | Passive: shows a map, not a route; the visitor must locate themselves first                                                              |
| Human guides / escorts                             | Do not scale; demand peaks on event days, exactly when staff are busiest                                                                 |
| Phone map apps                                     | Stop at the gate; little or no internal pathway detail                                                                                   |
| VIT Chennai Wayfinder (chennaiwayfinder.vit.ac.in) | Excellent 2D/3D data, but still a map, so still needs self-localisation. NAVI is complementary, and its path graph is NAVI's data source |

**Users.** Visiting parents and guests, not students. Many walk slowly (older adults cluster around 1.0–1.2 m/s), which is why the design walking speed is 0.8 m/s.

**Problem statement.** Lead a visitor on foot to their building, at walking pace, safely and without staff.

**Contribution.** Waypoint flight itself is solved. What is new is pacing an aircraft to a walking person (lead, wait, resume), the campus graph with optimised launch-pad placement and geofencing, the 95%-guided journey planner, and zero-install guidance.

**Why lead, not follow or point.** Commercial "follow-me" modes follow the user; NAVI must go ahead and wait. Pointing or announcing directions from a hover reintroduces map-reading. Leading is the harder problem and the source of the contribution.

## 4 · Scope and design constraints

### Six constraints that shape every choice

| Constraint               | Value               | Why                                                                                         |
|--------------------------|---------------------|---------------------------------------------------------------------------------------------|
| Guided share of the walk | ≥ 95%, unrounded    | Measured on every route; displayed rounded down (94.96% shows as 94.9%)                     |
| Longest flight leg       | 350 m (provisional) | One battery incl. take-off/landing at 0.8 m/s; to be confirmed by a timed hover (section 9) |
| Max distance from pilot  | 500 m               | RC line of sight; enforced by geofence and by the bridge                                    |
| Height ceiling           | 30 m                | Above trees and buildings, below airspace limits; RTL height 20 m                           |
| Human override           | Safety pilot on RC  | FlySky link independent of telemetry, laptop and app; always wins                           |
| Budget                   | Student budget      | Plan was ₹15,000; the chosen parts come to ≈ ₹20,600 (section 8)                            |

### In scope

- Outdoor flight over surveyed campus roads and pathways; the visitor walks the footpath, never the carriageway
- Guided legs of at most 350 m sized for 0.8 m/s walking; longer routes chained pad-to-pad with staffed battery swaps
- A fixed set of 36 pre-mapped destinations; every route generated from the surveyed graph; waypoints whitelisted
- One visitor or one small group at a time; daytime, fair weather, below a wind threshold
- NAVI Drop: small items (≤ 300 g including an 80 g box) from the Central Pad to drop points within 500 m

### Out of scope

- Indoor navigation and building interiors (no GNSS indoors)
- Beyond-visual-line-of-sight flight; night flight; adverse weather
- Multiple simultaneous guided visitors; autonomous charging docks / precision landing
- Carrying the visitor's luggage; live obstacle detection and dynamic in-flight re-routing

### Scope decisions and how they were reached

| Decision                      | Reason                                                                                                            |
|-------------------------------|-------------------------------------------------------------------------------------------------------------------|
| Leading, not pointing         | Removes map-reading; harder control problem, which is the contribution                                            |
| Outdoor, not indoor           | Indoor needs UWB/markers/VIO; GNSS works outdoors                                                                 |
| Roads as well as footpaths    | Broadens coverage; adds cabling, canopy and traffic as constraints (per-segment altitude, road-edge cost penalty) |
| Phone GPS, not onboard vision | Re-identifying one pedestrian from the air is an open research problem; phone position is enough for pacing       |
| No companion computer         | Planning and pacing run on the ground station and reach the aircraft as MAVLink; lighter, cheaper, longer flight  |
| Pre-inspected routes          | The drone never improvises a path; any target not a surveyed node is rejected                                     |
| Segment-level altitude        | Cruise height per segment from the worst overhead obstruction (flat 15 m placeholder until surveyed)              |

## 5 · How the design evolved

| When                  | Milestone                                                                                                                                           | Hardware and budget position                                                                                                                                                                                                         |
|-----------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Review 1 (Oct 2026)   | Comprehensive report; three single-file HTML apps (kiosk, mission control, full app); six-pad set cover                                             | Planned on ADAPT lab hardware: S500 + Pixhawk 2.4.8, H-RTK F9P / Here4 RTK, Jetson Orin NX, RealSense D455, SiK 915 MHz. No procurement needed                                                                                       |
| After Review 1        | Lab and MDP/IDP store hardware turned out to be unavailable to the team                                                                             | More than ten alternatives evaluated; cheapest platform that still runs ArduPilot + MAVLink chosen: F450 + F405. RTK dropped (standard GPS, 15 m lead, 5 m pads); 915 MHz replaced by 433 MHz (915 MHz is not licence-free in India) |
| 20% review            | Web pages in simulation; 6 pads; 36 destinations                                                                                                    | Not purchased; about ₹23,500                                                                                                                                                                                                         |
| Nov 2026              | Mobile visitor app (PWA), demo + live modes, operator console, mock ground station; 95% coverage rule and 45-pad network; NAVI Drop; MAVLink bridge | F450 kit bought from Robocraze (₹4,496). ₹15,000 plan: budget F405, FS-i6, one 2200 mAh pack, ESP-01 Wi-Fi telemetry, SiK later                                                                                                      |
| 30% review (Dec 2026) | 30% deck, website and 12-stage build checklist aligned to the ₹15k plan; single-file offline website                                                | Plan ≈ ₹14,850 (₹13,600–16,250)                                                                                                                                                                                                      |
| Dec 2026 (now)        | Actual listings checked shop by shop                                                                                                                | Parts chosen: BotWing F405, MicoAir M10 GPS, Neurofly 3300 mAh, IMAX B3, ESP-01 kit, FS-i6 + iA6B. Likely total ≈ ₹20,600–21,000; SiK pair later ≈ +₹4,600                                                                           |

> **Documents lag the latest parts choice.** The website, 30% deck and build checklist still describe the ₹15k plan (generic F405, 2200 mAh pack, separate power module, NEO-M8N). This dossier records the current choice; the others should be updated to match.

## 6 · Concepts and alternatives considered

| Option                                      | Verdict          | Reason                                                                                                     |
|---------------------------------------------|------------------|------------------------------------------------------------------------------------------------------------|
| Phone map app only                          | Rejected         | Visitor still has to find themselves on a map                                                              |
| F450 + ArduPilot (F405)                     | **Selected**     | Outdoors, GPS waypoint flight, open MAVLink control, cheapest that meets all four criteria                 |
| Outdoor ground robot                        | Backup           | Cheapest working option; runs the same planning and pacing software; slower, kerbs and steps, less visible |
| LiteWing ESP32 micro drone                  | Indoor demo only | About 45 g, no GPS, Wi-Fi range, no payload                                                                |
| Toy / GPS camera drones                     | Rejected         | Closed firmware, no MAVLink; follow-me follows rather than leads                                           |
| Indoor drone or indoor robot                | Rejected         | No GPS indoors; weakens the problem statement                                                              |
| ESP32 as flight controller                  | Rejected         | No mature GPS-navigation firmware (an ESP-01 is used only as the Wi-Fi telemetry bridge)                   |
| ADAPT lab hardware (S500, Pixhawk, RTK F9P) | Unavailable      | Not obtainable by the team                                                                                 |
| MDP / IDP component store                   | Unavailable      | Team cannot draw components from it                                                                        |
| Pixhawk 2.4.8 full combo (₹15,599)          | Rejected         | Full build would reach ₹27,000–31,000                                                                      |
| FlyRobo kit / Amazon F450 kit               | Rejected         | KK2.1.5 board cannot run ArduPilot / about ₹3,000 dearer                                                   |
| Tello-class ready-to-fly                    | Rejected         | Closed, small, no GPS autonomy                                                                             |
| SiK 433 MHz pair in the first build         | Deferred         | Wi-Fi telemetry first; SiK added for longer legs                                                           |
| SpeedyBee F405 Mini (ElectronicsComp)       | Not bought       | Shop judged unsafe by the team; BotWing chosen instead                                                     |
| NEO-M8N GPS (Robu, ₹2,199)                  | Replaced         | MicoAir M10G-5883 (M10 chip, compass) is newer and cheaper at ₹1,599                                       |

Selection criteria: visible to a walking visitor outdoors; GPS waypoint flight; open MAVLink control from the team's software; cost within a student budget.

## 7 · System architecture

1.  **1 · Visitor phone — NAVI app (PWA)**: Pick destination, share GPS, follow the drone, pause / end / emergency stop, NAVI Drop orders (Built)
2.  **2 · Ground station — Laptop or kiosk**: Journey planner (legs ≤ 350 m, 95% rule), dispatch, pacing, recovery watchdogs, operator console (Built (mock, simulated aircraft))
3.  **3 · Bridge — navi_bridge.py (pymavlink)**: Checks fence, range, height; confirms every command; 1 Hz GCS heartbeat; 2 Hz telemetry (Built, tested on fake autopilot)
4.  **4 · Aircraft — F405 + ArduPilot**: Stabilises the F450, flies GPS targets, own failsafes (RC, battery, EKF, fence, GCS) (Being assembled)

*Links: Web API + WebSocket · JSON lines · MAVLink · ESP-01 Wi-Fi (SiK 433 later)*

**Safety pilot with FlySky FS-i6 → iA6B (iBUS, 2.4 GHz): an independent link that overrides everything**

The visitor's phone never talks to the drone. The ground station decides *what* the drone should do; the bridge turns that into MAVLink after safety checks; ArduPilot does all the actual flying. There is no flight-control code in the project, and no companion computer on the aircraft.

### Key design decisions

| Decision                                  | Detail                                                                                                                   |
|-------------------------------------------|--------------------------------------------------------------------------------------------------------------------------|
| Zero onboard companion computer           | Path planning, graph traversal and pacing run on the ground station; no extra payload, lower cost, longer battery life   |
| Standard GPS, adapted                     | 2.5–5 m accuracy (not RTK cm-level), compensated by a ~15 m lead, 5 m × 5 m landing zones, graph snapping, hold on doubt |
| Phone GPS for the visitor                 | Browser Geolocation API over HTTPS; filtered and route-matched on the server (section 13)                                |
| Zero-install                              | QR code at a kiosk/pad opens the web app; no account; location only on request                                           |
| Two independent links                     | Telemetry (Wi-Fi now, SiK later) for the app; RC radio for the pilot. Either can fail without losing the aircraft        |
| Onboard failsafes mirror ground watchdogs | GCS loss, RC loss, battery, EKF and fence failsafes run in ArduPilot so they work if the laptop dies                     |
| Same-origin deployment                    | App and API served together from the ground-station laptop over HTTPS on campus Wi-Fi; no public cloud                   |

## 8 · Hardware: airframe, components and parts list

![NAVI image](assets/img/cad-iso.webp) ![NAVI image](assets/img/cad-exploded.webp)

*CAD design model of the NAVI F450 (assembled and exploded). Renders of the design model, not photographs. CAD files in the repository: navi_f450.step / .stl / .glb, exploded variants, and navi_drone.py (the generating script).*

### Airframe summary

| Item                     | Detail                                                                                                                                                          |
|--------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Frame**                | F450, 450 mm diagonal wheelbase; glass-fibre top plate (116 × 116 mm) and bottom plate with integrated PDB (140 × 140 mm); red arms front (+X), white arms rear |
| **Propulsion**           | 4 × A2212 1000 KV brushless, 4 × SimonK 30 A ESCs (plain PWM, MOT_PWM_TYPE = 0), 1045 props (10 in, 4.5 in pitch). About 3 kg total thrust                      |
| **All-up weight**        | About 1.1–1.2 kg target with battery (weigh at stage 7; aim \< 1,200 g); hover expected at 40–60% throttle                                                      |
| **Endurance (estimate)** | 8–9 min hover on 2200 mAh; 10–13 min on the chosen 3300 mAh. Must be measured (section 9)                                                                       |
| **Layers**               | L1 Structure · L2 Propulsion · L3 Avionics (FC on M3 rubber grommets) · L4 Sensor mast and telemetry · L5 Power bay                                             |

### Parts being bought now (the current choice)

| Part              | Chosen item                                          | Shop                | Price (₹) | What it does                                                                       | Status                                               |
|-------------------|------------------------------------------------------|---------------------|-----------|------------------------------------------------------------------------------------|------------------------------------------------------|
| Frame kit         | F450 kit: frame + PDB, 4 motors, 4 ESCs, 4 props     | Robocraze           | 4,496     | Body, propulsion                                                                   | **Bought**                                           |
| Flight controller | BotWing F405 (ArduPilot target BOTWINGF405)          | Botlab              | 4,699     | Runs ArduPilot; built-in voltage/current sensing (no power module needed); 6 UARTs | Chosen. Ask Botlab: 30.5 mm holes? firmware shipped? |
| GPS + compass     | MicoAir M10G-5883 (u-blox M10 + QMC5883 compass)     | FPVStore            | 1,599     | Position and heading for Loiter, RTL, missions                                     | Chosen                                               |
| GPS mast          | APM folding GPS mount bracket                        | Robocraze           | 222       | Lifts GPS ≥ 10 cm above power wiring                                               | Chosen (Robu set ~₹150–300 as alternative)           |
| Battery           | Neurofly 3S 3300 mAh 35C, XT60                       | Robocraze           | 2,735     | The only energy source (11.1 V)                                                    | Chosen                                               |
| Charger           | IMAX B3 AC Pro (2S/3S balance, wall plug)            | Robu                | 349       | Safe balance charging                                                              | Chosen                                               |
| Voltage tester    | 1–8S LiPo cell checker / buzzer                      | Robu                | 109       | Per-cell check before and after flight                                             | Chosen                                               |
| Battery lead      | XT60 male pigtail 14 AWG × 2                         | Robu                | 170       | Battery connection to the PDB (one spare)                                          | Chosen                                               |
| Telemetry radio   | ESP-01 (ESP8266) running mavesp8266                  | Robu                | 139       | Wi-Fi MAVLink to the laptop (~50–100 m)                                            | Chosen                                               |
| Programmer        | CH340 USB ESP-01 programmer                          | Robu                | 79        | Flashes the ESP-01 (needs a GPIO0–GND jumper)                                      | Chosen                                               |
| ESP-01 adapter    | 3.3 V/5 V adapter board (240 mA LDO)                 | FlyRobo             | ~120      | Powers the ESP-01 safely from 5 V                                                  | Chosen (add 470 µF cap if it browns out)             |
| RC radio          | FlySky FS-i6 + **iA6B** receiver (not iA6)           | DNA Tech or similar | ~5,430    | Pilot override, arming, modes; iBUS                                                | Needed before stage 6/10                             |
| Consumables       | Wire, heat-shrink, foam tape, zip ties, nylon screws | Any                 | 300–500   | Assembly                                                                           | Buy                                                  |
| Shipping          | Botlab, FPVStore, FlyRobo (Robocraze free)           | —                   | 150–350   | —                                                                                  | —                                                    |

- **≈ ₹20,150** — parts subtotal
- **≈ ₹20,600–21,000** — likely total incl. consumables and shipping (≈ ₹16,000 still to spend)
- **≈ ₹25,500** — with a SiK 433 MHz pair later (≈ ₹4,600)

**Not needed:** a separate power module (the BotWing senses battery voltage and current), an XD-42 breadboard supply, a plain ESP-01 breakout. **Later:** SiK 433 MHz 100 mW *pair* (e.g. Evelta ReadytoSky kit ₹4,610; Zbotic ₹4,651), 100 mW not 500 mW, both radios 433 MHz; spare props (2–3 pairs, ₹300–450), LiPo bag, spare motor (₹479), tall landing legs (₹300–500) if the battery does not clear the ground, a second battery.

**Why above ₹15k:** the FS-i6 + iA6B costs ≈ ₹5,400 at trusted shops (the plan assumed ₹3,000–3,600), the BotWing is ≈ ₹2,000 more than a basic F405, and the 3300 mAh pack costs more than a 2200 mAh one. **Ways back toward ₹15–16k:** borrow an FS-i6 for now (saves ≈ ₹5,400; needed only from the receiver/setup stages), and consolidate orders per shop to cut shipping.

### The ₹15,000 plan (still shown on the website, deck and checklist)

| Item                        | Plan (₹)                       |
|-----------------------------|--------------------------------|
| F450 kit (bought)           | 4,496                          |
| F405 FC on ArduPilot's list | 2,000–2,600                    |
| NEO-M8N GPS + compass       | 1,300–1,700                    |
| FS-i6 + iA6B                | 3,000–3,600                    |
| 3S 2200 mAh 25C XT60        | 1,400–1,800                    |
| Charger + checker           | 600–900                        |
| Power module (V/I)          | 350–500                        |
| ESP-01 + XT60 + wiring      | 450–650                        |
| **Total**                   | **13,596–16,246 (mid 14,850)** |

### Shopping notes

- Buy only from trusted shops (ElectronicsComp was rejected). Chennai shops exist, but online prices are usually as low, with clear returns.
- One Robocraze order (battery, mast; free shipping) and one Robu order (charger, tester, XT60s, ESP-01, programmer). Check XT60, 3S, iA6B (not iA6) and the FC's ArduPilot page before paying.

## 8a · Component reference (design model)

| \#  | Part                   | Layer      | Does                                                                            | Verify                                                       |
|-----|------------------------|------------|---------------------------------------------------------------------------------|--------------------------------------------------------------|
| 01  | Top plate              | Structure  | Carries the avionics stack: FC on dampers, receiver, telemetry, GPS mast base   | Screw torque and arm alignment after first hard landing      |
| 02  | Bottom plate + PDB     | Structure  | Copper traces carry battery current to the four ESC pads                        | Continuity / short check before first battery                |
| 03  | Arms ×4                | Structure  | Carry motors; route ESC power; red = front                                      | Squareness; prop clearance to mast and antennas              |
| 04  | Landing gear           | Structure  | Lifts the under-slung battery off gravel and grass                              | Clearance under battery; tip-over margin                     |
| 05  | A2212 1000 KV ×4       | Propulsion | Independent speed control holds attitude and position                           | Spin direction props-off; heat after timed hover             |
| 06  | 1045 props ×4          | Propulsion | 2 CW + 2 CCW; orange front pair shows heading                                   | Balance; fit only after props-off failsafe tests pass        |
| 07  | 30 A ESCs ×4           | Propulsion | DC to 3-phase drive from FC PWM                                                 | Calibrate once; all four start together                      |
| 08  | F405 flight controller | Avionics   | ArduPilot: stabilisation, EKF, AUTO/GUIDED, fence, failsafes, MAVLink           | Accel/compass/radio calibration; every failsafe on the bench |
| 09  | M3 rubber grommets     | Avionics   | Soft-mount the FC so vibration does not corrupt the IMU                         | Vibration logs / FFT after first hovers                      |
| 10  | GPS + compass on mast  | Sensors    | Position (2.5–5 m) and heading; arrow forward                                   | Spot-check at 5–6 known graph nodes                          |
| 11  | Telemetry radio        | Sensors    | MAVLink to the ground station (ESP-01 now, SiK 433 later)                       | Range test; GCS-loss failsafe                                |
| 12  | iA6B receiver          | Sensors    | Pilot's independent 2.4 GHz link over iBUS                                      | Transmitter-off test props-off; confirm RTL                  |
| 13  | 3S LiPo                | Power      | 11.1 V, XT60, strapped centrally under the frame                                | Timed hover to failsafe; capacity check per pack             |
| 14  | V/I sensing            | Power      | Battery voltage and current for low-battery failsafes (on-board on the BotWing) | Calibrate against a multimeter (within 0.1 V)                |

## 9 · Wiring and ArduPilot configuration

### Motor layout (ArduPilot Quad X, viewed from above, front at top)

| Position    | Motor | Spin | FC output |
|-------------|-------|------|-----------|
| Front right | M1    | CCW  | 1         |
| Rear left   | M2    | CCW  | 2         |
| Front left  | M3    | CW   | 3         |
| Rear right  | M4    | CW   | 4         |

FRAME_CLASS = 1 (Quad), FRAME_TYPE = 1 (X). Wrong spin: swap any two of the three motor wires. CCW props on M1/M2, CW on M3/M4.

### Connections

| Device            | Connection                                                                                                | ArduPilot setting                                                                                                    |
|-------------------|-----------------------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------|
| Battery           | XT60 pigtail to PDB: red +, black −. Continuity test + to − must not beep                                 | BotWing: on-board V/I sensing; set BATT_MONITOR for the board, enter 3300 mAh, check voltage vs multimeter           |
| ESCs              | Signal to outputs 1–4 per table; if ESCs have BEC red wires, use one or none                              | MOT_PWM_TYPE = 0; "all at once" ESC calibration, props off                                                           |
| GPS (MicoAir M10) | G–GND, V–5V, R–TX, T–RX of the GPS UART (BotWing default GPS port is SERIAL6), C–SCL, D–SDA               | SERIALx_PROTOCOL = 5 (GPS); compass via I²C; set orientation with automatic compass orientation                      |
| Receiver (iA6B)   | iBUS servo port → FC RX pad: signal, 5 V, GND; antennas at 90°                                            | SERIALx_PROTOCOL = 23 (RCIN)                                                                                         |
| ESP-01 telemetry  | Through the 3.3 V adapter: VCC–5V, GND–G, TX–RX, RX–TX of a free UART. Never feed the ESP-01 5 V directly | SERIALx_PROTOCOL = 2 (MAVLink 2), SERIALx_BAUD = 921 (921600, mavesp8266 default). Laptop joins ESP Wi-Fi; UDP 14550 |
| SiK 433 (later)   | Same UART: 5V, GND, TX→RX, RX→TX (solder to pads; kits ship with Pixhawk plugs)                           | SERIALx_PROTOCOL = 2, SERIALx_BAUD = 57 (57600); matched NetID                                                       |

> UART numbering differs between boards. Confirm every assignment against the BotWing F405 ArduPilot hardware page before wiring. Flash via DFU/BOOT with the BOTWINGF405 `with_bl.hex` (or the .apj in Mission Planner if the board already has an ArduPilot bootloader).

### RC (FS-i6, 6 channels)

- Functions setup → Aux. channels: SwC (3-position) on channel 5, SwD on channel 6.
- Channel 5 flight modes: Stabilize, Alt Hold, Loiter. Channel 6: RTL (RC6_OPTION = 4).
- FS-i6 System → RX setup → Failsafe: channel 3 (throttle) to its lowest value so signal loss reads below FS_THR_VALUE (975).

### Failsafe parameters (stage 9, props off)

| Parameter                       | Value             | Effect                                                                                                        |
|---------------------------------|-------------------|---------------------------------------------------------------------------------------------------------------|
| FS_THR_ENABLE / FS_THR_VALUE    | 1 / 975           | RC signal lost → RTL                                                                                          |
| BATT_LOW_VOLT / BATT_FS_LOW_ACT | 10.5 / 2          | 3.5 V/cell → RTL                                                                                              |
| BATT_CRT_VOLT / BATT_FS_CRT_ACT | 10.2 / 1          | 3.4 V/cell → land in place                                                                                    |
| FS_GCS_ENABLE                   | 1                 | Ground station / bridge link lost → RTL (set once telemetry fitted; fly within half the measured Wi-Fi range) |
| FS_EKF_ACTION                   | 1                 | Bad position estimate → land                                                                                  |
| FENCE_ENABLE / TYPE / ACTION    | 1 / 7 / 1         | Altitude + circle + polygon fence; breach → RTL                                                               |
| FENCE_RADIUS / FENCE_ALT_MAX    | 500 / 30          | Metres from home / above home                                                                                 |
| RTL_ALT                         | 2000              | 20 m return height (check tallest nearby building; keep below fence ceiling)                                  |
| WPNAV_SPEED                     | 500 → 1000 → 1500 | 5 m/s first flights; 10 m/s after stage 11 (NAVI Drop Standard); 15 m/s (Express) only after testing          |
| ARMING_CHECK                    | 1                 | All pre-arm checks on; never disable to make it arm                                                           |

## 10 · Endurance and the 350 m leg limit

The leg limit is the single most important design number. It is **derived, not chosen**: estimated flight time with payload, a 0.8 m/s design walking speed (the slow end for visiting parents), a 15% dwell allowance for stopping and looking around, and a 25% battery reserve.

| Route length | At 0.8 m/s | At 1.0 m/s | At 1.3 m/s | Verdict (≈ 11 min available)                   |
|--------------|------------|------------|------------|------------------------------------------------|
| 1500 m       | ~45 min    | ~36 min    | ~28 min    | Not feasible; also beyond visual line of sight |
| 700 m        | 21.0 min   | 16.8 min   | 12.9 min   | Not feasible at any walking speed              |
| 600 m        | 18.0 min   | 14.4 min   | 11.1 min   | Only for a brisk walker                        |
| 460 m        | 13.8 min   | 11.0 min   | 8.5 min    | Feasible at 1.0 m/s                            |
| **350 m**    | 10.5 min   | 8.4 min    | 6.5 min    | **Feasible at the 0.8 m/s design floor**       |

Walking ETA used in the app: distance ÷ 0.8 m/s × 1.15 (350 m → 8 min 23 s). The coverage planner checks each leg against a 660 s battery budget including 90 s for launch and landing and any return flight at 3 m/s.

The original derivation assumed an S500 with a 3300 mAh pack (12–16 A hover, 10–11 min bare, ~8 min with a companion computer). On the F450 with no companion computer, estimates are 8–9 min on 2200 mAh and 10–13 min on the chosen 3300 mAh, so 350 m has margin, but it stays **provisional**. The timed hover to failsafe with the real payload replaces the estimate; if a pack delivers less than rated capacity (old packs often give 60–70%; at 65% the limit falls to ≈ 230 m), the leg limit and pad network must be recomputed (`legLimitM` in `app/js/config.js`, then `tools/gen-pads.mjs` and `tools/coverage-report.mjs`).

Engineering limits: hover throttle should stay below about 60% (otherwise overloaded, poor endurance and wind handling); vibration within ArduPilot's band (VIBE \< 30 m/s²) or the EKF may reject GPS.

## 11 · Campus data and analysis

![NAVI image](assets/img/campus-live-map.webp)

*Campus flight graph, destinations and pads as shown on the website and app.*

| Item                         | Detail                                                                                                                                                                                                                                                                                                                       |
|------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Path graph source**        | VIT Chennai Wayfinder routing graph (/data/path.json): 278 waypoints, adjacency lists, 36 building entrances, vehicle one-way constraints (kept but ignored for flight). Nodes 276–277 had blank lat/lon and were reconstructed exactly from the local metre grid (origin node 0, east/south axes, 1 unit = 1 m)             |
| **Boundary**                 | OpenStreetMap way 336095563 (amenity=university), closed way of 36 vertices; © OpenStreetMap contributors, ODbL 1.0                                                                                                                                                                                                          |
| **Flight graph**             | 260 nodes retained (17 off-campus approach-road nodes removed: 1–6, 108, 179–182 along Vandalur–Kelambakkam Road; 242–247 to the south; node 0 is a datum with no links). One connected component; all 36 destinations reachable                                                                                             |
| **Segments**                 | Source: 303 segments, 8.24 km (full 278-node survey). Recomputed on the 260-node flight graph: 286 segments, 6.98 km. Segment length min 1.4 m, median 20.8 m, max 383.7 m (127–182, removed with off-campus node 182)                                                                                                       |
| **Campus extent**            | 42.2 ha; ≈ 991 m N–S × 1,236 m E–W; perimeter 4,266 m; centre 12.8425 N, 80.156 E                                                                                                                                                                                                                                            |
| **From the main gate alone** | Median 453 m, max 1,264 m (to E Block Hostel); only 12 of 36 destinations within one 350 m leg, so a single launch point is not viable                                                                                                                                                                                       |
| **Geofence**                 | 37 of 278 nodes lie outside the OSM polygon: 17 genuinely off campus, 26 are real perimeter paths 2–40 m outside (hand-traced boundary). Rule: breach = more than 40 m outside the polygon (ray-casting point-in-polygon + point-to-segment distance). 12 nodes within 25 m of the edge, 9 within 4 m (node 169 on the line) |
| **Coordinate check**         | Wayfinder coordinates agree with OSM to within a few tens of metres, no systematic offset. Not verified to centimetre level; GPS spot-check at 5–6 nodes outstanding                                                                                                                                                         |
| **Classification gap**       | No footpath/road or forbidden-edge data yet, so plans say "route inspection pending" and never claim "sidewalk only". The planner already honours forbidden edges and penalties once supplied                                                                                                                                |

### The 36 destinations by category

| Category           | Destinations                                                                                                                                               |
|--------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Academic           | Academic Block 1, Academic Block 2, Academic Block 3, Academic Block 4, Academic Block 5, Admin Block, Alpha Block, North Square, Omega Block, Sigma Block |
| Administration     | Site Office, Transport Office                                                                                                                              |
| Auditorium         | Mahatma Gandhi Auditorium                                                                                                                                  |
| Hostel             | A Block Hostel, B Block Hostel, C Block Hostel, D Block Hostel, E Block Hostel, F Block Hostel                                                             |
| Laboratory         | VIT-SEDAXIS                                                                                                                                                |
| Sports             | Basketball Court, Cricket Ground, Football Ground, Ground, GymKhaana, Swimming Pool, Tennis Court, Volleyball Court                                        |
| Visitor Facilities | 2nd Gate, Gazebo, Guest House, Main Gate, Staff Parking 1, Staff Parking 2, Student's Parking, Student's Parking 2                                         |

## 12 · Launch pads and the 95% guided-coverage rule

### From six pads to forty-five

**Six source pads** came from a greedy set cover over the real graph: the fewest nodes such that every destination is one ≤ 350 m leg from some pad. Longest single leg: 316 m (to VIT-SEDAXIS). All six sit inside the boundary at 33–190 m clearance (Gate Pad tightest). But a pad near the destination does not guide the visitor *from* where they start: with six pads, only **3 of 35** routes from the Main Gate were at least 95% drone-guided.

The 95% rule now drives the network. `tools/gen-pads.mjs` keeps the six source pads, adds candidates at the outdoor entrance of the Guest House, VIT-SEDAXIS, every academic block, every hostel and every gate, then adds entrance, junction and path-node candidates greedily only where trips would otherwise fall below 95%. The count is an output, not a target.

- **45** — proposed pads
- **6** — original source pads
- **34** — building-entrance pads
- **2 + 3** — gate + path-junction pads
- **1,580 / 1,580** — evaluated trips qualify
- **35 / 35** — Main Gate routes (was 3 / 35)

### Pad tiers

| Tier                    | What                                                                                           | Cost                     | Status      |
|-------------------------|------------------------------------------------------------------------------------------------|--------------------------|-------------|
| 1 · Marked pads         | A marked 5 m × 5 m spot and a graph coordinate; a team member carries aircraft and spare packs | Negligible               | Adopted     |
| 2 · Staffed swap points | Same pads plus a box of charged packs                                                          | ₹2,000–5,000             | Upgrade     |
| 3 · Autonomous docks    | Precision landing, contact charging, enclosures, mains power                                   | ≈ ₹80,000 and a semester | Future work |

### How a journey is planned

1.  For each usable start pad near the origin, run a shortest-path search over feasible pad-to-pad legs (each leg and every edge ≤ 350 m, fits one battery, stays inside the 40 m buffered boundary). Relaunching at a pad requires handoff support (a staffed battery swap with one aircraft).
2.  Finish with a guided final leg to the entrance (the aircraft flies back to land) or land at a pad and leave an unguided final approach.
3.  Rank candidates by: constraints met → planned coverage ≥ 95% (unrounded) → fewest unguided metres → shortest total walk → fewest legs → least flight time.
4.  Total walk must be ≤ max(1.3 × shortest walking route, shortest + 60 m), so a long guided detour cannot inflate the percentage. A leg is never split at an invented point.

**Measurement.** coverage = 100 × guided ÷ (guided + unguided), from the plan's own segment lengths (initial transfer, guided legs, final approach, off-graph walk). Waiting counts as time, not distance. During a trip, observed coverage counts movement as guided only while guidance is confirmed active; handoffs, lost links, RC control or being off-route count as unguided. Both planned and observed values appear at arrival.

**If no plan qualifies** the app names the cause (no aircraft, unavailable pad, no handoff crew, long start transfer or final approach, infeasible leg chain, excessive detour, no walking route), suggests where a pad would close the gap, and keeps walking directions available, labelled "not drone-guided".

Every pad is **"Proposed pad: placement pending inspection"**. D and E Block Hostel share entrance node 189 and therefore one candidate (flagged shared). The full table is in Appendix A.

## 13 · Algorithms

| Algorithm            | How it works                                                                                                                                                                                                   |
|----------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Segment length       | Haversine per edge at runtime, summed along the path; editing a coordinate updates every distance, time and battery estimate                                                                                   |
| Routing              | Dijkstra over the adjacency list; road edges can carry a cost multiplier so footpaths win; forbidden edges excluded                                                                                            |
| Leg planning         | Pad-to-pad leg chains with the 95% rule (section 12); the earlier greedy leg splitter broke at the last node before 350 m                                                                                      |
| Pad placement        | Greedy set cover (six pads), then greedy coverage-driven additions (45 pads)                                                                                                                                   |
| Geofence             | Local tangent-plane metre frame; ray-casting point-in-polygon + distance to edges; every route vertex and segment checked; breach \> 40 m outside                                                              |
| Phone-fix validation | Reject invalid coordinates/accuracy/timestamps, replays and out-of-order sequence numbers, accuracy \> 100 m                                                                                                   |
| Velocity filter      | Implied speed after subtracting half of both fixes' accuracy must be ≤ 3 m/s; three mutually consistent rejected fixes re-anchor                                                                               |
| Route matching       | Project onto the active route within a continuity window; \> max(30 m, 1.5 × accuracy) = off-route (not snapped); two candidates within 4 m but \> 25 m apart along the route = ambiguous (keep last progress) |
| Pacing hysteresis    | Along-route distance (not straight-line). Target lead ≈ 15 m. Hold when lead \> 22 m or the visitor is still (\< 0.15 m/s) for 4 s; resume only below 17 m after 2 s of movement                               |
| Freshness            | Four separate ages: last valid phone fix, last fix confirmed by the ground station, last ground-station message, last aircraft telemetry. A heartbeat never refreshes location                                 |
| Staleness            | \> 30 s without a valid fix: hold and warn; \> 60 s: return to pad (suspended while paused, up to 5 min)                                                                                                       |
| Drop-point snapping  | NAVI Drop snaps the phone fix to the nearest safe drop point (entrance or pad site) within 150 m; never lands on the raw fix                                                                                   |

## 14 · The NAVI visitor app

![NAVI image](assets/img/app-v1-home.webp) ![NAVI image](assets/img/app-v1-route.webp)

*Home screen (campus map with pads; start by location, place, map pin or pad QR; NAVI Drop) and a planned route from Gate Pad to Academic Block 1: 406 m walk, 100% planned drone-guided coverage.*

A zero-install Progressive Web App (`app/`, plain ES modules, no build step). Demo: [sayanjeet-s211.github.io/navivit/app](https://sayanjeet-s211.github.io/navivit/app/).

### The visitor flow (screens A–H)

1.  Set a starting point: measured location, choose a place, pin on the map (with nudge buttons) or scan a pad QR (`?pad=<id>`, known IDs only). Outside-campus handling.
2.  Search the 36-destination directory (category chips, favourites).
3.  Preview the route: walk distance, ETA, planned guided coverage, guided vs unguided metres, legs and handoffs, solid (guided) vs dotted (unguided) lines.
4.  Request a guide (idempotent; optional slide-to-confirm). Dispatch states: QUEUED → AWAITING_OPERATOR → APPROVED → MEET_AT_PAD → READY (or DECLINED / UNAVAILABLE / CANCELLED).
5.  Share location (explained first: what, why, with whom, how long). Sharing shows "active" only after the ground station acknowledges a sample.
6.  Guidance HUD: pacing reticle (cyan → amber when holding, with the reason in words), lead bar, sky pointer (bearing, distance, look-up angle), telemetry ribbon, "Wait for me", end, emergency stop.
7.  Handoffs: "Waiting for the next leg. Wait here. Guidance will continue after the handoff."
8.  Arrival only after the server confirms landing: chime (after a prior tap), vibration where supported, planned and observed coverage, Finish / Choose another / feedback.

### Modes

| Part                                | Demo mode                        | Live with mock server                  | Live with real ground station (future)                  |
|-------------------------------------|----------------------------------|----------------------------------------|---------------------------------------------------------|
| Campus graph, pads, boundary        | Real data                        | Real data                              | Real data                                               |
| Planning, ETA, leg and fence checks | Real computation                 | Real, server-authoritative             | Same                                                    |
| Visitor position                    | Simulated walker                 | Phone watchPosition()                  | Same                                                    |
| Dispatch, pacing, recovery          | Core in the page                 | Same core on the server                | Team ground station                                     |
| Aircraft telemetry                  | Simulated, labelled "demo value" | Simulated, "Live · simulated aircraft" | MAVLink bridge to ArduPilot                             |
| Commands                            | In-page simulation only          | Mock server simulation only            | Ground station → bridge → MAVLink; RC stays independent |

A failed live connection becomes **Disconnected** (planning estimates only, no guide requests) and never falls back to simulated telemetry. Nothing in `app/` can arm, launch or control a real aircraft; demo mode never sends flight commands to real equipment.

### Alerts and safety behaviour in the app

- Alerts: permission denied, location unavailable, poor accuracy, stale position, ground link lost, aircraft telemetry lost, wake lock released/unsupported, off-route, rejected command, low battery, GPS/EKF, geofence, operator handover/RC.
- Emergency stop is immediate (WebSocket priority + POST), no hold-to-confirm; if unacknowledged: "Could not confirm the request. Stay clear of the aircraft and contact the operator." RTL success is never shown from the click.
- "Wait for me" shows "Pause requested…" until confirmed and suspends the stale countdown for up to 5 min. Resume needs a fresh fix.
- Screen Wake Lock during visible guidance (phones throttle GPS when locked); banner when unsupported.

### Privacy

Planning needs no permission or account; location is requested only on "Use my location" or "Share my location". A pinned start is never sent as a live fix. Nothing goes to analytics or a public cloud. Session tokens live in memory only and never appear in URLs or logs; the server logs method, path, status and time, never bodies or positions. Finish stops the watch and stream, releases the wake lock and clears session data.

### Design and budget

Dark and daylight themes; Space Grotesk / Inter / JetBrains Mono (self-hosted); Leaflet 1.9.4 with path-only map by default and Esri satellite / OSM tiles online; 390 × 844 first, tested 320–1024 px and landscape; ≥ 44 px targets; reduced-motion support. First load ≈ 283 KB gzip (budget \< 2 MB). Service worker caches the shell and data for offline use.

## 15 · NAVI Drop: small-item delivery

| Aspect          | Design                                                                                                                                                                                                                        |
|-----------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| What            | Small items: paracetamol, ORS, plasters, first-aid pouch, sealed dry cup noodles, document envelope                                                                                                                           |
| Weight          | 80 g box; 300 g limit including the box (weight bar in the app)                                                                                                                                                               |
| Pickup          | Every delivery is loaded and launched at the **Central Pad**, the single pickup spot (V Mart, Sigma Block was an earlier choice)                                                                                              |
| Deliver to      | "Use my location" (phone GPS) or "Pick on map", like a food-delivery app; snaps to the nearest safe drop point (entrance or pad site) within 150 m and shows the walk to it; or choose from a list. Outside campus is refused |
| Range           | Drop points beyond 500 m along the paths are blocked with the reason (line of sight, RC range). 32 of 36 destinations are within 500 m of the Central Pad                                                                     |
| Speed           | Cruise speed, not walking pace. **Standard** 10 m/s (ArduPilot default WPNAV_SPEED 1000). **Express** 15 m/s (≈ top speed of this F450 with the box; WPNAV_SPEED 1500 after test flights; ≈ 40 m to stop)                     |
| Order lifecycle | Placed → operator-approved → loading → flying → landed → delivered → back at Central Pad                                                                                                                                      |
| Handover        | On landing, a 4-digit pickup code; hold a button to open the box. The latch (SERVO9) only opens on the ground                                                                                                                 |
| Operator        | Approve or decline each order (when auto-approve is off); recall during the outbound flight (drone returns from where it is; customer told nothing was delivered)                                                             |
| Honesty         | Weights, times, battery and telemetry are simulated or typical values, and the screens say so                                                                                                                                 |

## 16 · Operator console and mock ground station

**Operator console** (`app/operator.html`): sessions and requests, approve/decline, pad readiness and handoff crews, aircraft availability, auto-approve, RC-takeover flag, fault injection on the simulated aircraft, operator-device position handover, NAVI Drop deliveries (approve, decline, recall). Works in demo mode with no server when the visitor app is open in another tab of the same browser. Online: [/navivit/app/operator.html](https://sayanjeet-s211.github.io/navivit/app/operator.html).

**Mock ground station** (`app/server/gcs-mock.mjs`, Node 18.17+, no dependencies): serves the app, a REST API and a WebSocket stream, using the same core as the page and a **simulated aircraft**. Security: CSP, nosniff, no-referrer, geolocation=(self), frame denial, HSTS with TLS, Origin checks, rate limits, 16 KB body cap, operator token optional (`--operator-token`).

| Method & path                             | Purpose                                                                                                                                                    |
|-------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------|
| GET /api/health · /api/campus · /api/pads | Service info, versioned dataset, pad readiness                                                                                                             |
| POST / DELETE /api/visitor-sessions       | Short-lived scoped session; closing sends an airborne aircraft home                                                                                        |
| POST /api/routes/preview                  | Authoritative plan with routeId and coverage                                                                                                               |
| POST /api/guide-requests                  | Idempotency-Key; retries return the same request                                                                                                           |
| POST /api/sessions/:id/cancel · /actions  | Cancel before take-off; pause/resume/end/abort with commandId (never executed twice)                                                                       |
| WS /api/sessions/:id/stream               | Auth as first message (token never in URL); snapshot, dispatch, mission, aircraft, sampleAck, command, alert, heartbeat; client samples and priority abort |
| /api/operator/…                           | Sessions, decisions, pads, auto-approve, RC, faults, samples, handover                                                                                     |

Mission statuses: meet, preflight, takeoff, leading, waiting, paused, operator, returning, landing, landed.

### Deployment plan

1.  **Now:** static demo on GitHub Pages (demo mode only).
2.  **Live trials:** ground-station laptop on the campus network serves both the PWA and the API over HTTPS (same origin, wss:), with a certificate for a real DNS name phones trust, split-horizon DNS on guest Wi-Fi, inbound 443 allowed and client isolation checked. QR says "connect to campus Wi-Fi".

## 17 · The MAVLink bridge to ArduPilot

| App wants                         | Bridge command | ArduPilot is told                                                                             |
|-----------------------------------|----------------|-----------------------------------------------------------------------------------------------|
| Take off                          | takeoff        | Preflight checks, GUIDED, arm, climb to 15 m (waits until reached)                            |
| Fly to a point / lead the visitor | goto           | Guided position target; resent as the route advances (≈ 15 m ahead of the visitor, every 1 s) |
| Standard / Express speed          | speed          | DO_CHANGE_SPEED (0.5–15 m/s)                                                                  |
| Pause, wait for me                | hold / resume  | LOITER, then back to GUIDED                                                                   |
| Recall / end guidance             | rtl            | Return to launch and land                                                                     |
| Emergency stop                    | abort          | RTL, or LAND in place if GPS/EKF unhealthy                                                    |
| Land here                         | land           | LAND (auto-disarm on the ground)                                                              |
| Open the Drop box                 | latch          | DO_SET_SERVO on SERVO9, only on the ground                                                    |
| Telemetry (2 Hz)                  | —              | HEARTBEAT, GLOBAL_POSITION_INT, SYS_STATUS, GPS_RAW_INT, EKF_STATUS_REPORT                    |

### Safety built in

- Every command is confirmed by COMMAND_ACK *and* an observed mode/arm change; otherwise an error is reported, never a pretend success.
- No arming unless started with `--allow-arm` (SITL or supervised flight only).
- Every target checked: inside boundary + 40 m buffer, ≤ 500 m from home, ≤ 30 m altitude.
- Take-off refused without 3D fix with ≥ 8 satellites, healthy EKF, battery ≥ 30%, inside the fence.
- GCS heartbeat every second so ArduPilot's GCS failsafe takes over if the bridge or link stops; link loss reported to the app.
- Each command runs on its own thread, so an abort never waits behind a take-off. The RC transmitter always overrides the bridge.

### Running it

| Stage                   | Command                                                                                                                                                                                                 |
|-------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| No hardware             | `python3 fake_ardupilot.py --out udpout:127.0.0.1:14550 &` then `python3 navi_bridge.py --connect udpin:127.0.0.1:14550 status`                                                                         |
| ArduPilot SITL          | Add `VIT=12.8430861,80.1544099,30,0` to locations.txt; `sim_vehicle.py -v ArduCopter -L VIT --console --map`; `navi_bridge.py --connect tcp:127.0.0.1:5760 --allow-arm demo --to 12.8444137,80.1524796` |
| ESP-01 Wi-Fi            | `navi_bridge.py --connect udpin:0.0.0.0:14550 status`                                                                                                                                                   |
| SiK radio (later)       | `navi_bridge.py --connect /dev/ttyUSB0 --baud 57600 status` (COMx on Windows)                                                                                                                           |
| From the ground station | `navi_bridge.py --connect … serve`: JSON lines on stdin/stdout; `server/bridge-client.mjs` wraps it for Node                                                                                            |

Status: 9 automated tests pass against the fake ArduPilot. Not yet run against SITL or the real aircraft. Next integration step: replace the simulated aircraft in `js/sim/groundstation.js` with bridge calls per mission phase.

## 18 · Safety design

### State machine

`SAFE → WARNING → HOLD → RETURN_TO_LAUNCH → EMERGENCY`

| State            | Meaning                                                             |
|------------------|---------------------------------------------------------------------|
| SAFE             | Guiding normally: visitor tracked, links up, inside the fence       |
| WARNING          | A signal is degraded; thresholds watched, no action yet             |
| HOLD             | Stop and loiter: the safe default on doubt                          |
| RETURN_TO_LAUNCH | Mission abandoned; fly the surveyed corridor back to a pad and land |
| EMERGENCY        | Navigation cannot be trusted; land vertically where it is           |

### Failsafe table

| Trigger                           | Primary response              | Secondary                                | Severity | How verified                                        |
|-----------------------------------|-------------------------------|------------------------------------------|----------|-----------------------------------------------------|
| GPS fix degraded / lost           | Position hold / loiter        | Land vertically if EKF failsafe triggers | High     | Bench props-off; GPS-denied test; RC takeover drill |
| Telemetry link dropped            | Loiter, wait for reconnection | RTL to origin pad                        | High     | Unplug ground radio in SITL, then field             |
| RC link dropped                   | RTL                           | Auto-land if battery low                 | High     | Transmitter-off test, props off first               |
| Visitor position stale \> 30 s    | Pacing controller holds       | RTL if still stale at 60 s               | Medium   | Simulation; SITL; walking volunteer                 |
| Battery below reserve             | Abort guidance                | RTL to nearest pad                       | High     | Bench voltage threshold; timed hover                |
| Geofence breach (\> 40 m outside) | Halt and hold                 | Return within the corridor               | High     | Fence export to ArduPilot; SITL breach              |

### Principles

- The safe default is always hold, then return; never continue on stale data.
- Waypoints are whitelisted: any target that is not a surveyed node is rejected before upload.
- Routes prefer verges and open ground; road edges carry a cost multiplier. The visitor walks the footpath, never the carriageway.
- No launch above the wind or rain threshold (checked before each trip). Daytime only, visual line of sight, ≥ 30 m from uninvolved people in early flights.
- Every failsafe is triggered deliberately and observed in testing, starting on the ground with propellers removed.
- The safety pilot holds the transmitter throughout; autonomy and a safety pilot are not in conflict (as with autonomous vehicles and a safety driver).
- LiPo care: charge in a LiPo bag on a non-flammable surface, never unattended; storage 3.8 V/cell; never below 3.5 V/cell in flight; discard swollen or hot packs; extinguisher or sand nearby; safety glasses when motors spin.

> **Permission and registration.** The Review 1 report recorded campus flight clearance under the ADAPT laboratory's registration. Since the project no longer uses ADAPT hardware, Phase 0 treats written campus permission and a check of the drone rules (e.g. DigitalSky registration for 250 g–2 kg) as an open gate to close before flying.

## 19 · Build checklist (12 stages)

The live checklist is a shared doc: [NAVI F450 Build Checklist](https://claude.ai/artifact/DrjJAoje3zw9cA9WoZ5GVq). Props stay off until stage 10; two people sign each stage.

| Stage                      | Key steps                                                                                                                                                                                                                                                      | Gate                                     |
|----------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|------------------------------------------|
| 1 · Inventory              | Check every part against the list; spin motors by hand; inspect arms, PDB and ESC wires                                                                                                                                                                        | Nothing damaged                          |
| 2 · Power wiring           | Tin pads; solder 4 ESCs and the XT60 pigtail (red +, black −); heat-shrink; continuity + to − must not beep                                                                                                                                                    | No shorts; polarity confirmed by checker |
| 3 · Frame and motors       | Red arms front; short motor screws with blue thread lock; zip-tie ESCs; top plate and legs; battery clears ground                                                                                                                                              | Square frame; nothing in prop paths      |
| 4 · Motor layout           | Label arms M1–M4 with spin direction (Quad X table)                                                                                                                                                                                                            | Labels match section 9                   |
| 5 · Flight controller      | Centre on grommets, arrow forward; ESC signals to outputs 1–4; battery sense; power wires away from FC and GPS                                                                                                                                                 | —                                        |
| 6 · Receiver               | iA6B away from ESCs, antennas at 90°; iBUS to an RX pad; bind                                                                                                                                                                                                  | Solid LED                                |
| 7 · GPS and compass        | Mast ≥ 10 cm above the PDB, arrow forward; UART + I²C; tidy wiring; weigh (\< 1,200 g)                                                                                                                                                                         | Weight recorded                          |
| 8 · Mission Planner setup  | Flash ArduPilot Copter for the board; frame type; UART protocols; accel, compass, radio calibration; FS-i6 channels; battery monitor; ESC calibration; motor test (order A–D, directions); save params                                                         | Every motor correct; params saved        |
| 9 · Failsafes              | Set the parameter table (section 9); FS-i6 throttle failsafe; test RC loss props-off; check RTL_ALT                                                                                                                                                            | Failsafe observed in Mission Planner     |
| 10 · First hover           | Props on (CCW M1/M2, CW M3/M4); 3D fix 8+ sats; 1–2 m hover 30 s; motors warm not hot; VIBE \< 30; 40–60% throttle; record hover time                                                                                                                          | Steady hover; vibration OK               |
| 11 · Alt Hold, Loiter, RTL | Alt Hold 3 m; Loiter 5 m (redo compass if toilet-bowling); out to 20 m and 50 m; RTL from 30 m; RC failsafe in the air; fence test; flight log                                                                                                                 | Repeatable, no intervention              |
| 12 · Telemetry and bridge  | Bridge in SITL first; flash ESP-01 (mavesp8266); wire via adapter; SERIAL protocol 2, baud 921; UDP 14550; range check (fly within half); FS_GCS test; bridge status; first 30 m bridge flight then RTL; raise WPNAV_SPEED only after clean flights; SiK later | Bridge flight completed                  |

## 20 · Testing and verification status

| Suite                          | Result              | Covers                                                                                                                                                                                                                                                                                    |
|--------------------------------|---------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| app tests/core.test.mjs        | 25 / 25 pass        | Dataset import and invalid data; ETA; metre fence; forbidden/penalty edges; leg limit; filter, velocity, re-anchor, off-route, freshness; idempotency; dispatch and command lifecycle; stale boundaries 29.5 / 30.6 / 60.6 s; abort during telemetry loss; handover; landing confirmation |
| app tests/coverage.test.mjs    | 17 / 17 pass        | 95% arithmetic and rounding; required pads; Gate ↔ Guest House / SEDAXIS / every block and hostel; manual and off-graph origins; no aircraft; missing crew; unavailable pad; detour limit; multi-leg simulated trip; interrupted guidance                                                 |
| app tests/server.test.mjs      | 8 / 8 pass          | Health; static isolation and traversal; cross-origin refusal; validation; idempotency; session isolation; operator auth; WebSocket auth, acks, replay; HTML escaping                                                                                                                      |
| app tests/e2e.mjs (Playwright) | 34 / 34 checks      | Demo journey; multi-leg with handoffs; sharing ack; pause/resume; stale alert; emergency-stop wording; live mode against the mock server; disconnected mode; offline shell; hostile QR parameters                                                                                         |
| tools/coverage-report.mjs      | 1,580 / 1,580 trips | Every pad and entrance as origin × all 36 destinations                                                                                                                                                                                                                                    |
| tests/budget.mjs               | 282.7 KB gzip       | First-load size (31 files)                                                                                                                                                                                                                                                                |
| bridge test_bridge.py          | 9 tests pass        | Against fake_ardupilot.py                                                                                                                                                                                                                                                                 |

### What is computed, estimated or absent

**Computed and reproducible**

- 42.2 ha campus, 4,266 m perimeter
- Path network figures; 260 nodes; one component
- Gate distances: median 453 m, max 1,264 m
- Six-pad set cover; longest leg 316 m
- 45 pads; 1,580/1,580 trips ≥ 95%
- 37 nodes outside polygon; 12 within 25 m
- All routing, leg and fence results

**Estimated, not measured**

- Flight time (8–9 / 10–13 min) and so the 350 m limit
- 0.8 m/s design walking speed
- Coordinates from a 3D model (not RTK survey)
- Flat 15 m cruise altitude
- Phone GPS error (≈ 7–13 m), pacing thresholds
- NAVI Drop speeds, weights and times
- Costs: estimates until paid

**Not present yet**

- Any flight test
- Real aircraft telemetry (all simulated, labelled)
- Bridge against SITL or hardware
- Tests on real Android / iOS phones, screen readers, campus Wi-Fi and certificates
- Pad site inspections
- Footpath / road classification

Two early defects found and fixed: a startup crash from `<div id="map">` creating a global `window.map`, and a crash on unknown destination names.

## 21 · Roadmap and next actions

| Phase                       | Work                                                                                                                  | Gate                                                     | Status          |
|-----------------------------|-----------------------------------------------------------------------------------------------------------------------|----------------------------------------------------------|-----------------|
| 0 · Approvals & procurement | F450 kit bought; written campus permission; check registration rules; buy FC, GPS, battery, charger, radio, telemetry | Permission held; flight electronics in hand              | **In progress** |
| 1 · Assembly & bench        | Build, wire, flash ArduPilot, calibrate, failsafes props-off (checklist stages 1–9)                                   | All calibrations pass; failsafes verified on the bench   | Pending         |
| 2 · Manual flight & tuning  | Manual hovers in open ground; vibration log review; timed hover to failsafe                                           | Steady hover; acceptable vibration; measured flight time | Pending         |
| 3 · GPS autonomy            | GPS mast; tune Loiter and RTL; node-to-node missions without visitors                                                 | Repeatable route flight without intervention             | Pending         |
| 4 · Human pacing validation | Pacing in ArduPilot SITL, then field trials with walking volunteers                                                   | Pacing validated in SITL before any live trial           | Pending         |
| 5 · Full integration        | App ↔ bridge, phone position intake, NAVI Drop trials, SiK link, fault-injection drills                               | Every failsafe observed; successful guided trips         | Pending         |

### Immediate next actions

1.  Order the chosen parts (section 8), grouped by shop; ask Botlab about the BotWing's mounting holes and shipped firmware.
2.  Get written campus flight permission and confirm the registration position.
3.  Run the bridge against ArduPilot SITL at the VIT start location while parts arrive.
4.  Build stages 1–9 with two people per stage; then first hover and the timed hover.
5.  Recompute the leg limit and pads from the measured endurance; inspect pad sites.
6.  Replace the simulated aircraft in the ground station with the bridge; first 30 m bridge flight.
7.  Update the website, deck and checklist to the chosen parts and ≈ ₹20.6k budget.
8.  Verify the app on real Android and iOS phones on campus Wi-Fi with a trusted certificate.

## 22 · Risks and outstanding measurements

| Risk                      | Cause                                              | Mitigation                                                                        |
|---------------------------|----------------------------------------------------|-----------------------------------------------------------------------------------|
| Crash during learning     | Inexperienced first flights                        | Simulator practice; low and slow in open ground; spare props and motor            |
| Budget overrun            | Real prices above estimates (now ≈ ₹20.6k vs ₹15k) | Buy in order (hover first); borrow the RC radio; consolidate shipping             |
| GPS accuracy              | 2.5–5 m without RTK                                | 15 m lead; 5 m pads; graph snapping; hold on doubt                                |
| Endurance                 | Unknown until measured                             | Measure early; recompute leg limit and pads                                       |
| Phone position noise      | ≈ 7–13 m on phones                                 | Validation, velocity filter, route matching, hysteresis; operator device fallback |
| Screen lock               | Phones throttle location when locked               | Wake lock and prompts; hold on stale data                                         |
| Link loss                 | ESP-01 Wi-Fi only ≈ 50–100 m                       | Fly within measured range; GCS failsafe; independent RC; SiK later                |
| Vibration                 | Poor mounting corrupts IMU data                    | Rubber grommets; check VIBE logs before autonomy                                  |
| Wind                      | Slow lead flight is the hardest case               | Measure hold error vs wind; launch threshold                                      |
| Obstructions              | Cables and canopy over roads; GNSS multipath       | Per-segment obstruction survey and altitude                                       |
| Permission / registration | Conditions not yet confirmed in writing            | Get written permission early                                                      |
| Timeline                  | Drone not ready before a review                    | Ground robot runs the same software as a backup demo                              |

### Measurements that replace estimates

| Measurement                                                        | What it replaces                                                     |
|--------------------------------------------------------------------|----------------------------------------------------------------------|
| Timed hover to failsafe with the real payload, plus hover throttle | The endurance estimate behind the 350 m limit and the 45-pad network |
| Capacity check on each new pack                                    | Rated capacity; lower capacity shortens the leg limit proportionally |
| Overhead obstructions per route segment                            | The flat 15 m cruise-altitude placeholder                            |
| GPS spot-check at five or six known nodes                          | Assumption of no systematic offset in wayfinder coordinates          |
| Phone GPS error on a known route, several handsets                 | Pacing thresholds and lead distance                                  |
| Hover position error versus wind                                   | The launch wind limit                                                |
| ESP-01 range from the laptop                                       | The 50–100 m telemetry estimate (fly within half)                    |

## 23 · Questions reviewers ask

| Question                                      | Answer                                                                                                                                                                   |
|-----------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Why did the hardware change?                  | The lab equipment was unavailable. Over ten alternatives were evaluated; the cheapest platform that still runs ArduPilot and MAVLink was chosen.                         |
| Why not buy a ready-made GPS drone?           | Closed firmware: waypoint and follow-me run only in the vendor app, so NAVI's routing, geofence and pacing cannot control them, and follow-me follows rather than leads. |
| Without RTK, is GPS accurate enough?          | About 2.5–5 m. The lead was widened to ~15 m, pads are ~5 m across, positions snap to the graph, and the aircraft holds whenever readings disagree.                      |
| What is novel? Waypoint flight is solved.     | Pacing an aircraft to a walking person, the campus graph with pad optimisation and the 95%-guided planner, geofencing, and zero-install guidance.                        |
| The campus already has a wayfinder.           | And its data is NAVI's source. It is still a map, so the visitor must find themselves on it. NAVI removes that step.                                                     |
| Why not computer vision to follow the person? | Re-identifying one pedestrian from the air among others, in varying light, is an open research problem. Position sharing is enough for pacing.                           |
| Is it autonomous if someone walks along?      | Yes. The aircraft flies and paces itself; the safety pilot intervenes only in an emergency, like a safety driver.                                                        |
| What if it fails mid-guide?                   | Every failure has a defined response in the state machine, and each is tested deliberately.                                                                              |
| Why 45 pads instead of six?                   | With six, only 3 of 35 gate routes were ≥ 95% guided. With entrance, gate and junction pads, 1,580 of 1,580 are, with every leg ≤ 350 m.                                 |
| What is NAVI Drop?                            | Small-item delivery: operator-approved flights from the Central Pad to drop points within 500 m; 80 g box, 300 g max; latch opens on the ground with a 4-digit code.     |
| Why Wi-Fi telemetry first?                    | An ESP-01 costs ≈ ₹350 with its adapter and programmer versus ≈ ₹4,600 for a SiK pair; flight is identical, only telemetry range drops until SiK is added.               |
| What if the drone isn't ready for a review?   | The ground robot runs the same planning and pacing software and can be demonstrated instead.                                                                             |

## 24 · Documents, files and links

| Item                          | Where                                                                                                                                       | What                                                                                            |
|-------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------------------------------------------|
| Showcase website              | [sayanjeet-s211.github.io/navivit](https://sayanjeet-s211.github.io/navivit/)                                                               | Concept, 3D airframe, hardware, telemetry demo, campus planner, software, safety, roadmap, team |
| Offline website (single file) | [NAVI_Website_Offline.html](https://sayanjeet-s211.github.io/navivit/NAVI_Website_Offline.html)                                             | Whole site in one 6 MB HTML; works without internet                                             |
| Visitor app (demo)            | [/navivit/app](https://sayanjeet-s211.github.io/navivit/app/)                                                                               | PWA, demo mode                                                                                  |
| Operator console              | [/navivit/app/operator.html](https://sayanjeet-s211.github.io/navivit/app/operator.html)                                                    | Demo with the app in another tab                                                                |
| 30% review deck               | NAVI_30_Percent_Review.pptx                                                                                                                 | 13 slides with speaker notes                                                                    |
| Earlier decks and reports     | NAVI_20_Percent_Review_Animated_3-2.pptx, NAVI_ReviewPPT.pptx, NAVI_Comprehensive_Report.pdf, NAVI_Speaker_Notes_15min.pdf                  | Review 1 and 20% material                                                                       |
| Build checklist               | [Claude Docs checklist](https://claude.ai/artifact/DrjJAoje3zw9cA9WoZ5GVq)                                                                  | 12 stages, parts, failsafes, sign-off                                                           |
| Coverage report               | app/docs/coverage-report.md (+ .csv)                                                                                                        | Pad table, scenarios, full matrix, before/after                                                 |
| Bridge                        | app/bridge/navi_bridge.py, README.md, fake_ardupilot.py, test_bridge.py                                                                     | MAVLink bridge and tests                                                                        |
| CAD                           | navi_f450.step / .stl / .glb, navi_f450_exploded.\*, navi_drone.py, renders (navi\_\*.png)                                                  | Design model                                                                                    |
| Data                          | app/data/campus.v1.json, pads.v1.json; assets/data/campus.json                                                                              | Campus graph, boundary, destinations, pads                                                      |
| Papers                        | applsci-14-07814.pdf, drones-09-00203-v4.pdf, ijgi-06-00064.pdf, kruse13humanaware-preprint.pdf, Landmark_Orientation…pdf, map-matching…pdf | Literature (section 25)                                                                         |

## 25 · References

| Item    | Detail                                                                                                                                                                                                                    |
|---------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **U01** | Kuys, B., Haig, A., Mridha, M. (2024). Exploring the Use of Landmarks to Aid Pedestrian Wayfinding. Applied Sciences 14(17), 7814. doi:10.3390/app14177814                                                                |
| **U02** | Merei, A., Mcheick, H., Ghaddar, A., Rebaine, D. (2025). A Survey on Obstacle Detection and Avoidance Methods for UAVs. Drones 9(3), 203. doi:10.3390/drones9030203                                                       |
| **U03** | Son, S.J., Kim, H.S., Kim, D.H. (2022). Waypoint and Autonomous Flying Control of an Indoor Drone for GPS-Denied Environments. IAES IJRA 11(3), 233–249. doi:10.11591/ijra.v11i3.pp233-249                                |
| **U04** | Tezza, D., Andujar, M. (2019). The State-of-the-Art of Human–Drone Interaction: A Survey. IEEE Access 7, 167438–167454. doi:10.1109/ACCESS.2019.2953900                                                                   |
| **U05** | Avila Soto, M., Funk, M., Hoppe, M., Boldt, R., Wolf, K., Henze, N. (2017). DroneNavigator: Using Leashed and Free-Floating Quadcopters to Navigate Visually Impaired Travelers. ASSETS ’17. doi:10.1145/3132525.3132556  |
| **U06** | Kruse, T., Pandey, A.K., Alami, R., Kirsch, A. (2013). Human-Aware Robot Navigation: A Survey. Robotics and Autonomous Systems 61(12), 1726–1743. doi:10.1016/j.robot.2013.05.007                                         |
| **U07** | Rousell, A., Zipf, A. (2017). Towards a Landmark-Based Pedestrian Navigation Service Using OSM Data. ISPRS IJGI 6(3), 64. doi:10.3390/ijgi6030064                                                                         |
| **U08** | Selvi, H.Z., Bildirici, I.O., Ulugtekin, N. (2016). Landmark Orientation and Map Design for Pedestrians: Selçuk University Campus Pedestrian Navigation. IOP Conf. Ser. EES 44, 042027. doi:10.1088/1755-1315/44/4/042027 |
| **U09** | Newson, P., Krumm, J. (2009). Hidden Markov Map Matching Through Noise and Sparseness. ACM SIGSPATIAL GIS ’09, 336–343. doi:10.1145/1653771.1653818                                                                       |
| **U10** | Ebeid, E., Skriver, M., Jin, J. (2017). A Survey on Open-Source Flight Control Platforms of Unmanned Aerial Vehicle. Euromicro DSD 2017, 396–402. doi:10.1109/DSD.2017.30                                                 |
| **S01** | Wögerbauer, E.M., von Castell, C., Welsch, R., Hecht, H. (2024). Preferred Distance in Human–Drone Interaction. Vision 8(4), 59. doi:10.3390/vision8040059                                                                |
| **S02** | Gómez-López, A., Maya-López, Y., Olivos-Jara, P., Morales, R. (2026). Human-Drone Interaction in Older Adults: A Systematic Review. Drones 10(5), 389. doi:10.3390/drones10050389                                         |
| **S03** | Singamaneni, P.T., Bachiller-Burgos, P., Manso, L.J., et al. (2024). A Survey on Socially Aware Robot Navigation: Taxonomy and Future Challenges. IJRR. doi:10.1177/02783649241230562                                     |
| **S04** | Karwowski, J., Szynkiewicz, W., Niewiadomska-Szynkiewicz, E. (2024). Bridging Requirements, Planning, and Evaluation: A Review of Social Robot Navigation. Sensors 24(9), 2794. doi:10.3390/s24092794                     |
| **S05** | Ghambari, S., Golabi, M., Jourdan, L., Lepagnot, J., Idoumghar, L. (2024). UAV Path Planning Techniques: A Survey. RAIRO-Operations Research 58, 2951–2989. doi:10.1051/ro/2024073                                        |
| **S06** | Yi, S., Zorzi, M., Jin, X., Su, T. (2024). A Switched Approach for Smartphone-Based Pedestrian Navigation. Sensors 24(16), 5247. doi:10.3390/s24165247                                                                    |
| **S07** | Zhang, J., Yu, B., Ge, Y., Gao, J., Sheng, C. (2024). An Effective GNSS/PDR Fusion Positioning Algorithm on Smartphones for Challenging Scenarios. Sensors 24(5), 1452. doi:10.3390/s24051452                             |

Attribution: campus boundary © OpenStreetMap contributors (ODbL 1.0); paths and entrances from the VIT Chennai Way Finder dataset; Leaflet 1.9.4 (BSD-2); three.js r160 (MIT); Inter, Space Grotesk, JetBrains Mono (SIL OFL 1.1); map imagery © Esri. Component photos on the website are vendor reference images.

## A · Appendix A · The 45 proposed pads

| ID                            | Name                                       | Kind        | Serves                                | Node | Lat, lon             |
|-------------------------------|--------------------------------------------|-------------|---------------------------------------|------|----------------------|
| `gate`                        | Gate Pad                                   | source      | Main Gate                             | 111  | 12.840649, 80.153160 |
| `central`                     | Central Pad                                | source      | —                                     | 50   | 12.843086, 80.154410 |
| `east`                        | East Pad                                   | source      | —                                     | 40   | 12.841788, 80.155996 |
| `north-west`                  | North-West Pad                             | source      | —                                     | 7    | 12.843654, 80.152814 |
| `south`                       | South Pad                                  | source      | —                                     | 27   | 12.840475, 80.154658 |
| `e-block`                     | F Block Pad                                | source      | F Block Hostel                        | 68   | 12.844735, 80.160818 |
| `p-a-block-hostel`            | A Block Hostel pad                         | destination | A Block Hostel                        | 236  | 12.844414, 80.152480 |
| `p-academic-block-1`          | Academic Block 1 pad                       | destination | Academic Block 1                      | 241  | 12.843582, 80.153421 |
| `p-academic-block-2`          | Academic Block 2 pad                       | destination | Academic Block 2                      | 231  | 12.842955, 80.156408 |
| `p-academic-block-3`          | Academic Block 3 pad                       | destination | Academic Block 3                      | 240  | 12.843518, 80.154626 |
| `p-academic-block-4`          | Academic Block 4 pad                       | destination | Academic Block 4                      | 238  | 12.843313, 80.155995 |
| `p-academic-block-5`          | Academic Block 5 pad                       | destination | Academic Block 5                      | 156  | 12.840990, 80.156195 |
| `p-admin-block`               | Admin Block pad                            | destination | Admin Block                           | 41   | 12.840833, 80.153790 |
| `p-alpha-block`               | Alpha Block pad                            | destination | Alpha Block                           | 272  | 12.841493, 80.156626 |
| `p-b-block-hostel`            | B Block Hostel pad                         | destination | B Block Hostel                        | 155  | 12.841937, 80.156909 |
| `p-c-block-hostel`            | C Block Hostel pad                         | destination | C Block Hostel                        | 232  | 12.843062, 80.157457 |
| `p-d1-d2-block-hostel`        | D / E Block Hostel pad                     | destination | D Block Hostel, E Block Hostel        | 189  | 12.843780, 80.151850 |
| `p-guest-house`               | Guest House pad                            | destination | Guest House                           | 273  | 12.842496, 80.152575 |
| `p-omega-block`               | Omega Block pad                            | destination | Omega Block                           | 275  | 12.839280, 80.154338 |
| `p-sigma-block`               | Sigma Block pad                            | destination | Sigma Block                           | 255  | 12.844675, 80.153670 |
| `p-vit-sedaxis`               | VIT-SEDAXIS pad                            | destination | VIT-SEDAXIS                           | 253  | 12.843661, 80.157738 |
| `p-2nd-gate`                  | 2nd Gate pad                               | gate        | 2nd Gate                              | 33   | 12.838775, 80.154452 |
| `p-main-gate-2`               | Main Gate (entrance 2) pad                 | gate        | Main Gate                             | 188  | 12.840608, 80.153196 |
| `p-staff-parking-1`           | Staff Parking 1 pad                        | destination | Staff Parking 1                       | 257  | 12.845276, 80.152203 |
| `p-volleyball-court`          | Volleyball Court pad                       | destination | Volleyball Court                      | 264  | 12.842166, 80.153440 |
| `p-gazebo`                    | Gazebo pad                                 | destination | Gazebo                                | 270  | 12.841405, 80.154685 |
| `p-site-office`               | Site Office pad                            | destination | Site Office                           | 148  | 12.840875, 80.155316 |
| `p-north-square`              | North Square pad                           | destination | North Square                          | 136  | 12.844077, 80.153914 |
| `p-mahatma-gandhi-auditorium` | Mahatma Gandhi Auditorium pad              | destination | Mahatma Gandhi Auditorium             | 199  | 12.839553, 80.154920 |
| `p-cricket-ground`            | Cricket Ground pad                         | destination | Cricket Ground                        | 268  | 12.842252, 80.155037 |
| `p-ground`                    | Ground pad                                 | destination | Ground                                | 266  | 12.842414, 80.153763 |
| `p-student-s-parking-e2`      | Student's Parking pad                      | destination | Student's Parking                     | 251  | 12.841812, 80.153145 |
| `p-student-s-parking-2`       | Student's Parking 2 pad                    | destination | Student's Parking 2                   | 107  | 12.839988, 80.154941 |
| `p-north-square-e2`           | North Square pad                           | destination | North Square                          | 146  | 12.843996, 80.154317 |
| `p-staff-parking-2`           | Staff Parking 2 pad                        | destination | Staff Parking 2                       | 259  | 12.844893, 80.153076 |
| `p-football-ground`           | Football Ground pad                        | destination | Football Ground                       | 261  | 12.842568, 80.152917 |
| `p-tennis-court`              | Tennis Court pad                           | destination | Tennis Court                          | 260  | 12.843082, 80.153138 |
| `p-student-s-parking-2-e2`    | Student's Parking 2 / Transport Office pad | destination | Student's Parking 2, Transport Office | 277  | 12.840906, 80.155148 |
| `p-basketball-court`          | Basketball Court pad                       | destination | Basketball Court                      | 262  | 12.842508, 80.153339 |
| `p-student-s-parking`         | Student's Parking pad                      | destination | Student's Parking                     | 250  | 12.841149, 80.152834 |
| `p-gymkhaana`                 | GymKhaana pad                              | destination | GymKhaana                             | 274  | 12.843685, 80.152613 |
| `p-swimming-pool`             | Swimming Pool pad                          | destination | Swimming Pool                         | 192  | 12.840914, 80.156365 |
| `j-254`                       | Junction 254 pad                           | junction    | —                                     | 254  | 12.844490, 80.153704 |
| `j-164`                       | Junction 164 pad                           | junction    | —                                     | 164  | 12.840301, 80.152928 |
| `j-211`                       | Path 211 pad                               | junction    | —                                     | 211  | 12.845244, 80.158741 |

All pads: approval proposed, inspection pending, staffed battery-swap handoff proposed (crew not yet assigned).

## B · Appendix B · Glossary

| Term                         | Meaning                                                                            |
|------------------------------|------------------------------------------------------------------------------------|
| ArduPilot (Copter)           | Open-source autopilot firmware that stabilises and navigates the drone             |
| F405                         | Class of flight controller built on an STM32F405 microcontroller                   |
| MAVLink                      | Message protocol between ground stations and autopilots                            |
| SITL                         | Software-in-the-loop: the real ArduPilot code flying a simulated drone             |
| EKF                          | Extended Kalman filter: ArduPilot's fused position/attitude estimate               |
| GUIDED / LOITER / RTL / LAND | Modes: fly to commanded targets / hold position / return to launch / land in place |
| Geofence                     | Virtual boundary; crossing it triggers a failsafe                                  |
| iBUS                         | FlySky single-wire serial protocol carrying all RC channels                        |
| PDB                          | Power distribution board (here, the F450 bottom plate)                             |
| ESC                          | Electronic speed controller for a brushless motor                                  |
| 3S LiPo                      | Three-cell lithium-polymer battery, 11.1 V nominal, 12.6 V full                    |
| KV                           | Motor speed constant: rpm per volt with no load                                    |
| SiK radio                    | Open-source telemetry radio firmware (433 MHz pair in India)                       |
| mavesp8266                   | Firmware that turns an ESP8266 (ESP-01) into a Wi-Fi MAVLink bridge                |
| PWA                          | Progressive Web App: a website installable like an app, works offline              |
| Haversine / Dijkstra         | Great-circle distance formula / shortest-path algorithm                            |
| Set cover                    | Choosing the fewest sites so that every target is covered                          |
| Guided coverage              | Share of a visitor's walking distance done with the drone leading                  |
| Handoff                      | Pad stop where the aircraft lands for a battery swap before the next leg           |
| RTK                          | Real-time kinematic GNSS correction (cm-level); not used in the current build      |
