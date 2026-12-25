const DATA_URL = new URL("./book.json", location.href).href;
const bookDataUrl = DATA_URL;
const POSITION_KEY = "parallel-reader:las-lagrimas:position:v1";
const PAGE_SIZE = 2048;
const SCROLL_JUMP_WINDOW_MS = 1800;

const reader = document.getElementById("reader");
const contents = document.getElementById("contents");
const contentsPanel = document.getElementById("contents-panel");
const backButton = document.getElementById("back-button");
const fullscreenButton = document.getElementById("fullscreen-button");
const autoScrollButton = document.getElementById("auto-scroll-button");
const autoScrollIconPath = document.getElementById("auto-scroll-icon-path");
const autoScrollSpeedInput = document.getElementById("auto-scroll-speed");
const autoScrollSpeedValue = document.getElementById("auto-scroll-speed-value");
const themeModeSelect = document.getElementById("theme-mode");
const softContrastCheckbox = document.getElementById("soft-contrast");
const fontSizeInput = document.getElementById("reader-font-size");
const fontSizeValue = document.getElementById("font-size-value");
const fontFamilySelect = document.getElementById("reader-font-family");
const pageMarginInput = document.getElementById("reader-margin");
const pageMarginValue = document.getElementById("reader-margin-value");
const columnGapInput = document.getElementById("column-gap");
const columnGapValue = document.getElementById("column-gap-value");
const justifyTextCheckbox = document.getElementById("justify-text");
const resetReaderSizesButton = document.getElementById("reset-reader-sizes");
const hideStatisticsCheckbox = document.getElementById("hide-statistics");
const hideFullscreenControlsCheckbox = document.getElementById("hide-fullscreen-controls");
const THEME_MODE_KEY = "parallel-reader:theme-mode:v1";
const SOFT_CONTRAST_KEY = "parallel-reader:soft-contrast:v1";
const FONT_SIZE_KEY = "parallel-reader:font-size:v1";
const FONT_FAMILY_KEY = "parallel-reader:font-family:v1";
const PAGE_MARGIN_KEY = "parallel-reader:page-margin:v1";
const COLUMN_GAP_KEY = "parallel-reader:column-gap:v1";
const JUSTIFY_TEXT_KEY = "parallel-reader:justify-text:v1";
const AUTO_SCROLL_SPEED_KEY = "parallel-reader:auto-scroll-speed:v1";
const AUTO_SCROLL_DEFAULT_CPM = 1200;
const AUTO_SCROLL_MIN_VISIBLE_CHARS = 80;
const AUTO_SCROLL_MAX_PIXELS_PER_SECOND = 120;
const AUTO_SCROLL_RECALIBRATION_MS = 400;
const FONT_FAMILIES = {
  "sans-serif": "sans-serif",
  serif: "serif",
};
const HIDE_STATISTICS_KEY = "parallel-reader:hide-statistics:v1";
const HIDE_FULLSCREEN_CONTROLS_KEY = "parallel-reader:hide-fullscreen-controls:v1";
const systemDarkMode = window.matchMedia("(prefers-color-scheme: dark)");
let book;
let pageAnchors = [];
let pageRecords = [];
let pageLabels = new Map();
let bookCharCount = 0;
let activePageId = null;
let scrollSuppressed = false;
let saveTimer;
let suppressionTimer;
let historyStack = [];
let scrollGesture = null;
let scrollGestureTimer;
let autoScrollLastCheck = 0;
let autoScrollLastProgressUpdate = 0;
let autoScrollLastPositionSave = 0;
let autoScrollActive = false;
let autoScrollFrame = 0;
let autoScrollLastFrame = 0;
let autoScrollLastCalibration = 0;
let autoScrollPixelRemainder = 0;
let autoScrollPixelsPerSecond = 16;
let spanishReadingElements = [];
let visibleSpanishElements = new Set();
let spanishTextObserver = null;

function saveHistory() {
  backButton.hidden = historyStack.length === 0;
  backButton.disabled = historyStack.length === 0;
}

