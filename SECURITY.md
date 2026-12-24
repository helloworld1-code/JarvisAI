# Security Policy

## Supported versions

Only the latest version gets security fixes: the website at https://jarvisai.expo.app and the
newest downloads on [Releases](https://github.com/helloworld1-code/JarvisAI/releases). The website updates for everyone at once;
the Android, Mac and Windows apps should be updated to the latest release.

## Jarvis Code and your files

Jarvis Code in the Mac and Windows apps, on the website in Chrome or Edge, and in the terminal app (`jarvis`), can
read and change files on your computer, so it has its own limits:

- In the Mac and Windows apps and on the website (Chrome or Edge on a computer) it works in the Code side of the
  chat. It reaches a folder only after you pick it: in the system's folder dialog (apps), or in your browser, which
  then asks you to allow editing (website). Reloading the page closes the folder. The apps' window could still reach
  a folder you picked until you quit the app.
- It works in one folder: the one you picked, or the one you start `jarvis` in, after you say yes the first time
  (terminal). Paths outside it are refused. In the apps and the terminal, links inside it that lead outside are
  refused too; on the website, the browser decides how such links behave. If you open another folder while Jarvis is
  working, the task stops.
- Secret files are always off limits, in every mode: `.env` files, keys and certificates, `.ssh`, `.aws`, `.git`,
  `.npmrc` and similar, and any file with a private key in it. The others are known by their names, so Jarvis can still
  read a password that's kept in an ordinary file, such as your source code. Commands run with your own permissions, so
  one you approve can read any file.
- You choose how much it asks first: **Manual** (the default) asks before every change, **Accept edits** changes and
  creates files without asking, **Auto** changes files without asking but asks before it creates one, and **Plan**
  changes nothing. Every change is shown either way. In the terminal, Shift+Tab or `/mode` switches between them.
- Commands run only in the terminal app, on your computer, in the project folder, and stop after 2 minutes. Jarvis
  asks before each one, except that **Auto** runs simple checks without asking: one test, build or lint command, or a
  read-only Git command that shows no secret file. Tests and builds run your project's own scripts, which Jarvis may
  have just changed, so they can do anything you can do on your computer. Use Auto only in projects you trust.
- Jarvis's server passes messages on to the AI model: what you write, and what Jarvis reads in your files. The server
  can't open your folder and never runs anything.

The terminal app (`jarvis`) signs in with its own session, kept in your user's settings folder. Signing out there ends
that session on the server. On the website and in the Mac and Windows apps, Jarvis Code uses your normal sign-in.

## Reporting a vulnerability

Please **don't open a public issue** for a security problem.

Report it privately instead: open the repo's **Security** tab and choose
**[Report a vulnerability](https://github.com/helloworld1-code/JarvisAI/security/advisories/new)**. Only the
maintainer can see the report.

Please include what you found, the steps to reproduce it, and what someone could do with it. You'll get a reply
within a week. Once it's fixed, you'll be credited in the advisory if you'd like.

## Please don't

- access, change or delete other people's accounts or data;
- run tests that slow the service down for others (load or denial-of-service tests);
- send spam or phishing through the sign-up or password-reset emails.
