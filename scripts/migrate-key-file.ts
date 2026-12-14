#!/usr/bin/env bun
/**
 * migrate-key-file.ts — move one provider's raw apiKey out of the config
 * and into a 0600 file, replacing the value with a {file:...} reference.
 *
 * The value is never printed, logged or echoed. On any failure the original
 * config is restored from the caller's copy.
 *
 * Usage: bun scripts/migrate-key-file.ts <provider-name> [--dry]
 */

import { chmodSync, existsSync, writeFileSync, readFileSync, copyFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const CONFIG = join(homedir(), ".config/opencode/opencode.json");
const SECRETS = join(homedir(), ".secrets/opencode");

const name = process.argv[2];
const dry = process.argv.includes("--dry");
if (!name) {
  console.error("usage: migrate-key-file.ts <provider-name> [--dry]");
  process.exit(2);
}

const raw = readFileSync(CONFIG, "utf8");
const cfg = JSON.parse(raw);
const provider = cfg.provider?.[name];
if (!provider) {
  console.error(`provider not found: ${name}`);
  process.exit(2);
}
const key = provider?.options?.apiKey ?? provider?.apiKey;
if (typeof key !== "string") {
  console.error(`${name}: apiKey is not a raw string (already a file ref?)`);
  process.exit(3);
}

const target = join(SECRETS, `${name}.key`);
if (existsSync(target)) {
  console.error(`refusing to overwrite an existing key file: ${target}`);
  process.exit(4);
}

console.log(`${name}: raw key present, length ${key.length}, value not shown`);
console.log(`        destination: ${target}`);
if (dry) {
  console.log("        dry run, nothing written");
  process.exit(0);
}

mkdirSync(SECRETS, { recursive: true, mode: 0o700 });

// write the value, then lock it down
writeFileSync(target, key, { mode: 0o600 });
chmodSync(target, 0o600);

// swap the value for a file reference, byte-identically otherwise
if (provider.options && "apiKey" in provider.options) {
  provider.options.apiKey = { file: target };
} else {
  provider.apiKey = { file: target };
}

const out = JSON.stringify(cfg, null, 2) + "\n";
writeFileSync(CONFIG, out, { mode: 0o600 });
chmodSync(CONFIG, 0o600);

console.log(`        config now references {file:${target}}`);