function readPreference(key, defaultValue = false) {
  try {
    const value = localStorage.getItem(key);
    return value === null ? defaultValue : value === "true";
  } catch { return defaultValue; }
}

function readNumberPreference(key, defaultValue, min, max) {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) && localStorage.getItem(key) !== null ? Math.max(min, Math.min(max, value)) : defaultValue;
  } catch { return defaultValue; }
}

function defaultReaderSizes() {
  const mobile = window.matchMedia("(max-width: 560px)").matches;
  return { fontSize: mobile ? 14 : 16, margin: mobile ? 10 : 16, columnGap: mobile ? 8 : 20 };
}

function updateAutoScrollSpeedLabel() {
  autoScrollSpeedValue.textContent = `${Number(autoScrollSpeedInput.value).toLocaleString("en-US")} chars/min`;
}

function applyReaderTypography() {
  const size = Number(fontSizeInput.value);
  const margin = Number(pageMarginInput.value);
  const columnGap = Number(columnGapInput.value);
  fontSizeValue.textContent = `${size} px`;
  pageMarginValue.textContent = `${margin} px`;
  columnGapValue.textContent = `${columnGap} px`;
  reader.style.setProperty("--reader-font-size", `${size}px`);
  reader.style.setProperty("--reader-margin", `${margin}px`);
  reader.style.setProperty("--reader-column-gap", `${columnGap}px`);
  reader.style.setProperty("--reader-font-family", FONT_FAMILIES[fontFamilySelect.value] || FONT_FAMILIES["sans-serif"]);
}

function applyTheme() {
  const mode = themeModeSelect.value;
  document.documentElement.dataset.theme = mode === "system" ? (systemDarkMode.matches ? "dark" : "light") : mode;
  document.documentElement.dataset.softContrast = String(softContrastCheckbox.checked);
}

function applyPreferences() {
  applyTheme();
  document.body.classList.toggle("hide-statistics", hideStatisticsCheckbox.checked);
  document.body.classList.toggle("hide-fullscreen-controls", hideFullscreenControlsCheckbox.checked);
  reader.classList.toggle("justify-text", justifyTextCheckbox.checked);
}

function updateFullscreenState() {
  const active = Boolean(document.fullscreenElement);
  document.body.classList.toggle("fullscreen-active", active);
  const label = active ? "Exit fullscreen" : "Enter fullscreen";
  fullscreenButton.setAttribute("aria-label", label);
  fullscreenButton.title = label;
}

