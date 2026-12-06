# Accessibility

JarvisAI should work for everyone, including people who use a screen reader, a keyboard, larger text or voice.

## What we aim for

- Every button and field has a label that screen readers (VoiceOver, TalkBack, NVDA) read out.
- Text and controls keep enough contrast in both light and dark mode.
- Status messages (errors, "Checking…", "Signed in") are announced as they appear.
- Voice input and hands-free voice mode, so you can talk instead of typing, with replies read aloud.
- Voice mode's moving waveform stays still when your device's Reduce Motion setting is on.

## Where it runs

- Web: current Safari, Chrome, Edge and Firefox (https://jarvisai.expo.app)
- Android app, Mac app (macOS 11+), Windows app (10 and 11), iPhone and iPad through Safari's Add to Home Screen

## Known limitations

- The security check at sign-in (Cloudflare Turnstile) sometimes asks you to tick a box; it's made by Cloudflare and
  follows their accessibility support.
- Pip the robot's reactions (looking at the field you type in, covering his eyes for passwords) are visual only;
  they're decoration, and nothing in the app depends on seeing them.

## Reporting a barrier

If something gets in your way, please [open an issue](https://github.com/helloworld1-code/JarvisAI/issues/new/choose)
using the bug report template and mention the device, the assistive technology you use and what happened. Barriers
are treated as bugs.
