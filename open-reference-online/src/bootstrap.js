/*
 * Open Reference Online — a small personal Zotero plugin (v1.1).
 *
 * Feature 1 — "Open online"
 *   Select a reference in the PDF reader -> button "🔗 Open online" in the
 *   selection popup -> opens the publisher page (via DOI from Crossref).
 *
 * Feature 2 — "Find journal extension"
 *   For a conference paper, looks for its extended journal version:
 *     a journal article that shares authors with it, has a similar title,
 *     and (usually) cites it. Data source: OpenAlex (free, no account).
 *   Where you can use it:
 *     - Right-click anywhere inside an open PDF -> "Find journal extension of this paper"
 *     - Right-click an item in your library      -> "Find journal extension"
 *     - Select a reference in a PDF              -> button "📄 Journal version?"
 *
 * Network requests go only to api.crossref.org and api.openalex.org and
 * contain only a DOI, a title or the text you selected.
 */

var pluginID = null;
var popupHandler = null;
var viewMenuHandler = null;
var MENU_ID = "openref-find-extension";

function install() {}
function uninstall() {}

function startup({ id }) {
  pluginID = id;

  // --- buttons in the text-selection popup -------------------------------
  popupHandler = (event) => {
    const { doc, params, append } = event;
    const text = (params && params.annotation && params.annotation.text) || "";
    if (!text.trim()) return;

    append(makeButton(doc, "🔗 Open online", "Open the publisher page of the selected reference",
      () => openOnline(text)));
    append(makeButton(doc, "📄 Journal version?", "Look for an extended journal version of the selected reference",
      async () => {
        const doi = await doiFromText(text);
        if (doi) await findExtension({ doi });
        else await findExtension({ title: clean(text) });
      }));
  };
  Zotero.Reader.registerEventListener("renderTextSelectionPopup", popupHandler, pluginID);

  // --- right-click inside the PDF view ------------------------------------
  viewMenuHandler = (event) => {
    const { reader, append } = event;
    append({
      label: "Find journal extension of this paper",
      onCommand: () => {
        const att = Zotero.Items.get(reader.itemID);
        const item = att && (att.parentItem || att);
        findExtension(queryFromItem(item));
      },
    });
  };
  Zotero.Reader.registerEventListener("createViewContextMenu", viewMenuHandler, pluginID);

  // --- right-click on items in the library --------------------------------
  for (const win of Zotero.getMainWindows()) addItemMenu(win);
}

function shutdown() {
  try { Zotero.Reader.unregisterEventListener("renderTextSelectionPopup", popupHandler); } catch (e) {}
  try { Zotero.Reader.unregisterEventListener("createViewContextMenu", viewMenuHandler); } catch (e) {}
  for (const win of Zotero.getMainWindows()) removeItemMenu(win);
}

function onMainWindowLoad({ window }) { addItemMenu(window); }
function onMainWindowUnload({ window }) { removeItemMenu(window); }

function addItemMenu(win) {
  const doc = win.document;
  const menu = doc.getElementById("zotero-itemmenu");
  if (!menu || doc.getElementById(MENU_ID)) return;
  const mi = doc.createXULElement("menuitem");
  mi.id = MENU_ID;
  mi.setAttribute("label", "Find journal extension");
  mi.addEventListener("command", () => {
    const items = win.ZoteroPane.getSelectedItems();
    if (items.length) findExtension(queryFromItem(items[0]));
  });
  menu.appendChild(mi);
}
function removeItemMenu(win) {
  const el = win.document.getElementById(MENU_ID);
  if (el) el.remove();
}

function makeButton(doc, label, tip, action) {
  const btn = doc.createElement("button");
  btn.textContent = label;
  btn.title = tip;
  btn.style.cssText =
    "display:block;width:calc(100% - 8px);margin:4px;padding:3px 6px;" +
    "border:1px solid #bbb;border-radius:5px;background:#fff;cursor:pointer;font-size:12px;";
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    btn.textContent = "Searching…";
    try { await action(); }
    catch (e) { Zotero.logError(e); alertUser("Something went wrong: " + e); }
    btn.disabled = false;
    btn.textContent = label;
  });
  return btn;
}

/* ====================== shared helpers ====================== */

