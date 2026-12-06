# JarvisAI

An AI assistant with a little robot friend. Chat, organise conversations into projects, save replies you want to keep,
and talk hands-free with voice mode. Pip the robot reads along as you type (and never peeks at your password).

**Use it:** https://jarvisai.expo.app

## Download

Click to download, or see all versions on **[Releases](https://github.com/helloworld1-code/JarvisAI/releases)**:

| Platform | Download (v1.0.0) | First launch |
|---|---|---|
| Android | **[Download APK](https://github.com/helloworld1-code/JarvisAI/releases/download/v1.0.0/JarvisAI-1.0.0.apk)** | Open it on your phone; allow your browser to install unknown apps if asked. |
| macOS (Apple Silicon and Intel) | **[Download DMG](https://github.com/helloworld1-code/JarvisAI/releases/download/v1.0.0/JarvisAI_1.0.0_universal.dmg)** | Drag JarvisAI to Applications. The app isn't notarised yet, so the first time: right-click it → **Open**, or System Settings → Privacy & Security → **Open Anyway**. |
| Windows | **[Download installer](https://github.com/helloworld1-code/JarvisAI/releases/download/v1.0.0/JarvisAI_1.0.0_x64-setup.exe)** | If SmartScreen appears: **More info → Run anyway**. |
| iPhone and iPad | **[Open JarvisAI](https://jarvisai.expo.app)** | Open https://jarvisai.expo.app in Safari → Share → **Add to Home Screen**. It opens full screen like an app. |

All of them use the same account, chats and projects.

## What's inside

| Folder | What it is |
|---|---|
| `src/` | The app: Expo + React Native + Expo Router, for Android, iOS and the web. Screens are in `src/app/`. |
| `server/` | The API: Hono, Prisma 7 (Postgres) and Better Auth, packaged with Docker. See [server/README.md](server/README.md). |
| `desktop/` | The macOS and Windows app: a small Tauri window onto the website. |
| `docs/` | Design notes, including the backend plan and security checklist. |

Features: email, Google and GitHub sign-in with email confirmation; Cloudflare Turnstile on sign-in; streamed replies
with web search for current facts; voice input and hands-free voice mode; projects and a Library of saved replies;
a 5-hour usage cap per account; delete account from Settings.

## Run it yourself

You need Node.js and Docker Desktop.

1. **Server:** follow [server/README.md](server/README.md) (copy `server/.env.example` to `server/.env`, fill it in,
   then `docker compose up -d --build` from the repo root).
2. **App:** `npm install`, copy `.env.example` to `.env`, then `npx expo start` and press `w` for the web,
   or open it in a development build on a phone.

Checks: `npx tsc --noEmit`, `npx expo lint`, and from `server/` with the stack running `npm run check:auth`,
`npm run check:data` and `npm run check:ai`.

## Building the downloads

- **Android:** `npx eas-cli build -p android --profile apk`
- **Server image:** published to [GitHub Packages](https://github.com/helloworld1-code/JarvisAI/pkgs/container/jarvisai-server)
  on every server change: `docker pull ghcr.io/helloworld1-code/jarvisai-server:latest`
- **macOS and Windows:** run the `desktop` workflow in the Actions tab (or push a `desktop-v*` tag); the installers
  are saved on the run.

## Contributing

Bug reports, ideas and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) and the
[Code of Conduct](CODE_OF_CONDUCT.md). Accessibility commitments are in [ACCESSIBILITY.md](ACCESSIBILITY.md).

## Security

Found a security problem? Please don't open a public issue: report it privately as described in
[SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © 2026 Dwen Lystee Ramos Rojas
