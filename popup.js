const CONFIG = globalThis.AIMREAD_CONFIG || {};
const PLUGIN_VERSION = CONFIG.pluginVersion || "1.3.6.3";
const POPUP_DISPLAY_VERSION = CONFIG.pluginVersion || "1.3.6.3";
const SETTINGS_KEY = `${CONFIG.storageKey || "aimReaderLearningDataV2"}Settings`;
let speechModulePromise = null;
let popupSpeechRequestId = 0;
const NO_SAFE_LOCAL_VOICE_REASON = "no-trusted-local-english-voice";
const SAFE_LOCAL_VOICE_MESSAGE = "No safe local English voice is available. Install or download an English system voice, then reload Chrome. / 未找到安全的本地英语语音。请先安装或下载系统英语语音，然后重新加载 Chrome。";
const GENERIC_SPEECH_UNAVAILABLE_MESSAGE = "Pronunciation is unavailable in this browser.";
const DAILY_GOALS = { words: 20, friendsRounds: 2, readingWords: 5000 };
const REVIEW_STAGES = [
  { id: "D0", offsetDays: 0, hour: 21, minute: 0 },
  { id: "D1", offsetDays: 1, hour: 9, minute: 0 },
  { id: "D3", offsetDays: 3, hour: 9, minute: 0 },
  { id: "D7", offsetDays: 7, hour: 9, minute: 0 },
  { id: "D14", offsetDays: 14, hour: 9, minute: 0 }
];
const FRIENDS_MODES = CONFIG.friends?.modes || ["CN_SUB", "EN_SUB", "NO_SUB", "SPEED_REVIEW"];
const FRIENDS_MODE_LABELS = Object.freeze({
  CN_SUB: "Bilingual",
  EN_SUB: "English subtitles",
  NO_SUB: "No subtitles",
  SPEED_REVIEW: "Speed review"
});
const POPUP_BILINGUAL_LABELS = Object.freeze({
  "Today": "今日",
  "Review": "复习",
  "History": "学习历史",
  "Manual Add": "手动添加",
  "Friends": "老友记",
  "Advanced": "高级",
  "Review Queue": "复习队列",
  "Reading History": "阅读历史",
  "Capture Current Word": "采集当前单词",
  "Save": "保存",
  "Speak": "朗读",
  "Save + Speak": "保存并朗读",
  "Enable Word Picker": "启用取词",
  "Save Manual Word": "手动保存生词",
  "Expression Card": "表达词卡",
  "Memory level": "记忆等级",
  "Optional hint": "可选提示",
  "Use case": "使用场景",
  "Original sentence": "原句",
  "My sentence": "我的例句",
  "Word or phrase": "单词或短语",
  "Note": "备注",
  "Source title": "来源标题",
  "Source URL": "来源网址",
  "Again": "重来",
  "Hard": "困难",
  "Good": "良好",
  "Reveal": "显示答案",
  "Show": "剧名",
  "Season": "季",
  "Episode": "集",
  "Round": "轮次",
  "Mode": "字幕模式",
  "Date": "日期",
  "Time": "时间",
  "Duration minutes": "学习时长（分钟）",
  "Notes": "备注",
  "Save & Next Round": "保存并继续",
  "Save Friends Round": "保存本轮",
  "Focus Reading Mode": "专注阅读模式",
  "Recall Mode": "回忆模式",
  "Export JSON": "导出 JSON",
  "Export CSV": "导出 CSV",
  "Backup Today": "备份今日",
  "Clear Test Data": "清除测试数据",
  "Run Diagnostics": "运行诊断",
  "Download Diagnostic JSON": "下载诊断 JSON",
  "Bilingual": "双语字幕",
  "English": "英文字幕",
  "English subtitles": "英文字幕",
  "No subtitles": "无字幕",
  "Speed review": "倍速复习",
  "Other": "其他",
  "session": "学习次数",
  "sessions": "学习次数",
  "Latest Round": "最近轮次",
  "Latest study": "最近学习",
  "Suggested next": "下一轮建议"
});

const state = {
  activeTab: "today",
  data: null,
  settings: { focus: false, recall: false },
  captured: null,
  cardSeed: "",
  diagnostics: null,
  revealedReviewIds: new Set(),
  renderedReviewTasks: new Map(),
  processingReviewIds: new Set(),
  savingFriends: false
};

function profileRows(collection, data = state.data) {
  return data ? AimReadStore.recordsForProfile(data, collection) : [];
}

if (globalThis.__AIMREAD_POPUP_TEST_MODE__) {
  globalThis.AimReadPopupTestHooks = {
    state,
    popupBilingualLabels: POPUP_BILINGUAL_LABELS,
    bilingualLabelHtml,
    bilingualAccessibleName,
    hydratePopupBilingualLabels,
    renderFriendsForm,
    friendsModeLabel,
    friendsRowsForEpisode,
    friendsEpisodeSummary,
    latestFriendsStudySession,
    currentFriendsPayload,
    findVideoDuplicate,
    applyFriendsSuggestionForSelection,
    advanceFriendsForm,
    renderFriendsProgress,
    saveFriendsRound,
    resetFriendsLocalDateTime,
    friendsCsvRows,
    speakText,
    speechFailureMessage,
    cancelPopupOwnedSpeech,
    registerPopupSpeechLifecycle,
    setSpeechModulePromiseForTest,
    resetPopupSpeechTestState
  };
} else {
  if (location.hash === "#backup") {
    state.activeTab = "advanced";
    document.body.classList.add("backup-view");
  }
  registerPopupSpeechLifecycle(window);
  hydratePopupBilingualLabels();
  void initializePopupTheme();
  init();
}

function bilingualAccessibleName(english, chinese = POPUP_BILINGUAL_LABELS[english]) {
  const en = String(english || "").trim();
  const zh = String(chinese || "").trim();
  return zh ? `${en} / ${zh}` : en;
}

function bilingualLabelHtml(english, chinese = POPUP_BILINGUAL_LABELS[english], suffix = "") {
  const en = `${String(english || "").trim()}${String(suffix || "")}`;
  const zh = `${String(chinese || "").trim()}${String(suffix || "")}`;
  if (!en || !zh) return escapeHtml(en || zh);
  return `
    <span class="aimread-bilingual-label" aria-hidden="true">
      <span class="aimread-bilingual-label__sizer">
        <span>${escapeHtml(en)}</span>
        <span lang="zh-CN">${escapeHtml(zh)}</span>
      </span>
      <span class="aimread-bilingual-label__track">
        <span class="aimread-bilingual-label__line aimread-bilingual-label__line--en">${escapeHtml(en)}</span>
        <span class="aimread-bilingual-label__line aimread-bilingual-label__line--zh" lang="zh-CN">${escapeHtml(zh)}</span>
      </span>
    </span>
  `;
}

function hydratePopupBilingualLabels(root = document) {
  root.querySelectorAll("[data-aimread-bilingual]").forEach(element => {
    const english = String(element.dataset.aimreadBilingual || "").trim();
    const chinese = POPUP_BILINGUAL_LABELS[english];
    if (!english || !chinese) return;
    const suffix = element.dataset.aimreadBilingualSuffix || "";
    const interactive = element.matches("button, summary");
    element.classList.add(interactive ? "aimread-bilingual-control" : "aimread-bilingual-slot");
    if (interactive) element.setAttribute("aria-label", bilingualAccessibleName(english, chinese));
    element.innerHTML = bilingualLabelHtml(english, chinese, suffix);
  });
}

async function initializePopupTheme() {
  const root = document.documentElement;
  let fallbackTheme = "light";
  try {
    fallbackTheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    // Light is the safe fallback when the system preference API is unavailable.
  }
  root.dataset.aimreadTheme = fallbackTheme;

  try {
    const tab = await queryActiveTabForTheme();
    if (!tab?.id || !isAimReaderThemeUrl(tab.url)) return;
    const pageUsesDarkTheme = await readAimReaderTabTheme(tab.id);
    if (typeof pageUsesDarkTheme === "boolean") {
      root.dataset.aimreadTheme = pageUsesDarkTheme ? "dark" : "light";
    }
  } catch {
    // Keep the system fallback if the tab closes or script execution is unavailable.
  }
}

function isAimReaderThemeUrl(value) {
  try {
    const url = new URL(value || "");
    return ["http:", "https:"].includes(url.protocol) &&
      ["aim-read.top", "www.aim-read.top"].includes(url.hostname);
  } catch {
    return false;
  }
}

function queryActiveTabForTheme() {
  return new Promise(resolve => {
    try {
      chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
        if (chrome.runtime.lastError) {
          resolve(null);
          return;
        }
        resolve(Array.isArray(tabs) ? tabs[0] || null : null);
      });
    } catch {
      resolve(null);
    }
  });
}

function readAimReaderTabTheme(tabId) {
  return new Promise(resolve => {
    try {
      chrome.scripting.executeScript({
        target: { tabId, frameIds: [0] },
        func: () => document.documentElement.classList.contains("dark")
      }, results => {
        if (chrome.runtime.lastError) {
          resolve(null);
          return;
        }
        const result = Array.isArray(results) ? results[0]?.result : null;
        resolve(typeof result === "boolean" ? result : null);
      });
    } catch {
      resolve(null);
    }
  });
}

