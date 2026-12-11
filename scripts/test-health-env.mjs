/**
 * KASI AGRI AGENCIES — HEALTH API & ENVIRONMENT ISOLATION TEST SUITE
 *
 * Verifies:
 * 1. /api/health reports APP_ENV, NODE_ENV, and actual connected database.name.
 * 2. Staging mode (APP_ENV=staging) with isolated kasi_staging DB reports environment="staging" and database.name="kasi_staging".
 * 3. Staging DB guard blocks non-kasi_staging DBs when APP_ENV=staging, and /api/health degrades safely without leaking URI/credentials.
 * 4. TopNav never displays hardcoded "MongoDB Live" and distinguishes Staging vs Production.
 */

import { register } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const srcRoot = path.resolve("src").replace(/\\/g, "/");
const pkgUrl = pathToFileURL(path.resolve("package.json")).href;
const loaderSource = `
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(${JSON.stringify(pkgUrl)});
const ts = require("typescript");
const SRC_ROOT = ${JSON.stringify(srcRoot)};

function resolveTsFile(basePath) {
  const candidates = [basePath, basePath + ".ts", basePath + ".tsx", path.join(basePath, "index.ts"), path.join(basePath, "index.tsx")];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return pathToFileURL(c).href;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "next/headers" || specifier === "next/server") {
    return nextResolve(specifier + ".js", context);
  }
  if (specifier.startsWith("@/")) {
    const resolved = resolveTsFile(path.join(SRC_ROOT, specifier.slice(2)));
    if (resolved) return { url: resolved, shortCircuit: true };
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file://")) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const resolved = resolveTsFile(path.resolve(parentDir, specifier));
    if (resolved) return { url: resolved, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file://") && (url.endsWith(".ts") || url.endsWith(".tsx"))) {
    const filePath = fileURLToPath(url);
    const source = fs.readFileSync(filePath, "utf8");
    const transpiled = ts.transpileModule(source, {
      fileName: filePath,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    });
    return { format: "module", source: transpiled.outputText, shortCircuit: true };
  }
  return nextLoad(url, context);
}
`;

register(`data:text/javascript,${encodeURIComponent(loaderSource)}`);

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) {
    console.log(`  [PASS] ${msg}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${msg}`);
    failed++;
  }
}

async function run() {
  console.log("🚀 Starting isolated MongoMemoryReplSet for Health & Env tests...");
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  const baseUri = replSet.getUri();
  // Point isolated in-memory URI to /kasi_staging
  const stagingUri = baseUri.replace(/\/(\?|$)/, "/kasi_staging$1");

  process.env.APP_ENV = "staging";
  process.env.MONGODB_URI = stagingUri;

  const { GET: getHealth } = await import("../src/app/api/health/route.ts");

  try {
    // 1. Staging healthy check
    const res1 = await getHealth();
    const json1 = await res1.json();
    const raw1 = JSON.stringify(json1);

    assert(json1.success === true, "Health API returns success=true");
    assert(json1.data.status === "healthy", "Health status is healthy");
    assert(json1.data.environment === "staging", `Health environment reports 'staging' (got ${json1.data.environment})`);
    assert(typeof json1.data.nodeEnv === "string", `Health nodeEnv is reported (${json1.data.nodeEnv})`);
    assert(json1.data.database.connected === true, "Database connected is true");
    assert(json1.data.database.name === "kasi_staging", `Database name reports 'kasi_staging' (got ${json1.data.database.name})`);
    assert(!raw1.includes("mongodb://") && !raw1.includes("mongodb+srv://"), "Health response does not leak URI or credentials");

    // 2. Disconnected / guard-blocked state degrades safely
    await mongoose.disconnect();
    globalThis.mongooseCache = { conn: null, promise: null };
    process.env.MONGODB_URI = baseUri.replace(/\/(\?|$)/, "/wrong_db$1");

    const res2 = await getHealth();
    const json2 = await res2.json();
    const raw2 = JSON.stringify(json2);
    assert(json2.data.status === "degraded", "Health degrades safely when staging guard blocks wrong DB");
    assert(json2.data.database.connected === false, "Disconnected database reports connected=false");
    assert(json2.data.database.name === undefined, "Disconnected database omits database.name");
    assert(!raw2.includes("mongodb://") && !raw2.includes("wrong_db"), "Error state does not leak URI or secret details");

    // 3. TopNav source verification
    const topNavSrc = fs.readFileSync(path.resolve("src/components/layout/top-nav.tsx"), "utf8");
    assert(!topNavSrc.includes("MongoDB Live"), 'TopNav no longer displays hardcoded "MongoDB Live"');
    assert(topNavSrc.includes("Staging") && topNavSrc.includes("Production"), "TopNav distinguishes Staging and Production");
    assert(topNavSrc.includes("Disconnected"), "TopNav handles disconnected state safely");
  } finally {
    await mongoose.disconnect();
    await replSet.stop();
  }

  console.log(`\n=======================================================`);
  console.log(`HEALTH & ENV TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log(`=======================================================\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("Unhandled test error:", err);
  process.exit(1);
});

