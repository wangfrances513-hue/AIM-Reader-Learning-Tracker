(() => {
  if (globalThis.__aimReaderTrackerInitialized) return;
  globalThis.__aimReaderTrackerInitialized = true;

  const CONFIG = globalThis.AIMREAD_CONFIG || {};
  const STORE = globalThis.AimReadStore;
  const READING_ACTIVITY_API = globalThis.AimReadReadingActivity;
  const IS_TOP_LEVEL_FRAME = (() => {
    try {
      return window.top === window;
    } catch {
      return false;
    }
  })();
  const APP_NAME = CONFIG.appName || "Aim Reader Learning Tracker";
  const SETTINGS_KEY = `${CONFIG.storageKey || "aimReaderLearningDataV2"}Settings`;
  const EXPORT_PREFIX = "aim-reader-learning";
  const PROGRESS_REQUIRED = "Enter the current article’s progress (0–100%). / 请手填本篇进度（0–100%）。";
  // Each tab has its own unsaved inputs. The URL indexes drafts only.
  // Neither the address nor a DOM attribute is evidence of paragraph ownership.
  const readingDrafts = new Map();
  // A save remains attached to its own immutable draft until both the
  // broker receipt and history read finish. Other routes stay independent.
  const readingSaves = new Map();
  const readingNotices = new Map();
  const READING_KEYS = ["title","url","count","time","progress","round","status"];
  const WORD_KEYS = ["word","original_sentence","my_sentence","use_case","note","source_title","source_url"];
  let wordDraft = null;
  let submittingWord = null;
  let wordNotice = "";
  let browserDocument = null;
  let observedRoot = null;
  let renderGeneration = 0;
  let selectionObserver = null;
  const HOME_READING_HINT = "Open an article to save a reading session. / 请打开文章后再保存阅读记录。";
  const STALE_READING_HINT = "Check the current article. Your earlier draft is kept on its page. / 请核对当前文章，原草稿保留在原文。";
  const MODES = CONFIG.friends?.modes || ["CN_SUB", "EN_SUB", "NO_SUB", "SPEED_REVIEW"];
  const SPEEDS = CONFIG.friends?.speeds || ["1.0x", "1.25x", "1.5x", "2.0x"];
  const FRIENDS_PRIMARY_MODES = Array.isArray(STORE?.friendsPrimaryModes)
    ? STORE.friendsPrimaryModes
    : ["CN_SUB", "EN_SUB", "NO_SUB"];
  const FRIENDS_SORT_MODES = ["latest", "earliest", "fewest"];
  const WORD_RE = /[A-Za-z][A-Za-z'-]*/g;
  const CONTENT_VERSION = CONFIG.versionName || "V1.3.6.3 Stable";
  const NO_SAFE_LOCAL_VOICE_REASON = "no-trusted-local-english-voice";
  const SAFE_LOCAL_VOICE_MESSAGE = "No safe local English voice is available. Install or download an English system voice, then reload Chrome. / 未找到安全的本地英语语音。请先安装或下载系统英语语音，然后重新加载 Chrome。";
  const GENERIC_SPEECH_UNAVAILABLE_MESSAGE = "Pronunciation is unavailable in this browser.";
  const BILINGUAL_LABELS = Object.freeze({
    "More details": "更多信息",
    "Today": "今日",
    "Words": "生词",
    "Reading": "阅读",
    "Friends": "老友记",
    "Reviews": "复习",
    "Save": "保存",
    "Speak": "朗读",
    "Save Reading": "保存阅读记录",
    "Review Queue": "复习队列",
    "Manual Add": "手动添加",
    "Reading History": "阅读历史",
    "Today details": "今日详情",
    "Check selection": "核对选词",
    "Use this URL": "填入当前网址",
    "Discard draft": "放弃草稿",
    "Total words": "文章总词数",
    "Minutes": "阅读分钟数",
    "Export JSON": "导出 JSON",
    "Export CSV": "导出 CSV",
    "Check backup": "检查备份",
    "Expression / word": "单词或短语",
    "Original sentence": "原句",
    "My sentence": "我的例句",
    "Use case": "使用场景",
    "Note": "备注",
    "Notes": "备注",
    "Source title": "来源标题",
    "Source URL": "来源网址",
    "Save Manual Card": "保存手动卡片",
    "Search words / expressions": "搜索单词或短语",
    "Check selection": "保存当前选中内容",
    "Word / expression": "单词或短语",
    "Memory level": "记忆等级",
    "Sentence / original sentence": "句子 / 原句",
    "Save Card": "保存卡片",
    "Title": "标题",
    "Reading progress %": "阅读进度 %",
    "Reading round": "阅读轮次",
    "Completion status": "完成状态",
    "Save reading record": "保存阅读记录",
    "Season": "季",
    "Episode": "集",
    "Round": "轮次",
    "Mode": "字幕模式",
    "Date": "日期",
    "Time": "时间",
    "Study time": "时间",
    "Speed": "倍速",
    "Minutes": "学习时长",
    "Learning minutes": "学习时长",
    "Completed": "已完成",
    "completed": "已完成",
    "Partial": "部分完成",
    "partial": "部分完成",
    "Sort": "排序",
    "Save session": "保存记录",
    "Use next Round suggestion": "使用下一轮建议",
    "Add Next Round": "添加下一轮",
    "Edit latest": "编辑最近记录",
    "Edit": "编辑",
    "Cancel": "取消",
    "Delete": "删除",
    "History": "学习历史",
    "Bilingual": "双语字幕",
    "English": "英文字幕",
    "English subtitles": "英文字幕",
    "No subtitles": "无字幕",
    "Speed review": "倍速复习",
    "Other": "其他",
    "session": "学习次数",
    "sessions": "学习次数",
    "Latest": "最近学习",
    "All": "全部",
    "Latest first": "最新优先",
    "Earliest first": "最久未复习优先",
    "Fewest Rounds": "轮次最少",
    "Again": "重来",
    "Hard": "困难",
    "Good": "良好",
    "Reveal": "显示答案",
    "due": "待复习",
    "overdue": "已逾期",
    "done": "今日完成"
  });
  const AIM_READER_ARTICLE_ROOT_SELECTOR = 'article[data-reading-progress-root="true"]';
  const AIM_READER_ARTICLE_TITLE_SELECTOR = '[data-article-title="true"]';
  const TRACKER_OWNED_ROOT_SELECTOR = '[data-aim-tracker-root="true"], #aimread-panel, #aimread-toolbar, #aimread-selection-pop';
  const READING_READY_TIMEOUT_MS = 7000;
  const READING_ACTIVITY_EXCLUDED_SELECTOR = [
    '[data-aim-tracker-root="true"]',
    "#aimread-panel",
    "#aimread-toolbar",
    "#aimread-selection-pop",
    "aside",
    '[role="complementary"]',
    '[role="dialog"]',
    '[aria-modal="true"]',
    '[role="menu"]',
    '[role="listbox"]',
    "input",
    "textarea",
    "select",
    "button",
    '[contenteditable="true"]',
    ".annotation-scroll",
    '[class*="annotation" i]',
    '[class*="analysis" i]',
    '[class*="sidebar" i]',
    '[class*="side-bar" i]',
    '[class*="lookup" i]',
    '[class*="popover" i]'
  ].join(", ");

  const state = {
    data: null,
    settings: { focus: false, recall: false },
    articleRoot: null,
    selectedTab: "today",
    reviewFilter: "due",
    highlightToken: 0,
    wordPickerEnabled: false,
    revealedReviewIds: new Set(),
    renderedReviewTasks: new Map(),
    processingReviewIds: new Set(),
    processingFriendsDeletes: new Set(),
    friendsEdit: null,
    friendsSeasonFilter: "",
    friendsEpisodeFilter: "",
    friendsSort: "latest",
    friendsExpandedEpisodeKey: "",
    friendsSaving: false,
    friendsAddDraft: null,
    routeIdentity: "",
    routeEpoch: 0,
    readingFormRoute: "",
    selectionAnchor: null,
    routeCheckTimer: null,
    routeHandlersInstalled: false,
    lastProgressPercent: null,
    managedScrollContainer: null,
    progressFrame: null,
    selectionUnlockRoot: null,
    readingActivityClock: null,
    readingActivityEligible: false,
    readingActivityListenersInstalled: false,
    readingActivityDisplayTimer: null,
    readingActivityDisabledReason: "",
    reviewSidecarOpen: false,
    reviewSidecarDisplayed: null,
    reviewSidecarNeedsReveal: false,
    reviewSidecarSessionTotal: 0,
    reviewSidecarCompleted: 0,
    reviewSidecarRevealedTaskId: "",
    reviewSidecarDetailsOpen: false,
    reviewSidecarTrigger: null
  };

  function profileRows(collection) {
    return state.data ? STORE.recordsForProfile(state.data, collection) : [];
  }

  function handleExtensionContextError(error) {
    try {
      const message = String(error?.message || error || "");
      const nonFatal = [
        "Extension context invalidated",
        "Could not establish connection",
        "Receiving end does not exist",
        "The message port closed before a response was received"
      ].some(text => message.includes(text));

      if (nonFatal) {
        cleanupTransientRuntime();
        console.warn("[AimReaderTracker] extension context changed", message);
        return true;
      }

      if (message) console.error("[AimReaderTracker] unexpected extension error", error);
      return false;
    } catch (handlerError) {
      console.error("[AimReaderTracker] error handler failed", handlerError);
      return false;
    }
  }

  function safeStorageGet(keys) {
    return new Promise((resolve, reject) => {
      try {
        if (typeof chrome === "undefined" || !chrome.storage?.local) {
          resolve({});
          return;
        }

        chrome.storage.local.get(keys, result => {
          const error = chrome.runtime?.lastError;
          if (error) {
            reject(error);
            return;
          }
          resolve(result || {});
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  if (globalThis.__AIMREAD_CONTENT_TEST_MODE__) {
    globalThis.AimReadContentTestHooks = {
      state,
      initializeRouteState,
      handleInput,
      installRouteChangeHandling,
      cleanupTransientRuntime,
      renderReading,
      renderToday,
      isTopLevelFrame: IS_TOP_LEVEL_FRAME,
      initializeReadingActivity,
      installReadingActivityListeners,
      removeReadingActivityListeners,
      syncReadingActivityEligibility,
      isReadingActivityEligible,
      hasMeaningfulReadingContent,
      isReadingContentTarget,
      handleWindowScroll,
      handleManagedScroll,
      handleReadingPointerActivity,
      handleReadingWheelActivity,
      handleReadingNavigationKey,
      handleReadingVisibilityChange,
      handleReadingWindowBlur,
      handleReadingWindowFocus,
      handleReadingPageHide,
      noteReadingActivity,
      resetReadingActivityForRoute,
      cleanupReadingActivity,
      safeReadingActivitySnapshot,
      buildReadingDurationPayload,
      commitReadingSession,
      readingTimingStatus,
      readingDurationSource,
      formatActiveDuration,
      isReadingNavigationKey,
      isClearlyNonReadingRoute,
      friendsMinutesForDate,
      formatFriendsLearningTime,
      readingDurationMinutes,
      readingMinutesForDate,
      todayLearningMinutesForDate,
      learningTimeTrendValues,
      detectArticleRoot,
      visibleArticleTitle,
      normalizeWordSearchQuery,
      getWordSearchMatchRank,
      rankWordSearchRecords,
      wordDisplayTerm,
      wordDisplayDate,
      wordRepetitionCount,
      wordDetailsRegionId,
      wordRowHtml,
      toggleWordCardDetails,
      bilingualLabels: BILINGUAL_LABELS,
      bilingualLabelHtml,
      bilingualAccessibleName,
      bilingualStatusHtml,
      setBilingualControlLabel,
      renderFriends,
      allFriendsHistoryForProfile,
      allFriendsEntriesForProfile,
      friendsProgressEntries,
      friendsEpisodeKey,
      friendsStudyRecency,
      compareFriendsSessionRecency,
      compareFriendsRecencyParts,
      friendsEpisodeAggregates,
      filterFriendsEpisodeAggregates,
      sortFriendsEpisodeAggregates,
      nextFriendsRoundAndMode,
      validFriendsLocalTime,
      friendsModeLabel,
      friendsModeOptions,
      friendsDuplicateExists,
      validateFriendsAdd,
      validateFriendsEdit,
      friendsHistoryPanelId,
      friendsEpisodeCardHtml,
      friendsHistoryRowHtml,
      friendsEditFormHtml,
      beginFriendsEdit,
      cancelFriendsEdit,
      saveFriendsEdit,
      friendsSessionDeleteConfirmationMessage,
      requestDeleteFriendSession,
      setFriendsExpandedEpisode,
      prefillFriendsAddFromEpisode,
      handleClick,
      handleFriendsPanelKeydown,
      sparklineSvg,
      localDateKeys,
      exposureTrendValues,
      reviewWorkloadTrendValues,
      savedCardsTrendValues,
      reviewSidecarLayout,
      findReviewSidecarItem,
      reviewSidecarQueue,
      reviewSidecarEntry,
      reviewSidecarDetailEntries,
      renderReviewSidecarDetails,
      safeReviewSourceUrl,
      openReviewSidecar,
      closeReviewSidecar,
      toggleReviewSidecarDetails,
      handleReviewSidecarAction,
      boundedReviewSidecarProgress,
      handleRuntimeMessage,
      handleClick,
      speak,
      speechFailureMessage
    };
  } else {
    init();
  }

  async function init() {
    try {
      if (!STORE) {
        console.error("[AimReaderTracker] storage.js was not loaded.");
        return;
      }
      injectShell();
      initializeRouteState();
      installRouteChangeHandling();
      const [context] = await Promise.all([
        chrome.runtime.sendMessage({type:"AIMREAD_DOCUMENT_CONTEXT"}).catch(() => null), loadAll()
      ]);
      if (context?.documentId) browserDocument = Object.freeze(context);
      refreshArticleRoot();
      initializeReadingActivity();
      installReadingActivityListeners();
      applyModes();
      renderPanel();
      highlightSavedWords();
      bindEvents();
      chrome.runtime.onMessage.addListener(handleRuntimeMessage);
      debugLog("content script loaded");
      debugLog("content ready", location.href);
    } catch (error) {
      if (!handleExtensionContextError(error)) console.error("[AimReaderTracker] content init failed", error);
    }
  }

  function initializeRouteState() {
    state.routeIdentity = currentRouteIdentity();
  }

  function currentRouteIdentity() {
    return location.href;
  }

  function installRouteChangeHandling() {
    if (state.routeHandlersInstalled) return;
    state.routeHandlersInstalled = true;
    // Page scripts and isolated content scripts do not share History method overrides.
    window.navigation?.addEventListener("currententrychange", scheduleRouteCheck);
    window.addEventListener("popstate", scheduleRouteCheck);
  }

  function scheduleRouteCheck() {
    // Even a same-URL history replacement retires an earlier selection.
    const nextIdentity = currentRouteIdentity();
    if (nextIdentity === state.routeIdentity) {
      state.routeEpoch += 1;
      retireSelection();
      return;
    }
    resetRouteState(nextIdentity);
    if (state.routeCheckTimer) clearTimeout(state.routeCheckTimer);
    state.routeCheckTimer = setTimeout(() => {
      state.routeCheckTimer = null;
      if (nextIdentity !== currentRouteIdentity()) return;
      refreshArticleRoot({ skipRouteCheck: true });
      scheduleProgressUpdate();
      const panel = document.getElementById("aimread-panel");
      if (state.data && panel?.classList.contains("aimread-open") &&
          (state.selectedTab === "today" || state.selectedTab === "reading")) {
        renderPanel();
      }
    }, 0);
  }

  function syncRouteState() {
    const nextIdentity = currentRouteIdentity();
    if (!state.routeIdentity) {
      state.routeIdentity = nextIdentity;
      return;
    }
    if (nextIdentity !== state.routeIdentity) {
      resetRouteState(nextIdentity);
    }
  }

  function resetRouteState(nextIdentity) {
    state.routeEpoch += 1;
    retireSelection();
    resetReadingActivityForRoute();
    cancelScheduledProgressUpdate();
    removeManagedScrollListener();
    disableWordPicker();
    removeSelectionUnlockCss();
    state.articleRoot?.classList.remove("aimread-article-root");
    state.articleRoot = null;
    state.lastProgressPercent = null;
    state.routeIdentity = nextIdentity;
    const progressEl = document.getElementById("aimread-progress");
    if (progressEl) progressEl.style.width = "0%";
  }

  function cleanupTransientRuntime() {
    retireSelection();
    readingDrafts.clear();
    readingSaves.clear();
    readingNotices.clear();
    wordDraft = null;
    submittingWord = null;
    wordNotice = "";
    if (state.pageEvents) chrome.storage?.onChanged?.removeListener(onSettingsChanged);
    state.pageEvents?.abort();
    state.pageEvents = null;
    clearTimeout(state.selectionTimer);
    state.selectionTimer = null;
    if (state.routeHandlersInstalled) {
      window.navigation?.removeEventListener("currententrychange", scheduleRouteCheck);
      window.removeEventListener("popstate", scheduleRouteCheck);
      state.routeHandlersInstalled = false;
    }
    cleanupReadingActivity("extension context invalidation");
    if (state.routeCheckTimer) clearTimeout(state.routeCheckTimer);
    state.routeCheckTimer = null;
    cancelScheduledProgressUpdate();
    removeManagedScrollListener();
    disableWordPicker();
    removeSelectionUnlockCss();
  }

  function initializeReadingActivity() {
    if (!IS_TOP_LEVEL_FRAME) {
      state.readingActivityDisabledReason = "child frame";
      return null;
    }
    if (!READING_ACTIVITY_API?.createReadingActivityClock) {
      state.readingActivityDisabledReason = "timer unavailable";
      console.warn("[AimReaderTracker] reading activity timer module unavailable");
      updateReadingTimingStatus();
      return null;
    }
    if (state.readingActivityClock) return state.readingActivityClock;

    try {
      state.readingActivityClock = READING_ACTIVITY_API.createReadingActivityClock({
        monotonicNow: () => performance.now(),
        wallNow: () => Date.now(),
        idleTimeoutMs: Number(CONFIG.reading?.activityIdleTimeoutMs)
      });
      state.readingActivityClock.setVisible(document.visibilityState === "visible");
      state.readingActivityClock.setFocused(typeof document.hasFocus === "function" ? document.hasFocus() : true);
      state.readingActivityDisabledReason = "";
      syncReadingActivityEligibility();
      return state.readingActivityClock;
    } catch (error) {
      state.readingActivityClock = null;
      state.readingActivityDisabledReason = "timer unavailable";
      console.warn("[AimReaderTracker] reading activity timer unavailable", error);
      updateReadingTimingStatus();
      return null;
    }
  }

  function installReadingActivityListeners() {
    if (!IS_TOP_LEVEL_FRAME || !state.readingActivityClock || state.readingActivityListenersInstalled) return false;
    state.readingActivityListenersInstalled = true;
    document.addEventListener("pointerdown", handleReadingPointerActivity, { passive: true });
    document.addEventListener("touchstart", handleReadingPointerActivity, { passive: true });
    document.addEventListener("wheel", handleReadingWheelActivity, { passive: true });
    document.addEventListener("visibilitychange", handleReadingVisibilityChange);
    window.addEventListener("blur", handleReadingWindowBlur);
    window.addEventListener("focus", handleReadingWindowFocus);
    window.addEventListener("pagehide", handleReadingPageHide);
    return true;
  }

  function removeReadingActivityListeners() {
    if (!state.readingActivityListenersInstalled) return false;
    document.removeEventListener("pointerdown", handleReadingPointerActivity);
    document.removeEventListener("touchstart", handleReadingPointerActivity);
    document.removeEventListener("wheel", handleReadingWheelActivity);
    document.removeEventListener("visibilitychange", handleReadingVisibilityChange);
    window.removeEventListener("blur", handleReadingWindowBlur);
    window.removeEventListener("focus", handleReadingWindowFocus);
    window.removeEventListener("pagehide", handleReadingPageHide);
    state.readingActivityListenersInstalled = false;
    return true;
  }

  function isClearlyNonReadingRoute() {
    const path = String(location.pathname || "").toLowerCase();
    const url = String(location.href || "").toLowerCase();
    if (!isAimDailyFeedPage()) return true;
    if (/\/(?:words?|search|settings?|account|profile|login|register|dashboard|library|lists?)(?:\/|$)/i.test(path)) return true;
    if (/[?&](?:q|query|search)=/i.test(url)) return true;
    return isWordsOrSearchPage();
  }

  function hasMeaningfulReadingContent() {
    if (!state.articleRoot?.isConnected || isClearlyNonReadingRoute()) return false;
    if (document.querySelector?.('.animate-shimmer, [aria-busy="true"]')) return false;
    if (document.querySelector?.('.paywall, [data-paywall], [class*="paywall" i]')) return false;

    const explicitEnglishParagraphs = document.querySelectorAll?.(
      '.article-paragraph[data-is-english="true"], .article-paragraph[data-paragraph-index], p.selectable-paragraph'
    ) || [];
    if (explicitEnglishParagraphs.length > 0) return true;

    const root = state.articleRoot;
    if (!root || root === document.body || root === document.documentElement) return false;
    const text = textWithoutTrackerUi(root);
    const minimumChars = Number(CONFIG.reading?.minArticleChars || 300);
    const paragraphCount = root.querySelectorAll?.("p").length || 0;
    return text.length >= minimumChars && paragraphCount > 0;
  }

  function isReadingActivityEligible() {
    return Boolean(IS_TOP_LEVEL_FRAME && state.readingActivityClock &&
      hasMeaningfulReadingContent());
  }

  function syncReadingActivityEligibility() {
    const eligible = isReadingActivityEligible();
    if (state.readingActivityEligible && !eligible) state.readingActivityClock?.pause("route unavailable");
    state.readingActivityEligible = eligible;
    updateReadingTimingStatus();
    return eligible;
  }

  function isReadingContentTarget(event) {
    const element = eventElement(event);
    if (!element || !state.readingActivityEligible) return false;
    if (element.closest?.(READING_ACTIVITY_EXCLUDED_SELECTOR)) return false;
    if (element.closest?.('[data-is-english="false"], [lang^="zh" i], [class*="translation" i]')) return false;
    if (element.closest?.('.article-paragraph[data-is-english="true"], .article-paragraph[data-paragraph-index], p.selectable-paragraph')) return true;
    return Boolean(state.articleRoot?.contains?.(element));
  }

  function noteReadingActivity(event, kind = "activity") {
    if (!state.readingActivityClock || event?.isTrusted !== true) return false;
    if (!state.readingActivityEligible && !syncReadingActivityEligibility()) return false;
    if ((kind === "pointer" || kind === "wheel") && !isReadingContentTarget(event)) return false;
    if (kind === "scroll" && event?.currentTarget && event.currentTarget !== window && event.currentTarget !== state.managedScrollContainer) {
      return false;
    }
    const accepted = state.readingActivityClock.activity();
    if (accepted) {
      scheduleReadingActivityDisplayRefresh();
      updateReadingTimingStatus();
    }
    return accepted;
  }

  function handleReadingPointerActivity(event) {
    return noteReadingActivity(event, "pointer");
  }

  function handleReadingWheelActivity(event) {
    return noteReadingActivity(event, "wheel");
  }

  function isReadingNavigationKey(event) {
    const key = String(event?.key || "");
    return ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " ", "Space", "Spacebar"].includes(key);
  }

  function handleReadingNavigationKey(event) {
    if (!isReadingNavigationKey(event) || event?.isTrusted !== true || event?.isComposing) return false;
    if (event.altKey || event.ctrlKey || event.metaKey) return false;
    if (isEditableTarget(event) || isInsideTrackerUI(event)) return false;
    const element = eventElement(event);
    if (element?.closest?.('aside, [role="complementary"], [role="dialog"], [aria-modal="true"], [role="menu"], [role="listbox"], [class*="popover" i]')) return false;
    return noteReadingActivity(event, "keyboard");
  }

  function handleReadingVisibilityChange() {
    if (!state.readingActivityClock) return;
    state.readingActivityClock.setVisible(document.visibilityState === "visible");
    updateReadingTimingStatus();
  }

  function handleReadingWindowBlur() {
    state.readingActivityClock?.setFocused(false);
    updateReadingTimingStatus();
  }

  function handleReadingWindowFocus() {
    state.readingActivityClock?.setFocused(true);
    updateReadingTimingStatus();
  }

  function handleReadingPageHide() {
    state.readingActivityClock?.pause("page hidden");
    globalThis.AimReadSpeech?.cancelOwnedSpeech?.();
    updateReadingTimingStatus();
  }

  function resetReadingActivityForRoute() {
    if (!state.readingActivityClock) return;
    state.readingActivityClock.pause("route change");
    state.readingActivityClock.reset();
    state.readingActivityClock.setVisible(document.visibilityState === "visible");
    state.readingActivityClock.setFocused(typeof document.hasFocus === "function" ? document.hasFocus() : true);
    state.readingActivityEligible = false;
    clearReadingActivityDisplayTimer();
    updateReadingTimingStatus();
  }

  function resetReadingActivityAfterVerifiedSave() {
    if (!state.readingActivityClock) return;
    state.readingActivityClock.reset();
    state.readingActivityClock.setVisible(document.visibilityState === "visible");
    state.readingActivityClock.setFocused(typeof document.hasFocus === "function" ? document.hasFocus() : true);
    clearReadingActivityDisplayTimer();
    syncReadingActivityEligibility();
  }

  function cleanupReadingActivity(reason = "cleanup") {
    state.readingActivityClock?.pause(reason);
    removeReadingActivityListeners();
    clearReadingActivityDisplayTimer();
    state.readingActivityClock = null;
    state.readingActivityEligible = false;
    state.readingActivityDisabledReason = reason;
    updateReadingTimingStatus();
  }

  function safeReadingActivitySnapshot() {
    try {
      const snapshot = state.readingActivityClock?.snapshot?.();
      if (!snapshot || !Number.isFinite(snapshot.activeDurationMs) || snapshot.activeDurationMs < 0) return null;
      return snapshot;
    } catch {
      return null;
    }
  }

  function snapshotIsoTimestamp(value) {
    if (!Number.isFinite(value) || value < 0) return null;
    try {
      return new Date(value).toISOString();
    } catch {
      return null;
    }
  }

  function buildReadingDurationPayload({ manualDurationValid, manualMinutes, estimateMinutes, snapshot } = {}) {
    const estimate = Math.max(0, Number(estimateMinutes) || 0);
    const estimateMs = minutesToMs(estimate);
    const reliable = Boolean(
      snapshot?.hasReliableActivity === true &&
      Number.isFinite(snapshot.activeDurationMs) &&
      snapshot.activeDurationMs >= 0
    );
    const activeMs = reliable ? Math.round(snapshot.activeDurationMs) : null;
    const autoMs = reliable ? activeMs : estimateMs;
    const payload = {
      reading_time: reliable ? Math.round(activeMs / 60000) : estimate,
      auto_duration_ms: autoMs,
      manual_duration_ms: 0,
      effective_duration_ms: autoMs,
      duration_source: reliable ? "active_timer_v1" : "estimate"
    };

    if (reliable) {
      payload.active_duration_ms = activeMs;
      const startedAt = snapshotIsoTimestamp(snapshot.firstActivityWallTimeMs);
      const endedAt = snapshotIsoTimestamp(snapshot.lastCountedWallTimeMs);
      if (startedAt) payload.reading_started_at = startedAt;
      if (endedAt && (!startedAt || Date.parse(endedAt) >= Date.parse(startedAt))) payload.reading_ended_at = endedAt;
    }

    if (manualDurationValid === true && Number.isFinite(manualMinutes) && manualMinutes >= 0) {
      const manualMs = minutesToMs(manualMinutes);
      payload.reading_time = manualMinutes;
      payload.manual_duration_ms = manualMs;
      payload.effective_duration_ms = manualMs;
      payload.duration_source = "manual";
    }
    return payload;
  }

  async function commitReadingSession(payload, draft) {
    const epoch = state.routeEpoch;
    const result = await STORE.saveReadingSession(payload);
    if (!result?.item?.id) throw new Error("Missing reading receipt.");
    if (state.routeEpoch === epoch && (!draft || readingDrafts.get(currentRouteIdentity()) === draft)) {
      // The optional display clock cannot invalidate a confirmed write.
      try { resetReadingActivityAfterVerifiedSave(); } catch { clearReadingActivityDisplayTimer(); }
    }
    return result;
  }

  function formatActiveDuration(milliseconds) {
    const totalSeconds = Math.max(0, Math.floor((Number(milliseconds) || 0) / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return minutes > 0 ? `${minutes}m ${String(seconds).padStart(2, "0")}s` : `${seconds}s`;
  }

  function readingTimingStatus() {
    if (isStaleReadingForm()) return { state: "paused", text: STALE_READING_HINT };
    const saving = readingSaves.get(state.readingFormRoute);
    if (saving) return { state: "paused", text: saving.label + " · Saving… / 正在保存，新的编辑请稍后提交。" };
    if (valueOf("aimread-reading-time") !== "") return { state: "manual", text: "Manual time / 已手填时长" };
    const snapshot = safeReadingActivitySnapshot();
    const hint = snapshot?.hasReliableActivity ? "Page activity / 本页活动 " + formatActiveDuration(snapshot.activeDurationMs) + ". " : "";
    return {state:"estimate", text:hint + "Blank uses an estimate. / 留空按总词数估算。"};
  }

  function updateReadingTimingStatus() {
    const status = document.querySelector?.("[data-reading-timer-status]");
    if (!status) return;
    const next = readingTimingStatus();
    status.textContent = next.text;
    status.dataset.state = next.state;
  }

  function clearReadingActivityDisplayTimer() {
    if (state.readingActivityDisplayTimer) clearTimeout(state.readingActivityDisplayTimer);
    state.readingActivityDisplayTimer = null;
  }

  function scheduleReadingActivityDisplayRefresh() {
    clearReadingActivityDisplayTimer();
    const snapshot = safeReadingActivitySnapshot();
    if (!snapshot?.isActive || !Number.isFinite(snapshot.leaseExpiresMonotonicMs)) return;
    let delay = Number(CONFIG.reading?.activityIdleTimeoutMs || 90000);
    try {
      delay = Math.max(0, snapshot.leaseExpiresMonotonicMs - performance.now() + 25);
    } catch {
      // The display refresh is optional; the clock remains authoritative.
    }
    state.readingActivityDisplayTimer = setTimeout(() => {
      state.readingActivityDisplayTimer = null;
      safeReadingActivitySnapshot();
      updateReadingTimingStatus();
    }, delay);
  }

  async function loadAll() {
    const [data, settingsData] = await Promise.all([
      STORE.getData(),
      safeStorageGet(SETTINGS_KEY)
    ]);
    state.data = data;
    state.settings = { ...state.settings, ...(settingsData[SETTINGS_KEY] || {}) };
  }

  async function refreshData() {
    state.data = await STORE.getData();
  }

  function injectShell() {
    if (document.getElementById("aimread-toolbar")) return;
    document.documentElement.append(el("div", { id: "aimread-progress", "data-aim-tracker-root": "true" }));

    const toolbar = el("div", { id: "aimread-toolbar", "data-aim-tracker-root": "true" });
    toolbar.innerHTML = `
      <button type="button" data-action="toggle-panel" aria-expanded="false" aria-controls="aimread-panel" title="Open Learning Panel / 打开学习面板" aria-label="Open Learning Panel / 打开学习面板">P</button>
    `;
    installTrackerKeyboardBoundary(toolbar);
    document.documentElement.append(toolbar);

    const panel = el("section", { id: "aimread-panel", "aria-label": APP_NAME, "data-aim-tracker-root": "true" });
    panel.innerHTML = `
      <div class="aimread-panel-head">
        <div>
          <div class="aimread-panel-title">${escapeHtml(APP_NAME)}</div>
          <div class="aimread-panel-subtitle" data-bind="subtitle">Learning record system</div>
        </div>
        <button type="button" data-action="close-panel" title="Close / 关闭" aria-label="Close / 关闭">x</button>
      </div>
      <div class="aimread-tabs" role="tablist">
        <button class="aimread-tab aimread-bilingual-control" type="button" role="tab" data-tab="today" aria-label="${escapeAttr(bilingualAccessibleName("Today"))}">${bilingualLabelHtml("Today")}</button>
        <button class="aimread-tab aimread-bilingual-control" type="button" role="tab" data-tab="words" aria-label="${escapeAttr(bilingualAccessibleName("Words"))}">${bilingualLabelHtml("Words")}</button>
        <button class="aimread-tab aimread-bilingual-control" type="button" role="tab" data-tab="reading" aria-label="${escapeAttr(bilingualAccessibleName("Reading"))}">${bilingualLabelHtml("Reading")}</button>
        <button class="aimread-tab aimread-bilingual-control" type="button" role="tab" data-tab="friends" aria-label="${escapeAttr(bilingualAccessibleName("Friends"))}">${bilingualLabelHtml("Friends")}</button>
        <button class="aimread-tab aimread-bilingual-control" type="button" role="tab" data-tab="reviews" aria-label="${escapeAttr(bilingualAccessibleName("Reviews"))}">${bilingualLabelHtml("Reviews")}</button>
      </div>
      <div class="aimread-panel-body" data-bind="body"></div>
    `;
    panel.addEventListener("keydown", handleFriendsPanelKeydown);
    installTrackerKeyboardBoundary(panel);
    document.documentElement.append(panel);

    const sidecar = el("section", {
      id: "aimread-review-sidecar",
      "aria-label": "Review Queue",
      "data-aim-tracker-root": "true",
      tabindex: "-1",
      hidden: ""
    });
    sidecar.innerHTML = `
      <header class="aimread-sidecar-head">
        <div>
          <div class="aimread-sidecar-kicker">Aim Reader</div>
          <div class="aimread-sidecar-title">Review Queue</div>
        </div>
        <button type="button" data-sidecar-action="close" title="Close Review Queue / 关闭复习队列" aria-label="Close Review Queue / 关闭复习队列">x</button>
      </header>
      <p class="aimread-sidecar-status" data-sidecar-status role="status" aria-live="polite"></p>
      <div class="aimread-sidecar-body" data-sidecar-body></div>
      <footer class="aimread-sidecar-footer">
        <span data-sidecar-cards-left>0 cards left</span>
        <div class="aimread-sidecar-progress-track" role="progressbar" aria-label="Review progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <span data-sidecar-progress></span>
        </div>
        <span data-sidecar-position>0 / 0</span>
      </footer>
    `;
    sidecar.addEventListener("keydown", handleReviewSidecarKeydown);
    installTrackerKeyboardBoundary(sidecar);
    document.documentElement.append(sidecar);

    const pop = el("div", { id: "aimread-selection-pop", "data-aim-tracker-root": "true" });
    pop.innerHTML = `
      <button class="aimread-bilingual-control" type="button" data-action="save-selection" aria-label="${escapeAttr(bilingualAccessibleName("Check selection"))}">${bilingualLabelHtml("Check selection")}</button>
      <button class="aimread-bilingual-control" type="button" data-action="speak-selection" aria-label="${escapeAttr(bilingualAccessibleName("Speak"))}">${bilingualLabelHtml("Speak")}</button>
    `;
    installTrackerKeyboardBoundary(pop);
    document.documentElement.append(pop);

    document.documentElement.append(el("div", { id: "aimread-toast", "data-aim-tracker-root": "true" }));
  }

  function onSettingsChanged(changes, area) {
    if (area !== "local" || !changes[SETTINGS_KEY]) return;
    for (const key of ["focus","recall"]) syncSetting(key, settingSequence[key]).catch(() => {});
  }

  function bindEvents() {
    if (state.pageEvents) return;
    state.pageEvents = new AbortController();
    chrome.storage?.onChanged?.addListener(onSettingsChanged);
    const { signal } = state.pageEvents;
    // A Reader button with the same data-action must not operate the extension.
    for (const [type, action] of Object.entries({
      click: handleClick, change: handleChange, input: handleInput, submit: handleSubmit
    })) {
      document.addEventListener(type, event => {
        if (event.isTrusted && isInsideTrackerUI(event)) action(event);
      }, { signal });
    }
    document.addEventListener("mouseup", event => {
      if (!event.isTrusted || isInsideTrackerUI(event)) return;
      clearTimeout(state.selectionTimer);
      const anchor = captureSelectionAnchor();
      state.selectionAnchor = anchor;
      state.selectionTimer = setTimeout(() => showSelectionPop(anchor), 0);
    }, { signal });
    document.addEventListener("contextmenu", event => {
      if (event.isTrusted && !isInsideTrackerUI(event)) state.selectionAnchor = captureSelectionAnchor();
    }, { signal });
    document.addEventListener("keydown", handleGlobalKeydown, { signal });
    window.addEventListener("scroll", handleWindowScroll, { passive: true, signal });
    window.addEventListener("resize", handleViewportChange, { passive: true, signal });
  }

  function handleGlobalKeydown(event) {
    handleReadingNavigationKey(event);
    if (!event.isTrusted || isComposingEvent(event)) return;
    if (isInsideTrackerUI(event)) return;
    if (isEditableTarget(event)) return;
    if (state.wordPickerEnabled && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      disableWordPicker();
      toast("Word Picker cancelled.");
      return;
    }
    if (!event.altKey) return;
    if (isWordsOrSearchPage()) return;

    if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.getModifierState?.("AltGraph")) return;
    // Option produces a different glyph on macOS. Use the physical shortcut
    // only when its key is not already an ASCII letter.
    const key = /^[a-z]$/i.test(event.key) ? event.key.toLowerCase() :
      /^Key[AFRS]$/.test(event.code) ? event.code.slice(3).toLowerCase() : "";
    let handled = true;
    if (key === "a") togglePanel();
    else if (key === "f") setSetting("focus", !state.settings.focus);
    else if (key === "r") setSetting("recall", !state.settings.recall);
    else if (key === "s") saveSelection();
    else handled = false;

    if (!handled) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function installTrackerKeyboardBoundary(root) {
    if (!root || root.dataset.aimKeyboardBoundary === "true") return;
    root.dataset.aimKeyboardBoundary = "true";
    ["keydown", "keyup", "keypress"].forEach(type => {
      root.addEventListener(type, handleTrackerKeyboardBoundary);
    });
  }

  function handleTrackerKeyboardBoundary(event) {
    if (!isInsideTrackerUI(event)) return;
    if (event.currentTarget.id === "aimread-panel" && event.type === "keydown" &&
        event.key === "Escape" && !event.defaultPrevented && !isComposingEvent(event) && !isEditableTarget(event)) {
      event.preventDefault();
      togglePanel(false);
    }
    event.stopPropagation();
  }

  function handleFriendsPanelKeydown(event) {
    if (state.selectedTab !== "friends" || isComposingEvent(event) || event.key !== "Escape") return;
    const element = eventElement(event);
    const episodeCard = element?.closest?.("[data-friends-episode-key]");
    if (state.friendsEdit && element?.closest?.("[data-friends-edit-form]")) {
      event.preventDefault();
      cancelFriendsEdit();
      return;
    }
    if (!episodeCard || episodeCard.dataset.friendsEpisodeKey !== state.friendsExpandedEpisodeKey) return;
    const episodeKey = state.friendsExpandedEpisodeKey;
    state.friendsExpandedEpisodeKey = "";
    event.preventDefault();
    renderPanel();
    focusFriendsEpisodeControl(episodeKey, "[data-toggle-friends-history]");
  }

  async function handleClick(event) {
    const sidecarControl = event.target.closest("[data-sidecar-action]");
    const action = event.target.closest("[data-action]")?.dataset.action;
    const tab = event.target.closest("[data-tab]")?.dataset.tab;
    const reviewFilter = event.target.closest("[data-review-filter]")?.dataset.reviewFilter;
    const reviewAction = event.target.closest("[data-review-action]");
    const completeTask = event.target.closest("[data-complete-review]")?.dataset.completeReview;
    const deleteWord = event.target.closest("[data-delete-word]")?.dataset.deleteWord;
    const deleteReading = event.target.closest("[data-delete-reading]")?.dataset.deleteReading;
    const deleteFriendSession = event.target.closest("[data-delete-friends-session]")?.dataset.deleteFriendsSession;
    const speakWordControl = event.target.closest("[data-speak-word]");
    const speakWord = speakWordControl?.dataset.speakWord || speakWordControl?.closest("[data-word-term]")?.dataset.wordTerm;
    const toggleWordDetails = event.target.closest("[data-toggle-word-details]");
    const editFriendsControl = event.target.closest("[data-edit-friends]");
    const editFriends = editFriendsControl?.dataset.editFriends;
    const toggleFriendsHistory = event.target.closest("[data-toggle-friends-history]")?.dataset.toggleFriendsHistory;
    const addNextFriends = event.target.closest("[data-add-next-friends]")?.dataset.addNextFriends;

    if ((sidecarControl || reviewAction || completeTask || deleteWord || deleteReading) &&
        (!event.isTrusted || !event.target.closest("#aimread-panel, #aimread-review-sidecar"))) return;
    if (sidecarControl) {
      await handleReviewSidecarAction(sidecarControl);
      return;
    }
    if (toggleWordDetails) {
      toggleWordCardDetails(toggleWordDetails);
      return;
    }
    if (event.isTrusted && ["use-location", "discard-reading", "discard-word"].includes(action) &&
        event.target.closest("#aimread-panel")) {
      if (action === "use-location") useLocation(state.selectedTab);
      else {
        if (action === "discard-reading") {
          if (state.selectedTab !== "reading" || isStaleReadingForm()) {
            renderPanel();
            toast(STALE_READING_HINT);
            return;
          }
          // Discard affects edits only. It cannot cancel a dispatched write.
          readingDrafts.delete(state.readingFormRoute);
        } else {
          if (state.selectedTab !== "words") return;
          // The old request still owns its write, never the next draft.
          wordDraft = null;
          submittingWord = null;
          wordNotice = "";
        }
        renderPanel();
      }
      return;
    }
    if (tab) {
      state.selectedTab = tab;
      renderPanel();
      return;
    }
    if (reviewFilter) {
      state.reviewFilter = reviewFilter;
      renderPanel();
      return;
    }
    if (reviewAction) {
      await handleReviewAction(reviewAction);
      return;
    }
    if (completeTask) {
      await completeReview(completeTask);
      return;
    }
    if (deleteWord) {
      await deleteWordItem(deleteWord);
      return;
    }
    if (deleteReading) {
      await deleteReadingSession(deleteReading);
      return;
    }
    if (deleteFriendSession) {
      if (event.isTrusted !== true) return;
      await requestDeleteFriendSession(deleteFriendSession);
      return;
    }
    if (speakWord) {
      speak(speakWord);
      return;
    }
    if (toggleFriendsHistory) {
      toggleFriendsEpisodeHistory(toggleFriendsHistory);
      return;
    }
    if (addNextFriends) {
      prefillFriendsAddFromEpisode(addNextFriends);
      return;
    }
    if (editFriends) {
      beginFriendsEdit(editFriends);
      return;
    }
    if (!action) return;

    if (action === "save-friends-edit") {
      await saveFriendsEdit();
      return;
    }
    if (action === "cancel-friends-edit") {
      cancelFriendsEdit();
      return;
    }

    if (action === "toggle-panel") togglePanel();
    if (action === "close-panel") togglePanel(false);
    if (action === "toggle-focus") setSetting("focus", !state.settings.focus);
    if (action === "toggle-recall") setSetting("recall", !state.settings.recall);
    if (action === "save-selection" && (event.detail || 0) <= 1) saveSelection();
    if (action === "speak-selection") speakSelection();
    if (action === "save-reading" && event.isTrusted && event.target.closest("#aimread-panel")) {
      if (event.detail > 1) return;
      await saveReading();
      return;
    }
    if (action === "open-review-sidecar" && event.isTrusted === true) {
      openReviewSidecar(event.target.closest('[data-action="open-review-sidecar"]'));
    }
    if (action === "save-friends") {
      await saveFriends();
      return;
    }
    if (action === "next-friends-round") {
      setNextFriendsRound();
      return;
    }
    if (["export-json", "export-csv", "open-backup"].includes(action) &&
        event.isTrusted && event.target.closest("#aimread-panel")) {
      try {
        if (action === "open-backup") {
          const result = await chrome.runtime.sendMessage({ type: "AIMREAD_OPEN_BACKUP" });
          if (!result?.ok) throw new Error("Cannot open backup tools.");
        } else if (action === "export-json") {
          const {backup, restorable} = await STORE.checkedBackup();
          downloadText(`${EXPORT_PREFIX}-${STORE.dateKey()}.json`, JSON.stringify(backup, null, 2), "application/json");
          if (!restorable) toast("Archive only. Manual check required. / 仅供留存，记录异常，不能自动恢复。");
        } else {
          downloadText(`${EXPORT_PREFIX}-${STORE.dateKey()}.csv`, STORE.exportCsv(await STORE.getData()), "text/csv;charset=utf-8");
        }
      } catch {
        toast("Backup unavailable. Check Advanced in the extension. / 请在扩展的高级选项中检查备份。");
      }
    }
  }

  async function handleChange(event) {
    rememberField(event);
    if (event.target.matches("[data-friends-add-field]")) {
      const field = String(event.target.dataset.friendsAddField || "");
      updateFriendsAddDraftFromControl(event.target);
      if (["season", "episode"].includes(field)) renderPanel();
      return;
    }
    if (event.target.matches("#friends-history-season-filter")) {
      state.friendsSeasonFilter = validFriendsFilterValue(event.target.value);
      state.friendsEpisodeFilter = "";
      renderPanel();
      focusFriendsFilterControl("friends-history-season-filter");
      return;
    }
    if (event.target.matches("#friends-history-episode-filter")) {
      state.friendsEpisodeFilter = state.friendsSeasonFilter
        ? validFriendsFilterValue(event.target.value)
        : "";
      renderPanel();
      focusFriendsFilterControl("friends-history-episode-filter");
      return;
    }
    if (event.target.matches("#friends-history-sort")) {
      state.friendsSort = FRIENDS_SORT_MODES.includes(event.target.value) ? event.target.value : "latest";
      renderPanel();
      focusFriendsFilterControl("friends-history-sort");
      return;
    }
    if (event.target.matches("#aimread-reading-time")) {
      event.target.dataset.durationEdited = "true";
      updateReadingTimingStatus();
      return;
    }
    if (event.target.matches("[data-word-note]")) {
      await STORE.updateWordNote(event.target.dataset.wordNote, event.target.value);
      await refreshData();
      renderPanel();
      toast("Note saved.");
    }
  }

  function handleInput(event) {
    rememberField(event);
    if (event.target.matches("[data-friends-add-field]")) {
      updateFriendsAddDraftFromControl(event.target);
      return;
    }
    if (event.target.matches("#aimread-reading-time")) {
      event.target.dataset.durationEdited = "true";
      updateReadingTimingStatus();
      return;
    }
    if (event.target.matches("[data-word-search]")) renderWordResults(event.target.value);
  }

  async function handleSubmit(event) {
    const manualForm = event.target.closest("[data-manual-add-form]");
    const editForm = event.target.closest("[data-word-edit-form]");
    if (!manualForm && !editForm) return;
    event.preventDefault();
    if (manualForm) await saveManualWord(manualForm);
    if (editForm) await saveWordCardEdit(editForm);
  }

  function handleRuntimeMessage(message, _sender, sendResponse) {
    if (message?.type === "PING_CONTENT_SCRIPT") {
      sendResponse({ ok: true, version: CONTENT_VERSION });
      return false;
    }
    if (message?.type === "AIMREAD_ARTICLE_SOURCE") {
      sendResponse({ok: false, reason: "MANUAL_SOURCE_ONLY"});
      return false;
    }
    if (message?.type === "AIMREAD_GET_SELECTION_META") {
      injectSelectionUnlockCss();
      let meta;
      try {
        meta = selectionPayload();
      } finally {
        removeSelectionUnlockCss();
      }
      sendResponse({ ok: true, data: meta });
      return false;
    }
    if (message?.type === "ENABLE_WORD_PICKER") {
      enableWordPicker();
      sendResponse({ ok: true });
      return false;
    }
    if (message?.type === "AIMREAD_SET_SETTING") {
      // Popup already committed this choice. A delayed notification must never write again.
      Promise.all(["focus", "recall"].map(key => syncSetting(key, settingSequence[key])))
        .then(() => sendResponse?.({ ok: true }))
        .catch(error => {
          handleExtensionContextError(error);
          console.error("[AimReaderTracker] set setting message failed", error);
          sendResponse?.({ ok: false, error: error.message || "Setting update failed." });
        });
      return true;
    }
    if (message?.type === "AIMREAD_SAVE_SELECTION") {
      saveSelectionText(message.text || "")
        .then(opened => sendResponse?.({ ok: false, draftOpened: Boolean(opened) }))
        .catch(error => {
          handleExtensionContextError(error);
          console.error("[AimReaderTracker] save selection message failed", error);
          sendResponse?.({ ok: false, error: error.message || "Save failed." });
        });
      return true;
    }
    if (message?.type === "AIMREAD_OPEN_PANEL") {
      refreshData()
        .then(() => {
          togglePanel(true);
          sendResponse?.({ ok: true });
        })
        .catch(error => {
          handleExtensionContextError(error);
          console.error("[AimReaderTracker] open panel message failed", error);
          sendResponse?.({ ok: false, error: error.message || "Open panel failed." });
        });
      return true;
    }
    if (message?.type === "AIMREAD_REFRESH_TRACKER_DATA") {
      if (_sender?.id !== chrome.runtime.id) {
        sendResponse?.({ ok: false, error: "Untrusted refresh sender." });
        return false;
      }
      refreshData()
        .then(() => {
          if (document.getElementById("aimread-panel")?.classList.contains("aimread-open")) refreshPanelAfterCapture();
          sendResponse?.({ ok: true });
        })
        .catch(error => {
          handleExtensionContextError(error);
          console.error("[AimReaderTracker] tracker data refresh message failed", error);
          sendResponse?.({ ok: false, error: error.message || "Refresh failed." });
        });
      return true;
    }
    return false;
  }

  function refreshArticleRoot(options = {}) {
    if (!options.skipRouteCheck) syncRouteState();
    state.articleRoot?.classList.remove("aimread-article-root");
    state.articleRoot = detectArticleRoot();
    state.articleRoot.classList.add("aimread-article-root");
    syncManagedScrollContainer();
    syncReadingActivityEligibility();
  }

  function detectArticleRoot() {
    const semanticRoot = document.querySelector(AIM_READER_ARTICLE_ROOT_SELECTOR);
    if (semanticRoot && !semanticRoot.closest(TRACKER_OWNED_ROOT_SELECTOR)) return semanticRoot;

    const candidates = [
      ...document.querySelectorAll("article, main, [role='main'], .article, .content, .post, .reader, section, div")
    ];
    let best = document.body;
    let bestScore = 0;
    for (const node of candidates) {
      if (node.closest(TRACKER_OWNED_ROOT_SELECTOR)) continue;
      const text = cleanText(node.innerText || "");
      if (text.length < Number(CONFIG.reading?.minArticleChars || 300)) continue;
      const linkText = [...node.querySelectorAll("a")].reduce((sum, a) => sum + cleanText(a.innerText).length, 0);
      const score = STORE.wordCount(text) + node.querySelectorAll("p").length * 35 - (linkText / Math.max(text.length, 1)) * 600;
      if (score > bestScore) {
        best = node;
        bestScore = score;
      }
    }
    return best;
  }

  function articleContentRoot() {
    const root = state.articleRoot;
    if (root?.matches?.("article")) return root;
    return root?.closest?.("article") || root?.querySelector?.("article") || root;
  }

  function readingField(key) {
    return document.getElementById("aimread-reading-" + key);
  }

  function draftFields(kind) {
    const form = body()?.querySelector?.("[data-manual-add-form]");
    const reading = kind === "reading";
    const keys = reading ? READING_KEYS : WORD_KEYS;
    return Object.fromEntries(keys.map(key => [key, reading ? readingField(key) : form?.elements?.namedItem(key)]));
  }

  function restoreFields(kind, values) {
    if (!values) return;
    for (const [key, field] of Object.entries(draftFields(kind))) {
      if (field) field.value = values[key] ?? (key === "status" ? "completed" : "");
    }
  }

  function rememberField(event) {
    if (!event.isTrusted || !event.target.closest?.("#aimread-panel")) return;
    const kind = state.selectedTab;
    if (kind !== "reading" && kind !== "words") return;
    const pair = Object.entries(draftFields(kind)).find(([, field]) => field === event.target);
    if (!pair) return;
    const [key, field] = pair;
    if (kind === "reading") {
      const page = state.readingFormRoute;
      if (!page) return;
      readingDrafts.set(page, Object.freeze({ ...readingDrafts.get(page), [key]: field.value }));
    } else {
      wordDraft = Object.freeze({ ...wordDraft, [key]: field.value });
    }
  }

  function matchesDraft(kind, draft) {
    return Object.entries(draftFields(kind)).every(([key, field]) =>
      field && field.value === (draft?.[key] ?? (key === "status" ? "completed" : "")));
  }

  function useLocation(kind) {
    // Explicit action in the editable form. Never link an article silently.
    const link = new URL(location.href);
    link.hash = "";
    link.search = "";
    const field = draftFields(kind)[kind === "words" ? "source_url" : "url"];
    if (!field || field.value.trim() || !isAimDailyFeedPage() || (kind === "reading" && isStaleReadingForm())) {
      toast("Check or edit the source URL. / 请手填或核对来源网址。");
      return;
    }
    field.value = link.href;
    if (kind === "words") wordDraft = Object.freeze({...wordDraft, source_url: field.value});
    else readingDrafts.set(state.readingFormRoute, Object.freeze({...readingDrafts.get(state.readingFormRoute), url:field.value}));
    field.focus();
    field.select();
  }

  function checkedLink(raw) {
    if (!raw) return "";
    try {
      const url = new URL(raw);
      if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password) return raw;
    } catch {}
    return null;
  }

  const settingSequence = {focus:0, recall:0};
  const settingVersions = {focus:0, recall:0};

  async function syncSetting(key, sequence) {
    const current = await STORE.readSetting(key);
    if (sequence !== settingSequence[key] || current.settings_revision < settingVersions[key]) return;
    settingVersions[key] = current.settings_revision;
    state.settings[key] = current.value;
    applyModes();
  }

  async function setSetting(key, value) {
    const sequence = ++settingSequence[key];
    try {
      await STORE.updateSetting(key, Boolean(value));
      await syncSetting(key, sequence);
    } catch {
      if (sequence !== settingSequence[key]) return;
      await syncSetting(key, sequence).catch(() => {});
      toast("Setting not confirmed. / 设置未确认，请重新打开核对。");
    }
  }

  function applyModes() {
    document.body.classList.toggle("aimread-focus-mode", Boolean(state.settings.focus));
    document.body.classList.toggle("aimread-recall-mode", Boolean(state.settings.recall));
    setPressed("toggle-focus", state.settings.focus);
    setPressed("toggle-recall", state.settings.recall);
  }

  function setPressed(action, pressed) {
    document.querySelector(`[data-action="${action}"]`)?.setAttribute("aria-pressed", String(Boolean(pressed)));
  }

  function togglePanel(force) {
    const panel = document.getElementById("aimread-panel");
    const open = typeof force === "boolean" ? force : !panel.classList.contains("aimread-open");
    panel.classList.toggle("aimread-open", open);
    const trigger = document.getElementById("aimread-toolbar")?.querySelector("button");
    trigger?.setAttribute("aria-expanded", String(open));
    if (!open) {
      if (state.reviewSidecarOpen) closeReviewSidecar();
      trigger?.focus({ preventScroll: true });
      return;
    }
    panel.querySelector('[data-action="close-panel"]')?.focus?.({ preventScroll: true });
    if (hasPanelDraft() && !isStaleReadingForm()) {
      if (state.selectedTab === "reading") syncReadingSaveControl();
      else if (state.selectedTab === "words") syncWordSaveControl();
      return;
    }
    if (open) renderPanel();
  }

  function hasPanelDraft() {
    if (state.selectedTab === "reading") return hasReadingDraft();
    if (state.selectedTab !== "words") return false;
    return Array.from(body()?.querySelectorAll("form input, form textarea, form select") || [])
      .some(field => field.tagName === "SELECT"
        ? Array.from(field.options).some(option => option.selected !== option.defaultSelected)
        : field.value !== field.defaultValue);
  }

  function refreshPanelAfterCapture() {
    if (!hasPanelDraft()) renderPanel();
  }

  function renderPanel() {
    const panel = document.getElementById("aimread-panel");
    if (!panel || !state.data) return;
    const stats = STORE.statsForDate(state.data);
    panel.querySelector("[data-bind='subtitle']").textContent =
      `${stats.reading_words} exposure words today | ${stats.due_reviews} reviews due`;
    panel.querySelectorAll("[data-tab]").forEach(button => {
      button.setAttribute("aria-selected", String(button.dataset.tab === state.selectedTab));
    });
    if (state.selectedTab === "today") renderToday();
    if (state.selectedTab === "words") renderWords();
    if (state.selectedTab === "reading") renderReading();
    if (state.selectedTab === "friends") renderFriends();
    if (state.selectedTab === "reviews") renderReviews();
    markTrackerInputs(panel);
    updateProgress();
  }

  function localDateKeys(startOffset, count = 7, time = Date.now()) {
    const total = Math.max(0, Math.floor(Number(count) || 0));
    const base = new Date(time);
    base.setHours(12, 0, 0, 0);
    return Array.from({ length: total }, (_item, index) => {
      const date = new Date(base);
      date.setDate(base.getDate() + Number(startOffset || 0) + index);
      return STORE.dateKey(date);
    });
  }

  function exposureTrendValues(data = state.data, time = Date.now()) {
    return localDateKeys(-6, 7, time).map(date =>
      Math.max(0, Number(STORE.statsForDate(data, date).reading_words) || 0)
    );
  }

  function reviewWorkloadTrendValues(data = state.data, time = Date.now()) {
    const dates = localDateKeys(0, 7, time);
    const counts = new Map(dates.map(date => [date, 0]));
    const open = STORE.recordsForProfile(data, "review_tasks")
      .filter(task => isLearningReviewTask(task) && !task.reviewed && !task.archived)
      .filter(task => Boolean(findTaskItemInData(task, data)))
      .sort(sortTasks);
    STORE.distinctReviewTasks(open).forEach(task => {
      const due = new Date(task.review_due_date);
      if (!Number.isFinite(due.getTime())) return;
      const date = STORE.dateKey(due);
      if (counts.has(date)) counts.set(date, counts.get(date) + 1);
    });
    return dates.map(date => counts.get(date) || 0);
  }

  function savedCardsTrendValues(data = state.data, time = Date.now()) {
    const dates = localDateKeys(-6, 7, time);
    const counts = new Map(dates.map(date => [date, 0]));
    STORE.recordsForProfile(data, "words")
      .filter(item => !item.archived_at)
      .forEach(item => {
        const created = new Date(item.created_at);
        const fallback = /^\d{4}-\d{2}-\d{2}$/.test(String(item.date || "")) ? String(item.date) : "";
        const date = Number.isFinite(created.getTime()) ? STORE.dateKey(created) : fallback;
        if (counts.has(date)) counts.set(date, counts.get(date) + 1);
      });
    return dates.map(date => counts.get(date) || 0);
  }

  function readingMinutesForDate(data, date, profileId) {
    if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return 0;
    return STORE.recordsForProfile(data, "reading_sessions", profileId)
      .filter(item => !item.archived_at)
      .filter(item => String(item.date_key || item.date || "") === date)
      .reduce((total, item) => total + readingDurationMinutes(item), 0);
  }

  function todayLearningMinutesForDate(data, date = STORE.dateKey(), profileId) {
    return readingMinutesForDate(data, date, profileId) + friendsMinutesForDate(data, date, profileId);
  }

  function learningTimeTrendValues(data = state.data, time = Date.now(), profileId) {
    return localDateKeys(-6, 7, time).map(date => todayLearningMinutesForDate(data, date, profileId));
  }

  function sparklineSvg(values, width = 62, height = 26, label = "Trend", className = "") {
    const safeWidth = Math.max(20, Number(width) || 62);
    const safeHeight = Math.max(12, Number(height) || 26);
    const points = Array.from({ length: 7 }, (_item, index) => {
      const value = Number(Array.isArray(values) ? values[index] : 0);
      return Number.isFinite(value) && value > 0 ? value : 0;
    });
    const min = Math.min(...points);
    const max = Math.max(...points);
    const padding = 2;
    const range = max - min;
    const coordinates = points.map((value, index) => {
      const x = padding + (index * (safeWidth - padding * 2)) / 6;
      const y = range === 0
        ? safeHeight / 2
        : padding + ((max - value) * (safeHeight - padding * 2)) / range;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    }).join(" ");
    return `<svg class="aimread-sparkline ${escapeAttr(className)}" width="${safeWidth}" height="${safeHeight}" viewBox="0 0 ${safeWidth} ${safeHeight}" role="img" aria-label="${escapeAttr(label)}"><polyline aria-hidden="true" points="${coordinates}" fill="none" vector-effect="non-scaling-stroke"></polyline></svg>`;
  }

  function renderToday() {
    const stats = STORE.statsForDate(state.data);
    const article = !isHomeWithoutArticle();
    const todayLearningMinutes = todayLearningMinutesForDate(state.data, STORE.dateKey());
    const savedCards = profileRows("words").filter(item => !item.archived_at).length;
    const dueReviewCount = tasksByStatus().due.length;
    const exposureTrend = exposureTrendValues();
    const reviewTrend = reviewWorkloadTrendValues();
    const savedTrend = savedCardsTrendValues();
    const learningTimeTrend = learningTimeTrendValues();
    body().innerHTML = `
      <div class="aimread-actions aimread-home-actions">
        ${article ? `<button class="aimread-primary-action aimread-bilingual-control" type="button" data-action="save-reading" aria-label="Reading / 填写阅读记录">${bilingualLabelHtml("Reading")}</button>` : ""}
        <button class="aimread-bilingual-control${article ? "" : " aimread-primary-action"}" type="button" data-action="open-review-sidecar" aria-label="${escapeAttr(bilingualAccessibleName(`Review Queue, ${dueReviewCount}`, `复习队列，${dueReviewCount}`))}">${bilingualLabelHtml("Review Queue")}<span class="aimread-home-action-meta" aria-hidden="true">${dueReviewCount}</span></button>
        <button class="aimread-bilingual-control" type="button" data-tab="words" aria-label="${escapeAttr(bilingualAccessibleName("Manual Add"))}">${bilingualLabelHtml("Manual Add")}</button>
        <button class="aimread-bilingual-control" type="button" data-tab="reading" aria-label="${escapeAttr(bilingualAccessibleName("Reading History"))}">${bilingualLabelHtml("Reading History")}</button>
        ${article ? "" : `<p class="aimread-context">${HOME_READING_HINT}</p>`}
      </div>
      <div class="aimread-metrics aimread-metrics--concept">
        <div class="aimread-metric"><div class="aimread-metric-copy"><span>Today exposure</span><strong>${stats.reading_words}</strong></div>${sparklineSvg(exposureTrend, 62, 26, "Exposure words over the last 7 days", "aimread-sparkline-primary")}</div>
        <div class="aimread-metric"><div class="aimread-metric-copy"><span>Due reviews</span><strong>${dueReviewCount}</strong></div>${sparklineSvg(reviewTrend, 62, 26, "Review workload for the next 7 days", "aimread-sparkline-primary")}</div>
        <div class="aimread-metric"><div class="aimread-metric-copy"><span>Saved cards</span><strong>${savedCards}</strong></div>${sparklineSvg(savedTrend, 62, 26, "New saved cards over the last 7 days", "aimread-sparkline-success")}</div>
        <div class="aimread-metric"><div class="aimread-metric-copy"><span>Today Learning Total Time</span><strong>${escapeHtml(formatFriendsLearningTime(todayLearningMinutes))}</strong></div>${sparklineSvg(learningTimeTrend, 62, 26, "Learning time over the last 7 days", "aimread-sparkline-primary")}</div>
      </div>
      <details class="aimread-today-details">
        <summary class="aimread-bilingual-control" aria-label="${escapeAttr(bilingualAccessibleName("Today details"))}">${bilingualLabelHtml("Today details")}</summary>
        <div class="aimread-metrics">
          <div class="aimread-metric"><strong>${stats.daily_unique_reading_words || 0}</strong><span>today unique reading words</span></div>
          <div class="aimread-metric"><strong>${stats.unique_words_today || 0} / ${stats.word_exposures_today || 0}</strong><span>unique / word exposures</span></div>
          <div class="aimread-metric"><strong>${stats.marked_words}</strong><span>marked words</span></div>
          <div class="aimread-metric"><strong>${stats.expressions}</strong><span>expressions</span></div>
          <div class="aimread-metric"><strong>${stats.friends_rounds}</strong><span>Friends rounds</span></div>
          <div class="aimread-metric" data-today-learning-time><strong>${escapeHtml(formatFriendsLearningTime(todayLearningMinutes))}</strong><span>Today Learning Total Time</span></div>
          <div class="aimread-metric"><strong>${stats.reviewed_today}</strong><span>reviewed today</span></div>
        </div>
        <section class="aimread-section">
          <div class="aimread-actions">
            <button class="aimread-bilingual-control" type="button" data-action="save-selection" aria-label="${escapeAttr(bilingualAccessibleName("Check selection"))}">${bilingualLabelHtml("Check selection")}</button>
            <button class="aimread-bilingual-control" type="button" data-action="export-json" aria-label="${escapeAttr(bilingualAccessibleName("Export JSON"))}">${bilingualLabelHtml("Export JSON")}</button>
            <button class="aimread-bilingual-control" type="button" data-action="export-csv" aria-label="${escapeAttr(bilingualAccessibleName("Export CSV"))}">${bilingualLabelHtml("Export CSV")}</button>
          </div>
        </section>
        <div class="aimread-actions">
          <button class="aimread-bilingual-control" type="button" data-action="open-backup" aria-label="${escapeAttr(bilingualAccessibleName("Check backup"))}">${bilingualLabelHtml("Check backup")}</button>
        </div>
      </details>
      <section class="aimread-section">
        <h3>Today due</h3>
        ${reviewListHtml(tasksByStatus().due.slice(0, 6))}
      </section>
    `;
  }

  function findReviewSidecarItem(task, data = state.data) {
    if (!task || typeof task.item_id !== "string" || !task.item_id.trim()) return null;
    if (!isLearningReviewTask(task)) return null;
    return STORE.recordsForProfile(data, "words").find(item => item?.id === task.item_id) || null;
  }

  function reviewSidecarQueue(data = state.data, time = Date.now()) {
    if (!data) return [];
    const todayEnd = new Date(time);
    todayEnd.setHours(23, 59, 59, 999);
    const tasks = STORE.recordsForProfile(data, "review_tasks")
      .filter(task => isLearningReviewTask(task) && !task.reviewed && !task.archived)
      .filter(task => {
        const due = new Date(task.review_due_date).getTime();
        return Number.isFinite(due) && due <= todayEnd.getTime();
      })
      .filter(task => Boolean(findReviewSidecarItem(task, data)))
      .sort(sortTasks);
    return STORE.distinctReviewTasks(tasks);
  }

  function reviewSidecarEntry(task, data = state.data) {
    const item = findReviewSidecarItem(task, data);
    if (!item) return null;
    const word = reviewDisplayValue(item.word) || reviewDisplayValue(item.expression);
    if (!word) return null;
    return { task, item, word };
  }

  function reviewDisplayValue(value) {
    if (value === null || value === undefined) return "";
    if (!["string", "number", "boolean"].includes(typeof value)) return "";
    return cleanText(String(value));
  }

  function firstReviewValue(record, names) {
    for (const name of names) {
      const value = reviewDisplayValue(record?.[name]);
      if (value) return value;
    }
    return "";
  }

  function safeReviewSourceUrl(value) {
    const text = reviewDisplayValue(value);
    if (!text) return "";
    try {
      const parsed = new URL(text);
      return !parsed.username && !parsed.password && ["http:", "https:"].includes(parsed.protocol) ? parsed.href : "";
    } catch {
      return "";
    }
  }

  function reviewSidecarDetailEntries(entry) {
    if (!entry?.item || !entry?.task) return [];
    const { item, task, word } = entry;
    const entries = [];
    const meaning = firstReviewValue(item, ["translation", "meaning", "use_case"]);
    const definition = firstReviewValue(item, ["english_definition", "definition"]);
    const expression = firstReviewValue(item, ["expression"]);
    const {sentence: originalSentence, title, url} = STORE.cardSource(item);
    const sourceUrl = safeReviewSourceUrl(url);
    const sourceLabel = title && !isGenericSourceTitle(title) ? title : sourceUrl;
    const exposureCount = firstReviewValue(item, ["exposure_count", "encounter_count", "encounters"]);
    const savedDate = firstReviewValue(item, ["created_at", "date"]);

    if (meaning) entries.push({ label: "Meaning", value: meaning });
    if (definition && definition !== meaning) entries.push({ label: "Definition", value: definition });
    if (expression && expression.toLocaleLowerCase() !== word.toLocaleLowerCase()) {
      entries.push({ label: "Full Expression", value: expression });
    }
    if (originalSentence) entries.push({ label: "Original Sentence", value: originalSentence });
    if (sourceLabel) entries.push({ label: "Source", value: sourceLabel, href: sourceUrl });
    if (exposureCount) entries.push({ label: "Exposure Count", value: exposureCount });
    if (reviewDisplayValue(task.review_stage)) entries.push({ label: "Review Stage", value: reviewDisplayValue(task.review_stage) });
    if (task.review_due_date && formatDateTime(task.review_due_date)) {
      entries.push({ label: "Due", value: formatDateTime(task.review_due_date) });
    }
    if (savedDate && formatDateTime(savedDate)) entries.push({ label: "Saved", value: formatDateTime(savedDate) });
    return entries;
  }

  function renderReviewSidecarDetails(entry, details) {
    const fragment = document.createDocumentFragment();
    const entries = reviewSidecarDetailEntries(entry);
    if (!entries.length) {
      const empty = el("p", { class: "aimread-sidecar-details-empty" });
      empty.textContent = "No additional details saved.";
      fragment.append(empty);
    } else {
      entries.forEach(row => {
        const group = el("section", { class: "aimread-sidecar-detail-group" });
        const label = el("h3");
        label.textContent = row.label;
        const value = el("p");
        if (row.href) {
          const link = el("a", { href: row.href, target: "_blank", rel: "noopener noreferrer" });
          link.textContent = row.value;
          value.append(link);
        } else {
          value.textContent = row.value;
        }
        group.append(label, value);
        fragment.append(group);
      });
    }
    details.replaceChildren(fragment);
  }

  function reviewSidecarLayout(panelRect, viewportWidth, viewportHeight) {
    const width = Math.max(0, Number(viewportWidth) || 0);
    const height = Math.max(0, Number(viewportHeight) || 0);
    const gap = 12;
    const margin = 8;
    const desiredWidth = 390;
    const minimumWidth = 360;
    const panelLeft = Number(panelRect?.left);
    const panelTop = Number(panelRect?.top);
    const available = Number.isFinite(panelLeft) ? panelLeft - gap - margin : 0;
    if (width > 0 && height > 0 && available >= minimumWidth) {
      const sidecarWidth = Math.min(desiredWidth, available);
      return {
        overlay: false,
        left: Math.max(margin, panelLeft - gap - sidecarWidth),
        top: Math.min(Math.max(margin, Number.isFinite(panelTop) ? panelTop : margin), Math.max(margin, height - 120)),
        width: sidecarWidth,
        maxHeight: Math.max(0, height - margin * 2)
      };
    }
    return {
      overlay: true,
      left: margin,
      top: margin,
      width: Math.max(0, width - margin * 2),
      maxHeight: Math.max(0, height - margin * 2)
    };
  }

  function positionReviewSidecar() {
    const sidecar = document.getElementById("aimread-review-sidecar");
    const panel = document.getElementById("aimread-panel");
    if (!sidecar || sidecar.hidden || !panel) return;
    const layout = reviewSidecarLayout(panel.getBoundingClientRect(), window.innerWidth, window.innerHeight);
    panel.inert = layout.overlay;
    sidecar.classList.toggle("aimread-review-sidecar-overlay", layout.overlay);
    sidecar.style.left = `${layout.left}px`;
    sidecar.style.top = `${layout.top}px`;
    sidecar.style.width = `${layout.width}px`;
    sidecar.style.maxHeight = `${layout.maxHeight}px`;
  }

  function openReviewSidecar(trigger = null) {
    const sidecar = document.getElementById("aimread-review-sidecar");
    if (!sidecar || !state.data) return false;
    if (trigger?.isConnected) state.reviewSidecarTrigger = trigger;
    if (state.reviewSidecarOpen) {
      positionReviewSidecar();
      sidecar.focus({ preventScroll: true });
      return true;
    }
    state.reviewSidecarOpen = true;
    state.reviewSidecarCompleted = 0;
    state.reviewSidecarSessionTotal = reviewSidecarQueue().length;
    state.reviewSidecarRevealedTaskId = "";
    state.reviewSidecarDetailsOpen = false;
    sidecar.hidden = false;
    sidecar.classList.add("aimread-review-sidecar-open");
    renderReviewSidecar();
    positionReviewSidecar();
    sidecar.focus({ preventScroll: true });
    return true;
  }

  function closeReviewSidecar() {
    const sidecar = document.getElementById("aimread-review-sidecar");
    if (!sidecar || !state.reviewSidecarOpen) return false;
    state.reviewSidecarOpen = false;
    state.reviewSidecarDisplayed = null;
    state.reviewSidecarNeedsReveal = false;
    state.reviewSidecarDetailsOpen = false;
    state.reviewSidecarRevealedTaskId = "";
    sidecar.hidden = true;
    const panel = document.getElementById("aimread-panel");
    if (panel) panel.inert = false;
    sidecar.classList.remove("aimread-review-sidecar-open", "aimread-review-sidecar-overlay");
    globalThis.AimReadSpeech?.cancelOwnedSpeech?.();
    const trigger = state.reviewSidecarTrigger?.isConnected
      ? state.reviewSidecarTrigger
      : document.querySelector('[data-action="open-review-sidecar"]');
    state.reviewSidecarTrigger = null;
    trigger?.focus?.({ preventScroll: true });
    return true;
  }

  function reviewSidecarCurrentEntry() {
    // Other forms can refresh state.data while this card stays on screen.
    return state.reviewSidecarDisplayed;
  }

  function renderReviewSidecar() {
    const sidecar = document.getElementById("aimread-review-sidecar");
    const sidecarBody = sidecar?.querySelector("[data-sidecar-body]");
    if (!sidecar || !sidecarBody || !state.reviewSidecarOpen) return;
    const queue = reviewSidecarQueue();
    const entry = queue.length ? reviewSidecarEntry(queue[0]) : null;
    state.reviewSidecarDisplayed = entry;
    sidecarBody.replaceChildren();
    setReviewSidecarStatus(entry ? "" : "No review cards due.");

    if (entry) {
      const { task, word } = entry;
      const processing = state.processingReviewIds.has(task.id);
      const card = el("article", { class: "aimread-sidecar-card", "data-sidecar-task-id": task.id });
      const wordRow = el("div", { class: "aimread-sidecar-word-row" });
      const wordNode = el("div", { class: "aimread-sidecar-word" });
      wordNode.textContent = word;
      const tools = el("div", { class: "aimread-sidecar-word-tools" });
      const pronunciation = el("button", {
        type: "button",
        "data-sidecar-action": "speak",
        "data-task-id": task.id,
        "aria-label": bilingualAccessibleName(`Pronounce ${word}`, `朗读 ${word}`)
      });
      setBilingualControlLabel(pronunciation, "Speak", "", `Pronounce ${word}`, `朗读 ${word}`);
      const detailsButton = el("button", {
        type: "button",
        "data-sidecar-action": "details",
        "data-task-id": task.id,
        title: "Show details / 查看详情",
        "aria-label": bilingualAccessibleName(`Show details for ${word}`, `查看 ${word} 详情`),
        "aria-expanded": "false",
        "aria-controls": "aimread-sidecar-details"
      });
      detailsButton.textContent = "…";
      tools.append(pronunciation, detailsButton);
      wordRow.append(wordNode, tools);

      const details = el("div", {
        id: "aimread-sidecar-details",
        class: "aimread-sidecar-details",
        tabindex: "-1",
        hidden: ""
      });
      const stages = el("div", { class: "aimread-sidecar-stages", "aria-label": "Review stages" });
      const stageOrder = ["D0", "D1", "D3", "D7", "D14"];
      const currentIndex = stageOrder.indexOf(task.review_stage);
      stageOrder.forEach((stage, index) => {
        const badge = el("span", {
          class: index < currentIndex
            ? "aimread-sidecar-stage aimread-sidecar-stage-done"
            : index === currentIndex
              ? "aimread-sidecar-stage aimread-sidecar-stage-current"
              : "aimread-sidecar-stage"
        });
        badge.textContent = stage;
        stages.append(badge);
      });

      const actions = el("div", { class: "aimread-sidecar-actions" });
      [
        ["again", "Again"],
        ["hard", "Hard"],
        ["good", "Good"]
      ].forEach(([action, label]) => {
        const button = el("button", {
          type: "button",
          class: `aimread-sidecar-action-${action}`,
          "data-sidecar-action": action,
          "data-task-id": task.id
        });
        setBilingualControlLabel(button, label);
        button.disabled = processing || state.reviewSidecarNeedsReveal;
        actions.append(button);
      });
      card.append(wordRow, details, stages, actions);
      sidecarBody.append(card);
    } else {
      const empty = el("div", { class: "aimread-sidecar-empty" });
      empty.textContent = "You are caught up.";
      sidecarBody.append(empty);
    }
    // The next stage may already be due when an overdue card is graded.
    state.reviewSidecarSessionTotal = state.reviewSidecarCompleted + queue.length;
    updateReviewSidecarProgress(queue.length);
  }

  function updateReviewSidecarProgress(cardsLeft) {
    const sidecar = document.getElementById("aimread-review-sidecar");
    if (!sidecar) return;
    const { total, left, percent, position } = boundedReviewSidecarProgress(
      state.reviewSidecarSessionTotal,
      cardsLeft,
      state.reviewSidecarCompleted
    );
    const leftNode = sidecar.querySelector("[data-sidecar-cards-left]");
    const positionNode = sidecar.querySelector("[data-sidecar-position]");
    const progress = sidecar.querySelector("[data-sidecar-progress]");
    const track = sidecar.querySelector("[role='progressbar']");
    if (leftNode) leftNode.textContent = `${left} ${left === 1 ? "card" : "cards"} left`;
    if (positionNode) positionNode.textContent = `${position} / ${total}`;
    if (progress) progress.style.width = `${percent}%`;
    if (track) track.setAttribute("aria-valuenow", String(percent));
  }

  function boundedReviewSidecarProgress(totalValue, leftValue, completedValue) {
    const count = value => Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0;
    const total = count(totalValue);
    const left = Math.min(total, count(leftValue));
    const completed = Math.min(total, count(completedValue));
    const percent = total ? Math.min(100, Math.max(0, Math.round((completed / total) * 100))) : 100;
    const position = total ? Math.min(total, completed + (left ? 1 : 0)) : 0;
    return { total, left, completed, percent, position };
  }

  function setReviewSidecarStatus(message) {
    const status = document.querySelector("#aimread-review-sidecar [data-sidecar-status]");
    if (status) status.textContent = message || "";
  }

  function toggleReviewSidecarDetails(button, force, restoreFocus = false) {
    const sidecar = document.getElementById("aimread-review-sidecar");
    const card = button?.closest?.(".aimread-sidecar-card");
    const details = card?.querySelector?.("#aimread-sidecar-details");
    const entry = reviewSidecarCurrentEntry();
    if (!sidecar || !card || !details || !entry || entry.task.id !== button.dataset.taskId) return false;
    const expanded = typeof force === "boolean" ? force : button.getAttribute("aria-expanded") !== "true";
    if (expanded) {
      renderReviewSidecarDetails(entry, details);
      details.hidden = false;
      state.reviewSidecarRevealedTaskId = entry.task.id;
      state.reviewSidecarDetailsOpen = true;
      if (state.reviewSidecarNeedsReveal && !state.processingReviewIds.has(entry.task.id)) {
        state.reviewSidecarNeedsReveal = false;
        card.querySelectorAll(".aimread-sidecar-actions button").forEach(control => { control.disabled = false; });
        setReviewSidecarStatus("");
      }
    } else {
      details.hidden = true;
      state.reviewSidecarDetailsOpen = false;
      if (restoreFocus) button.focus({ preventScroll: true });
    }
    button.setAttribute("aria-expanded", String(expanded));
    const action = expanded ? "Hide" : "Show";
    button.setAttribute("aria-label", bilingualAccessibleName(
      `${action} details for ${entry.word}`,
      `${expanded ? "收起" : "查看"} ${entry.word} 详情`
    ));
    button.setAttribute("title", `${action} details / ${expanded ? "收起详情" : "查看详情"}`);
    return true;
  }

  function handleReviewSidecarKeydown(event) {
    if (isComposingEvent(event) || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    if (state.reviewSidecarDetailsOpen) {
      const detailsButton = document.querySelector('#aimread-review-sidecar [data-sidecar-action="details"]');
      toggleReviewSidecarDetails(detailsButton, false, true);
      return;
    }
    closeReviewSidecar();
  }

  async function handleReviewSidecarAction(button) {
    const action = button.dataset.sidecarAction;
    if (action === "close") {
      closeReviewSidecar();
      return;
    }
    if (action === "details") {
      toggleReviewSidecarDetails(button);
      return;
    }
    const entry = reviewSidecarCurrentEntry();
    if (!entry || entry.task.id !== button.dataset.taskId) return;
    if (action === "speak") {
      speak(entry.word);
      return;
    }
    if (!["again", "hard", "good"].includes(action)) return;
    if (state.reviewSidecarNeedsReveal || state.processingReviewIds.has(entry.task.id)) return;

    const taskId = entry.task.id;
    let succeeded = false;
    state.processingReviewIds.add(taskId);
    button.closest(".aimread-sidecar-card")?.querySelectorAll(".aimread-sidecar-actions button").forEach(actionButton => {
      actionButton.disabled = true;
    });
    setReviewSidecarStatus("Saving review…");
    try {
      if (action === "again") await STORE.markReviewTaskAgain(taskId, entry.task);
      if (action === "hard") await STORE.markReviewTaskHard(taskId, entry.task);
      if (action === "good") await STORE.completeReviewTask(taskId, entry.task);
      try { await refreshData(); } catch {
        closeReviewSidecar();
        toast("Review saved. Reload to see the queue. / 评分已保存，请刷新查看。");
        return;
      }
      state.reviewSidecarCompleted = Math.min(
        state.reviewSidecarSessionTotal,
        state.reviewSidecarCompleted + 1
      );
      state.reviewSidecarRevealedTaskId = "";
      state.reviewSidecarDetailsOpen = false;
      succeeded = true;
      renderReviewSidecar();
      refreshPanelAfterCapture();
      toast(`${action[0].toUpperCase()}${action.slice(1)} saved.`);
    } catch (error) {
      if (error.code === "STALE_REVIEW") {
        state.reviewSidecarRevealedTaskId = "";
        state.reviewSidecarDetailsOpen = false;
        state.reviewSidecarNeedsReveal = true;
        try {
          await refreshData();
        } catch {
          closeReviewSidecar();
          toast("Review changed. Please reload to refresh.");
          return;
        }
        state.reviewSidecarSessionTotal = state.reviewSidecarCompleted + reviewSidecarQueue().length;
        renderReviewSidecar();
        refreshPanelAfterCapture();
        setReviewSidecarStatus(state.reviewSidecarDisplayed
          ? "Card changed. Open details before grading. / 卡片已变化，请重新查看详情。"
          : error.message);
        return;
      }
      console.error("[AimReaderTracker] sidecar review action failed", error);
      setReviewSidecarStatus(error?.message || "Check the queue before trying again. / 请先核对复习队列。");
    } finally {
      state.processingReviewIds.delete(taskId);
      if (!succeeded) {
        button.closest(".aimread-sidecar-card")?.querySelectorAll(".aimread-sidecar-actions button").forEach(actionButton => {
          actionButton.disabled = false;
        });
      }
    }
  }

  function renderWords(query = "") {

    body().innerHTML = `
      <section class="aimread-section">
        <h3>Manual Add</h3>
        <p class="aimread-context" role="status">Check the wording. Sources are optional. / 请核对词句，来源可留空。</p>
        <form data-manual-add-form>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Expression / word")}<input name="word" autocomplete="off" required aria-label="${escapeAttr(bilingualAccessibleName("Expression / word"))}"></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Original sentence")}<textarea name="original_sentence" rows="2" aria-label="${escapeAttr(bilingualAccessibleName("Original sentence"))}"></textarea></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("My sentence")}<textarea name="my_sentence" rows="2" aria-label="${escapeAttr(bilingualAccessibleName("My sentence"))}"></textarea></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Use case")}<textarea name="use_case" rows="2" aria-label="${escapeAttr(bilingualAccessibleName("Use case"))}"></textarea></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Note")}<textarea name="note" rows="2" aria-label="${escapeAttr(bilingualAccessibleName("Note"))}"></textarea></label>
          <div class="aimread-grid-2">
            <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Source title")}<input name="source_title" autocomplete="off" aria-label="${escapeAttr(bilingualAccessibleName("Source title"))}"></label>
            <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Source URL")}<input name="source_url" type="url" autocomplete="off" aria-label="${escapeAttr(bilingualAccessibleName("Source URL"))}"></label>
          </div>
          <div class="aimread-actions">
            ${manualSourceControl()}
            <button class="aimread-bilingual-control" type="button" data-action="discard-word" aria-label="Discard draft / 放弃词卡草稿">${bilingualLabelHtml("Discard draft")}</button>
            <button class="aimread-bilingual-control" type="submit" aria-label="${escapeAttr(bilingualAccessibleName("Save Manual Card"))}">${bilingualLabelHtml("Save Manual Card")}</button>
          </div>
        </form>
      </section>
      <div class="aimread-field aimread-bilingual-field">
        <label>${bilingualLabelHtml("Search words / expressions")}</label>
        <input data-word-search type="search" value="${escapeAttr(query)}" placeholder="word or expression" aria-label="${escapeAttr(bilingualAccessibleName("Search words / expressions"))}">
      </div>
      <div class="aimread-actions">
        <button class="aimread-bilingual-control" type="button" data-action="save-selection" aria-label="${escapeAttr(bilingualAccessibleName("Check selection"))}">${bilingualLabelHtml("Check selection")}</button>
        <button class="aimread-bilingual-control" type="button" data-action="export-csv" aria-label="${escapeAttr(bilingualAccessibleName("Export CSV"))}">${bilingualLabelHtml("Export CSV")}</button>
      </div>
      <div class="aimread-word-list" data-word-results></div>
    `;
    restoreFields("words", wordDraft);
    syncWordSaveControl();
    renderWordResults(query);
  }

  function renderWordResults(query = "") {
    const results = document.querySelector("#aimread-panel [data-word-results]");
    if (!results) {
      renderWords(query);
      return;
    }

    const panelBody = body();
    const scrollTop = panelBody?.scrollTop || 0;
    const today = STORE.dateKey();
    const rows = rankWordSearchRecords(profileRows("words"), query);

    results.innerHTML = rows.length
      ? rows.map((item, index) => wordRowHtml(item, item.date === today, index)).join("")
      : `<div class="aimread-empty">No saved words yet.</div>`;
    markTrackerInputs(results);
    if (panelBody) panelBody.scrollTop = scrollTop;
  }

  function normalizeWordSearchQuery(value) {
    try {
      return String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    } catch {
      return "";
    }
  }

  function getWordSearchMatchRank(item, normalizedQuery) {
    const query = normalizeWordSearchQuery(normalizedQuery);
    if (!query) return 0;

    const primaryEntry = normalizeWordSearchQuery(item?.expression || item?.word || "");
    if (primaryEntry === query) return 0;
    if (primaryEntry.startsWith(query)) return 1;

    const primaryWords = primaryEntry ? primaryEntry.split(" ") : [];
    const isExpression = item?.item_type === "expression" || primaryWords.length > 1;
    if (isExpression && primaryWords.some(word => word.startsWith(query))) return 2;

    if (query.length === 1) return null;
    if (primaryEntry.includes(query)) return 3;
    return null;
  }

  function rankWordSearchRecords(records, query = "") {
    const normalizedQuery = normalizeWordSearchQuery(query);
    const rows = Array.isArray(records) ? records : [];
    return rows
      .map((record, index) => ({
        record,
        index,
        rank: getWordSearchMatchRank(record, normalizedQuery),
        timestamp: String(record?.updated_at || record?.created_at || "")
      }))
      .filter(match => match.rank !== null)
      .sort((a, b) => (
        a.rank - b.rank ||
        b.timestamp.localeCompare(a.timestamp) ||
        a.index - b.index
      ))
      .map(match => match.record);
  }

  function wordDisplayTerm(item = {}) {
    const itemType = cleanText(item.item_type || "").toLowerCase();
    if (itemType === "word") return cleanText(item.word || item.expression || item.text || "") || "Untitled";
    if (itemType === "expression") return cleanText(item.expression || item.word || item.text || "") || "Untitled";
    return cleanText(item.expression || item.word || item.text || "") || "Untitled";
  }

  function wordDisplayDate(item = {}) {
    const savedDate = cleanText(item.date || item.date_key || "");
    if (savedDate) return savedDate;
    const created = formatDateTime(item.created_at || "");
    return created ? created.slice(0, 10) : "Undated";
  }

  function wordRepetitionCount(item = {}) {
    if (item.count === undefined || item.count === null || item.count === "") return 1;
    const count = Number(item.count);
    return Number.isFinite(count) && count >= 0 ? count : 1;
  }

  function wordDetailsRegionId(item = {}, fallbackIndex = 0) {
    const stableIdentity = cleanText(item.id || [
      wordDisplayTerm(item),
      wordDisplayDate(item),
      item.created_at || "",
      fallbackIndex
    ].join("|"));
    let hash = 2166136261;
    for (let index = 0; index < stableIdentity.length; index += 1) {
      hash ^= stableIdentity.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return `aimread-word-details-${(hash >>> 0).toString(36)}`;
  }

  function wordRepeatLabel(count) {
    return `Repeated ${count} ${count === 1 ? "time" : "times"}`;
  }

  function toggleWordCardDetails(button) {
    if (!button || typeof button.getAttribute !== "function") return false;
    const detailsId = button.getAttribute("aria-controls");
    const details = detailsId ? document.getElementById(detailsId) : null;
    if (!details) return false;
    const expanded = button.getAttribute("aria-expanded") === "true";
    const nextExpanded = !expanded;
    button.setAttribute("aria-expanded", String(nextExpanded));
    details.hidden = !nextExpanded;
    return nextExpanded;
  }

  function wordRowHtml(item, isToday, fallbackIndex = 0) {
    const expression = wordDisplayTerm(item);
    const savedDate = wordDisplayDate(item);
    const repetitionCount = wordRepetitionCount(item);
    const detailsId = wordDetailsRegionId(item, fallbackIndex);
    const {sentence: originalSentence, title, url} = STORE.cardSource(item);
    const useCase = item.use_case || item.meaning || "";
    const memoryLevel = normalizeMemoryLevel(item.memory_level || "B");
    return `
      <article class="aimread-word-row" data-word-term="${escapeAttr(expression)}">
        <div class="aimread-word-summary">
          <strong class="aimread-word-term">${escapeHtml(expression)}</strong>
          <button class="aimread-word-details-toggle aimread-bilingual-control" type="button" data-toggle-word-details aria-expanded="false" aria-controls="${escapeAttr(detailsId)}" aria-label="${escapeAttr(bilingualAccessibleName("More details"))}" title="${escapeAttr(bilingualAccessibleName("More details"))}">
            <span class="aimread-word-details-toggle-icon" aria-hidden="true">⋯</span>
            <span class="aimread-word-details-toggle-label" aria-hidden="true">${bilingualLabelHtml("More details")}</span>
          </button>
        </div>
        <small class="aimread-word-summary-meta">${escapeHtml(savedDate)} · ${escapeHtml(wordRepeatLabel(repetitionCount))}</small>
        <div class="aimread-word-details" id="${escapeAttr(detailsId)}" role="region" aria-label="${escapeAttr(`Details for ${expression}`)}" hidden>
        <form data-word-edit-form data-word-id="${escapeAttr(item.id)}">
          <strong>${escapeHtml(expression)} ${isToday ? `<span class="aimread-stage-badge aimread-stage-due">today</span>` : ""}</strong>
          <small>${escapeHtml(savedDate)} | ${escapeHtml(item.item_type || "Unspecified type")} | repeated ${repetitionCount}x</small>
          <div class="aimread-grid-2">
            <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Word / expression")}<input name="word" value="${escapeAttr(expression)}" required aria-label="${escapeAttr(bilingualAccessibleName("Word / expression"))}"></label>
            <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Memory level")}
              <select name="memory_level" aria-label="${escapeAttr(bilingualAccessibleName("Memory level"))}">
                ${["A", "B", "C"].map(level => `<option value="${level}" ${memoryLevel === level ? "selected" : ""}>${level}</option>`).join("")}
              </select>
            </label>
          </div>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Sentence / original sentence")}<textarea name="original_sentence" rows="2" aria-label="${escapeAttr(bilingualAccessibleName("Sentence / original sentence"))}">${escapeHtml(originalSentence)}</textarea></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("My sentence")}<textarea name="my_sentence" rows="2" aria-label="${escapeAttr(bilingualAccessibleName("My sentence"))}">${escapeHtml(item.my_sentence || "")}</textarea></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Use case")}<textarea name="use_case" rows="2" aria-label="${escapeAttr(bilingualAccessibleName("Use case"))}">${escapeHtml(useCase)}</textarea></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Note")}<textarea name="note" rows="2" aria-label="${escapeAttr(bilingualAccessibleName("Note"))}">${escapeHtml(item.note || "")}</textarea></label>
          <div class="aimread-grid-2">
            <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Source title")}<input name="source_title" value="${escapeAttr(title)}" aria-label="${escapeAttr(bilingualAccessibleName("Source title"))}"></label>
            <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Source URL")}<input name="source_url" value="${escapeAttr(url)}" aria-label="${escapeAttr(bilingualAccessibleName("Source URL"))}"></label>
          </div>
          <div class="aimread-actions">
            <button class="aimread-bilingual-control" type="submit" aria-label="${escapeAttr(bilingualAccessibleName("Save Card"))}">${bilingualLabelHtml("Save Card")}</button>
          </div>
        </form>
        <div class="aimread-word-tools">
          <button type="button" title="Speak / 朗读" aria-label="${escapeAttr(bilingualAccessibleName(`Speak ${expression}`, `朗读 ${expression}`))}" data-speak-word="${escapeAttr(item.word)}">&gt;</button>
          <button type="button" title="Delete / 删除" aria-label="${escapeAttr(bilingualAccessibleName(`Delete ${expression}`, `删除 ${expression}`))}" data-delete-word="${escapeAttr(item.id)}">x</button>
        </div>
        </div>
      </article>
    `;
  }

  function isHomeWithoutArticle() {
    return /^\/home\/?$/i.test(location.pathname);
  }

  function manualSourceControl() {
    return isAimDailyFeedPage() ? `<button type="button" class="aimread-bilingual-control" data-action="use-location" aria-label="Use this URL / 填入当前网址">${bilingualLabelHtml("Use this URL")}</button>` : "";
  }

  function isStaleReadingForm() {
    return state.selectedTab === "reading" && state.readingFormRoute !== currentRouteIdentity();
  }

  function hasReadingDraft() {
    return readingDrafts.has(state.readingFormRoute);
  }

  function renderReading() {
    state.readingFormRoute = currentRouteIdentity();
    const article = !isHomeWithoutArticle();
    const timingStatus = readingTimingStatus();
    const history = profileRows("reading_sessions")
      .filter(item => !item.archived_at)
      .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""))
      .slice(0, 20);
    body().innerHTML = `
      <section class="aimread-section">
        ${article ? `<h3>Save reading session</h3>
        <p class="aimread-context">Check the article and enter its details. / 请核对原文并手填，链接可留空。</p>
        <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Title")}
          <input id="aimread-reading-title" autocomplete="off" aria-label="Title / 标题" required>
        </label>
        <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Source URL")}
          <input id="aimread-reading-url" type="url" autocomplete="off" aria-label="Source URL / 来源网址">
        </label>
        ${manualSourceControl()}
        <div class="aimread-grid-2">
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Total words")}
            <input id="aimread-reading-count" type="number" min="1" aria-label="Total words / 文章总词数" required>
          </label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Minutes")}
            <input id="aimread-reading-time" type="number" min="0" step="any" aria-label="Minutes / 阅读分钟数">
          </label>
        </div>
        <p class="aimread-status aimread-reading-timer-status" data-reading-timer-status data-state="${escapeAttr(timingStatus.state)}">${escapeHtml(timingStatus.text)}</p>
        <div class="aimread-field aimread-bilingual-field">
          <label>${bilingualLabelHtml("Reading progress %")}</label>
          <input id="aimread-reading-progress" type="number" min="0" max="100" step="0.1" required aria-describedby="aimread-progress-help" aria-label="${escapeAttr(bilingualAccessibleName("Reading progress %"))}">
          <small id="aimread-progress-help" role="status">${PROGRESS_REQUIRED}</small>
        </div>
        <div class="aimread-field aimread-bilingual-field">
          <label>${bilingualLabelHtml("Reading round")}</label>
          <input id="aimread-reading-round" placeholder="1 / 2 / intensive / review" aria-label="${escapeAttr(bilingualAccessibleName("Reading round"))}">
        </div>
        <div class="aimread-field aimread-bilingual-field">
          <label>${bilingualLabelHtml("Completion status")}</label>
          <select id="aimread-reading-status" aria-label="${escapeAttr(bilingualAccessibleName("Completion status"))}">
            <option value="completed">completed</option>
            <option value="partial">partial</option>
            <option value="planned">planned</option>
          </select>
        </div>
        <div class="aimread-actions">
          <button type="button" class="aimread-bilingual-control" data-action="discard-reading" aria-label="Discard draft / 放弃阅读草稿">${bilingualLabelHtml("Discard draft")}</button>
          <button class="aimread-bilingual-control" type="button" data-action="save-reading" aria-label="${escapeAttr(bilingualAccessibleName("Save reading record"))}">${bilingualLabelHtml("Save reading record")}</button>
        </div>` : `<p class="aimread-context">${HOME_READING_HINT}</p>`}
      </section>
      <section class="aimread-section">
        <h3>Reading history</h3>
        ${history.length ? history.map(readingRowHtml).join("") : `<div class="aimread-empty">No reading sessions yet.</div>`}
      </section>
    `;
    restoreFields("reading", readingDrafts.get(state.readingFormRoute));
    syncReadingSaveControl();
  }

  function readingRowHtml(item) {
    const exposureWords = Number(item.exposure_words || item.word_count || 0);
    const minutes = readingDurationMinutes(item);
    const durationSource = readingDurationSource(item);
    const durationLabel = durationSource ? `${minutes} min (${durationSource})` : `${minutes} min`;
    const progressLabel = readingProgressLabel(item);
    return `
      <div class="aimread-word-row">
        <div>
          <strong>${escapeHtml(item.source_title || "Untitled")}</strong>
          <small>${escapeHtml(item.date_key || item.date)} | ${exposureWords} exposure words | round ${escapeHtml(item.reading_round || "-")} | ${escapeHtml(durationLabel)} | ${escapeHtml(item.completion_status)}</small>
          ${progressLabel ? `<small>${escapeHtml(progressLabel)}</small>` : ""}
          <small>${escapeHtml(item.source_url || "")}</small>
        </div>
        <div class="aimread-word-tools">
          <button type="button" title="Delete reading session / 删除阅读记录" aria-label="${escapeAttr(bilingualAccessibleName(`Delete reading session ${item.source_title || "Untitled"}`, `删除阅读记录 ${item.source_title || "Untitled"}`))}" data-delete-reading="${escapeAttr(item.id)}">x</button>
        </div>
      </div>
    `;
  }

  function articleMetadataSummaryHtml(article) {
    const summary = formatArticleMetadataSummary(article);
    return summary ? `<p class="aimread-context">Article metadata: ${escapeHtml(summary)}</p>` : "";
  }

  function formatArticleMetadataSummary(article) {
    const parts = [
      article.article_total_words ? `${Number(article.article_total_words).toLocaleString()} words` : "",
      article.estimated_read_minutes ? `${article.estimated_read_minutes} min read` : "",
      article.episode_id ? formatEpisodeLabel(article) : ""
    ].filter(Boolean);
    return parts.join(" | ");
  }

  function formatEpisodeLabel(article) {
    if (article.season && article.episode) return `Friends S${pad(article.season)}E${pad(article.episode)}`;
    const match = String(article.episode_id || "").match(/s(\d{2})e(\d{2})/i);
    return match ? `Friends S${match[1]}E${match[2]}` : String(article.episode_id || "");
  }

  function renderFriends() {
    const todayMinutes = friendsMinutesForDate(state.data, STORE.dateKey());
    const aggregates = friendsEpisodeAggregates(state.data);
    const draft = ensureFriendsAddDraft(aggregates);
    const visibleEntryKeys = new Set(
      aggregates.flatMap(aggregate => aggregate.sessions.map(entry => entry.key))
    );
    if (state.friendsEdit?.key && !visibleEntryKeys.has(state.friendsEdit.key)) state.friendsEdit = null;
    if (state.friendsExpandedEpisodeKey && !aggregates.some(item => item.episode_key === state.friendsExpandedEpisodeKey)) {
      state.friendsExpandedEpisodeKey = "";
    }
    state.friendsSeasonFilter = validFriendsFilterValue(state.friendsSeasonFilter);
    state.friendsEpisodeFilter = state.friendsSeasonFilter
      ? validFriendsFilterValue(state.friendsEpisodeFilter)
      : "";
    state.friendsSort = FRIENDS_SORT_MODES.includes(state.friendsSort) ? state.friendsSort : "latest";

    const filteredAggregates = sortFriendsEpisodeAggregates(
      filterFriendsEpisodeAggregates(aggregates, state.friendsSeasonFilter, state.friendsEpisodeFilter),
      state.friendsSort
    );
    const seasonValues = friendsNumericOptions(aggregates.map(item => item.season), state.friendsSeasonFilter);
    const episodeValues = state.friendsSeasonFilter
      ? friendsNumericOptions(
        aggregates
          .filter(item => item.season === Number(state.friendsSeasonFilter))
          .map(item => item.episode),
        state.friendsEpisodeFilter
      )
      : [];
    const saving = state.friendsSaving ? "disabled" : "";
    body().innerHTML = `
      <div class="aimread-metrics aimread-friends-total">
        <div class="aimread-metric" data-friends-today-time><strong>${escapeHtml(formatFriendsLearningTime(todayMinutes))}</strong><span>Today Learning Total Time</span></div>
      </div>
      <section class="aimread-section aimread-friends-add-form" data-friends-add-form>
        <h3>Record ${escapeHtml(draft.show_name || "Friends")} session</h3>
        <div class="aimread-grid-2">
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Season")}<input id="friends-season" data-friends-add-field="season" type="number" min="1" step="1" required value="${escapeAttr(draft.season)}" aria-label="${escapeAttr(bilingualAccessibleName("Season"))}"></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Episode")}<input id="friends-episode" data-friends-add-field="episode" type="number" min="1" step="1" required value="${escapeAttr(draft.episode)}" aria-label="${escapeAttr(bilingualAccessibleName("Episode"))}"></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Round")}<input id="friends-round" data-friends-add-field="round" type="number" min="1" step="1" required value="${escapeAttr(draft.round)}" aria-label="${escapeAttr(bilingualAccessibleName("Round"))}"></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Mode")}<select id="friends-mode" data-friends-add-field="mode" required aria-label="${escapeAttr(bilingualAccessibleName("Mode"))}">${friendsModeOptionsHtml(draft.mode)}</select></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Date")}<input id="friends-date" data-friends-add-field="date" type="date" required value="${escapeAttr(draft.date)}" aria-label="${escapeAttr(bilingualAccessibleName("Date"))}"></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Time")}<input id="friends-study-time" data-friends-add-field="study_time" type="time" value="${escapeAttr(draft.study_time)}" aria-label="${escapeAttr(bilingualAccessibleName("Time"))}"></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Speed")}<select id="friends-speed" data-friends-add-field="speed" aria-label="${escapeAttr(bilingualAccessibleName("Speed"))}">${friendsSpeedOptionsHtml(draft.speed)}</select></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Minutes")}<input id="friends-duration" data-friends-add-field="duration_minutes" type="number" min="0" step="any" required value="${escapeAttr(draft.duration_minutes)}" aria-label="${escapeAttr(bilingualAccessibleName("Minutes"))}"></label>
        </div>
        <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Notes")}<textarea id="friends-notes" data-friends-add-field="notes" rows="2" placeholder="expressions, shadowing notes, weak points" aria-label="${escapeAttr(bilingualAccessibleName("Notes"))}">${escapeHtml(draft.notes)}</textarea></label>
        <label class="aimread-check aimread-bilingual-field"><input id="friends-completed" data-friends-add-field="completed" type="checkbox" ${draft.completed ? "checked" : ""} aria-label="${escapeAttr(bilingualAccessibleName("Completed"))}">${bilingualLabelHtml("Completed")}</label>
        <div class="aimread-actions">
          <button class="aimread-bilingual-control" type="button" data-action="save-friends" aria-label="${escapeAttr(bilingualAccessibleName("Save session"))}" ${saving}>${bilingualLabelHtml("Save session")}</button>
          <button class="aimread-bilingual-control" type="button" data-action="next-friends-round" aria-label="${escapeAttr(bilingualAccessibleName("Use next Round suggestion"))}" ${saving}>${bilingualLabelHtml("Use next Round suggestion")}</button>
        </div>
      </section>
      <section class="aimread-section aimread-friends-history">
        <h3>Friends History</h3>
        <div class="aimread-friends-toolbar" aria-label="Friends History lookup and sorting / 老友记学习历史筛选与排序">
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Season")}
            <select id="friends-history-season-filter" aria-label="Season filter / 季筛选">
              <option value="">All</option>
              ${seasonValues.map(value => `<option value="${value}" ${String(value) === state.friendsSeasonFilter ? "selected" : ""}>${value}</option>`).join("")}
            </select>
          </label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Episode")}
            <select id="friends-history-episode-filter" aria-label="Episode filter / 集筛选" ${state.friendsSeasonFilter ? "" : "disabled"}>
              <option value="">All</option>
              ${episodeValues.map(value => `<option value="${value}" ${String(value) === state.friendsEpisodeFilter ? "selected" : ""}>${value}</option>`).join("")}
            </select>
          </label>
          <label class="aimread-field aimread-friends-sort-field aimread-bilingual-field">${bilingualLabelHtml("Sort")}
            <select id="friends-history-sort" aria-label="Sort Friends history / 老友记学习历史排序">
              <option value="latest" ${state.friendsSort === "latest" ? "selected" : ""}>Latest first</option>
              <option value="earliest" ${state.friendsSort === "earliest" ? "selected" : ""}>Earliest first</option>
              <option value="fewest" ${state.friendsSort === "fewest" ? "selected" : ""}>Fewest Rounds</option>
            </select>
          </label>
        </div>
        <div class="aimread-friends-episode-list">
          ${filteredAggregates.length
            ? filteredAggregates.map(friendsEpisodeCardHtml).join("")
            : `<div class="aimread-empty-small">No Friends history found.</div>`}
        </div>
      </section>
    `;
  }

  function friendsMinutesForDate(data, date, profileId) {
    if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return 0;
    return STORE.recordsForProfile(data, "video_sessions", profileId)
      .filter(item => String(item.date || "") === date)
      .filter(friendTimeRecordIsVisible)
      .reduce((total, item) => {
        const minutes = Number(item.duration_minutes);
        return total + (Number.isFinite(minutes) && minutes >= 0 ? minutes : 0);
      }, 0);
  }

  function friendTimeRecordIsVisible(item) {
    return !STORE.isFriendProgressDeleted(item) && !STORE.isFriendHistoryDeleted(item);
  }

  function formatFriendsMinuteNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) return "0";
    return String(Number(number.toFixed(6)));
  }

  function formatFriendsLearningTime(minutes) {
    const value = Number(minutes);
    const safeMinutes = Math.round(Number.isFinite(value) && value >= 0 ? value : 0);
    if (safeMinutes < 60) return `${formatFriendsMinuteNumber(safeMinutes)} min`;
    const hours = Math.floor(safeMinutes / 60);
    const remainder = safeMinutes - hours * 60;
    return remainder ? `${hours} h ${formatFriendsMinuteNumber(remainder)} min` : `${hours} h`;
  }

  function validFriendsLocalTime(value) {
    return typeof STORE?.isValidLocalStudyTime === "function"
      ? STORE.isValidLocalStudyTime(value)
      : /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(value ?? ""));
  }

  function validFriendsPositiveInteger(value) {
    if (typeof STORE?.validFriendsPositiveInteger === "function") {
      return STORE.validFriendsPositiveInteger(value);
    }
    const number = Number(value);
    return Number.isFinite(number) && Number.isInteger(number) && number >= 1 ? number : 0;
  }

  function normalizeFriendsMode(value) {
    return typeof STORE?.normalizeFriendsMode === "function"
      ? STORE.normalizeFriendsMode(value)
      : String(value || "").trim().toUpperCase();
  }

  function friendsConfiguredModeValue(mode) {
    if (mode && typeof mode === "object") return String(mode.id || mode.value || "").trim();
    return String(mode || "").trim();
  }

  function friendsConfiguredModeLabel(value) {
    const normalized = normalizeFriendsMode(value);
    const configured = (Array.isArray(MODES) ? MODES : []).find(mode =>
      normalizeFriendsMode(friendsConfiguredModeValue(mode)) === normalized
    );
    if (configured && typeof configured === "object" && configured.label) return String(configured.label);
    return "";
  }

  function friendsModeLabel(value) {
    const configuredLabel = friendsConfiguredModeLabel(value);
    if (configuredLabel) return configuredLabel;
    const normalized = normalizeFriendsMode(value);
    if (normalized === "CN_SUB") return "Bilingual";
    if (normalized === "EN_SUB") return "English subtitles";
    if (normalized === "NO_SUB") return "No subtitles";
    if (normalized === "SPEED_REVIEW") return "Speed review";
    return cleanText(value) || "Other";
  }

  function friendsModeOptions(currentMode = "") {
    const values = [];
    const add = value => {
      const text = friendsConfiguredModeValue(value);
      if (text && !values.some(item => item === text)) values.push(text);
    };
    FRIENDS_PRIMARY_MODES.forEach(add);
    (Array.isArray(MODES) ? MODES : []).forEach(add);
    add(currentMode);
    return values;
  }

  function friendsModeOptionsHtml(currentMode = "") {
    const emptyOption = String(currentMode || "")
      ? ""
      : `<option value="" selected>Select mode</option>`;
    return emptyOption + friendsModeOptions(currentMode).map(mode =>
      `<option value="${escapeAttr(mode)}" ${mode === String(currentMode || "") ? "selected" : ""}>${escapeHtml(friendsModeLabel(mode))}</option>`
    ).join("");
  }

  function friendsSpeedOptionsHtml(currentSpeed = "") {
    const values = [];
    [...(Array.isArray(SPEEDS) ? SPEEDS : []), currentSpeed].forEach(value => {
      const text = String(value || "").trim();
      if (text && !values.includes(text)) values.push(text);
    });
    return values.map(speed =>
      `<option value="${escapeAttr(speed)}" ${speed === String(currentSpeed || "") ? "selected" : ""}>${escapeHtml(speed)}</option>`
    ).join("");
  }

  function friendsEpisodeKey(record = {}) {
    if (typeof STORE?.friendsEpisodeKey === "function") return STORE.friendsEpisodeKey(record);
    const season = validFriendsPositiveInteger(record.season);
    const episode = validFriendsPositiveInteger(record.episode);
    if (!season || !episode) return "";
    const profileId = STORE?.getRecordProfileId?.(record) || "local_default";
    const showName = cleanText(record.show_name || "Friends").toLowerCase() || "friends";
    return JSON.stringify([profileId, showName, season, episode]);
  }

  function validFriendsCreatedAt(value) {
    const text = String(value || "");
    return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(text) ? text : "";
  }

  function friendsStudyRecency(entryOrRecord, sourceIndex = 0) {
    const isEntry = Boolean(entryOrRecord && typeof entryOrRecord === "object" && entryOrRecord.record);
    const record = isEntry ? entryOrRecord.record : (entryOrRecord || {});
    const index = isEntry ? Number(entryOrRecord.sourceIndex) : Number(sourceIndex);
    const date = String(record.date || "");
    const time = String(record.study_time ?? "");
    const validDate = typeof STORE?.isValidLocalDateKey === "function"
      ? STORE.isValidLocalDateKey(date)
      : validFriendsLocalDate(date);
    const hasTime = validFriendsLocalTime(time);
    return {
      valid: validDate,
      date: validDate ? date : "",
      time: validDate && hasTime ? time : "",
      hasTime: Boolean(validDate && hasTime),
      createdAt: validFriendsCreatedAt(record.created_at),
      key: isEntry ? String(entryOrRecord.key || "") : friendsHistoryViewKey(record, Number.isFinite(index) ? index : 0),
      sourceIndex: Number.isFinite(index) ? index : 0
    };
  }

  function compareFriendsRecencyParts(left, right, direction = -1) {
    if (left.valid !== right.valid) return left.valid ? -1 : 1;
    const order = Number(direction) < 0 ? -1 : 1;
    if (left.valid && right.valid) {
      const dateOrder = left.date.localeCompare(right.date);
      if (dateOrder) return dateOrder * order;
      if (left.hasTime && right.hasTime) {
        const timeOrder = left.time.localeCompare(right.time);
        if (timeOrder) return timeOrder * order;
      }
    }
    const createdOrder = left.createdAt.localeCompare(right.createdAt);
    if (createdOrder) return createdOrder * order;
    return 0;
  }

  function compareFriendsSessionRecency(leftEntry, rightEntry, direction = -1) {
    const left = friendsStudyRecency(leftEntry);
    const right = friendsStudyRecency(rightEntry);
    const recencyOrder = compareFriendsRecencyParts(left, right, direction);
    if (recencyOrder) return recencyOrder;
    const keyOrder = left.key.localeCompare(right.key);
    return keyOrder || left.sourceIndex - right.sourceIndex;
  }

  function nextFriendsRoundAndMode(sessions = []) {
    const records = (Array.isArray(sessions) ? sessions : []).map(item => item?.record || item);
    if (typeof STORE?.nextFriendsRoundAndMode === "function") return STORE.nextFriendsRoundAndMode(records);
    const maxRound = records.reduce((max, item) => Math.max(max, validFriendsPositiveInteger(item?.round)), 0);
    const completedModes = new Set(records.filter(item => item?.completed === true).map(item => normalizeFriendsMode(item?.mode)));
    const hasOtherMode = records.some(item => {
      const mode = normalizeFriendsMode(item?.mode);
      return mode && !FRIENDS_PRIMARY_MODES.includes(mode);
    });
    const mode = hasOtherMode || completedModes.has("NO_SUB") || completedModes.has("EN_SUB")
      ? "NO_SUB"
      : completedModes.has("CN_SUB") ? "EN_SUB" : "CN_SUB";
    return { round: maxRound + 1 || 1, mode };
  }

  function friendsEpisodeAggregates(data = state.data) {
    const groups = new Map();
    allFriendsEntriesForProfile(data)
      .filter(entry => !STORE.isFriendHistoryDeleted(entry.record))
      .forEach(entry => {
        const episodeKey = friendsEpisodeKey(entry.record);
        if (!episodeKey) return;
        if (!groups.has(episodeKey)) {
          groups.set(episodeKey, {
            episode_key: episodeKey,
            profile_id: STORE.getRecordProfileId(entry.record),
            show_name: cleanText(entry.record.show_name) || "Friends",
            season: validFriendsPositiveInteger(entry.record.season),
            episode: validFriendsPositiveInteger(entry.record.episode),
            sessions: []
          });
        }
        groups.get(episodeKey).sessions.push(entry);
      });

    return Array.from(groups.values()).map(aggregate => {
      const sessions = aggregate.sessions.slice().sort((left, right) =>
        compareFriendsSessionRecency(left, right, -1)
      );
      const validSessions = sessions.filter(entry => friendsStudyRecency(entry).valid);
      const latestEntry = validSessions[0] || sessions[0] || null;
      const latestRecency = latestEntry ? friendsStudyRecency(latestEntry) : friendsStudyRecency({});
      const validDates = validSessions.map(entry => friendsStudyRecency(entry).date).sort();
      let maxRound = 0;
      let bilingualCount = 0;
      let englishCount = 0;
      let noSubtitleCount = 0;
      let otherModeCount = 0;
      sessions.forEach(entry => {
        maxRound = Math.max(maxRound, validFriendsPositiveInteger(entry.record.round));
        const mode = normalizeFriendsMode(entry.record.mode);
        if (mode === "CN_SUB") bilingualCount += 1;
        else if (mode === "EN_SUB") englishCount += 1;
        else if (mode === "NO_SUB") noSubtitleCount += 1;
        else if (mode) otherModeCount += 1;
      });
      return {
        ...aggregate,
        episode_code: `S${pad(aggregate.season)}E${pad(aggregate.episode)}`,
        sessions,
        session_count: sessions.length,
        max_round: maxRound,
        latest_entry: latestEntry,
        latest_session: latestEntry?.record || null,
        latest_recency: latestRecency,
        first_study_date: validDates[0] || "",
        latest_study_date: validDates[validDates.length - 1] || "",
        latest_study_time: latestRecency.valid && latestRecency.hasTime ? latestRecency.time : "",
        has_valid_study_date: validSessions.length > 0,
        bilingual_count: bilingualCount,
        english_count: englishCount,
        no_subtitle_count: noSubtitleCount,
        other_mode_count: otherModeCount
      };
    });
  }

  function validFriendsFilterValue(value) {
    const number = validFriendsPositiveInteger(value);
    return number ? String(number) : "";
  }

  function filterFriendsEpisodeAggregates(aggregates, seasonFilter = "", episodeFilter = "") {
    const season = validFriendsPositiveInteger(seasonFilter);
    const episode = season ? validFriendsPositiveInteger(episodeFilter) : 0;
    return (Array.isArray(aggregates) ? aggregates : []).filter(item =>
      (!season || item.season === season) && (!episode || item.episode === episode)
    );
  }

  function friendsAggregateTieBreak(left, right) {
    const seasonOrder = Number(left.season) - Number(right.season);
    if (seasonOrder) return seasonOrder;
    const episodeOrder = Number(left.episode) - Number(right.episode);
    if (episodeOrder) return episodeOrder;
    return String(left.episode_key || "").localeCompare(String(right.episode_key || ""));
  }

  function sortFriendsEpisodeAggregates(aggregates, sortMode = "latest") {
    const mode = FRIENDS_SORT_MODES.includes(sortMode) ? sortMode : "latest";
    return (Array.isArray(aggregates) ? aggregates : []).slice().sort((left, right) => {
      if (left.has_valid_study_date !== right.has_valid_study_date) return left.has_valid_study_date ? -1 : 1;
      if (mode === "fewest") {
        const countOrder = Number(left.session_count) - Number(right.session_count);
        if (countOrder) return countOrder;
        const recencyOrder = left.has_valid_study_date
          ? compareFriendsRecencyParts(left.latest_recency, right.latest_recency, 1)
          : 0;
        if (recencyOrder) return recencyOrder;
        return friendsAggregateTieBreak(left, right);
      }
      const recencyOrder = left.has_valid_study_date
        ? compareFriendsRecencyParts(
          left.latest_recency,
          right.latest_recency,
          mode === "earliest" ? 1 : -1
        )
        : 0;
      if (recencyOrder) return recencyOrder;
      const countOrder = Number(left.session_count) - Number(right.session_count);
      return countOrder || friendsAggregateTieBreak(left, right);
    });
  }

  function friendsNumericOptions(values, selectedValue = "") {
    const options = new Set((Array.isArray(values) ? values : []).map(validFriendsPositiveInteger).filter(Boolean));
    const selected = validFriendsPositiveInteger(selectedValue);
    if (selected) options.add(selected);
    return Array.from(options).sort((left, right) => left - right);
  }

  function hasStableFriendsId(record) {
    return typeof record?.id === "string" && Boolean(record.id.trim());
  }

  function friendsHistoryViewKey(record, sourceIndex) {
    return hasStableFriendsId(record) ? `id:${record.id}` : `legacy:${sourceIndex}`;
  }

  function allFriendsEntriesForProfile(data = state.data) {
    if (!data || !Array.isArray(data.video_sessions)) return [];
    const profileId = STORE.getActiveProfileId(data);
    return data.video_sessions
      .map((record, sourceIndex) => ({
        record,
        sourceIndex,
        key: friendsHistoryViewKey(record, sourceIndex)
      }))
      .filter(entry => STORE.recordBelongsToProfile(entry.record, profileId));
  }

  function sortFriendsEntries(entries) {
    return entries.slice()
      .sort((left, right) => {
        const dateOrder = String(right.record.date || "").localeCompare(String(left.record.date || ""));
        if (dateOrder) return dateOrder;
        const createdOrder = String(right.record.created_at || "").localeCompare(String(left.record.created_at || ""));
        if (createdOrder) return createdOrder;
        const idOrder = String(left.record.id || "").localeCompare(String(right.record.id || ""));
        return idOrder || left.sourceIndex - right.sourceIndex;
      });
  }

  function allFriendsHistoryForProfile(data = state.data) {
    return sortFriendsEntries(
      allFriendsEntriesForProfile(data).filter(entry => !STORE.isFriendHistoryDeleted(entry.record))
    );
  }

  function friendsProgressEntries(season, episode, data = state.data, showName = CONFIG.friends?.showName || "Friends") {
    const episodeKey = friendsEpisodeKey({
      profile_id: STORE.getActiveProfileId(data),
      show_name: showName,
      season,
      episode
    });
    if (!episodeKey) return [];
    return allFriendsEntriesForProfile(data)
      .filter(entry =>
        !STORE.isFriendProgressDeleted(entry.record) &&
        friendsEpisodeKey(entry.record) === episodeKey
      )
      .sort((left, right) => {
        const roundOrder = Number(left.record.round) - Number(right.record.round);
        if (roundOrder) return roundOrder;
        const createdOrder = String(left.record.created_at || "").localeCompare(String(right.record.created_at || ""));
        return createdOrder || left.sourceIndex - right.sourceIndex;
      });
  }

  function friendsEntryByKey(key) {
    if (typeof key !== "string" || !key || key.length > 320) return null;
    return allFriendsEntriesForProfile().find(entry => entry.key === key) || null;
  }

  function friendsHistoryEntryByKey(key) {
    const entry = friendsEntryByKey(key);
    return entry && !STORE.isFriendHistoryDeleted(entry.record) ? entry : null;
  }

  function friendsStudyMomentText(record, preserveInvalid = false) {
    const date = String(record?.date || "");
    const validDate = typeof STORE?.isValidLocalDateKey === "function"
      ? STORE.isValidLocalDateKey(date)
      : validFriendsLocalDate(date);
    if (!validDate) return preserveInvalid && date ? date : "Date unavailable";
    const studyTime = String(record?.study_time ?? "");
    return validFriendsLocalTime(studyTime) ? `${date} ${studyTime}` : date;
  }

  function friendsHistoryPanelId(episodeKey) {
    const encodedKey = Array.from(String(episodeKey || ""), character =>
      character.codePointAt(0).toString(16)
    ).join("-");
    return `aimread-friends-history-${encodedKey || "unknown"}`;
  }

  function friendsEpisodeCardHtml(aggregate) {
    const expanded = state.friendsExpandedEpisodeKey === aggregate.episode_key;
    const latest = aggregate.latest_session || {};
    const title = `${aggregate.show_name || "Friends"} · ${aggregate.episode_code}`;
    const accessibleTitle = `${aggregate.show_name || "Friends"} ${aggregate.episode_code}`;
    const historyPanelId = friendsHistoryPanelId(aggregate.episode_key);
    const latestMode = latest.mode ? friendsModeLabel(latest.mode) : "Mode unavailable";
    const latestMoment = aggregate.has_valid_study_date
      ? friendsStudyMomentText(latest)
      : "Date unavailable";
    const disabled = state.friendsSaving || state.friendsEdit?.saving;
    const disabledAttribute = disabled ? "disabled" : "";
    const roundLabel = aggregate.max_round > 0 ? `Round ${aggregate.max_round}` : "Round unavailable";
    const roundHtml = aggregate.max_round > 0
      ? `${bilingualStatusHtml("Round")} ${aggregate.max_round}`
      : escapeHtml(roundLabel);
    const latestModeHtml = bilingualStatusHtml(latestMode);
    const sessionNoun = aggregate.session_count === 1 ? "session" : "sessions";
    const disclosureEnglish = `${expanded ? "Hide" : "Show"} session history for ${accessibleTitle}`;
    const disclosureChinese = `${expanded ? "收起" : "查看"} ${accessibleTitle} 学习历史`;
    return `
      <article class="aimread-friends-episode-card" data-friends-episode-key="${escapeAttr(aggregate.episode_key)}">
        <div class="aimread-friends-episode-heading">
          <div>
            <strong>${escapeHtml(title)}</strong>
            <small>${roundHtml} · ${latestModeHtml}</small>
          </div>
          <span class="aimread-friends-session-count aimread-bilingual-control" aria-label="${escapeAttr(bilingualAccessibleName(`${aggregate.session_count} ${sessionNoun}`, `${aggregate.session_count} 学习次数`))}">${aggregate.session_count} ${bilingualLabelHtml(sessionNoun)}</span>
        </div>
        <small class="aimread-friends-latest aimread-bilingual-control" aria-label="${escapeAttr(bilingualAccessibleName(`Latest: ${latestMoment}`, `最近学习：${latestMoment}`))}">${bilingualLabelHtml("Latest")}: ${escapeHtml(latestMoment)}</small>
        <div class="aimread-friends-mode-counts" aria-label="Subtitle mode counts / 字幕模式次数">
          <span class="aimread-friends-mode-badge aimread-bilingual-control" aria-label="${escapeAttr(bilingualAccessibleName(`Bilingual ${aggregate.bilingual_count}`, `双语字幕 ${aggregate.bilingual_count}`))}">${bilingualLabelHtml("Bilingual")} ×${aggregate.bilingual_count}</span>
          <span class="aimread-friends-mode-badge aimread-bilingual-control" aria-label="${escapeAttr(bilingualAccessibleName(`English ${aggregate.english_count}`, `英文字幕 ${aggregate.english_count}`))}">${bilingualLabelHtml("English")} ×${aggregate.english_count}</span>
          <span class="aimread-friends-mode-badge aimread-bilingual-control" aria-label="${escapeAttr(bilingualAccessibleName(`No subtitles ${aggregate.no_subtitle_count}`, `无字幕 ${aggregate.no_subtitle_count}`))}">${bilingualLabelHtml("No subtitles")} ×${aggregate.no_subtitle_count}</span>
          ${aggregate.other_mode_count > 0 ? `<span class="aimread-friends-mode-badge aimread-bilingual-control" aria-label="${escapeAttr(bilingualAccessibleName(`Other ${aggregate.other_mode_count}`, `其他 ${aggregate.other_mode_count}`))}">${bilingualLabelHtml("Other")} ×${aggregate.other_mode_count}</span>` : ""}
        </div>
        <div class="aimread-friends-card-actions">
          <button class="aimread-bilingual-control" type="button" data-edit-friends="${escapeAttr(aggregate.latest_entry?.key || "")}" aria-label="${escapeAttr(bilingualAccessibleName(`Edit latest individual session for ${accessibleTitle}`, `编辑 ${accessibleTitle} 最近记录`))}" ${disabledAttribute}>${bilingualLabelHtml("Edit latest")}</button>
          <button class="aimread-bilingual-control" type="button" data-add-next-friends="${escapeAttr(aggregate.episode_key)}" aria-label="${escapeAttr(bilingualAccessibleName(`Add next Round for ${accessibleTitle}`, `为 ${accessibleTitle} 添加下一轮`))}" ${disabledAttribute}>+ ${bilingualLabelHtml("Add Next Round")}</button>
          <button class="aimread-friends-more-button" type="button" data-toggle-friends-history="${escapeAttr(aggregate.episode_key)}" aria-expanded="${expanded}" aria-controls="${escapeAttr(historyPanelId)}" aria-label="${escapeAttr(bilingualAccessibleName(disclosureEnglish, disclosureChinese))}" title="${expanded ? "Hide history / 收起历史" : "Show history / 查看历史"}" ${disabledAttribute}>&#8942;</button>
        </div>
        ${expanded ? `
          <div class="aimread-friends-inline-history" id="${escapeAttr(historyPanelId)}" role="region" aria-label="${escapeAttr(bilingualAccessibleName(`Session history for ${accessibleTitle}`, `${accessibleTitle} 学习历史`))}">
            <h4 class="aimread-bilingual-control" aria-label="${escapeAttr(bilingualAccessibleName("History"))}">${bilingualLabelHtml("History")}</h4>
            ${aggregate.sessions.map(friendsHistoryRowHtml).join("")}
          </div>
        ` : ""}
      </article>
    `;
  }

  function friendsHistoryRowHtml(entry) {
    if (state.friendsEdit?.key === entry.key) {
      return friendsEditFormHtml(entry);
    }
    const item = entry.record;
    const title = `${item.show_name || "Friends"} S${pad(item.season)}E${pad(item.episode)} Round ${item.round}`;
    const deleteProcessing = state.processingFriendsDeletes.has(friendsDeleteToken("session", entry.key));
    const saving = state.friendsEdit?.saving;
    const status = item.completed ? "completed" : "partial";
    return `
      <div class="aimread-word-row aimread-friends-history-row" data-friends-history-key="${escapeAttr(entry.key)}">
        <div>
          <small class="aimread-friends-history-kicker">Friends History session</small>
          <strong>${escapeHtml(title)}</strong>
          <small>${escapeHtml(friendsStudyMomentText(item, true))} | ${bilingualStatusHtml(friendsModeLabel(item.mode))} | ${escapeHtml(item.speed || "-")} | ${escapeHtml(formatFriendsMinuteNumber(item.duration_minutes))} min | ${bilingualStatusHtml(status)}</small>
          ${item.notes ? `<small class="aimread-friends-history-notes">${escapeHtml(item.notes)}</small>` : ""}
        </div>
        <div class="aimread-friends-row-actions">
          <button class="aimread-bilingual-control" type="button" data-edit-friends="${escapeAttr(entry.key)}" aria-label="${escapeAttr(bilingualAccessibleName(`Edit ${title}`, `编辑 ${title}`))}" ${saving ? "disabled" : ""}>${bilingualLabelHtml("Edit")}</button>
          <button class="aimread-friends-delete-button aimread-bilingual-control" type="button" data-delete-friends-session="${escapeAttr(entry.key)}" aria-label="${escapeAttr(bilingualAccessibleName(`Delete ${title}`, `删除 ${title}`))}" ${(saving || deleteProcessing) ? "disabled" : ""}>${bilingualLabelHtml("Delete")}</button>
        </div>
      </div>
    `;
  }

  function friendsEditFormHtml(entry) {
    const item = entry.record;
    return `
      <div class="aimread-word-row aimread-friends-editor" data-friends-edit-form data-friends-history-key="${escapeAttr(entry.key)}">
        <div class="aimread-grid-2">
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Season")}<input name="season" type="number" min="1" step="1" required value="${escapeAttr(String(item.season ?? ""))}" aria-label="${escapeAttr(bilingualAccessibleName("Season"))}"></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Episode")}<input name="episode" type="number" min="1" step="1" required value="${escapeAttr(String(item.episode ?? ""))}" aria-label="${escapeAttr(bilingualAccessibleName("Episode"))}"></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Round")}<input name="round" type="number" min="1" step="1" required value="${escapeAttr(String(item.round ?? ""))}" aria-label="${escapeAttr(bilingualAccessibleName("Round"))}"></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Mode")}<select name="mode" required aria-label="${escapeAttr(bilingualAccessibleName("Mode"))}">${friendsModeOptionsHtml(item.mode)}</select></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Date")}<input name="date" type="date" required value="${escapeAttr(String(item.date ?? ""))}" aria-label="${escapeAttr(bilingualAccessibleName("Date"))}"></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Study time")}<input name="study_time" type="time" value="${escapeAttr(validFriendsLocalTime(item.study_time) ? String(item.study_time) : "")}" aria-label="${escapeAttr(bilingualAccessibleName("Study time"))}"></label>
          <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Learning minutes")}<input name="duration_minutes" type="number" min="0" step="any" required value="${escapeAttr(String(item.duration_minutes ?? ""))}" aria-label="${escapeAttr(bilingualAccessibleName("Learning minutes"))}"></label>
        </div>
        <label class="aimread-field aimread-bilingual-field">${bilingualLabelHtml("Notes")}<textarea name="notes" rows="2" aria-label="${escapeAttr(bilingualAccessibleName("Notes"))}">${escapeHtml(String(item.notes ?? ""))}</textarea></label>
        <p class="aimread-friends-edit-error" data-friends-edit-error role="alert" aria-live="polite">${escapeHtml(state.friendsEdit?.error || "")}</p>
        <div class="aimread-actions">
          <button class="aimread-bilingual-control" type="button" data-action="save-friends-edit" aria-label="${escapeAttr(bilingualAccessibleName("Save"))}" ${state.friendsEdit?.saving ? "disabled" : ""}>${bilingualLabelHtml("Save")}</button>
          <button class="aimread-bilingual-control" type="button" data-action="cancel-friends-edit" aria-label="${escapeAttr(bilingualAccessibleName("Cancel"))}" ${state.friendsEdit?.saving ? "disabled" : ""}>${bilingualLabelHtml("Cancel")}</button>
        </div>
      </div>
    `;
  }

  function positiveFriendsInteger(rawValue, label) {
    const text = String(rawValue ?? "").trim();
    if (!text) return { error: `${label} is required.` };
    const value = Number(text);
    if (!Number.isFinite(value) || !Number.isInteger(value) || value < 1) {
      return { error: `${label} must be a positive integer.` };
    }
    return { value };
  }

  function validFriendsLocalDate(value) {
    if (typeof STORE?.isValidLocalDateKey === "function") return STORE.isValidLocalDateKey(value);
    const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < 1 || month < 1 || month > 12 || day < 1) return false;
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return day <= days[month - 1];
  }

  function validateFriendsEdit(values = {}, originalRecord = {}) {
    const round = positiveFriendsInteger(values.round, "Round");
    if (round.error) return { ok: false, error: round.error };
    const season = positiveFriendsInteger(values.season, "Season");
    if (season.error) return { ok: false, error: season.error };
    const episode = positiveFriendsInteger(values.episode, "Episode");
    if (episode.error) return { ok: false, error: episode.error };

    const date = String(values.date ?? "");
    if (!date) return { ok: false, error: "Date is required." };
    if (!validFriendsLocalDate(date)) return { ok: false, error: "Date must be a real YYYY-MM-DD calendar date." };

    const durationText = String(values.duration_minutes ?? "").trim();
    if (!durationText) return { ok: false, error: "Learning minutes is required." };
    const duration = Number(durationText);
    if (!Number.isFinite(duration) || duration < 0) {
      return { ok: false, error: "Learning minutes must be a finite non-negative number." };
    }

    const patch = {
      round: round.value,
      date,
      duration_minutes: duration,
      season: season.value,
      episode: episode.value
    };
    const hasExtendedFields = ["mode", "study_time", "notes"].some(key =>
      Object.prototype.hasOwnProperty.call(values, key)
    );
    if (!hasExtendedFields) return { ok: true, patch };

    const mode = String(values.mode ?? "");
    if (!mode) return { ok: false, error: "Mode is required." };
    if (!friendsModeOptions(originalRecord.mode).includes(mode)) {
      return { ok: false, error: "Mode must be a configured option or the record's existing legacy mode." };
    }
    const studyTime = String(values.study_time ?? "");
    if (studyTime && !validFriendsLocalTime(studyTime)) {
      return { ok: false, error: "Study time must be empty or a valid 24-hour HH:mm value." };
    }
    return {
      ok: true,
      patch: {
        ...patch,
        mode,
        study_time: studyTime,
        notes: String(values.notes ?? "")
      }
    };
  }

  function renderReviews() {
    const groups = tasksByStatus();
    const rows = groups[state.reviewFilter] || groups.due;
    const displayed = new Map(rows.filter(task => !task.reviewed).map(task => [task.id, task]));
    for (const id of state.revealedReviewIds) {
      if (!displayed.has(id) || displayed.get(id) !== state.renderedReviewTasks.get(id)) state.revealedReviewIds.delete(id);
    }
    state.renderedReviewTasks = displayed;
    const stageCounts = reviewStageCounts(groups.due);
    const panelBody = body();
    panelBody.innerHTML = "";
    panelBody.innerHTML = `
      <section class="aimread-section">
        <h3>Review Queue</h3>
        <div class="aimread-metrics">
          <div class="aimread-metric"><strong>${groups.due.length}</strong><span>due now</span></div>
          <div class="aimread-metric"><strong>${groups.overdue.length}</strong><span>overdue</span></div>
          <div class="aimread-metric"><strong>${groups.done.length}</strong><span>done today</span></div>
        </div>
        <div class="aimread-stage-line">
          ${["D0", "D1", "D3", "D7", "D14"].map(stage => `<span class="aimread-stage-badge aimread-stage-pending">${stage}: ${stageCounts[stage] || 0}</span>`).join("")}
        </div>
      </section>
      <div class="aimread-filter-row">
        ${["due", "overdue", "done"].map(key => `<button class="aimread-bilingual-control" type="button" data-review-filter="${key}" aria-selected="${String(state.reviewFilter === key)}" aria-label="${escapeAttr(bilingualAccessibleName(`${key} (${groups[key].length})`, `${bilingualTranslation(key)}（${groups[key].length}）`))}">${bilingualLabelHtml(key)} (${groups[key].length})</button>`).join("")}
      </div>
      ${reviewListHtml(rows)}
    `;
    debugLog("review queue rendered", {
      filter: state.reviewFilter,
      due: groups.due.length,
      overdue: groups.overdue.length,
      done: groups.done.length
    });
  }

  function reviewListHtml(rows) {
    if (!rows.length) return `<div class="aimread-empty">No review tasks here.</div>`;
    return `<div class="aimread-word-list">${rows.map(task => reviewTaskHtml(task)).join("")}</div>`;
  }

  function reviewTaskHtml(task) {
    const item = findTaskItem(task);
    const revealed = state.revealedReviewIds.has(task.id) || task.reviewed;
    const useCase = item?.use_case || item?.meaning || item?.note || "Recall the word or expression before revealing.";
    const originalSentence = STORE.cardSource(item).sentence;
    const mySentence = item?.my_sentence || "";
    return `
      <article class="aimread-review-card">
        <div>
          <div class="aimread-review-word">${escapeHtml(taskLabel(task, item))}</div>
          <div class="aimread-context">${escapeHtml(task.item_type)} | ${escapeHtml(task.review_stage)} | due ${escapeHtml(formatDateTime(task.review_due_date))}</div>
        </div>
        <p>${escapeHtml(useCase)}</p>
        ${revealed ? `
          <div class="aimread-review-answer">
            <small>Expression / Word</small>
            <strong>${escapeHtml(taskLabel(task, item))}</strong>
            <small>Original sentence</small>
            <p>${escapeHtml(originalSentence || "No original sentence saved.")}</p>
            <small>My sentence</small>
            <p>${escapeHtml(mySentence || "No my sentence saved.")}</p>
          </div>
        ` : ""}
        ${task.reviewed ? `<span class="aimread-stage-badge aimread-stage-done">reviewed ${escapeHtml(formatDateTime(task.reviewed_at))}</span>` : revealed ? `
          <div class="aimread-actions">
            <button class="aimread-bilingual-control" type="button" data-review-action="again" data-task-id="${escapeAttr(task.id)}" aria-label="${escapeAttr(bilingualAccessibleName("Again"))}">${bilingualLabelHtml("Again")}</button>
            <button class="aimread-bilingual-control" type="button" data-review-action="hard" data-task-id="${escapeAttr(task.id)}" aria-label="${escapeAttr(bilingualAccessibleName("Hard"))}">${bilingualLabelHtml("Hard")}</button>
            <button class="aimread-bilingual-control" type="button" data-review-action="good" data-task-id="${escapeAttr(task.id)}" aria-label="${escapeAttr(bilingualAccessibleName("Good"))}">${bilingualLabelHtml("Good")}</button>
          </div>
        ` : `<div class="aimread-actions"><button class="aimread-bilingual-control" type="button" data-review-action="reveal" data-task-id="${escapeAttr(task.id)}" aria-label="${escapeAttr(bilingualAccessibleName("Reveal"))}">${bilingualLabelHtml("Reveal")}</button></div>`}
      </article>
    `;
  }

  function tasksByStatus() {
    const now = Date.now();
    const todayEnd = new Date(`${STORE.dateKey()}T23:59:59`).getTime();
    const start = new Date(`${STORE.dateKey()}T00:00:00`).getTime();
    const reviewTasks = profileRows("review_tasks");
    const open = reviewTasks.filter(task => isLearningReviewTask(task) && !task.reviewed && !task.archived);
    const done = reviewTasks.filter(task => {
      if (!isLearningReviewTask(task)) return false;
      if (!task.reviewed_at) return false;
      const reviewed = new Date(task.reviewed_at).getTime();
      return reviewed >= start && reviewed <= todayEnd;
    });
    return {
      due: STORE.distinctReviewTasks(open.filter(task => new Date(task.review_due_date).getTime() <= todayEnd).sort(sortTasks)),
      overdue: STORE.distinctReviewTasks(open.filter(task => new Date(task.review_due_date).getTime() < start).sort(sortTasks)),
      done: STORE.distinctReviewTasks(done.sort(sortTasks))
    };
  }

  function reviewStageCounts(tasks) {
    return tasks.reduce((counts, task) => {
      counts[task.review_stage] = (counts[task.review_stage] || 0) + 1;
      return counts;
    }, {});
  }

  function sortTasks(a, b) {
    return new Date(a.review_due_date) - new Date(b.review_due_date);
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

  function saveSelection() {
    return saveSelectionText("");
  }

  function openWordDraft(payload) {
    if (!payload?.word) {
      toast("Check the article and select the text again. / 请核对原文后重新选词。");
      return false;
    }
    hideSelectionPop();
    const previous = Boolean(wordDraft);
    if (!previous) {
      wordDraft = Object.freeze({word: payload.word, original_sentence: payload.original_sentence || ""});
    }
    state.selectedTab = "words";
    renderPanel();
    if (!document.getElementById("aimread-panel").classList.contains("aimread-open")) togglePanel(true);
    draftFields("words").word?.focus();
    toast(previous ? "Finish the open card first. / 已保留原词卡，请先处理草稿。" :
      "Review the sentence before saving. / 请核对原句后保存。");
    return !previous;
  }

  async function saveSelectionText(text) {
    return openWordDraft(selectionPayload(text));
  }

  function syncWordSaveControl() {
    const submit = body()?.querySelector("[data-manual-add-form]")?.querySelector('[type="submit"]');
    if (submit) submit.disabled = Boolean(submittingWord);
    if (wordNotice && document.getElementById("aimread-panel")?.classList.contains("aimread-open")) {
      toast(wordNotice);
      wordNotice = "";
    }
  }

  async function refreshSavedRecord(collection, id) {
    // A late snapshot from another draft cannot roll back a newer revision.
    const data = await STORE.getData();
    if (STORE.getStorageRevision(data) >= STORE.getStorageRevision(state.data)) state.data = data;
    return state.data[collection].some(row => row.id === id);
  }

  async function saveManualWord(form) {
    if (submittingWord || state.selectedTab !== "words" ||
        form !== body()?.querySelector("[data-manual-add-form]")) return;
    const submitted = wordDraft;
    if (!submitted || !matchesDraft("words", submitted)) {
      toast("Check your entries before saving. / 请重新核对填写内容。");
      return;
    }
    const word = cleanText(submitted.word);
    if (!word || !/[A-Za-z]/.test(word)) {
      toast("Manual card needs an English word or expression.");
      return;
    }
    const originalSentence = cleanText(submitted.original_sentence);
    const useCase = cleanText(submitted.use_case);
    const url = checkedLink(cleanText(submitted.source_url));
    if (url === null) {
      toast("Use an HTTP(S) link or leave it blank. / 请核对链接或留空。");
      return;
    }
    submittingWord = submitted;
    syncWordSaveControl();
    let result, refreshed = false;
    try {
      result = await STORE.saveWord({
        word, expression: word, original_sentence: originalSentence, sentence: originalSentence,
        context: originalSentence, my_sentence: cleanText(submitted.my_sentence), use_case: useCase,
        meaning: useCase, note: cleanText(submitted.note), source_title: cleanText(submitted.source_title), source_url: url
      });
      if (result?.item?.id) refreshed = await refreshSavedRecord("words", result.item.id);
    } catch (error) {
      if (submittingWord === submitted && String(error?.message).includes("Extension context invalidated")) {
        handleExtensionContextError(error);
      }
    }
    if (submittingWord !== submitted) return;
    submittingWord = null;
    const committed = Boolean(result?.item?.id);
    if (committed && wordDraft === submitted) wordDraft = null;
    const message = !committed
      ? "Save not confirmed. Check saved cards. / 保存未确认，请先核对词卡。"
      : !refreshed ? "Saved. Reload to check cards. / 已保存，请刷新核对词卡。"
      : wordDraft ? "Saved. Later edits are unsaved. / 已保存，新编辑尚未提交。"
      : result.duplicate ? "Card updated. / 已更新词卡。" : "Manual card saved. / 已保存词卡。";
    wordNotice = trimText(word, 32) + " · " + message;
    if (state.selectedTab === "words") {
      if (committed && !wordDraft) renderPanel();
      else syncWordSaveControl();
    }
    if (committed) highlightSavedWords();
  }

  async function saveWordCardEdit(form) {
    const id = form.dataset.wordId;
    const existing = profileRows("words").find(item => item.id === id);
    if (!existing) {
      toast("Saved card not found.");
      return;
    }

    const word = formValue(form, "word");
    if (!word || !/[A-Za-z]/.test(word)) {
      toast("Card needs an English word or expression.");
      return;
    }

    const url = checkedLink(formValue(form, "source_url"));
    if (url === null) {
      toast("Use an HTTP(S) link or leave it blank. / 请核对链接或留空。");
      return;
    }
    const originalSentence = formValue(form, "original_sentence");
    const useCase = formValue(form, "use_case");
    try {
      await STORE.updateRecord("words", id, {
        word,
        expression: word,
        normalized_word: STORE.normalizeWord(word),
        item_type: STORE.wordCount(word) > 1 ? "expression" : "word",
        memory_level: normalizeMemoryLevel(formValue(form, "memory_level") || existing.memory_level || "B"),
        original_sentence: originalSentence,
        sentence: originalSentence,
        my_sentence: formValue(form, "my_sentence"),
        use_case: useCase,
        meaning: useCase,
        note: formValue(form, "note"),
        source_title: formValue(form, "source_title"),
        source_url: url
      });
      await refreshData();
      renderPanel();
      toast("Card updated.");
    } catch (error) {
      if (handleExtensionContextError(error)) return;
      console.error("[AimReaderTracker] card edit failed", error);
      toast(error.message || "Card update failed.");
    }
  }

  function syncReadingSaveControl() {
    const page = state.readingFormRoute;
    const button = document.querySelector('#aimread-panel [data-action="save-reading"]');
    if (button) button.disabled = readingSaves.has(page);
    updateReadingTimingStatus();
    if (readingNotices.has(page) && page === currentRouteIdentity() &&
        document.getElementById("aimread-panel")?.classList.contains("aimread-open")) {
      toast(readingNotices.get(page));
      readingNotices.delete(page);
    }
  }

  async function saveReading() {
    if (isHomeWithoutArticle()) return;
    if (state.selectedTab === "today" || isStaleReadingForm()) {
      state.selectedTab = "reading";
      renderPanel();
      readingField("title")?.focus();
      return;
    }
    if (state.selectedTab !== "reading") return;
    const page = state.readingFormRoute;
    if (readingSaves.has(page)) return;
    const submitted = readingDrafts.get(page);
    if (!matchesDraft("reading", submitted)) {
      toast("Check your entries before saving. / 请重新核对填写内容。");
      return;
    }
    const payload = readingSessionPayload(submitted);
    if (!payload) return;
    const id = payload.article_id ? " [" + trimText(payload.article_id, 16) + "]" : "";
    const label = trimText(payload.source_title, 32) + id + " · " + formatProgressPercent(payload.progress_percent) + "%";
    const save = Object.freeze({ submitted, label });
    readingSaves.set(page, save);
    syncReadingSaveControl();
    let committed = false, refreshed = false;
    try {
      const result = await commitReadingSession(payload, submitted);
      committed = true;
      refreshed = await refreshSavedRecord("reading_sessions", result.item.id);
    } catch (error) {
      if (String(error?.message).includes("Extension context invalidated")) handleExtensionContextError(error);
    }
    if (readingSaves.get(page) !== save) return;
    readingSaves.delete(page);
    // Keep every field as the editing base until this point. Compare object
    // identity so even a discarded and retyped identical draft survives.
    if (committed && readingDrafts.get(page) === save.submitted) readingDrafts.delete(page);
    const message = !committed
      ? "Save not confirmed. Check history. / 保存未确认，请先检查历史。"
      : !refreshed ? "Saved. Reload to check history. / 已保存，请刷新核对历史。"
      : readingDrafts.has(page) ? "Saved. Later edits are unsaved. / 已保存，新编辑尚未提交。"
      : "Reading session saved. / 已保存阅读记录。";
    readingNotices.set(page, label + " · " + message);
    if (state.selectedTab !== "reading" || state.readingFormRoute !== page || isStaleReadingForm()) return;
    if (committed && !readingDrafts.has(page)) renderPanel();
    else syncReadingSaveControl();
  }

  function readingSessionPayload(draft = {}) {
    // Read only what was explicitly entered. No title, URL, progress, count
    // or timer from the page can become part of the saved article.
    function invalid(key, hint) { readingField(key)?.focus(); toast(hint); }
    const title = cleanText(draft.title);
    const url = checkedLink(cleanText(draft.url));
    const count = Number(draft.count);
    const minutes = Number(draft.time);
    const progress = Number(draft.progress);
    if (!title) return invalid("title", "Enter a title. / 请填写文章标题。");
    if (url === null) return invalid("url", "Check the URL or leave it blank. / 请核对网址或留空。");
    if (!Number.isSafeInteger(count) || count <= 0) return invalid("count", "Enter total words. / 请填写文章总词数。");
    if (draft.time && (!Number.isFinite(minutes) || minutes < 0 || !Number.isSafeInteger(Math.round(minutes * 60000)))) {
      return invalid("time", "Check the minutes. / 请核对分钟数。");
    }
    if (!draft.progress?.trim() || !Number.isFinite(progress) || progress < 0 || progress > 100) return invalid("progress", PROGRESS_REQUIRED);
    const source = {source_title: title, source_url: url, article_id:""};
    if (url) {
      const parsed = new URL(url);
      const match = /^(?:www\.)?aim-read\.top$/i.test(parsed.hostname) &&
        parsed.pathname.match(/^\/daily-feed\/([^/]+)\/?$/i);
      if (match) {
        try { source.article_id = decodeURIComponent(match[1]); }
        catch { return invalid("url", "Check the article ID. / 请核对文章链接。"); }
        source.source_type = "aim_daily_feed";
      }
    }
    const duration = buildReadingDurationPayload({
      manualDurationValid: Boolean(draft.time), manualMinutes: minutes, estimateMinutes: estimateReadingMinutes(count)
    });
    const end = normalizeProgressPercent(progress);
    const previous = previousProgressMaxForSource(source);
    const start = Math.min(end, previous);
    const words = estimateWordsReadFromProgress(count, start, end);
    return {
      ...source, ...duration, word_count:count, article_total_words:count, article_total_words_source:"manual",
      total_words:count, progress_percent:end, progress_percent_source:"manual",
      start_percent:start, end_percent:end, progress_max_percent:Math.max(previous,end), last_position_percent:end,
      words_read_estimated:words, new_progress_words:words, exposure_start_percent:start,
      exposure_end_percent:end, exposure_words_estimated:words,
      reading_round:cleanText(draft.round), completion_status:draft.status || "completed"
    };
  }

  function friendsLocalDate() {
    return typeof STORE?.dateKey === "function" ? STORE.dateKey() : "";
  }

  function friendsLocalTime() {
    if (typeof STORE?.timeKey === "function") return STORE.timeKey();
    const now = new Date();
    return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  }

  function friendsAggregateForDraft(aggregates, draft) {
    const profileId = STORE.getActiveProfileId(state.data);
    const episodeKey = friendsEpisodeKey({
      profile_id: profileId,
      show_name: draft?.show_name || CONFIG.friends?.showName || "Friends",
      season: validFriendsPositiveInteger(draft?.season),
      episode: validFriendsPositiveInteger(draft?.episode)
    });
    return (Array.isArray(aggregates) ? aggregates : []).find(item => item.episode_key === episodeKey) || null;
  }

  function createDefaultFriendsAddDraft(aggregates = friendsEpisodeAggregates(state.data)) {
    const sorted = sortFriendsEpisodeAggregates(aggregates, "latest");
    const configuredShow = cleanText(CONFIG.friends?.showName || "Friends") || "Friends";
    const normalizedConfiguredShow = configuredShow.toLowerCase();
    const anchor = sorted.find(item => cleanText(item.show_name).toLowerCase() === normalizedConfiguredShow) || sorted[0] || null;
    const suggestion = nextFriendsRoundAndMode(anchor?.sessions || []);
    return {
      profile_id: STORE.getActiveProfileId(state.data),
      show_name: anchor?.show_name || configuredShow,
      season: String(anchor?.season || 1),
      episode: String(anchor?.episode || 1),
      round: String(suggestion.round),
      mode: suggestion.mode,
      date: friendsLocalDate(),
      study_time: friendsLocalTime(),
      speed: String((Array.isArray(SPEEDS) && SPEEDS[0]) || "1.0x"),
      duration_minutes: "25",
      notes: "",
      completed: true
    };
  }

  function ensureFriendsAddDraft(aggregates = friendsEpisodeAggregates(state.data)) {
    const activeProfileId = STORE.getActiveProfileId(state.data);
    if (!state.friendsAddDraft || state.friendsAddDraft.profile_id !== activeProfileId) {
      state.friendsAddDraft = createDefaultFriendsAddDraft(aggregates);
    }
    return state.friendsAddDraft;
  }

  function friendsAddFieldId(field) {
    return {
      season: "friends-season",
      episode: "friends-episode",
      round: "friends-round",
      mode: "friends-mode",
      date: "friends-date",
      study_time: "friends-study-time",
      speed: "friends-speed",
      duration_minutes: "friends-duration",
      notes: "friends-notes",
      completed: "friends-completed"
    }[field] || "";
  }

  function applyFriendsAddDraftToControls(fields = null) {
    const draft = state.friendsAddDraft;
    if (!draft) return;
    const fieldNames = Array.isArray(fields) ? fields : Object.keys(draft);
    fieldNames.forEach(field => {
      const id = friendsAddFieldId(field);
      if (!id) return;
      const control = document.getElementById(id);
      if (!control) return;
      if (field === "completed") control.checked = Boolean(draft.completed);
      else control.value = String(draft[field] ?? "");
    });
  }

  function updateFriendsAddDraftFromControl(control) {
    const field = String(control?.dataset?.friendsAddField || "");
    if (!friendsAddFieldId(field)) return;
    const draft = ensureFriendsAddDraft();
    draft[field] = field === "completed" ? Boolean(control.checked) : control.value;
    if (field !== "season" && field !== "episode") return;
    const aggregate = friendsAggregateForDraft(friendsEpisodeAggregates(state.data), draft);
    const suggestion = nextFriendsRoundAndMode(aggregate?.sessions || []);
    draft.round = String(suggestion.round);
    draft.mode = suggestion.mode;
    applyFriendsAddDraftToControls(["round", "mode"]);
  }

  function currentFriendsAddValues() {
    const draft = ensureFriendsAddDraft();
    const value = field => {
      const control = document.getElementById(friendsAddFieldId(field));
      return control ? control.value : String(draft[field] ?? "");
    };
    return {
      show_name: draft.show_name,
      season: value("season"),
      episode: value("episode"),
      round: value("round"),
      mode: value("mode"),
      date: value("date"),
      study_time: value("study_time"),
      speed: value("speed"),
      duration_minutes: value("duration_minutes"),
      notes: value("notes"),
      completed: document.getElementById("friends-completed")?.checked ?? Boolean(draft.completed)
    };
  }

  function validateFriendsAdd(values = {}) {
    const editValidation = validateFriendsEdit({
      season: values.season,
      episode: values.episode,
      round: values.round,
      mode: values.mode,
      date: values.date,
      study_time: values.study_time,
      duration_minutes: values.duration_minutes,
      notes: values.notes
    });
    if (!editValidation.ok) return editValidation;
    const speed = String(values.speed || "");
    const configuredSpeeds = (Array.isArray(SPEEDS) ? SPEEDS : []).map(item => String(item));
    if (!speed || !configuredSpeeds.includes(speed)) {
      return { ok: false, error: "Speed must be a configured option." };
    }
    const showName = cleanText(values.show_name || CONFIG.friends?.showName || "Friends");
    if (!showName) return { ok: false, error: "Show name is required." };
    return {
      ok: true,
      payload: {
        show_name: showName,
        ...editValidation.patch,
        speed,
        completed: Boolean(values.completed)
      }
    };
  }

  function friendsDuplicateExists(payload, data = state.data) {
    const showName = cleanText(payload?.show_name).toLowerCase();
    const season = validFriendsPositiveInteger(payload?.season);
    const episode = validFriendsPositiveInteger(payload?.episode);
    const round = validFriendsPositiveInteger(payload?.round);
    return allFriendsEntriesForProfile(data).some(entry =>
      cleanText(entry.record.show_name).toLowerCase() === showName &&
      validFriendsPositiveInteger(entry.record.season) === season &&
      validFriendsPositiveInteger(entry.record.episode) === episode &&
      validFriendsPositiveInteger(entry.record.round) === round
    );
  }

  function setFriendsAddSaving(saving) {
    state.friendsSaving = Boolean(saving);
    document.querySelectorAll(
      '[data-action="save-friends"], [data-action="next-friends-round"], [data-add-next-friends]'
    ).forEach(button => {
      button.disabled = Boolean(saving);
    });
  }

  async function saveFriends() {
    if (state.friendsSaving) return { ok: false, in_flight: true };
    const values = currentFriendsAddValues();
    const validation = validateFriendsAdd(values);
    if (!validation.ok) {
      toast(validation.error);
      return { ok: false, validation_error: validation.error };
    }
    const payload = validation.payload;
    setFriendsAddSaving(true);
    let saved = false;
    try {
      if (friendsDuplicateExists(payload, await STORE.getData()) && !confirm(
        `${payload.show_name} S${pad(payload.season)}E${pad(payload.episode)} Round ${payload.round} already exists.\n\nAdd another separate learning session?`
      )) {
        setFriendsAddSaving(false);
        return { ok: false, cancelled: true };
      }
      const result = await STORE.saveVideoSession(payload);
      saved = true;
      await refreshData();
      const episodeKey = friendsEpisodeKey({
        profile_id: STORE.getActiveProfileId(state.data),
        show_name: payload.show_name,
        season: payload.season,
        episode: payload.episode
      });
      const aggregate = friendsEpisodeAggregates(state.data).find(item => item.episode_key === episodeKey);
      const suggestion = nextFriendsRoundAndMode(aggregate?.sessions || []);
      state.friendsAddDraft = {
        ...state.friendsAddDraft,
        profile_id: STORE.getActiveProfileId(state.data),
        show_name: payload.show_name,
        season: String(payload.season),
        episode: String(payload.episode),
        round: String(suggestion.round),
        mode: suggestion.mode,
        date: friendsLocalDate(),
        study_time: friendsLocalTime(),
        speed: payload.speed,
        duration_minutes: String(payload.duration_minutes),
        notes: "",
        completed: true
      };
      state.friendsSaving = false;
      state.selectedTab = "friends";
      renderPanel();
      toast("Friends session saved. Next Round is ready.");
      return { ok: true, result };
    } catch (error) {
      setFriendsAddSaving(false);
      if (saved) {
        toast("Saved. Reload to check Friends. / 已保存，请刷新核对 Friends。");
        return { ok:true, refreshed:false };
      }
      if (!handleExtensionContextError(error)) toast(error?.message || "Friends session save failed.");
      return { ok: false, error };
    }
  }

  function focusFriendsHistoryControl(key, selector) {
    setTimeout(() => {
      const controls = Array.from(document.querySelectorAll(selector));
      const control = controls.find(item =>
        item.dataset.editFriends === key ||
        item.closest?.("[data-friends-history-key]")?.dataset.friendsHistoryKey === key
      );
      control?.focus?.();
    }, 0);
  }

  function focusFriendsEpisodeControl(episodeKey, selector) {
    setTimeout(() => {
      const controls = Array.from(document.querySelectorAll(selector));
      const control = controls.find(item =>
        item.closest?.("[data-friends-episode-key]")?.dataset.friendsEpisodeKey === episodeKey
      );
      control?.focus?.();
    }, 0);
  }

  function focusFriendsFilterControl(id) {
    setTimeout(() => document.getElementById(id)?.focus?.(), 0);
  }

  function setFriendsExpandedEpisode(episodeKey) {
    const closing = state.friendsExpandedEpisodeKey === episodeKey;
    if (state.friendsEdit) {
      const editingEntry = friendsHistoryEntryByKey(state.friendsEdit.key);
      if (!closing || friendsEpisodeKey(editingEntry?.record) === episodeKey) state.friendsEdit = null;
    }
    state.friendsExpandedEpisodeKey = closing ? "" : episodeKey;
    return state.friendsExpandedEpisodeKey;
  }

  function toggleFriendsEpisodeHistory(episodeKey) {
    if (state.friendsEdit?.saving || state.friendsSaving) return;
    setFriendsExpandedEpisode(episodeKey);
    renderPanel();
    focusFriendsEpisodeControl(episodeKey, "[data-toggle-friends-history]");
  }

  function prefillFriendsAddFromEpisode(episodeKey) {
    if (state.friendsSaving) return false;
    const aggregate = friendsEpisodeAggregates(state.data).find(item => item.episode_key === episodeKey);
    if (!aggregate) {
      toast("This Friends episode is no longer available.");
      return false;
    }
    const current = ensureFriendsAddDraft();
    const suggestion = nextFriendsRoundAndMode(aggregate.sessions);
    state.friendsAddDraft = {
      ...current,
      profile_id: STORE.getActiveProfileId(state.data),
      show_name: aggregate.show_name,
      season: String(aggregate.season),
      episode: String(aggregate.episode),
      round: String(suggestion.round),
      mode: suggestion.mode,
      date: friendsLocalDate(),
      study_time: friendsLocalTime(),
      notes: "",
      completed: true
    };
    state.selectedTab = "friends";
    renderPanel();
    setTimeout(() => {
      const form = document.querySelector("[data-friends-add-form]");
      form?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
      document.getElementById("friends-round")?.focus?.();
    }, 0);
    return true;
  }

  function beginFriendsEdit(key) {
    if (state.friendsEdit?.saving) return;
    const entry = friendsHistoryEntryByKey(key);
    if (!entry) {
      toast("Friends history record is no longer available.");
      return;
    }
    state.friendsEdit = { key, record: entry.record, saving: false, error: "" };
    state.friendsExpandedEpisodeKey = friendsEpisodeKey(entry.record);
    state.selectedTab = "friends";
    renderPanel();
    focusFriendsHistoryControl(key, "[data-friends-edit-form] input[name='round']");
  }

  function cancelFriendsEdit() {
    if (!state.friendsEdit || state.friendsEdit.saving) return;
    const key = state.friendsEdit.key;
    state.friendsEdit = null;
    renderPanel();
    focusFriendsHistoryControl(key, "[data-edit-friends]");
  }

  function setFriendsEditError(message) {
    if (state.friendsEdit) state.friendsEdit.error = message || "";
    const error = document.querySelector("[data-friends-edit-error]");
    if (error) error.textContent = message || "";
  }

  function setFriendsEditSaving(saving) {
    if (state.friendsEdit) state.friendsEdit.saving = Boolean(saving);
    document.querySelectorAll(
      "[data-friends-edit-form] button, [data-edit-friends], [data-delete-friends-session], [data-toggle-friends-history], [data-add-next-friends]"
    ).forEach(button => {
      button.disabled = Boolean(saving);
    });
  }

  function currentFriendsEditValues() {
    const editor = document.querySelector("[data-friends-edit-form]");
    if (!editor) return null;
    const control = name => editor.querySelector(`[name='${name}']`);
    const values = {
      round: control("round")?.value ?? "",
      date: control("date")?.value ?? "",
      duration_minutes: control("duration_minutes")?.value ?? "",
      season: control("season")?.value ?? "",
      episode: control("episode")?.value ?? ""
    };
    if (["mode", "study_time", "notes"].some(name => control(name))) {
      values.mode = control("mode")?.value ?? "";
      values.study_time = control("study_time")?.value ?? "";
      values.notes = control("notes")?.value ?? "";
    }
    return values;
  }

  async function saveFriendsEdit() {
    const edit = state.friendsEdit;
    if (!edit || edit.saving) return;

    const values = currentFriendsEditValues();
    if (!values) {
      setFriendsEditError("The Friends editor is no longer available.");
      return;
    }
    const validation = validateFriendsEdit(values, edit.record);
    if (!validation.ok) {
      setFriendsEditError(validation.error);
      return;
    }

    setFriendsEditError("");
    setFriendsEditSaving(true);
    try {
      const result = hasStableFriendsId(edit.record)
        ? await STORE.updateRecord("video_sessions", edit.record.id, validation.patch)
        : await STORE.updateLegacyVideoSession(edit.record, validation.patch);
      const focusKey = result?.id ? `id:${result.id}` : edit.key;
      if (result?.id && !hasStableFriendsId(edit.record)) edit.record.id = result.id;
      await refreshData();
      state.friendsEdit = null;
      state.selectedTab = "friends";
      if (state.friendsExpandedEpisodeKey && !friendsEpisodeAggregates(state.data).some(
        aggregate => aggregate.episode_key === state.friendsExpandedEpisodeKey
      )) state.friendsExpandedEpisodeKey = "";
      renderPanel();
      focusFriendsHistoryControl(focusKey, "[data-edit-friends]");
      toast("Friends history updated.");
    } catch (error) {
      setFriendsEditSaving(false);
      const message = error?.code === "AMBIGUOUS_TARGET"
        ? "This legacy Friends record is ambiguous and was not changed."
        : error?.code === "NOT_FOUND"
          ? "This Friends record no longer exists or changed before saving."
          : (error?.message || "Friends history update failed.");
      setFriendsEditError(message);
    }
  }

  async function handleReviewAction(button) {
    const taskId = button.dataset.taskId;
    const action = button.dataset.reviewAction;
    if (!state.renderedReviewTasks.has(taskId)) return;
    if (action === "reveal") {
      state.revealedReviewIds.add(taskId);
      renderPanel();
      return;
    }
    if (!state.revealedReviewIds.has(taskId) || state.processingReviewIds.has(taskId)) return;
    state.processingReviewIds.add(taskId);
    button.closest(".aimread-review-card")?.querySelectorAll("[data-review-action]").forEach(item => {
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
      if (!task || !state.revealedReviewIds.has(taskId)) return;
      const beforeStage = task?.review_stage || "";
      const item = task ? findTaskItem(task) : null;
      await STORE.completeReviewTask(taskId, task);
      const next = nextReviewStage(beforeStage, item);
      state.revealedReviewIds.delete(taskId);
      await refreshData();
      renderPanel();
      debugLog("review card updated", { taskId, action: "good", beforeStage, next });
      toast(next ? `Good. Next: ${next}.` : "Good. Item archived.");
    } catch (error) {
      if (handleExtensionContextError(error)) return;
      if (error.code === "STALE_REVIEW") return refreshStaleReview(taskId, error);
      console.error("[AimReaderTracker] review good failed", error);
      toast(error.message || "Review failed.");
    }
  }

  async function refreshStaleReview(taskId, error) {
    state.revealedReviewIds.delete(taskId);
    try {
      await refreshData();
      renderPanel();
      toast(error.message);
    } catch {
      toast("Review changed. Please reload to refresh.");
    }
  }

  async function markReviewHard(taskId) {
    try {
      const task = state.renderedReviewTasks.get(taskId);
      if (!task) throw new Error("Review task not found.");
      await STORE.markReviewTaskHard(task.id, task);
      state.revealedReviewIds.delete(taskId);
      await refreshData();
      renderPanel();
      debugLog("review card updated", { taskId, action: "hard", stage: task.review_stage });
      toast(`Hard. Kept ${task.review_stage}, scheduled sooner.`);
    } catch (error) {
      if (handleExtensionContextError(error)) return;
      if (error.code === "STALE_REVIEW") return refreshStaleReview(taskId, error);
      console.error("[AimReaderTracker] review hard failed", error);
      toast(error.message || "Could not mark hard.");
    }
  }

  async function markReviewAgain(taskId) {
    try {
      const task = state.renderedReviewTasks.get(taskId);
      if (!task) throw new Error("Review task not found.");
      await STORE.markReviewTaskAgain(task.id, task);
      state.revealedReviewIds.delete(taskId);
      await refreshData();
      renderPanel();
      debugLog("review card updated", { taskId, action: "again", stage: "D1" });
      toast("Again. Moved to D1 / tomorrow.");
    } catch (error) {
      if (handleExtensionContextError(error)) return;
      if (error.code === "STALE_REVIEW") return refreshStaleReview(taskId, error);
      console.error("[AimReaderTracker] review again failed", error);
      toast(error.message || "Could not mark again.");
    }
  }

  async function completeReview(taskId) {
    await markReviewGood(taskId);
  }

  async function deleteWordItem(id) {
    await STORE.deleteWord(id);
    await refreshData();
    renderPanel();
    highlightSavedWords();
    toast("Deleted.");
  }

  async function deleteReadingSession(id) {
    if (!confirm("Delete this reading history record?")) return;
    await STORE.deleteRecord("reading_sessions", id, { cascadeReviewTasks: false });
    await refreshData();
    renderPanel();
    toast("Reading session deleted.");
  }

  function friendsDeleteToken(view, key) {
    return `${view}:${key}`;
  }

  function friendsSessionDeleteConfirmationMessage(item) {
    const episode = `${item?.show_name || "Friends"} S${pad(item?.season)}E${pad(item?.episode)}`;
    const roundAndMode = `Round ${item?.round || "-"} · ${friendsModeLabel(item?.mode)}`;
    const studyMoment = friendsStudyMomentText(item, true);
    return `Delete this learning session from Friends?\n\n${episode}\n${roundAndMode}\n${studyMoment}\n\nThe saved row will be hidden from Friends views but retained internally for data-safety compatibility.`;
  }

  function setFriendsDeleteButtons(key, disabled) {
    document.querySelectorAll("[data-delete-friends-session]").forEach(button => {
      if (button.dataset?.deleteFriendsSession === key) button.disabled = Boolean(disabled);
    });
  }

  async function requestDeleteFriendSession(key) {
    if (typeof key !== "string" || !key || key.length > 320) {
      toast("Friends deletion request is invalid.");
      return { ok: false, code: "INVALID_PAYLOAD" };
    }
    const entry = friendsEntryByKey(key);
    if (!entry) {
      toast("This Friends record is no longer available.");
      return { ok: false, code: "NOT_FOUND" };
    }
    if (STORE.isFriendRecordFullyDeleted(entry.record)) return { ok: true, already_deleted: true };

    const token = friendsDeleteToken("session", key);
    if (state.processingFriendsDeletes.has(token)) return { ok: true, in_flight: true };
    const returnFocus = document.activeElement;
    if (!confirm(friendsSessionDeleteConfirmationMessage(entry.record))) {
      returnFocus?.focus?.();
      return { ok: false, cancelled: true };
    }

    const episodeKey = friendsEpisodeKey(entry.record);
    state.processingFriendsDeletes.add(token);
    setFriendsDeleteButtons(key, true);
    try {
      const result = await STORE.deleteFriendSession(entry.record);
      await refreshData();
      if (state.friendsEdit?.key === key) state.friendsEdit = null;
      const episodeStillVisible = friendsEpisodeAggregates(state.data).some(
        aggregate => aggregate.episode_key === episodeKey
      );
      if (!episodeStillVisible && state.friendsExpandedEpisodeKey === episodeKey) {
        state.friendsExpandedEpisodeKey = "";
      }
      state.selectedTab = "friends";
      renderPanel();
      if (episodeStillVisible) focusFriendsEpisodeControl(episodeKey, "[data-toggle-friends-history]");
      toast("Friends learning session deleted.");
      return { ok: true, result };
    } catch (error) {
      const message = error?.code === "AMBIGUOUS_TARGET"
        ? "This legacy Friends record is ambiguous and was not deleted."
        : error?.code === "NOT_FOUND"
          ? "This Friends record no longer exists or belongs to another Profile."
          : (error?.message || "Friends deletion failed.");
      toast(message);
      returnFocus?.focus?.();
      return { ok: false, code: error?.code || "MUTATION_FAILED", error };
    } finally {
      state.processingFriendsDeletes.delete(token);
      setFriendsDeleteButtons(key, false);
    }
  }

  function setNextFriendsRound() {
    if (state.friendsSaving) return;
    const draft = ensureFriendsAddDraft();
    const current = currentFriendsAddValues();
    Object.assign(draft, current);
    const aggregate = friendsAggregateForDraft(friendsEpisodeAggregates(state.data), draft);
    const suggestion = nextFriendsRoundAndMode(aggregate?.sessions || []);
    draft.round = String(suggestion.round);
    draft.mode = suggestion.mode;
    draft.date = friendsLocalDate();
    draft.study_time = friendsLocalTime();
    applyFriendsAddDraftToControls(["round", "mode", "date", "study_time"]);
    document.getElementById("friends-round")?.focus?.();
    toast(`Suggested Round ${suggestion.round}: ${friendsModeLabel(suggestion.mode)}.`);
  }

  function injectSelectionUnlockCss() {
    removeSelectionUnlockCss();
    refreshArticleRoot();
    const root = state.articleRoot;
    if (!root) return;

    const style = el("style", { id: "aimread-selection-unlock-style" });
    style.textContent = `
      .aimread-selection-unlock-target :where(p, li, blockquote, h1, h2, h3, h4, h5, h6, span, strong, em, b, i, code, pre):not([contenteditable]):not([contenteditable] *):not(input *):not(textarea *):not(select *):not(button *):not([role="button"] *):not([data-aim-tracker-root="true"]):not([data-aim-tracker-root="true"] *):not(aside *):not([role="dialog"] *):not([aria-modal="true"] *):not([role="menu"] *):not([class*="sidebar" i] *):not([class*="side-bar" i] *):not([class*="lookup" i] *) {
        user-select: text !important;
        -webkit-user-select: text !important;
      }
    `;
    root.classList.add("aimread-selection-unlock-target");
    state.selectionUnlockRoot = root;
    document.documentElement.append(style);
  }

  function removeSelectionUnlockCss() {
    document.getElementById("aimread-selection-unlock-style")?.remove();
    state.selectionUnlockRoot?.classList.remove("aimread-selection-unlock-target");
    state.selectionUnlockRoot = null;
  }

  function enableWordPicker() {
    disableWordPicker();
    injectSelectionUnlockCss();
    state.wordPickerEnabled = true;
    document.addEventListener("click", handleWordPickerClick, true);
    toast("Word Picker enabled. Click an English word.");
  }

  async function handleWordPickerClick(event) {
    if (!state.wordPickerEnabled || !event.isTrusted) return;
    if (event.target.closest?.("#aimread-panel, #aimread-toolbar, #aimread-selection-pop")) return;
    event.preventDefault();
    event.stopPropagation();
    disableWordPicker();

    const payload = wordPayloadFromPoint(event.clientX, event.clientY, event.target);

    if (!payload.word) {
      toast("Word Picker could not capture text. Try Manual Add.");
      return;
    }

    openWordDraft(payload);
  }

  function disableWordPicker() {
    state.wordPickerEnabled = false;
    document.removeEventListener("click", handleWordPickerClick, true);
    removeSelectionUnlockCss();
  }

  function wordPayloadFromPoint(clientX, clientY, clickedElement) {
    const caret = caretFromPoint(clientX, clientY);
    const textNode = normalizeTextNode(caret.node, caret.offset, clickedElement);
    const block = selectionBlock(textNode?.parentElement || clickedElement);
    const source = selectionContext(block);
    if (!source || !textNode || textNode.isConnected === false) return { word: "" };
    const context = cleanText(block.innerText || block.textContent);
    const offset = paragraphOffset(block, textNode, caret.offset);
    const word = offset == null ? wordAroundOffset(textNode.nodeValue || "", caret.offset) : wordAroundOffset(context, offset);
    if (!word) return { word: "" };
    const sentence = sentenceFromContext(context, word, offset);

    return {
      word,
      sentence,
      original_sentence: sentence,
      context: trimText(context, 420),
      source_title: "",
      source_url: "",
      note: ""
    };
  }

  function caretFromPoint(clientX, clientY) {
    if (document.caretPositionFromPoint) {
      const position = document.caretPositionFromPoint(clientX, clientY);
      if (position) return { node: position.offsetNode, offset: position.offset };
    }
    if (document.caretRangeFromPoint) {
      const range = document.caretRangeFromPoint(clientX, clientY);
      if (range) return { node: range.startContainer, offset: range.startOffset };
    }
    return { node: null, offset: 0 };
  }

  function normalizeTextNode(node, offset, clickedElement) {
    if (node?.nodeType === Node.TEXT_NODE) return node;
    const candidate = node?.childNodes?.[offset] || clickedElement;
    if (candidate?.nodeType === Node.TEXT_NODE) return candidate;
    const root = candidate?.nodeType === Node.ELEMENT_NODE ? candidate : clickedElement;
    if (!root) return null;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(textNode) {
        return cleanText(textNode.nodeValue || "") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    return walker.nextNode() ? walker.currentNode : null;
  }

  function wordAroundOffset(text, offset) {
    const matches = [...String(text || "").matchAll(WORD_RE)];
    if (!matches.length) return "";
    const exact = matches.find(match => offset >= match.index && offset <= match.index + match[0].length);
    if (exact) return exact[0];
    return matches
      .map(match => ({ word: match[0], distance: Math.min(Math.abs(offset - match.index), Math.abs(offset - (match.index + match[0].length))) }))
      .sort((a, b) => a.distance - b.distance)[0]?.word || "";
  }

  function selectionBlock(element) {
    return element?.closest?.("p, li, blockquote, .article-paragraph") ||
      element?.closest?.("article, main, section, div");
  }

  function paragraphOffset(block, container, offset) {
    if (!block || !container || !document.createRange) return null;
    try {
      const prefix = document.createRange();
      prefix.selectNodeContents(block);
      prefix.setEnd(container, offset);
      // Preserve the normalized trailing space before a selected inline span.
      return cleanText(prefix.toString() + "|").length - 1;
    } catch {
      return null;
    }
  }

  function retireSelection() {
    const pending = Boolean(state.selectionAnchor);
    clearTimeout(state.selectionTimer);
    hideSelectionPop();
    if (pending) state.selectionAnchor = {context:null};
    selectionObserver?.disconnect();
    selectionObserver = null;
    observedRoot = null;
    renderGeneration += 1;
  }

  function selectionContext(block) {
    syncRouteState();
    if (!block?.isConnected || isHomeWithoutArticle() || block.closest?.(TRACKER_OWNED_ROOT_SELECTOR) ||
        block.closest?.(READING_ACTIVITY_EXCLUDED_SELECTOR) ||
        document.querySelector('.animate-shimmer, [aria-busy="true"], [data-paywall], .paywall')) return null;
    const root = block.closest?.("article") || block.closest?.("main") || block;
    if (observedRoot !== root) {
      selectionObserver?.disconnect();
      observedRoot = root;
      renderGeneration += 1;
      if (typeof MutationObserver === "function") {
        selectionObserver = new MutationObserver(() => { renderGeneration += 1; });
        selectionObserver.observe(root, {childList:true, characterData:true, subtree:true, attributes:true,
          attributeFilter:["data-article-id", "aria-busy", "data-paragraph-index"]});
      }
    }
    if (selectionObserver?.takeRecords().length) renderGeneration += 1;
    // Browser identity only invalidates stale selections. No verified site
    // protocol binds an article, render revision or new paragraph to it.
    return Object.freeze({browserDocument, entry:window.navigation?.currentEntry?.id, href:location.href,
      epoch:state.routeEpoch, root, renderGeneration, articleId:null, paragraphOwner:null});
  }

  function captureSelectionAnchor() {
    const meta = selectionMeta();
    if (!meta.text || !meta.block) return null;
    const context = selectionContext(meta.block);
    return Object.freeze({ ...meta, context });
  }

  function selectionMeta() {
    const selection = window.getSelection();
    const rawText = cleanText(selection?.toString() || "");
    if (!selection || !selection.rangeCount || !rawText) return { text: rawText, sentence: "", context: "" };

    const rangeInfo = selectionTextNodeInfo(selection);
    const container = rangeInfo.textNode?.parentElement || (
      rangeInfo.range?.commonAncestorContainer?.nodeType === Node.TEXT_NODE
        ? rangeInfo.range.commonAncestorContainer.parentElement
        : rangeInfo.range?.commonAncestorContainer
    );
    const block = selectionBlock(container);
    const { startContainer, startOffset, endContainer, endOffset } = rangeInfo.range;
    const paragraph = cleanText(block?.innerText || block?.textContent || "");
    const offset = paragraphOffset(block, startContainer, startOffset);
    if (startContainer.isConnected === false || endContainer.isConnected === false ||
        block?.contains?.(endContainer) === false || !paragraph.includes(rawText)) return { text: rawText };
    const inParagraph = offset !== null && paragraph.slice(offset, offset + rawText.length) === rawText;
    const text = inParagraph
      ? expandSelectionToFullWord(rawText, paragraph, offset, offset + rawText.length)
      : startContainer === endContainer
        ? expandSelectionToFullWord(rawText, rangeInfo.textNodeContent, rangeInfo.startOffset, rangeInfo.endOffset)
        : rawText;
    const sentence = sentenceFromContext(paragraph, text, offset);
    return {
      text, rawText, sentence, context: trimText(paragraph, 420), paragraph, block, offset,
      startContainer, startOffset, endContainer, endOffset
    };
  }

  function selectionPayload(requested = "") {
    const anchor = state.selectionAnchor;
    const current = captureSelectionAnchor();
    const requestedWord = cleanText(requested);
    if (!current?.context || !/[A-Za-z]/.test(current.text) ||
        (requestedWord && requestedWord !== current.rawText && requestedWord !== current.text)) return {word:""};
    if (anchor && (!anchor.context ||
        Object.keys(current.context).some(key => anchor.context[key] !== current.context[key]) ||
        ["block", "paragraph", "text", "offset", "startContainer", "startOffset", "endContainer", "endOffset"]
          .some(key => anchor[key] !== current[key]))) return {word:""};
    return {word:current.text, sentence:current.sentence, original_sentence:current.sentence,
      context:current.sentence, source_title:"", source_url:"", note:""};
  }

  function expandSelectionToFullWord(rawText, text, startOffset, endOffset) {
    if (!text) return rawText;
    let left = clampOffset(Math.min(startOffset, endOffset), text);
    let right = clampOffset(Math.max(startOffset, endOffset), text);

    if (left === right && rawText) right = clampOffset(left + rawText.length, text);
    if (left === right && left > 0 && isWordCharAt(text, left - 1)) left -= 1;

    while (left > 0 && isWordCharAt(text, left - 1)) left -= 1;
    while (right < text.length && isWordCharAt(text, right)) right += 1;

    const expanded = cleanText(text.slice(left, right));
    const finalWord = shouldUseExpandedWord(rawText, expanded) ? expanded : rawText;
    return finalWord || rawText;
  }

  function selectionTextNodeInfo(selection) {
    if (!selection || !selection.rangeCount) {
      return { range: null, textNode: null, startOffset: 0, endOffset: 0, textNodeContent: "" };
    }

    const range = selection.getRangeAt(0);
    const textNode = range.startContainer.nodeType === Node.TEXT_NODE
      ? range.startContainer
      : normalizeTextNode(
        range.startContainer,
        range.startOffset,
        range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : null
      );
    const textNodeContent = textNode?.nodeValue || "";
    const startOffset = textNode === range.startContainer ? range.startOffset : 0;
    const endOffset = textNode === range.endContainer ? range.endOffset : startOffset;

    return {
      range,
      textNode,
      startOffset: clampOffset(startOffset, textNodeContent),
      endOffset: clampOffset(endOffset, textNodeContent),
      textNodeContent
    };
  }

  function shouldUseExpandedWord(rawText, expanded) {
    const raw = cleanText(rawText);
    const full = cleanText(expanded);
    if (!full) return false;
    if (!raw) return true;
    if (raw === full) return false;
    if (raw.length <= 3) return true;
    return /^[A-Za-z]+$/.test(raw) &&
      full.length > raw.length &&
      full.toLowerCase().includes(raw.toLowerCase());
  }

  function isWordCharAt(text, index) {
    const char = text[index];
    if (!char) return false;
    if (/[A-Za-z]/.test(char)) return true;
    if (char === "'" || char === "’") return hasLetterAt(text, index - 1) || hasLetterAt(text, index + 1);
    if (char === "-") return hasLetterAt(text, index - 1) && hasLetterAt(text, index + 1);
    if (char === ".") return isSafeAbbreviationPeriod(text, index);
    return false;
  }

  function isSafeAbbreviationPeriod(text, index) {
    return hasLetterAt(text, index - 1) && hasLetterAt(text, index + 1);
  }

  function hasLetterAt(text, index) {
    return index >= 0 && index < text.length && /[A-Za-z]/.test(text[index]);
  }

  function clampOffset(offset, text) {
    return Math.max(0, Math.min(Number(offset) || 0, String(text || "").length));
  }

  function sentenceFromContext(context, selected, offset = null) {
    const clean = cleanText(context);
    if (!clean) return "";
    const lower = clean.toLowerCase();
    const term = cleanText(selected).toLowerCase();
    let index = lower.indexOf(term);
    if (offset !== null) {
      const at = lower.lastIndexOf(term, offset);
      if (at >= 0 && offset <= at + term.length) index = at;
    }
    if (index < 0) return trimText(clean, 260);
    const before = clean.slice(0, index);
    const after = clean.slice(index + selected.length);
    const start = Math.max(before.lastIndexOf("."), before.lastIndexOf("?"), before.lastIndexOf("!"), before.lastIndexOf("。"));
    const endMarks = [after.indexOf("."), after.indexOf("?"), after.indexOf("!"), after.indexOf("。")].filter(pos => pos >= 0);
    const end = endMarks.length ? index + selected.length + Math.min(...endMarks) + 1 : clean.length;
    return clean.slice(start + 1, end).trim();
  }

  function showSelectionPop(anchor = captureSelectionAnchor()) {
    const pop = document.getElementById("aimread-selection-pop");
    const selection = window.getSelection();
    const text = cleanText(selection?.toString() || "");
    if (!text || !selection.rangeCount || !/[A-Za-z]/.test(text)) {
      hideSelectionPop();
      return;
    }
    state.selectionAnchor = anchor;
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    pop.style.left = `${Math.min(window.innerWidth - 20, Math.max(12, rect.left))}px`;
    pop.style.top = `${Math.max(12, rect.top - 48)}px`;
    pop.style.display = "flex";
  }

  function hideSelectionPop() {
    state.selectionAnchor = null;
    const pop = document.getElementById("aimread-selection-pop");
    if (pop) pop.style.display = "none";
  }

  function highlightSavedWords() {
    const token = ++state.highlightToken;
    setTimeout(() => {
      if (token !== state.highlightToken) return;
      const root = state.articleRoot || document.body;
      unwrapHighlights(root);
      // V1.1.2: cleanup only. Saving a word must not visually alter webpage text.
    }, 80);
  }

  function unwrapHighlights(root) {
    const affectedParents = new Set();
    root.querySelectorAll("mark.aimread-word").forEach(mark => {
      const parent = mark.parentNode;
      mark.replaceWith(document.createTextNode(mark.textContent || ""));
      if (parent) affectedParents.add(parent);
    });
    affectedParents.forEach(parent => parent.normalize());
  }

  function findTaskItemInData(task, data = state.data) {
    if (task.item_type === "article") return STORE.recordsForProfile(data, "reading_sessions").find(item => item.id === task.item_id);
    if (task.item_type === "episode") return STORE.recordsForProfile(data, "video_sessions").find(item => item.id === task.item_id);
    return STORE.recordsForProfile(data, "words").find(item => item.id === task.item_id);
  }

  function findTaskItem(task) {
    return findTaskItemInData(task, state.data);
  }

  function isLearningReviewTask(task) {
    return task?.item_type !== "episode" && task?.item_type !== "article";
  }

  function taskLabel(task, item) {
    if (task.item_type === "article") return item?.source_title || "Article";
    if (task.item_type === "episode") return item ? `${item.show_name} S${pad(item.season)}E${pad(item.episode)} R${item.round}` : "Episode";
    return item?.word || "Word";
  }

  function downloadText(filename, text, type) {
    const blob = new Blob([type.includes("csv") ? "\ufeff" + text : text], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  function speakSelection() {
    const text = selectionMeta().text || cleanText(state.articleRoot?.querySelector("p")?.innerText || "");
    if (!text) return toast("No text to speak.");
    void speak(text);
  }

  async function speak(text) {
    const clean = trimText(text, 500);
    const controller = globalThis.AimReadSpeech;
    if (!clean || typeof controller?.speak !== "function") {
      toast(GENERIC_SPEECH_UNAVAILABLE_MESSAGE);
      return false;
    }
    try {
      const started = await controller.speak(clean);
      if (!started) toast(speechFailureMessage(controller));
      return started;
    } catch {
      toast(GENERIC_SPEECH_UNAVAILABLE_MESSAGE);
      return false;
    }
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

  function updateProgress() {
    syncRouteState();
    const container = syncManagedScrollContainer();
    const progress = scrollProgressPercent(container);
    state.lastProgressPercent = progress;
    const progressEl = document.getElementById("aimread-progress");
    if (progressEl) progressEl.style.width = `${progress ?? 0}%`;
  }

  function scheduleProgressUpdate() {
    if (state.progressFrame !== null) return;
    state.progressFrame = requestAnimationFrame(() => {
      state.progressFrame = null;
      updateProgress();
    });
  }

  function cancelScheduledProgressUpdate() {
    if (state.progressFrame !== null) cancelAnimationFrame(state.progressFrame);
    state.progressFrame = null;
  }

  function handleViewportChange() {
    syncManagedScrollContainer();
    scheduleProgressUpdate();
    positionReviewSidecar();
  }

  function handleWindowScroll(event) {
    scheduleProgressUpdate();
    noteReadingActivity(event, "scroll");
  }

  function handleManagedScroll(event) {
    scheduleProgressUpdate();
    if (event?.currentTarget === state.managedScrollContainer) noteReadingActivity(event, "scroll");
  }

  function scrollProgressPercent(container = syncManagedScrollContainer()) {
    if (isReadingContentLoading()) return null;
    const metrics = readingScrollMetrics(container);
    if (!metrics || metrics.max <= 0) return 0;
    return normalizeProgressPercent((metrics.scrollTop / metrics.max) * 100);
  }

  function readingScrollMetrics(container = syncManagedScrollContainer()) {
    if (!container || isDocumentScroller(container)) {
      const scroller = document.scrollingElement || document.documentElement;
      const viewport = window.innerHeight || scroller.clientHeight || 1;
      return {
        scrollTop: window.scrollY || scroller.scrollTop || 0,
        max: Math.max(0, scroller.scrollHeight - viewport)
      };
    }
    return {
      scrollTop: container.scrollTop || 0,
      max: Math.max(0, container.scrollHeight - container.clientHeight)
    };
  }

  function detectReadingScrollContainer() {
    const candidates = [...document.querySelectorAll("main, [role='main'], article, section, div")]
      .filter(isUsableScrollContainer)
      .sort((a, b) => scoreScrollContainer(b) - scoreScrollContainer(a));
    return candidates[0] || document.scrollingElement || document.documentElement;
  }

  function syncManagedScrollContainer(container = detectReadingScrollContainer()) {
    const nextContainer = !container || isDocumentScroller(container) ? null : container;
    if (nextContainer === state.managedScrollContainer) return container;
    removeManagedScrollListener();
    if (nextContainer) {
      nextContainer.addEventListener("scroll", handleManagedScroll, { passive: true });
      state.managedScrollContainer = nextContainer;
    }
    return container;
  }

  function removeManagedScrollListener() {
    if (state.managedScrollContainer) {
      state.managedScrollContainer.removeEventListener("scroll", handleManagedScroll);
    }
    state.managedScrollContainer = null;
  }

  function isUsableScrollContainer(element) {
    if (!element || element.closest?.('[data-aim-tracker-root="true"], #aimread-panel, #aimread-toolbar')) return false;
    if (element.closest?.('aside, [role="complementary"], [role="dialog"], [aria-modal="true"], [role="menu"], .annotation-scroll, [class*="annotation" i], [class*="analysis" i], [class*="sidebar" i], [class*="side-bar" i], [class*="lookup" i]')) return false;
    if (element.hidden || element.getAttribute?.("aria-hidden") === "true") return false;
    const style = getComputedStyle(element);
    const overflowY = style.overflowY || style.overflow;
    if (!/^(auto|scroll)$/i.test(overflowY)) return false;
    if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
    if (element.scrollHeight <= element.clientHeight + 80) return false;
    const rect = element.getBoundingClientRect();
    if (rect.width < 240 || rect.height < 240) return false;
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
    if (rect.bottom <= 0 || rect.right <= 0 || rect.top >= viewportHeight || rect.left >= viewportWidth) return false;
    return true;
  }

  function scoreScrollContainer(element) {
    const textLength = textWithoutTrackerUi(element).length;
    const rect = element.getBoundingClientRect();
    const className = String(element.className || "");
    return (
      Math.min(textLength, 4000) +
      Math.min(element.scrollHeight - element.clientHeight, 3000) +
      (/(h-screen|overflow-y-auto|overflow-y-scroll)/i.test(className) ? 1200 : 0) +
      (element.matches("main, [role='main']") ? 800 : 0) +
      Math.min(rect.height, 1200)
    );
  }

  function isDocumentScroller(element) {
    return (
      !element ||
      element === document.body ||
      element === document.documentElement ||
      element === document.scrollingElement
    );
  }

  function isReadingContentLoading() {
    return Boolean(document.querySelector('.animate-shimmer, [aria-busy="true"]'));
  }

  function normalizeProgressPercent(value) {
    if (value === null || value === undefined || value === "") return null;
    const number = parseFloat(String(value).replace("%", ""));
    if (!Number.isFinite(number)) return null;
    return Math.round(Math.min(100, Math.max(0, number)) * 10) / 10;
  }

  function formatProgressInputValue(value) {
    const progress = normalizeProgressPercent(value);
    return progress === null ? "" : String(progress);
  }

  function formatProgressPercent(value) {
    const progress = normalizeProgressPercent(value);
    if (progress === null) return "";
    return Number.isInteger(progress) ? String(progress) : progress.toFixed(1);
  }

  function previousProgressMaxForSource(article) {
    const sessions = profileRows("reading_sessions");
    return sessions
      .filter(item => !item.archived_at && isSameReadingSource(item, article))
      .reduce((max, item) => Math.max(
        max,
        normalizeProgressPercent(item.progress_max_percent) ?? 0,
        normalizeProgressPercent(item.progress_percent) ?? 0,
        normalizeProgressPercent(item.last_position_percent) ?? 0
      ), 0);
  }

  function isSameReadingSource(item, article) {
    if (item.article_id && article.article_id) return item.article_id === article.article_id;
    return Boolean(article.source_url && item.source_url === article.source_url);
  }

  function estimateWordsReadFromProgress(articleTotalWords, startPercent, endPercent) {
    const total = Math.max(0, Number(articleTotalWords || 0));
    if (!total || startPercent === null || endPercent === null) return 0;
    return Math.round(total * Math.max(0, endPercent - startPercent) / 100);
  }

  function readingProgressLabel(item) {
    const progress = normalizeProgressPercent(item.progress_percent ?? item.last_position_percent);
    if (progress === null) return "";
    const words = Math.max(0, Number(item.words_read_estimated || 0));
    const source = cleanText(item.progress_percent_source || "");
    return `Progress: ${formatProgressPercent(progress)}%${source ? ` (${source})` : ""} | new progress words: ${words}`;
  }

  function body() {
    return document.querySelector("#aimread-panel [data-bind='body']");
  }

  function eventElement(event) {
    const target = event?.target;
    if (!target) return null;
    return target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement || null;
  }

  function isEditableElement(element) {
    return !!(
      element &&
      (
        element.tagName === "INPUT" ||
        element.tagName === "TEXTAREA" ||
        element.tagName === "SELECT" ||
        element.isContentEditable ||
        element.closest?.("[contenteditable='true']")
      )
    );
  }

  function isEditableTarget(event) {
    return isEditableElement(eventElement(event));
  }

  function isInsideTrackerUI(event) {
    const element = eventElement(event);
    return !!element?.closest?.('[data-aim-tracker-root="true"]');
  }

  function isComposingEvent(event) {
    return !!event?.isComposing;
  }

  function isWordsOrSearchPage() {
    const path = location.pathname.toLowerCase();
    const url = location.href.toLowerCase();
    if (path.includes("word") || path.includes("search") || url.includes("word") || url.includes("search")) return true;
    const bodyText = document.body ? document.body.innerText.toLowerCase() : "";
    return bodyText.includes("search word or expressions");
  }

  function markTrackerInputs(root) {
    root?.querySelectorAll?.("input, textarea, select, [contenteditable='true']").forEach(element => {
      element.setAttribute("data-aim-tracker-input", "true");
    });
  }

  function valueOf(id) {
    return document.getElementById(id)?.value || "";
  }

  function formValue(form, name) {
    return cleanText(new FormData(form).get(name) || "");
  }

  function estimateReadingMinutes(wordCount) {
    return Math.max(1, Math.round(Number(wordCount || 0) / Number(CONFIG.reading?.wordsPerMinute || 180)));
  }

  function minutesToMs(minutes) {
    return Math.max(0, Math.round((Number(minutes) || 0) * 60 * 1000));
  }

  function readingDurationMinutes(item = {}) {
    const manualMs = Number(item.manual_duration_ms);
    if (item.duration_source === "manual" && Number.isFinite(manualMs) && manualMs >= 0) {
      return Math.round(manualMs / 60000);
    }
    if (Number.isFinite(manualMs) && manualMs > 0) return Math.round(manualMs / 60000);

    for (const field of ["effective_duration_ms", "active_duration_ms", "auto_duration_ms"]) {
      const durationMs = Number(item[field]);
      if (Number.isFinite(durationMs) && durationMs > 0) return Math.round(durationMs / 60000);
    }

    for (const field of ["reading_time", "duration_minutes", "minutes", "time_spent"]) {
      const minutes = Number(item[field]);
      if (Number.isFinite(minutes) && minutes >= 0) return Math.round(minutes);
    }
    return 0;
  }

  function readingDurationSource(item = {}) {
    if (Number(item.manual_duration_ms || 0) > 0 || item.duration_source === "manual") return "manual";
    if (item.duration_source === "active_timer_v1" || item.active_duration_ms !== undefined) return "active";
    if (item.duration_source === "estimate") return "estimate";
    if (Number(item.auto_duration_ms || 0) > 0 || item.duration_source === "auto") return "auto";
    if (item.reading_time) return "legacy";
    return "";
  }

  function el(tag, attrs = {}) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    return node;
  }

  function cleanText(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function cleanSourceTitle(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function sourceHostname(url) {
    try {
      return new URL(url || location.href).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  }

  function isGenericSourceTitle(value) {
    const title = cleanSourceTitle(value).toLowerCase();
    if (!title) return true;
    const host = sourceHostname(location.href).toLowerCase();
    return [
      "untitled",
      "unknown source",
      "aim reader",
      "aim-read",
      "aim-read.top",
      "aim reader learning tracker"
    ].includes(title) || Boolean(host && title === host);
  }

  function metaContent(selector) {
    return document.querySelector(selector)?.content || "";
  }

  function textWithoutTrackerUi(node) {
    if (!node) return "";
    const clone = node.cloneNode(true);
    clone.querySelectorAll?.('[data-aim-tracker-root="true"], #aimread-panel, #aimread-toolbar, #aimread-selection-pop, #aimread-toast').forEach(item => item.remove());
    return String(clone.innerText || clone.textContent || "")
      .replace(/[ \t]+/g, " ")
      .replace(/\n\s*\n+/g, "\n")
      .trim();
  }

  function visibleArticleTitle() {
    const scope = isAimDailyFeedPage() && articleContentRoot();
    const title = scope?.querySelector?.(AIM_READER_ARTICLE_TITLE_SELECTOR) || scope?.querySelector?.("h1");
    if (title) return cleanSourceTitle(title.textContent);
    return cleanSourceTitle(
      document.querySelector(AIM_READER_ARTICLE_TITLE_SELECTOR)?.textContent ||
      document.querySelector("article h1")?.textContent ||
      document.querySelector("main h1")?.textContent ||
      document.querySelector("[role='main'] h1")?.textContent ||
      document.querySelector("h1")?.textContent ||
      ""
    );
  }

  function isAimDailyFeedPage() {
    const host = location.hostname.toLowerCase();
    return (host === "aim-read.top" || host === "www.aim-read.top") &&
      location.pathname.toLowerCase().startsWith("/daily-feed/");
  }

  function trimText(text, max) {
    const clean = cleanText(text);
    return clean.length > max ? `${clean.slice(0, max - 1)}...` : clean;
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

  function pad(value) {
    return String(value || 0).padStart(2, "0");
  }

  function bilingualTranslation(english, chinese = "") {
    const key = String(english ?? "");
    return String(chinese || BILINGUAL_LABELS[key] || "").trim();
  }

  function bilingualAccessibleName(english, chinese = "") {
    const en = String(english ?? "").trim();
    const zh = bilingualTranslation(en, chinese);
    return zh ? `${en} / ${zh}` : en;
  }

  function bilingualLabelHtml(english, chinese = "") {
    const en = String(english ?? "").trim();
    const zh = bilingualTranslation(en, chinese);
    if (!zh) return escapeHtml(en);
    return `
      <span class="aimread-bilingual-label" aria-hidden="true">
        <span class="aimread-bilingual-label__sizer">
          <span lang="en">${escapeHtml(en)}</span>
          <span lang="zh-CN">${escapeHtml(zh)}</span>
        </span>
        <span class="aimread-bilingual-label__track">
          <span class="aimread-bilingual-label__line aimread-bilingual-label__line--en" lang="en">${escapeHtml(en)}</span>
          <span class="aimread-bilingual-label__line aimread-bilingual-label__line--zh" lang="zh-CN">${escapeHtml(zh)}</span>
        </span>
      </span>
    `;
  }

  function bilingualStatusHtml(english, chinese = "") {
    const en = String(english ?? "").trim();
    const zh = bilingualTranslation(en, chinese);
    if (!zh) return escapeHtml(en);
    return `<span class="aimread-bilingual-control aimread-bilingual-status"><span class="aimread-visually-hidden">${escapeHtml(bilingualAccessibleName(en, zh))}</span>${bilingualLabelHtml(en, zh)}</span>`;
  }

  function setBilingualControlLabel(control, english, chinese = "", accessibleEnglish = "", accessibleChinese = "") {
    if (!control) return control;
    const en = String(english ?? "").trim();
    const zh = bilingualTranslation(en, chinese);
    control.classList.add("aimread-bilingual-control");
    control.innerHTML = bilingualLabelHtml(en, zh);
    const ariaEn = String(accessibleEnglish || en).trim();
    const ariaZh = String(accessibleChinese || zh).trim();
    control.setAttribute("aria-label", bilingualAccessibleName(ariaEn, ariaZh));
    return control;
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

  function debugLog(...args) {
    if (CONFIG.debug) console.log("[AimReaderTracker]", ...args);
  }

  function toast(message) {
    const toastEl = document.getElementById("aimread-toast");
    toastEl.textContent = message;
    toastEl.classList.add("aimread-show");
    clearTimeout(toastEl._timer);
    toastEl._timer = setTimeout(() => toastEl.classList.remove("aimread-show"), 1800);
  }
})();