async function notifyActiveAimReaderDataRefresh() {
  const tab = await queryActiveTabForTheme();
  if (!tab?.id || !isAimReaderThemeUrl(tab.url)) return false;
  return new Promise(resolve => {
    try {
      chrome.tabs.sendMessage(tab.id, { type: "AIMREAD_REFRESH_TRACKER_DATA" }, response => {
        if (chrome.runtime.lastError) {
          resolve(false);
          return;
        }
        resolve(response?.ok === true);
      });
    } catch {
      resolve(false);
    }
  });
}

async function init() {
  try {
    await loadState();
    if (location.hash !== "#backup") {
      await migrateMissingD0ReviewTasks();
      await loadState();
    }
    bindEvents();
    renderAll();
  } catch (error) {
    console.error("[AimReaderTracker] popup init failed", error);
    document.getElementById("summary").textContent = "Failed to load tracker data.";
  }
}

async function loadState() {
  const [data, settingsData] = await Promise.all([
    AimReadStore.getData(),
    chrome.storage.local.get(SETTINGS_KEY)
  ]);
  state.data = data;
  state.settings = { focus: false, recall: false, ...(settingsData[SETTINGS_KEY] || {}) };
}

async function migrateMissingD0ReviewTasks() {
  const created = await AimReadStore.repairMissingD0();
  if (created) debugLog("review task created by migration", created);
}

function bindEvents() {
  bindBackupControls();
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== "local" || !changes[SETTINGS_KEY]) return;
    for (const key of ["focus","recall"]) {
      showCurrentSetting(key, settingSequence[key]).catch(() => {});
    }
  });
  document.querySelectorAll("[data-tab]").forEach(button => {
    button.addEventListener("click", () => setActiveTab(button.dataset.tab));
  });
  document.getElementById("capture-current-word").addEventListener("click", captureCurrentWord);
  document.getElementById("capture-save").addEventListener("click", saveCapturedWord);
  document.getElementById("capture-speak").addEventListener("click", speakCaptured);
  document.getElementById("capture-save-speak").addEventListener("click", saveAndSpeakCaptured);
  document.getElementById("enable-word-picker").addEventListener("click", enableWordPicker);
  document.getElementById("manual-form").addEventListener("submit", saveManualWord);
  document.getElementById("review-list").addEventListener("click", handleReviewAction);
  document.getElementById("friends-show").addEventListener("change", handleFriendsEpisodeSelectionChange);
  document.getElementById("friends-season").addEventListener("change", handleFriendsEpisodeSelectionChange);
  document.getElementById("friends-episode").addEventListener("change", handleFriendsEpisodeSelectionChange);
  document.getElementById("friends-save-next").addEventListener("click", () => saveFriendsRound(true));
  document.getElementById("friends-save-only").addEventListener("click", () => saveFriendsRound(false));
  document.getElementById("setting-focus").addEventListener("change", event => updateSetting("focus", event.target.checked));
  document.getElementById("setting-recall").addEventListener("change", event => updateSetting("recall", event.target.checked));
  document.getElementById("export-json").addEventListener("click", exportCurrentJson);
  document.getElementById("export-csv").addEventListener("click", exportCsvFiles);
  document.getElementById("backup-today").addEventListener("click", backupToday);
  document.getElementById("clear-test-data").addEventListener("click", clearTestData);
  document.getElementById("run-diagnostics").addEventListener("click", runDiagnostics);
  document.getElementById("download-diagnostics").addEventListener("click", downloadDiagnosticJson);
}

function renderAll() {
  renderTabs();
  renderToday();
  renderCapturePreview();
  renderDailyCaptureLimit();
  renderReview();
  renderHistory();
  renderFriendsForm();
  renderFriendsProgress();
  renderAdvanced();
}

function renderTabs() {
  document.querySelectorAll("[data-tab]").forEach(button => {
    button.setAttribute("aria-selected", String(button.dataset.tab === state.activeTab));
  });
  document.querySelectorAll("[data-panel]").forEach(panel => {
    panel.hidden = panel.dataset.panel !== state.activeTab;
  });
}

function setActiveTab(tab) {
  state.activeTab = tab;
  renderTabs();
  if (tab === "today") renderToday();
  if (tab === "review") renderReview();
  if (tab === "history") renderHistory();
  if (tab === "friends") renderFriendsProgress();
}

function renderToday() {
  const stats = AimReadStore.statsForDate(state.data);
  const reviews = reviewGroups();
  const todayWords = profileRows("words")
    .filter(item => item.date === AimReadStore.dateKey())
    .sort((a, b) => (b.updated_at || b.created_at || "").localeCompare(a.updated_at || a.created_at || ""))
    .slice(0, 12);
  const savedWords = stats.marked_words + stats.expressions;
  const savedCards = profileRows("words").filter(item => !item.archived_at).length;
  const totalReviewTarget = reviews.dueToday.length + reviews.overdue.length + reviews.completedToday.length;
  const dueReviews = reviews.dueToday.length + reviews.overdue.length;

  document.getElementById("today-word-count").textContent = `${savedWords} / ${DAILY_GOALS.words}`;
  document.getElementById("today-unique-exposure-count").textContent = `${stats.unique_words_today || 0} / ${stats.word_exposures_today || 0}`;
  document.getElementById("today-friends-count").textContent = `${stats.friends_rounds} / ${DAILY_GOALS.friendsRounds}`;
  document.getElementById("today-review-count").textContent = `${reviews.completedToday.length} / ${totalReviewTarget}`;
  document.getElementById("today-overdue-count").textContent = String(reviews.overdue.length);
  document.getElementById("today-reading-count").textContent = String(stats.reading_words);
  document.getElementById("today-due-count").textContent = String(dueReviews);
  document.getElementById("today-saved-card-count").textContent = String(savedCards);
  document.getElementById("today-completed-review-count").textContent = String(reviews.completedToday.length);
  document.getElementById("summary").textContent =
    `${savedWords} words | ${stats.friends_rounds} Friends | ${reviews.dueToday.length + reviews.overdue.length} review(s) due`;
  document.getElementById("today-words").innerHTML = todayWords.length
    ? todayWords.map(renderWordItem).join("")
    : `<li class="empty">No words recorded today.</li>`;
}

async function captureCurrentWord() {
  setCaptureStatus("Capturing current selection...");
  try {
    const tab = await getActiveTab();
    if (!tab?.id) {
      setCaptureStatus("No active tab found.");
      return;
    }

    debugLog("requesting selected text");
    const response = await chrome.tabs.sendMessage(tab.id, { type: "AIMREAD_GET_SELECTION_META" }, {frameId:0});
    if (!response?.ok) throw new Error(response?.error || "Content script did not return selection data.");

    const wordObject = normalizeWordObject({...response.data, source_url:"", source_title:""});
    debugLog("received word object", wordObject);

    if (!wordObject.word) {
      state.captured = null;
      renderCapturePreview();
      setCaptureStatus("No selected word found. Select a word or phrase on the page, or use Manual Add.");
      return;
    }

    state.captured = wordObject;
    renderCapturePreview();
    setCaptureStatus("Check the sentence. No source linked. / 请核对原句，未关联来源。");
  } catch (error) {
    console.error("[AimReaderTracker] capture current word failed", error);
    setCaptureStatus(formatSaveError(error));
  }
}

function renderCapturePreview() {
  const item = state.captured;
  document.getElementById("preview-word").textContent = item?.word || "-";
  document.getElementById("preview-sentence").textContent = item?.sentence || "-";
  document.getElementById("preview-title").textContent = item?.source_title || "-";
  document.getElementById("preview-url").textContent = item?.source_url || "-";
  syncExpressionCard(item);
  const disabled = !item?.word;
  document.getElementById("capture-save").disabled = disabled;
  document.getElementById("capture-speak").disabled = disabled;
  document.getElementById("capture-save-speak").disabled = disabled;
  if (disabled) setCaptureStatus("Capture a word first.");
  renderDailyCaptureLimit();
}

function syncExpressionCard(item) {
  const seed = item ? `${item.word || ""}\n${item.sentence || ""}\n${item.context || ""}` : "";
  if (seed === state.cardSeed) return;
  state.cardSeed = seed;
  const originalSentence = AimReadStore.cardSource(item).sentence;
  const fields = {
    "card-use-case": item?.use_case || "",
    "card-original-sentence": originalSentence,
    "card-my-sentence": item?.my_sentence || "",
    "card-hint": item?.hint || ""
  };
  Object.entries(fields).forEach(([id, value]) => {
    const field = document.getElementById(id);
    if (field) field.value = value;
  });
}

async function saveCapturedWord() {
  if (!state.captured?.word) {
    setCaptureStatus("Capture a word first.");
    return;
  }
  await saveWordObject(state.captured, "Captured word saved. A/B items will appear in Reviews as D0 tasks.");
}

function speakCaptured() {
  if (!state.captured?.word) {
    setCaptureStatus("Capture a word first.");
    return;
  }
  speakText(state.captured.sentence || state.captured.word);
  setCaptureStatus("Speaking captured content.");
}

