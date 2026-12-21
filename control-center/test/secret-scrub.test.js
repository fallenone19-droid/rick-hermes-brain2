// Secret values are blanked out of tool results before they go to the model provider.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { REMOVED, isSecretFilePath, looksLikeKeyMaterial, scrubSecrets } from "../lib/secret-scrub.js";
import { classifySensitivity } from "../lib/task-command.js";

const FAKE = ["sk", "abcdefghijklmnop1234567890"].join("-"); // built here so no key-shaped text sits in the repo

test("the value of a secret environment variable is removed wherever it appears", () => {
  const env = { OLLAMA_API_KEY: "value-of-the-ollama-key", PATH: "/usr/bin", SHORT_TOKEN: "abc" };
  const out = scrubSecrets("auth: Bearer value-of-the-ollama-key and again value-of-the-ollama-key in /usr/bin", env);
  assert.equal(out, `auth: Bearer ${REMOVED} and again ${REMOVED} in /usr/bin`);
});

test("an env-file line with a secret name loses its whole value, the way hermes.env prints", () => {
  const text = 'API_KEY=supersecret\nexport DISCORD_BOT_TOKEN="abc.def"\nPORT=8787\n# a comment\nSMTP_PASS=hunter2\nDB_PASSWORD=p@ss,REST;more&x\nNAME=Rick\nTOKEN_LIMIT=4000\nKEY_FILE=/etc/ssl/ca.pem';
  const out = scrubSecrets(text, {});
  assert.doesNotMatch(out, /supersecret|abc\.def|hunter2|p@ss|REST|more/);
  assert.match(out, /^API_KEY=\[secret removed\]$/m);
  assert.match(out, /^export DISCORD_BOT_TOKEN="\[secret removed\]"$/m);
  assert.match(out, /^DB_PASSWORD=\[secret removed\]$/m); // no tail of the value is left behind
  for (const kept of ["PORT=8787", "NAME=Rick", "TOKEN_LIMIT=4000", "KEY_FILE=/etc/ssl/ca.pem"]) assert.ok(out.split("\n").includes(kept), kept);
});

test("well-known key shapes are removed even with no name beside them", () => {
  const kind = ["OPENSSH", "PRIVATE", "KEY"].join(" "); // built from parts: a fake key block, not a real one in the repo
  const pem = `-----BEGIN ${kind}-----\nAAAAB3Nza\n-----END ${kind}-----`;
  const out = scrubSecrets(`found ${FAKE} in a log\n${pem}\ndone`, {});
  assert.equal(out, `found ${REMOVED} in a log\n${REMOVED}\ndone`);
});

test("ordinary text is left exactly as it was", () => {
  const text = "exit 0\n--- stdout ---\nkey findings: 3 files changed\npassword policy looks fine\n";
  assert.equal(scrubSecrets(text, { HOME: "/home/x" }), text);
});

test("secret file names are recognised; ordinary names are not", () => {
  for (const p of ["/x/hermes.env", "C:\\Users\\a\\hermes\\.env", "app/.env.local", "/home/a/.ssh/id_ed25519", "certs/server.pem", "tls/site.key"]) assert.equal(isSecretFilePath(p), true, p);
  for (const p of ["/x/environment.md", "src/env.js", "notes/keys.txt", "README.md", "app/.env.example", ".env.sample", "x/.env.template"]) assert.equal(isSecretFilePath(p), false, p);
});

test("a real key pasted into chat is refused as key material; the words alone are not", () => {
  assert.equal(looksLikeKeyMaterial(`here is my key ${FAKE}`), true);
  assert.equal(classifySensitivity(`save this for later: ${FAKE}`).reason, "key_material");
  assert.equal(looksLikeKeyMaterial("crack the password hash on the training box"), false);
  assert.notEqual(classifySensitivity("where do I put my api key?").reason, "key_material");
});

