const DATA_URL = new URL("./book.json", location.href).href;
const ENCRYPTED_DATA_URL = new URL("./book.json.enc", location.href).href;
const BUILTIN_BOOK_ID = "las-lagrimas";
const ACTIVE_BOOK_KEY = "parallel-reader:active-book:v1";
const LIBRARY_DB_NAME = "parallel-reader-library";
const LIBRARY_DB_VERSION = 1;
const LIBRARY_BOOKS_STORE = "books";
let bookDataUrl = DATA_URL;
let activeBookId = BUILTIN_BOOK_ID;
let libraryDatabasePromise = null;
const POSITION_KEY = "parallel-reader:las-lagrimas:position:v1";
const ACCESS_KEY_KEY = "parallel-reader:las-lagrimas:access-key:v1";
const HIGHLIGHTS_KEY = "parallel-reader:las-lagrimas:highlights:v1";
const ENGLISH_HIGHLIGHTS_KEY = "parallel-reader:las-lagrimas:english-highlights:v1";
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
const highlightToolbar = document.getElementById("highlight-toolbar");
const highlightSelectionButton = document.getElementById("highlight-selection-button");
const highlightEditControls = document.getElementById("highlight-edit-controls");
const highlightCommentButton = document.getElementById("highlight-comment-button");
const commentDialog = document.getElementById("comment-dialog");
const commentText = document.getElementById("comment-text");
const commentSaveButton = document.getElementById("comment-save-button");
const unlockDialog = document.getElementById("unlock-dialog");
const unlockForm = document.getElementById("unlock-form");
const unlockKey = document.getElementById("unlock-key");
const unlockError = document.getElementById("unlock-error");
const translationPanel = document.getElementById("translation-panel");
const translationText = document.getElementById("translation-text");
const readingLayoutSelect = document.getElementById("reading-layout");
const clearSavedKeyButton = document.getElementById("clear-saved-key-button");
const clearKeyDialog = document.getElementById("clear-key-dialog");
const clearSavedKeyConfirmButton = document.getElementById("clear-saved-key-confirm");
const highlightsDetails = document.getElementById("highlights");
const highlightsPanel = document.getElementById("highlights-panel");
const libraryButton = document.getElementById("library-button");
const libraryDialog = document.getElementById("library-dialog");
const libraryCloseButton = document.getElementById("library-close-button");
const libraryList = document.getElementById("library-list");
const libraryStatus = document.getElementById("library-status");
const bookFileInput = document.getElementById("book-file-input");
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
const READING_LAYOUT_KEY = "parallel-reader:reading-layout:v1";
const TRANSLATION_PANEL_Y_KEY = "parallel-reader:translation-panel-y:v3";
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
const singleColumnMedia = window.matchMedia("(max-width: 700px)");
let book;
let encryptedBookEnvelope = null;
let originalUnlocked = false;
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
let savedHighlights = [];
let pendingHighlight = null;
let activeHighlightId = null;
let editingCommentId = null;
let selectionUpdateTimer = 0;
let highlightButtonPressed = false;
let translationDrag = null;
let translationTapCloseTimer = 0;
let suppressTranslationClick = false;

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

function openLibraryDatabase() {
  if (!window.indexedDB) return Promise.reject(new Error("This browser does not support IndexedDB."));
  if (!libraryDatabasePromise) {
    libraryDatabasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(LIBRARY_DB_NAME, LIBRARY_DB_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(LIBRARY_BOOKS_STORE)) {
          request.result.createObjectStore(LIBRARY_BOOKS_STORE, { keyPath: "id" });
        }
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error || new Error("Could not open the local book library."));
    }).catch((error) => {
      libraryDatabasePromise = null;
      throw error;
    });
  }
  return libraryDatabasePromise;
}

async function getStoredBook(id) {
  const db = await openLibraryDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(LIBRARY_BOOKS_STORE, "readonly").objectStore(LIBRARY_BOOKS_STORE).get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error("Could not read the local book library."));
  });
}

async function listStoredBooks() {
  const db = await openLibraryDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(LIBRARY_BOOKS_STORE, "readonly").objectStore(LIBRARY_BOOKS_STORE).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error || new Error("Could not read the local book library."));
  });
}

async function putStoredBook(record) {
  const db = await openLibraryDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(LIBRARY_BOOKS_STORE, "readwrite");
    transaction.objectStore(LIBRARY_BOOKS_STORE).put(record);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Could not save this book locally."));
    transaction.onabort = () => reject(transaction.error || new Error("Could not save this book locally."));
  });
}

async function deleteStoredBook(id) {
  const db = await openLibraryDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(LIBRARY_BOOKS_STORE, "readwrite");
    transaction.objectStore(LIBRARY_BOOKS_STORE).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Could not remove this book."));
    transaction.onabort = () => reject(transaction.error || new Error("Could not remove this book."));
  });
}

