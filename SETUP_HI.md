# SARA HLM 1.1: सेटअप

## 1. Google Login (इसके बिना app में login नहीं होगा)
1. Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID → **Web application**.
2. Authorized redirect URI: `https://dphuohhqvjfpldvjpxsi.supabase.co/auth/v1/callback`
3. OAuth consent screen को **Publish** करें।
4. Supabase → Authentication → Sign In / Providers → Google: चालू करें, Client ID और Secret डालें।
5. Supabase → Authentication → URL Configuration → Redirect URLs में जोड़ें:
   `com.largetechnology.sara://auth-callback`
6. बॉट रोकने के लिए उसी Providers पेज पर **Email** signup बंद कर दें।

## 2. खुद को Admin बनाएँ
पहले app में एक बार Google से login करें। फिर Supabase → SQL Editor में (अपना email डालकर):

```sql
insert into public.admins select id from auth.users where email = 'YOUR_EMAIL';
```

फिर app → Plans में नीचे Admin panel दिखेगा। वहाँ अपनी **UPI ID** save करें।

## 3. Secrets (Supabase → Edge Functions → Secrets)
- `GEMINI_API_KEY_1` (video के लिए billing वाली key)
- `ELEVENLABS_API_KEY_1`, `ELEVENLABS_VOICE_ID` (आवाज़)
- `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` (free/silver की सस्ती images; न हों तो Gemini)

## 4. APK बनाएँ
यह पूरा code GitHub repo की `main` branch पर डालें → Actions → **Build Android APK** →
Artifacts से `sara-hlm-debug-apk` download करें। पुरानी app पहले uninstall करें।

## Plans (रोज़ की limit, भारतीय समय)
| Plan | कीमत (30 दिन) | Video | Image | Chat | Voice |
|---|---|---|---|---|---|
| Free | ₹0 | 0 | 2 | 60 | 10 |
| Silver | ₹1500 | 5 | 3 | 200 | 40 |
| Gold | ₹2800 | 10 | 5 (HD) | 500 | 100 |

बदलने के लिए Supabase की `plans` table edit करें।
