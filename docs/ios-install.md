# JarvisAI on your own iPhone

This puts JarvisAI on your iPhone as a real app: its own icon, its code inside, no computer needed to use it. It costs
nothing. GitHub's Mac builds the app, so you need no Xcode, and AltStore signs it with your own free Apple Account.

It is for your own phone. It is not in the App Store, and other people can't install your copy.

## What a free Apple Account allows

| | Free Apple Account | Apple Developer Program ($99 a year) |
|---|---|---|
| The app opens for | 7 days, then it needs a refresh (your chats stay in your account) | about a year |
| Apps installed this way | 3 active on the phone at a time | no such limit |
| App IDs | at most 10 new ones in 7 days (JarvisAI needs one) | no such limit |
| Computer needed | to install AltStore, then for the weekly refresh (or see [Refresh without the Mac](#refresh-without-the-mac)) | no |

[AltStore Classic](https://github.com/altstoreio/AltStore) and its helper AltServer are open source but not made by
Apple or by JarvisAI. You type your Apple Account into them yourself; AltStore says it is
[sent only to Apple](https://faq.altstore.io/altstore-classic/how-to-install-altstore-macos). If you'd rather not use
your main account, a second free Apple Account works too. Never send your Apple password, a code from Apple or a
signing key to anyone, and never put them on GitHub.

You need:

- an iPhone with **iOS 17.4 or later** (AltStore's minimum; JarvisAI itself needs 16.4). Look in Settings → General → About.
- a Mac with macOS 11 or later, and a cable for the first time
- a GitHub account that may run workflows in this repository

## Once: tell GitHub how to build the app

On GitHub, open the repository's **Settings → Secrets and variables → Actions → Variables** and add two repository
variables. They are not secrets: both are inside every copy of the app.

| Name | Value |
|---|---|
| `EXPO_PUBLIC_API_URL` | `https://jarvisai.expo.app` |
| `EXPO_PUBLIC_TURNSTILE_SITE_KEY` | the **site key** of JarvisAI's Turnstile widget (it starts with `0x`). It is in Cloudflare under Turnstile, and on expo.dev under the project's environment variables. Never use the *secret* key here. |

GitHub doesn't see the variables you keep on expo.dev, and the other way round.

## Build the app (on GitHub)

1. Open **Actions → ios-personal → Run workflow**.
2. Wait until **Install file for an iPhone** has a green tick. If it is red, open it: the first red line says what is
   wrong, and nothing was made that you could install by mistake.
3. The second job starts the same app on a simulated iPhone 11 Pro and keeps pictures of the first screen. It is only a
   check.
4. At the bottom of the run's page, under **Artifacts**, download **JarvisAI-iPhone**. It is deleted after 7 days; run
   the workflow again whenever you need it.

You get `JarvisAI-iPhone.zip`. Open that ZIP once (Safari does it for you). Inside are:

- `JarvisAI-unsigned.ipa`: the app. An .ipa is a kind of ZIP too, but leave this one closed; AltStore wants it whole.
  It has no signature yet, so an iPhone refuses it until AltStore has signed it with your account.
- `JarvisAI-unsigned.ipa.sha256`: its checksum. To check the download, run this in the folder with both files:

```bash
shasum -a 256 -c JarvisAI-unsigned.ipa.sha256
```

## Once: set up AltStore

On the **Mac**:

1. Download AltServer from [altstore.io](https://altstore.io), move it to Applications and open it. It shows up as an
   icon in the menu bar.
2. Connect the iPhone with the cable, unlock it, and tap **Trust** on it if asked.
3. In Finder, choose the iPhone in the sidebar and turn on **Show this iPhone when on Wi-Fi**.
4. Click AltServer in the menu bar → **Install AltStore** → your iPhone, and sign in with your Apple Account there.

On the **iPhone**:

5. Settings → General → **VPN & Device Management** → your Apple Account → **Trust**.
6. Settings → Privacy & Security → **Developer Mode** must be on.
7. Open AltStore. If it asks, sign in with the same Apple Account.

## Install JarvisAI

Keep AltServer running on the Mac, with the iPhone on the same Wi-Fi or on the cable.

1. On the **Mac**, send `JarvisAI-unsigned.ipa` to the iPhone, for example with AirDrop, and save it in Files.
2. On the **iPhone**, open AltStore → **My Apps** → **+** (top left), and choose the file. AltStore signs it and
   installs it.
3. Open JarvisAI from the Home Screen and sign in with the account you already have.

Installing it from the Mac also works (hold Option, click AltServer → Sideload .ipa), but then AltStore can't refresh
it and you would do this again every 7 days.

## Every week: refresh

AltStore refreshes the app by itself when AltServer runs on the Mac and the iPhone is on the same Wi-Fi. To do it
yourself, open AltStore → **My Apps** → **Refresh All**.

If you miss it, JarvisAI doesn't open until you refresh. If AltStore itself has expired, install AltStore again from
AltServer without deleting it first. Don't delete JarvisAI either; your chats are in your account in any case.

### Refresh without the Mac

Since version 2.3, AltStore can also refresh over Wi-Fi with a
[Remote AltServer](https://faq.altstore.io/altstore-classic/remote-altservers), with the Mac turned off. You pair the
phone with a computer once and install another free app, LocalDevVPN. AltStore → Settings → **Set up Remote AltServer**
leads you through it. Such a server is run by someone else, and AltStore's page doesn't say what is sent to it. If that
bothers you, stay with your own Mac or use a second Apple Account.

## Install a newer version

Build it, send the file to the iPhone and choose it in AltStore, as above. It replaces the old one and you stay signed
in.

## What changes when AltStore signs the app

AltStore adds your team's code to the app's identifier: `com.dwenrojas1.jarvis-mobile` becomes
`com.dwenrojas1.jarvis-mobile.XXXXXXXXXX`.

- **Staying signed in:** your sign-in is kept in the iPhone's Keychain under that identifier. A refresh or a newer
  version with the same Apple Account keeps it. With another Apple Account it is a new app to the iPhone, so you sign in
  again. The same happens if you turn on *Randomize Bundle IDs* in AltStore.
- **Google and GitHub sign-in:** they come back to the app through `jarvismobile://`, which doesn't change.
- JarvisAI uses no push notifications, extensions or other features that a free account can't sign.

## Try it

With the cable off, the Mac off and the iPhone's Wi-Fi off:

1. Open JarvisAI and sign in. The free server sleeps when nobody uses it, so the first answer can take a minute.
2. Look for your chats from the website, send a message and stop a reply halfway.
3. Dictate a message, use voice mode, and attach a photo, a picture from the camera and a file.
4. Close the app completely and open it again: you are still signed in and your chats are there.

If you leave the app while Jarvis writes, iOS may cut the reply off. Your message stays, with **Retry** under it.

## If something goes wrong

| What you see | What to do |
|---|---|
| The workflow says a setting is not set | Add the variable it names (see [the first step](#once-tell-github-how-to-build-the-app)) and run it again. |
| "Could not find AltServer" | Open AltServer on the Mac; put both on the same Wi-Fi (not a school or work one) or use the cable. |
| "Untrusted Developer", or the app doesn't open the first time | Settings → General → VPN & Device Management → Trust. |
| "Unable to verify app", or it stopped opening after a week | Refresh it in AltStore. |
| AltStore says you have too many apps | Long-press another app in My Apps → **Deactivate**. |
| "You cannot register more than 10 App IDs" | Wait until one expires: AltStore → My Apps → **View App IDs** shows when. |
| Any other AltStore error | Update AltServer and AltStore, then see [AltStore's own help](https://faq.altstore.io/altstore-classic/troubleshooting-guide). |

## With a paid Apple Developer membership

Then you need no AltStore: Expo builds and signs the app, and you install it from a link. In `eas.json`, first add
`"environment": "production"` to the `preview` profile, or the app is built without the server's address. Then:

```bash
npx eas-cli@latest device:create
```

```bash
npx eas-cli@latest build --platform ios --profile preview
```

This route has not been tried.
