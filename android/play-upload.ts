#!/usr/bin/env bun
// Uploads android/dist/teeth.aab to Google Play through the Publishing API and puts it on a track.
//   bun android/play-upload.ts [--track internal] [--status draft|completed] [--fraction 0.2] [--notes "text"] [--aab path]
// Credentials: a service-account JSON key whose account was invited in Play Console (Users and permissions) with release rights.
//   PLAY_SERVICE_ACCOUNT_JSON  the JSON itself (CI secret), or
//   PLAY_SERVICE_ACCOUNT_FILE  path to it (default ~/.config/teeth/play-service-account.json)
// Other env: RELEASE_NOTES (used when --notes is absent; Play allows 500 characters), PLAY_API_BASE (tests only).
// The app must already exist in Play Console. Play only accepts DRAFT releases until the app has been published once; when it
// rejects a non-draft release for that reason this script says so and retries as a draft instead of failing.
// --fraction f (0 < f < 1) turns a "completed" release into a staged rollout to that share of users.
import { createSign } from "node:crypto";
import { homedir } from "node:os";

process.chdir(import.meta.dir);
const pkg = "com.github.lordvlad.teeth";
const args = process.argv.slice(2);
const opt = (n: string, d: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? (args[i + 1] ?? d) : d; };
const track = opt("track", "internal");
const requested = opt("status", "draft");
const fraction = Number(opt("fraction", "0"));
const notes = [...opt("notes", process.env.RELEASE_NOTES ?? "").trim()].slice(0, 500).join("");
const aabPath = opt("aab", "dist/teeth.aab");
const base = process.env.PLAY_API_BASE ?? "https://androidpublisher.googleapis.com";
if (!["draft", "completed"].includes(requested)) throw new Error(`--status must be draft or completed, got ${requested}`);
if (fraction !== 0 && !(fraction > 0 && fraction < 1)) throw new Error(`--fraction must be between 0 and 1, got ${fraction}`);

interface ServiceAccount { client_email: string; private_key: string; token_uri: string }
const raw = process.env.PLAY_SERVICE_ACCOUNT_JSON
  ?? await Bun.file(process.env.PLAY_SERVICE_ACCOUNT_FILE ?? `${homedir()}/.config/teeth/play-service-account.json`).text();
const sa = JSON.parse(raw) as ServiceAccount;

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
async function accessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const claim = { iss: sa.client_email, scope: "https://www.googleapis.com/auth/androidpublisher", aud: sa.token_uri, iat: now, exp: now + 3000 };
  const unsigned = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64(JSON.stringify(claim))}`;
  const jwt = `${unsigned}.${b64(createSign("RSA-SHA256").update(unsigned).sign(sa.private_key))}`;
  const res = await fetch(sa.token_uri, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }) });
  const body = await res.json() as { access_token?: string; error?: string; error_description?: string };
  if (!body.access_token) throw new Error(`token request failed: ${body.error} ${body.error_description ?? ""}`);
  return body.access_token;
}

const token = await accessToken();
const api = `${base}/androidpublisher/v3/applications/${pkg}`;
async function call<T>(method: string, url: string, body?: BodyInit, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, { method, body, headers: { authorization: `Bearer ${token}`, ...headers } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url.replace(api, "")} -> ${res.status}: ${text}`);
  return (text ? JSON.parse(text) : {}) as T;
}
const json = { "content-type": "application/json" };

/** One edit: upload the bundle, put it on the track with the given status, commit. Deletes the edit if anything fails. */
async function release(status: "draft" | "completed"): Promise<void> {
  const edit = await call<{ id: string }>("POST", `${api}/edits`, "{}", json);
  console.log(`edit ${edit.id} opened for ${pkg}`);
  try {
    const aab = Bun.file(aabPath);
    console.log(`uploading ${aabPath} (${(aab.size / 1024).toFixed(1)} KB)...`);
    const bundle = await call<{ versionCode: number; sha256: string }>("POST",
      `${base}/upload/androidpublisher/v3/applications/${pkg}/edits/${edit.id}/bundles?uploadType=media`,
      new Uint8Array(await aab.arrayBuffer()), { "content-type": "application/octet-stream" });
    console.log(`uploaded: versionCode ${bundle.versionCode}, sha256 ${bundle.sha256}`);
    const staged = status === "completed" && fraction > 0;
    const entry = { name: `${bundle.versionCode}`, versionCodes: [String(bundle.versionCode)], status: staged ? "inProgress" : status,
      ...(staged ? { userFraction: fraction } : {}),
      ...(notes ? { releaseNotes: [{ language: opt("notes-lang", "de-DE"), text: notes }] } : {}) };
    await call("PUT", `${api}/edits/${edit.id}/tracks/${track}`, JSON.stringify({ track, releases: [entry] }), json);
    console.log(`assigned to track "${track}" as ${entry.status}${staged ? ` (${fraction * 100}% rollout)` : ""} release`);
    await call("POST", `${api}/edits/${edit.id}:commit`);
    console.log("committed");
  } catch (e) {
    await call("DELETE", `${api}/edits/${edit.id}`).catch(() => {});
    throw e;
  }
}

try {
  await release(requested);
} catch (e) {
  if (requested === "draft" || !/draft app/i.test(String(e))) throw e;
  console.log("::warning::Play only accepts draft releases until the app has been published once; retrying as a draft. Finish the release in Play Console.");
  await release("draft");
}
