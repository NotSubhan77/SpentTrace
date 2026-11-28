const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const http = require("node:http");
const https = require("node:https");
const zlib = require("node:zlib");

const OTA_API_MANIFEST_URL =
  "https://api.github.com/repos/NotSubhan77/SpentTrace/contents/updates/latest.json?ref=main";
const OTA_RAW_MANIFEST_URL =
  "https://raw.githubusercontent.com/NotSubhan77/SpentTrace/main/updates/latest.json";

function getOtaRootDir() {
  const localAppData =
    process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  return path.join(localAppData, "ActualRS", "Tracker", "ota");
}

function getOtaCurrentDir() {
  return path.join(getOtaRootDir(), "current");
}

function getOtaPointerFile() {
  return path.join(getOtaRootDir(), "active.json");
}

function compareSemver(a, b) {
  const pa = String(a || "0")
    .replace(/^v/i, "")
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "0")
    .replace(/^v/i, "")
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function cleanupOldBundleDirs(keepDirName) {
  try {
    const root = getOtaRootDir();
    if (!fs.existsSync(root)) return;
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (entry.name === keepDirName) continue;
      if (
        entry.name.startsWith("bundle-") ||
        entry.name.startsWith("staging-") ||
        entry.name.startsWith("prev-")
      ) {
        try {
          fs.rmSync(path.join(root, entry.name), { recursive: true, force: true });
        } catch {
          // ignore locked directories from a previous process
        }
      }
    }
  } catch {
    // ignore cleanup errors
  }
}

/**
 * Decides whether to boot from the installed .exe's built-in bundle or a newer OTA hot-update bundle.
 * Uses versioned folders pointed to by active.json so Windows NEVER hits EPERM/EBUSY directory locks!
 */
function resolveActiveBundle(builtinElectronDir, builtinOutDir, builtinVersion) {
  const rootDir = getOtaRootDir();
  const candidates = [];

  // 1. Primary: versioned pointer file active.json
  try {
    const pointerPath = getOtaPointerFile();
    if (fs.existsSync(pointerPath)) {
      const ptr = JSON.parse(fs.readFileSync(pointerPath, "utf8"));
      if (ptr && ptr.dir && ptr.version) {
        const dir = path.join(rootDir, String(ptr.dir));
        candidates.push({ version: String(ptr.version).trim(), dir, dirName: String(ptr.dir) });
      }
    }
  } catch {
    // ignore invalid pointer
  }

  // 2. Fallback: legacy ota/current folder
  try {
    const curDir = getOtaCurrentDir();
    const verFile = path.join(curDir, "version.json");
    if (fs.existsSync(verFile)) {
      const meta = JSON.parse(fs.readFileSync(verFile, "utf8"));
      if (meta && meta.version) {
        candidates.push({ version: String(meta.version).trim(), dir: curDir, dirName: "current" });
      }
    }
  } catch {
    // ignore
  }

  let best = null;
  for (const c of candidates) {
    const otaOut = path.join(c.dir, "out");
    const otaElectron = path.join(c.dir, "electron");
    if (
      c.version &&
      compareSemver(c.version, builtinVersion) > 0 &&
      fs.existsSync(path.join(otaOut, "index.html")) &&
      fs.existsSync(path.join(otaElectron, "db.js"))
    ) {
      if (!best || compareSemver(c.version, best.activeVersion) > 0) {
        best = {
          activeVersion: c.version,
          outDir: otaOut,
          electronDir: otaElectron,
          dirName: c.dirName,
          isOta: true,
        };
      }
    }
  }

  if (best) {
    setTimeout(() => cleanupOldBundleDirs(best.dirName), 4000);
    return best;
  }

  return {
    activeVersion: builtinVersion,
    outDir: builtinOutDir,
    electronDir: builtinElectronDir,
    isOta: false,
  };
}

/**
 * Checks updates/latest.json via GitHub Contents API first (ZERO 5-minute CDN lag!),
 * with instant fallback to raw.githubusercontent.com.
 */
async function checkForOtaUpdate(currentVersion) {
  let manifest = null;

  // 1. Zero-cache GitHub Contents API raw endpoint
  try {
    const apiResp = await fetch(`${OTA_API_MANIFEST_URL}&t=${Date.now()}`, {
      headers: {
        Accept: "application/vnd.github.raw",
        "User-Agent": "SpendTrace-OTA-Updater",
        "Cache-Control": "no-cache",
      },
    });
    if (apiResp.ok) {
      manifest = await apiResp.json();
    }
  } catch {
    // fall through to raw CDN
  }

  // 2. Fallback: raw.githubusercontent.com
  if (!manifest) {
    const rawResp = await fetch(`${OTA_RAW_MANIFEST_URL}?t=${Date.now()}`, {
      headers: {
        "User-Agent": "SpendTrace-OTA-Updater",
        "Cache-Control": "no-cache",
      },
    });
    if (!rawResp.ok) {
      throw new Error(`Could not check SpendTrace update feed (HTTP ${rawResp.status}).`);
    }
    manifest = await rawResp.json();
  }

  const latestVersion = String(manifest.version || currentVersion).replace(/^v/i, "").trim();
  const updateAvailable = compareSemver(latestVersion, currentVersion) > 0;
  const bundleUrl = manifest.bundleUrl ? String(manifest.bundleUrl).trim() : null;

  return {
    currentVersion,
    latestVersion,
    updateAvailable,
    releaseNotes: updateAvailable
      ? String(
          manifest.notes ||
            `SpendTrace v${latestVersion} live update is ready. Installs in-app and restarts automatically.`
        )
      : `You are on the latest version (v${currentVersion}).`,
    downloadUrl: updateAvailable ? bundleUrl : null,
    htmlUrl: "https://github.com/NotSubhan77/SpentTrace/releases",
  };
}

