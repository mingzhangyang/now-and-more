"use strict";
/* Shared Sky Engine regression fixtures (M5).
   The release's npm archive carries Elsewhere's reference results
   (package/fixtures/sky-engine-fixtures.json, exported as
   "@orangely/sky-engine/fixtures.json") and their checker
   (package/fixtures/verify.mjs). This test downloads that archive once,
   checks it against the vendored SHA256SUMS, unpacks the two files into a
   cache outside the repository (the repository root is the deployed site),
   and runs the checker against vendor/sky-engine/<version>/sky-engine.mjs.

   Cache: $SKY_ENGINE_CACHE_DIR, else $XDG_CACHE_HOME/now-and-more/sky-engine,
   else ~/.cache/now-and-more/sky-engine. A cached archive is re-hashed on
   every run. Without a cached archive and without network the test is
   skipped and says why; a checksum mismatch or an HTTP error fails. */
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const zlib = require("node:zlib");
const test = require("node:test");

const VERSION = "0.3.0";
const TAG = "sky-engine-v" + VERSION;
const ARCHIVE = `orangely-sky-engine-${VERSION}.tgz`;
const URL_BASE = `https://github.com/mingzhangyang/elsewhere/releases/download/${TAG}/`;
const sdkDir = path.join(__dirname, "..", "vendor/sky-engine", VERSION);
const cacheRoot = process.env.SKY_ENGINE_CACHE_DIR ||
  path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"), "now-and-more", "sky-engine");
const cacheDir = path.join(cacheRoot, VERSION);
const WANT = {
  "package/fixtures/sky-engine-fixtures.json": "sky-engine-fixtures.json",
  "package/fixtures/verify.mjs": "verify.mjs",
};

function publishedSha(name) {
  const sums = fs.readFileSync(path.join(sdkDir, "SHA256SUMS"), "utf8").trim().split(/\n/);
  for (const line of sums) {
    const match = /^([a-f0-9]{64})\s+(\S+)$/.exec(line.trim());
    if (match && match[2] === name) return match[1];
  }
  throw new Error(name + " is not listed in vendored SHA256SUMS");
}

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/* Minimal ustar reader: regular files only, enough for an npm pack archive. */
function untar(buf) {
  const files = new Map();
  let off = 0;
  while (off + 512 <= buf.length) {
    const header = buf.subarray(off, off + 512);
    if (header.every((b) => b === 0)) break;
    const field = (start, len) => header.subarray(start, start + len).toString("utf8").replace(/\0.*$/s, "");
    const name = field(0, 100);
    const prefix = field(345, 155);
    const size = parseInt(field(124, 12).trim() || "0", 8);
    const type = field(156, 1) || "0";
    const full = prefix ? prefix + "/" + name : name;
    const body = off + 512;
    if (type === "0") files.set(full, buf.subarray(body, body + size));
    off = body + Math.ceil(size / 512) * 512;
  }
  return files;
}

/* Returns the archive bytes, or { skip: reason }. */
async function archiveBytes(expected) {
  const cached = path.join(cacheDir, ARCHIVE);
  if (fs.existsSync(cached)) {
    const buf = fs.readFileSync(cached);
    if (sha256(buf) === expected) return buf;
    fs.rmSync(cached); // stale or partial: fetch again
  }
  let res;
  try {
    res = await fetch(URL_BASE + ARCHIVE, { signal: AbortSignal.timeout(30000) });
  } catch (err) {
    return { skip: `offline: cannot download ${ARCHIVE} from the ${TAG} release ` +
      `(${err.cause?.code || err.name}: ${err.message}) and no cached copy in ${cacheDir}` };
  }
  assert.ok(res.ok, `${ARCHIVE} HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  assert.equal(sha256(buf), expected, `${ARCHIVE} does not match the published SHA256SUMS`);
  fs.mkdirSync(cacheDir, { recursive: true });
  const tmp = cached + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, cached);
  return buf;
}

test(`Sky Engine ${VERSION} passes its shared release fixtures`, async (t) => {
  const expected = publishedSha(ARCHIVE);
  const manifest = JSON.parse(fs.readFileSync(path.join(sdkDir, "manifest.json"), "utf8"));
  assert.equal(manifest.files.find((f) => f.name === ARCHIVE)?.sha256, expected);

  const got = await archiveBytes(expected);
  if (got.skip) {
    t.skip(got.skip);
    return;
  }
  const entries = untar(zlib.gunzipSync(got));
  // The archive's own copy of the engine is the vendored one, byte for byte.
  assert.equal(sha256(entries.get("package/sky-engine.mjs")), publishedSha("sky-engine.mjs"));
  const out = {};
  for (const [inside, local] of Object.entries(WANT)) {
    const bytes = entries.get(inside);
    assert.ok(bytes, inside + " missing from " + ARCHIVE);
    out[local] = path.join(cacheDir, local);
    fs.writeFileSync(out[local], bytes);
  }

  const sdk = await import(pathToFileURL(path.join(sdkDir, "sky-engine.mjs")).href);
  const { verifySkyEngineFixtures } = await import(pathToFileURL(out["verify.mjs"]).href);
  const fixtures = JSON.parse(fs.readFileSync(out["sky-engine-fixtures.json"], "utf8"));
  const rows = sdk.decodeStarColumns(JSON.parse(fs.readFileSync(path.join(sdkDir, "stars.json"), "utf8")));
  const { checked, failures } = await verifySkyEngineFixtures(sdk, fixtures, { catalogRows: rows });
  assert.deepEqual(failures, []);
  assert.ok(checked >= fixtures.astronomy.length + fixtures.moon.length, `checked ${checked}`);
});

test("site uses only the stable Sky Engine API", async () => {
  const sdk = await import(pathToFileURL(path.join(sdkDir, "sky-engine.mjs")).href);
  const used = ["createSkyScene", "starCatalogLoaded", "decodeStarColumns", "renderIllustration",
    "renderSkyChart", "installMoonTexture", "renderMoonPhase"];
  for (const name of used) assert.equal(typeof sdk[name], "function", name);
  const adapter = fs.readFileSync(path.join(__dirname, "..", "js/sky-engine-adapter.js"), "utf8");
  const calls = new Set([...adapter.matchAll(/(?<![\w-])engine\.([A-Za-z_$][\w$]*)\b(?!\.)/g)].map((m) => m[1]));
  assert.deepEqual([...calls].sort(), [...used].sort());
  // Removed in 0.3.0; the lower-level building blocks live under `advanced`.
  for (const gone of ["STAR_CATALOG", "CONSTELLATIONS"]) assert.equal(gone in sdk, false, gone);
  for (const word of ["STAR_CATALOG", "CONSTELLATIONS", "advanced"]) {
    assert.equal(adapter.includes(word), false, word);
  }
});