function initializeControls() {
  let savedTheme = null;
  try { savedTheme = localStorage.getItem(THEME_MODE_KEY); } catch {}
  themeModeSelect.value = ["system", "light", "dark"].includes(savedTheme) ? savedTheme : "system";
  softContrastCheckbox.checked = readPreference(SOFT_CONTRAST_KEY, true);
  const defaults = defaultReaderSizes();
  fontSizeInput.value = readNumberPreference(FONT_SIZE_KEY, defaults.fontSize, 12, 26);
  pageMarginInput.value = readNumberPreference(PAGE_MARGIN_KEY, defaults.margin, 4, 48);
  columnGapInput.value = readNumberPreference(COLUMN_GAP_KEY, defaults.columnGap, 0, 48);
  autoScrollSpeedInput.value = readNumberPreference(AUTO_SCROLL_SPEED_KEY, AUTO_SCROLL_DEFAULT_CPM, 300, 3000);
  updateAutoScrollSpeedLabel();
  justifyTextCheckbox.checked = readPreference(JUSTIFY_TEXT_KEY);
  let savedFontFamily = null;
  try { savedFontFamily = localStorage.getItem(FONT_FAMILY_KEY); } catch {}
  fontFamilySelect.value = Object.hasOwn(FONT_FAMILIES, savedFontFamily) ? savedFontFamily : "sans-serif";
  applyReaderTypography();
  hideStatisticsCheckbox.checked = readPreference(HIDE_STATISTICS_KEY);
  hideFullscreenControlsCheckbox.checked = readPreference(HIDE_FULLSCREEN_CONTROLS_KEY);
  applyPreferences();
  themeModeSelect.addEventListener("change", () => {
    applyTheme();
    try { localStorage.setItem(THEME_MODE_KEY, themeModeSelect.value); } catch {}
  });
  softContrastCheckbox.addEventListener("change", () => {
    applyPreferences();
    try { localStorage.setItem(SOFT_CONTRAST_KEY, String(softContrastCheckbox.checked)); } catch {}
  });
  fontSizeInput.addEventListener("input", () => {
    applyReaderTypography();
    try { localStorage.setItem(FONT_SIZE_KEY, fontSizeInput.value); } catch {}
  });
  fontFamilySelect.addEventListener("change", () => {
    applyReaderTypography();
    try { localStorage.setItem(FONT_FAMILY_KEY, fontFamilySelect.value); } catch {}
  });
  pageMarginInput.addEventListener("input", () => {
    applyReaderTypography();
    try { localStorage.setItem(PAGE_MARGIN_KEY, pageMarginInput.value); } catch {}
  });
  columnGapInput.addEventListener("input", () => {
    applyReaderTypography();
    try { localStorage.setItem(COLUMN_GAP_KEY, columnGapInput.value); } catch {}
  });
  justifyTextCheckbox.addEventListener("change", () => {
    applyPreferences();
    try { localStorage.setItem(JUSTIFY_TEXT_KEY, String(justifyTextCheckbox.checked)); } catch {}
  });
  autoScrollSpeedInput.addEventListener("input", () => {
    updateAutoScrollSpeedLabel();
    try { localStorage.setItem(AUTO_SCROLL_SPEED_KEY, autoScrollSpeedInput.value); } catch {}
  });
  autoScrollButton.addEventListener("click", () => {
    if (autoScrollActive) stopAutoScroll();
    else startAutoScroll();
  });
  window.addEventListener("wheel", interruptAutoScroll, { passive: true });
  window.addEventListener("touchmove", interruptAutoScroll, { passive: true });
  window.addEventListener("keydown", interruptAutoScrollOnKey, true);
  window.addEventListener("pointerdown", interruptAutoScrollOnScrollbar, { passive: true });
  resetReaderSizesButton.addEventListener("click", () => {
    const defaults = defaultReaderSizes();
    fontSizeInput.value = defaults.fontSize;
    pageMarginInput.value = defaults.margin;
    columnGapInput.value = defaults.columnGap;
    applyReaderTypography();
    try {
      localStorage.setItem(FONT_SIZE_KEY, fontSizeInput.value);
      localStorage.setItem(PAGE_MARGIN_KEY, pageMarginInput.value);
      localStorage.setItem(COLUMN_GAP_KEY, columnGapInput.value);
    } catch {}
  });
  hideStatisticsCheckbox.addEventListener("change", () => {
    applyPreferences();
    try { localStorage.setItem(HIDE_STATISTICS_KEY, String(hideStatisticsCheckbox.checked)); } catch {}
  });
  const onSystemThemeChange = () => { if (themeModeSelect.value === "system") applyTheme(); };
  if (systemDarkMode.addEventListener) systemDarkMode.addEventListener("change", onSystemThemeChange);
  else systemDarkMode.addListener(onSystemThemeChange);
  hideFullscreenControlsCheckbox.addEventListener("change", () => {
    applyPreferences();
    try { localStorage.setItem(HIDE_FULLSCREEN_CONTROLS_KEY, String(hideFullscreenControlsCheckbox.checked)); } catch {}
  });
  fullscreenButton.disabled = !document.fullscreenEnabled;
  fullscreenButton.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {}
  });
  document.addEventListener("fullscreenchange", updateFullscreenState);
  updateFullscreenState();
}

function resolveBookAsset(path) {
  return new URL(path, bookDataUrl || location.href).href;
}

function textNode(text) { return document.createTextNode(text); }

function addSentenceAnchors(parent, pageMarks) {
  for (const mark of pageMarks) {
    const anchor = document.createElement("span");
    anchor.className = "page-anchor";
    anchor.id = mark.id;
    anchor.dataset.globalPage = String(mark.global_number);
    anchor.dataset.pageId = mark.id;
    anchor.setAttribute("aria-hidden", "true");
    parent.append(anchor);
    pageAnchors.push(anchor);
  }
}

