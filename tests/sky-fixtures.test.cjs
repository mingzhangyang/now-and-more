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
   every run. Only a local run with no cached archive may skip on a fetch
   rejection. CI, an unrepaired corrupt cache, and HTTP/checksum errors fail. */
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
async function archiveBytes(expected, { directory = cacheDir, download = fetch,
  ci = process.env.CI === "true" || process.env.CI === "1" } = {}) {
  const cached = path.join(directory, ARCHIVE);
  const corrupt = fs.existsSync(cached);
  if (corrupt) {
    const buf = fs.readFileSync(cached);
    if (sha256(buf) === expected) return buf;
    // Keep the bad bytes until a verified replacement is ready. Otherwise a
    // second offline attempt could mistake a corrupt cache for a cold cache.
  }
  let res;
  try {
    res = await download(URL_BASE + ARCHIVE, { signal: AbortSignal.timeout(30000) });
  } catch (err) {
    const reason = `cannot download ${ARCHIVE} from the ${TAG} release ` +
      `(${err.cause?.code || err.name}: ${err.message})`;
    if (corrupt) throw new Error(`${cached} does not match the published SHA256SUMS; ${reason}`, { cause: err });
    if (ci) throw new Error(`CI requires verified release fixtures: ${reason}`, { cause: err });
    return { skip: `offline: ${reason} and no cached copy in ${directory}` };
  }
  assert.ok(res.ok, `${ARCHIVE} HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  assert.equal(sha256(buf), expected, `${ARCHIVE} does not match the published SHA256SUMS`);
  fs.mkdirSync(directory, { recursive: true });
  const tmp = cached + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, buf);
  fs.renameSync(tmp, cached);
  return buf;
}

test("Sky Engine archive download policy", async (t) => {
  const valid = Buffer.from("verified fixture archive");
  const bad = Buffer.from("corrupt archive");
  const expected = sha256(valid);
  const offline = async () => { throw new Error("fetch failed", { cause: { code: "ECONNRESET" } }); };
  const response = (bytes) => async () => new Response(bytes);
  const cache = (sub, bytes) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "sky-fixtures-test-"));
    sub.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    if (bytes) fs.writeFileSync(path.join(directory, ARCHIVE), bytes);
    return directory;
  };

  await t.test("CI cold cache fails on network rejection", async (sub) => {
    await assert.rejects(archiveBytes(expected, { directory: cache(sub), download: offline, ci: true }),
      /CI requires verified release fixtures.*ECONNRESET/);
  });
  await t.test("local cold cache can skip offline", async (sub) => {
    const got = await archiveBytes(expected, { directory: cache(sub), download: offline, ci: false });
    assert.match(got.skip, /offline:.*ECONNRESET.*no cached copy/);
  });
  await t.test("default policy follows CI environment", async (sub) => {
    const got = archiveBytes(expected, { directory: cache(sub), download: offline });
    if (process.env.CI === "true" || process.env.CI === "1") {
      await assert.rejects(got, /CI requires verified release fixtures/);
    } else {
      assert.match((await got).skip, /offline:/);
    }
  });
  for (const ci of [false, true]) {
    await t.test(`corrupt cache cannot skip (CI=${ci})`, async (sub) => {
      const directory = cache(sub, bad);
      for (let attempt = 0; attempt < 2; attempt++) {
        await assert.rejects(archiveBytes(expected, { directory, download: offline, ci }),
          /does not match the published SHA256SUMS.*ECONNRESET/);
        assert.deepEqual(fs.readFileSync(path.join(directory, ARCHIVE)), bad);
      }
    });
  }
  await t.test("verified cache works offline in CI", async (sub) => {
    const directory = cache(sub, valid);
    assert.deepEqual(await archiveBytes(expected, { directory, download: offline, ci: true }), valid);
  });
  await t.test("verified download repairs corrupt cache", async (sub) => {
    const directory = cache(sub, bad);
    assert.deepEqual(await archiveBytes(expected, { directory, download: response(valid), ci: true }), valid);
    assert.deepEqual(fs.readFileSync(path.join(directory, ARCHIVE)), valid);
  });
  await t.test("HTTP error fails even locally", async (sub) => {
    await assert.rejects(archiveBytes(expected, { directory: cache(sub), ci: false,
      download: async () => new Response(null, { status: 503 }) }), /HTTP 503/);
  });
  await t.test("invalid download cannot replace corrupt cache or skip", async (sub) => {
    const directory = cache(sub, bad);
    await assert.rejects(archiveBytes(expected, { directory, download: response(bad), ci: false }),
      /does not match the published SHA256SUMS/);
    assert.deepEqual(fs.readFileSync(path.join(directory, ARCHIVE)), bad);
  });
});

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
