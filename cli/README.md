# Jarvis in your terminal

Chat with Jarvis, or with Jarvis Code for coding help, from the command line, using your JarvisAI account. Your
terminal chats are saved to your account, so they also show up in the JarvisAI app.

Needs [Node.js](https://nodejs.org) 18.17 or newer.

```bash
npm install -g jarvisai-code
```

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
jarvis                                    # chat with Jarvis
jarvis --code                             # chat with Jarvis Code
jarvis "what's the difference between let and const?"
cat app.js | jarvis --code "find the bug"  # ask about a file (up to 20,000 characters)
jarvis usage                              # how much of your 5-hour limit is left
```

In a chat, type `/help` for commands: `/code` and `/chat` switch between Jarvis Code and Jarvis, `/new` starts a new
chat, and `"""` on its own line starts and ends a message of several lines (for pasting code). Ctrl+C stops a reply,
and Ctrl+D quits.

The same free AI models and limits apply as in the app. Jarvis in the terminal can't read or change your files; for
that, use Jarvis Code in the JarvisAI app for Mac or Windows.
