<div align="center">

<img src="docs/images/jarvis.png" alt="Jarvis, the JarvisAI robot" width="160">

# JarvisAI

**Your AI assistant, with a little robot friend.**

<p>
<a href="LICENSE"><img alt="license MIT" src="https://img.shields.io/badge/license-MIT-2EA043?style=for-the-badge"></a>
<a href="https://github.com/helloworld1-code/JarvisAI/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/helloworld1-code/JarvisAI?style=for-the-badge&label=release&color=8957E5"></a>
<a href="https://jarvisai.expo.app"><img alt="web live" src="https://img.shields.io/badge/web-live-0A84FF?style=for-the-badge&logo=googlechrome&logoColor=white"></a>
</p>
<p>
<img alt="Expo SDK 58" src="https://img.shields.io/badge/Expo-SDK_58-000020?style=for-the-badge&logo=expo&logoColor=white">
<img alt="React Native 0.88" src="https://img.shields.io/badge/React_Native-0.88-20232A?style=for-the-badge&logo=react&logoColor=61DAFB">
<img alt="TypeScript 6.0" src="https://img.shields.io/badge/TypeScript-6.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white">
<img alt="server Hono" src="https://img.shields.io/badge/server-Hono-E36002?style=for-the-badge&logo=hono&logoColor=white">
<img alt="database Prisma" src="https://img.shields.io/badge/database-Prisma-2D3748?style=for-the-badge&logo=prisma&logoColor=white">
<img alt="desktop Tauri" src="https://img.shields.io/badge/desktop-Tauri-24C8D8?style=for-the-badge&logo=tauri&logoColor=white">
</p>
<p>
<a href="#download"><img alt="Android APK" src="https://img.shields.io/badge/Android-APK-3DDC84?style=for-the-badge&logo=android&logoColor=white"></a>
<a href="#download"><img alt="macOS DMG" src="https://img.shields.io/badge/macOS-DMG-000000?style=for-the-badge&logo=apple&logoColor=white"></a>
<a href="#download"><img alt="Windows EXE" src="https://img.shields.io/badge/Windows-EXE-0078D4?style=for-the-badge&logo=windows11&logoColor=white"></a>
<a href="https://jarvisai.expo.app"><img alt="iPhone Home Screen" src="https://img.shields.io/badge/iPhone-Home_Screen-555555?style=for-the-badge&logo=safari&logoColor=white"></a>
</p>