function validateImportedBook(data) {
  const fail = (message) => { throw new Error(message); };
  if (!data || typeof data !== "object" || Array.isArray(data)) fail("The JSON root must be a book object.");
  if (typeof data.title_es !== "string" || !data.title_es.trim() || typeof data.title_en !== "string" || !data.title_en.trim()) {
    fail("The book must include title_es and title_en.");
  }
  if (data.page_size !== PAGE_SIZE || !Number.isInteger(data.page_count) || data.page_count < 1) {
    fail(`The book must use the reader's ${PAGE_SIZE.toLocaleString("en-US")}-character page size and include page_count.`);
  }
  if (!Array.isArray(data.units) || !data.units.length) fail("The book must contain at least one unit.");
  const ids = new Set();
  const claimId = (id) => {
    if (typeof id !== "string" || !id.trim() || ids.has(id)) fail("The book contains a missing or duplicate unit/page ID.");
    ids.add(id);
  };
  const isImageData = (value) => typeof value === "string" && value.startsWith("data:image/");
  if (data.cover != null && !isImageData(data.cover)) fail("Imported cover images must be embedded as data:image URLs.");
  let pageCount = 0;
  for (const [unitIndex, unit] of data.units.entries()) {
    if (!unit || typeof unit !== "object") fail(`Unit ${unitIndex + 1} is invalid.`);
    claimId(unit.id);
    if (typeof unit.title_es !== "string" || typeof unit.title_en !== "string") fail(`Unit ${unitIndex + 1} needs Spanish and English titles.`);
    if (typeof unit.kind !== "string" || !Number.isFinite(unit.chars) || unit.chars < 0 || !Number.isFinite(unit.words) || unit.words < 0 ||
        !Array.isArray(unit.paragraphs) || !Array.isArray(unit.pages) || !unit.pages.length) {
      fail(`Unit ${unitIndex + 1} is missing paragraphs, character counts, or pages.`);
    }
    for (const [paragraphIndex, paragraph] of unit.paragraphs.entries()) {
      if (!paragraph || !Array.isArray(paragraph.sentences) || !Array.isArray(paragraph.sentences_en) || paragraph.sentences.length !== paragraph.sentences_en.length) {
        fail(`Paragraph ${paragraphIndex + 1} in unit ${unitIndex + 1} has misaligned sentence arrays.`);
      }
      if (paragraph.sentences.some((sentence) => typeof sentence !== "string" || !sentence.trim())) {
        fail(`Paragraph ${paragraphIndex + 1} in unit ${unitIndex + 1} has an empty source sentence.`);
      }
      if (paragraph.sentences_en.some((sentence) => typeof sentence !== "string")) {
        fail(`Paragraph ${paragraphIndex + 1} in unit ${unitIndex + 1} has an invalid English sentence.`);
      }
      if (!Number.isFinite(paragraph.chars) || paragraph.chars < 0) fail(`Paragraph ${paragraphIndex + 1} in unit ${unitIndex + 1} has an invalid character count.`);
      if (paragraph.images != null && (!Array.isArray(paragraph.images) || paragraph.images.some((image) => !isImageData(image)))) {
        fail(`Paragraph ${paragraphIndex + 1} in unit ${unitIndex + 1} has external image paths; embed images as data:image URLs.`);
      }
    }
    for (const [pageIndex, page] of unit.pages.entries()) {
      if (!page || typeof page !== "object") fail(`Page ${pageIndex + 1} in unit ${unitIndex + 1} is invalid.`);
      claimId(page.id);
      if (!Number.isInteger(page.global_number) || page.global_number < 1 || !Number.isInteger(page.number) || page.number < 1 || !Number.isFinite(page.chars) || page.chars <= 0 || !page.anchor ||
          !Number.isInteger(page.anchor.paragraph) || !Number.isInteger(page.anchor.sentence) || !Number.isFinite(page.anchor.offset)) {
        fail(`Page ${pageIndex + 1} in unit ${unitIndex + 1} has an invalid anchor or page count.`);
      }
      const anchorParagraph = unit.paragraphs[page.anchor.paragraph];
      const anchorSentence = anchorParagraph?.sentences[page.anchor.sentence];
      if (page.anchor.paragraph < 0 || page.anchor.paragraph >= unit.paragraphs.length || page.anchor.sentence < 0 ||
          (anchorParagraph?.sentences.length ? page.anchor.sentence >= anchorParagraph.sentences.length : page.anchor.sentence !== 0) ||
          page.anchor.offset < 0 || (anchorSentence != null && page.anchor.offset > anchorSentence.length)) {
        fail(`Page ${pageIndex + 1} in unit ${unitIndex + 1} points outside its text.`);
      }
      pageCount++;
    }
  }
  if (data.page_count !== pageCount) fail("The book page_count does not match its page records.");
  return data;
}

function importedBookId() {
  const random = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `import-${random}`;
}

function persistActiveBookId(id) {
  try { localStorage.setItem(ACTIVE_BOOK_KEY, id); return true; } catch { return false; }
}

function clearBookHash() {
  history.replaceState(null, "", `${location.pathname}${location.search}`);
}

function switchBook(id) {
  storePosition();
  if (!persistActiveBookId(id)) {
    libraryStatus.textContent = "Could not remember the selected book in this browser.";
    return;
  }
  clearBookHash();
  location.reload();
}

function createLibraryBookRow({ id, title, subtitle, current, removable }) {
  const row = document.createElement("li");
  row.className = "library-book";
  const label = document.createElement("div");
  label.className = "library-book-title";
  label.textContent = title;
  const small = document.createElement("small");
  small.textContent = current ? "Currently open" : subtitle;
  label.append(small);
  const actions = document.createElement("div");
  actions.className = "library-book-actions";
  const open = document.createElement("button");
  open.type = "button";
  open.textContent = current ? "Current" : "Open";
  open.disabled = current;
  open.addEventListener("click", () => switchBook(id));
  actions.append(open);
  if (removable) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Remove";
    remove.addEventListener("click", async () => {
      if (!window.confirm(`Remove “${title}” from this browser?`)) return;
      try {
        if (id === activeBookId) storePosition();
        await deleteStoredBook(id);
        if (id === activeBookId) {
          persistActiveBookId(BUILTIN_BOOK_ID);
          clearBookHash();
          location.reload();
        } else await renderBookLibrary();
      } catch (error) { libraryStatus.textContent = error.message; }
    });
    actions.append(remove);
  }
  row.append(label, actions);
  return row;
}

async function renderBookLibrary() {
  libraryList.replaceChildren();
  libraryStatus.textContent = "";
  libraryList.append(createLibraryBookRow({
    id: BUILTIN_BOOK_ID,
    title: "Las lágrimas de Shiva",
    subtitle: "Built-in book",
    current: activeBookId === BUILTIN_BOOK_ID,
    removable: false,
  }));
  try {
    const records = (await listStoredBooks()).sort((a, b) => b.importedAt - a.importedAt);
    for (const record of records) {
      libraryList.append(createLibraryBookRow({
        id: record.id,
        title: record.title,
        subtitle: "Stored in this browser",
        current: record.id === activeBookId,
        removable: true,
      }));
    }
  } catch (error) {
    libraryStatus.textContent = error.message;
  }
}

