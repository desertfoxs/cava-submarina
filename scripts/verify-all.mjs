#!/usr/bin/env node
/**
 * Arnés Maestro de Verificación — Cava Submarina (SDD v1.1)
 * Ejecuta todas las compuertas de calidad de punta a punta:
 *   1. Invariantes estáticos SDD v1.1 (scripts/check-sdd-invariants.mjs)
 *   2. Backend: typecheck + build + E2E (MemoryRepository)
 *   3. Backend PostgreSQL 16 (--with-pg opcional)
 *   4. Frontend: typecheck + eslint + production build (Next.js)
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const withPg = process.argv.includes("--with-pg");
const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";
const npxCmd = isWin ? "npx.cmd" : "npx";

const results = [];

function runGate(name, command, args, cwd, extraEnv = {}) {
  console.log(`\n▶ [${name}] ${command} ${args.join(" ")}`);
  const start = Date.now();
  const proc = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, ...extraEnv },
  });
  const ms = Date.now() - start;
  const ok = proc.status === 0;
  results.push({ name, ok, ms });
  if (!ok) {
    console.error(`❌ Compuerta fallida: ${name} (${ms}ms)`);
  } else {
    console.log(`✅ Compuerta aprobada: ${name} (${ms}ms)`);
  }
  return ok;
}

function hasNodeModules(subDir) {
  return fs.existsSync(path.join(ROOT, subDir, "node_modules"));
}

// 1. Invariantes SDD v1.1 (siempre se ejecuta)
let allOk = runGate(
  "Invariantes SDD v1.1",
  process.execPath,
  [path.join(ROOT, "scripts", "check-sdd-invariants.mjs")],
  ROOT
);

// 2. Backend
const backendDir = path.join(ROOT, "backend");
if (!hasNodeModules("backend")) {
  console.log("\nℹ backend/node_modules no encontrado; ejecutando npm install...");
  allOk = runGate("Backend Install", npmCmd, ["install"], backendDir) && allOk;
}
if (allOk) {
  allOk = runGate("Backend Typecheck", npmCmd, ["run", "typecheck"], backendDir) && allOk;
  allOk = runGate("Backend E2E (Memory)", npmCmd, ["test"], backendDir) && allOk;
}

// 3. Backend contra PostgreSQL 16 real (opcional --with-pg)
if (allOk && withPg) {
  const pgUrl =
    process.env.DATABASE_URL ||
    "postgresql://cava_admin:cava_secret_2026@localhost:5432/cava_submarina";
  allOk =
    runGate(
      "Backend E2E (PostgreSQL 16)",
      process.execPath,
      ["--test", "dist/test/api.e2e.test.js"],
      backendDir,
      { TEST_WITH_PG: "1", DATABASE_URL: pgUrl }
    ) && allOk;
}

// 4. Frontend
const frontendDir = path.join(ROOT, "frontend");
if (!hasNodeModules("frontend")) {
  console.log("\nℹ frontend/node_modules no encontrado; ejecutando npm install...");
  allOk = runGate("Frontend Install", npmCmd, ["install"], frontendDir) && allOk;
}
if (allOk) {
  allOk = runGate("Frontend Typecheck", npxCmd, ["tsc", "--noEmit"], frontendDir) && allOk;
  allOk = runGate("Frontend ESLint", npmCmd, ["run", "lint"], frontendDir) && allOk;
  allOk = runGate("Frontend Next Build", npmCmd, ["run", "build"], frontendDir) && allOk;
}

console.log("\n================ RESUMEN ARNÉS CAVA SUBMARINA ================");
for (const r of results) {
  console.log(`  ${r.ok ? "PASS" : "FAIL"}  ${r.name.padEnd(32)} (${(r.ms / 1000).toFixed(2)}s)`);
}
console.log("==============================================================\n");

if (!allOk) {
  process.exit(1);
}
console.log("ALL GATES PASSED");