async function saveAndSpeakCaptured() {
  if (!state.captured?.word) {
    setCaptureStatus("Capture a word first.");
    return;
  }
  await saveWordObject(state.captured, "Captured word saved. A/B items will appear in Reviews as D0 tasks.");
  speakText(state.captured.sentence || state.captured.word);
}

async function enableWordPicker() {
  setCaptureStatus("Word Picker is on. Click a word on the page to capture it.");
  try {
    const tab = await getActiveTab();
    if (!tab?.id) {
      setCaptureStatus("No active tab found.");
      return;
    }
    await chrome.tabs.sendMessage(tab.id, { type: "ENABLE_WORD_PICKER" }, {frameId:0});
    setTimeout(() => window.close(), 650);
  } catch (error) {
    console.error("[AimReaderTracker] enable word picker failed", error);
    setCaptureStatus(formatSaveError(error));
  }
}

async function saveManualWord(event) {
  event.preventDefault();
  if (state.savingManual) return;
  state.savingManual = true;
  try {
    const form = document.getElementById("manual-word").form;
    const signature = () => JSON.stringify(Array.from(form.elements, field => field.value));
    const submitted = signature();
    const link = document.getElementById("manual-source-url").value.trim();
    if (link) {
      const url = new URL(link);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
        setCaptureStatus("Check the link or leave it blank. / 请核对网址或留空。");
        return;
      }
    }
    const word = AimReadStore.normalizeText(document.getElementById("manual-word").value);
    const memoryLevel = document.getElementById("manual-memory-level").value || "B";
    const originalSentence = AimReadStore.normalizeText(document.getElementById("manual-original-sentence").value);
    const mySentence = AimReadStore.normalizeText(document.getElementById("manual-my-sentence").value);
    const useCase = AimReadStore.normalizeText(document.getElementById("manual-use-case").value);
    const wordObject = normalizeWordObject({
      word,
      expression: word,
      sentence: originalSentence,
      original_sentence: originalSentence,
      context: originalSentence,
      my_sentence: mySentence,
      use_case: useCase,
      meaning: useCase,
      memory_level: memoryLevel,
      note: document.getElementById("manual-note").value,
      source_title: document.getElementById("manual-source-title").value,
      source_url: link
    });

    if (!wordObject.word) {
      setCaptureStatus("Enter a word or expression before saving Manual Add.");
      return;
    }

    const validation = validateMemoryCard(wordObject);
    if (validation) {
      setCaptureStatus(validation);
      return;
    }
    if (!canSaveWithDailyLimit()) {
      setCaptureStatus("Daily capture limit reached. Save cancelled.");
      return;
    }

    const result = await AimReadStore.saveWord({ ...wordObject, plugin_version: PLUGIN_VERSION });
    debugLog("manual add saved", wordObject);
    state.captured = wordObject;
    let refreshed = false;
    try { await loadState(); refreshed = true; } catch { /* The commit was already confirmed. */ }
    renderCapturePreview();
    renderToday();
    renderDailyCaptureLimit();
    renderReview();
    setCaptureStatus(!refreshed ? "Saved. Reopen to check cards. / 已保存，请重新打开核对词卡。" :
      result.duplicate ? duplicateWordMessage() : manualSaveSuccessMessage(wordObject));
    if (submitted !== signature()) return;
    document.getElementById("manual-source-url").value = "";
    document.getElementById("manual-source-title").value = "";
    document.getElementById("manual-word").value = "";
    document.getElementById("manual-memory-level").value = "B";
    document.getElementById("manual-original-sentence").value = "";
    document.getElementById("manual-my-sentence").value = "";
    document.getElementById("manual-use-case").value = "";
    document.getElementById("manual-note").value = "";
  } catch (error) {
    console.error("[AimReaderTracker] manual save failed", error);
    setCaptureStatus(formatSaveError(error));
  } finally {
    state.savingManual = false;
  }
}

async function saveWordObject(wordObject, successMessage) {
  if (state.savingCapture) return;
  state.savingCapture = true;
  try {
    return await commitWordObject(wordObject, successMessage);
  } catch (error) {
    setCaptureStatus(formatSaveError(error));
  } finally {
    state.savingCapture = false;
  }
}

async function commitWordObject(wordObject, successMessage) {
  const enriched = enrichWordObject(wordObject);
  const validation = validateMemoryCard(enriched);
  if (validation) {
    setCaptureStatus(validation);
    return;
  }
  if (!canSaveWithDailyLimit()) {
    setCaptureStatus("Daily capture limit reached. Save cancelled.");
    return;
  }

  debugLog("saving word", enriched);
  const result = await AimReadStore.saveWord({ ...enriched, plugin_version: PLUGIN_VERSION });
  if (result.duplicate) debugLog("duplicate detected", result.item);
  if (!result.duplicate && enriched.memory_level !== "C") debugLog("review task created", result.item?.id);
  debugLog("save result", result);
  const sentenceWarning = enriched.memory_level === "A" && !enriched.original_sentence ? " Original sentence is recommended." : "";
  setCaptureStatus(result.duplicate ? duplicateWordMessage() : wordSaveSuccessMessage(enriched, successMessage, sentenceWarning));
  try { await loadState(); }
  catch { setCaptureStatus("Saved. Reopen to check cards. / 已保存，请重新打开核对词卡。"); return; }
  renderToday();
  renderDailyCaptureLimit();
  renderReview();
}

function duplicateWordMessage() {
  return "Already saved today. Existing card merged / count updated.";
}

function manualSaveSuccessMessage(wordObject) {
  return wordObject.memory_level === "C"
    ? "Manual item saved as archive-only. No review task was created."
    : "Manual card saved. A/B items will appear in Reviews as D0 tasks.";
}

function wordSaveSuccessMessage(wordObject, successMessage, suffix = "") {
  return wordObject.memory_level === "C"
    ? "Saved as archive-only. No review task was created."
    : `${successMessage}${suffix}`;
}

function enrichWordObject(wordObject) {
  const level = document.getElementById("memory-level").value || "B";
  const useCase = AimReadStore.normalizeText(document.getElementById("card-use-case").value || wordObject.use_case || wordObject.meaning || "");
  const originalSentence = AimReadStore.normalizeText(document.getElementById("card-original-sentence").value);
  const mySentence = AimReadStore.normalizeText(document.getElementById("card-my-sentence").value || wordObject.my_sentence || "");
  const hint = AimReadStore.normalizeText(document.getElementById("card-hint").value || wordObject.hint || "");
  return {
    ...wordObject,
    expression: wordObject.expression || wordObject.word,
    memory_level: level,
    item_type: level === "A" || AimReadStore.wordCount(wordObject.word) > 1 ? "expression" : "word",
    meaning: useCase,
    use_case: useCase,
    hint,
    original_sentence: originalSentence,
    sentence: originalSentence,
    context: originalSentence === AimReadStore.cardSource(wordObject).sentence
      ? wordObject.context || originalSentence : originalSentence,
    my_sentence: mySentence
  };
}

function validateMemoryCard(wordObject) {
  if (!wordObject.word) return "Word / expression is required.";
  if (wordObject.memory_level !== "A") return "";
  if (!wordObject.use_case) return "A-level expression needs a Use case before saving.";
  if (!wordObject.my_sentence) return "A-level expression needs My sentence before saving.";
  return "";
}

function renderDailyCaptureLimit() {
  const count = todayCaptureCount();
  const target = DAILY_GOALS.words;
  const el = document.getElementById("capture-limit");
  if (!el) return;
  el.textContent = `Daily Capture Limit: ${count} / ${target}`;
  el.classList.toggle("limit-warning", count >= target);
}

function todayCaptureCount() {
  return profileRows("words").filter(item => item.date === AimReadStore.dateKey()).length;
}

function canSaveWithDailyLimit() {
  const count = todayCaptureCount();
  if (count < DAILY_GOALS.words) return true;
  return confirm(`Daily capture limit reached (${count}/${DAILY_GOALS.words}). Save anyway?`);
}

function renderReview() {
  const groups = reviewGroups();
  const displayed = new Map([...groups.overdue, ...groups.dueToday].map(task => [task.id, task]));
  for (const id of state.revealedReviewIds) {
    if (!displayed.has(id) || displayed.get(id) !== state.renderedReviewTasks.get(id)) state.revealedReviewIds.delete(id);
  }
  state.renderedReviewTasks = displayed;
  const remaining = groups.dueToday.length + groups.overdue.length;
  const total = remaining + groups.completedToday.length;
  document.getElementById("review-due-count").textContent = String(groups.dueToday.length);
  document.getElementById("review-overdue-count").textContent = String(groups.overdue.length);
  document.getElementById("review-completed-count").textContent = String(groups.completedToday.length);
  document.getElementById("review-archived-count").textContent = String(groups.archivedCount);
  document.getElementById("review-queue-count").textContent = String(remaining);
  document.getElementById("review-cards-left").textContent = `${remaining} card${remaining === 1 ? "" : "s"} left`;
  const progress = document.getElementById("review-progress");
  progress.max = Math.max(1, total);
  progress.value = groups.completedToday.length;
  document.getElementById("review-progress-position").textContent = `${groups.completedToday.length} / ${total}`;
  const reviewList = document.getElementById("review-list");
  reviewList.innerHTML = "";
  reviewList.innerHTML = [
    reviewSectionHtml("Overdue", groups.overdue, false, "No overdue reviews."),
    reviewSectionHtml("Due Today", groups.dueToday, false, "No reviews due now. New A/B words will appear here as D0 tasks."),
    reviewSectionHtml("Completed Today", groups.completedToday, true, "No completed reviews yet today.")
  ].join("");
  debugLog("review queue rendered", {
    dueToday: groups.dueToday.length,
    overdue: groups.overdue.length,
    completedToday: groups.completedToday.length
  });
}

