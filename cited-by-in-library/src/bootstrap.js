/*
 * Cited By in My Library — a small personal Zotero plugin (v1.0.1).
 *
 * Shows which papers in YOUR library cite the paper you are reading.
 * Two checks are combined:
 *   a) OpenAlex citation data: which library items (matched by DOI) list
 *      this paper in their references;
 *   b) your own PDFs: which indexed PDFs in your library contain this
 *      paper's title in their text (catches papers OpenAlex doesn't know).
 *
 * Results go into ONE standalone note "Cited by — in my library"
 * (overwritten on every check) that opens in its own window, oldest first
 * (in order of publishing year), with links
 * to each citing item and its PDF.
 *
 * Where you can use it:
 *   - Right-click anywhere inside an open PDF -> "Which papers in my library cite this?"
 *   - Right-click an item in your library      -> "Which papers in my library cite this?"
 *
 * Network requests go only to api.openalex.org and contain only the paper's
 * DOI/title and the DOIs of items in your library.
 */

var pluginID = null;
var viewMenuHandler = null;
var MENU_ID = "citedby-in-library";
var NOTE_TITLE = "Cited by — in my library";
var OA = "https://api.openalex.org";

function install() {}
function uninstall() {}

function startup({ id }) {
  pluginID = id;

  // right-click inside the PDF view
  viewMenuHandler = (event) => {
    const { reader, append } = event;
    append({
      label: "Which papers in my library cite this?",
      onCommand: () => {
        const att = Zotero.Items.get(reader.itemID);
        citedByInLibrary(att && (att.parentItem || att));
      },
    });
  };
  Zotero.Reader.registerEventListener("createViewContextMenu", viewMenuHandler, pluginID);

  // right-click on items in the library
  for (const win of Zotero.getMainWindows()) addItemMenu(win);
}

function shutdown() {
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
  mi.setAttribute("label", "Which papers in my library cite this?");
  mi.addEventListener("command", () => {
    const items = win.ZoteroPane.getSelectedItems();
    if (items.length) citedByInLibrary(items[0]);
  });
  menu.appendChild(mi);
}
function removeItemMenu(win) {
  const el = win.document.getElementById(MENU_ID);
  if (el) el.remove();
}

/* ====================== helpers ====================== */

var STOP = new Set(["the", "and", "for", "with", "using", "based", "from", "into", "via", "analysis"]);
function words(text) {
  return String(text || "").normalize("NFKC").toLowerCase()
    .split(/[^a-z0-9]+/).filter((w) => w.length > 2);
}
function titleSimilarity(a, b) {
  const A = new Set(words(a).filter((w) => !STOP.has(w)));
  const B = new Set(words(b).filter((w) => !STOP.has(w)));
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return common / Math.max(1, Math.min(A.size, B.size));
}
// letters and digits only: robust to line breaks, hyphenation, ligatures, spacing
function squash(text) {
  return String(text || "").normalize("NFKC").toLowerCase().replace(/[^a-z0-9]+/g, "");
}
function shortId(url) { return String(url || "").split("/").pop(); }
function normDOI(d) {
  return String(d || "").trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "");
}
function itemDOI(item) {
  let doi = "";
  try { doi = item.getField("DOI") || ""; } catch (e) {}
  if (!doi) {
    const m = (item.getField("extra") || "").match(/DOI:\s*(10\.\S+)/i);
    if (m) doi = m[1];
  }
  return normDOI(doi);
}
async function getJSON(url) {
  const xhr = await Zotero.HTTP.request("GET", url, { responseType: "json", timeout: 30000 });
  return xhr.response;
}
function alertUser(msg) {
  Services.prompt.alert(Zotero.getMainWindow(), "Cited By in My Library", msg);
}

// Find the paper in OpenAlex, by DOI or else by title.
async function resolveWork(item) {
  const doi = itemDOI(item);
  if (doi) {
    try { return await getJSON(OA + "/works/doi:" + encodeURIComponent(doi)); } catch (e) {}
  }
  const title = item.getField("title") || "";
  if (!title) return null;
  const res = await getJSON(OA + "/works?per-page=5&search=" + encodeURIComponent(title));
  let best = null, bestSim = 0;
  for (const w of (res && res.results) || []) {
    const s = titleSimilarity(w.display_name, title);
    if (s > bestSim) { best = w; bestSim = s; }
  }
  return bestSim >= 0.8 ? best : null;
}

/* ====================== the two checks ====================== */

// a) OpenAlex: which of these library items cite the work?
async function citingByOpenAlex(work, libItems) {
  const wid = shortId(work.id);
  const byDOI = new Map();
  for (const it of libItems) {
    const d = itemDOI(it);
    if (d && !/[|,\s]/.test(d)) byDOI.set(d, it);
  }
  const dois = [...byDOI.keys()];
  const found = new Set();
  for (let i = 0; i < dois.length; i += 50) {
    const batch = dois.slice(i, i + 50);
    const url = OA + "/works?per-page=50&select=doi&filter=" +
      encodeURIComponent("cites:" + wid + ",doi:" + batch.join("|"));
    try {
      const res = await getJSON(url);
      for (const r of (res && res.results) || []) {
        const it = byDOI.get(normDOI(r.doi));
        if (it) found.add(it);
      }
    } catch (e) { Zotero.logError(e); }
  }
  return found;
}