function clean(text) {
  return String(text || "")
    .normalize("NFKC")
    .replace(/[“”«»]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}
var STOP = new Set(["the", "and", "for", "with", "using", "based", "from", "into", "via", "analysis"]);
function words(text) {
  return clean(text).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
}
// Fraction of the shorter title's (non-trivial) words that also appear in the other title.
function titleSimilarity(a, b) {
  const A = new Set(words(a).filter((w) => !STOP.has(w)));
  const B = new Set(words(b).filter((w) => !STOP.has(w)));
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return common / Math.max(1, Math.min(A.size, B.size));
}
function scholarURL(text) {
  return "https://scholar.google.com/scholar?q=" + encodeURIComponent(clean(text));
}
async function getJSON(url) {
  const xhr = await Zotero.HTTP.request("GET", url, { responseType: "json", timeout: 30000 });
  return xhr.response;
}
function alertUser(msg) {
  Services.prompt.alert(Zotero.getMainWindow(), "Open Reference Online", msg);
}

/* ====================== Feature 1: open online ====================== */

async function doiFromText(rawText) {
  const text = clean(rawText);
  const m = text.match(/10\.\d{4,9}\/[^\s"<>]+/);
  if (m) return m[0].replace(/[.,;)\]]+$/, "");

  const url = "https://api.crossref.org/works?rows=3&select=DOI,title&query.bibliographic=" +
    encodeURIComponent(text);
  const res = await getJSON(url);
  const items = (res && res.message && res.message.items) || [];
  const selected = new Set(words(text));
  for (const it of items) {
    const tw = words((it.title && it.title[0]) || "");
    if (tw.length < 2) continue;
    const found = tw.filter((w) => selected.has(w)).length;
    if (found / tw.length >= 0.75 && it.DOI) return it.DOI;
  }
  return null;
}

async function openOnline(text) {
  let doi = null;
  try { doi = await doiFromText(text); } catch (e) { Zotero.logError(e); }
  Zotero.launchURL(doi ? "https://doi.org/" + doi : scholarURL(text));
}

/* ====================== Feature 2: journal extension ====================== */

var OA = "https://api.openalex.org";
var SELECT = "id,doi,display_name,publication_year,primary_location,authorships,referenced_works";

function queryFromItem(item) {
  if (!item) return {};
  let doi = "";
  try { doi = item.getField("DOI") || ""; } catch (e) {}
  if (!doi) {
    const m = (item.getField("extra") || "").match(/DOI:\s*(10\.\S+)/i);
    if (m) doi = m[1];
  }
  return { doi: doi.trim(), title: item.getField("title") || "" };
}

function shortId(url) { return String(url || "").split("/").pop(); }
function authorIds(work) {
  return (work.authorships || [])
    .map((a) => a.author && a.author.id)
    .filter(Boolean)
    .map(shortId);
}

async function resolveWork({ doi, title }) {
  if (doi) {
    try {
      return await getJSON(OA + "/works/doi:" + encodeURIComponent(doi.replace(/^https?:\/\/doi\.org\//i, "")));
    } catch (e) { /* fall back to title */ }
  }
  if (!title) return null;
  const res = await getJSON(OA + "/works?per-page=5&search=" + encodeURIComponent(title));
  let best = null, bestSim = 0;
  for (const w of (res && res.results) || []) {
    let s = titleSimilarity(w.display_name, title);
    // Same title exists as conference + journal: prefer the conference record,
    // because we are looking for its extension.
    const type = ((w.primary_location && w.primary_location.source) || {}).type;
    if (s >= 0.9 && type !== "journal") s += 0.05;
    if (s > bestSim) { best = w; bestSim = s; }
  }
  return bestSim >= 0.7 ? best : null;
}

// Returns candidates sorted best-first: {title, year, journal, doi, likely, cites, shared, sim}
async function findCandidates(work) {
  const wid = shortId(work.id);
  const authors = authorIds(work).slice(0, 25);
  if (!authors.length) return [];
  const aset = new Set(authors);
  const year = work.publication_year || 2000;
  const authorFilter = "authorships.author.id:" + authors.join("|");

  const queries = [
    // journal papers by the same authors that cite this paper
    OA + "/works?per-page=50&select=" + SELECT +
      "&filter=" + encodeURIComponent("cites:" + wid + "," + authorFilter),
    // journal papers by the same authors with a similar title (in case the citation is missing)
    OA + "/works?per-page=50&select=" + SELECT +
      "&filter=" + encodeURIComponent(authorFilter + ",from_publication_date:" + (year - 4) + "-01-01") +
      "&search=" + encodeURIComponent(words(work.display_name).slice(0, 12).join(" ")),
  ];

  const pool = new Map();
  for (const q of queries) {
    const res = await getJSON(q);
    for (const c of (res && res.results) || []) pool.set(c.id, c);
  }

  const out = [];
  for (const c of pool.values()) {
    if (c.id === work.id) continue;
    const src = (c.primary_location && c.primary_location.source) || {};
    if (src.type !== "journal") continue;
    const shared = authorIds(c).filter((a) => aset.has(a)).length;
    const cites = (c.referenced_works || []).includes(work.id);
    const sim = titleSimilarity(work.display_name, c.display_name);
    if (shared < 1 || (shared < 2 && sim < 0.8)) continue;
    if (!(sim >= 0.5 || (cites && sim >= 0.3))) continue;
    out.push({
      title: c.display_name,
      year: c.publication_year,
      journal: src.display_name || "journal",
      doi: c.doi,
      url: c.doi || c.id,
      likely: sim >= 0.7 && (cites || shared >= 2),
      cites, shared, sim,
      score: sim + (cites ? 0.3 : 0) + 0.1 * Math.min(shared, 4),
    });
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, 10);
}

async function findExtension(query) {
  if (!query || (!query.doi && !query.title)) {
    alertUser("This item has no DOI or title, so it can't be looked up.");
    return;
  }
  const work = await resolveWork(query);
  if (!work) {
    alertUser("Couldn't find this paper in OpenAlex.\n\n" + (query.title || query.doi));
    return;
  }
  const src = (work.primary_location && work.primary_location.source) || {};
  const header = "Paper: " + work.display_name + "\n(" + (src.display_name || "unknown venue") +
    ", " + work.publication_year + ")" +
    (src.type === "journal" ? "\nNote: this is already a journal paper." : "");

  const cands = await findCandidates(work);
  if (!cands.length) {
    alertUser(header + "\n\nNo journal extension found.\nIt may not exist (yet), or OpenAlex may not have linked it.");
    return;
  }

  const labels = cands.map((c) =>
    (c.likely ? "★ Likely extension — " : "Related follow-up — ") +
    c.year + ", " + c.journal + " — " + c.title);
  const choice = {};
  const ok = Services.prompt.select(
    Zotero.getMainWindow(), "Journal versions found",
    header + "\n\nChoose one to open (★ = same authors + almost the same title):",
    labels, choice);
  if (ok) Zotero.launchURL(cands[choice.value].url);
}
