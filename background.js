importScripts("config.js", "storage.js");

self.addEventListener("unhandledrejection", event => {
  console.warn("[AimReaderTracker] unhandled rejection", sanitizeBrokerError(event.reason));
});

const CONFIG = globalThis.AIMREAD_CONFIG || {};
const REMINDER_ALARM = "aim-reader-review-reminder";
const MENU_ID = "aim-reader-save-selection";
const SETTINGS_KEY = `${CONFIG.storageKey || "aimReaderLearningDataV2"}Settings`;
const RECOVERY_FORMAT_VERSION = 1;
const RECENT_MUTATION_LIMIT = 32;
const REVIEW_WORKSPACE_MESSAGE_TYPE = "AIMREAD_OPEN_REVIEW_WORKSPACE";
let mutationQueue = Promise.resolve();
let reviewWorkspaceOpenPromise = null;

function debugLog(...args) {
  if (CONFIG.debug) console.log("[AimReaderTracker]", ...args);
}

chrome.runtime.onMessage.addListener(handleBrokerMessage);

chrome.runtime.onInstalled.addListener(() => {
  createContextMenu();
  ensureReminderAlarm();
  debugLog("installed");
});

chrome.runtime.onStartup.addListener(() => {
  ensureReminderAlarm();
  debugLog("startup");
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id) return;
  chrome.tabs.sendMessage(tab.id, {
    type: "AIMREAD_SAVE_SELECTION",
    text: info.selectionText || ""
  }).catch(error => {
    console.warn("[AimReaderTracker] context menu message failed", error);
  });
});

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === REMINDER_ALARM) checkReviewReminders();
});

chrome.notifications.onClicked.addListener(notificationId => {
  if (!notificationId.startsWith("aim-reader-review")) return;
  chrome.tabs.create({ url: "https://aim-read.top/" });
});

enqueueBrokerOperation("REPAIR_INTEGRITY", {}, AimReadStore.createMutationId()).catch(error => {
  console.warn("[AimReaderTracker] startup integrity repair failed", sanitizeBrokerError(error));
});

function isValidReviewWorkspaceTheme(theme) {
  return theme === "light" || theme === "dark";
}

function reviewWorkspaceUrl(theme) {
  const baseUrl = chrome.runtime.getURL("review.html");
  return isValidReviewWorkspaceTheme(theme) ? `${baseUrl}?theme=${theme}` : baseUrl;
}

function isReviewWorkspaceContext(context, baseUrl) {
  const documentUrl = typeof context?.documentUrl === "string" ? context.documentUrl : "";
  return Number.isInteger(context?.tabId) && context.tabId >= 0 && (
    documentUrl === baseUrl || documentUrl.startsWith(`${baseUrl}?`)
  );
}

async function findReviewWorkspaceContext() {
  if (typeof chrome.runtime?.getContexts !== "function") return null;
  try {
    const baseUrl = chrome.runtime.getURL("review.html");
    const contexts = await chrome.runtime.getContexts({ contextTypes: ["TAB"] });
    return Array.isArray(contexts)
      ? contexts.find(context => isReviewWorkspaceContext(context, baseUrl)) || null
      : null;
  } catch {
    return null;
  }
}

async function focusReviewWorkspaceContext(context) {
  try {
    const tab = await chrome.tabs.update(context.tabId, { active: true });
    if (!tab) return null;
    const windowId = Number.isInteger(context.windowId) ? context.windowId : tab.windowId;
    if (Number.isInteger(windowId) && typeof chrome.windows?.update === "function") {
      try {
        await chrome.windows.update(windowId, { focused: true });
      } catch {
        // Activating the tab is sufficient when window focus is unavailable.
      }
    }
    return tab;
  } catch {
    return null;
  }
}

async function openOrFocusReviewWorkspace(theme) {
  const existing = await findReviewWorkspaceContext();
  if (existing) {
    const focused = await focusReviewWorkspaceContext(existing);
    if (focused) return focused;
  }
  return chrome.tabs.create({ url: reviewWorkspaceUrl(theme) });
}

