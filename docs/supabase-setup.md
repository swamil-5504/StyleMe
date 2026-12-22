# Optional: email accounts with Supabase (free tier)

StyleMe works fully in guest mode without this. Setting it up turns on **Create account**, **Sign in** and
**Forgot password** on the Welcome screen.

## 1. Create a project

1. Sign up at https://supabase.com (free plan) and create a new project.
2. Open **Project Settings → API** and copy the **Project URL** and the **publishable (anon) key**.
   Do **not** copy the `service_role`/secret key; it must never ship in an app.

## 2. Configure the app

```powershell
cd C:\Users\swami\OneDrive\Desktop\styleMe
Copy-Item .env.example .env.local
notepad .env.local   # paste the URL and publishable key
```

Restart the dev server (`npx expo start --tunnel`) so Expo picks up the new variables.

## 3. Make password recovery work in Expo Go

Expo Go cannot open StyleMe from an email link, so StyleMe uses a 6-digit code instead.

1. In Supabase open **Authentication → Emails → Templates → Reset password**.
2. Replace the body with something that includes the code, for example:
   ```html
   <h2>Reset your StyleMe password</h2>
   <p>Your code is <strong>{{ .Token }}</strong>. It expires soon.</p>
   ```
3. If your project's OTP length is not 6 digits, set it to 6 under **Authentication → Providers → Email**.

## 4. Email confirmation

Supabase confirms new sign-ups by email by default. After **Create account**, open the link in the email
(on any device; the page it redirects to does not matter), then sign in. To skip confirmation while testing,
turn off **Confirm email** under **Authentication → Providers → Email**.

## Notes

- Supabase's free tier limits auth emails to a few per hour. Configure custom SMTP for more.
- The session is stored on the device with `expo-sqlite/localStorage`; signing out clears it.
- Profiles and preferences are stored locally in SQLite. Cloud sync of wardrobe data is planned for v0.7.