async function importBookFile(file) {
  if (!file) return;
  libraryStatus.textContent = "Reading and validating JSON…";
  try {
    const data = validateImportedBook(JSON.parse(await file.text()));
    const id = importedBookId();
    await putStoredBook({
      id,
      title: data.title_en || data.title_es,
      importedAt: Date.now(),
      data,
    });
    if (!persistActiveBookId(id)) throw new Error("Book saved, but this browser could not remember the selection.");
    clearBookHash();
    location.reload();
  } catch (error) {
    libraryStatus.textContent = error instanceof SyntaxError ? "This file is not valid JSON." : error.message;
  } finally {
    bookFileInput.value = "";
  }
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
  const family = FONT_FAMILIES[fontFamilySelect.value] || FONT_FAMILIES["sans-serif"];
  document.documentElement.style.setProperty("--reader-font-size", `${size}px`);
  document.documentElement.style.setProperty("--reader-font-family", family);
  reader.style.setProperty("--reader-font-size", `${size}px`);
  reader.style.setProperty("--reader-margin", `${margin}px`);
  reader.style.setProperty("--reader-column-gap", `${columnGap}px`);
  reader.style.setProperty("--reader-font-family", family);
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

function isSingleColumn() {
  return reader.classList.contains("single-column");
}

function stopTranslationPanelTracking() {
  window.removeEventListener("pointermove", moveTranslationPanel);
  window.removeEventListener("pointerup", finishTranslationPanelPointer);
  window.removeEventListener("pointercancel", cancelTranslationPanelPointer);
  translationDrag = null;
}

function hideTranslationPanel() {
  stopTranslationPanelTracking();
  clearTimeout(translationTapCloseTimer);
  translationTapCloseTimer = 0;
  translationPanel.hidden = true;
  translationText.textContent = "";
}

function clampTranslationPanelY(centerY) {
  const viewportHeight = Math.max(1, window.innerHeight);
  const halfHeight = translationPanel.getBoundingClientRect().height / 2;
  const margin = 10;
  const minY = Math.min(viewportHeight / 2, halfHeight + margin);
  const maxY = Math.max(viewportHeight / 2, viewportHeight - halfHeight - margin);
  return Math.max(minY, Math.min(maxY, centerY));
}

function setTranslationPanelY(centerY) {
  const y = clampTranslationPanelY(centerY);
  const halfHeight = translationPanel.getBoundingClientRect().height / 2;
  translationPanel.style.top = "auto";
  translationPanel.style.bottom = `${Math.max(0, window.innerHeight - y - halfHeight)}px`;
  translationPanel.style.transform = "translateX(-50%)";
  return y;
}

function restoreTranslationPanelPosition() {
  let ratio = 0.5;
  try {
    const value = localStorage.getItem(TRANSLATION_PANEL_Y_KEY);
    const stored = Number(value);
    if (value !== null && Number.isFinite(stored) && stored >= 0 && stored <= 1) ratio = stored;
  } catch {}
  const viewportHeight = Math.max(1, window.innerHeight);
  const y = setTranslationPanelY((1 - ratio) * viewportHeight);
  try { localStorage.setItem(TRANSLATION_PANEL_Y_KEY, String(1 - y / viewportHeight)); } catch {}
}

function saveTranslationPanelPosition() {
  const rect = translationPanel.getBoundingClientRect();
  const ratio = 1 - (rect.top + rect.height / 2) / Math.max(1, window.innerHeight);
  try { localStorage.setItem(TRANSLATION_PANEL_Y_KEY, String(ratio)); } catch {}
}

function startTranslationPanelDrag(event) {
  if (event.button !== 0 || translationPanel.hidden) return;
  suppressTranslationClick = false;
  const rect = translationPanel.getBoundingClientRect();
  translationDrag = { pointerId: event.pointerId, startY: event.clientY, centerY: rect.top + rect.height / 2, moved: false };
  window.addEventListener("pointermove", moveTranslationPanel, { passive: false });
  window.addEventListener("pointerup", finishTranslationPanelPointer);
  window.addEventListener("pointercancel", cancelTranslationPanelPointer);
}

function moveTranslationPanel(event) {
  if (!translationDrag || event.pointerId !== translationDrag.pointerId) return;
  const delta = event.clientY - translationDrag.startY;
  if (!translationDrag.moved && Math.abs(delta) < 20) return;
  translationDrag.moved = true;
  setTranslationPanelY(translationDrag.centerY + delta);
  event.preventDefault();
}

function finishTranslationPanelPointer(event, canceled = false) {
  if (!translationDrag || event.pointerId !== translationDrag.pointerId) return;
  const moved = translationDrag.moved;
  stopTranslationPanelTracking();
  if (moved) {
    saveTranslationPanelPosition();
    suppressTranslationClick = true;
    setTimeout(() => { suppressTranslationClick = false; }, 350);
  } else if (!canceled) {
    clearTimeout(translationTapCloseTimer);
    translationTapCloseTimer = setTimeout(() => {
      translationTapCloseTimer = 0;
      if (!translationPanel.hidden) hideTranslationPanel();
    }, 500);
  }
}

function cancelTranslationPanelPointer(event) {
  finishTranslationPanelPointer(event, true);
}

function updateSourceSentenceInteractions() {
  for (const sentence of reader.querySelectorAll(".source-sentence")) {
    sentence.classList.add("is-interactive");
    sentence.setAttribute("role", "button");
    sentence.tabIndex = 0;
    const mode = isSingleColumn() ? "Show translation for" : "Select";
    sentence.setAttribute("aria-label", `${mode} sentence ${Number(sentence.dataset.sentenceIndex) + 1}`);
  }
}

function applyReadingLayout() {
  const oneColumn = readingLayoutSelect.value === "one" ||
    (readingLayoutSelect.value === "auto" && singleColumnMedia.matches);
  reader.classList.toggle("single-column", oneColumn);
  updateSourceSentenceInteractions();
  if (!oneColumn) hideTranslationPanel();
  if (book) {
    for (const row of reader.querySelectorAll(".image-pair")) {
      const image = row.querySelector(".book-image");
      const column = row.querySelector(originalUnlocked || oneColumn ? ".source-paragraph" : ".target-paragraph");
      if (image && column && image.parentElement !== column) column.append(image);
    }
    observeSpanishReadingText();
    requestAnimationFrame(() => {
      positionPageNumbers();
      updateProgress();
    });
  }
}

function updateFullscreenState() {
  const active = Boolean(document.fullscreenElement);
  document.body.classList.toggle("fullscreen-active", active);
  const label = active ? "Exit fullscreen" : "Enter fullscreen";
  fullscreenButton.setAttribute("aria-label", label);
  fullscreenButton.title = label;
}

function initializeControls() {
  libraryButton.addEventListener("click", async () => {
    await renderBookLibrary();
    libraryDialog.showModal();
  });
  libraryCloseButton.addEventListener("click", () => libraryDialog.close());
  bookFileInput.addEventListener("change", () => importBookFile(bookFileInput.files?.[0]));
  let savedTheme = null;
  try { savedTheme = localStorage.getItem(THEME_MODE_KEY); } catch {}
  themeModeSelect.value = ["system", "light", "dark"].includes(savedTheme) ? savedTheme : "system";
  softContrastCheckbox.checked = readPreference(SOFT_CONTRAST_KEY, true);
  const savedLayout = (() => { try { return localStorage.getItem(READING_LAYOUT_KEY); } catch { return null; } })();
  readingLayoutSelect.value = ["auto", "two", "one"].includes(savedLayout) ? savedLayout : "auto";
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
  applyReadingLayout();
  readingLayoutSelect.addEventListener("change", () => {
    try { localStorage.setItem(READING_LAYOUT_KEY, readingLayoutSelect.value); } catch {}
    applyReadingLayout();
  });
  const onViewportLayoutChange = () => { if (readingLayoutSelect.value === "auto") applyReadingLayout(); };
  if (singleColumnMedia.addEventListener) singleColumnMedia.addEventListener("change", onViewportLayoutChange);
  else singleColumnMedia.addListener(onViewportLayoutChange);
  translationPanel.addEventListener("pointerdown", startTranslationPanelDrag);
  translationPanel.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    clearTimeout(translationTapCloseTimer);
    translationTapCloseTimer = 0;
    if (suppressTranslationClick) {
      suppressTranslationClick = false;
      return;
    }
    hideTranslationPanel();
  });
  translationPanel.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      hideTranslationPanel();
    }
  });
  window.addEventListener("orientationchange", () => { if (!translationPanel.hidden) restoreTranslationPanelPosition(); });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !translationPanel.hidden && !document.querySelector("dialog[open]")) hideTranslationPanel();
  });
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
  clearSavedKeyButton.addEventListener("click", () => clearKeyDialog.showModal());
  clearSavedKeyConfirmButton.addEventListener("click", () => {
    try { localStorage.removeItem(ACCESS_KEY_KEY); } catch {}
    clearKeyDialog.close();
    location.reload();
  });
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
  const floatingMenus = [contents, highlightsDetails, document.getElementById("settings")];
  const closeMenusOutside = (event) => {
    const path = event.composedPath();
    for (const menu of floatingMenus) {
      if (menu.open && !path.includes(menu) && !menu.contains(event.target)) menu.open = false;
    }
  };
  document.addEventListener("click", closeMenusOutside);
  document.addEventListener("selectionchange", onReaderSelectionChange);
  highlightSelectionButton.addEventListener("mousedown", (event) => event.preventDefault());
  highlightSelectionButton.addEventListener("pointerdown", () => {
    highlightButtonPressed = true;
    setTimeout(() => { highlightButtonPressed = false; }, 1000);
  });
  highlightSelectionButton.addEventListener("click", savePendingHighlight);
  document.getElementById("highlight-start-back").addEventListener("click", () => adjustActiveHighlight("start", -1));
  document.getElementById("highlight-start-forward").addEventListener("click", () => adjustActiveHighlight("start", 1));
  document.getElementById("highlight-end-back").addEventListener("click", () => adjustActiveHighlight("end", -1));
  document.getElementById("highlight-end-forward").addEventListener("click", () => adjustActiveHighlight("end", 1));
  highlightCommentButton.addEventListener("click", openHighlightComment);
  commentSaveButton.addEventListener("click", saveHighlightComment);
  commentDialog.addEventListener("close", () => { editingCommentId = null; });
  document.addEventListener("pointerdown", (event) => {
    if (!activeHighlightId) return;
    if (event.target instanceof Element && event.target.closest(".reader-highlight, .highlight-toolbar, #comment-dialog")) return;
    hideHighlightToolbar();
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

function displayUnitTitle(unit) {
  return originalUnlocked ? (unit.title_es || unit.title_en) : (unit.title_en || unit.title_es);
}

function requestBookKey(message = "", prefill = "") {
  unlockError.textContent = message;
  unlockError.hidden = !message;
  unlockKey.value = prefill;
  return new Promise((resolve) => {
    const onSubmit = (event) => {
      if (event.submitter?.value === "cancel") return;
      event.preventDefault();
      unlockDialog.returnValue = "unlock";
      unlockDialog.close();
    };
    const onClose = () => {
      const passphrase = unlockDialog.returnValue === "unlock" ? unlockKey.value : null;
      unlockForm.removeEventListener("submit", onSubmit);
      unlockKey.value = "";
      resolve(passphrase);
    };
    unlockDialog.returnValue = "cancel";
    unlockForm.addEventListener("submit", onSubmit);
    unlockDialog.addEventListener("close", onClose, { once: true });
    unlockDialog.showModal();
    unlockKey.focus();
  });
}

function decodeBase64(value) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

async function decryptBookEnvelope(envelope, passphrase) {
  if (!globalThis.crypto?.subtle) throw new Error("Decryption requires HTTPS.");
  if (envelope.version !== 1 || envelope.kdf !== "PBKDF2-SHA-256") throw new Error("Unsupported encrypted book format.");
  const salt = decodeBase64(envelope.salt);
  const iv = decodeBase64(envelope.iv);
  const ciphertext = decodeBase64(envelope.ciphertext);
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: envelope.iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv, tagLength: 128 }, key, ciphertext);
  return JSON.parse(new TextDecoder().decode(plaintext));
}