[Use it](https://jarvisai.expo.app) · [Download](#download) · [Features](#whats-inside) · [Run it yourself](#run-it-yourself) · [Contributing](#contributing) · [Security](#security)

</div>

Chat with an AI assistant, organise conversations into projects, save replies you want to keep, and talk hands-free
with voice mode. Jarvis the robot reads along as you type (and never peeks at your password).

## Download

> Found a problem? Please report it in [Issues](https://github.com/helloworld1-code/JarvisAI/issues/new/choose).

Version **11.1.0**. Click to download, or see all versions on **[Releases](https://github.com/helloworld1-code/JarvisAI/releases)**:

| Platform | Download | First launch |
|---|---|---|
| Android | **[Download APK](https://github.com/helloworld1-code/JarvisAI/releases/download/v11.1.0/JarvisAI-11.1.0.apk)** | Open it on your phone; allow your browser to install unknown apps if asked. It installs as an update over earlier versions. |
| macOS (Apple Silicon and Intel) | **[Download DMG](https://github.com/helloworld1-code/JarvisAI/releases/download/v11.1.0/JarvisAI_11.1.0_universal.dmg)** | Drag JarvisAI to Applications. The app isn't notarised yet, so the first time: right-click it → **Open**, or System Settings → Privacy & Security → **Open Anyway**. |
| Windows | **[Download installer](https://github.com/helloworld1-code/JarvisAI/releases/download/v11.1.0/JarvisAI_11.1.0_x64-setup.exe)** | If SmartScreen appears: **More info → Run anyway**. |
| iPhone and iPad | **[Open JarvisAI](https://jarvisai.expo.app)** | Open https://jarvisai.expo.app in Safari → Share → **Add to Home Screen**. It opens full screen like an app. |
| Terminal (macOS, Windows, Linux) | `npm install -g jarvisai-code` | Needs Node.js 18.17+. Run `jarvis login`, then `jarvis` in a project folder; Shift+Tab lets Jarvis Code work on its files, and `/` shows the commands. See [cli/README.md](cli/README.md). |

All of them use the same account, chats and projects.

## What's inside

| Folder | What it is |
|---|---|
| `src/` | The app: Expo + React Native + Expo Router, for Android, iOS and the web. Screens are in `src/app/`. |
| `public/` | Files the website serves as they are (icons, the web app manifest). |
| `server/` | The API: Hono, Prisma 7 (Postgres) and Better Auth, packaged with Docker. See [server/README.md](server/README.md). |
| `desktop/` | The macOS and Windows app: a small Tauri window onto the website. Jarvis Code opens a project folder right in that window. |
| `cli/` | Jarvis in the terminal: the `jarvisai-code` package (`jarvis`), with Jarvis Code for the folder you're in. |
| `docs/` | Design notes, including the backend plan and security checklist. |

Features: email, Google and GitHub sign-in with email confirmation; Cloudflare Turnstile on sign-in; streamed replies
with web search for current facts; a model menu with an Auto choice; voice input and hands-free voice mode, with Jarvis
showing when it's listening, thinking and speaking; projects and a Library of saved replies; a `/` command menu, the
same on the website, the apps and the terminal; a 5-hour usage cap, a weekly limit and daily limits per account.

**Settings** opens in a window over the chat, with sections for account, general, appearance, Jarvis Chat, Jarvis
Code, voice, your data, usage and about. There you can change your password, pick Light, Dark or System, set your reply
language and length, export or delete all chats, and delete your account.

**On a computer** the sidebar (New chat, Search, Projects, Library and Recents by day) and the right panel can be
resized and remember their size; the right panel sits beside the chat as its own column. Search opens as a box in the
middle (Cmd/Ctrl+K), and Esc stops a reply. On phones and tablets the sidebar is a drawer, with a floating top bar and
bottom sheets; the empty message box is one row (+, the text, the microphone and voice mode), and the model is picked
in the + menu. The Mac app uses the macOS glass and vibrancy look, the Windows app uses Mica on Windows 11, both follow
the Light or Dark theme picked in Settings, and both remember the window's size and place.

**Jarvis Code** (the Chat/Code switch at the top of the sidebar) is Jarvis set up for programming, with its own chats. In the Mac
and Windows apps, and on the website in Chrome or Edge on a computer, it can also open a project folder and edit the
files for you: it reads and searches on its own, shows every change, and asks first, depending on the mode you pick
(Manual, Accept edits, Auto or Plan; Shift+Tab switches between them). Auto edits files without asking and asks
before creating new ones. This all happens in the Code chat itself, in one window: a session panel beside
it (a Session info sheet on narrow screens) shows the folder and its git branch, the folder's files, which you can
open and edit yourself, and every change in the chat; Undo puts a reply's changes back while the page is open. The
website and the apps don't run commands such as tests, so Jarvis tells you what to run (the terminal app `jarvis` can
run them). It only works
inside the folder you pick and never opens secret files such as `.env`. See [SECURITY.md](SECURITY.md).

## Run it yourself

You need Node.js and Docker Desktop.

1. **Server:** follow [server/README.md](server/README.md) (copy `server/.env.example` to `server/.env`, fill it in,
   then `docker compose up -d --build` from the repo root).
2. **App:** `npm install`, copy `.env.example` to `.env`, then `npx expo start` and press `w` for the web,
   or open it in a development build on a phone.

Checks: `npx tsc --noEmit`, `npx expo lint`, and from `server/` with the stack running `npm run check:auth`,
`npm run check:data`, `npm run check:code` and `npm run check:ai`. GitHub runs them all on every push, with no real keys
(`.github/workflows/checks.yml`), along with the tests in `tests/` and `cli/test/`.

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
