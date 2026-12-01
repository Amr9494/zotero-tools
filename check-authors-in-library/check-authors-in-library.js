/*
 * Check authors in my library
 * ---------------------------
 * Right-click a paper in Zotero -> "Check authors in my library".
 * For every author of that paper it shows:
 *   ✓ Name (n)  + clickable titles of the other items in your library by that author
 *   ✗ Name      if the paper is the only item you have by that author
 *
 * The results are written to ONE standalone note called
 * "Authors in my library" (reused and overwritten on every check) and the note
 * opens in its own window. Clicking a title jumps to that item in your library.
 *
 * The right-clicked paper itself, items in the trash, notes and attachments
 * are not counted.
 *
 * Matching: same surname (case-insensitive) + same first initial.
 * Common surnames (e.g. Wang, Li) can give false matches; the listed titles
 * make these easy to spot.
 *
 * Runs as a script action of the "Actions & Tags" Zotero plugin
 * (https://github.com/windingwind/zotero-actions-tags). Setup: see README.md.
 */

if (!item || !item.isRegularItem()) return;

const NOTE_TITLE = "Authors in my library";
const esc = s => Zotero.Utilities.htmlSpecialChars(s || "");
const prefix = Zotero.API.getLibraryPrefix(item.libraryID); // "library" or "groups/ID"

let html = `<h2>${NOTE_TITLE}</h2>`;
for (const cr of item.getCreators()) {
  const last = cr.lastName;
  if (!last) continue;
  const initial = (cr.firstName || "").trim().charAt(0);
  const ids = await Zotero.DB.columnQueryAsync(
    `SELECT DISTINCT i.itemID
       FROM items i
       JOIN itemCreators ic ON ic.itemID = i.itemID
       JOIN creators c ON c.creatorID = ic.creatorID
      WHERE i.libraryID = ?
        AND c.lastName = ? COLLATE NOCASE
        AND (? = '' OR substr(c.firstName, 1, 1) = ? COLLATE NOCASE)
        AND i.itemID != ?
        AND i.itemID NOT IN (SELECT itemID FROM deletedItems)`,
    [item.libraryID, last, initial, initial, item.id]);
  const name = esc(`${cr.firstName || ""} ${last}`.trim());
  const found = (await Zotero.Items.getAsync(ids || [])).filter(it => it.isRegularItem());
  if (!found.length) { html += `<p>✗ ${name}</p>`; continue; }
  html += `<p>✓ <b>${name}</b> (${found.length})</p><ul>` +
    found.map(it =>
      `<li><a href="zotero://select/${prefix}/items/${it.key}">${esc(it.getField("title"))}</a></li>`
    ).join("") + `</ul>`;
}

// add which paper was checked, under the heading
html = html.replace(`</h2>`,
  `</h2><p>Checked: <i>${esc(item.getField("title"))}</i></p>`);

// reuse ONE standalone results note for the whole library
const s = new Zotero.Search();
s.libraryID = item.libraryID;
s.addCondition("itemType", "is", "note");
s.addCondition("note", "contains", NOTE_TITLE);
const noteIDs = await s.search();
const existing = Zotero.Items.get(noteIDs)
  .find(n => n.isTopLevelItem() && !n.deleted && n.getNoteTitle() === NOTE_TITLE);

const note = existing || new Zotero.Item("note");
if (!existing) note.libraryID = item.libraryID;
note.setNote(html);
await note.saveTx();

Zotero.getActiveZoteroPane().openNoteWindow(note.id);