function requestReviewWorkspace(theme) {
  if (reviewWorkspaceOpenPromise) return reviewWorkspaceOpenPromise;
  const pending = openOrFocusReviewWorkspace(theme);
  reviewWorkspaceOpenPromise = pending;
  pending.finally(() => {
    if (reviewWorkspaceOpenPromise === pending) reviewWorkspaceOpenPromise = null;
  }).catch(() => undefined);
  return pending;
}

function handleReviewWorkspaceMessage(message, sender, sendResponse) {
  if (message?.type !== REVIEW_WORKSPACE_MESSAGE_TYPE) return false;
  if (!isTrustedBrokerSender(sender)) {
    sendResponse({ ok: false });
    return false;
  }

  requestReviewWorkspace(message.theme).then(
    tab => sendResponse({ ok: Boolean(tab) }),
    () => sendResponse({ ok: false })
  );
  return true;
}

function handleBrokerMessage(message, sender, sendResponse) {
  if (message?.type === REVIEW_WORKSPACE_MESSAGE_TYPE) {
    return handleReviewWorkspaceMessage(message, sender, sendResponse);
  }
  if (message?.type !== AimReadStore.MUTATION_MESSAGE_TYPE) return false;
  if (!isTrustedBrokerSender(sender)) {
    sendResponse({
      ok: false,
      error: sanitizeBrokerError(brokerFailure("INVALID_PAYLOAD", "The mutation sender is not trusted."))
    });
    return false;
  }

  let operation;
  let payload;
  let mutationId;
  try {
    operation = message.operation;
    payload = message.payload || {};
    mutationId = validateMutationId(message.mutation_id);
    AimReadStore.validateBrokerOperation(operation, payload);
  } catch (error) {
    sendResponse({ ok: false, error: sanitizeBrokerError(error) });
    return false;
  }

  enqueueBrokerOperation(operation, payload, mutationId).then(
    result => sendResponse({ ok: true, result }),
    error => sendResponse({ ok: false, error: sanitizeBrokerError(error) })
  );
  return true;
}

function isTrustedBrokerSender(sender) {
  const expectedId = String(chrome.runtime?.id || "").trim();
  if (!expectedId) return true;
  return sender?.id === expectedId;
}

function enqueueBrokerOperation(operation, payload, mutationId) {
  const run = mutationQueue.then(() => executeBrokerOperation(operation, payload, mutationId));
  mutationQueue = run.then(() => undefined, () => undefined);
  return run;
}

async function executeBrokerOperation(operation, payload, mutationId) {
  mutationId = validateMutationId(mutationId);
  AimReadStore.validateBrokerOperation(operation, payload);
  if (operation === "UPDATE_SETTING") return updateSettingField(payload);
  await reconcileRecoveryState();
  return commitMainMutation(operation, payload, mutationId);
}

