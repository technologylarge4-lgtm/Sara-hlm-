# SARA HLM — Membership & Media Update

## Added in this source update
- Settings → Membership & Premium with Silver ₹2,600, Gold ₹24,000, and Lifetime ₹1,50,000 plan cards.
- Proposed quotas: Silver 300 chats/month and 10 images/month; Gold 2,500 chats/month, 100 images/month and 5 short videos/month; Lifetime has no fixed SARA plan quota (third-party fair-use/provider limits still apply).
- Rear-camera QR scanner using the browser BarcodeDetector API where supported.
- Server-side Imagen image generation endpoint and Veo video generation start/status endpoints, using Vertex AI configuration.
- Basic in-memory media request throttles and an explicit `SARA_MEDIA_ENABLED=false` default-off switch.

## Not production-ready / intentionally disabled
- QR redemption returns HTTP 503. A real secure membership system still needs Firebase ID-token verification on the server, durable user entitlement records, signed QR issuance, one-time/controlled redemption, payment verification, webhook handling, refunds/revocation, and server-side plan enforcement. This archive does not falsely unlock access from a static/decorative QR.
- No payment checkout has been connected. The displayed prices and quotas are product configuration proposals, not purchasable subscriptions yet.
- Image/video generation requires Vertex AI project credentials, billing and model access. Set `SARA_MEDIA_ENABLED=true` only after authentication, durable quota enforcement, and cost controls are deployed. It defaults to false.
- Video operations are held in process memory and can be lost on restart. Provider video URI may be a cloud storage URI and is not automatically a playable public link.
- Media quotas are not yet tied to membership tiers. Server-side plan enforcement must be implemented before charging users.

## Validation
- `npm ci` did not complete within the available environment time.
- `tsc --noEmit` could not run because the project dependencies and Vite type packages were not installed.
- No successful production build, APK build, QR redemption, payment, or live API generation test is claimed.
