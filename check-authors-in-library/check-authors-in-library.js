/*
 * Check authors in my library
 * ---------------------------
 * Right-click a paper in Zotero -> "Check authors in my library".
 * For every author of that paper it shows:
 *   ✓ Name (n)  + the titles of the other items in your library by that author
 *   ✗ Name      if the paper is the only item you have by that author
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

const lines = [];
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
  const name = `${cr.firstName || ""} ${last}`.trim();
  if (!ids || !ids.length) { lines.push(`✗ ${name}`); continue; }
  const found = (await Zotero.Items.getAsync(ids)).filter(it => it.isRegularItem());
  if (!found.length) { lines.push(`✗ ${name}`); continue; }
  lines.push(`✓ ${name} (${found.length})\n` +
    found.map(it => "    – " + it.getField("title")).join("\n"));
}

Zotero.getMainWindow().alert(lines.join("\n") || "No authors found on this item.");
