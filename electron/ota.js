const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const http = require("node:http");
const https = require("node:https");
const zlib = require("node:zlib");

const OTA_MANIFEST_URL =
  "https://raw.githubusercontent.com/NotSubhan77/SpentTrace/main/updates/latest.json";

function getOtaRootDir() {
  const localAppData =
    process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  return path.join(localAppData, "ActualRS", "Tracker", "ota");
}

function getOtaCurrentDir() {
  return path.join(getOtaRootDir(), "current");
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

/**
 * Decides whether to boot from the installed .exe's built-in bundle or a newer OTA hot-update bundle.
 */
function resolveActiveBundle(builtinElectronDir, builtinOutDir, builtinVersion) {
  const curDir = getOtaCurrentDir();
  const verFile = path.join(curDir, "version.json");
  const otaOut = path.join(curDir, "out");
  const otaElectron = path.join(curDir, "electron");

  try {
    if (
      fs.existsSync(verFile) &&
      fs.existsSync(path.join(otaOut, "index.html")) &&
      fs.existsSync(path.join(otaElectron, "db.js"))
    ) {
      const meta = JSON.parse(fs.readFileSync(verFile, "utf8"));
      const otaVer = String(meta.version || "").trim();
      if (otaVer && compareSemver(otaVer, builtinVersion) > 0) {
        return {
          activeVersion: otaVer,
          outDir: otaOut,
          electronDir: otaElectron,
          isOta: true,
        };
      }
    }
  } catch {
    // Fall back safely to built-in bundle if OTA metadata is ever corrupted
  }

  return {
    activeVersion: builtinVersion,
    outDir: builtinOutDir,
    electronDir: builtinElectronDir,
    isOta: false,
  };
}

/**
 * Checks updates/latest.json on GitHub Raw for newer OTA internal code updates (no GitHub API rate limit, no .exe needed).
 */
async function checkForOtaUpdate(currentVersion) {
  const url = `${OTA_MANIFEST_URL}?t=${Date.now()}`;
  const resp = await fetch(url, {
    headers: {
      "User-Agent": "SpendTrace-OTA-Updater",
      "Cache-Control": "no-cache",
    },
  });
  if (!resp.ok) {
    throw new Error(`Could not check SpendTrace update feed (HTTP ${resp.status}).`);
  }
  const manifest = await resp.json();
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
            `SpendTrace v${latestVersion} internal update is ready (~400 KB). Installs directly in-app and restarts automatically.`
        )
      : `You are on the latest version (v${currentVersion}).`,
    downloadUrl: updateAvailable ? bundleUrl : null,
    htmlUrl: null,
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
 * Downloads the compressed internal code bundle (.json.gz), validates it, extracts atomically
 * into %LOCALAPPDATA%\ActualRS\Tracker\ota\current, and prepares instant relaunch.
 */
async function downloadAndApplyOtaBundle(bundleUrl, onProgress) {
  const urlWithBust = bundleUrl.includes("?")
    ? `${bundleUrl}&t=${Date.now()}`
    : `${bundleUrl}?t=${Date.now()}`;

  const gzBuf = await downloadBufferWithProgress(urlWithBust, onProgress);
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

  const rootDir = getOtaRootDir();
  const stagingDir = path.join(rootDir, `staging-${Date.now()}`);
  const currentDir = getOtaCurrentDir();
  const prevDir = path.join(rootDir, `prev-${Date.now()}`);

  fs.mkdirSync(stagingDir, { recursive: true });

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
    const targetPath = path.join(stagingDir, ...relPath.split("/"));
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, Buffer.from(String(b64), "base64"));
  }

  fs.writeFileSync(
    path.join(stagingDir, "version.json"),
    JSON.stringify(
      {
        version: String(bundle.version),
        notes: String(bundle.notes || ""),
        appliedAt: new Date().toISOString(),
      },
      null,
      2
    ),
    "utf8"
  );

  if (onProgress) onProgress({ percent: 97, receivedBytes: gzBuf.length, totalBytes: gzBuf.length });

  // Atomic swap staging -> current
  try {
    if (fs.existsSync(currentDir)) {
      fs.renameSync(currentDir, prevDir);
    }
    fs.renameSync(stagingDir, currentDir);
    if (fs.existsSync(prevDir)) {
      fs.rmSync(prevDir, { recursive: true, force: true });
    }
  } catch (err) {
    // Roll back cleanly if rename failed
    try {
      if (!fs.existsSync(currentDir) && fs.existsSync(prevDir)) {
        fs.renameSync(prevDir, currentDir);
      }
      if (fs.existsSync(stagingDir)) {
        fs.rmSync(stagingDir, { recursive: true, force: true });
      }
    } catch {
      // ignore rollback failure
    }
    throw err;
  }

  if (onProgress) onProgress({ percent: 100, receivedBytes: gzBuf.length, totalBytes: gzBuf.length });
  return { version: String(bundle.version), path: currentDir };
}

module.exports = {
  OTA_MANIFEST_URL,
  compareSemver,
  getOtaRootDir,
  getOtaCurrentDir,
  resolveActiveBundle,
  checkForOtaUpdate,
  downloadAndApplyOtaBundle,
};
