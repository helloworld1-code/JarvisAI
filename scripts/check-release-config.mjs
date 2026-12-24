// Checks the settings a release build bakes into the app, before anything is built. Without a server address the app
// would look for the server on the phone itself, and nothing would say so.
//
//   node scripts/check-release-config.mjs
//
// It reads EXPO_PUBLIC_API_URL, EXPO_PUBLIC_TURNSTILE_SITE_KEY and (optional) EXPO_PUBLIC_MEDIA_URL from the
// environment, then asks the address whether it really is JarvisAI's server. Everything it checks is public: these
// values are inside every copy of the app.
import { BlockList, isIP } from 'node:net';
import { pathToFileURL } from 'node:url';

/** Addresses that only work on one computer or one home network */
const PRIVATE = new BlockList();
for (const [network, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]]) {
  PRIVATE.addSubnet(network, bits, 'ipv4');
}
for (const [network, bits] of [['::', 127], ['fc00::', 7], ['fe80::', 10]]) PRIVATE.addSubnet(network, bits, 'ipv6');

function reachable(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '');
  const version = isIP(host);
  if (version) return !PRIVATE.check(host, version === 6 ? 'ipv6' : 'ipv4');
  return host.includes('.') && !/\.(localhost|local|lan|home|internal|test)\.?$/i.test(host);
}

function addressProblems(name, value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    // reported below
  }
  if (!url || !/^https?:$/.test(url.protocol)) return [`${name} is not a web address. It should look like https://example.com.`];
  const problems = [];
  if (url.protocol !== 'https:') problems.push(`${name} must start with https, so nobody on the way can read what the app sends.`);
  if (url.username || url.password) problems.push(`${name} must not contain a name or password: it is readable in every copy of the app.`);
  if (!reachable(url.hostname)) problems.push(`${name} is ${url.hostname}, which a phone can’t reach over the internet.`);
  return problems;
}

/** What is wrong with these settings, in plain words; empty when a release can be built with them */
export function releaseProblems(env) {
  const problems = [];
  for (const name of ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_MEDIA_URL', 'EXPO_PUBLIC_TURNSTILE_SITE_KEY']) {
    if (env[name]?.trim() && env[name] !== env[name].trim()) problems.push(`${name} has a space or line break before or after it, which would be built into the app.`);
  }

  const api = env.EXPO_PUBLIC_API_URL?.trim();
  if (!api) problems.push('EXPO_PUBLIC_API_URL is not set. It is the address the app reaches JarvisAI’s server at.');
  else {
    problems.push(...addressProblems('EXPO_PUBLIC_API_URL', api));
    const url = URL.canParse(api) ? new URL(api) : null;
    if (url && (url.pathname !== '/' || url.search || url.hash)) {
      problems.push('EXPO_PUBLIC_API_URL must be the address alone, such as https://example.com: the app adds /api itself.');
    }
  }

  const media = env.EXPO_PUBLIC_MEDIA_URL?.trim();
  if (media) problems.push(...addressProblems('EXPO_PUBLIC_MEDIA_URL', media));

  const siteKey = env.EXPO_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  if (!siteKey) problems.push('EXPO_PUBLIC_TURNSTILE_SITE_KEY is not set. Without the security check nobody can sign in.');
  // Cloudflare's test keys start with 1x, 2x or 3x; the real server turns their answers down
  else if (!siteKey.startsWith('0x')) problems.push('EXPO_PUBLIC_TURNSTILE_SITE_KEY is a test key or not a site key. Real ones start with 0x.');
  // a site key has 24 characters, a secret key 35
  else if (siteKey.length > 30) {
    problems.push('EXPO_PUBLIC_TURNSTILE_SITE_KEY looks like the secret key. Use the site key here, and make a new secret key in Cloudflare: people who can see this run could read the old one.');
  }
  return problems;
}

/**
 * Whether this address is JarvisAI's server: signed out, /api/me answers 401 with JSON. 'no answer' means it is
 * asleep, busy or can't be reached from here, which says nothing about the address.
 */
export async function askServer(address, request = fetch) {
  let response;
  try {
    // the free server can take most of a minute to wake up
    response = await request(new URL('/api/me', address).href, { signal: AbortSignal.timeout(90_000) });
  } catch {
    return 'no answer';
  }
  if ([429, 502, 503, 504].includes(response.status)) return 'no answer';
  return response.status === 401 && /\bjson\b/.test(response.headers.get('content-type') ?? '') ? 'right' : 'wrong';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = releaseProblems(process.env);
  const address = process.env.EXPO_PUBLIC_API_URL?.trim();
  const answer = problems.length ? null : await askServer(address);
  if (answer === 'wrong') problems.push(`${address} does not answer like JarvisAI’s server, so the app could not sign in or chat.`);

  // on GitHub, "::error::" shows the line at the top of the run
  const mark = (kind) => (process.env.GITHUB_ACTIONS ? `::${kind}::` : '');
  for (const problem of problems) console.error(`${mark('error')}${problem}`);
  if (problems.length) {
    if (process.env.GITHUB_ACTIONS) console.error('Set these on GitHub: Settings → Secrets and variables → Actions → Variables.');
    process.exit(1);
  }
  if (answer === 'no answer') console.warn(`${mark('warning')}${address} did not answer just now. The address looks right, but nobody has confirmed it.`);
  console.log(`Release settings are fine. The app will use ${address}.`);
}