function createSourceSentence(text, sentenceIndex, pairKey, pageMarks) {
  const span = document.createElement("span");
  span.className = "source-sentence";
  span.dataset.sentenceIndex = String(sentenceIndex);
  span.tabIndex = 0;
  span.setAttribute("role", "button");
  span.setAttribute("aria-label", `Select sentence ${sentenceIndex + 1}`);
  const marks = [...pageMarks].sort((a, b) => a.offset - b.offset);
  let cursor = 0;
  for (const mark of marks) {
    const position = Math.max(cursor, Math.min(text.length, mark.offset));
    if (position > cursor) span.append(textNode(text.slice(cursor, position)));
    addSentenceAnchors(span, [mark]);
    cursor = position;
  }
  if (cursor < text.length) span.append(textNode(text.slice(cursor)));
  span.addEventListener("click", () => highlightSentence(pairKey, sentenceIndex));
  span.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      highlightSentence(pairKey, sentenceIndex);
    }
  });
  return span;
}

let activeTarget = null;
function highlightSentence(pairKey, sentenceIndex) {
  activeTarget?.classList.remove("is-highlighted");
  const target = document.querySelector(`[data-pair-key="${CSS.escape(pairKey)}"][data-sentence-index="${sentenceIndex}"]`);
  if (!target) return;
  target.classList.add("is-highlighted");
  activeTarget = target;
}

function addParagraph(unit, paragraph, paragraphIndex, unitNode) {
  const pairKey = `${unit.id}-p${paragraphIndex + 1}`;
  const row = document.createElement("div");
  row.className = paragraph.quote ? "paragraph-pair quoted" : "paragraph-pair";
  row.id = `para-${pairKey}`;
  const left = document.createElement("div");
  left.className = "source-paragraph";
  left.lang = "es";
  const right = document.createElement("div");
  right.className = "target-paragraph";
  right.lang = "en";

  const marksBySentence = new Map();
  for (const page of unit.pages) {
    const a = page.anchor;
    if (a.paragraph !== paragraphIndex) continue;
    if (!marksBySentence.has(a.sentence)) marksBySentence.set(a.sentence, []);
    marksBySentence.get(a.sentence).push({ id: page.id, global_number: page.global_number, offset: a.offset });
  }

  paragraph.sentences.forEach((sentence, sentenceIndex) => {
    const marks = marksBySentence.get(sentenceIndex) || [];
    left.append(createSourceSentence(sentence, sentenceIndex, pairKey, marks));
    const target = document.createElement("span");
    target.className = "target-sentence";
    target.dataset.pairKey = pairKey;
    target.dataset.sentenceIndex = String(sentenceIndex);
    target.textContent = paragraph.sentences_en?.[sentenceIndex] ?? sentence;
    right.append(target);
    if (sentenceIndex < paragraph.sentences.length - 1) {
      left.append(textNode(" "));
      right.append(textNode(" "));
    }
  });

  if (!paragraph.sentences.length) {
    const marks = marksBySentence.get(0) || [];
    addSentenceAnchors(left, marks);
  }
  row.append(left, right);
  unitNode.append(row);

  for (const imageUrl of paragraph.images || []) {
    const imageRow = document.createElement("div");
    imageRow.className = "image-pair";
    const imageColumn = document.createElement("div");
    imageColumn.className = "source-paragraph";
    const image = document.createElement("img");
    image.className = "book-image";
    image.src = resolveBookAsset(imageUrl);
    image.alt = "";
    image.loading = "lazy";
    imageColumn.append(image);
    const emptyColumn = document.createElement("div");
    emptyColumn.className = "target-paragraph";
    emptyColumn.lang = "es";
    imageRow.append(imageColumn, emptyColumn);
    unitNode.append(imageRow);
  }
}