async function commitMainMutation(operation, payload, mutationId, replay = null) {
  const stored = await readMainAndRecovery();
  const current = AimReadStore.normalizeData(stored.main);
  const recovery = normalizeRecoveryState(stored.recovery);
  const baseRevision = AimReadStore.getStorageRevision(current);
  const duplicate = findVerifiedMutation(recovery, mutationId);
  if (duplicate) return duplicate.result ?? { already_committed: true };
  if (String(current.meta?.last_mutation_id || "") === mutationId) {
    return { already_committed: true };
  }

  const applied = AimReadStore.applyBrokerOperation(stored.main, operation, payload);
  if (!applied.changed) return applied.result;

  const targetRevision = baseRevision + 1;
  const committedAt = new Date().toISOString();
  const committed = AimReadStore.prepareDataForCommit(applied.data, {
    storage_revision: targetRevision,
    last_mutation_id: mutationId,
    last_committed_at: committedAt
  });
  AimReadStore.validateCommitCandidate(committed);

  const summary = summarizeMutation(operation, payload, applied.result, targetRevision, committedAt);
  const pending = {
    mutation_id: mutationId,
    operation_type: operation,
    payload,
    base_revision: baseRevision,
    base_last_mutation_id: String(current.meta?.last_mutation_id || ""),
    target_revision: targetRevision,
    started_at: replay?.started_at || committedAt,
    attempts: replay ? Number(replay.attempts || 1) + 1 : 1,
    target: summary.target,
    result: summary.result
  };
  const pendingRecovery = {
    ...recovery,
    format_version: RECOVERY_FORMAT_VERSION,
    state: "pending",
    pending,
    last_error: null
  };
  await writeRecoveryState(pendingRecovery);

  try {
    await chrome.storage.local.set({ [AimReadStore.STORE_KEY]: committed });
  } catch (cause) {
    const error = storageWriteError(cause, "STORAGE_WRITE_FAILED", "The local data write failed.");
    await markRecoveryFailed(pendingRecovery, error.code);
    throw error;
  }

  let readback;
  try {
    const result = await chrome.storage.local.get(AimReadStore.STORE_KEY);
    readback = AimReadStore.normalizeData(result[AimReadStore.STORE_KEY]);
  } catch {
    await markRecoveryAmbiguous(pendingRecovery, "READBACK_FAILED");
    throw brokerFailure("READBACK_FAILED", "The committed data could not be verified.");
  }

  const readbackRevision = safeRevision(readback);
  const readbackMutationId = String(readback.meta?.last_mutation_id || "");
  if (readbackRevision !== targetRevision || readbackMutationId !== mutationId) {
    await markRecoveryAmbiguous(pendingRecovery, "READBACK_MISMATCH");
    throw brokerFailure("READBACK_MISMATCH", "The committed data did not match the requested change.");
  }

  await finalizeVerifiedRecovery(pendingRecovery, pending, summary);
  AimReadStore.log("broker mutation verified", { operation, revision: targetRevision });
  return applied.result;
}

async function reconcileRecoveryState() {
  const stored = await readMainAndRecovery();
  const recovery = normalizeRecoveryState(stored.recovery);
  const pending = recovery.pending;
  if (recovery.state === "ambiguous") {
    throw brokerFailure("RECOVERY_AMBIGUOUS", "Recovery state requires manual inspection.");
  }
  if (!pending) {
    return;
  }

  if (!validPendingMutation(pending)) {
    await markRecoveryAmbiguous(recovery, "RECOVERY_AMBIGUOUS");
    throw brokerFailure("RECOVERY_AMBIGUOUS", "Recovery state requires manual inspection.");
  }

  const main = AimReadStore.normalizeData(stored.main);
  const revision = safeRevision(main);
  const lastMutationId = String(main.meta?.last_mutation_id || "");
  if (revision === pending.target_revision && lastMutationId === pending.mutation_id) {
    await finalizeVerifiedRecovery(recovery, pending, {
      target: pending.target || null,
      result: pending.result ?? { already_committed: true }
    });
    return;
  }

  const baseMatches = revision === pending.base_revision &&
    lastMutationId === String(pending.base_last_mutation_id || "");
  if (["pending", "ambiguous"].includes(recovery.state) &&
      baseMatches && Number(pending.attempts || 1) < 2) {
    await commitMainMutation(
      pending.operation_type,
      pending.payload,
      pending.mutation_id,
      pending
    );
    return;
  }

  await markRecoveryAmbiguous(recovery, "RECOVERY_AMBIGUOUS");
  throw brokerFailure("RECOVERY_AMBIGUOUS", "Recovery state requires manual inspection.");
}

async function readMainAndRecovery() {
  try {
    const stored = await chrome.storage.local.get([AimReadStore.STORE_KEY, AimReadStore.RECOVERY_KEY]);
    return {
      main: stored[AimReadStore.STORE_KEY],
      recovery: stored[AimReadStore.RECOVERY_KEY]
    };
  } catch {
    throw brokerFailure("READBACK_FAILED", "Local commit state could not be read.");
  }
}

