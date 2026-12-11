#!/usr/bin/env node
/**
 * Arnés Estático de Invariantes SDD v1.1 (Cava Submarina)
 * Cross-platform (Windows / macOS / Linux) sin dependencias externas.
 *
 * Verifica:
 *  1. Cero atributos o lógica de geolocalización/profundidad en código y SQL.
 *  2. Cero borrados físicos (DELETE FROM) sobre registro_inmersion o auditoria_transicion_estado.
 *  3. Presencia exacta de las 6 entidades SDD v1.1 en frontend y backend.
 *  4. Paridad de estados entre frontend/src/types/domain.ts y backend/src/domain/entities.ts.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const errors = [];

function walkFiles(dir, exts) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".next", "dist", ".git"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

function stripLineComment(line) {
  const trimmed = line.trim();
  if (
    trimmed.startsWith("//") ||
    trimmed.startsWith("*") ||
    trimmed.startsWith("/*") ||
    trimmed.startsWith("--")
  ) {
    return "";
  }
  return line;
}

// 1. Verificar prohibición de geolocalización/profundidad en código y SQL
const GEO_REGEX = /\b(gps|latitud|longitud|latitude|longitude|profundidad|depth_m|coordenada|coordenadas|batimet|nautic)\w*/i;
const codeFiles = [
  ...walkFiles(path.join(ROOT, "frontend", "src"), [".ts", ".tsx", ".js", ".jsx"]),
  ...walkFiles(path.join(ROOT, "backend", "src"), [".ts", ".js"]),
  ...walkFiles(path.join(ROOT, "backend", "db"), [".sql"]),
];

for (const file of codeFiles) {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, idx) => {
    const active = stripLineComment(line);
    if (!active) return;
    const match = GEO_REGEX.exec(active);
    if (match) {
      const rel = path.relative(ROOT, file);
      errors.push(
        `[GEO-PROHIBIDO] ${rel}:${idx + 1} contiene término prohibido "${match[0]}"`
      );
    }
  });
}

// 2. Verificar cero DELETE físico sobre tablas inmutables en backend/src
const PHYSICAL_DELETE_REGEX = /DELETE\s+FROM\s+(registro_inmersion|auditoria_transicion_estado)/i;
for (const file of walkFiles(path.join(ROOT, "backend", "src"), [".ts", ".js"])) {
  const content = fs.readFileSync(file, "utf8");
  if (PHYSICAL_DELETE_REGEX.test(content)) {
    errors.push(
      `[INMUTABILIDAD] ${path.relative(ROOT, file)} contiene DELETE físico sobre tabla auditable`
    );
  }
}

// 3. Verificar las 6 entidades SDD v1.1 en frontend y backend
const REQUIRED_ENTITIES = [
  "Bodega",
  "CatalogoVino",
  "LoteIngreso",
  "UnidadStock",
  "RackSubmarino",
  "RegistroInmersion",
];

const frontDomainPath = path.join(ROOT, "frontend", "src", "types", "domain.ts");
const backDomainPath = path.join(ROOT, "backend", "src", "domain", "entities.ts");

for (const [label, targetPath] of [
  ["frontend/src/types/domain.ts", frontDomainPath],
  ["backend/src/domain/entities.ts", backDomainPath],
]) {
  if (!fs.existsSync(targetPath)) {
    errors.push(`[DOMINIO] Falta el archivo requerido ${label}`);
    continue;
  }
  const content = fs.readFileSync(targetPath, "utf8");
  for (const entity of REQUIRED_ENTITIES) {
    if (!new RegExp(`export\\s+interface\\s+${entity}\\b`).test(content)) {
      errors.push(`[DOMINIO] Falta la entidad "${entity}" en ${label}`);
    }
  }
}

// 4. Verificar paridad de estados entre Frontend y Backend
const REQUIRED_STATES = [
  "EN_DEPOSITO",
  "LISTO_INMERSION",
  "SUMERGIDO",
  "EXTRAIDO",
  "MERMA",
  "DISPONIBLE",
  "LLENO",
  "EN_MANTENIMIENTO",
  "BOTELLA",
  "CAJA",
];

if (fs.existsSync(frontDomainPath) && fs.existsSync(backDomainPath)) {
  const frontText = fs.readFileSync(frontDomainPath, "utf8");
  const backText = fs.readFileSync(backDomainPath, "utf8");
  for (const st of REQUIRED_STATES) {
    if (!frontText.includes(`"${st}"`)) {
      errors.push(`[PARIDAD] Falta estado/tipo "${st}" en frontend/src/types/domain.ts`);
    }
    if (!backText.includes(`"${st}"`)) {
      errors.push(`[PARIDAD] Falta estado/tipo "${st}" en backend/src/domain/entities.ts`);
    }
  }
}

if (errors.length > 0) {
  console.error("\n❌ FALLÓ EL ARNÉS DE INVARIANTES SDD v1.1:\n");
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `✅ Invariantes SDD v1.1 OK (${codeFiles.length} archivos escaneados · 6 entidades · 0 geolocalización · 0 DELETE físicos).`
);
