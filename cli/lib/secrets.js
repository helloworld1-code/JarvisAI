// The files Jarvis Code never opens, in any mode. One list for this terminal app, the website and the Mac and Windows
// app (src/lib/code/folder.ts). The Mac and Windows app also blocks them itself, in
// desktop/src-tauri/capabilities/main-folder.json: tests/secret-files.test.mjs fails if a name is missing there.

const FOLDERS = /(^|\/)(\.(ssh|aws|gnupg|git|envs)|\.config\/(gh|gcloud|jarvisai))(\/|$)/;
/** Sign-ins and passwords in folders that can hold a project's own files too, such as .docker/nginx.conf */
const PATHS = /(^|\/)(\.docker\/config\.json|\.kube\/config([^a-z/][^/]*)?|\.azure\/(accesstokens|msal_|service_principal_)[^/]*|secrets\/[^/]*\.txt)$/;

const FILES = [
  /^\.env(rc)?([^a-z]|$)|\.env$|^\.dev\.vars(\.|$)|^local\.settings\.json$/, // settings that hold passwords and keys
  // sign-ins of other tools
  /^(\.npmrc|\.yarnrc\.yml|[._]netrc|\.pypirc|\.pgpass|pgpass\.conf|\.my\.cnf|\.mylogin\.cnf|\.htpasswd|\.git-credentials|\.vault-token)$/,
  /^(\.s3cfg|\.boto|\.dockercfg|\.terraformrc|terraform\.rc|\.databrickscfg|\.clasprc\.json|\.sentryclirc|sentry\.properties)$/,
  /kubeconfig([^a-z][^/]*)?\.(json|ya?ml)$|kubeconfig$/,
  /^\.?credentials$|credentials([^a-z][^/]*)?\.(json|csv|toml|ya?ml|ini|txt|xml|properties)$/,
  /^\.?(secret|secrets[^/]*)\.(json|toml|ya?ml)$|^\.secrets?$/,
  /^passwords?\.(txt|csv)$|(db|root)[-_]password\.txt$|^\.?vault[-_]pass(word)?(\.txt)?$|api[-_]?keys?\.txt$/,
  /^client_secret.*\.json$|service[-_]?account.*\.json$|firebase-adminsdk.*\.json$|^token\.(json|pickle)$/, // Google's
  /(^rootkey|accesskeys)\.csv$/, // Amazon's
  /^id_(rsa|dsa|ecdsa|ed25519)|\.(pem|key|p8|p12|pfx|ppk|keystore|jks)$|^key(store)?\.properties$/, // keys, and their passwords
  /\.kdbx?$/, // KeePass
  /\.tfvars(\.json)?$|\.tfstate(\.|$)/, // Terraform
];
/** What editors, computers and people add to the name of a copy: "~", ".bak", " copy 2", " (1)", " - Copy (2)" */
const COPY = /(~|\.(bak|old|orig|save|swp))+$|( -)? copy( \d+)?(?=[ .]|$)| \(\d+\)(?=\.|$)/g;

// the first line of a private key and, a few lines further at most, the key itself: code that only mentions keys is fine
const PRIVATE_KEY = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----[\s\S]{0,300}?[A-Za-z0-9+/]{40}/;

export const OFF_LIMITS = 'That file is off limits: Jarvis Code never opens secret files such as .env files, keys or the .git folder.';
export const KEY_INSIDE = 'That file is off limits: there’s a private key in it.';

/** True for a path Jarvis Code never opens. Names are separated by "/", and a folder's path ends with one. */
export function isSecretPath(path) {
  // a Mac opens .ssh for ".ſsh" (a long s), and Windows opens .env for ".env::$DATA"
  const plain = path.normalize('NFKC').toLowerCase();
  return [plain, plain.replace(/:[^/]*/g, '')].some((spelling) => {
    const start = spelling.lastIndexOf('/') + 1;
    const name = spelling.slice(start).replace(COPY, '');
    return FOLDERS.test(spelling) || PATHS.test(spelling.slice(0, start) + name) || FILES.some((pattern) => pattern.test(name));
  });
}

/** True for text with a private key in it, whatever the file is called */
export function holdsPrivateKey(text) {
  return PRIVATE_KEY.test(text);
}
