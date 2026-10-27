/** Prints where the Inspector's API-credit use stands (never the key). Usage: npx tsx scripts/rick-inspector-credits.mts [hermesHome] */
import { inspectorAuthFromHome, readApiSettings } from "../src/lib/rick-inspector/api-credits";

const home = process.argv[2] || process.env.HERMES_HOME || "/mnt/c/Users/falle/AppData/Local/hermes";
const settings = readApiSettings(home);
const choice = inspectorAuthFromHome(home);
console.log(settings.enabled ? choice.line ?? "Inspector API credits: on" : "Inspector API credits: off (the login is used)");
console.log(`next inspection signs in with: ${choice.use}`);