function createUnit(unit) {
  const section = document.createElement("section");
  section.className = `unit unit-${unit.kind}`;
  section.id = unit.id;
  const heading = document.createElement("h2");
  heading.className = "unit-heading";
  const es = document.createElement("span");
  es.lang = "es";
  es.textContent = unit.title_es;
  const en = document.createElement("span");
  en.lang = "en";
  en.textContent = unit.title_en;
  heading.append(es, en);
  section.append(heading);
  unit.paragraphs.forEach((paragraph, index) => addParagraph(unit, paragraph, index, section));
  return section;
}

function createToc() {
  contentsPanel.replaceChildren();
  pageRecords = [];
  const maxChars = Math.max(1, ...book.units.map((unit) => unit.chars));
  const note = document.createElement("p");
  note.className = "toc-note";
  note.textContent = `Logical pages: ${PAGE_SIZE.toLocaleString("en-US")} characters · ${book.page_count} pages`;
  contentsPanel.append(note);
  let bookStart = 0;

  for (const unit of book.units) {
    const entry = document.createElement("div");
    entry.className = "toc-unit";
    const heading = document.createElement("a");
    heading.className = "toc-heading";
    heading.href = `#${unit.id}`;
    heading.dataset.jump = unit.id;
    const title = document.createElement("span");
    title.lang = "es";
    title.textContent = unit.title_es;
    const counts = document.createElement("span");
    counts.className = "toc-counts";
    counts.textContent = `${unit.pages.length} pages · ${unit.words} words`;
    heading.append(title, counts);
    entry.append(heading);

    const trackRow = document.createElement("div");
    trackRow.className = "page-track-row";
    const track = document.createElement("div");
    track.className = "page-track";
    track.style.width = `${unit.chars / maxChars * 100}%`;
    let unitStart = 0;
    for (const page of unit.pages) {
      const link = document.createElement("a");
      link.className = "page-link";
      link.href = `#${page.id}`;
      link.dataset.jump = page.id;
      link.dataset.pageId = page.id;
      link.setAttribute("aria-label", `${unit.title_es}, page ${page.number}`);
      link.title = `${unit.title_es} · page ${page.number}`;
      link.style.flexBasis = `${page.chars / unit.chars * 100}%`;
      const record = { unit, page, link, bookStart: bookStart + unitStart, unitStart, index: pageRecords.length };
      pageRecords.push(record);
      link.dataset.recordIndex = String(record.index);
      track.append(link);
      unitStart += page.chars;
    }
    trackRow.append(track);
    entry.append(trackRow);
    contentsPanel.append(entry);
    bookStart += unit.chars;
  }
}

function currentAnchor() {
  let current = pageAnchors[0] || null;
  const threshold = 96;
  for (const anchor of pageAnchors) {
    if (anchor.getBoundingClientRect().top <= threshold) current = anchor;
    else break;
  }
  return current;
}

function updateProgress() {
  const anchor = currentAnchor();
  if (!anchor) return;
  const pageId = anchor.dataset.pageId;
  document.querySelectorAll(".page-link.is-current").forEach((node) => node.classList.remove("is-current"));
  const record = pageRecords.find((item) => item.page.id === pageId);
  const link = document.querySelector(`.page-link[data-page-id="${CSS.escape(pageId)}"]`);
  link?.classList.add("is-current");
  activePageId = pageId;
  if (!record) return;

  const index = record.index;
  const startY = anchor.getBoundingClientRect().top + window.scrollY;
  const nextAnchor = pageRecords[index + 1] ? document.getElementById(pageRecords[index + 1].page.id) : null;
  const nextY = nextAnchor ? nextAnchor.getBoundingClientRect().top + window.scrollY : document.documentElement.scrollHeight;
  const readingY = window.scrollY + 96;
  const fraction = Math.max(0, Math.min(1, (readingY - startY) / Math.max(1, nextY - startY)));
  link?.style.setProperty("--progress-position", `${fraction * 100}%`);

  const overall = bookCharCount ? ((record.bookStart + fraction * record.page.chars) / bookCharCount) * 100 : 0;
  const inUnit = record.unit.chars ? ((record.unitStart + fraction * record.page.chars) / record.unit.chars) * 100 : 0;
  document.getElementById("progress-status").textContent =
    `Book ${overall.toFixed(2)}% · Page ${record.page.global_number}/${book.page_count} · ${record.unit.title_es} · Chapter ${inUnit.toFixed(2)}% · Page ${record.page.number}/${record.unit.pages.length}`;
}

