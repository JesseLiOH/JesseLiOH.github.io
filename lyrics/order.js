function numericCatalogueId(value) {
  const text = String(value ?? "").trim();
  return /^\d+$/.test(text) ? BigInt(text) : Infinity;
}

function compareCatalogueIds(left, right) {
  const a = numericCatalogueId(left);
  const b = numericCatalogueId(right);
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

// Sort once so the index, filters, and song reader see the same order.
for (const song of lyricCatalog) {
  song.characters?.sort((a, b) => compareCatalogueIds(a.id, b.id));
}

// Older exports lack the manual keys and already list ties in numeric song ID order.
lyricCatalog.sort((a, b) =>
  compareCatalogueIds(a.work?.id, b.work?.id) ||
  (a.sort1 ?? 0) - (b.sort1 ?? 0) ||
  (a.sort2 ?? 0) - (b.sort2 ?? 0) ||
  (a.sort3 ?? 0) - (b.sort3 ?? 0) ||
  compareCatalogueIds(a.songId, b.songId)
);
