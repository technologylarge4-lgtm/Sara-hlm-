<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/2ccbae50-02a3-49f1-8cb9-3b9c9267a23c

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`


## SARA HLM update — 16 December 2026

This archive includes an added **Routine & Reminders** workspace:
- Open it from Home or Settings → Routine & Reminders.
- Create one-time, daily, or selected-weekday routines.
- Routine definitions persist in local device storage.
- In a Capacitor Android build, the next occurrence can be scheduled through `@capacitor/local-notifications`.
- Browser notifications are permission-based and cannot guarantee delivery after the browser is closed.

### Important implementation boundaries

This source archive does **not** contain a verified native GGUF inference engine (C/C++ runtime + JNI/Capacitor plugin), so importing a GGUF file must not be confused with running local inference. It also does not include a paired Blender execution agent or a fully implemented Android device-control plugin. Those require additional native code, a configured external agent, and/or credentials.

The existing website builder, web research, voice, HLM, 3D viewport, connector registry, and diagnostics modules were retained. Their live integrations depend on valid server secrets, OAuth setup, deployment configuration, and the relevant external services.

### Build

Run `npm ci`, then `npm run lint` and `npm run build`. Android packaging requires a compatible Android SDK/Gradle environment and `npx cap sync android`. Build and runtime tests were not completed in this environment because dependency installation did not finish.

## Membership & Media Studio — 17 December 2026

- Added Silver Premium (₹2,600), Gold Premium (₹24,000), and Lifetime Premium (₹1,50,000) plan presentation under Settings → Membership & Premium.
- Added a rear-camera QR scanner using the browser BarcodeDetector API where supported.
- Added server-side image generation (`/api/media/image`) using Vertex AI Imagen.
- Added asynchronous video generation (`/api/media/video/start`) and status polling (`/api/media/video/status/:id`) using Vertex AI Veo.
- Keep `SARA_MEDIA_ENABLED=false` until authentication, billing controls and quotas are in place. Enable only after review. Configure `GOOGLE_GENAI_USE_ENTERPRISE=true`, `GOOGLE_CLOUD_PROJECT`, and `GOOGLE_CLOUD_LOCATION` on the server. The Google Gen AI SDK's image/video generation features require Gemini platform / Vertex AI configuration; a normal Gemini Developer API key alone is not sufficient for these SDK methods.

### Important unfinished production requirements

- QR scanning is present, but account activation is intentionally fail-closed: `/api/membership/redeem` returns HTTP 503 until an authenticated user identity, persistent membership ledger, signed QR issuer, one-time/controlled redemption, and revocation/refund workflow are implemented. The generated card QR graphic is decorative and must not be treated as a real credential.
- The tier quotas shown in the UI are proposed product limits only. They are not yet enforced on chat/media endpoints, and no payment checkout has been connected. Do not advertise paid plans as purchasable or activate access until billing verification and server-side entitlements are completed.
- Lifetime means no fixed SARA quota in the proposed plan policy; it cannot guarantee unlimited third-party API capacity or remove provider costs, safety limits, and fair-use restrictions.
- Image/video generation is API-backed, not GGUF-backed. Video job tracking currently uses in-memory server state and is lost on server restart. Production needs persistent job storage, authenticated entitlement checks, rate limits, cost controls, and a secure result-delivery flow.


## Native GGUF Runtime — 17 December 2026

The Android source now includes a registered `SaraLocalLlm` Capacitor plugin, Java SAF model import, GGUF magic/version check, C++ JNI inference calls, llama.cpp CMake integration, and offline Chat routing. See `README_NATIVE_GGUF.md` for build instructions and limitations. The llama.cpp upstream source is fetched by `scripts/fetch-llama-android.sh` or GitHub Actions; it is not bundled into this ZIP. No APK or physical-device inference test has been completed in this environment.