function positionPageNumbers() {
  for (const [anchor, label] of pageLabels) {
    label.style.top = `${anchor.getBoundingClientRect().top + window.scrollY}px`;
  }
}

function createPageNumbers() {
  pageLabels = new Map();
  for (const anchor of pageAnchors) {
    const label = document.createElement("span");
    label.className = "page-number";
    label.textContent = anchor.dataset.globalPage;
    label.setAttribute("aria-hidden", "true");
    document.body.append(label);
    pageLabels.set(anchor, label);
  }
  positionPageNumbers();
  if (window.ResizeObserver) new ResizeObserver(() => requestAnimationFrame(positionPageNumbers)).observe(reader);
  window.addEventListener("resize", () => requestAnimationFrame(positionPageNumbers), { passive: true });
}

function storePosition() {
  const anchor = currentAnchor();
  if (!anchor) return;
  const relativeOffset = Math.max(0, -anchor.getBoundingClientRect().top);
  const pageId = anchor.dataset.pageId;
  try {
    localStorage.setItem(POSITION_KEY, JSON.stringify({ pageId, offset: relativeOffset }));
  } catch {}
  if (location.hash !== `#${encodeURIComponent(pageId)}`) history.replaceState(null, "", `#${encodeURIComponent(pageId)}`);
}

function pageRecordForTarget(id) {
  const direct = pageRecords.find((record) => record.page.id === id);
  if (direct) return direct;
  const unit = book.units.find((item) => item.id === id);
  return unit ? pageRecords.find((record) => record.unit.id === id) : null;
}

function pushHistory(pageId) {
  if (!pageId || historyStack.at(-1) === pageId) return;
  historyStack.push(pageId);
  historyStack = historyStack.slice(-100);
  saveHistory();
}

function navigateTo(id, remember = true) {
  const target = document.getElementById(id);
  if (!target) return;
  if (autoScrollActive) stopAutoScroll();
  const currentId = currentAnchor()?.dataset.pageId || activePageId;
  const from = pageRecordForTarget(currentId);
  const to = pageRecordForTarget(id);
  if (remember && from && to && Math.abs(to.index - from.index) > 1) pushHistory(currentId);
  clearTimeout(scrollGestureTimer);
  scrollGesture = null;
  scrollSuppressed = true;
  target.scrollIntoView({ behavior: "smooth", block: "start" });
  contents.open = false;
  history.replaceState(null, "", `#${encodeURIComponent(id)}`);
  scheduleScrollRelease(900);
}

function scheduleScrollRelease(delay = 500) {
  clearTimeout(suppressionTimer);
  suppressionTimer = setTimeout(() => {
    scrollSuppressed = false;
    updateProgress();
    storePosition();
  }, delay);
}

function restorePosition() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(POSITION_KEY) || "null"); } catch { saved = null; }
  const hashId = location.hash ? decodeURIComponent(location.hash.slice(1)) : "";
  const targetId = document.getElementById(hashId) ? hashId : saved?.pageId;
  const target = targetId ? document.getElementById(targetId) : null;
  if (target) {
    scrollSuppressed = true;
    target.scrollIntoView({ block: "start" });
    if (targetId === saved?.pageId && saved?.offset) window.scrollBy(0, saved.offset);
    scheduleScrollRelease(500);
  }
}

function finishScrollGesture() {
  if (!scrollGesture) return;
  const gesture = scrollGesture;
  scrollGesture = null;
  const endId = currentAnchor()?.dataset.pageId;
  const from = pageRecordForTarget(gesture.pageId);
  const to = pageRecordForTarget(endId);
  if (from && to && Math.abs(to.index - from.index) > 1 && performance.now() - gesture.startedAt <= SCROLL_JUMP_WINDOW_MS) {
    pushHistory(gesture.pageId);
  }
}

