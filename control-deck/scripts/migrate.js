#!/usr/bin/env node
import { loadEnvFile } from "../lib/env.js";
import { runMigrations, getSchemaVersion, closeDb } from "../lib/db.js";

loadEnvFile();
const result = runMigrations();
console.log(JSON.stringify({ ok: true, ...result, schema: getSchemaVersion() }, null, 2));
closeDb();