function reviewGroups() {
  const today = AimReadStore.dateKey();
  const start = new Date(`${today}T00:00:00`).getTime();
  const end = new Date(`${today}T23:59:59`).getTime();
  const tasks = profileRows("review_tasks").filter(isLearningReviewTask);
  const open = tasks.filter(task => !task.reviewed && !task.archived);
  const completedToday = AimReadStore.distinctReviewTasks(tasks.filter(task => {
    if (!task.reviewed_at) return false;
    const time = new Date(task.reviewed_at).getTime();
    return time >= start && time <= end;
  }).sort(sortByDueDate));
  const overdue = AimReadStore.distinctReviewTasks(open.filter(task => new Date(task.review_due_date).getTime() < start).sort(sortByDueDate));
  const dueToday = AimReadStore.distinctReviewTasks(open.filter(task => {
    const due = new Date(task.review_due_date).getTime();
    return due >= start && due <= end;
  }).sort(sortByDueDate));
  const archivedCount = profileRows("words").filter(item => item.review_status === "archived" || item.archived_at).length;
  return { dueToday, overdue, completedToday, archivedCount };
}

function reviewSectionHtml(title, rows, readonly = false, emptyText = "No items.") {
  return `
    <section class="review-section">
      <h3>${escapeHtml(title)}</h3>
      ${rows.length ? rows.map(task => reviewTaskHtml(task, readonly)).join("") : `<div class="empty">${escapeHtml(emptyText)}</div>`}
    </section>
  `;
}

function reviewTaskHtml(task, readonly) {
  const item = findReviewItem(task);
  const revealed = state.revealedReviewIds.has(task.id) || readonly;
  const useCase = item?.use_case || item?.meaning || item?.note || "Recall the word or expression before revealing.";
  const sourceTitle = displaySourceTitle(item);
  const hint = item?.hint || "";
  const originalSentence = AimReadStore.cardSource(item).sentence;
  const mySentence = item?.my_sentence || "";
  return `
    <article class="review-card">
      <small>${escapeHtml(task.review_stage)} | due ${escapeHtml(formatDateTime(task.review_due_date))}</small>
      ${reviewStageProgressHtml(task.review_stage)}
      <strong>${escapeHtml(useCase)}</strong>
      <small>${escapeHtml(sourceTitle)}</small>
      ${hint ? `<small>Hint: ${escapeHtml(hint)}</small>` : ""}
      ${revealed ? `
        <div class="review-answer">
          <span>Expression / Word</span>
          <strong>${escapeHtml(reviewItemLabel(task, item))}</strong>
          <span>Original sentence</span>
          <p>${escapeHtml(originalSentence || "No original sentence saved.")}</p>
          <span>My sentence</span>
          <p>${escapeHtml(mySentence || "No my sentence saved.")}</p>
        </div>
      ` : ""}
      ${readonly ? "" : revealed ? `
        <div class="action-row three">
          <button class="aimread-bilingual-control" type="button" data-review-action="again" data-task-id="${escapeAttr(task.id)}" aria-label="${escapeAttr(bilingualAccessibleName("Again"))}">${bilingualLabelHtml("Again")}</button>
          <button class="aimread-bilingual-control" type="button" data-review-action="hard" data-task-id="${escapeAttr(task.id)}" aria-label="${escapeAttr(bilingualAccessibleName("Hard"))}">${bilingualLabelHtml("Hard")}</button>
          <button class="aimread-bilingual-control" type="button" data-review-action="good" data-task-id="${escapeAttr(task.id)}" aria-label="${escapeAttr(bilingualAccessibleName("Good"))}">${bilingualLabelHtml("Good")}</button>
        </div>
      ` : `<button class="aimread-bilingual-control" type="button" data-review-action="reveal" data-task-id="${escapeAttr(task.id)}" aria-label="${escapeAttr(bilingualAccessibleName("Reveal"))}">${bilingualLabelHtml("Reveal")}</button>`}
    </article>
  `;
}

function reviewStageProgressHtml(currentStage) {
  const currentIndex = REVIEW_STAGES.findIndex(stage => stage.id === currentStage);
  return `
    <div class="review-stage-line" aria-label="Review schedule, current stage ${escapeAttr(currentStage || "unknown")}">
      ${REVIEW_STAGES.map((stage, index) => {
        const stateClass = index === currentIndex ? "current" : index < currentIndex ? "complete" : "upcoming";
        return `<span class="review-stage-${stateClass}">${stage.id}</span>`;
      }).join("")}
    </div>
  `;
}

function renderHistory() {
  const list = document.getElementById("reading-history-list");
  if (!list) return;
  const rows = profileRows("reading_sessions")
    .filter(item => !item.archived_at)
    .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))
    .slice(0, 20);
  list.innerHTML = rows.length
    ? rows.map(readingHistoryItemHtml).join("")
    : `<div class="empty">No reading sessions yet.</div>`;
}

function readingHistoryItemHtml(item) {
  const exposureWords = Number(item.exposure_words || item.word_count || 0);
  const minutes = Number(item.duration_minutes ?? item.reading_time ?? 0);
  const progress = Number(item.progress_percent);
  const progressText = Number.isFinite(progress) ? ` | ${Math.max(0, Math.min(100, progress))}%` : "";
  return `
    <article class="reading-history-card">
      <strong>${escapeHtml(item.source_title || "Untitled")}</strong>
      <small>${escapeHtml(item.date_key || item.date || "Undated")} | ${exposureWords} exposure words | ${minutes} min${progressText}</small>
    </article>
  `;
}

async function handleReviewAction(event) {
  const button = event.target.closest("[data-review-action]");
  if (!button) return;
  const taskId = button.dataset.taskId;
  const action = button.dataset.reviewAction;
  if (!state.renderedReviewTasks.has(taskId)) return;
  if (action === "reveal") {
    state.revealedReviewIds.add(taskId);
    renderReview();
    return;
  }
  if (!state.revealedReviewIds.has(taskId) || state.processingReviewIds.has(taskId)) return;
  state.processingReviewIds.add(taskId);
  button.closest(".review-card")?.querySelectorAll("[data-review-action]").forEach(item => {
    item.disabled = true;
  });
  try {
    if (action === "good") await markReviewGood(taskId);
    if (action === "hard") await markReviewHard(taskId);
    if (action === "again") await markReviewAgain(taskId);
  } finally {
    state.processingReviewIds.delete(taskId);
  }
}

async function markReviewGood(taskId) {
  try {
    const task = state.renderedReviewTasks.get(taskId);
    if (!task) throw new Error("Review task not found.");
    const beforeStage = task?.review_stage || "";
    const item = task ? findReviewItem(task) : null;
    await AimReadStore.completeReviewTask(taskId, task);
    debugLog("review task completed", taskId, beforeStage);
    const next = nextReviewStage(beforeStage, item);
    if (next) debugLog("next review stage generated", next);
    state.revealedReviewIds.delete(taskId);
    await loadState();
    renderToday();
    renderReview();
    debugLog("review card updated", { taskId, action: "good", beforeStage, next });
    setReviewStatus(next ? `Good. Completed ${beforeStage}. Next review: ${next}.` : "Good. Final stage complete. Item archived.");
  } catch (error) {
    if (error.code === "STALE_REVIEW") {
      state.revealedReviewIds.delete(taskId);
      await loadState();
    }
    renderReview();
    setReviewStatus(formatSaveError(error));
  }
}

async function markReviewHard(taskId) {
  try {
    const task = state.renderedReviewTasks.get(taskId);
    if (!task) throw new Error("Review task not found.");
    await AimReadStore.markReviewTaskHard(task.id, task);
    debugLog("review task marked hard", task.id);
    state.revealedReviewIds.delete(taskId);
    await loadState();
    renderToday();
    renderReview();
    debugLog("review card updated", { taskId, action: "hard", stage: task.review_stage });
    setReviewStatus(`Hard. Kept ${task.review_stage} and rescheduled for tomorrow.`);
  } catch (error) {
    if (error.code === "STALE_REVIEW") {
      state.revealedReviewIds.delete(taskId);
      await loadState();
    }
    renderReview();
    setReviewStatus(formatSaveError(error));
  }
}

async function markReviewAgain(taskId) {
  try {
    const task = state.renderedReviewTasks.get(taskId);
    if (!task) throw new Error("Review task not found.");
    await AimReadStore.markReviewTaskAgain(task.id, task);
    debugLog("review task marked again", task.id);
    state.revealedReviewIds.delete(taskId);
    await loadState();
    renderToday();
    renderReview();
    debugLog("review card updated", { taskId, action: "again", stage: "D1" });
    setReviewStatus("Again. Moved to D1 for tomorrow.");
  } catch (error) {
    if (error.code === "STALE_REVIEW") {
      state.revealedReviewIds.delete(taskId);
      await loadState();
    }
    renderReview();
    setReviewStatus(formatSaveError(error));
  }
}