function normalizeRecoveryState(raw) {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const states = ["idle", "pending", "failed", "ambiguous"];
  return {
    ...source,
    format_version: RECOVERY_FORMAT_VERSION,
    state: states.includes(source.state) ? source.state : "idle",
    pending: source.pending && typeof source.pending === "object" && !Array.isArray(source.pending)
      ? source.pending
      : null,
    recent: Array.isArray(source.recent) ? source.recent.slice(0, RECENT_MUTATION_LIMIT) : [],
    last_error: source.last_error && typeof source.last_error === "object" ? source.last_error : null
  };
}

function validPendingMutation(pending) {
  const structurallyValid = typeof pending.mutation_id === "string" && Boolean(pending.mutation_id.trim()) &&
    typeof pending.operation_type === "string" &&
    pending.payload && typeof pending.payload === "object" && !Array.isArray(pending.payload) &&
    Number.isInteger(pending.base_revision) && pending.base_revision >= 0 &&
    Number.isInteger(pending.target_revision) && pending.target_revision === pending.base_revision + 1 &&
    Number.isInteger(pending.attempts) && pending.attempts >= 1;
  if (!structurallyValid || !AimReadStore.mainOperations.includes(pending.operation_type)) return false;
  try {
    AimReadStore.validateBrokerOperation(pending.operation_type, pending.payload);
    return true;
  } catch {
    return false;
  }
}

function findVerifiedMutation(recovery, mutationId) {
  return recovery.recent.find(item => item?.mutation_id === mutationId && item.status === "verified") || null;
}

async function finalizeVerifiedRecovery(recovery, pending, summary) {
  const entry = {
    mutation_id: pending.mutation_id,
    revision: pending.target_revision,
    operation_type: pending.operation_type,
    status: "verified",
    target: summary.target || null,
    result: summary.result ?? { already_committed: true },
    completed_at: new Date().toISOString()
  };
  const recent = [
    entry,
    ...recovery.recent.filter(item => item?.mutation_id !== entry.mutation_id)
  ].slice(0, RECENT_MUTATION_LIMIT);
  await writeRecoveryState({
    ...recovery,
    format_version: RECOVERY_FORMAT_VERSION,
    state: "idle",
    pending: null,
    recent,
    last_error: null
  });
}

async function markRecoveryFailed(recovery, code) {
  try {
    await writeRecoveryState({
      ...recovery,
      state: "failed",
      pending: null,
      last_error: { code, at: new Date().toISOString() }
    });
  } catch {
    // The main write already failed; preserve the original storage error.
  }
}

async function markRecoveryAmbiguous(recovery, code) {
  try {
    await writeRecoveryState({
      ...recovery,
      state: "ambiguous",
      last_error: { code, at: new Date().toISOString() }
    });
  } catch {
    // Keep the original verification error; the persisted pending state remains.
  }
}

async function writeRecoveryState(state) {
  try {
    await chrome.storage.local.set({ [AimReadStore.RECOVERY_KEY]: state });
  } catch (cause) {
    throw storageWriteError(cause, "RECOVERY_WRITE_FAILED", "The recovery state could not be saved.");
  }
}

