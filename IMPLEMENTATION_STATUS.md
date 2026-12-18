# SARA HLM — update and verification notes (16 Dec 2026)

## Added in this update
- Routine & Reminders settings workspace.
- Create one-time, daily and weekly routines.
- Choose weekdays for weekly routines.
- Local persistence in browser/device storage.
- Pause/resume, mark complete and delete.
- Android Capacitor Local Notifications scheduling for the next upcoming occurrence.
- Home shortcut to open Routine Manager.

## Retained from the supplied archive
- Five primary navigation entries: Home, Chat, App Connections, 3D Studio, Settings.
- Chat with tools, Live Voice drawer, Web Research and Website Builder pane.
- HLM memory/knowledge center.
- GGUF import/header inspection UI.
- Three.js-based 3D Studio and Blender Python script generation.
- Connector registry, settings and diagnostics.

## Not complete / external dependencies
1. Native GGUF inference: no verified C/C++ inference runtime or JNI plugin is included.
2. Routine recurrence: recurring plans are stored, but only the next occurrence is scheduled. Automatic re-scheduling after each notification still needs a native receiver/work manager implementation.
3. Blender: actual execution/export requires a paired Blender agent; script generation is not the same as execution.
4. Device/computer control: the Android app bridge interfaces are not an implementation of unrestricted device/computer control. Native plugins and OS permissions are required.
5. Third-party connectors: OAuth credentials, provider APIs and backend configuration are required; registry entries do not guarantee an active integration.
6. Live voice, research and website generation require configured backend secrets and network access.

## Verification
- ZIP extraction and source inspection: completed.
- Confirmed `@capacitor/local-notifications` is declared in package.json and package-lock.json.
- `npm ci` was attempted but did not finish within the available execution window.
- TypeScript lint, Vite production build, Android Gradle build and device runtime tests: not run.
- No screenshots are represented as real app screenshots because the updated app could not be launched in this environment.

## Membership & Media additions (17 Dec 2026)
- Added Membership & Premium settings screen with proposed Silver ₹2,600, Gold ₹24,000 and Lifetime ₹1,50,000 tiers.
- Added camera QR scanning UI and included the supplied VIP card artwork as a visual reference. The card's printed QR remains decorative.
- Added Vertex AI Imagen and Veo server endpoints, guarded by `SARA_MEDIA_ENABLED=false` by default and basic in-memory request throttles.
- Production membership redemption is intentionally disabled (HTTP 503). Payment checkout, verified account identity, durable entitlements, signed QR issuance, quotas, and revocation are not yet implemented.
- Image/video generation requires a configured Vertex AI project, billing and model access. It is not powered by the GGUF text model. Video job state is currently in-memory.
- `npm ci` timed out; TypeScript syntax transpilation passed for changed TS/TSX files, but full typecheck/build/APK/runtime verification was not possible.
