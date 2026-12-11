# Security Policy

## Supported versions

Only the latest version gets security fixes: the website at https://jarvisai.expo.app and the
newest downloads on [Releases](https://github.com/helloworld1-code/JarvisAI/releases). The website updates for everyone at once;
the Android, Mac and Windows apps should be updated to the latest release.

## Jarvis Code and your files

Jarvis Code in the Mac and Windows apps, on the website in Chrome or Edge, and in the terminal app (`jarvis`), can
read and change files on your computer, so it has its own limits:

- In the Mac and Windows apps it works in a separate window that's part of the app. The main window, which shows the
  website, can't reach your files at all.
- On the website it works in its own tab (`/code/index.html`), which reaches a folder only after you pick it and your
  browser asks you to allow editing. That tab runs only its own files, refuses to work inside another site's frame,
  and can't run commands. Reloading it closes the folder.
- It can only reach one folder: the one you pick in the system's folder dialog (Mac and Windows apps) or in your
  browser (website), or the one you start `jarvis` in, after you say yes the first time (terminal). Paths outside it
  are refused. In the apps and the terminal, links inside it that lead outside are refused too; on the website, the
  browser decides how such links behave.
- Secret files are always off limits, in every mode: `.env` files, keys and certificates, `.ssh`, `.aws`, `.git`,
  `.npmrc` and similar.
- You choose how much it asks first: **Manual** (the default) asks before every change and every command, **Accept
  edits** changes files without asking but asks before commands, **Auto** also runs simple checks (one test, build,
  lint or read-only git command) without asking, and **Plan** changes nothing. Every change is shown either way. In
  the terminal, Shift+Tab or `/mode` switches between them. The website has no Auto, because it can't run commands.
- Jarvis's server only passes messages to the AI model. It never sees your folder and never runs anything; commands
  run on your computer, in the project folder, and stop after 2 minutes.

The desktop Code window and the terminal app (`jarvis`) each sign in with their own session, kept in the app's or
your user's settings folder. Signing them out ends that session on the server. The website's Jarvis Code tab uses your
normal sign-in on the site.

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