// b) Full text: which PDFs in the library contain the title?
async function citingByFullText(target, libItems) {
  const title = target.getField("title") || "";
  let needle = squash(title);
  if (needle.length < 15) return new Set();      // too short to be distinctive
  if (needle.length > 60) needle = needle.slice(0, 60);

  // Pre-filter with Zotero's full-text word index, using a few long title words.
  let candidates = null;
  try {
    const keyWords = [...new Set(words(title).filter((w) => !STOP.has(w)))]
      .sort((a, b) => b.length - a.length).slice(0, 3);
    if (keyWords.length) {
      const s = new Zotero.Search();
      s.libraryID = target.libraryID;
      s.addCondition("joinMode", "all");
      for (const w of keyWords) s.addCondition("fulltextWord", "contains", w);
      const ids = await s.search();
      candidates = new Set();
      for (const it of Zotero.Items.get(ids)) {
        const parent = it.isAttachment() ? it.parentItem : it;
        if (parent) candidates.add(parent.id);
      }
    }
  } catch (e) { Zotero.logError(e); candidates = null; } // fall back to checking every PDF

  const found = new Set();
  for (const it of libItems) {
    if (candidates && !candidates.has(it.id)) continue;
    for (const attID of it.getAttachments()) {
      const att = Zotero.Items.get(attID);
      if (!att || !att.isPDFAttachment || !att.isPDFAttachment()) continue;
      try {
        const cache = Zotero.FullText.getItemCacheFile(att);
        if (!cache || !(await IOUtils.exists(cache.path))) continue;
        const text = await Zotero.File.getContentsAsync(cache.path);
        if (squash(text).includes(needle)) { found.add(it); break; }
      } catch (e) { /* not indexed or unreadable: skip */ }
    }
  }
  return found;
}

/* ====================== main ====================== */

async function citedByInLibrary(target) {
  if (!target || !target.isRegularItem()) {
    alertUser("Select a paper (not a note or attachment).");
    return;
  }
  const pw = new Zotero.ProgressWindow({ closeOnClick: true });
  pw.changeHeadline("Looking for papers in your library that cite this…");
  pw.show();

  try {
    const libItems = (await Zotero.Items.getAll(target.libraryID, true, false))
      .filter((it) => it.isRegularItem() && it.id !== target.id);

    // OpenAlex part (needs the paper to be found in OpenAlex)
    let viaOA = new Set(), work = null;
    try {
      work = await resolveWork(target);
      if (work) viaOA = await citingByOpenAlex(work, libItems);
    } catch (e) { Zotero.logError(e); }

    // Full-text part (works offline)
    const viaText = await citingByFullText(target, libItems);

    const all = [...new Set([...viaOA, ...viaText])];
    // oldest first, in order of publishing year; items without a year go last
    const yearOf = (it) => parseInt(it.getField("year")) || 9999;
    all.sort((a, b) => yearOf(a) - yearOf(b) ||
      String(a.getField("date")).localeCompare(String(b.getField("date"))));

    const esc = (x) => Zotero.Utilities.htmlSpecialChars(x || "");
    const prefix = Zotero.API.getLibraryPrefix(target.libraryID); // "library" or "groups/ID"
    let html = `<h2>${NOTE_TITLE}</h2>` +
      `<p>Paper: <a href="zotero://select/${prefix}/items/${target.key}"><i>${esc(target.getField("title"))}</i></a></p>`;
    if (work && work.cited_by_count != null) {
      html += `<p>Cited ${work.cited_by_count} times in total (OpenAlex); ${all.length} of the citing papers are in your library.</p>`;
    }
    if (!work) html += `<p>(Not found in OpenAlex: only your PDFs were searched.)</p>`;

    if (!all.length) {
      html += `<p>✗ No paper in your library cites it (as far as OpenAlex and your indexed PDFs show).</p>`;
    } else {
      html += "<ul>" + all.map((it) => {
        const pdf = it.getAttachments().map((id) => Zotero.Items.get(id))
          .find((a) => a && a.isPDFAttachment && a.isPDFAttachment());
        const how = [viaOA.has(it) ? "citation data" : "", viaText.has(it) ? "found in PDF text" : ""]
          .filter(Boolean).join(" + ");
        const authors = it.getCreators().map((c) => c.lastName).filter(Boolean);
        const who = authors.length > 2 ? authors[0] + " et al." : authors.join(" & ");
        return `<li><b>${esc(it.getField("year") || "n.d.")}</b> — ` +
          `<a href="zotero://select/${prefix}/items/${it.key}">${esc(it.getField("title"))}</a>` +
          ` — ${esc(who)}` +
          (pdf ? ` · <a href="zotero://open-pdf/${prefix}/items/${pdf.key}">open PDF</a>` : "") +
          ` <small>(${how})</small></li>`;
      }).join("") + "</ul>";
    }
    html += `<p><small>Tip: in the opened PDF press Ctrl+F (Cmd+F on Mac) and search for the first author's surname to find where it is cited.</small></p>`;

    // reuse ONE standalone results note for the whole library
    const s = new Zotero.Search();
    s.libraryID = target.libraryID;
    s.addCondition("itemType", "is", "note");
    s.addCondition("note", "contains", "Cited by");
    const noteIDs = await s.search();
    const existing = Zotero.Items.get(noteIDs)
      .find((n) => n.isTopLevelItem() && !n.deleted && n.getNoteTitle() === NOTE_TITLE);
    const note = existing || new Zotero.Item("note");
    if (!existing) note.libraryID = target.libraryID;
    note.setNote(html);
    await note.saveTx();

    pw.close();
    Zotero.getActiveZoteroPane().openNoteWindow(note.id);
  } catch (e) {
    pw.close();
    Zotero.logError(e);
    alertUser("Something went wrong: " + e);
  }
}
