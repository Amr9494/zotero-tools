# Zotero Tools

Small tools that make reading papers in [Zotero](https://www.zotero.org/) faster.

| Tool | What it does | Type | Download |
|---|---|---|---|
| **Open Reference Online** | Select a reference in the PDF → **🔗 Open online** opens the publisher page (no more copy-paste into Google). | Zotero plugin (`.xpi`) | [open-reference-online-1.1.0.xpi](open-reference-online/dist/open-reference-online-1.1.0.xpi) |
| **Find Journal Extension** *(part of Open Reference Online)* | For a conference paper (ICEM, ECCE, IAS, …), finds its extended journal version (e.g. IEEE Trans. Ind. Appl.) and opens it. | Same plugin | same file |
| **Check Authors in My Library** | Right-click a paper → shows, for each author, whether you already have other papers by them in your library, in a note with clickable links to those papers. | Script for the [Actions & Tags](https://github.com/windingwind/zotero-actions-tags) plugin | [check-authors-in-library.js](check-authors-in-library/check-authors-in-library.js) |
| **Cited By in My Library** | Right-click the paper you're reading → lists the papers **in your library** that cite it (e.g. to find the paper that criticised it), with links to each one and its PDF. | Zotero plugin (`.xpi`) | [cited-by-in-library-1.0.1.xpi](cited-by-in-library/dist/cited-by-in-library-1.0.1.xpi) |

---

## 1. Open Reference Online (plugin)

### Install
1. Download [`open-reference-online-1.1.0.xpi`](open-reference-online/dist/open-reference-online-1.1.0.xpi) (on the file page, click **Download raw file**).
2. In Zotero: **Tools → Plugins → ⚙ → Install Plugin From File…** and choose the `.xpi`.

Requires Zotero 7 or newer. No admin rights needed. Installed copies update automatically when a new version is pushed here.

### Use

**Open a reference online**
Select a reference in the reference list of a PDF (the title alone is enough) → click **🔗 Open online**.
- If the text contains a DOI, it opens that DOI.
- Otherwise it asks [Crossref](https://www.crossref.org/) for the best match and opens it only if the title really matches what you selected.
- If no confident match is found, it opens a Google Scholar search.

**Find the journal extension of a conference paper**
- Right-click anywhere inside an open PDF → **Find journal extension of this paper**
- Right-click an item in your library → **Find journal extension**
- Select a reference in a PDF → **📄 Journal version?**

It searches [OpenAlex](https://openalex.org/) for journal articles that share authors with the conference paper, have a similar title, and cite it. Results are labelled:
- **★ Likely extension** — same authors and almost the same title
- **Related follow-up** — same authors and topic, different title (may be an extension or just later work)

Choose one to open its publisher page.

### Limits
- A journal paper published very recently may not be in OpenAlex yet.
- If the journal version has a very different title, it only appears as a "Related follow-up".
- References without a DOI (theses, some national journals) fall back to a Google Scholar search.

### Privacy
The plugin only contacts `api.crossref.org` and `api.openalex.org`, and only sends a DOI, a title, or the text you selected.

---

## 2. Check Authors in My Library (Actions & Tags script)

### Setup (once)
1. Install the free **Actions & Tags** plugin: download the latest `.xpi` from its [releases page](https://github.com/windingwind/zotero-actions-tags/releases), then **Tools → Plugins → ⚙ → Install Plugin From File…**
2. Go to **Settings → Actions & Tags**, click **+** and set:
   - **Name:** `Check authors in my library`
   - **Operation:** Script
   - **Menu Label:** `Check authors in my library`
   - **Show in Menu:** Item
3. Paste the contents of [`check-authors-in-library.js`](check-authors-in-library/check-authors-in-library.js) into the **Data** box and save.

### Use
Right-click a paper → **Check authors in my library**. A note called **"Authors in my library"** opens in its own window and lists each author:
- **✓ Name (n)** with the titles of your other items by that author. Click a title to jump to that item in your library.
- **✗ Name** if you have nothing else by them

The note also says which paper was checked. There is only one such note per library: each check overwrites it, so your library doesn't fill up with result notes.

The paper itself, trashed items, notes and attachments are not counted. Matching uses surname + first initial, so very common surnames may give false matches.

---

## 3. Cited By in My Library (plugin)

### Install
1. Download [`cited-by-in-library-1.0.1.xpi`](cited-by-in-library/dist/cited-by-in-library-1.0.1.xpi) (on the file page, click **Download raw file**).
2. In Zotero: **Tools → Plugins → ⚙ → Install Plugin From File…** and choose the `.xpi`.

### Use
- Right-click anywhere inside an open PDF → **Which papers in my library cite this?**
- Right-click an item in your library → **Which papers in my library cite this?**

A note called **"Cited by — in my library"** opens in its own window. It lists every paper in your library that cites this one, in order of publishing year (oldest first), with:
- a link that jumps to the item, and an **open PDF** link
- how it was found: **citation data** and/or **found in PDF text**
- how often the paper is cited in total (OpenAlex), and how many of those citing papers you have

There is only one such note per library: each check overwrites it.

To find *where* the paper is cited, open the citing PDF and search (Ctrl+F / Cmd+F) for the first author's surname.

### How it works
Two checks are combined:
1. **Citation data** — asks [OpenAlex](https://openalex.org/) which of your library items (matched by DOI) list this paper in their references.
2. **Your PDFs** — looks for this paper's title in the text of the PDFs in your library (Zotero's full-text index). This also catches papers without a DOI or not in OpenAlex, such as theses.

### Limits
- Check 1 only covers library items that have a DOI.
- Check 2 only covers PDFs Zotero has indexed (normally all of them) and only finds the citation if the title is written out in the reference list. Very short titles (under ~15 letters) are skipped.

### Privacy
Only contacts `api.openalex.org`, sending the paper's DOI/title and the DOIs of items in your library. The PDF check runs entirely on your computer.

---

## Other plugins I use (not mine)

Plugins by other developers that work well together with the tools above. Install them the same way: download the `.xpi` from the releases page, then **Tools → Plugins → ⚙ → Install Plugin From File…**

| Plugin | What it does | Author | Link |
|---|---|---|---|
| **Better BibTeX** | Stable citation keys and automatic BibTeX/BibLaTeX export, for writing in LaTeX/Overleaf. | Emiliano Heyns (retorquere) | [GitHub](https://github.com/retorquere/zotero-better-bibtex) · [Docs](https://retorque.re/zotero-better-bibtex/) |
| **Citation Counts** | Fetches citation counts (Crossref, Semantic Scholar, INSPIRE-HEP) and adds a sortable "Citation Counts" column. | Lars (FrLars21), based on Erik Schnetter's original | [GitHub](https://github.com/FrLars21/ZoteroCitationCountsManager) |

---

Author: Amr A. Abbas