function summarizeMutation(operation, payload, result) {
  const record = result?.item || (result && typeof result === "object" && result.id ? result : null);
  const collectionByOperation = {
    SAVE_WORD: "words",
    UPDATE_WORD_NOTE: "words",
    DELETE_WORD: "words",
    SAVE_READING_SESSION: "reading_sessions",
    SAVE_VIDEO_SESSION: "video_sessions",
    UPDATE_LEGACY_VIDEO_SESSION: "video_sessions",
    UPDATE_RECORD: payload.collection,
    DELETE_RECORD: payload.collection,
    COMPLETE_REVIEW_TASK: "review_tasks"
  };
  const target = collectionByOperation[operation]
    ? {
        collection: collectionByOperation[operation],
        id: String(record?.id || payload.id || payload.taskId || ""),
        profile_id: String(record?.profile_id || payload.options?.profileId || "")
      }
    : null;
  let safeResult = result;
  if (operation === "SAVE_WORD") {
    safeResult = { duplicate: Boolean(result?.duplicate), item: target ? { id: target.id, profile_id: target.profile_id } : null };
  } else if (operation === "SAVE_READING_SESSION") {
    safeResult = { updated: Boolean(result?.updated), item: target ? { id: target.id, profile_id: target.profile_id } : null };
  } else if ([
    "SAVE_VIDEO_SESSION",
    "UPDATE_LEGACY_VIDEO_SESSION",
    "UPDATE_RECORD",
    "UPDATE_WORD_NOTE",
    "COMPLETE_REVIEW_TASK"
  ].includes(operation)) {
    safeResult = target ? { id: target.id, profile_id: target.profile_id } : null;
  }
  return { target, result: safeResult };
}

function safeRevision(data) {
  try {
    return AimReadStore.getStorageRevision(data);
  } catch {
    return -1;
  }
}

function validateMutationId(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw brokerFailure("INVALID_PAYLOAD", "Mutation ID is required.");
  }
  return value;
}

function brokerFailure(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function storageWriteError(cause, fallbackCode, message) {
  const detail = String(cause?.message || cause || "");
  return brokerFailure(/quota|QUOTA_BYTES|MAX_WRITE/i.test(detail) ? "QUOTA_EXCEEDED" : fallbackCode, message);
}

async function updateSettingField(payload) {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  const current = stored[SETTINGS_KEY] && typeof stored[SETTINGS_KEY] === "object"
    ? stored[SETTINGS_KEY]
    : {};
  const next = { ...current, [payload.key]: payload.value };
  try {
    await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  } catch {
    const error = new Error("The local settings write failed.");
    error.code = "STORAGE_WRITE_FAILED";
    throw error;
  }
  return { key: payload.key, value: payload.value };
}

function sanitizeBrokerError(error) {
  const code = [
    "INVALID_OPERATION",
    "INVALID_PAYLOAD",
    "INVALID_CANDIDATE",
    "AMBIGUOUS_TARGET",
    "ID_GENERATION_FAILED",
    "NOT_FOUND",
    "RECOVERY_WRITE_FAILED",
    "STORAGE_WRITE_FAILED",
    "READBACK_FAILED",
    "READBACK_MISMATCH",
    "RECOVERY_AMBIGUOUS",
    "QUOTA_EXCEEDED"
  ]
    .includes(error?.code)
    ? error.code
    : "MUTATION_FAILED";
  const messages = {
    INVALID_OPERATION: "The requested operation is not supported.",
    INVALID_PAYLOAD: "The requested change is invalid.",
    INVALID_CANDIDATE: "The requested change did not produce valid local data.",
    AMBIGUOUS_TARGET: "The requested record is ambiguous and was not changed.",
    ID_GENERATION_FAILED: "A unique record ID could not be created.",
    NOT_FOUND: "The requested related record was not found.",
    RECOVERY_WRITE_FAILED: "The recovery state could not be saved.",
    STORAGE_WRITE_FAILED: "The local storage write failed.",
    READBACK_FAILED: "The committed data could not be verified.",
    READBACK_MISMATCH: "The committed data did not match the requested change.",
    RECOVERY_AMBIGUOUS: "Recovery state requires manual inspection.",
    QUOTA_EXCEEDED: "Local storage quota was exceeded.",
    MUTATION_FAILED: "The requested change could not be completed."
  };
  return { code, message: messages[code] };
}

function createContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Record selected word/expression",
      contexts: ["selection"],
      documentUrlPatterns: [
        "https://aim-read.top/*",
        "https://www.aim-read.top/*",
        "http://aim-read.top/*",
        "http://www.aim-read.top/*"
      ]
    });
  });
}

