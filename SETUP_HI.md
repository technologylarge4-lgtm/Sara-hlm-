# SARA HLM सेटअप (सिर्फ़ owner के लिए)

## Google साइन इन
1. https://console.cloud.google.com/apis/credentials → OAuth client ID → Web application। Consent screen Publish करें।
2. Authorized redirect URI: `https://dphuohhqvjfpldvjpxsi.supabase.co/auth/v1/callback`
3. https://supabase.com/dashboard/project/dphuohhqvjfpldvjpxsi/auth/providers → Google on, Client ID और Secret डालें।
4. Authentication → URL Configuration → Redirect URLs में `com.largetechnology.sara://auth-callback` जोड़ें।

## ईमेल साइन इन
Supabase की default mail सीमित है। बाकी users के लिए custom SMTP लगाएँ।

## Server secrets (Supabase → Edge Functions → Secrets)
- `GEMINI_API_KEY_1` ... `_10` (या `Gemini_api_key`): chat, image, video, phone control
- `LLM_API_BASE_URL`, `LLM_API_KEY`, `LLM_API_MODEL`: OmniRoute या कोई OpenAI-compatible LLM API (https पर hosted होना चाहिए)
- `ELEVENLABS_API_KEY_1`, `ELEVENLABS_VOICE_ID`: "सुनें" बटन की आवाज़

## सीमाएँ (हर user, रोज़)
200 chat, 5 image, 1 video (paid Google service), 400 phone-control steps, 1 GB cloud। Supabase free project में कुल storage 1 GB ही है।