function renderFriendsForm() {
  const latest = latestVideoSession();
  if (latest) {
    document.getElementById("friends-show").value = latest.show_name || "Friends";
    document.getElementById("friends-season").value = latest.season;
    document.getElementById("friends-episode").value = latest.episode;
  }
  renderFriendsModeOptions();
  resetFriendsLocalDateTime();
  applyFriendsSuggestionForSelection();
}

function handleFriendsEpisodeSelectionChange() {
  applyFriendsSuggestionForSelection();
  renderFriendsProgress();
}

async function saveFriendsRound(moveNext) {
  if (state.savingFriends) return;
  state.savingFriends = true;
  let saved = false;
  try {
    const payload = currentFriendsPayload();
    setFriendsSaveButtonsDisabled(true);
    const existing = findVideoDuplicate(payload, await AimReadStore.getData());
    if (existing) {
      debugLog("duplicate detected", existing);
      if (!confirm(`${payload.show_name} S${pad(payload.season)}E${pad(payload.episode)} Round ${payload.round} already exists. Add another separate session?`)) {
        setFriendsStatus("Separate session not added.");
        return;
      }
    }
    const result = await AimReadStore.saveVideoSession({ ...payload, plugin_version: PLUGIN_VERSION });
    saved = true;
    debugLog("Friends round saved", result);
    await loadState();
    const nextMessage = moveNext ? advanceFriendsForm(payload) : "";
    renderToday();
    renderReview();
    renderFriendsProgress();
    await notifyActiveAimReaderDataRefresh();
    setFriendsStatus(moveNext ? nextMessage : "Saved Friends progress.");
  } catch (error) {
    console.error("[AimReaderTracker] Friends save failed", error);
    setFriendsStatus(saved ? "Saved. Reopen Friends to check history. / 已保存，请重新打开 Friends 核对。" :
      error?.message || "Friends save failed.");
  } finally {
    state.savingFriends = false;
    setFriendsSaveButtonsDisabled(false);
  }
}

function currentFriendsPayload() {
  const showName = AimReadStore.normalizeText(document.getElementById("friends-show").value || "Friends") || "Friends";
  const season = AimReadStore.validFriendsPositiveInteger(document.getElementById("friends-season").value);
  const episode = AimReadStore.validFriendsPositiveInteger(document.getElementById("friends-episode").value);
  const round = AimReadStore.validFriendsPositiveInteger(document.getElementById("friends-round").value);
  const date = document.getElementById("friends-date").value;
  const studyTime = document.getElementById("friends-time").value;
  const durationMinutes = Number(document.getElementById("friends-duration").value || 0);
  const mode = document.getElementById("friends-mode").value || "CN_SUB";
  if (!season) throw new Error("Season must be a whole number of at least 1.");
  if (!episode) throw new Error("Episode must be a whole number of at least 1.");
  if (!round) throw new Error("Round must be a whole number of at least 1.");
  if (!AimReadStore.isValidLocalDateKey(date)) throw new Error("Date must be a valid YYYY-MM-DD value.");
  if (studyTime && !AimReadStore.isValidLocalStudyTime(studyTime)) throw new Error("Time must use 24-hour HH:mm format.");
  if (!Number.isFinite(durationMinutes) || durationMinutes < 0) throw new Error("Duration minutes must be zero or greater.");
  return {
    show_name: showName,
    season,
    episode,
    round,
    mode,
    speed: AimReadStore.normalizeFriendsMode(mode) === "SPEED_REVIEW" ? "1.25x" : "1.0x",
    date,
    study_time: studyTime,
    duration_minutes: durationMinutes,
    completed: true,
    notes: document.getElementById("friends-notes").value || ""
  };
}

function findVideoDuplicate(payload, data = state.data) {
  const episodeKey = AimReadStore.friendsEpisodeKey({...payload, profile_id:AimReadStore.getActiveProfileId(data)});
  return profileRows("video_sessions", data).find(item =>
    AimReadStore.friendsEpisodeKey(item) === episodeKey &&
    Number(item.round) === Number(payload.round)
  );
}

function advanceFriendsForm(payload) {
  document.getElementById("friends-show").value = payload.show_name || "Friends";
  document.getElementById("friends-season").value = payload.season;
  document.getElementById("friends-episode").value = payload.episode;
  const suggestion = applyFriendsSuggestionForSelection(payload);
  resetFriendsLocalDateTime();
  return `Saved. Next: Round ${suggestion.round}, ${friendsModeLabel(suggestion.mode)}.`;
}

function renderFriendsProgress() {
  const selection = currentFriendsSelection();
  const season = AimReadStore.validFriendsPositiveInteger(selection.season);
  const episode = AimReadStore.validFriendsPositiveInteger(selection.episode);
  const root = document.getElementById("friends-progress");
  if (!season || !episode) {
    root.innerHTML = `<p class="empty">Choose a valid Season and Episode to view progress.</p>`;
    return;
  }
  const rows = friendsRowsForEpisode(selection);
  const summary = friendsEpisodeSummary(rows);
  const latestStudy = summary.latest_session && AimReadStore.isValidLocalDateKey(summary.latest_session.date)
    ? `${summary.latest_session.date}${AimReadStore.isValidLocalStudyTime(summary.latest_session.study_time) ? ` ${summary.latest_session.study_time}` : ""}`
    : "No valid study date";
  const otherBadge = summary.other_mode_count
    ? `<span class="aimread-bilingual-control" aria-label="${escapeHtml(bilingualAccessibleName(`Other ${summary.other_mode_count}`, `其他 ${summary.other_mode_count}`))}">${bilingualLabelHtml("Other")} ×${summary.other_mode_count}</span>`
    : "";
  const suggestion = AimReadStore.nextFriendsRoundAndMode(rows);
  const sessionNoun = summary.session_count === 1 ? "session" : "sessions";
  const latestMode = summary.latest_session ? friendsModeLabel(summary.latest_session.mode) : "";
  const latestRoundAccessible = latestMode
    ? bilingualAccessibleName(
      `Latest Round: ${summary.max_round || "—"} · ${latestMode}`,
      `最近轮次：${summary.max_round || "—"} · ${POPUP_BILINGUAL_LABELS[latestMode] || latestMode}`
    )
    : bilingualAccessibleName(
      `Latest Round: ${summary.max_round || "—"}`,
      `最近轮次：${summary.max_round || "—"}`
    );
  const suggestionMode = friendsModeLabel(suggestion.mode);
  document.getElementById("friends-progress").innerHTML = `
    <div class="friends-summary-head">
      <h3>${escapeHtml(selection.show_name)} · S${pad(season)}E${pad(episode)}</h3>
      <strong class="aimread-bilingual-control" aria-label="${escapeHtml(bilingualAccessibleName(`${summary.session_count} ${sessionNoun}`, `${summary.session_count} 学习次数`))}">${summary.session_count} ${bilingualLabelHtml(sessionNoun)}</strong>
    </div>
    ${summary.session_count ? `
      <p class="friends-summary-line aimread-bilingual-control" aria-label="${escapeHtml(latestRoundAccessible)}">${bilingualLabelHtml("Latest Round")}: <strong>${summary.max_round || "—"}</strong>${latestMode ? ` · ${bilingualLabelHtml(latestMode)}` : ""}</p>
      <p class="friends-summary-line aimread-bilingual-control" aria-label="${escapeHtml(bilingualAccessibleName(`Latest study: ${latestStudy}`, `最近学习：${latestStudy}`))}">${bilingualLabelHtml("Latest study")}: ${escapeHtml(latestStudy)}</p>
      <div class="friends-mode-counts" aria-label="Subtitle mode session counts / 字幕模式学习次数">
        <span class="aimread-bilingual-control" aria-label="${escapeHtml(bilingualAccessibleName(`Bilingual ${summary.bilingual_count}`, `双语字幕 ${summary.bilingual_count}`))}">${bilingualLabelHtml("Bilingual")} ×${summary.bilingual_count}</span>
        <span class="aimread-bilingual-control" aria-label="${escapeHtml(bilingualAccessibleName(`English ${summary.english_count}`, `英文字幕 ${summary.english_count}`))}">${bilingualLabelHtml("English")} ×${summary.english_count}</span>
        <span class="aimread-bilingual-control" aria-label="${escapeHtml(bilingualAccessibleName(`No subtitles ${summary.no_subtitle_count}`, `无字幕 ${summary.no_subtitle_count}`))}">${bilingualLabelHtml("No subtitles")} ×${summary.no_subtitle_count}</span>
        ${otherBadge}
      </div>
    ` : `<p class="empty">No saved sessions for this episode yet.</p>`}
    <p class="friends-next-suggestion aimread-bilingual-control" aria-label="${escapeHtml(bilingualAccessibleName(`Suggested next: Round ${suggestion.round} · ${suggestionMode}`, `下一轮建议：轮次 ${suggestion.round} · ${POPUP_BILINGUAL_LABELS[suggestionMode] || suggestionMode}`))}">${bilingualLabelHtml("Suggested next")}: ${bilingualLabelHtml("Round")} ${suggestion.round} · ${bilingualLabelHtml(suggestionMode)}</p>
  `;
}