test("ordinary code and settings with secret-sounding names are left exactly as they were", () => {
  const code = [
    "max_tokens: 4096",
    "  primaryKey: true,",
    "const token = parse(input);",
    "TOKEN_LIMIT=4000",
    "keyboard: qwerty",
    "keyboard: qwertyuiop",
    "tokenizer: whitespace",
    "  key: item.id,",
    "  key: item.identifier,",
    "passwordField = document.getElementById('pw')",
    "API_KEY=",
    "secret: null,",
    "SECRET_KEY = config.SECRET_KEY",
    "    TOKEN: process.env.TOKEN,",
    "export API_KEY=$OTHER_KEY",
    'API_KEY="${OLLAMA_API_KEY}"',
    "KEY_FILE=/etc/ssl/certs/ca.pem",
    '  cacheKey: "users:list:v2",',
    "  storageKey: 'rick-chat-v2-state',",
    '  primaryKey: "customer_id_2",',
    '  "hotkey": "ctrl+shift+f12",',
    '  data-key="row-12-col-3"',
    "passwordMinLength: 8,",
    "password = input.value",
    'API_KEY=<your key here>',
    "  password: string;",
    "  secretsExcluded: boolean,",
    '  const secret = process.env.GOOGLE_CLIENT_SECRET || "";',
    "  targetKey: WAKE_TARGET_OPPORTUNITY_INTAKE_EVALUATOR_V1,",
    '  const secretWhy = host === "3090" ? "x" : "";',
    '  "CURSOR_API_KEY=[REDACTED]",',
    '  "-keypass:file",',
    '  credentials: "same-origin",',
    '  CREDENTIAL_MUTATION: "NO",',
    '  export const MULTI_AGENT_MUTATION_AUTH = "PASS";',
    "  ACTIVE_REQ_STORAGE_KEY: ACTIVE_REQ_STORAGE_KEY,",
    '  export const RICK_CHAT_AUTH_METHOD = "Bearer OLLAMA_API_KEY";',
    "  Authorization: APPROVE_CANONICAL_REPO_RUNTIME_SLICE",
    "  REQUIRES_TOKEN = NO for sync",
    '  passwordLabel: "Enter your password",',
    '  { key: "ArrowDown", token: "word" }',
    "  // scheme://user:PASSWORD@host",
    '  secret: "Wake up 2 times a day",',
    "  authorization: acceptGap03ResidualTokenFor(",
    "  bypass: 'skip-check-2',",
    '  token: "V1_STATUS_OK",',
  ].join("\n");
  assert.equal(scrubSecrets(code, {}), code);
});

test("a quoted secret in a settings file is removed, comma and all", () => {
  const VALUE = ["k9", "Zx81Lm", "Qp44Rt", "Vw07"].join(""); // built here: 18 mixed characters, no real key
  const out = scrubSecrets(`{\n  "apiKey": "${VALUE}",\n  "name": "demo"\n}\nauth_token: "${VALUE}"\nclient_secret = '${VALUE}';`, {});
  assert.doesNotMatch(out, new RegExp(VALUE));
  assert.match(out, /"apiKey": "\[secret removed\]",/);
  assert.match(out, /"name": "demo"/);
});

