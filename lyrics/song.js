const songId = new URLSearchParams(location.search).get("id");
const song = lyricCatalog.find(entry => entry.id === songId);
const songTitle = document.getElementById("song-title");
const statusMessage = document.getElementById("status");
const reader = document.getElementById("reader");
const lines = document.getElementById("lines");

const lightTheme = document.getElementById("reader-light-theme");
lightTheme.checked = document.documentElement.dataset.readerTheme === "light";
lightTheme.addEventListener("change", () => {
  const theme = lightTheme.checked ? "light" : "dark";
  document.documentElement.dataset.readerTheme = theme;
  try {
    localStorage.setItem("frscn.lyrics.readerTheme", theme);
  } catch {
    // Keep the current choice for this page even without local storage.
  }
});

function makeLine(segments) {
  const line = document.createElement("p");
  for (const segment of segments) {
    if (typeof segment === "string") {
      line.append(segment);
    } else {
      const ruby = document.createElement("ruby");
      const reading = document.createElement("rt");
      reading.textContent = segment.reading;
      ruby.append(segment.text, reading);
      line.append(ruby);
    }
  }
  return line;
}

function addCredits(heading, key, entities) {
  if (!entities.length) return;
  const credits = document.getElementById("song-credits");
  const term = document.createElement("dt");
  const svgNS = "http://www.w3.org/2000/svg";
  const icon = document.createElementNS(svgNS, "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("width", "18");
  icon.setAttribute("height", "18");
  icon.setAttribute("role", "img");
  icon.setAttribute("aria-label", heading);
  icon.style.verticalAlign = "middle";

  const shape = document.createElementNS(svgNS, "path");
  shape.setAttribute("d", key === "work"
    ? "M12 3 2 8l10 5 10-5-10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"
    : "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2");
  shape.setAttribute("fill", "none");
  shape.setAttribute("stroke", "currentColor");
  shape.setAttribute("stroke-width", "1.7");
  shape.setAttribute("stroke-linecap", "round");
  shape.setAttribute("stroke-linejoin", "round");
  icon.append(shape);
  term.append(icon);
  const names = document.createElement("dd");
  entities.forEach((entity, index) => {
    const link = document.createElement("a");
    const labels = entity.labels || {};
    link.textContent = labels.en || labels.jp || labels.cn || labels.fr || "#" + entity.id;
    link.href = "index.html?" + new URLSearchParams({[key]: entity.id});
    if (index) names.append(", ");
    names.append(link);
  });
  credits.append(term, names);
  credits.hidden = false;
}

function languageTag(value) {
  const parts = (value || "").trim().replace(/_/g, "-").split("-");
  const base = parts[0].toLowerCase();
  parts[0] = base === "jp" ? "ja" : base === "cn" ? "zh" : base;
  return parts.join("-");
}

const readerLabels = {
  en: { furigana: "Furigana", pinyin: "Pinyin", coverBy: singer => `Cover by ${singer}` },
  zh: { furigana: "振假名", pinyin: "拼音", coverBy: singer => `由${singer}翻唱` },
  ja: { furigana: "ふりがな", pinyin: "ピンイン", coverBy: singer => `${singer}によるカバー` },
  fr: { furigana: "Furigana", pinyin: "Pinyin", coverBy: singer => `Reprise par ${singer}` }
};

function startReader(versions) {
  const languages = document.getElementById("languages");
  const buttons = Array.from(languages.querySelectorAll("button[data-language]"));
  const picker = document.getElementById("versions");
  const furigana = document.getElementById("furigana");
  const annotationControl = document.getElementById("furigana-control");
  const annotationLabel = document.getElementById("annotation-label");
  const coverCredit = document.createElement("p");
  coverCredit.id = "credit";
  let currentSinger;
  let uiLanguage = document.documentElement.lang;

  function updateReaderLabels(locale = uiLanguage) {
    uiLanguage = locale;
    const language = languageTag(locale).split("-")[0];
    const labels = readerLabels[language] || readerLabels.en;
    annotationLabel.textContent = lines.lang.toLowerCase() === "zh-cn" ? labels.pinyin : labels.furigana;
    if (currentSinger) coverCredit.textContent = labels.coverBy(currentSinger);
  }

  document.querySelector(".locale")?.addEventListener("change", event => updateReaderLabels(event.target.value));
  new MutationObserver(() => updateReaderLabels(document.documentElement.lang))
    .observe(document.documentElement, { attributeFilter: ["lang"] });

  const tags = versions.map(version => languageTag(version.lang));
  const groups = new Map();
  const remembered = new Map();
  tags.forEach((tag, index) => {
    const language = tag.split("-")[0];
    if (!groups.has(language)) groups.set(language, []);
    groups.get(language).push(index);
  });
  // Keep older catalogues with additional vocal languages navigable.
  for (const language of groups.keys()) {
    if (buttons.some(button => button.dataset.language === language)) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "reader-language";
    button.dataset.language = language;
    button.textContent = language.toUpperCase() || "Other";
    languages.append(button);
    buttons.push(button);
  }

  function showVersion(index) {
    const version = versions[index];
    const language = tags[index].split("-")[0];
    remembered.set(language, index);
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.language === language));
    }
    const choices = groups.get(language);
    const labels = choices.map((i, position) => versions[i].label?.trim() || `Version ${position + 1}`);
    const options = choices.map((i, position) => {
      const label = labels[position];
      const duplicate = labels.indexOf(label) !== labels.lastIndexOf(label);
      return new Option(duplicate ? `${label} (${position + 1})` : label, String(i));
    });
    picker.replaceChildren(...options);
    picker.value = String(index);
    document.getElementById("versions-control").hidden = choices.length <= 1;

    lines.lang = tags[index];
    lines.replaceChildren(...version.lines.map(makeLine));

    currentSinger = version.singer?.trim();
    if (currentSinger) {
      lines.after(coverCredit);
    } else {
      coverCredit.remove();
    }

    annotationControl.hidden = !lines.querySelector("ruby rt");
    updateReaderLabels();
  }

  for (const button of buttons) {
    const language = button.dataset.language;
    button.disabled = !groups.has(language);
    if (!button.disabled) {
      button.addEventListener("click", () => showVersion(remembered.get(language) ?? groups.get(language)[0]));
    }
  }
  picker.addEventListener("change", () => showVersion(Number(picker.value)));
  furigana.addEventListener("change", () => lines.classList.toggle("hide-furigana", !furigana.checked));
  lines.classList.toggle("hide-furigana", !furigana.checked);
  statusMessage.hidden = true;
  reader.hidden = false;
  showVersion(0);
}

if (song) {
  document.title = song.title + " · Lyrics · FrSCN";
  songTitle.textContent = song.title;
  if (song.work) addCredits("Work or collection", "work", [song.work]);
  const characters = song.characters || [];
  addCredits(characters.length > 1 ? "Characters" : "Character", "character", characters);
  if (song.versions.length) {
    startReader(song.versions);
  } else {
    statusMessage.textContent = "No lyrics have been added to this song yet.";
  }
} else {
  songTitle.textContent = "Song not found";
  statusMessage.textContent = "Return to the collection to choose a song.";
}