function mergeOriginalBook(originalBook) {
  if (!Array.isArray(originalBook.units) || !originalBook.title_es) throw new Error("Book data mismatch.");
  book = originalBook;
  originalUnlocked = true;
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
  span.dataset.pairKey = pairKey;
  const marks = [...pageMarks].sort((a, b) => a.offset - b.offset);
  let cursor = 0;
  for (const mark of marks) {
    const position = Math.max(cursor, Math.min(text.length, mark.offset));
    if (position > cursor) span.append(textNode(text.slice(cursor, position)));
    addSentenceAnchors(span, [mark]);
    cursor = position;
  }
  if (cursor < text.length) span.append(textNode(text.slice(cursor)));
  const activate = () => {
    if (isSingleColumn()) {
      showSentenceTranslation(span);
      return;
    }
    highlightSentence(pairKey, sentenceIndex);
  };
  span.addEventListener("click", activate);
  span.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activate();
    }
  });
  return span;
}

let activeTarget = null;
function highlightSentence(pairKey, sentenceIndex) {
  activeTarget?.classList.remove("is-highlighted");
  const target = document.querySelector(`.target-sentence[data-pair-key="${CSS.escape(pairKey)}"][data-sentence-index="${sentenceIndex}"]`);
  if (!target) return;
  target.classList.add("is-highlighted");
  activeTarget = target;
}

