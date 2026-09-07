/**
 * Fixture web/API/CLI apps for Software Verification Stage 2.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { ensureExecutionDirs, executionFixturesRoot } from "@/lib/rick-execution";

export async function prepareWebCrudFixture(opts?: {
  brokenSave?: boolean;
  api500?: boolean;
  mobileBroken?: boolean;
  consoleError?: boolean;
}): Promise<{ dir: string; serverFile: string }> {
  await ensureExecutionDirs();
  const dir = path.join(
    executionFixturesRoot(),
    "software-verification",
    "web-crud",
    `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  );
  await fs.mkdir(dir, { recursive: true });

  const brokenSave = opts?.brokenSave === true;
  const api500 = opts?.api500 === true;
  const mobileBroken = opts?.mobileBroken === true;
  const consoleError = opts?.consoleError === true;

  const server = `const http = require("http");
const fs = require("fs");
const path = require("path");
const HOST = "127.0.0.1";
const PORT = Number(process.env.PORT || 43127);
const DATA = path.join(__dirname, "data.json");
if (!fs.existsSync(DATA)) fs.writeFileSync(DATA, "[]");

function load() { return JSON.parse(fs.readFileSync(DATA, "utf8")); }
function save(items) { fs.writeFileSync(DATA, JSON.stringify(items, null, 2)); }

const html = \`<!DOCTYPE html>
<html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Subscriptions</title>
<style>
body{font-family:system-ui;margin:16px;}
#app{max-width:640px;}
${mobileBroken ? "@media(max-width:500px){#save{position:absolute;left:2000px;}}" : ""}
</style></head>
<body>
<div id="app">
  <h1>Subscriptions</h1>
  <form id="form">
    <label for="name">Name</label>
    <input id="name" name="name" />
    <label for="amount">Amount</label>
    <input id="amount" name="amount" />
    <button type="submit" id="save">Save</button>
  </form>
  <p id="error" role="alert"></p>
  <p>Total: $<span id="total">0.00</span></p>
  <ul id="list"></ul>
</div>
<script>
${consoleError ? "console.error('sk-testFIXTURESECRET999 uncaught demo');" : ""}
const listEl = document.getElementById('list');
const totalEl = document.getElementById('total');
const err = document.getElementById('error');
let editing = null;
async function refresh(){
  const r = await fetch('/api/items');
  const items = await r.json();
  listEl.innerHTML = items.map(i => '<li data-item=\"'+i.name+'\">'+i.name+' $'+Number(i.amount).toFixed(2)+
    ' <button data-edit=\"'+i.name+'\">Edit</button>'+
    ' <button data-delete=\"'+i.name+'\">Delete</button></li>').join('');
  totalEl.textContent = items.reduce((s,i)=>s+Number(i.amount),0).toFixed(2);
  listEl.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
    editing = b.getAttribute('data-edit');
    const it = items.find(x => x.name === editing);
    document.getElementById('name').value = it.name;
    document.getElementById('amount').value = it.amount;
  });
  listEl.querySelectorAll('[data-delete]').forEach(b => b.onclick = async () => {
    await fetch('/api/items/'+encodeURIComponent(b.getAttribute('data-delete')), {method:'DELETE'});
    refresh();
  });
}
document.getElementById('form').onsubmit = async (e) => {
  e.preventDefault();
  ${brokenSave ? "err.textContent='Save disabled (fixture bug)'; return;" : ""}
  const name = document.getElementById('name').value.trim();
  const amount = document.getElementById('amount').value.trim();
  if (!name || !/^[0-9]+(\\.[0-9]+)?$/.test(amount)) {
    err.textContent = 'Invalid input';
    return;
  }
  err.textContent = '';
  await fetch('/api/items', {method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({name, amount: Number(amount), editing})});
  editing = null;
  document.getElementById('name').value='';
  document.getElementById('amount').value='';
  refresh();
};
refresh();
</script>
</body></html>\`;

const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, {"Content-Type":"application/json"});
    res.end(JSON.stringify({ok:true}));
    return;
  }
  if (req.url === "/" || req.url === "/index.html") {
    res.writeHead(200, {"Content-Type":"text/html"});
    res.end(html);
    return;
  }
  if (req.url === "/api/items" && req.method === "GET") {
    ${api500 ? 'res.writeHead(500); res.end("fail"); return;' : ""}
    res.writeHead(200, {"Content-Type":"application/json"});
    res.end(JSON.stringify(load()));
    return;
  }
  if (req.url === "/api/items" && req.method === "POST") {
    let body=""; req.on("data", c => body+=c); req.on("end", () => {
      const data = JSON.parse(body || "{}");
      let items = load();
      if (data.editing) items = items.filter(i => i.name !== data.editing);
      else items = items.filter(i => i.name !== data.name);
      items.push({name: data.name, amount: data.amount});
      save(items);
      res.writeHead(201, {"Content-Type":"application/json"});
      res.end(JSON.stringify({ok:true}));
    });
    return;
  }
  if (req.url && req.url.startsWith("/api/items/") && req.method === "DELETE") {
    const name = decodeURIComponent(req.url.slice("/api/items/".length));
    save(load().filter(i => i.name !== name));
    res.writeHead(200); res.end("{}");
    return;
  }
  res.writeHead(404); res.end("not found");
});
server.listen(PORT, HOST, () => console.log("listening "+HOST+":"+PORT));
`;

  const serverFile = path.join(dir, "server.js");
  await fs.writeFile(serverFile, server, "utf8");
  await fs.writeFile(path.join(dir, "data.json"), "[]", "utf8");
  await fs.writeFile(
    path.join(dir, "package.json"),
    JSON.stringify({ name: "rick-verify-web-crud", private: true }, null, 2),
  );
  return { dir, serverFile };
}

export async function prepareApiFixture(): Promise<{ dir: string; serverFile: string }> {
  await ensureExecutionDirs();
  const dir = path.join(
    executionFixturesRoot(),
    "software-verification",
    "api",
    `run_${Date.now().toString(36)}`,
  );
  await fs.mkdir(dir, { recursive: true });
  const serverFile = path.join(dir, "server.js");
  await fs.writeFile(
    serverFile,
    `const http=require("http"); const HOST="127.0.0.1"; const PORT=Number(process.env.PORT||43128);
let items=[];
http.createServer((req,res)=>{
  if(req.url==="/health"){res.writeHead(200);res.end(JSON.stringify({ok:true}));return;}
  if(req.url==="/items"&&req.method==="GET"){res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify(items));return;}
  if(req.url==="/items"&&req.method==="POST"){let b="";req.on("data",c=>b+=c);req.on("end",()=>{items.push(JSON.parse(b||"{}"));res.writeHead(201);res.end("{}");});return;}
  res.writeHead(404);res.end();
}).listen(PORT,HOST,()=>console.log("api "+PORT));
`,
    "utf8",
  );
  return { dir, serverFile };
}

export async function prepareCliFixture(): Promise<{ dir: string }> {
  await ensureExecutionDirs();
  const dir = path.join(
    executionFixturesRoot(),
    "software-verification",
    "cli",
    `run_${Date.now().toString(36)}`,
  );
  await fs.mkdir(path.join(dir, "src"), { recursive: true });
  await fs.writeFile(
    path.join(dir, "src/cli.js"),
    `const cmd=process.argv[2]||"smoke";
if(cmd==="smoke"){console.log("cli smoke ok"); process.exit(0);}
console.error("bad"); process.exit(1);
`,
  );
  return { dir };
}
