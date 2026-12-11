#!/usr/bin/env node
/**
 * Railbird launcher — used by "Start Railbird.command" (macOS) and
 * "Start Railbird.bat" (Windows), or `npm run railbird`.
 *
 * 1. Installs dependencies the first time (and again after an update).
 * 2. Starts the editor on this computer only.
 * 3. Opens it in the default browser once it's ready.
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const isWindows = process.platform === "win32";

function say(message) {
  console.log(`\n  ${message}\n`);
}

// --- 1. Node version -------------------------------------------------------
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 20 || (major === 20 && minor < 9)) {
  say(
    `Railbird needs a newer Node.js (you have ${process.versions.node}).\n` +
      "  Install the LTS version from https://nodejs.org, then start Railbird again."
  );
  process.exit(1);
}

// --- 2. Dependencies -------------------------------------------------------
const lockFile = path.join(root, "package-lock.json");
const installedMarker = path.join(root, "node_modules", ".package-lock.json");
const needsInstall =
  !existsSync(installedMarker) ||
  (existsSync(lockFile) && statSync(lockFile).mtimeMs > statSync(installedMarker).mtimeMs);

if (needsInstall) {
  say("Installing Railbird (first start only, this can take a few minutes)…");
  const result = spawnSync("npm", ["install", "--no-fund", "--no-audit"], {
    cwd: root,
    stdio: "inherit",
    shell: isWindows,
  });
  if (result.status !== 0) {
    say("Installation failed. Check your internet connection and try again.");
    process.exit(1);
  }
}

// --- 3. Start the editor ---------------------------------------------------
say("Starting Railbird… (keep this window open while you work)");

const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
const server = spawn(process.execPath, [nextBin, "dev", "--hostname", "localhost"], {
  cwd: root,
  stdio: ["inherit", "pipe", "pipe"],
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
});

let localUrl = null;
let opened = false;

function openBrowser(url) {
  const [command, args] = isWindows
    ? ["cmd", ["/c", "start", "", url]]
    : process.platform === "darwin"
      ? ["open", [url]]
      : ["xdg-open", [url]];
  spawn(command, args, { stdio: "ignore", detached: true }).unref();
}

function handleOutput(chunk, stream) {
  stream.write(chunk);
  // Strip terminal colour codes before reading the output.
  const text = chunk.toString().replace(/\x1b\[[0-9;]*m/g, "");

  // Next picks another port if 3000 is busy, so read the real address.
  const match = text.match(/Local:\s+(https?:\/\/\S+)/);
  if (match) localUrl = match[1];

  if (!opened && localUrl && /Ready in|ready/i.test(text)) {
    opened = true;
    say(`Railbird is running at ${localUrl}\n  To stop it, close this window.`);
    openBrowser(localUrl);
  }
}

server.stdout.on("data", (chunk) => handleOutput(chunk, process.stdout));
server.stderr.on("data", (chunk) => handleOutput(chunk, process.stderr));

server.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => server.kill(signal));
}