function showSentenceTranslation(sourceSentence) {
  const row = sourceSentence.closest(".paragraph-pair");
  const target = row?.querySelector(`.target-sentence[data-sentence-index="${sourceSentence.dataset.sentenceIndex}"]`);
  translationText.textContent = target?.textContent.trim() || "Not available yet.";
  translationPanel.hidden = false;
  restoreTranslationPanelPosition();
}

function addParagraph(unit, paragraph, paragraphIndex, unitNode, unitOffset) {
  const pairKey = `${unit.id}-p${paragraphIndex + 1}`;
  const row = document.createElement("div");
  row.className = paragraph.quote ? "paragraph-pair quoted" : "paragraph-pair";
  row.id = `para-${pairKey}`;
  const left = document.createElement("div");
  left.className = "source-paragraph";
  left.lang = originalUnlocked ? "es" : "en";
  left.dataset.unitId = unit.id;
  left.dataset.unitOffset = String(unitOffset);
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
    const englishSentence = paragraph.sentences_en?.[sentenceIndex] ?? "";
    if (!originalUnlocked) addSentenceAnchors(left, marks);
    left.append(createSourceSentence(originalUnlocked ? sentence : englishSentence, sentenceIndex, pairKey, originalUnlocked ? marks : []));
    const target = document.createElement("span");
    target.className = "target-sentence";
    target.dataset.pairKey = pairKey;
    target.dataset.sentenceIndex = String(sentenceIndex);
    target.append(textNode(originalUnlocked ? (paragraph.sentences_en?.[sentenceIndex] ?? sentence) : englishSentence));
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
    const sourceColumn = document.createElement("div");
    sourceColumn.className = "source-paragraph";
    const targetColumn = document.createElement("div");
    targetColumn.className = "target-paragraph";
    const image = document.createElement("img");
    image.className = "book-image";
    image.src = resolveBookAsset(imageUrl);
    image.alt = "";
    image.loading = "lazy";
    (originalUnlocked || isSingleColumn() ? sourceColumn : targetColumn).append(image);
    imageRow.append(sourceColumn, targetColumn);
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
  es.lang = originalUnlocked ? "es" : "en";
  es.textContent = originalUnlocked ? unit.title_es : (unit.title_en || unit.title_es);
  const en = document.createElement("span");
  en.lang = "en";
  en.textContent = unit.title_en || unit.title_es;
  en.textContent = unit.title_en || unit.title_es;
  heading.append(es, en);
  section.append(heading);
  const hasEnglishTranslation = unit.paragraphs.some((paragraph) => paragraph.sentences_en?.some((sentence) => sentence.trim()));
  if (!originalUnlocked && !hasEnglishTranslation) {
    const notice = document.createElement("p");
    notice.className = "translation-unavailable";
    notice.textContent = "English translation not available yet.";
    for (const page of unit.pages) addSentenceAnchors(notice, [{ id: page.id, global_number: page.global_number }]);
    section.append(notice);
    return section;
  }
  let unitOffset = 0;
  unit.paragraphs.forEach((paragraph, index) => {
    addParagraph(unit, paragraph, index, section, unitOffset);
    unitOffset += paragraph.chars + (index < unit.paragraphs.length - 1 ? 1 : 0);
  });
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
    title.lang = originalUnlocked ? "es" : "en";
    title.textContent = displayUnitTitle(unit);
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
      link.setAttribute("aria-label", `${displayUnitTitle(unit)}, page ${page.number}`);
      link.title = `${displayUnitTitle(unit)} · page ${page.number}`;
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
    `Book ${overall.toFixed(2)}% · Page ${record.page.global_number}/${book.page_count} · ${displayUnitTitle(record.unit)} · Chapter ${inUnit.toFixed(2)}% · Page ${record.page.number}/${record.unit.pages.length}`;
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

function sourceParagraphForNode(node) {
  const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
  return element?.closest(".source-paragraph") || null;
}

function textOffsetAt(paragraph, node, offset) {
  const prefix = document.createRange();
  prefix.selectNodeContents(paragraph);
  prefix.setEnd(node, offset);
  return prefix.toString().length;
}

function highlightLocation(paragraph, start) {
  const unitId = paragraph.dataset.unitId;
  const unitOffset = Number(paragraph.dataset.unitOffset) + start;
  const records = pageRecords.filter((record) => record.unit.id === unitId);
  let record = records[0];
  for (const candidate of records) {
    if (candidate.unitStart > unitOffset) break;
    record = candidate;
  }
  if (!record) return null;
  return {
    pageId: record.page.id,
    pageNumber: record.page.global_number,
    pagePosition: Math.max(0, Math.min(1, (unitOffset - record.unitStart) / Math.max(1, record.page.chars))),
    unitTitle: displayUnitTitle(record.unit),
  };
}

function buildHighlightDraft(range) {
  const paragraph = sourceParagraphForNode(range.startContainer);
  if (!paragraph || sourceParagraphForNode(range.endContainer) !== paragraph) return null;
  const text = range.toString();
  if (!text.trim()) return null;
  const start = textOffsetAt(paragraph, range.startContainer, range.startOffset);
  const end = textOffsetAt(paragraph, range.endContainer, range.endOffset);
  if (end <= start) return null;
  const location = highlightLocation(paragraph, start);
  if (!location) return null;
  return { paragraphId: paragraph.closest(".paragraph-pair").id, start, end, text, ...location };
}

function hideHighlightToolbar() {
  pendingHighlight = null;
  activeHighlightId = null;
  highlightToolbar.hidden = true;
  highlightSelectionButton.hidden = true;
  highlightEditControls.hidden = true;
}

function showNewHighlightToolbar(draft) {
  pendingHighlight = draft;
  activeHighlightId = null;
  highlightToolbar.hidden = false;
  highlightSelectionButton.hidden = false;
  highlightEditControls.hidden = true;
}

function showSavedHighlightEditor(id) {
  if (!savedHighlights.some((item) => item.id === id)) return;
  pendingHighlight = null;
  activeHighlightId = id;
  highlightToolbar.hidden = false;
  highlightSelectionButton.hidden = true;
  highlightEditControls.hidden = false;
  window.getSelection()?.removeAllRanges();
}

function onReaderSelectionChange() {
  clearTimeout(selectionUpdateTimer);
  selectionUpdateTimer = setTimeout(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) {
      if (!activeHighlightId && !highlightButtonPressed) hideHighlightToolbar();
      return;
    }
    const draft = buildHighlightDraft(selection.getRangeAt(0));
    if (!draft) {
      hideHighlightToolbar();
      return;
    }
    showNewHighlightToolbar(draft);
  }, 120);
}