function observeSpanishReadingText() {
  spanishTextObserver?.disconnect();
  visibleSpanishElements = new Set();
  const selectors = ".source-paragraph, .book-title [lang='es'], .unit-heading [lang='es']";
  spanishReadingElements = [...reader.querySelectorAll(selectors)].map((element) => ({
    element,
    chars: Array.from(element.textContent.trim()).length,
  })).filter((item) => item.chars > 0);
  if (!window.IntersectionObserver) return;
  spanishTextObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) visibleSpanishElements.add(entry.target);
      else visibleSpanishElements.delete(entry.target);
    }
  });
  for (const item of spanishReadingElements) spanishTextObserver.observe(item.element);
}

function estimateVisibleSpanishChars() {
  const candidates = visibleSpanishElements.size
    ? spanishReadingElements.filter((item) => visibleSpanishElements.has(item.element))
    : spanishReadingElements;
  let count = 0;
  for (const item of candidates) {
    const rect = item.element.getBoundingClientRect();
    if (rect.height <= 0 || rect.bottom <= 0 || rect.top >= window.innerHeight) continue;
    const visibleHeight = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
    count += item.chars * visibleHeight / rect.height;
  }
  return count;
}

function calibrateAutoScrollSpeed() {
  const visibleChars = estimateVisibleSpanishChars();
  if (visibleChars < AUTO_SCROLL_MIN_VISIBLE_CHARS) return;
  const charsPerMinute = Number(autoScrollSpeedInput.value);
  const targetPixelsPerSecond = Math.min(
    AUTO_SCROLL_MAX_PIXELS_PER_SECOND,
    Math.max(1, charsPerMinute * window.innerHeight / (60 * visibleChars)),
  );
  autoScrollPixelsPerSecond = autoScrollLastCalibration
    ? autoScrollPixelsPerSecond * 0.8 + targetPixelsPerSecond * 0.2
    : targetPixelsPerSecond;
  autoScrollLastCalibration = performance.now();
}

function updateAutoScrollButton() {
  const label = autoScrollActive ? "Pause auto-scroll" : "Start auto-scroll";
  autoScrollButton.setAttribute("aria-label", label);
  autoScrollButton.title = label;
  autoScrollButton.setAttribute("aria-pressed", String(autoScrollActive));
  autoScrollIconPath.setAttribute("d", autoScrollActive
    ? "M4 3.5h4.5v13H4zm7.5 0H16v13h-4.5z"
    : "M5 3.5v13l11-6.5z");
}

function startAutoScroll() {
  if (!book || autoScrollActive) return;
  clearTimeout(scrollGestureTimer);
  clearTimeout(suppressionTimer);
  scrollGesture = null;
  scrollSuppressed = false;
  autoScrollActive = true;
  autoScrollPixelRemainder = 0;
  autoScrollLastFrame = 0;
  autoScrollLastCalibration = 0;
  autoScrollLastCheck = 0;
  autoScrollLastProgressUpdate = 0;
  autoScrollLastPositionSave = 0;
  calibrateAutoScrollSpeed();
  updateAutoScrollButton();
  autoScrollFrame = requestAnimationFrame(runAutoScrollFrame);
}

function stopAutoScroll() {
  if (!autoScrollActive) return;
  autoScrollActive = false;
  cancelAnimationFrame(autoScrollFrame);
  autoScrollFrame = 0;
  autoScrollLastFrame = 0;
  updateAutoScrollButton();
  updateProgress();
  storePosition();
}

function runAutoScrollFrame(now) {
  if (!autoScrollActive) return;
  if (!autoScrollLastFrame) autoScrollLastFrame = now;
  const elapsed = Math.min(50, now - autoScrollLastFrame);
  autoScrollLastFrame = now;
  if (now - autoScrollLastCheck >= AUTO_SCROLL_RECALIBRATION_MS) {
    autoScrollLastCheck = now;
    calibrateAutoScrollSpeed();
  }
  const scrollRoot = document.scrollingElement || document.documentElement;
  const baseDelta = autoScrollPixelsPerSecond * elapsed / 1000;
  const requestedDelta = baseDelta + autoScrollPixelRemainder;
  const previousScrollTop = scrollRoot.scrollTop;
  scrollRoot.scrollTop = previousScrollTop + requestedDelta;
  autoScrollPixelRemainder = requestedDelta - (scrollRoot.scrollTop - previousScrollTop);
  const maxScroll = Math.max(0, scrollRoot.scrollHeight - window.innerHeight);
  if (scrollRoot.scrollTop >= maxScroll - 1) {
    stopAutoScroll();
    return;
  }
  autoScrollFrame = requestAnimationFrame(runAutoScrollFrame);
}

