# SARA HLM — Native GGUF runtime integration

This update adds a real Android Capacitor plugin boundary and llama.cpp JNI inference path:
- Android Storage Access Framework model picker; copies selected `.gguf` into app-private `files/models`.
- Native GGUF magic/version validation (`GGUF`, v2/v3) before load.
- `SaraLocalLlm` Capacitor plugin (`pickModel`, `loadModel`, `generate`, `unloadModel`, `status`).
- JNI/C++ llama.cpp model load, prompt tokenization, decode, sampling and response generation.
- Offline Chat routes to the native plugin in Android APKs. Browser preview clearly explains that it cannot execute Android native GGUF models.
- Native library is configured for arm64-v8a, Android API 26+.

## Build

The llama.cpp source is not embedded in this ZIP. The build helper fetches upstream source at build time:
```bash
bash scripts/fetch-llama-android.sh
npm install --legacy-peer-deps
npx cap sync android
cd android && ./gradlew assembleDebug
```
Or push the project to GitHub and run the included Actions workflow. It fetches llama.cpp, installs Android CMake/NDK, builds the APK, and uploads the artifact.

## Important compatibility and testing notes

- This is native source integration, not a claim that an APK has already been compiled or tested on a physical phone.
- The C++ code uses the llama.cpp public API; upstream API changes may require small compatibility adjustments.
- The selected model's exact architecture must be supported by the fetched llama.cpp revision. Model load errors are returned to the UI; the app does not fabricate responses.
- LFM2.5 support must be confirmed by actually loading the user's exact GGUF. GGUF header validity alone does not prove architecture compatibility.
- Large models need substantial RAM in addition to the GGUF file size. A 731 MB file may need considerably more working memory; low-RAM phones may fail to load or may be killed by Android.
- This build targets arm64-v8a only. A 32-bit-only Android system will not load this native library.
- Offline mode currently supports text-only chat. Attachments, web research, image generation and video generation still need their own offline models or online services.
- The JNI implementation uses a simple instruct prompt format. If the exact model's tokenizer/chat template differs, tune the prompt template after inspecting its GGUF metadata and validating output.