function highlightsStorageKey() {
  if (activeBookId === BUILTIN_BOOK_ID) return originalUnlocked ? HIGHLIGHTS_KEY : ENGLISH_HIGHLIGHTS_KEY;
  return `parallel-reader:books:${activeBookId}:${originalUnlocked ? "highlights" : "english-highlights"}:v1`;
}

function readSavedHighlights() {
  try {
    const value = JSON.parse(localStorage.getItem(highlightsStorageKey()) || "[]");
    savedHighlights = Array.isArray(value) ? value.filter((item) =>
      typeof item.id === "string" && typeof item.paragraphId === "string" &&
      Number.isInteger(item.start) && Number.isInteger(item.end) && item.end > item.start &&
      typeof item.text === "string" && typeof item.pageId === "string" &&
      Number.isFinite(item.pagePosition)
    ) : [];
  } catch { savedHighlights = []; }
}

function persistHighlights() {
  try { localStorage.setItem(highlightsStorageKey(), JSON.stringify(savedHighlights)); } catch {}
}

function applySavedHighlights() {
  reader.querySelectorAll(".reader-highlight").forEach((mark) => mark.replaceWith(...mark.childNodes));
  const byParagraph = new Map();
  for (const item of savedHighlights) {
    if (!byParagraph.has(item.paragraphId)) byParagraph.set(item.paragraphId, []);
    byParagraph.get(item.paragraphId).push(item);
  }
  for (const paragraph of reader.querySelectorAll(".source-paragraph")) {
    const intervals = byParagraph.get(paragraph.closest(".paragraph-pair")?.id) || [];
    if (!intervals.length) continue;
    const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    let textOffset = 0;
    for (const node of nodes) {
      const nodeStart = textOffset;
      const nodeEnd = nodeStart + node.length;
      textOffset = nodeEnd;
      const matching = intervals.filter((item) => item.start < nodeEnd && item.end > nodeStart);
      if (!matching.length) continue;
      const points = new Set([0, node.length]);
      for (const item of matching) {
        points.add(Math.max(0, item.start - nodeStart));
        points.add(Math.min(node.length, item.end - nodeStart));
      }
      const sorted = [...points].sort((a, b) => a - b);
      const fragment = document.createDocumentFragment();
      for (let index = 0; index < sorted.length - 1; index++) {
        const from = sorted[index];
        const to = sorted[index + 1];
        if (to <= from) continue;
        const active = matching.filter((item) => item.start < nodeStart + to && item.end > nodeStart + from);
        const content = node.data.slice(from, to);
        if (!active.length) fragment.append(textNode(content));
        else {
          const mark = document.createElement("mark");
          mark.className = "reader-highlight";
          mark.dataset.highlightIds = active.map((item) => item.id).join(" ");
          mark.textContent = content;
          mark.addEventListener("click", (event) => {
            event.stopPropagation();
            showSavedHighlightEditor(active.at(-1).id);
          });
          fragment.append(mark);
        }
      }
      node.replaceWith(fragment);
    }
  }
}

function renderHighlightMarkers() {
  document.querySelectorAll(".page-highlight-dot").forEach((dot) => dot.remove());
  for (const item of savedHighlights) {
    const link = document.querySelector(`.page-link[data-page-id="${CSS.escape(item.pageId)}"]`);
    if (!link) continue;
    const dot = document.createElement("span");
    dot.className = "page-highlight-dot";
    dot.style.left = `${item.pagePosition * 100}%`;
    dot.setAttribute("aria-hidden", "true");
    link.append(dot);
  }
}

