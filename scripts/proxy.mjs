#!/usr/bin/env node
/**
 * OpenProxy & Decks — CLI di manutenzione.
 *
 * Uso:
 *   npm run cli -- projects
 *   npm run cli -- missing [progetto]
 *   npm run cli -- fill [progetto] [--all] [--dry-run] [--include-tokens] [--no-scryfall]
 *   npm run cli -- release-check
 *
 * `fill` carica le print mancanti (immagini non presenti nel progetto):
 * prima cerca la stampa MPCFill di PsilosX, se manca ripiega su Scryfall e
 * salva l'immagine negli asset del progetto aggiornando il manifest in SQLite.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

const APPDATA = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
const DB_PATH = path.join(APPDATA, "ProxyApp", "database.sqlite");
const PROJECTS_DIR = path.join(APPDATA, "ProxyApp", "projects");
const MPC_SERVER = "https://mpcfill.com";
const SCYFALL_API = "https://api.scryfall.com";
const PSILOSX_NAMES = ["psilosx", "psilox"];
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const nowIso = () => new Date().toISOString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s ?? "").trim().toLowerCase();
const frontFace = (name) => String(name).split(" // ")[0].trim();

function fail(msg, code = 1) {
  console.error(msg);
  process.exit(code);
}

function openDb() {
  if (!fs.existsSync(DB_PATH)) fail(`Database non trovato: ${DB_PATH}`);
  return new DatabaseSync(DB_PATH);
}

function loadProjects(db) {
  const rows = db.prepare("SELECT id,name,updated_at,manifest FROM projects ORDER BY updated_at DESC").all();
  return rows.map((r) => {
    let manifest = {};
    try {
      manifest = JSON.parse(r.manifest || "{}");
    } catch {
      manifest = {};
    }
    return { id: r.id, name: r.name, updated_at: r.updated_at, manifest };
  });
}

function matchesProject(p, filter) {
  if (!filter) return false;
  const f = filter.toLowerCase();
  return p.id === filter || p.name.toLowerCase().includes(f);
}

function isMissingArt(c) {
  const img = c.imageFront;
  if (!img) return true;
  if (img.startsWith("blob:")) return true;
  if (/^https?:\/\//i.test(img) || img.startsWith("data:") || img.startsWith("asset://")) return false;
  return !fs.existsSync(img);
}

function entriesToFill(project, includeTokens) {
  return (project.manifest.deck || []).filter(
    (c) => (includeTokens || c.zone !== "tokens") && isMissingArt(c),
  );
}

function sourceNameOk(s) {
  const n = norm(s).replace(/[^a-z]/g, "");
  return PSILOSX_NAMES.some((p) => p.replace(/[^a-z]/g, "") === n);
}

function pickPsilosX(options, setCode) {
  if (!options || options.length === 0) return null;
  const sorted = [...options].sort((a, b) => (b.dpi ?? 0) - (a.dpi ?? 0));
  const code = String(setCode ?? "").trim();
  if (code) {
    const re = new RegExp(`\\[${code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]`, "i");
    const sameSet = sorted.find((o) => re.test(o.name || ""));
    if (sameSet) return sameSet;
  }
  return sorted[0];
}

async function fetchJson(url, init = {}, attempt = 0) {
  const res = await fetch(url, init);
  if (res.status === 429 && attempt < 3) {
    await sleep(2000 * (attempt + 1));
    return fetchJson(url, init, attempt + 1);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} ${url} ${text.slice(0, 120)}`);
  }
  return res.json();
}

async function mpcPost(pathname, body) {
  return fetchJson(`${MPC_SERVER}${pathname}`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

let mpcSourcesCache = null;
async function getMpcSources() {
  if (mpcSourcesCache) return mpcSourcesCache;
  const j = await fetchJson(`${MPC_SERVER}/2/sources/`, { headers: { Accept: "application/json" } });
  const sources = Object.values(j.results || {}).map((s) => ({ pk: s.pk, key: s.key, name: s.name }));
  mpcSourcesCache = sources;
  return sources;
}

async function searchPsilosXBatch(names) {
  const clean = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  const result = new Map(clean.map((n) => [n, []]));
  if (clean.length === 0) return result;
  const sources = await getMpcSources();
  const allowed = new Set(sources.filter((s) => sourceNameOk(s.name)).map((s) => s.pk));
  if (allowed.size === 0) return result;
  const body = {
    searchSettings: {
      filterSettings: { excludesTags: [], includesTags: [], languages: [], maximumDPI: 1500, maximumSize: 30, minimumDPI: 0 },
      searchTypeSettings: { filterCardbacks: false, fuzzySearch: false },
      sourceSettings: { sources: sources.map((s) => [s.pk, allowed.has(s.pk)]) },
    },
    queries: clean.map((query) => ({ cardType: "CARD", query })),
  };
  const search = await mpcPost("/2/editorSearch/", body);
  const results = search.results || {};
  const idsByName = new Map();
  const allIds = [];
  for (const name of clean) {
    const root = results[name] || {};
    const ids = [];
    for (const arr of Object.values(root)) {
      if (Array.isArray(arr)) {
        for (const id of arr) {
          if (!ids.includes(id)) ids.push(id);
        }
      }
    }
    idsByName.set(name, ids);
    for (const id of ids) if (!allIds.includes(id)) allIds.push(id);
  }
  if (allIds.length === 0) return result;
  const byId = new Map();
  for (let i = 0; i < allIds.length; i += 500) {
    const chunk = allIds.slice(i, i + 500);
    const cards = await mpcPost("/2/cards/", { cardIdentifiers: chunk });
    for (const raw of Object.values(cards.results || {})) {
      const sourceName = raw.sourceName ?? raw.sourceVerbose ?? "";
      if (!sourceNameOk(sourceName)) continue;
      const opt = {
        id: raw.identifier,
        name: raw.name,
        dpi: raw.dpi ?? 0,
        imageFull: raw.downloadLink || driveDownloadUrl(raw.identifier),
        sourceName,
      };
      byId.set(opt.id, opt);
    }
  }
  for (const name of clean) {
    const opts = [];
    for (const id of idsByName.get(name) || []) {
      const opt = byId.get(id);
      if (opt) opts.push(opt);
    }
    opts.sort((a, b) => (b.dpi ?? 0) - (a.dpi ?? 0));
    result.set(name, opts);
  }
  return result;
}

function driveDownloadUrl(id) {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`;
}

async function fetchImageBytes(url) {
  const res = await fetch(url, { headers: { "User-Agent": BROWSER_UA } });
  if (!res.ok) throw new Error(`download HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0) throw new Error("download vuoto");
  if (buf.length > 40 * 1024 * 1024) throw new Error("immagine troppo grande");
  const magic = detectImageExt(buf);
  if (!magic) throw new Error("non è un'immagine valida");
  return { bytes: buf, ext: magic };
}

function detectImageExt(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length >= 6 && buf.subarray(0, 3).toString("ascii") === "GIF") return "gif";
  if (buf.length >= 5 && buf.subarray(0, 2).toString("ascii") === "BM") return "bmp";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP")
    return "webp";
  return null;
}

function saveAsset(db, projectId, bytes, ext) {
  const hash = crypto.createHash("sha256").update(bytes).digest("hex");
  const dir = path.join(PROJECTS_DIR, projectId, "assets");
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, `${hash}.${ext}`);
  if (!fs.existsSync(dest)) fs.writeFileSync(dest, bytes);
  const existing = db.prepare("SELECT id FROM assets WHERE project_id=? AND source_hash=?").get(projectId, hash);
  if (!existing) {
    db.prepare(
      "INSERT INTO assets(id,project_id,kind,source_hash,path,width,height,created_at) VALUES(?,?,?,?,?,?,?,?)",
    ).run(crypto.randomUUID(), projectId, "image", hash, dest, 0, 0, nowIso());
  }
  return dest;
}

async function scryfallCardsByNames(names) {
  const map = new Map();
  const clean = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
  for (let i = 0; i < clean.length; i += 75) {
    const chunk = clean.slice(i, i + 75);
    let json = null;
    for (let attempt = 0; attempt < 4 && !json; attempt++) {
      const res = await fetch(`${SCYFALL_API}/cards/collection`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "OpenProxyDecks-CLI/0.3" },
        body: JSON.stringify({ identifiers: chunk.map((name) => ({ name: frontFace(name) })) }),
      });
      if (res.ok) {
        json = await res.json();
        break;
      }
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt === 3) throw new Error(`Scryfall HTTP ${res.status}`);
      await sleep(1500 * (attempt + 1));
    }
    if (!json) throw new Error("Scryfall non disponibile");
    for (const c of json.data || []) {
      const front = (c.image_uris && (c.image_uris.png || c.image_uris.large || c.image_uris.normal)) ||
        (c.card_faces?.[0]?.image_uris && (c.card_faces[0].image_uris.png || c.card_faces[0].image_uris.large));
      if (!front) continue;
      const rec = {
        id: c.id,
        name: c.name,
        imageUrl: front,
        setCode: String(c.set || "").toUpperCase(),
        collectorNumber: String(c.collector_number || ""),
      };
      map.set(norm(c.name), rec);
      map.set(norm(frontFace(c.name)), rec);
    }
    await sleep(150);
  }
  return map;
}

function cmdProjects(db) {
  const projects = loadProjects(db);
  const rows = projects
    .map((p) => {
      const missing = entriesToFill(p, false).length;
      const total = (p.manifest.deck || []).length;
      return { id: p.id, name: p.name, total, missing };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const r of rows) {
    console.log(`${r.name}  [${r.total} voci, ${r.missing} print mancanti]  ${r.id}`);
  }
}

function cmdMissing(db, filter) {
  const projects = loadProjects(db);
  const targets = filter ? projects.filter((p) => matchesProject(p, filter)) : projects;
  if (targets.length === 0) fail(`Nessun progetto trovato per "${filter ?? ""}"`);
  for (const p of targets) {
    const missing = entriesToFill(p, true);
    console.log(`\n${p.name}: ${missing.length} print mancanti`);
    for (const c of missing) console.log(`  - ${c.qty}x ${c.name}${c.setCode ? ` (${c.setCode})` : ""} [${c.zone}]`);
  }
}

async function cmdFill(db, args) {
  const dryRun = args.includes("--dry-run");
  const includeTokens = args.includes("--include-tokens");
  const noScryfall = args.includes("--no-scryfall");
  const all = args.includes("--all");
  const filter = args.find((a) => !a.startsWith("--"));
  const projects = loadProjects(db);
  const targets = all ? projects : filter ? projects.filter((p) => matchesProject(p, filter)) : [];
  if (!all && !filter) fail("Specifica un progetto (nome/id) oppure --all. Vedi `cli --help`.");
  if (targets.length === 0) fail(`Nessun progetto trovato per "${filter}"`);

  for (const p of targets) {
    const missing = entriesToFill(p, includeTokens);
    if (missing.length === 0) {
      console.log(`${p.name}: nessuna print mancante.`);
      continue;
    }
    const psilosx = await searchPsilosXBatch(missing.map((c) => c.name)).catch((e) => {
      console.warn(`MPCFill non disponibile: ${e.message}`);
      return new Map();
    });
    const plans = [];
    const fallbackEntries = [];
    for (const entry of missing) {
      const cand = pickPsilosX(psilosx.get(entry.name.trim()) || [], entry.setCode);
      if (cand) plans.push({ entry, kind: "psilosx", opt: cand });
      else {
        plans.push({ entry, kind: "scryfall", opt: null });
        fallbackEntries.push(entry);
      }
    }
    const nPs = plans.filter((x) => x.kind === "psilosx").length;
    console.log(`\n${p.name}: ${missing.length} mancanti → ${nPs} PsilosX, ${missing.length - nPs} fallback`);
    if (dryRun) {
      for (const pl of plans) {
        const detail = pl.kind === "psilosx" ? `${pl.opt.name} (${pl.opt.dpi} DPI)` : "Scryfall (automatico)";
        console.log(`  - ${pl.entry.name} → ${detail}`);
      }
      continue;
    }
    const scryMap = noScryfall || fallbackEntries.length === 0
      ? new Map()
      : await scryfallCardsByNames(fallbackEntries.map((c) => c.name));
    const messages = [];
    for (const pl of plans) {
      const entry = pl.entry;
      try {
        let url;
        let patch;
        if (pl.kind === "psilosx") {
          url = pl.opt.imageFull;
          // La stampa MPC non ha set/numero ufficiali: si conservano quelli
          // già presenti nella voce (export Arena, collezione).
          patch = {
            provider: "mpc",
            providerId: pl.opt.id,
            imageBack: undefined,
            hasBack: false,
          };
        } else {
          if (noScryfall) {
            messages.push(`  ! ${entry.name}: nessuna stampa PsilosX (fallback Scryfall disattivo)`);
            continue;
          }
          const c = scryMap.get(norm(entry.name)) || scryMap.get(norm(frontFace(entry.name)));
          if (!c) {
            messages.push(`  ! ${entry.name}: non trovata né su PsilosX né su Scryfall`);
            continue;
          }
          url = c.imageUrl;
          patch = {
            provider: "scryfall",
            providerId: c.id,
            setCode: c.setCode,
            collectorNumber: c.collectorNumber,
            imageBack: undefined,
            hasBack: false,
          };
        }
        const img = await fetchImageBytes(url);
        const local = saveAsset(db, p.id, img.bytes, img.ext);
        Object.assign(entry, patch, { imageFront: local });
        messages.push(`  ✓ ${entry.name} ← ${pl.kind === "psilosx" ? pl.opt.name : "Scryfall"} [${img.ext}, ${(img.bytes.length / 1024 / 1024).toFixed(1)} MB]`);
      } catch (e) {
        messages.push(`  ! ${entry.name}: ${e.message}`);
      }
    }
    const updatedAt = nowIso();
    db.prepare("UPDATE projects SET manifest=?, updated_at=? WHERE id=?").run(
      JSON.stringify(p.manifest),
      updatedAt,
      p.id,
    );
    for (const m of messages) console.log(m);
    console.log(`${p.name}: completato.`);
  }
}

function cmdReleaseCheck() {
  const root = process.cwd();
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const pkg = JSON.parse(read("package.json"));
  const lock = JSON.parse(read("package-lock.json"));
  const tauri = JSON.parse(read("src-tauri/tauri.conf.json"));
  const cargo = read("src-tauri/Cargo.toml");
  const cargoLock = read("src-tauri/Cargo.lock");
  const cargoVer = /^version\s*=\s*"([^"]+)"/m.exec(cargo)?.[1];
  const cargoLockVer = /name\s*=\s*"openproxy_decks"\s*\nversion\s*=\s*"([^"]+)"/.exec(cargoLock)?.[1];
  const versions = {
    "package.json": pkg.version,
    "package-lock.json": lock.version,
    "src-tauri/tauri.conf.json": tauri.version,
    "src-tauri/Cargo.toml": cargoVer,
    "src-tauri/Cargo.lock": cargoLockVer,
  };
  const unique = new Set(Object.values(versions));
  for (const [f, v] of Object.entries(versions)) console.log(`${f}: ${v}`);
  if (unique.size !== 1) {
    console.error("❌ Versioni non allineate nei manifest.");
    process.exit(1);
  }
  const tag = `v${pkg.version}`;
  console.log(`✅ Versione allineata: ${pkg.version} (tag atteso ${tag})`);
  const git = spawnSync("git", ["tag", "--list", tag], { cwd: root, encoding: "utf8" });
  if (git.stdout.trim()) {
    console.log(`⚠️  Il tag ${tag} esiste già: bumpa la versione prima di pubblicare.`);
    process.exit(2);
  }
  const status = spawnSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" });
  if (status.stdout.trim()) console.log("⚠️  Working tree non pulito.");
  console.log("✅ Pronto per commit/tag (esegui prima lint, test e build).");
}

function usage() {
  console.log(`OpenProxy & Decks CLI

Comandi:
  projects                         elenca progetti e print mancanti
  missing [progetto]               mostra le print mancanti (nome, set, zona)
  fill <progetto>|--all            carica print mancanti: PsilosX → fallback Scryfall
      [--dry-run] [--include-tokens] [--no-scryfall]
  release-check                    verifica versioni allineate e tag libero
  help                             questo aiuto

Esempi:
  npm run cli -- projects
  npm run cli -- missing Aragorn
  npm run cli -- fill Aragorn --dry-run
  npm run cli -- fill Aragorn
  npm run cli -- fill --all
  npm run cli -- release-check`);
}

const args = process.argv.slice(2);
const cmd = args.shift() ?? "help";
try {
  if (cmd === "help" || cmd === "--help" || cmd === "-h") {
    usage();
  } else if (cmd === "projects" || cmd === "project") {
    cmdProjects(openDb());
  } else if (cmd === "missing") {
    cmdMissing(openDb(), args[0]);
  } else if (cmd === "fill") {
    await cmdFill(openDb(), args);
  } else if (cmd === "release-check" || cmd === "release") {
    cmdReleaseCheck();
  } else {
    usage();
    process.exitCode = 1;
  }
} catch (e) {
  fail(e instanceof Error ? e.stack || e.message : String(e));
}
