# SARA HLM Native GGUF Update — 17 Dec 2026

Implemented in source:
- Registered Capacitor `SaraLocalLlm` Android plugin.
- Android Storage Access Framework picker for `.gguf` files.
- Copies the model into app-private `files/models` storage.
- Native GGUF magic and v2/v3 version validation.
- llama.cpp CMake/NDK/JNI integration source.
- Native model load, unload, status and text-generation bridge.
- Offline Chat routes text prompts to the native inference plugin in an Android APK.
- Browser preview now explains that Android native GGUF inference is not available in a normal browser.
- Android build workflow fetches upstream llama.cpp and builds an arm64 debug APK.

Not verified in this environment:
- No network access to fetch llama.cpp source.
- No node_modules / npm dependency install.
- No Android SDK/NDK build was run.
- No physical-device test with the user's exact 731 MB GGUF was run.
- Therefore this is a native-integration source update, not a verified working APK.