function currentFriendsSelection() {
  return {
    show_name: AimReadStore.normalizeText(document.getElementById("friends-show").value || "Friends") || "Friends",
    season: document.getElementById("friends-season").value,
    episode: document.getElementById("friends-episode").value
  };
}

function activeFriendsEpisodeKey(record = {}) {
  const profileId = state.data ? AimReadStore.getActiveProfileId(state.data) : AimReadStore.DEFAULT_PROFILE_ID;
  return AimReadStore.friendsEpisodeKey({ ...record, profile_id: profileId });
}

function friendsRowsForEpisode(selection = {}, options = {}) {
  const episodeKey = activeFriendsEpisodeKey(selection);
  if (!episodeKey) return [];
  return profileRows("video_sessions").filter(item =>
    AimReadStore.friendsEpisodeKey(item) === episodeKey &&
    (options.includeProgressDeleted === true || !AimReadStore.isFriendProgressDeleted(item))
  );
}

function friendsEpisodeSummary(rows = []) {
  const sessions = Array.isArray(rows) ? rows : [];
  const counts = { CN_SUB: 0, EN_SUB: 0, NO_SUB: 0, other: 0 };
  let maxRound = 0;
  sessions.forEach(item => {
    maxRound = Math.max(maxRound, AimReadStore.validFriendsPositiveInteger(item?.round));
    const mode = AimReadStore.normalizeFriendsMode(item?.mode);
    if (Object.prototype.hasOwnProperty.call(counts, mode)) counts[mode] += 1;
    else counts.other += 1;
  });
  return {
    sessions,
    session_count: sessions.length,
    max_round: maxRound,
    latest_session: latestFriendsStudySession(sessions),
    bilingual_count: counts.CN_SUB,
    english_count: counts.EN_SUB,
    no_subtitle_count: counts.NO_SUB,
    other_mode_count: counts.other
  };
}

function applyFriendsSuggestionForSelection(selection = currentFriendsSelection()) {
  const suggestion = AimReadStore.nextFriendsRoundAndMode(friendsRowsForEpisode(selection));
  document.getElementById("friends-round").value = suggestion.round;
  renderFriendsModeOptions(suggestion.mode);
  return suggestion;
}

function renderFriendsModeOptions(selectedMode = "") {
  const select = document.getElementById("friends-mode");
  const requestedMode = selectedMode || select.value;
  const modes = [];
  const seen = new Set();
  [...FRIENDS_MODES, ...profileRows("video_sessions").map(item => item.mode), requestedMode].forEach(mode => {
    const rawMode = String(mode || "").trim();
    const normalizedMode = AimReadStore.normalizeFriendsMode(rawMode);
    if (!rawMode || seen.has(normalizedMode)) return;
    seen.add(normalizedMode);
    modes.push(rawMode);
  });
  select.innerHTML = modes.map(mode =>
    `<option value="${escapeAttr(mode)}">${escapeHtml(friendsModeLabel(mode))}</option>`
  ).join("");
  const normalizedRequested = AimReadStore.normalizeFriendsMode(requestedMode);
  const matchingMode = modes.find(mode => AimReadStore.normalizeFriendsMode(mode) === normalizedRequested);
  if (matchingMode) select.value = matchingMode;
}

function friendsModeLabel(mode) {
  const rawMode = String(mode || "").trim();
  const normalizedMode = AimReadStore.normalizeFriendsMode(rawMode);
  const configuredLabels = CONFIG.friends?.modeLabels || {};
  return configuredLabels[rawMode] || configuredLabels[normalizedMode] || FRIENDS_MODE_LABELS[normalizedMode] || rawMode || "Unknown mode";
}

function resetFriendsLocalDateTime(time = Date.now()) {
  document.getElementById("friends-date").value = AimReadStore.dateKey(time);
  document.getElementById("friends-time").value = AimReadStore.timeKey(time);
}

function setFriendsSaveButtonsDisabled(disabled) {
  document.getElementById("friends-save-next").disabled = Boolean(disabled);
  document.getElementById("friends-save-only").disabled = Boolean(disabled);
}

function renderAdvanced() {
  document.getElementById("setting-focus").checked = Boolean(state.settings.focus);
  document.getElementById("setting-recall").checked = Boolean(state.settings.recall);
  document.getElementById("extension-version").textContent = `Version: V${POPUP_DISPLAY_VERSION} Stable`;
  document.getElementById("debug-mode").textContent = `Debug mode: ${CONFIG.debug ? "ON" : "OFF"}`;
  document.getElementById("clear-test-data").hidden = !CONFIG.debug;
  renderDiagnostics(state.diagnostics);
}

async function runDiagnostics() {
  const button = document.getElementById("run-diagnostics");
  button.disabled = true;
  document.getElementById("diagnostics-status").textContent = "Running local diagnostics...";
  try {
    state.diagnostics = await AimReadStore.getLocalDiagnostics();
    renderDiagnostics(state.diagnostics);
  } catch (error) {
    state.diagnostics = null;
    renderDiagnostics(null);
    document.getElementById("diagnostics-status").textContent = "Diagnostics unavailable.";
    console.warn("[AimReaderTracker] local diagnostics failed", error);
  } finally {
    button.disabled = false;
  }
}

function renderDiagnostics(diagnostics) {
  const status = document.getElementById("diagnostics-status");
  const summary = document.getElementById("diagnostics-summary");
  const download = document.getElementById("download-diagnostics");
  if (!diagnostics) {
    status.textContent = "Not run";
    delete status.dataset.status;
    summary.hidden = true;
    download.disabled = true;
    return;
  }
  const labels = { healthy: "Healthy", warning: "Warning", blocked: "Blocked" };
  status.textContent = labels[diagnostics.status] || "Warning";
  status.dataset.status = diagnostics.status || "warning";
  summary.hidden = false;
  download.disabled = false;
  document.getElementById("diagnostics-revision").textContent = String(diagnostics.storage_revision || 0);
  document.getElementById("diagnostics-recovery").textContent = diagnostics.recovery_pending
    ? `${diagnostics.recovery_state} (pending)`
    : diagnostics.recovery_state;
  document.getElementById("diagnostics-size").textContent = formatStorageBytes(diagnostics.storage_bytes_in_use);
  document.getElementById("diagnostics-issues").textContent = String(diagnostics.issues?.total || 0);
  document.getElementById("diagnostics-collections").textContent = Object.entries(diagnostics.collection_counts || {})
    .map(([collection, count]) => `${collection}: ${count}`)
    .join(" | ");
}