function interruptAutoScroll(event) {
  if (!autoScrollActive || (event.target instanceof Element && event.target.closest(".floating-controls"))) return;
  stopAutoScroll();
}

function interruptAutoScrollOnKey(event) {
  if (!autoScrollActive || !["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End"].includes(event.key)) return;
  if (event.target instanceof Element && event.target.closest("input, select, textarea, [contenteditable='true'], .floating-controls")) return;
  stopAutoScroll();
}

function interruptAutoScrollOnScrollbar(event) {
  const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
  if (autoScrollActive && scrollbarWidth > 0 && event.clientX >= document.documentElement.clientWidth) stopAutoScroll();
}

function onScroll() {
  const now = performance.now();
  if (scrollSuppressed && !autoScrollActive) scheduleScrollRelease(450);
  else if (!autoScrollActive) {
    if (!scrollGesture) scrollGesture = { pageId: activePageId || currentAnchor()?.dataset.pageId, startedAt: now };
    clearTimeout(scrollGestureTimer);
    scrollGestureTimer = setTimeout(finishScrollGesture, 400);
  }

  if (autoScrollActive) {
    if (now - autoScrollLastProgressUpdate >= 100) {
      updateProgress();
      autoScrollLastProgressUpdate = now;
    }
    if (now - autoScrollLastPositionSave >= 1000) {
      storePosition();
      autoScrollLastPositionSave = now;
    }
    return;
  }

  updateProgress();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(storePosition, 180);
}

async function start() {
  try {
    const response = await fetch(DATA_URL, { cache: "no-store" });
    if (!response.ok) throw new Error(`Book data request failed (${response.status})`);
    book = await response.json();
    bookCharCount = book.units.reduce((sum, unit) => sum + unit.chars, 0);
    const title = document.createElement("h1");
    title.className = "book-title";
    const titleEs = document.createElement("span"); titleEs.lang = "es"; titleEs.textContent = book.title_es;
    const titleEn = document.createElement("span"); titleEn.lang = "en"; titleEn.textContent = book.title_en;
    reader.replaceChildren(title);
    title.append(titleEs, titleEn);

    if (book.cover) {
      const coverRow = document.createElement("div");
      coverRow.className = "image-pair";
      const left = document.createElement("div"); left.className = "source-paragraph";
      const img = document.createElement("img"); img.src = resolveBookAsset(book.cover); img.alt = ""; img.className = "book-image cover";
      left.append(img);
      const right = document.createElement("div"); right.className = "target-paragraph";
      coverRow.append(left, right); reader.append(coverRow);
    }

    for (const unit of book.units) reader.append(createUnit(unit));
    observeSpanishReadingText();
    autoScrollButton.disabled = false;
    createToc();
    pageAnchors = [...document.querySelectorAll(".page-anchor")];
    createPageNumbers();
    activePageId = pageAnchors[0]?.dataset.pageId || null;
    saveHistory();
    window.addEventListener("scroll", onScroll, { passive: true });
    contentsPanel.addEventListener("click", (event) => {
      const link = event.target.closest("a[data-jump]");
      if (!link) return;
      event.preventDefault();
      navigateTo(link.dataset.jump);
    });
    backButton.addEventListener("click", () => {
      const previous = historyStack.pop();
      saveHistory();
      if (previous) navigateTo(previous, false);
    });
    restorePosition();
    updateProgress();
  } catch (error) {
    reader.innerHTML = "";
    const message = document.createElement("p");
    message.className = "error";
    message.textContent = `Could not load the book: ${error.message}`;
    reader.append(message);
  }
}

initializeControls();
start();