function formatHighlightCreationTime(timestamp) {
  if (!Number.isFinite(timestamp)) return "Date unavailable";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  const now = new Date();
  const sameDay = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  if (sameDay) {
    const minutes = Math.max(1, Math.floor((Date.now() - timestamp) / 60000));
    if (minutes < 60) return `${minutes} min ago`;
    const hours = Math.max(1, Math.floor(minutes / 60));
    return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  }
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const dateUtc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.max(1, Math.floor((todayUtc - dateUtc) / 86400000));
  const absoluteTime = date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return `${days} ${days === 1 ? "day" : "days"} ago · ${absoluteTime}`;
}

function renderHighlightsList() {
  highlightsPanel.replaceChildren();
  if (!savedHighlights.length) {
    const empty = document.createElement("p");
    empty.className = "highlights-empty";
    empty.textContent = "No highlights yet.";
    highlightsPanel.append(empty);
    return;
  }
  const list = document.createElement("ol");
  list.className = "saved-highlights-list";
  for (const item of savedHighlights) {
    const row = document.createElement("li");
    row.className = "saved-highlight-item";
    const content = document.createElement("div");
    content.className = "saved-highlight-content";
    const created = document.createElement("time");
    created.className = "saved-highlight-time";
    const createdDate = new Date(item.createdAt);
    if (!Number.isNaN(createdDate.getTime())) created.dateTime = createdDate.toISOString();
    created.textContent = formatHighlightCreationTime(item.createdAt);
    const location = document.createElement("span");
    location.className = "saved-highlight-location";
    location.textContent = `${item.unitTitle} · Page ${item.pageNumber} · ${Math.round(item.pagePosition * 100)}%`;
    const quote = document.createElement("span");
    quote.className = "saved-highlight-quote";
    quote.textContent = item.text.replace(/\s+/g, " ").trim();
    content.append(created, location, quote);
    if (item.comment) {
      const comment = document.createElement("span");
      comment.className = "saved-highlight-comment";
      comment.textContent = item.comment;
      content.append(comment);
    }
    const actions = document.createElement("div");
    actions.className = "saved-highlight-actions";
    const jump = document.createElement("button");
    jump.type = "button";
    jump.className = "saved-highlight-action saved-highlight-jump";
    jump.textContent = "Go to highlight";
    jump.setAttribute("aria-label", `Go to highlight on page ${item.pageNumber}: ${item.text}`);
    jump.addEventListener("click", () => jumpToHighlight(item));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "saved-highlight-action saved-highlight-remove";
    remove.textContent = "Delete";
    remove.setAttribute("aria-label", `Delete highlight on page ${item.pageNumber}`);
    remove.addEventListener("click", () => removeSavedHighlight(item.id));
    actions.append(jump, remove);
    row.append(content, actions);
    list.append(row);
  }
  highlightsPanel.append(list);
}

function jumpToHighlight(item) {
  const target = [...reader.querySelectorAll(".reader-highlight")].find((mark) => mark.dataset.highlightIds.split(" ").includes(item.id));
  if (!target) return;
  hideHighlightToolbar();
  if (autoScrollActive) stopAutoScroll();
  const currentId = currentAnchor()?.dataset.pageId || activePageId;
  const from = pageRecordForTarget(currentId);
  const to = pageRecordForTarget(item.pageId);
  if (from && to && Math.abs(to.index - from.index) > 1) pushHistory(currentId);
  clearTimeout(scrollGestureTimer);
  scrollGesture = null;
  scrollSuppressed = true;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  highlightsDetails.open = false;
  contents.open = false;
  history.replaceState(null, "", `#${encodeURIComponent(item.pageId)}`);
  scheduleScrollRelease(900);
}

function removeSavedHighlight(id) {
  if (!window.confirm("Delete this highlight?")) return;
  if (activeHighlightId === id) hideHighlightToolbar();
  savedHighlights = savedHighlights.filter((item) => item.id !== id);
  persistHighlights();
  applySavedHighlights();
  renderHighlightsList();
  renderHighlightMarkers();
}

