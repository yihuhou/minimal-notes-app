(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MinimalNotesLocal = factory();
})(typeof window === "object" ? window : globalThis, function () {
  "use strict";

  // Apply only changes since this tab's last read. In v4, a missing hot record
  // can mean archival, not deletion. Never reinsert an unchanged stale copy.
  function reconcile(base, page, disk, merge) {
    const byId = rows => new Map(rows.map(row => [row.id, row]));
    const old = byId(base.records), local = byId(page.records), other = byId(disk.records);
    const gone = new Map(base.deletedRecords.map(entry => [entry.recordId, entry.deletedAt]));
    const removed = new Map([...disk.deletedRecords, ...page.deletedRecords]
      .filter(entry => !gone.has(entry.recordId) || entry.deletedAt > gone.get(entry.recordId))
      .map(entry => [entry.recordId, entry]));
    const changed = (record, before) => JSON.stringify(record) !== JSON.stringify(before);
    const copies = new Set();
    const merged = merge(page, disk);
    const retained = [];
    for (const id of new Set([...local.keys(), ...other.keys()])) {
      const before = old.get(id), a = local.get(id), b = other.get(id);
      if (removed.has(id)) {
        // Preserve a conflicting *new edit* outside the record stream. A purge
        // must never recover the removed original into the user's records.
        const original = before || removed.get(id).record;
        for (const edit of [a, b]) {
          if (!edit) continue;
          const edited = original ? edit.text !== original.text
            : edit.history?.some(entry => entry.action === "edited" && entry.text === edit.text);
          if (edited) copies.add(edit.text);
        }
      } else if (a && b && a.text !== b.text && a.text !== before?.text && b.text !== before?.text) {
        const winner = merged.records.find(item => item.id === id);
        if (winner) copies.add(winner.text === a.text ? b.text : a.text);
      }
    }
    for (const record of merged.records) {
      const id = record.id;
      if (removed.has(id)) continue;
      if (old.has(id) && (!local.has(id) || !other.has(id))
          && !changed(local.get(id) || other.get(id), old.get(id))) continue;
      retained.push(record);
    }
    return { payload: { ...merged, records: retained }, copies: Array.from(copies) };
  }

  function create({ key, baseline, storage, parse, merge, encode, apply, keepCopies, makeId }) {
    // Local-only ancestry distinguishes ordinary notifications from two tabs
    // writing against the same parent before either sees the other's event.
    let previous;
    const unpack = raw => raw ? parse(raw) : { records: [], deletedRecords: [] };
    const head = raw => raw && JSON.parse(raw).localCommit || null;
    let revision = null;
    try { revision = head(baseline); } catch (error) { /* The regular reader reports damaged JSON. */ }

    function write(payload, parent, current) {
      let next = payload;
      let merged = false;
      if (current !== parent) {
        if (!current) throw new Error("Local records were cleared in another tab");
        const result = reconcile(unpack(parent), parse(JSON.stringify(payload)), unpack(current), merge);
        if (result.copies.length) keepCopies(result.copies);
        next = encode(result.payload);
        merged = true;
      }
      const id = makeId();
      const raw = JSON.stringify({ ...next, localCommit: id, localParent: current === baseline ? revision : head(current) });
      storage.setItem(key, raw);
      previous = current;
      baseline = raw;
      revision = id;
      if (merged) apply(next);
      return next;
    }

    function sibling(incoming) {
      return revision && previous !== undefined && incoming?.localCommit && incoming.localParent !== revision
        && incoming.localParent === head(previous);
    }

    function save(payload) {
      const current = storage.getItem(key);
      const concurrent = current && current !== baseline && sibling(JSON.parse(current));
      return write(payload, concurrent ? previous : baseline, current);
    }

    function refresh() {
      const current = storage.getItem(key);
      if (!current || current === baseline) return;
      const incoming = JSON.parse(current);
      if (sibling(incoming)) {
        // A simultaneous sibling write slipped between the read and setItem.
        // Recheck under the origin lock, merging from the actual common parent.
        write(unpack(baseline), previous, current);
        return;
      }
      const payload = parse(current);
      apply(payload);
      previous = undefined;
      baseline = current;
      revision = incoming.localCommit || null;
    }
    return { save, refresh, get baseline() { return baseline; } };
  }
  return { create, reconcile };
});
