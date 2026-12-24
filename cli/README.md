# Jarvis in your terminal

Chat with Jarvis from the command line, or let Jarvis Code work on the files in your project folder, using your
JarvisAI account. Your terminal chats are saved to your account, so they also show up in the JarvisAI app.

Needs [Node.js](https://nodejs.org) 18.17 or newer.

```bash
npm install -g jarvisai-code
```

The same command updates it later. `jarvis --version` shows which version you have (the latest is 11.1.2).

If that fails with `EACCES: permission denied` (common on Macs where Node was installed from the official
installer), either run it without installing, with `npx jarvisai-code` in place of `jarvis`, or let npm install into
your home folder (npm's recommended fix; no `sudo` needed):

```bash
mkdir -p ~/.npm-global && npm config set prefix ~/.npm-global
echo 'export PATH="$HOME/.npm-global/bin:$PATH"' >> ~/.zshrc && source ~/.zshrc
npm install -g jarvisai-code
```

## Sign in

```bash
jarvis login
```

Your browser opens a JarvisAI page. Check that it shows the same code as your terminal, sign in if you need to, and
press **Connect**. The terminal then has its own sign-in, kept in a file only your user account can read
(`~/.config/jarvisai/session.json`, or `%APPDATA%\jarvisai\session.json` on Windows). `jarvis logout` signs this
terminal out and leaves the app and your other devices signed in.

## Use it

```bash
cd my-project
jarvis                                    # start Jarvis here (Shift+Tab or /code for Jarvis Code)
jarvis --code                             # start in Jarvis Code, working on this folder
jarvis "what's the difference between let and const?"
cat app.js | jarvis --code "find the bug"  # ask about piped text (up to 20,000 characters)
jarvis usage                              # how much of your 5-hour and weekly limits is used
```

Type `/` to see the commands. They come from the same list as the `/` menu on the website and in the apps, so a
command works the same way everywhere it exists; the terminal shows the ones it can run:

| Group | Commands |
|---|---|
| Chat | `/model` picks the AI model. `/summarize`, `/explain` and `/translate <language>` send a ready-made request about the conversation or the last reply. |
| Code | `/mode` picks how much Jarvis Code asks first. `/plan <task>` asks for a plan before anything changes. `/review`, `/test` and `/explain-code` send a ready-made request about your code. |
| Conversation | `/new` starts a new conversation, `/clear` clears the screen, `/code` and `/chat` switch between Jarvis Code and Jarvis Chat. |
| App | `/usage` shows how much of your 5-hour and weekly limits is used, `/help` lists the commands and keys, `/logout` signs this terminal out, `/exit` quits. |

Typing part of a name is enough: `/ec` finds `/explain-code`.

| Key | What it does |
|---|---|
| Shift+Tab | Switch modes: Manual, Accept edits, Auto, Plan (in Jarvis Chat, it starts Jarvis Code) |
| Ctrl+C | Stop a reply; on an empty box, quit |
| Esc | Stop a reply, or clear what you typed |
| ↑ ↓ | Messages you sent before, or move in a menu |
| `\` then Enter | A new line in your message (pasting several lines works too) |
| Tab | Finish a `/` command |

## Jarvis Code and your files

Jarvis Code works on the folder you started `jarvis` in. The first time, it asks whether it may work there. It can
list, read and search the files in that folder and the folders inside it, change files, and run commands, as your
mode allows:

| Mode | What Jarvis Code does |
|---|---|
| Manual | Asks before every change and every command |
| Accept edits | Changes files without asking; asks before commands |
| Auto | Changes files and runs simple checks (tests, builds, lint, `git status`) without asking; asks before new files and other commands |
| Plan | Only looks around and shows a plan; changes nothing until you say go |

Every change is shown as a diff before it's made. It never opens files outside the folder (links that lead outside
are refused too) or secret files such as `.env` files, keys and the `.git` folder. Started in your home folder, it
also leaves the hidden files and app data there alone. Files that aren't UTF-8 text are never changed. A command stops
after 2 minutes, and Ctrl+C or Esc stops it sooner. Commands run with your own permissions, so read them before you say
yes. Tests and builds run your project's own scripts, which Jarvis may have just changed, so use Auto only in projects
you trust.

The terminal is the only place Jarvis Code runs commands. On the website (Chrome or Edge on a computer) and in the
Mac and Windows apps it can open a folder and edit its files in the chat, but it tells you which commands to run.

The same free AI models and limits apply as in the app. The folders you let Jarvis Code work in, your mode and your
model are kept in `~/.config/jarvisai/settings.json`.