function ensureReminderAlarm() {
  if (CONFIG.reminders?.enabled === false) return;
  chrome.alarms.create(REMINDER_ALARM, {
    delayInMinutes: 1,
    periodInMinutes: Math.max(30, Number(CONFIG.reminders?.checkEveryMinutes || 60))
  });
}

async function checkReviewReminders() {
  try {
    if (CONFIG.reminders?.enabled === false) return;
    const data = await AimReadStore.getData();
    const due = dueReviewTasks(data);
    await updateBadge(due.length);
    if (!due.length) return;

    const stateKey = `${AimReadStore.dateKey()}-${due.length}`;
    const reminderKey = `${CONFIG.storageKey || "aimReaderLearningDataV2"}ReminderState`;
    const saved = await chrome.storage.local.get(reminderKey);
    const state = saved[reminderKey] || {};
    const repeatMs = Math.max(30, Number(CONFIG.reminders?.repeatDueReminderMinutes || 180)) * 60 * 1000;
    const now = Date.now();
    if (state.lastStateKey === stateKey && state.lastReminderAt && now - state.lastReminderAt < repeatMs) return;

    const preview = due
      .slice(0, 5)
      .map(task => itemLabel(data, task))
      .filter(Boolean)
      .join(", ");
    const countLabel = `${due.length} review${due.length === 1 ? "" : "s"} due`;
    const message = preview ? `${countLabel}: ${preview.slice(0, 160)}` : `${countLabel}.`;
    const notificationCreated = await notify(
      `aim-reader-review-${AimReadStore.dateKey()}`,
      "Aim Reader review reminder",
      message
    );
    if (notificationCreated) {
      state.lastStateKey = stateKey;
      state.lastReminderAt = now;
      await chrome.storage.local.set({ [reminderKey]: state });
    }

    debugLog("reminder processed", {
      due: due.length,
      notificationCreated
    });
  } catch (error) {
    console.error("[AimReaderTracker] reminder check failed", error);
  }
}

function dueReviewTasks(data) {
  const now = Date.now();
  return AimReadStore.recordsForProfile(data, "review_tasks")
    .filter(task => isLearningReviewTask(task) && !task.reviewed && !task.archived && new Date(task.review_due_date).getTime() <= now)
    .sort((a, b) => new Date(a.review_due_date) - new Date(b.review_due_date));
}

function isLearningReviewTask(task) {
  return task?.item_type !== "episode" && task?.item_type !== "article";
}

function itemLabel(data, task) {
  const profileId = AimReadStore.getRecordProfileId(task);
  if (task.item_type === "article") {
    return AimReadStore.recordsForProfile(data, "reading_sessions", profileId)
      .find(item => item.id === task.item_id)?.source_title || "article";
  }
  if (task.item_type === "episode") {
    const item = AimReadStore.recordsForProfile(data, "video_sessions", profileId)
      .find(video => video.id === task.item_id);
    return item ? `Friends S${String(item.season).padStart(2, "0")}E${String(item.episode).padStart(2, "0")}` : "episode";
  }
  return AimReadStore.recordsForProfile(data, "words", profileId)
    .find(item => item.id === task.item_id)?.word || "word";
}

async function updateBadge(count) {
  await chrome.action.setBadgeText({ text: count > 0 ? String(Math.min(count, 99)) : "" });
  await chrome.action.setBadgeBackgroundColor({ color: count > 0 ? "#B45309" : "#0F766E" });
}

async function notify(id, title, message) {
  const iconUrl = chrome.runtime.getURL("icons/icon128.png");

  return new Promise(resolve => {
    chrome.notifications.create(
      id,
      {
        type: "basic",
        iconUrl,
        title,
        message,
        priority: 1
      },
      createdId => {
        const error = chrome.runtime.lastError;

        if (error) {
          console.warn("[AimReaderTracker] notification failed", {
            message: error.message,
            iconUrl
          });
          resolve(false);
          return;
        }

        resolve(Boolean(createdId));
      }
    );
  });
}