function downloadBufferWithProgress(targetUrl, onProgress) {
  return new Promise((resolve, reject) => {
    const fetchOnce = (url, redirects = 0) => {
      if (redirects > 8) return reject(new Error("Too many redirects while downloading update."));
      const mod = url.startsWith("https") ? https : http;
      mod
        .get(
          url,
          { headers: { "User-Agent": "SpendTrace-OTA-Updater", "Cache-Control": "no-cache" } },
          (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
              const nextUrl = res.headers.location.startsWith("http")
                ? res.headers.location
                : new URL(res.headers.location, url).toString();
              res.resume();
              return fetchOnce(nextUrl, redirects + 1);
            }
            if (res.statusCode !== 200) {
              res.resume();
              return reject(new Error(`Update bundle download failed (HTTP ${res.statusCode}).`));
            }

            const totalBytes = parseInt(res.headers["content-length"] || "0", 10);
            let receivedBytes = 0;
            const chunks = [];

            res.on("data", (chunk) => {
              chunks.push(chunk);
              receivedBytes += chunk.length;
              if (onProgress) {
                const percent =
                  totalBytes > 0
                    ? Math.min(88, Math.max(5, Math.round((receivedBytes / totalBytes) * 88)))
                    : 45;
                onProgress({ percent, receivedBytes, totalBytes });
              }
            });

            res.on("end", () => resolve(Buffer.concat(chunks)));
            res.on("error", reject);
          }
        )
        .on("error", reject);
    };
    fetchOnce(targetUrl);
  });
}

/**
 * Downloads the compressed internal code bundle (.json.gz), extracts into a brand-new
 * versioned folder (ZERO Windows renameSync locks!), and atomically updates active.json.
 */
async function downloadAndApplyOtaBundle(bundleUrl, onProgress) {
  const urlWithBust = bundleUrl.includes("?")
    ? `${bundleUrl}&t=${Date.now()}`
    : `${bundleUrl}?t=${Date.now()}`;

  let gzBuf;
  try {
    gzBuf = await downloadBufferWithProgress(urlWithBust, onProgress);
  } catch (err) {
    // Fallback to main branch bundle if a tag URL is temporarily unavailable
    const fallbackUrl = `https://raw.githubusercontent.com/NotSubhan77/SpentTrace/main/updates/bundle.json.gz?t=${Date.now()}`;
    if (bundleUrl !== fallbackUrl) {
      gzBuf = await downloadBufferWithProgress(fallbackUrl, onProgress);
    } else {
      throw err;
    }
  }

  if (onProgress) onProgress({ percent: 91, receivedBytes: gzBuf.length, totalBytes: gzBuf.length });

  const jsonStr = zlib.gunzipSync(gzBuf).toString("utf8");
  const bundle = JSON.parse(jsonStr);
  if (
    !bundle ||
    !bundle.version ||
    !bundle.files ||
    !bundle.files["out/index.html"] ||
    !bundle.files["electron/db.js"]
  ) {
    throw new Error("Downloaded update bundle is invalid or incomplete.");
  }

  const versionStr = String(bundle.version).trim();
  const safeVer = versionStr.replace(/[^a-zA-Z0-9._-]/g, "_");
  const rootDir = getOtaRootDir();
  const dirName = `bundle-${safeVer}-${Date.now()}`;
  const targetDir = path.join(rootDir, dirName);

  fs.mkdirSync(targetDir, { recursive: true });

  const entries = Object.entries(bundle.files);
  for (const [relPathRaw, b64] of entries) {
    const relPath = String(relPathRaw).replace(/\\/g, "/");
    if (
      !relPath ||
      relPath.startsWith("/") ||
      relPath.includes("..") ||
      relPath.toLowerCase().includes("oauth.local.json")
    ) {
      continue;
    }
    if (!relPath.startsWith("out/") && !relPath.startsWith("electron/")) {
      continue;
    }
    const targetPath = path.join(targetDir, ...relPath.split("/"));
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, Buffer.from(String(b64), "base64"));
  }

  const metaObj = {
    version: versionStr,
    dir: dirName,
    notes: String(bundle.notes || ""),
    appliedAt: new Date().toISOString(),
  };

  fs.writeFileSync(path.join(targetDir, "version.json"), JSON.stringify(metaObj, null, 2), "utf8");

  if (onProgress) onProgress({ percent: 97, receivedBytes: gzBuf.length, totalBytes: gzBuf.length });

  // Write active.json pointer atomically (never touches or locks currently-running bundle folder!)
  const tmpPointer = `${getOtaPointerFile()}.tmp-${Date.now()}`;
  fs.writeFileSync(tmpPointer, JSON.stringify(metaObj, null, 2), "utf8");
  fs.renameSync(tmpPointer, getOtaPointerFile());

  if (onProgress) onProgress({ percent: 100, receivedBytes: gzBuf.length, totalBytes: gzBuf.length });
  return { version: versionStr, path: targetDir };
}

module.exports = {
  OTA_MANIFEST_URL: OTA_RAW_MANIFEST_URL,
  compareSemver,
  getOtaRootDir,
  getOtaCurrentDir,
  resolveActiveBundle,
  checkForOtaUpdate,
  downloadAndApplyOtaBundle,
};
