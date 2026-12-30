(function initAimReadSpeech(global) {
  "use strict";

  const DEFAULT_LANGUAGE = "en-US";
  const DEFAULT_RATE = 1;
  const DEFAULT_PITCH = 1;
  const DEFAULT_VOLUME = 1;
  const DEFAULT_VOICE_WAIT_MS = 1200;
  const DEFAULT_DUPLICATE_GUARD_MS = 700;
  const NOVELTY_VOICE_NAMES = new Set([
    "albert",
    "bad news",
    "bahh",
    "bells",
    "boing",
    "bubbles",
    "cellos",
    "eddy",
    "flo",
    "fred",
    "good news",
    "grandma",
    "grandpa",
    "jester",
    "junior",
    "organ",
    "reed",
    "rocko",
    "sandy",
    "shelley",
    "superstar",
    "trinoids",
    "whisper",
    "wobble",
    "zarvox"
  ]);

  function normalizeVoiceName(value) {
    return String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
  }

  function normalizeLanguage(value) {
    return String(value || "").trim().replace(/_/g, "-").toLowerCase();
  }

  function isNoveltyVoiceName(value) {
    const normalizedName = normalizeVoiceName(value);
    return [...NOVELTY_VOICE_NAMES].some(name =>
      normalizedName === name || normalizedName.startsWith(`${name} (`)
    );
  }

  function isLanguage(voice, language) {
    return normalizeLanguage(voice?.lang).startsWith(normalizeLanguage(language));
  }

  function isNormalEnglishVoice(voice) {
    return Boolean(
      voice &&
      normalizeLanguage(voice.lang).startsWith("en") &&
      !isNoveltyVoiceName(voice.name)
    );
  }

  function compareVoices(left, right) {
    return normalizeVoiceName(left?.name).localeCompare(normalizeVoiceName(right?.name), "en") ||
      normalizeLanguage(left?.lang).localeCompare(normalizeLanguage(right?.lang), "en") ||
      normalizeVoiceName(left?.voiceURI).localeCompare(normalizeVoiceName(right?.voiceURI), "en") ||
      String(Boolean(right?.localService)).localeCompare(String(Boolean(left?.localService)));
  }

  function sortedMatches(voices, predicate) {
    return voices.filter(predicate).sort(compareVoices);
  }

  function exactVoice(voices, name, language) {
    const normalizedName = normalizeVoiceName(name);
    return sortedMatches(
      voices,
      voice => normalizeVoiceName(voice?.name) === normalizedName && isLanguage(voice, language)
    )[0] || null;
  }

  function resolvePreferredEnglishVoice(voices) {
    const localEnglishVoices = (Array.isArray(voices) ? voices : [])
      .filter(voice => voice?.localService === true && isNormalEnglishVoice(voice));

    if (!localEnglishVoices.length) return null;

    return exactVoice(localEnglishVoices, "Samantha", "en-US") ||
      sortedMatches(localEnglishVoices, voice => isLanguage(voice, "en-US"))[0] ||
      exactVoice(localEnglishVoices, "Daniel", "en-GB") ||
      sortedMatches(localEnglishVoices, voice => isLanguage(voice, "en-GB"))[0] ||
      sortedMatches(localEnglishVoices, voice => normalizeLanguage(voice.lang).startsWith("en"))[0] ||
      null;
  }

  function boundedWaitMs(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(5000, Math.max(0, number)) : DEFAULT_VOICE_WAIT_MS;
  }

  function boundedDuplicateGuardMs(value) {
    const number = Number(value);
    return Number.isFinite(number)
      ? Math.min(2000, Math.max(0, number))
      : DEFAULT_DUPLICATE_GUARD_MS;
  }

  function createSpeechController(options = {}) {
    const synthesis = options.synthesis || global.speechSynthesis;
    const Utterance = options.Utterance || global.SpeechSynthesisUtterance;
    const voiceWaitMs = boundedWaitMs(options.voiceWaitMs);
    const duplicateGuardMs = boundedDuplicateGuardMs(options.duplicateGuardMs);
    const now = options.nowFn || Date.now;
    const setTimer = options.setTimeoutFn || global.setTimeout?.bind(global);
    const clearTimer = options.clearTimeoutFn || global.clearTimeout?.bind(global);

    let latestRequestId = 0;
    let activeExtensionUtterance = null;
    let pendingVoiceWait = null;
    let lastSubmittedText = "";
    let lastSubmittedAt = Number.NEGATIVE_INFINITY;
    let lastDiagnostics = Object.freeze({
      requestId: 0,
      selectedVoiceName: "",
      selectedLanguage: DEFAULT_LANGUAGE,
      selectedVoiceLocalService: false,
      rate: DEFAULT_RATE,
      pitch: DEFAULT_PITCH,
      volume: DEFAULT_VOLUME,
      fallbackReason: "not-started",
      duplicateSuppressed: false,
      blocked: false,
      blockedReason: ""
    });

    function availableVoices() {
      if (!synthesis || typeof synthesis.getVoices !== "function") return [];
      try {
        return synthesis.getVoices().filter(Boolean);
      } catch {
        return [];
      }
    }

    function abortPendingVoiceWait() {
      if (!pendingVoiceWait) return false;
      const pending = pendingVoiceWait;
      pendingVoiceWait = null;
      pending.abort();
      return true;
    }

    function waitForVoices(requestId) {
      const current = availableVoices();
      if (
        resolvePreferredEnglishVoice(current) ||
        voiceWaitMs === 0 ||
        typeof synthesis?.addEventListener !== "function" ||
        typeof synthesis?.removeEventListener !== "function" ||
        typeof setTimer !== "function"
      ) {
        return Promise.resolve(current);
      }

      return new Promise(resolve => {
        let settled = false;
        let timerId = null;

        const finish = voices => {
          if (settled) return;
          settled = true;
          if (timerId !== null && typeof clearTimer === "function") clearTimer(timerId);
          try {
            synthesis.removeEventListener("voiceschanged", handleVoicesChanged);
          } catch {
            // Listener cleanup is best-effort after a browser API failure.
          }
          if (pendingVoiceWait?.requestId === requestId) pendingVoiceWait = null;
          resolve(Array.isArray(voices) ? voices : []);
        };

        const handleVoicesChanged = () => {
          const voices = availableVoices();
          if (resolvePreferredEnglishVoice(voices)) finish(voices);
        };
        pendingVoiceWait = {
          requestId,
          abort: () => finish([])
        };

        try {
          synthesis.addEventListener("voiceschanged", handleVoicesChanged);
          timerId = setTimer(() => finish(availableVoices()), voiceWaitMs);
          const voices = availableVoices();
          if (resolvePreferredEnglishVoice(voices)) finish(voices);
        } catch {
          finish(availableVoices());
        }
      });
    }

    function cancelActiveOwnedUtterance() {
      const ownedUtterance = activeExtensionUtterance;
      if (!ownedUtterance || !synthesis || typeof synthesis.cancel !== "function") return false;

      try {
        synthesis.cancel();
        if (activeExtensionUtterance === ownedUtterance) {
          activeExtensionUtterance = null;
          ownedUtterance.onend = null;
          ownedUtterance.onerror = null;
        }
        return true;
      } catch {
        return false;
      }
    }

    function cancelOwnedSpeech() {
      latestRequestId += 1;
      abortPendingVoiceWait();
      lastSubmittedText = "";
      lastSubmittedAt = Number.NEGATIVE_INFINITY;
      return cancelActiveOwnedUtterance();
    }

    async function speak(value) {
      const text = String(value || "").trim().slice(0, 500);
      if (!text || !synthesis || typeof synthesis.speak !== "function" || typeof Utterance !== "function") {
        return false;
      }

      const requestTime = Number(now());
      if (
        duplicateGuardMs > 0 &&
        text === lastSubmittedText &&
        Number.isFinite(requestTime) &&
        requestTime - lastSubmittedAt < duplicateGuardMs
      ) {
        lastDiagnostics = Object.freeze({
          ...lastDiagnostics,
          fallbackReason: "duplicate-request-suppressed",
          duplicateSuppressed: true
        });
        return true;
      }

      const requestId = ++latestRequestId;
      abortPendingVoiceWait();
      cancelActiveOwnedUtterance();
      if (activeExtensionUtterance) return false;

      const voices = await waitForVoices(requestId);
      if (requestId !== latestRequestId) return false;

      const selectedVoice = resolvePreferredEnglishVoice(voices);
      if (!selectedVoice) {
        lastDiagnostics = Object.freeze({
          requestId,
          selectedVoiceName: "",
          selectedLanguage: DEFAULT_LANGUAGE,
          selectedVoiceLocalService: false,
          rate: DEFAULT_RATE,
          pitch: DEFAULT_PITCH,
          volume: DEFAULT_VOLUME,
          fallbackReason: "no-trusted-local-english-voice",
          duplicateSuppressed: false,
          blocked: true,
          blockedReason: "no-trusted-local-english-voice"
        });
        return false;
      }

      const utterance = new Utterance(text);
      utterance.lang = selectedVoice.lang || DEFAULT_LANGUAGE;
      utterance.rate = DEFAULT_RATE;
      utterance.pitch = DEFAULT_PITCH;
      utterance.volume = DEFAULT_VOLUME;
      utterance.voice = selectedVoice;

      lastDiagnostics = Object.freeze({
        requestId,
        selectedVoiceName: selectedVoice.name || "",
        selectedLanguage: utterance.lang,
        selectedVoiceLocalService: true,
        rate: utterance.rate,
        pitch: utterance.pitch,
        volume: utterance.volume,
        fallbackReason: "selected-local-english-voice",
        duplicateSuppressed: false,
        blocked: false,
        blockedReason: ""
      });

      const releaseOwnership = () => {
        if (activeExtensionUtterance === utterance) activeExtensionUtterance = null;
      };
      utterance.onend = releaseOwnership;
      utterance.onerror = releaseOwnership;
      activeExtensionUtterance = utterance;

      try {
        synthesis.speak(utterance);
        lastSubmittedText = text;
        lastSubmittedAt = Number.isFinite(requestTime) ? requestTime : Number(now());
        return true;
      } catch {
        releaseOwnership();
        return false;
      }
    }

    function getDiagnostics() {
      return Object.freeze({
        ...lastDiagnostics,
        active: Boolean(activeExtensionUtterance),
        pending: Boolean(pendingVoiceWait)
      });
    }

    return Object.freeze({
      cancelOwnedSpeech,
      getDiagnostics,
      speak
    });
  }

  let defaultController = null;

  function getDefaultController() {
    if (!defaultController) defaultController = createSpeechController();
    return defaultController;
  }

  const api = Object.freeze({
    cancelOwnedSpeech: () => getDefaultController().cancelOwnedSpeech(),
    createSpeechController,
    getDiagnostics: () => getDefaultController().getDiagnostics(),
    resolvePreferredEnglishVoice,
    speak: value => getDefaultController().speak(value)
  });

  global.AimReadSpeech = api;
  if (typeof module === "object" && module?.exports) module.exports = api;
})(typeof globalThis === "object" ? globalThis : this);
