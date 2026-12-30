"use strict";

(function reviewWorkspace() {
  const STORE = globalThis.AimReadStore;
  const CONFIG = globalThis.AIMREAD_CONFIG || {};
  const TEST_MODE = globalThis.__AIMREAD_REVIEW_TEST_MODE__ === true;
  const NO_SAFE_LOCAL_VOICE_REASON = "no-trusted-local-english-voice";
  const SAFE_LOCAL_VOICE_MESSAGE = "No safe local English voice is available. Install or download an English system voice, then reload Chrome. / 未找到安全的本地英语语音。请先安装或下载系统英语语音，然后重新加载 Chrome。";
  const GENERIC_SPEECH_UNAVAILABLE_MESSAGE = "Pronunciation is unavailable in this browser.";
  const UNSUPPORTED_LANGUAGE_MESSAGE = "Pronunciation is unavailable for this language. / 当前语言暂不支持安全朗读。";
  const GENERIC_SOURCE_TITLES = new Set([
    "aim reader",
    "aim reader article",
    "article",
    "reading",
    "source article",
    "untitled",
  ]);

  const state = {
    data: null,
    queue: [],
    sessionTotal: 0,
    completed: 0,
    processing: false,
    invalidParentCount: 0,
    revealedTaskIds: new Set(),
  };

  const elements = {};

  function normalizeText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function localDateKey(time = Date.now()) {
    if (STORE && typeof STORE.dateKey === "function") {
      return STORE.dateKey(time);
    }
    const date = new Date(time);
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
  }

  function endOfLocalDay(time = Date.now()) {
    const date = new Date(time);
    date.setHours(23, 59, 59, 999);
    return date.getTime();
  }

  function stages() {
    const source = STORE && Array.isArray(STORE.stages) ? STORE.stages : CONFIG.reviewStages;
    return Array.isArray(source) && source.length
      ? source.map((stage) => ({
          id: normalizeText(stage.id),
          offsetDays: Number(stage.offsetDays ?? stage.offset) || 0,
          hour: Number(stage.hour ?? 9),
          minute: Number(stage.minute ?? 0),
        }))
      : [
          { id: "D0", offsetDays: 0, hour: 21, minute: 0 },
          { id: "D1", offsetDays: 1, hour: 9, minute: 0 },
          { id: "D3", offsetDays: 3, hour: 9, minute: 0 },
          { id: "D7", offsetDays: 7, hour: 9, minute: 0 },
          { id: "D14", offsetDays: 14, hour: 9, minute: 0 },
        ];
  }

  function profileRows(collection, data = state.data) {
    if (!data) return [];
    if (STORE && typeof STORE.recordsForProfile === "function") {
      return STORE.recordsForProfile(data, collection);
    }
    return Array.isArray(data[collection]) ? data[collection] : [];
  }

  function allLearningItems(data) {
    return profileRows("words", data);
  }

  function findReviewItem(task, data = state.data) {
    if (!task || !data) return null;
    if (typeof task.item_id !== "string" || !task.item_id) return null;
    return allLearningItems(data).find((row) => row && row.id === task.item_id) || null;
  }

  function reviewLabel(task, item) {
    const expression = normalizeText((item && item.expression) || (task && task.expression));
    const word = normalizeText((item && item.word) || (task && task.word));
    const type = normalizeText((item && item.item_type) || (task && task.item_type)).toLowerCase();
    if (expression && (type === "expression" || expression.split(/\s+/).length > 1)) return expression;
    return word || expression;
  }

  function dedupeReviewTasks(tasks, data = state.data) {
    const result = [];
    for (const task of STORE.distinctReviewTasks(tasks)) {
      const item = findReviewItem(task, data);
      const label = reviewLabel(task, item);
      if (item && label) result.push({ task, item, label });
    }
    return result;
  }

  function buildReviewQueue(data, time = Date.now()) {
    const cutoff = endOfLocalDay(time);
    const tasks = profileRows("review_tasks", data)
      .filter((task) => {
        const type = normalizeText(task && task.item_type).toLowerCase();
        const due = Date.parse(task && task.review_due_date);
        return type !== "episode" && type !== "article" &&
          !task.reviewed && !task.archived &&
          Number.isFinite(due) && due <= cutoff;
      })
      .sort((left, right) => Date.parse(left.review_due_date) - Date.parse(right.review_due_date));
    return dedupeReviewTasks(tasks, data);
  }

  function invalidParentTaskCount(data, time = Date.now()) {
    const cutoff = endOfLocalDay(time);
    return profileRows("review_tasks", data).filter((task) => {
      const type = normalizeText(task && task.item_type).toLowerCase();
      const due = Date.parse(task && task.review_due_date);
      return type !== "episode" && type !== "article" &&
        !task.reviewed && !task.archived &&
        Number.isFinite(due) && due <= cutoff &&
        !findReviewItem(task, data);
    }).length;
  }

  function firstValue(sources, keys) {
    for (const source of sources) {
      if (!source) continue;
      for (const key of keys) {
        const value = normalizeText(source[key]);
        if (value) return value;
      }
    }
    return "";
  }

  function safeHttpUrl(value) {
    const text = normalizeText(value);
    if (!text) return "";
    try {
      const parsed = new URL(text);
      return !parsed.username && !parsed.password && ["http:", "https:"].includes(parsed.protocol) ? parsed.href : "";
    } catch (_) {
      return "";
    }
  }

  function formatDueDate(value) {
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    return new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }

  function detailEntries(entry) {
    if (!entry) return [];
    const { task, item, label } = entry;
    const sources = [item, task];
    const rows = [];
    const add = (name, value, url = "") => {
      const text = normalizeText(value);
      if (!text) return;
      rows.push({ name, value: text, url: safeHttpUrl(url) });
    };

    add("Translation / meaning", firstValue(sources, ["translation", "meaning", "use_case"]));
    add("English definition", firstValue(sources, ["english_definition", "definition"]));

    const expression = firstValue(sources, ["expression"]);
    if (expression && expression.toLowerCase() !== normalizeText(label).toLowerCase()) {
      add("Full expression", expression);
    }

    const {sentence, title: sourceTitle, url: sourceUrl} = STORE.cardSource(item);
    add("Source sentence", sentence);
    if (sourceTitle && !GENERIC_SOURCE_TITLES.has(sourceTitle.toLowerCase())) {
      add("Source article", sourceTitle, sourceUrl);
    } else if (safeHttpUrl(sourceUrl)) {
      add("Source article", safeHttpUrl(sourceUrl), sourceUrl);
    }

    const exposureValue = [item && item.exposure_count, item && item.encounter_count, item && item.count]
      .find((value) => Number.isFinite(Number(value)) && Number(value) >= 0);
    if (exposureValue !== undefined) add("Exposure count", String(Number(exposureValue)));

    const stage = normalizeText(task && (task.stage || task.review_stage)) ||
      normalizeText(item && item.review_schedule && item.review_schedule.current_stage);
    if (stage) add("Current stage", stage);
    const due = formatDueDate(task && task.review_due_date);
    if (due) add("Due date", due);
    return rows;
  }

  function completedStageIds(item) {
    const completed = item && item.review_schedule && item.review_schedule.completed_stages;
    if (!Array.isArray(completed)) return new Set();
    return new Set(completed.map((value) => normalizeText(value)).filter(Boolean));
  }

  function reviewStageState(entry) {
    const current = normalizeText(
      entry && entry.task && entry.task.review_stage,
    ) || normalizeText(
      entry && entry.item && entry.item.review_schedule && entry.item.review_schedule.current_stage,
    );
    const completed = completedStageIds(entry && entry.item);
    return stages().map((stage) => ({
      id: stage.id,
      state: stage.id === current ? "current" : completed.has(stage.id) ? "complete" : "future",
    }));
  }

  function calculateProgress(queueLength = state.queue.length) {
    const total = Math.max(0, state.sessionTotal);
    const completed = Math.min(total, Math.max(0, state.completed));
    const left = Math.max(0, queueLength);
    return {
      total,
      completed,
      left,
      position: total === 0 ? 0 : left > 0 ? Math.min(total, completed + 1) : total,
      value: total === 0 ? 0 : left > 0 ? completed : total,
      max: Math.max(1, total),
    };
  }

  function cacheElements() {
    [
      "status", "empty", "card", "word", "speak", "details-toggle", "details", "detail-list",
      "stage-row", "again", "hard", "good", "cards-left", "position", "progress", "close",
    ].forEach((id) => {
      elements[id] = document.getElementById(id);
    });
  }

  function setStatus(message, tone = "neutral") {
    if (!elements.status) return;
    elements.status.textContent = normalizeText(message);
    elements.status.dataset.tone = tone;
  }

  function setStatusElementForTest(element) {
    if (!TEST_MODE) return false;
    elements.status = element || null;
    return true;
  }

  function setActionDisabled(disabled) {
    [elements.again, elements.hard, elements.good].forEach((button) => {
      if (button) button.disabled = disabled;
    });
  }

  function currentEntry() {
    return state.queue[0] || null;
  }

  function renderDetails(entry, open) {
    if (!elements.details || !elements["details-toggle"] || !elements["detail-list"]) return;
    elements["detail-list"].replaceChildren();
    for (const row of detailEntries(entry)) {
      const container = document.createElement("div");
      container.className = "review-detail-row";
      const term = document.createElement("dt");
      term.textContent = row.name;
      const value = document.createElement("dd");
      if (row.url) {
        const link = document.createElement("a");
        link.href = row.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = row.value;
        value.append(link);
      } else {
        value.textContent = row.value;
      }
      container.append(term, value);
      elements["detail-list"].append(container);
    }
    elements.details.hidden = !open;
    elements["details-toggle"].setAttribute("aria-expanded", String(open));
  }

  function renderStages(entry) {
    if (!elements["stage-row"]) return;
    elements["stage-row"].replaceChildren();
    for (const stage of reviewStageState(entry)) {
      const node = document.createElement("span");
      node.className = `aimread-stage is-${stage.state}`;
      node.textContent = stage.id;
      node.setAttribute("aria-label", `${stage.id}: ${stage.state}`);
      elements["stage-row"].append(node);
    }
  }

  function renderProgress() {
    if (!elements.progress) return;
    const progress = calculateProgress();
    elements["cards-left"].textContent = `${progress.left} ${progress.left === 1 ? "card" : "cards"} left`;
    elements.position.textContent = progress.total ? `${progress.position} / ${progress.total}` : "0 / 0";
    elements.progress.max = progress.max;
    elements.progress.value = progress.value;
    elements.progress.setAttribute(
      "aria-valuetext",
      progress.total ? `${progress.completed} of ${progress.total} cards reviewed` : "No cards due",
    );
  }

  function render() {
    const entry = currentEntry();
    const hasEntry = Boolean(entry);
    if (elements.card) elements.card.hidden = !hasEntry;
    if (elements.empty) elements.empty.hidden = hasEntry;
    renderProgress();

    if (!entry) {
      if (state.invalidParentCount) {
        elements.empty.querySelector("h2").textContent = "Review unavailable";
        elements.empty.querySelector("p").textContent = "Some review cards could not be linked. Try again later.";
        setStatus("Review cards could not be linked.", "error");
        return;
      }
      setStatus(state.sessionTotal ? "Review complete." : "Nothing is due right now.", "success");
      return;
    }

    const taskId = normalizeText(entry.task && entry.task.id);
    const revealed = taskId ? state.revealedTaskIds.has(taskId) : false;
    elements.word.textContent = entry.label;
    renderStages(entry);
    renderDetails(entry, false);
    setActionDisabled(state.processing || !revealed);
    elements["details-toggle"].setAttribute(
      "aria-label",
      revealed ? `Show details for ${entry.label}` : `Reveal details for ${entry.label}`,
    );
    setStatus(state.processing ? "Saving review…" : "Open details before grading.");
  }

  function toggleDetails(forceOpen) {
    const entry = currentEntry();
    if (!entry || !elements.details) return;
    const taskId = normalizeText(entry.task && entry.task.id);
    const open = typeof forceOpen === "boolean" ? forceOpen : elements.details.hidden;
    if (open && taskId) state.revealedTaskIds.add(taskId);
    renderDetails(entry, open);
    setActionDisabled(state.processing || !state.revealedTaskIds.has(taskId));
    if (open) {
      setStatus("Details revealed. Choose a review result.");
      elements.details.focus();
    } else {
      elements["details-toggle"].focus();
    }
  }

  function cancelReviewOwnedSpeech() {
    return globalThis.AimReadSpeech?.cancelOwnedSpeech?.() || false;
  }

  function isSupportedEnglishSpeechLabel(value) {
    const text = normalizeText(value);
    const letters = text.match(/\p{Letter}/gu) || [];
    return letters.length > 0 && letters.every(letter => /\p{Script=Latin}/u.test(letter));
  }

  function speechFailureMessage(controller) {
    try {
      if (controller?.getDiagnostics?.().blockedReason === NO_SAFE_LOCAL_VOICE_REASON) {
        return SAFE_LOCAL_VOICE_MESSAGE;
      }
    } catch {
      // Diagnostics are optional; retain the generic failure message.
    }
    return GENERIC_SPEECH_UNAVAILABLE_MESSAGE;
  }

  async function speakCurrent() {
    const entry = currentEntry();
    const label = entry && entry.label;
    if (!label) {
      setStatus(GENERIC_SPEECH_UNAVAILABLE_MESSAGE, "error");
      return false;
    }

    if (!isSupportedEnglishSpeechLabel(label)) {
      setStatus(UNSUPPORTED_LANGUAGE_MESSAGE, "error");
      return false;
    }

    if (typeof globalThis.AimReadSpeech?.speak !== "function") {
      setStatus(GENERIC_SPEECH_UNAVAILABLE_MESSAGE, "error");
      return false;
    }
    try {
      const started = await globalThis.AimReadSpeech.speak(label);
      if (!started) setStatus(speechFailureMessage(globalThis.AimReadSpeech), "error");
      return started;
    } catch {
      setStatus(GENERIC_SPEECH_UNAVAILABLE_MESSAGE, "error");
      return false;
    }
  }

  async function applyReviewAction(action) {
    const entry = currentEntry();
    if (!entry || state.processing || !STORE || !["good", "hard", "again"].includes(action)) return false;
    const taskId = normalizeText(entry.task && entry.task.id);
    if (!taskId || !state.revealedTaskIds.has(taskId)) return false;

    state.processing = true;
    setActionDisabled(true);
    setStatus("Saving review…");
    try {
      if (action === "good") {
        await STORE.completeReviewTask(taskId, entry.task);
      } else if (action === "hard") {
        await STORE.markReviewTaskHard(taskId, entry.task);
      } else if (action === "again") {
        await STORE.markReviewTaskAgain(taskId, entry.task);
      }

      state.queue.shift();
      state.completed = Math.min(state.sessionTotal, state.completed + 1);
      if (!state.queue.length) {
        // A completed overdue stage can make its successor due today. Refresh
        // only at the end of this batch and require another explicit reveal.
        state.revealedTaskIds.clear();
        try {
          state.data = await STORE.getData();
          state.queue = buildReviewQueue(state.data);
          state.invalidParentCount = invalidParentTaskCount(state.data);
          state.sessionTotal = state.completed + state.queue.length;
        } catch {
          state.processing = false;
          elements.card.hidden = true;
          elements.empty.hidden = false;
          elements.empty.querySelector("h2").textContent = "Review saved";
          elements.empty.querySelector("p").textContent = "Reopen this page to check the remaining cards.";
          setStatus("Review saved. Could not refresh the queue.", "error");
          renderProgress();
          return true;
        }
      }
      state.processing = false;
      render();
      return true;
    } catch (error) {
      if (error.code === "STALE_REVIEW") {
        cancelReviewOwnedSpeech();
        state.revealedTaskIds.clear();
        state.queue = [];
        let message = error.message;
        try {
          state.data = await STORE.getData();
          state.queue = buildReviewQueue(state.data);
          state.invalidParentCount = invalidParentTaskCount(state.data);
        } catch {
          message = "Review changed. Reopen this page to refresh. / 卡片已变化，请重新打开复习页。";
        }
        state.processing = false;
        state.sessionTotal = state.completed + state.queue.length;
        render();
        setStatus(message, "error");
        return false;
      }
      state.processing = false;
      const rejected = ["QUOTA_EXCEEDED","STORAGE_WRITE_FAILED"].includes(error?.code);
      setStatus(rejected ? "Could not save this review. Please try again." :
        error?.message || "Check the queue before trying again. / 请先核对复习队列。", "error");
      setActionDisabled(!state.revealedTaskIds.has(taskId));
      return false;
    }
  }

  function bindEvents() {
    elements.close.addEventListener("click", () => {
      cancelReviewOwnedSpeech();
      globalThis.close();
    });
    elements.speak.addEventListener("click", () => void speakCurrent());
    elements["details-toggle"].addEventListener("click", () => toggleDetails());
    elements.details.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !elements.details.hidden) {
        event.preventDefault();
        event.stopPropagation();
        toggleDetails(false);
      }
    });
    elements.again.addEventListener("click", () => applyReviewAction("again"));
    elements.hard.addEventListener("click", () => applyReviewAction("hard"));
    elements.good.addEventListener("click", () => applyReviewAction("good"));
  }

  function resolveReviewTheme(search, prefersDark = false) {
    const requested = new URLSearchParams(search || "").get("theme");
    return requested === "light" || requested === "dark"
      ? requested
      : prefersDark ? "dark" : "light";
  }

  function applyTheme() {
    const prefersDark = Boolean(
      globalThis.matchMedia && globalThis.matchMedia("(prefers-color-scheme: dark)").matches,
    );
    document.body.dataset.theme = resolveReviewTheme(
      globalThis.location && globalThis.location.search,
      prefersDark,
    );
  }

  async function init() {
    cacheElements();
    applyTheme();
    bindEvents();
    setStatus("Loading review queue…");
    try {
      if (!STORE || typeof STORE.getData !== "function") throw new Error("Store unavailable");
      state.data = await STORE.getData();
      if (typeof STORE.repairMissingD0 === "function") {
        await STORE.repairMissingD0();
        state.data = await STORE.getData();
      }
      state.queue = buildReviewQueue(state.data);
      state.invalidParentCount = invalidParentTaskCount(state.data);
      state.sessionTotal = state.queue.length;
      render();
    } catch (_) {
      setStatus("Review data could not be loaded.", "error");
      elements.card.hidden = true;
      elements.empty.hidden = false;
      elements.empty.querySelector("h2").textContent = "Review unavailable";
      elements.empty.querySelector("p").textContent = "Close this page and try again.";
      renderProgress();
    }
  }

  const testHooks = {
    state,
    normalizeText,
    localDateKey,
    endOfLocalDay,
    stages,
    profileRows,
    allLearningItems,
    findReviewItem,
    reviewLabel,
    dedupeReviewTasks,
    buildReviewQueue,
    invalidParentTaskCount,
    safeHttpUrl,
    detailEntries,
    reviewStageState,
    calculateProgress,
    applyReviewAction,
    resolveReviewTheme,
    speakCurrent,
    cancelReviewOwnedSpeech,
    isSupportedEnglishSpeechLabel,
    speechFailureMessage,
    setStatusElementForTest,
  };

  globalThis.ReviewWorkspaceTestHooks = testHooks;
  if (!TEST_MODE) {
    globalThis.addEventListener("pagehide", cancelReviewOwnedSpeech, { once: true });
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init, { once: true });
    } else {
      init();
    }
  }
})();