function savePendingHighlight() {
  if (!pendingHighlight) return;
  const id = globalThis.crypto?.randomUUID?.() || `highlight-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  savedHighlights.push({ id, createdAt: Date.now(), ...pendingHighlight });
  highlightButtonPressed = false;
  persistHighlights();
  hideHighlightToolbar();
  window.getSelection()?.removeAllRanges();
  applySavedHighlights();
  renderHighlightsList();
  renderHighlightMarkers();
}

function getWordSegments(text) {
  if (typeof Intl.Segmenter === "function") {
    return [...new Intl.Segmenter(originalUnlocked ? "es" : "en", { granularity: "word" }).segment(text)]
      .filter((item) => item.isWordLike)
      .map((item) => ({ start: item.index, end: item.index + item.segment.length }));
  }
  return [...text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu)]
    .map((item) => ({ start: item.index, end: item.index + item[0].length }));
}

function adjustActiveHighlight(edge, direction) {
  const item = savedHighlights.find((entry) => entry.id === activeHighlightId);
  if (!item) return;
  const row = document.getElementById(item.paragraphId);
  const paragraph = row?.querySelector(".source-paragraph");
  if (!paragraph) return;
  const text = paragraph.textContent;
  const words = getWordSegments(text);
  let start = item.start;
  let end = item.end;

  if (edge === "start" && direction < 0) {
    const inside = words.find((word) => word.start < start && word.end > start);
    const previous = inside || [...words].reverse().find((word) => word.end <= start);
    if (previous) start = previous.start;
  } else if (edge === "start") {
    const current = words.find((word) => word.end > start && word.start < end);
    const next = current && words.find((word) => word.start >= current.end && word.start < end);
    if (next) start = next.start;
  } else if (direction < 0) {
    const last = [...words].reverse().find((word) => word.start < end && word.end > start);
    if (last) {
      end = last.start;
      while (end > start && /\s/u.test(text[end - 1])) end--;
    }
  } else {
    const next = words.find((word) => word.end > end);
    if (next) {
      end = next.end;
      while (end < text.length && ".,;:!?…»”’)}]".includes(text[end])) end++;
    }
  }

  if (start >= end || (start === item.start && end === item.end)) return;
  const location = highlightLocation(paragraph, start);
  if (!location) return;
  item.start = start;
  item.end = end;
  item.text = text.slice(start, end);
  Object.assign(item, location);
  persistHighlights();
  applySavedHighlights();
  renderHighlightsList();
  renderHighlightMarkers();
}

function openHighlightComment() {
  const item = savedHighlights.find((entry) => entry.id === activeHighlightId);
  if (!item) return;
  editingCommentId = item.id;
  commentText.value = item.comment || "";
  commentDialog.showModal();
  commentText.focus();
}

function saveHighlightComment() {
  const item = savedHighlights.find((entry) => entry.id === editingCommentId);
  if (!item) return;
  const value = commentText.value.trim();
  if (value) item.comment = value;
  else delete item.comment;
  persistHighlights();
  renderHighlightsList();
  commentDialog.close();
}

function positionStorageKey() {
  return activeBookId === BUILTIN_BOOK_ID
    ? POSITION_KEY
    : `parallel-reader:books:${activeBookId}:position:v1`;
}

function storePosition() {
  const anchor = currentAnchor();
  if (!anchor) return;
  const relativeOffset = Math.max(0, -anchor.getBoundingClientRect().top);
  const pageId = anchor.dataset.pageId;
  try {
    localStorage.setItem(positionStorageKey(), JSON.stringify({ pageId, offset: relativeOffset }));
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
  try { saved = JSON.parse(localStorage.getItem(positionStorageKey()) || "null"); } catch { saved = null; }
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
  const paragraphSelector = originalUnlocked || isSingleColumn() ? ".source-paragraph" : ".target-paragraph";
  const titleSelector = originalUnlocked
    ? ".book-title [lang='es'], .unit-heading [lang='es']"
    : isSingleColumn()
      ? ".book-title > :first-child[lang='en'], .unit-heading > :first-child[lang='en']"
      : ".book-title > :last-child[lang='en'], .unit-heading > :last-child[lang='en']";
  const selectors = `${paragraphSelector}, ${titleSelector}`;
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
    try { activeBookId = localStorage.getItem(ACTIVE_BOOK_KEY) || BUILTIN_BOOK_ID; } catch { activeBookId = BUILTIN_BOOK_ID; }
    if (activeBookId !== BUILTIN_BOOK_ID) {
      const record = await getStoredBook(activeBookId);
      if (record) {
        book = validateImportedBook(record.data);
        originalUnlocked = true;
        bookDataUrl = location.href;
        clearSavedKeyButton.disabled = true;
      } else {
        activeBookId = BUILTIN_BOOK_ID;
        persistActiveBookId(BUILTIN_BOOK_ID);
        clearBookHash();
      }
    }
    if (activeBookId === BUILTIN_BOOK_ID) {
      const response = await fetch(DATA_URL, { cache: "no-store" });
      if (!response.ok) throw new Error(`Book data request failed (${response.status})`);
      book = await response.json();
      bookDataUrl = DATA_URL;
      let savedKey = "";
      try { savedKey = localStorage.getItem(ACCESS_KEY_KEY) || ""; } catch {}
      let passphrase = savedKey || await requestBookKey();
      if (passphrase) {
        const loading = reader.querySelector(".loading");
        if (loading) loading.textContent = "Unlocking Spanish original…";
        let message = "";
        while (passphrase) {
          try {
            if (!encryptedBookEnvelope) {
              const encryptedResponse = await fetch(ENCRYPTED_DATA_URL, { cache: "no-store" });
              if (!encryptedResponse.ok) throw new Error("Encrypted book request failed.");
              encryptedBookEnvelope = await encryptedResponse.json();
            }
            book = await decryptBookEnvelope(encryptedBookEnvelope, passphrase);
            originalUnlocked = true;
            savedKey = passphrase;
            try { localStorage.setItem(ACCESS_KEY_KEY, passphrase); } catch { savedKey = ""; }
            break;
          } catch (error) {
            const networkError = error.message === "Encrypted book request failed.";
            if (savedKey && passphrase === savedKey && !networkError && error.message !== "Decryption requires HTTPS.") {
              try { localStorage.removeItem(ACCESS_KEY_KEY); } catch {}
              savedKey = "";
            }
            message = error.message === "Decryption requires HTTPS."
              ? error.message
              : networkError
                ? "Could not load the encrypted original. Try again or cancel."
                : "Incorrect access key. Try again or cancel.";
            passphrase = await requestBookKey(message);
          }
        }
      }
      clearSavedKeyButton.disabled = !savedKey;
    }
    reader.classList.toggle("english-only", !originalUnlocked);
    readSavedHighlights();
    bookCharCount = book.units.reduce((sum, unit) => sum + unit.chars, 0);
    const title = document.createElement("h1");
    title.className = "book-title";
    const titleEs = document.createElement("span"); titleEs.lang = originalUnlocked ? "es" : "en"; titleEs.textContent = originalUnlocked ? book.title_es : (book.title_en || book.title_es);
    const titleEn = document.createElement("span"); titleEn.lang = "en"; titleEn.textContent = book.title_en || book.title_es;
    reader.replaceChildren(title);
    title.append(titleEs, titleEn);

    if (book.cover) {
      const coverRow = document.createElement("div");
      coverRow.className = "image-pair";
      const left = document.createElement("div"); left.className = "source-paragraph";
      const right = document.createElement("div"); right.className = "target-paragraph";
      const img = document.createElement("img"); img.src = resolveBookAsset(book.cover); img.alt = ""; img.className = "book-image cover";
      (originalUnlocked || isSingleColumn() ? left : right).append(img);
      coverRow.append(left, right); reader.append(coverRow);
    }

    for (const unit of book.units) reader.append(createUnit(unit));
    updateSourceSentenceInteractions();
    applySavedHighlights();
    observeSpanishReadingText();
    autoScrollButton.disabled = false;
    createToc();
    highlightsDetails.hidden = false;
    renderHighlightsList();
    renderHighlightMarkers();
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

try {
  initializeControls();
  start();
} catch (error) {
  const message = document.createElement("p");
  message.className = "error";
  message.textContent = `Could not initialize the reader: ${error.message}`;
  reader.replaceChildren(message);
}