function formatStorageBytes(value) {
  const bytes = Math.max(0, Number(value) || 0);
  if (bytes < 1024) return `${Math.floor(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function diagnosticDownloadPayload(diagnostics) {
  const source = diagnostics || {};
  return {
    format_version: source.format_version,
    generated_at: source.generated_at,
    plugin_version: source.plugin_version,
    internal_data_version: source.internal_data_version,
    export_format_version: source.export_format_version,
    active_profile_id: source.active_profile_id,
    storage_revision: source.storage_revision,
    recovery_state: source.recovery_state,
    recovery_pending: Boolean(source.recovery_pending),
    recent_verified_count: source.recent_verified_count,
    storage_bytes_in_use: source.storage_bytes_in_use,
    collection_counts: { ...(source.collection_counts || {}) },
    issues: {
      total: source.issues?.total || 0,
      by_code: { ...(source.issues?.by_code || {}) },
      by_collection: { ...(source.issues?.by_collection || {}) },
      descriptors: (source.issues?.descriptors || []).map(issue => ({
        code: issue.code,
        collection: issue.collection,
        count: issue.count,
        ...(issue.record_ref ? { record_ref: issue.record_ref } : {}),
        ...(issue.profile_id ? { profile_id: issue.profile_id } : {}),
        ...(issue.relationship ? { relationship: issue.relationship } : {})
      }))
    },
    status: source.status
  };
}

function downloadDiagnosticJson() {
  if (!state.diagnostics) return;
  const payload = diagnosticDownloadPayload(state.diagnostics);
  downloadText(
    `aim-reader-diagnostics-${AimReadStore.dateKey()}.json`,
    JSON.stringify(payload, null, 2),
    "application/json"
  );
  setAdvancedStatus("Diagnostic metadata downloaded.");
}

const settingSequence = {focus:0, recall:0};
const settingVersion = {focus:0, recall:0};

async function showCurrentSetting(key, sequence, receipt) {
  const current = await AimReadStore.readSetting(key);
  if (sequence !== settingSequence[key] || current.settings_revision < settingVersion[key]) return false;
  if (receipt && (receipt.library_generation !== current.library_generation ||
      receipt.settings_revision > current.settings_revision)) throw new Error("Setting unavailable");
  settingVersion[key] = current.settings_revision;
  state.settings[key] = current.value;
  document.getElementById("setting-" + key).checked = current.value;
  return true;
}

async function updateSetting(key, value) {
  const sequence = ++settingSequence[key];
  try {
    const saved = await AimReadStore.updateSetting(key, Boolean(value));
    if (sequence !== settingSequence[key] || !await showCurrentSetting(key, sequence, saved)) return;
    setAdvancedStatus(state.settings[key] === Boolean(value) ?
      "Setting confirmed. / 已核对设置。" : "Showing the current setting. / 已显示当前设置。");
  } catch {
    if (sequence !== settingSequence[key]) return;
    try { await showCurrentSetting(key, sequence); }
    catch { if (sequence === settingSequence[key]) document.getElementById("setting-" + key).checked = state.settings[key]; }
    if (sequence === settingSequence[key]) setAdvancedStatus("Change not confirmed. Reopen to check. / 修改未确认，请重新打开核对。");
    return;
  }
  try {
    const tab = await getActiveTab();
    if (tab?.id) await chrome.tabs.sendMessage(tab.id, { type: "AIMREAD_SET_SETTING" });
  } catch {
    // The page may have closed. Local storage remains authoritative.
  }
}

function bindBackupControls() {
  const open = document.getElementById("open-backup");
  const tools = document.getElementById("backup-tools");
  open.hidden = location.hash === "#backup";
  tools.hidden = !open.hidden;
  open.addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("popup.html") + "#backup" }));
  if (tools.hidden) return;
  tools.parentElement.prepend(tools);
  const input = document.getElementById("backup-file");
  const restore = document.getElementById("restore-empty");
  const status = document.getElementById("backup-status");
  let snapshot = null;
  input.addEventListener("change", async () => {
    snapshot = null;
    restore.disabled = true;
    const file = input.files[0];
    if (!file) { status.textContent = "请选择自己的完整 JSON 备份。"; return; }
    input.disabled = true;
    status.textContent = "正在本机检查…";
    try {
      if (file.size > 48 * 1024 * 1024) throw new Error();
      const backup = JSON.parse(await file.text());
      const {counts: c, settings} = await AimReadStore.inspectBackup(backup);
      const result = await chrome.runtime.sendMessage({type: "AIMREAD_CHECK_BACKUP", backup});
      const info = `词卡 ${c.words} · 阅读 ${c.reading_sessions} · Friends ${c.video_sessions} · 复习 ${c.review_tasks}。`;
      const note = settings ? "包含专注与回忆设置。" : "旧版文件不含设置和校验和。";
      if (result?.ok) {
        snapshot = backup;
        restore.disabled = false;
        status.textContent = info + note + "当前为空库，可恢复。";
      } else if (result?.reason === "occupied") {
        status.textContent = info + note + "当前已有数据、设置或写入日志，仅检查，未覆盖。";
      } else throw new Error();
    } catch {
      status.textContent = "无法确认记录完整性或复习轮次。请保留原库和原始全量 JSON，未写入。";
    } finally {
      input.disabled = false;
    }
  });
  restore.addEventListener("click", async event => {
    if (!event.isTrusted || !snapshot || restore.disabled) return;
    const backup = snapshot;
    snapshot = null;
    restore.disabled = true;
    input.disabled = true;
    status.textContent = "正在恢复并回读…";
    try {
      const result = await chrome.runtime.sendMessage({type: "AIMREAD_RESTORE_EMPTY", backup});
      if (result?.ok) {
        status.textContent = "已恢复并逐项核对。请关闭此页，刷新原文并重新打开学习面板。";
        document.querySelectorAll("button, input, select, textarea").forEach(el => el.disabled = true);
        state.restored = true;
      } else if (result?.reason === "occupied") {
        status.textContent = "目标已有内容，恢复已取消。";
      } else throw new Error();
    } catch {
      status.textContent = "恢复未确认。请先检查本地诊断和剩余容量，勿重复导入。";
    } finally {
      input.value = "";
      input.disabled = Boolean(state.restored);
    }
  });
}

async function exportCurrentJson() {
  debugLog("export started", "json");
  try {
    const {backup, restorable} = await AimReadStore.checkedBackup();
    downloadText(`aim-reader-learning-${AimReadStore.dateKey()}.json`, JSON.stringify(backup, null, 2), "application/json");
    setAdvancedStatus(restorable ? "Download requested. Check the saved file before relying on it."
      : "Archive only. / 文件仅供留存，记录异常，不能自动恢复。");
  } catch {
    setAdvancedStatus("Backup unavailable. Check local diagnostics and try again.");
  }
}

async function exportCsvFiles() {
  debugLog("export started", "csv");
  const data = await AimReadStore.getData();
    downloadText(`words-${AimReadStore.dateKey()}.csv`, csvFromRows(wordsCsvRows(data.words), ["date", "expression", "word", "memory_level", "use_case", "hint", "original_sentence", "my_sentence", "sentence", "source_title", "source_url", "note", "created_at"]), "text/csv;charset=utf-8", true);
  downloadText(`friends_sessions-${AimReadStore.dateKey()}.csv`, csvFromRows(friendsCsvRows(data.video_sessions), ["date", "study_time", "show_name", "season", "episode", "round", "mode", "duration", "completed", "notes"]), "text/csv;charset=utf-8", true);
  downloadText(`review_tasks-${AimReadStore.dateKey()}.csv`, csvFromRows(reviewCsvRows(data.review_tasks), ["item_type", "review_stage", "review_due_date", "reviewed", "reviewed_at"]), "text/csv;charset=utf-8", true);
  debugLog("export completed", "csv");
  setAdvancedStatus("CSV files downloaded.");
}

async function backupToday() {
  debugLog("export started", "backup today");
  const data = await AimReadStore.getData();
  const today = AimReadStore.dateKey();
  const backup = {
    ...AimReadStore.buildExportPayload(data),
    date: today,
    words: data.words.filter(item => item.date === today),
    reading_sessions: data.reading_sessions.filter(item => item.date === today),
    video_sessions: data.video_sessions.filter(item => item.date === today),
    review_tasks: data.review_tasks.filter(task =>
      task.created_date === today ||
      dateKeyFromIso(task.review_due_date) === today ||
      dateKeyFromIso(task.reviewed_at) === today
    ),
    daily_stats: [AimReadStore.statsForDate(data, today)]
  };
  downloadText(`aim-reader-backup-${today}.json`, JSON.stringify(backup, null, 2), "application/json");
  debugLog("export completed", "backup today");
  setAdvancedStatus("Today-only backup downloaded.");
}

async function clearTestData() {
  if (!CONFIG.debug) {
    setAdvancedStatus("Clear test data is available only in debug mode.");
    return;
  }
  if (!confirm("Clear only records explicitly marked as test data? Production data will not be removed.")) {
    setAdvancedStatus("Clear test data cancelled.");
    return;
  }
  const confirmation = prompt("Clear only records explicitly marked as test data. Type CLEAR TEST DATA to continue.");
  if (confirmation !== "CLEAR TEST DATA") {
    setAdvancedStatus("Clear test data cancelled.");
    return;
  }
  const cleared = await AimReadStore.clearTestData();
  await loadState();
  renderAll();
  await notifyActiveAimReaderDataRefresh();
  setAdvancedStatus(`Cleared ${cleared} test record(s).`);
}

function wordsCsvRows(rows) {
  return rows.map(item => ({
    date: item.date,
    expression: item.expression || item.word,
    word: item.word,
    memory_level: item.memory_level,
    use_case: item.use_case || item.meaning,
    hint: item.hint,
    original_sentence: item.original_sentence,
    my_sentence: item.my_sentence,
    sentence: item.sentence,
    source_title: item.source_title,
    source_url: item.source_url,
    note: item.note,
    created_at: item.created_at
  }));
}

function friendsCsvRows(rows) {
  return rows.map(item => ({
    date: item.date,
    study_time: item.study_time || "",
    show_name: item.show_name,
    season: item.season,
    episode: item.episode,
    round: item.round,
    mode: item.mode,
    duration: item.duration_minutes,
    completed: item.completed,
    notes: item.notes
  }));
}

function reviewCsvRows(rows) {
  return rows.map(item => ({
    item_type: item.item_type,
    review_stage: item.review_stage,
    review_due_date: item.review_due_date,
    reviewed: item.reviewed,
    reviewed_at: item.reviewed_at
  }));
}

function csvFromRows(rows, fallbackHeaders = []) {
  const headers = rows.length ? Object.keys(rows[0]) : fallbackHeaders;
  if (!headers.length) return "";
  return [
    headers.join(","),
    ...rows.map(row => headers.map(header => csvCell(row[header])).join(","))
  ].join("\n");
}

function csvCell(value) {
  if (value == null) return "";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadText(filename, text, type, bom = false) {
  const blob = new Blob([bom ? "\ufeff" + text : text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function latestVideoSession() {
  return latestFriendsStudySession(profileRows("video_sessions").filter(item =>
    !AimReadStore.isFriendProgressDeleted(item)
  ));
}

function latestFriendsStudySession(rows = []) {
  return (Array.isArray(rows) ? rows : [])
    .map((item, sourceIndex) => ({ item, sourceIndex, recency: friendsStudyRecency(item) }))
    .sort(compareFriendsStudyRecency)[0]?.item || null;
}

function friendsStudyRecency(item = {}) {
  const validDate = AimReadStore.isValidLocalDateKey(item.date);
  const validTime = AimReadStore.isValidLocalStudyTime(item.study_time);
  const createdAt = Date.parse(item.created_at || "");
  return {
    validDate,
    dateValue: validDate ? Number(String(item.date).replace(/-/g, "")) : 0,
    validTime,
    timeValue: validTime
      ? (Number(String(item.study_time).slice(0, 2)) * 60) + Number(String(item.study_time).slice(3, 5))
      : 0,
    createdAt: Number.isFinite(createdAt) ? createdAt : Number.NEGATIVE_INFINITY,
    stableId: String(item.id || "")
  };
}

function compareFriendsStudyRecency(a, b) {
  if (a.recency.validDate !== b.recency.validDate) return a.recency.validDate ? -1 : 1;
  if (a.recency.validDate && a.recency.dateValue !== b.recency.dateValue) {
    return b.recency.dateValue - a.recency.dateValue;
  }
  if (a.recency.validDate && a.recency.validTime && b.recency.validTime && a.recency.timeValue !== b.recency.timeValue) {
    return b.recency.timeValue - a.recency.timeValue;
  }
  if (a.recency.createdAt !== b.recency.createdAt) return b.recency.createdAt - a.recency.createdAt;
  const idOrder = a.recency.stableId.localeCompare(b.recency.stableId);
  return idOrder || a.sourceIndex - b.sourceIndex;
}

function findReviewItem(task) {
  if (task.item_type === "episode") return profileRows("video_sessions").find(item => item.id === task.item_id);
  if (task.item_type === "article") return profileRows("reading_sessions").find(item => item.id === task.item_id);
  return profileRows("words").find(item => item.id === task.item_id);
}

function isLearningReviewTask(task) {
  return task?.item_type !== "episode" && task?.item_type !== "article";
}

function reviewItemLabel(task, item) {
  if (task.item_type === "episode") return item ? `${item.show_name} S${pad(item.season)}E${pad(item.episode)} R${item.round}` : "Episode";
  if (task.item_type === "article") return item?.source_title || "Article";
  return item?.word || "Word";
}

function nextReviewStage(stageId, item) {
  const sequence = reviewSequenceForItem(item);
  if (!sequence.length) return "";
  const index = sequence.indexOf(stageId);
  if (index < 0) return sequence[0] || "";
  return sequence[index + 1] || "";
}

function reviewSequenceForItem(item) {
  const level = normalizeMemoryLevel(item?.memory_level || "B");
  if (level === "C") return [];
  return ["D0", "D1", "D3", "D7", "D14"];
}

function normalizeMemoryLevel(level) {
  const value = String(level || "B").trim().toUpperCase();
  return ["A", "B", "C"].includes(value) ? value : "B";
}

function sortByDueDate(a, b) {
  return new Date(a.review_due_date).getTime() - new Date(b.review_due_date).getTime();
}

function normalizeWordObject(data = {}) {
  const sentence = AimReadStore.normalizeText(data.sentence || data.original_sentence || "");
  const sourceUrl = data.source_url || "";
  return {
    word: AimReadStore.normalizeText(data.word || data.text || ""),
    expression: AimReadStore.normalizeText(data.expression || data.word || data.text || ""),
    sentence,
    original_sentence: AimReadStore.normalizeText(data.original_sentence || sentence),
    context: AimReadStore.normalizeText(data.context || sentence),
    my_sentence: AimReadStore.normalizeText(data.my_sentence || ""),
    use_case: AimReadStore.normalizeText(data.use_case || data.meaning || ""),
    meaning: AimReadStore.normalizeText(data.meaning || data.use_case || ""),
    memory_level: data.memory_level || "",
    source_title: cleanSourceTitle(data.source_title),
    source_url: sourceUrl,
    note: data.note || ""
  };
}

function cleanSourceTitle(value) {
  return AimReadStore.normalizeText(value || "");
}

function popupSourceHostname(url) {
  try {
    return new URL(url || "").hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function isGenericSourceTitle(value, url = "") {
  const title = cleanSourceTitle(value).toLowerCase();
  if (!title) return true;
  const host = popupSourceHostname(url).toLowerCase();
  return [
    "untitled",
    "unknown source",
    "aim reader",
    "aim-read",
    "aim-read.top",
    "aim reader learning tracker"
  ].includes(title) || Boolean(host && title === host);
}

function bestSourceTitle(dataTitle, tabTitle, sourceUrl) {
  const dataClean = cleanSourceTitle(dataTitle);
  const tabClean = cleanSourceTitle(tabTitle);
  if (dataClean && !isGenericSourceTitle(dataClean, sourceUrl)) return dataClean;
  if (tabClean && !isGenericSourceTitle(tabClean, sourceUrl)) return tabClean;
  return dataClean || tabClean || popupSourceHostname(sourceUrl) || "Untitled";
}

function displaySourceTitle(item = {}) {
  const {title, url: sourceUrl} = AimReadStore.cardSource(item);
  if (title && !isGenericSourceTitle(title, sourceUrl)) return title;
  return popupSourceHostname(sourceUrl) || title || "Untitled";
}

function speakText(text) {
  const clean = AimReadStore.normalizeText(text || "");
  if (!clean) return;
  const requestId = ++popupSpeechRequestId;
  void loadSpeechModule()
    .then(async speech => {
      if (requestId !== popupSpeechRequestId) return { speech, started: null };
      return { speech, started: await speech.speak(clean) };
    })
    .then(result => {
      if (result?.started === false && requestId === popupSpeechRequestId) {
        setCaptureStatus(speechFailureMessage(result.speech));
      }
    })
    .catch(() => {
      if (requestId === popupSpeechRequestId) {
        setCaptureStatus(GENERIC_SPEECH_UNAVAILABLE_MESSAGE);
      }
    });
}

function speechFailureMessage(speech) {
  try {
    if (speech?.getDiagnostics?.().blockedReason === NO_SAFE_LOCAL_VOICE_REASON) {
      return SAFE_LOCAL_VOICE_MESSAGE;
    }
  } catch {
    // Diagnostics are optional; retain the generic failure message.
  }
  return GENERIC_SPEECH_UNAVAILABLE_MESSAGE;
}

function loadSpeechModule() {
  if (speechModulePromise) return speechModulePromise;
  speechModulePromise = import(chrome.runtime.getURL("speech.js"))
    .then(() => {
      if (typeof globalThis.AimReadSpeech?.speak !== "function") {
        throw new Error("Speech module did not initialize.");
      }
      return globalThis.AimReadSpeech;
    })
    .catch(error => {
      speechModulePromise = null;
      throw error;
    });
  return speechModulePromise;
}

function cancelPopupOwnedSpeech() {
  popupSpeechRequestId += 1;
  if (!speechModulePromise) return;
  void speechModulePromise
    .then(speech => speech.cancelOwnedSpeech())
    .catch(() => undefined);
}

function registerPopupSpeechLifecycle(target) {
  target.addEventListener("pagehide", cancelPopupOwnedSpeech, { once: true });
}

function setSpeechModulePromiseForTest(promise) {
  speechModulePromise = promise;
}

function resetPopupSpeechTestState() {
  speechModulePromise = null;
  popupSpeechRequestId = 0;
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function renderWordItem(item) {
  const created = formatDateTime(item.created_at);
  const sourceTitle = displaySourceTitle(item);
  const {sentence} = AimReadStore.cardSource(item);
  return `
    <li title="${escapeAttr(sentence)}">
      <strong>${escapeHtml(item.word)}</strong>
      <small>${escapeHtml(sentence || "No sentence captured.")}</small>
      <em>${escapeHtml(sourceTitle)} ${created ? `| ${escapeHtml(created)}` : ""}</em>
    </li>
  `;
}

function setCaptureStatus(message) {
  document.getElementById("capture-status").textContent = message || "";
}

function setReviewStatus(message) {
  document.getElementById("review-status").textContent = message || "";
}

function setFriendsStatus(message) {
  document.getElementById("friends-status").textContent = message || "";
}

function setAdvancedStatus(message) {
  document.getElementById("advanced-status").textContent = message || "";
}

function debugLog(...args) {
  if (CONFIG.debug) console.log("[AimReaderTracker]", ...args);
}

function formatSaveError(error) {
  const text = error?.message || String(error || "");
  if (text.includes("Receiving end does not exist")) {
    return "The page is not ready for capture. Open or refresh an Aim Reader page, then try again.";
  }
  if (text.includes("Could not establish connection") || text.includes("message port closed")) {
    return "Could not reach the extension content script. Refresh the page, then try again.";
  }
  if (text.includes("Extension context invalidated")) {
    return "Extension was reloaded. Refresh the page, then try again.";
  }
  if (text.includes("Cannot access")) {
    return "The extension cannot access this page. Try an Aim Reader reading page.";
  }
  return text || "Could not complete the action. Please refresh the page and try again.";
}

function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day} ${hour}:${minute}`;
}

function dateKeyFromIso(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : AimReadStore.dateKey(date.getTime());
}

function nowIso() {
  return new Date().toISOString();
}

function uid(prefix) {
  if (typeof globalThis.crypto?.randomUUID === "function") return `${prefix}_${globalThis.crypto.randomUUID()}`;
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
    return `${prefix}_${Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("")}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}_${Math.random().toString(16).slice(2)}`;
}

function pad(value) {
  return String(value || 0).padStart(2, "0");
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, "&#096;");
}
