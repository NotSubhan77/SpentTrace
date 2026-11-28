/**
 * Packages the compiled Next.js UI (out/) and hot-updatable Electron JS modules
 * into updates/bundle.json.gz + updates/latest.json for instant in-app OTA updates.
 * Strictly excludes oauth.local.json so secrets are NEVER packaged or committed!
 */
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "out");
const ELECTRON_DIR = path.join(ROOT, "electron");
const UPDATES_DIR = path.join(ROOT, "updates");

const dbSrc = fs.readFileSync(path.join(ELECTRON_DIR, "db.js"), "utf8");
const verMatch = dbSrc.match(/APP_DISPLAY_VERSION\s*=\s*["']([^"']+)["']/);
const version = verMatch ? verMatch[1] : "0.00.9";
const notesArg = process.argv.slice(2).join(" ").trim();
const notes =
  notesArg ||
  `SpendTrace v${version} — instant in-app code update (no new installer required).`;

if (!fs.existsSync(path.join(OUT_DIR, "index.html"))) {
  console.error("ERROR: out/index.html not found. Run `npm run build:web` first.");
  process.exit(1);
}

const files = {};

function walk(dir, prefix) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      walk(full, rel);
    } else if (entry.isFile()) {
      files[rel] = fs.readFileSync(full).toString("base64");
    }
  }
}

walk(OUT_DIR, "out");

const HOT_ELECTRON_FILES = ["db.js", "ai.js", "csv.js", "gdrive.js", "googleAuth.js", "reports.js", "lanSync.js", "ota.js"];
for (const fname of HOT_ELECTRON_FILES) {
  const full = path.join(ELECTRON_DIR, fname);
  if (fs.existsSync(full)) {
    files[`electron/${fname}`] = fs.readFileSync(full).toString("base64");
  }
}

fs.mkdirSync(UPDATES_DIR, { recursive: true });

const payload = {
  version,
  notes,
  publishedAt: new Date().toISOString(),
  files,
};

const gz = zlib.gzipSync(Buffer.from(JSON.stringify(payload), "utf8"), { level: 9 });
const bundlePath = path.join(UPDATES_DIR, "bundle.json.gz");
fs.writeFileSync(bundlePath, gz);

const manifest = {
  version,
  notes,
  bundleUrl: `https://raw.githubusercontent.com/NotSubhan77/SpentTrace/v${version}/updates/bundle.json.gz`,
  sizeBytes: gz.length,
  publishedAt: payload.publishedAt,
};
fs.writeFileSync(
  path.join(UPDATES_DIR, "latest.json"),
  JSON.stringify(manifest, null, 2) + "\n",
  "utf8"
);

console.log(
  `Packed SpendTrace OTA v${version}: ${Object.keys(files).length} files -> ${(
    gz.length / 1024
  ).toFixed(1)} KB (${bundlePath})`
);
