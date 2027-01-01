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

// 1043 covers Touhou as a series. Individual works start at TH06 (9060).
// The manager reserves 9999 for Other. Circle names never use translated labels.
function makeCircleCredit(song) {
  const id = numericCatalogueId(song.work?.id);
  const isTouhou = id === 1043n || (id >= 9060n && id < 9999n);
  if (!isTouhou) return null;
  const name = song.artist?.trim();
  if (!name) return null;
  const circle = document.createElement("span");
  circle.className = "lyric-circle";
  circle.translate = false;
  circle.textContent = name;
  return circle;
}

// Run after the manager-generated catalog.js adds the work and character links.
// Keep this outside the generated file so future exports preserve the credits.
document.addEventListener("DOMContentLoaded", () => {
  const list = document.getElementById("songs");
  if (list) {
    const songs = new Map(lyricCatalog.map(song => [song.id, song]));
    for (const row of list.children) {
      const link = row.querySelector("h2 a");
      if (!link) continue;
      const song = songs.get(new URL(link.href).searchParams.get("id"));
      const circle = song && makeCircleCredit(song);
      if (circle) row.querySelector(".lyric-credits")?.prepend(circle, " · ");
    }
    return;
  }

  const title = document.getElementById("song-title");
  const id = new URLSearchParams(location.search).get("id");
  const song = lyricCatalog.find(entry => entry.id === id);
  const circle = song && makeCircleCredit(song);
  if (!title || !circle) return;

  const heading = document.createElement("div");
  heading.className = "song-heading";
  title.before(heading);
  heading.append(title, circle);
});
