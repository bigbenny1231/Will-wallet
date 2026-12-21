// Builds the GitHub Pages copy of Lastword into one folder: the marketing site at /Will-wallet/ and the app at
// /Will-wallet/app/. Reads site/ and dashboard/dist (built with the base path below), writes the output folder.
//
//   cd dashboard && npm ci --ignore-scripts
//   PAGES_BASE=/Will-wallet/app/ VITE_PUBLIC_ORIGIN=https://bigbenny1231.github.io/Will-wallet/app npm run build
//   cd .. && node scripts/pages/build.mjs /tmp/pages
//
// The output is what the `gh-pages` branch holds. Pages cannot send response headers, so the CSP and referrer policy
// from the two vercel.json files become <meta> tags. frame-ancestors, X-Frame-Options, Permissions-Policy and nosniff
// have no meta form and are lost.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = resolve(process.argv[2] ?? "");
if (!process.argv[2] || (existsSync(OUT) && readdirSync(OUT).some((f) => f !== ".git"))) throw new Error("usage: build.mjs <new or empty folder>");
const HOST = "bigbenny1231.github.io/Will-wallet";
const SITE = `https://${HOST}/`;
const APP = `https://${HOST}/app`;
const BASE = "/Will-wallet/app/";
const OLD_SITE = "lastwordvault.vercel.app";
const OLD_APP = "lastwordvault-app.vercel.app";
const read = (p) => readFileSync(p, "utf8");
const swap = (s, a, b) => {
  if (!s.includes(a)) throw new Error(`not found: ${a}`);
  return s.replaceAll(a, b);
};

/** The header values of a vercel.json, as meta tags. */
function metaTags(vercelJson, { hashes } = {}) {
  const h = Object.fromEntries(JSON.parse(read(vercelJson)).headers.find((x) => x.source === "/(.*)").headers.map((x) => [x.key, x.value]));
  let csp = h["Content-Security-Policy"].split(";").map((d) => d.trim()).filter((d) => !d.startsWith("frame-ancestors")).join("; ");
  if (hashes) csp = csp.replace(/'sha256-[^']+'/, hashes.map((x) => `'sha256-${x}'`).join(" "));
  return `<meta http-equiv="Content-Security-Policy" content="${csp}">\n<meta name="referrer" content="${h["Referrer-Policy"]}">`;
}
const addMeta = (html, tags) => html.replace(/<meta charset="utf-8"\s*\/?>/i, (m) => `${m}\n${tags}`);

// ---------- the site ----------
mkdirSync(OUT, { recursive: true });
const skip = new Set(["README.md", "vercel.json", "screenshots"].map((f) => join(ROOT, "site", f)));
cpSync(join(ROOT, "site"), OUT, { recursive: true, filter: (src) => !skip.has(src) });

const { svg } = createRequire(import.meta.url)(join(ROOT, "design/qr.js"));
let html = read(join(OUT, "index.html"));
html = swap(html, "<!-- canonical and og URLs point at the Vercel deployment. -->\n", "");
html = html.replace(/(<!-- qr -->)[\s\S]*?(<!-- \/qr -->)/, (_, a, b) => `${a}\n${svg(`${APP}/pulse`)}\n${b}`);
html = swap(html, `https://${OLD_APP}`, APP);
html = swap(html, `${OLD_APP}/pulse`, `${HOST}/app/pulse`);
html = swap(html, `https://${OLD_SITE}/`, SITE);
html = addMeta(html, metaTags(join(ROOT, "site/vercel.json")));

let quiz = read(join(OUT, "js/quiz.js"));
quiz = swap(quiz, `https://${OLD_SITE}/`, SITE);
quiz = swap(quiz, OLD_SITE, HOST);
writeFileSync(join(OUT, "js/quiz.js"), quiz);

let main = read(join(OUT, "js/main.js"));
main = swap(main, `https://${OLD_APP}`, APP);
main = swap(main, `https://${OLD_SITE}`, SITE.slice(0, -1));
writeFileSync(join(OUT, "js/main.js"), main);
html = html.replace(/js\/main\.js\?v=[0-9a-f]+/, `js/main.js?v=${createHash("sha1").update(main).digest("hex").slice(0, 8)}`);
// The Pages address is longer than the old one and has to wrap in the narrow phone column.
const css = read(join(OUT, "styles.css")) + "\n.phone-url a { overflow-wrap: anywhere; }\n";
writeFileSync(join(OUT, "styles.css"), css);
html = html.replace(/styles\.css\?v=[0-9a-f]+/, `styles.css?v=${createHash("sha1").update(css).digest("hex").slice(0, 8)}`);
writeFileSync(join(OUT, "index.html"), html);
writeFileSync(join(OUT, ".nojekyll"), "");

// ---------- the app ----------
const DIST = join(ROOT, "dashboard/dist");
if (!existsSync(DIST)) {
  console.warn("dashboard/dist is missing: only the site was written");
} else {
  cpSync(DIST, join(OUT, "app"), { recursive: true });
  let shell = read(join(DIST, "index.html"));
  if (!shell.includes(`src="${BASE}assets/`)) throw new Error(`dashboard/dist was not built with PAGES_BASE=${BASE}`);
  const hashes = [...shell.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => createHash("sha256").update(m[1]).digest("base64"));
  shell = addMeta(shell, metaTags(join(ROOT, "dashboard/vercel.json"), { hashes }));
  // Pages has no rewrites. The app's own addresses get a real file each (Pages serves /app/try from app/try.html);
  // anything else, such as /app/vault/57, falls to 404.html, which is the same shell. Outside /app/ it goes to the site.
  for (const p of ["index", "create", "try", "heir", "pulse", "vault/1", "vault/4"]) {
    mkdirSync(dirname(join(OUT, "app", p)), { recursive: true });
    writeFileSync(join(OUT, "app", `${p}.html`), shell);
  }
  const guard = "/Will-wallet/404.js";
  writeFileSync(join(OUT, "404.js"), `if (!location.pathname.toLowerCase().startsWith("${BASE.toLowerCase()}")) location.replace("/Will-wallet/");\n`);
  writeFileSync(join(OUT, "404.html"), shell.replace("</title>", `</title>\n    <script src="${guard}"></script>`));
}

// ---------- nothing may point at the old addresses ----------
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name === ".git" ? [] : e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const files = walk(OUT);
const stale = files.filter((f) => /\.(html|js|css|webmanifest|json|svg|txt)$/.test(f) && /lastwordvault(-app)?\.vercel\.app/.test(read(f)));
if (stale.length) throw new Error(`still points at Vercel: ${stale.join(", ")}`);
console.log(`${files.length} files in ${OUT}`);