test("realistic secrets are removed in the common ways of writing them", () => {
  const V = ["ab", "c123", "def456", "ghi789"].join(""); // stand-in values built here, none is a real key
  const J = ["eyJhbGciOiJIUzI1NiIsInR5cCI6", "eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFt", "SflKxwRJSMeKKF2QT4fwpMeJf36P"].join(".");
  const lines = [
    [`{"api_key":"${V}","x":1}`, V],
    [`      - API_KEY=${V}`, V],
    [`  "access_token": "${J}",`, J],
    [`token ${J} in a log line`, J],
    ['  "password": "correcthorsebatterystaple",', "correcthorsebatterystaple"],
    [`  "client_secret": "GOCSPX-${V}",`, V],
    [`  "apiKey": "a\\"b${V}",`, V],
    ["DB_PASSWORD=root", "root"],
    ["DB_PASS=12345678", "12345678"],
    ["SMTP_PWD=hunter2", "hunter2"],
    ['ADMIN_PASSWORD="correct horse battery"', "correct horse battery"],
    [`//registry.npmjs.org/:_authToken="npm_${V}"`, V],
    [`passphrase = "${V}"`, V],
    [`'password' => '${V}',`, V],
    [`export FOO_TOKEN=${V} && ./run.sh`, V],
    [`SLACK_WEBHOOK=https://hooks.example.test/services/T000/B000/${V}`, "hooks.example.test"],
    [`DATABASE_URL=postgres://rick:${V}@db.example.test:5432/app`, V],
    [`git clone https://rick:${V}@code.example.test/repo.git`, V],
    [`Authorization: Bearer ${V}${V}`, V],
    [`Authorization: token ${V}${V}`, V],
    [`Authorization: Bot ${V}${V}`, V],
    [`"Authorization": "${V}${V}"`, V],
    [`authorization: bearer ${V}${V}`, V],
    [`\uFEFFAPI_KEY=${V}`, V],
    [`GPG_PASSPHRASE=${V}`, V],
    [`OPENAI_KEY_PROD_EU=${V}`, V],
    [`SET API_TOKEN=${V}`, V],
    [`set "API_TOKEN=${V}"`, V],
    [`      - "POSTGRES_PASSWORD=${V}"`, V],
    [`APP_SECRETS=${V}`, V],
    [`DB_PASSWORD=$Abc${V}`, V],
    [`DISCORD_BOT_TOKEN=xxxxxxxx.yyyyyy.zzzzzzzzzzzz`, "yyyyyy"],
    [`REDIS_URL=redis://:${V}@cache.example.test:6379`, V],
    [`mongodb://rick:%21${V}@db.example.test/app`, V],
    [`  auth: { user: "rick", pass: '${V}' },`, V],
    [`{"body":"{\\"api_key\\": \\"${V}\\"}"}`, V],
    [`config["password"] = "${V}"`, V],
  ];
  for (const [line, secret] of lines) {
    const out = scrubSecrets(line, {});
    assert.ok(!out.includes(secret), `${line} -> ${out}`);
    assert.ok(out.includes(REMOVED), line);
  }
  assert.equal(scrubSecrets(`{"api_key":"${V}","x":1}`, {}), `{"api_key":"${REMOVED}","x":1}`);
  assert.equal(scrubSecrets(`DATABASE_URL=postgres://rick:${V}@db.example.test:5432/app`, {}), `DATABASE_URL=postgres://rick:${REMOVED}@db.example.test:5432/app`);
});

test("the filter leaves this folder's own source code byte for byte as it was", () => {
  const root = path.resolve(import.meta.dirname, "..");
  let files = 0;
  const changed = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      if (name === "node_modules" || name === "job-builder-bundle") continue;
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.(js|mjs|css|json|md|ps1|py|sh)$/.test(name)) {
        files += 1;
        const text = fs.readFileSync(p, "utf8");
        const out = scrubSecrets(text, {});
        if (out !== text) {
          const a = text.split("\n");
          const b = out.split("\n");
          changed.push(`${path.relative(root, p)}: ${a.find((l, i) => l !== b[i])?.trim().slice(0, 120)}`);
        }
      }
    }
  };
  walk(path.join(root, "lib"));
  walk(path.join(root, "public"));
  assert.ok(files > 150, `only ${files} files read`);
  assert.deepEqual(changed, []);
});

test("the shell's own folder and socket pointers are not secrets, and a very long line stays fast", () => {
  const env = { PWD: "/home/omni", OLDPWD: "/home/omni/projects", SSH_AUTH_SOCK: "/run/user/1000/keyring/ssh", RICK_API_KEY: "value-of-the-real-key" };
  const text = "cd /home/omni/projects && ls /home/omni && echo /run/user/1000/keyring/ssh value-of-the-real-key";
  assert.equal(scrubSecrets(text, env), `cd /home/omni/projects && ls /home/omni && echo /run/user/1000/keyring/ssh ${REMOVED}`);
  for (const line of ["a".repeat(40_000), "ab.".repeat(14_000), "0123456789abcdef".repeat(2_500), "x".repeat(1_000_000)]) {
    const started = Date.now();
    assert.equal(scrubSecrets(line, {}), line);
    assert.ok(Date.now() - started < 1500, `${line.length} characters took ${Date.now() - started} ms`);
  }
});
