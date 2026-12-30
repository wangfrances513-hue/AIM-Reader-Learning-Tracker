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
const STARTUP = Symbol("startup");
let provisionalGeneration;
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
  }, {frameId: info.frameId ?? 0}).catch(error => {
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

enqueueBrokerOperation("REPAIR_INTEGRITY", {}, AimReadStore.createMutationId(), false, STARTUP).catch(error => {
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

function handleBackupMessage(message, sender, sendResponse) {
  if (!isTrustedBrokerSender(sender)) return false;
  const page = chrome.runtime.getURL("popup.html") + "#backup";
  if (message.type === "AIMREAD_OPEN_BACKUP") {
    chrome.tabs.create({ url: page }).then(
      () => sendResponse({ok: true}), () => sendResponse({ok: false})
    );
    return true;
  }
  // Only the packaged page can submit a file. Never accept a restore from the website.
  if (sender.url !== page || sender.frameId !== 0) return false;
  const run = mutationQueue.then(async () => {
    const {data, settings, counts} = await AimReadStore.inspectBackup(message.backup);
    const main = AimReadStore.STORE_KEY;
    const keys = [main, SETTINGS_KEY, AimReadStore.RECOVERY_KEY];
    const prior = await chrome.storage.local.get(keys);
    if (keys.some(k => Object.hasOwn(prior, k))) return { ok: false, reason: "occupied" };
    if (message.type === "AIMREAD_CHECK_BACKUP") return {ok: true, counts};
    const now = new Date().toISOString();
    data.meta = {library_generation: AimReadStore.createMutationId(), created_at: now, updated_at: now, storage_revision: 1,
      last_mutation_id: AimReadStore.createMutationId(), last_committed_at: now};
    const items = { [main]: data };
    if (settings) items[SETTINGS_KEY] = settings;
    try {
      await chrome.storage.local.set(items);
      const saved = await chrome.storage.local.get(keys);
      if (AimReadStore.stableJson(saved) === AimReadStore.stableJson(items)) return {ok: true, counts};
    } catch {
      // There may already be a commit. Do not repeat or try to undo a partial write.
    }
    return {ok: false, reason: "unverified"};
  });
  mutationQueue = run.then(() => undefined, () => undefined);
  run.then(sendResponse, () => sendResponse({ok: false, reason: "invalid"}));
  return true;
}

function handleBrokerMessage(message, sender, sendResponse) {
  if (message?.type === "AIMREAD_DOCUMENT_CONTEXT") {
    if (isTrustedBrokerSender(sender) && Number.isInteger(sender.tab?.id) &&
        Number.isInteger(sender.frameId) && sender.documentId) {
      sendResponse({tabId:sender.tab.id, frameId:sender.frameId, documentId:sender.documentId});
    } else sendResponse(null);
    return false;
  }
  if (message?.type === "AIMREAD_LIBRARY_CONTEXT") {
    if (!isTrustedBrokerSender(sender)) return false;
    const run = mutationQueue.then(async () => {
      const scope = await libraryScope(await readMainAndRecovery());
      // The client read a pre-generation store before dispatch. A concurrent
      // restore must not silently bind an already-started action to its new ID.
      if (message.unbound && scope.library_generation !== provisionalGeneration) throw brokerFailure("STALE_LIBRARY");
      return scope;
    });
    mutationQueue = run.then(() => undefined, () => undefined);
    run.then(scope => sendResponse({ok: true, ...scope}),
      error => sendResponse({ok: false, error: sanitizeBrokerError(error)}));
    return true;
  }
  if (["AIMREAD_OPEN_BACKUP", "AIMREAD_CHECK_BACKUP", "AIMREAD_RESTORE_EMPTY"].includes(message?.type)) {
    return handleBackupMessage(message, sender, sendResponse);
  }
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
    payload = message.payload;
    if (![message.library_generation, message.profile_id].every(x => typeof x === "string" && x.trim())) {
      throw brokerFailure("STALE_LIBRARY");
    }
    mutationId = validateMutationId(message.mutation_id);
    AimReadStore.validateBrokerOperation(operation, payload);
  } catch (error) {
    sendResponse({ ok: false, error: sanitizeBrokerError(error) });
    return false;
  }

  const scope = {library_generation: message.library_generation, profile_id: message.profile_id};
  enqueueBrokerOperation(operation, payload, mutationId, message.retry_only === true, scope).then(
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

// The first write pins a durable generation. Until then use a worker-owned
// provisional token, shared across idle worker restarts by the browser session.
// No local key is created by a read, backup preview, or no-op startup.
async function libraryScope(stored) {
  const a = stored.main?.meta?.library_generation;
  const b = stored.recovery?.library_generation;
  if ((a !== undefined && !validGeneration(a)) || (b !== undefined && !validGeneration(b)) ||
      (a && b && a !== b)) throw brokerFailure("RECOVERY_AMBIGUOUS");
  if (!a && !b && !provisionalGeneration) {
    const key = AimReadStore.STORE_KEY + "Provisional";
    const session = chrome.storage.session;
    const existing = session && (await session.get(key))[key];
    const generation = validGeneration(existing) ? existing : AimReadStore.createMutationId();
    if (session && generation !== existing) await session.set({[key]: generation});
    provisionalGeneration = generation;
  }
  return {library_generation: a || b || provisionalGeneration,
    profile_id: AimReadStore.getActiveProfileId(stored.main)};
}

function validGeneration(generation) {
  return typeof generation === "string" && Boolean(generation.trim());
}

function validateBinding(scope, actual, operation, payload, code = "STALE_LIBRARY") {
  if (scope.library_generation !== actual.library_generation || scope.profile_id !== actual.profile_id) {
    throw brokerFailure(code);
  }
  if (operation === "COMPLETE_REVIEW_TASK" ||
      (operation === "UPDATE_RECORD" && payload.collection === "review_tasks")) {
    if (payload.expected?.library_generation !== actual.library_generation ||
        payload.expected?.profile_id !== actual.profile_id) throw brokerFailure(code);
  }
}

function fingerprint(operation, payload, id, scope) {
  // Target identifiers, expected card and patches are all part of the payload.
  // retry_only describes transport, not the request being confirmed.
  return AimReadStore.backupChecksum([scope.library_generation, id, scope.profile_id, operation, payload]);
}

function enqueueBrokerOperation(operation, payload, mutationId, retryOnly, scope) {
  const run = mutationQueue.then(() => executeBrokerOperation(operation, payload, mutationId, retryOnly, scope));
  mutationQueue = run.then(() => undefined, () => undefined);
  return run;
}

async function executeBrokerOperation(operation, payload, mutationId, retryOnly, scope) {
  mutationId = validateMutationId(mutationId);
  AimReadStore.validateBrokerOperation(operation, payload);
  const stored = await readMainAndRecovery();
  const recovery = normalizeRecoveryState(stored.recovery);
  if (scope === STARTUP && !recovery.pending && !stored.main) return;
  const actual = await libraryScope(stored);
  if (scope === STARTUP) scope = actual;
  validateBinding(scope, actual, operation, payload);
  const digest = await fingerprint(operation, payload, mutationId, scope);
  const request = {...scope, fingerprint: digest};
  // Reject an ID collision before any repair or replay can have a side effect.
  if (recovery.pending?.mutation_id === mutationId && recovery.pending.fingerprint !== digest) {
    throw brokerFailure("MUTATION_CONFLICT");
  }
  const repeat = verifiedReceipt(stored, recovery, mutationId, request);
  if (repeat !== undefined) {
    if (operation === "UPDATE_SETTING") return settingResult(stored, recovery, payload.key, scope, true);
    return repeat && typeof repeat === "object" ? {...repeat, already_committed: true} : repeat;
  }
  // An interrupted prepare is not evidence of a commit or permission to
  // carry out the action on boot. Resume only at the sender's exact request.
  const interrupted = recovery.last_error?.interrupted;
  if (retryOnly && recovery.pending?.mutation_id !== mutationId && interrupted?.mutation_id !== mutationId) {
    throw brokerFailure("UNVERIFIED_RETRY");
  }
  if (recovery.pending) {
    const confirmed = await reconcileRecoveryState(stored, recovery, actual, mutationId);
    if (confirmed !== undefined) return confirmed;
    return executeBrokerOperation(operation, payload, mutationId, retryOnly, scope);
  }
  if (recovery.state === "ambiguous") throw brokerFailure("RECOVERY_AMBIGUOUS");
  if (interrupted) {
    if (interrupted.mutation_id === mutationId) {
      if (interrupted.fingerprint !== digest) throw brokerFailure("MUTATION_CONFLICT");
      if (safeRevision(AimReadStore.normalizeData(stored.main)) !== interrupted.base_revision ||
          String(stored.main?.meta?.last_mutation_id || "") !== interrupted.base_last_mutation_id) {
        throw brokerFailure("UNVERIFIED_RETRY");
      }
    } else {
      // The next actual write supersedes the interrupted request. Keep only
      // an ID blocker. Neither a boot nor a no-op can silently apply it.
      retire(recovery, interrupted.mutation_id, interrupted.fingerprint, null);
      recovery.last_error = null;
      recovery.state = "idle";
    }
  }
  if (operation === "UPDATE_SETTING") return updateSettingField(payload, mutationId, request, stored, recovery);
  return commitMainMutation(operation, payload, mutationId, request, stored, recovery);
}

function verifiedReceipt(stored, recovery, id, request) {
  const recent = recovery.recent.find(entry => entry?.mutation_id === id);
  const retired = recovery.retired_ids.includes(id) || Object.hasOwn(recovery.retired_receipts, id);
  if (!recent && !retired) {
    if (stored.main?.meta?.last_mutation_id === id && recovery.pending?.mutation_id !== id) {
      throw brokerFailure("UNVERIFIED_RETRY");
    }
    return;
  }
  const receipt = recent || (Object.hasOwn(recovery.retired_receipts, id) && recovery.retired_receipts[id]);
  if (!receipt?.fingerprint || !recovery.library_generation || (recent && recent.status !== "verified")) {
    throw brokerFailure("UNVERIFIED_RETRY");
  }
  if (receipt.fingerprint !== request.fingerprint) throw brokerFailure("MUTATION_CONFLICT");
  if (receipt.result == null || (stored.main?.meta?.last_mutation_id === id &&
      stored.main.meta.last_request_fingerprint !== receipt.fingerprint)) throw brokerFailure("UNVERIFIED_RETRY");
  return receipt.result;
}

async function commitMainMutation(operation, payload, mutationId, request, stored, recovery) {
  const current = AimReadStore.normalizeData(stored.main);
  const baseRevision = AimReadStore.getStorageRevision(current);
  const applied = AimReadStore.applyBrokerOperation(stored.main, operation, payload);
  if (!applied.changed) {
    return applied.result;
  }

  const targetRevision = baseRevision + 1;
  const committedAt = new Date().toISOString();
  const committed = AimReadStore.prepareDataForCommit(applied.data, {
    library_generation: request.library_generation,
    last_request_fingerprint: request.fingerprint,
    storage_revision: targetRevision,
    last_mutation_id: mutationId,
    last_committed_at: committedAt
  });
  AimReadStore.validateCommitCandidate(committed);

  const summary = summarizeMutation(operation, payload, applied.result, targetRevision, committedAt);
  const pending = {
    ...request,
    mutation_id: mutationId,
    operation_type: operation,
    payload,
    base_revision: baseRevision,
    base_last_mutation_id: String(current.meta?.last_mutation_id || ""),
    target_revision: targetRevision,
    started_at: committedAt,
    attempts: 1,
    target: summary.target,
    result: summary.result
  };
  const pendingRecovery = {
    ...recovery,
    library_generation: request.library_generation,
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
  if (readbackRevision !== targetRevision || readbackMutationId !== mutationId ||
      readback.meta?.library_generation !== request.library_generation ||
      readback.meta?.last_request_fingerprint !== request.fingerprint) {
    await markRecoveryAmbiguous(pendingRecovery, "READBACK_MISMATCH");
    throw brokerFailure("READBACK_MISMATCH", "The committed data did not match the requested change.");
  }

  // The verified main record is the commit point. If receipt compaction
  // fails, its durable pending marker still proves the identical transaction.
  try {
    await finalizeVerifiedRecovery(pendingRecovery, pending, summary);
  } catch (error) {
    debugLog("receipt pending", error.code);
  }
  AimReadStore.log("broker mutation verified", { operation, revision: targetRevision });
  return applied.result;
}

async function reconcileRecoveryState(stored, recovery, scope, requestedId) {
  const pending = recovery.pending;
  const ambiguous = recovery.state === "ambiguous";
  if (ambiguous && (recovery.last_error?.code !== "READBACK_FAILED" || !pending)) {
    throw brokerFailure("RECOVERY_AMBIGUOUS", "Recovery state requires manual inspection.");
  }
  if (!pending) {
    return;
  }

  // Do not bless or rewrite an older version's unfinished transaction.
  if (!validPendingMutation(pending) || !recovery.library_generation ||
      !pending.fingerprint || pending.result == null) throw brokerFailure("RECOVERY_AMBIGUOUS");
  validateBinding(pending, scope, pending.operation_type, pending.payload, "RECOVERY_AMBIGUOUS");
  const digest = await fingerprint(pending.operation_type, pending.payload, pending.mutation_id, pending);
  if (pending.fingerprint !== digest || recovery.recent.some(e => e?.mutation_id === pending.mutation_id) ||
      recovery.retired_ids.includes(pending.mutation_id)) throw brokerFailure("RECOVERY_AMBIGUOUS");
  const main = AimReadStore.normalizeData(stored.main);
  const revision = safeRevision(main);
  const lastMutationId = String(main.meta?.last_mutation_id || "");
  if (revision === pending.target_revision && lastMutationId === pending.mutation_id &&
      main.meta?.library_generation === pending.library_generation &&
      main.meta?.last_request_fingerprint === pending.fingerprint) {
    try {
      await finalizeVerifiedRecovery(recovery, pending, {target: pending.target, result: pending.result});
    } catch (error) {
      if (requestedId !== pending.mutation_id) throw error;
    }
    if (requestedId === pending.mutation_id) {
      return typeof pending.result === "object" ? {...pending.result, already_committed:true} : pending.result;
    }
    return;
  }

  // If both main and failure-marker writes were rejected, the same
  // prepare marker can survive a crash. Never execute its stored payload.
  const baseMatches = revision === pending.base_revision &&
    lastMutationId === String(pending.base_last_mutation_id || "");
  if (!ambiguous && recovery.state === "pending" && baseMatches) {
    const interrupted = {mutation_id: pending.mutation_id, fingerprint: digest,
      base_revision: revision, base_last_mutation_id: lastMutationId};
    await writeRecoveryState({...recovery, state:"failed", pending:null,
      last_error:{code:"STORAGE_WRITE_FAILED", at:new Date().toISOString(), interrupted}});
    return;
  }
  if (ambiguous) throw brokerFailure("RECOVERY_AMBIGUOUS", "Cannot verify the pending write.");

  await markRecoveryAmbiguous(recovery, "RECOVERY_AMBIGUOUS");
  throw brokerFailure("RECOVERY_AMBIGUOUS", "Recovery state requires manual inspection.");
}

async function readMainAndRecovery() {
  try {
    const stored = await chrome.storage.local.get([AimReadStore.STORE_KEY, AimReadStore.RECOVERY_KEY, SETTINGS_KEY]);
    return {
      main: stored[AimReadStore.STORE_KEY],
      settings: stored[SETTINGS_KEY] || {},
      recovery: stored[AimReadStore.RECOVERY_KEY]
    };
  } catch {
    throw brokerFailure("READBACK_FAILED", "Local commit state could not be read.");
  }
}

function normalizeRecoveryState(raw) {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const states = ["idle", "pending", "failed", "ambiguous"];
  if ((source.state === "pending" && !source.pending) ||
      (source.pending && !["pending", "ambiguous"].includes(source.state)) ||
      (source.pending && (typeof source.pending !== "object" || Array.isArray(source.pending)))) {
    throw brokerFailure("RECOVERY_AMBIGUOUS");
  }
  for (const name of ["retired_receipts", "settings_revisions"]) {
    if (Object.hasOwn(source, name) && (!source[name] || typeof source[name] !== "object" || Array.isArray(source[name]))) {
      throw brokerFailure("RECOVERY_AMBIGUOUS");
    }
  }
  if (Object.hasOwn(source, "retired_ids") && (!Array.isArray(source.retired_ids) ||
      !source.retired_ids.every(id => typeof id === "string" && id))) {
    throw brokerFailure("RECOVERY_AMBIGUOUS");
  }
  return {
    ...source,
    format_version: RECOVERY_FORMAT_VERSION,
    state: states.includes(source.state) ? source.state : "idle",
    pending: source.pending && typeof source.pending === "object" && !Array.isArray(source.pending)
      ? source.pending
      : null,
    retired_ids: source.retired_ids || [],
    retired_receipts: source.retired_receipts || {},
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

function retire(recovery, id, digest, result) {
  recovery.retired_ids.push(id);
  // Legacy IDs without a receipt stay blockers, never confirmations.
  if (digest && result != null) recovery.retired_receipts[id] = {fingerprint: digest, result};
}

async function finalizeVerifiedRecovery(recovery, pending, summary) {
  const entry = {
    fingerprint: pending.fingerprint,
    mutation_id: pending.mutation_id,
    revision: pending.target_revision,
    operation_type: pending.operation_type,
    status: "verified",
    target: summary.target || null,
    result: summary.result ?? { already_committed: true },
    completed_at: new Date().toISOString()
  };
  // Retain compact results and fingerprints, never retired request bodies.
  const recent = [entry, ...recovery.recent];
  while (recent.length > RECENT_MUTATION_LIMIT) {
    const old = recent.pop();
    if (old?.status === "verified") retire(recovery, old.mutation_id, old.fingerprint, old.result);
  }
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
    retire(recovery, recovery.pending.mutation_id, recovery.pending.fingerprint, null);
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
  if (typeof value !== "string" || !value.trim() || value.length > 256 || value === "__proto__") {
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

function settingResult(stored, recovery, key, scope, replay = false) {
  const revision = recovery.settings_revisions?.[key] ?? 0;
  if (!Number.isSafeInteger(revision) || revision < 0) throw brokerFailure("RECOVERY_AMBIGUOUS");
  return {key, value: Boolean(stored.settings[key]), settings_revision: revision,
    library_generation: scope.library_generation, already_committed: replay};
}

async function updateSettingField({key, value}, mutationId, request, stored, recovery) {
  const version = settingResult(stored, recovery, key, request).settings_revision + 1;
  if (!Number.isSafeInteger(version)) throw brokerFailure("RECOVERY_AMBIGUOUS");
  recovery.library_generation = request.library_generation;
  recovery.settings_revisions = {...recovery.settings_revisions, [key]: version};
  retire(recovery, mutationId, request.fingerprint, {key, value, settings_revision: version});
  const settings = {...stored.settings, [key]: value};
  try {
    await chrome.storage.local.set({[SETTINGS_KEY]: settings, [AimReadStore.RECOVERY_KEY]: recovery});
  } catch (cause) {
    throw storageWriteError(cause, "STORAGE_WRITE_FAILED", "The local settings write failed.");
  }
  return settingResult({settings}, recovery, key, request);
}

function sanitizeBrokerError(error) {
  const code = [
    "STALE_LIBRARY",
    "MUTATION_CONFLICT",
    "REVIEW_CHAIN_UNKNOWN",
    "UNVERIFIED_RETRY",
    "STALE_REVIEW",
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
    STALE_LIBRARY: "Library changed. Reload before saving. / 学习库已变化，请刷新后再操作。",
    MUTATION_CONFLICT: "Conflicting request. Nothing saved. / 提交内容与原操作不符，未写入。",
    REVIEW_CHAIN_UNKNOWN: "Review history is unclear. Keep the original data. / 无法确认复习轮次，原记录未变。",
    UNVERIFIED_RETRY: "Save unconfirmed. Check the current record before trying again. / 未能确认保存，请先核对现有记录。",
    STALE_REVIEW: "Review changed. Check the current card. / 卡片已变化，请重新核对。",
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
    RECOVERY_AMBIGUOUS: "Unresolved write. Check the original version before saving. / 存在未确认的写入，请先在原版本核对。",
    QUOTA_EXCEEDED: "Local storage quota was exceeded.",
    MUTATION_FAILED: "The requested change could not be completed."
  };
  return { code, message: messages[code] };
}

function createContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Review selected word / 核对选词",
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
