# Contributing to JarvisAI

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Reporting a bug or asking for a feature

Open an [issue](https://github.com/helloworld1-code/JarvisAI/issues/new/choose) and pick a template. For a security
problem, follow [SECURITY.md](SECURITY.md) instead of opening an issue.

## Making a change

1. Fork the repo and create a branch from `main`.
2. Set up the app and the server as described in the [README](README.md#run-it-yourself).
3. Make your change. Keep it focused on one thing.
4. Before opening a pull request, run these and make sure they pass:
   ```bash
   npx tsc --noEmit
   npx expo lint
   ```
   If you changed the server, also run `npx tsc --noEmit` and the checks in `server/` (`npm run check:auth`,
   `npm run check:data`) with the Docker stack running.
5. Open a pull request and fill in the template: what changed, why, and how you tested it. Add screenshots for
   anything you can see.

## How the code is laid out

- `src/app/`: the screens (Expo Router; every file is a route)
- `src/components/`, `src/lib/`: shared pieces and helpers
- `server/`: the API (Hono, Prisma, Better Auth)
- `desktop/`: the Mac and Windows app (Tauri)

Use `npx expo install <package>` to add app packages so the versions match the Expo SDK.

## Code of conduct

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

By contributing, you agree your contribution is licensed under the [MIT License](LICENSE).
