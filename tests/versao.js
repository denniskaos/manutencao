// Confirma que o número da versão é igual no sw.js (CACHE e SHELL) e no index.html
const fs = require("fs"), path = require("path"), R = path.join(__dirname, "..");
const sw = fs.readFileSync(R + "/sw.js", "utf8"), ix = fs.readFileSync(R + "/index.html", "utf8");
const v = [(sw.match(/CACHE\s*=\s*"manutencao-v(\d+)"/) || [])[1], ...[...sw.matchAll(/(?:app|config)\.js\?v=(\d+)/g)].map(m => m[1]), ...[...ix.matchAll(/(?:app|config)\.js\?v=(\d+)/g)].map(m => m[1])];
if(v.length < 5 || v.some(x => !x) || new Set(v).size !== 1){ console.log("✗ versões diferentes:", v.join(", ")); process.exit(1); }
console.log("✓ versão " + v[0] + " igual em sw.js e index.html");
