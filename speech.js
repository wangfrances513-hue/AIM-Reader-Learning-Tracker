(function initAimReadSpeech(global) {
  "use strict";

  const CONFIG = global.AIMREAD_CONFIG?.speech || {};
  const DEFAULT_LANGUAGE = CONFIG.language || "en-US";
  const DEFAULT_RATE = Number(CONFIG.rate) || 0.86;
  const DEFAULT_PITCH = Number(CONFIG.pitch) || 0.95;
  const DEFAULT_VOLUME = Number(CONFIG.volume) || 1;
  const VOICE_WAIT_MS = Math.max(0, Number(CONFIG.voiceWaitMs) || 1200);
  const PREFERRED_ENGLISH_VOICES = Array.isArray(CONFIG.preferredEnglishVoices)
    ? CONFIG.preferredEnglishVoices
    : ["Samantha", "Microsoft Guy Online (Natural) - English (United States)", "Google US English"];
  const MECHANICAL_VOICE_PATTERN = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|fred|good news|jester|junior|organ|superstar|trinoids|whisper|wobble|zarvox)\b/i;

  let requestId = 0;
  let pendingVoices = null;

  function normalizeLanguage(language) {
    return String(language || "").trim().replace("_", "-").toLowerCase();
  }

  function availableVoices(synthesis = global.speechSynthesis) {
    if (!synthesis || typeof synthesis.getVoices !== "function") return [];
    try {
      return synthesis.getVoices().filter(Boolean);
    } catch {
      return [];
    }
  }

  function languageCandidates(voices, language) {
    const requested = normalizeLanguage(language || DEFAULT_LANGUAGE);
    const exact = voices.filter(voice => normalizeLanguage(voice.lang) === requested);
    if (exact.length) return exact;
    const base = requested.split("-")[0];
    const matchingBase = voices.filter(voice => normalizeLanguage(voice.lang).split("-")[0] === base);
    return matchingBase.length ? matchingBase : voices;
  }

  function preferredVoice(candidates, preferredName) {
    const requested = String(preferredName || "").trim().toLowerCase();
    if (!requested) return null;
    return candidates.find(voice => {
      const name = String(voice.name || "").trim().toLowerCase();
      return name === requested || name.startsWith(`${requested} (`) || name.startsWith(`${requested} -`);
    }) || null;
  }

  function selectVoice(voices, language = DEFAULT_LANGUAGE) {
    const candidates = languageCandidates(Array.isArray(voices) ? voices : [], language);
    if (!candidates.length) return null;

    if (normalizeLanguage(language).startsWith("en")) {
      for (const name of PREFERRED_ENGLISH_VOICES) {
        const match = preferredVoice(candidates, name);
        if (match) return match;
      }
    }

    const clearVoices = candidates.filter(voice => !MECHANICAL_VOICE_PATTERN.test(String(voice.name || "")));
    const safeCandidates = clearVoices.length ? clearVoices : candidates;
    return safeCandidates.find(voice => voice.default)
      || safeCandidates.find(voice => voice.localService)
      || safeCandidates[0]
      || null;
  }

  function waitForVoices(synthesis) {
    const current = availableVoices(synthesis);
    if (current.length || typeof synthesis?.addEventListener !== "function" || VOICE_WAIT_MS === 0) {
      return Promise.resolve(current);
    }
    if (pendingVoices) return pendingVoices;

    pendingVoices = new Promise(resolve => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        global.clearTimeout(timer);
        synthesis.removeEventListener("voiceschanged", finish);
        const voices = availableVoices(synthesis);
        pendingVoices = null;
        resolve(voices);
      };
      const timer = global.setTimeout(finish, VOICE_WAIT_MS);
      synthesis.addEventListener("voiceschanged", finish);
      availableVoices(synthesis);
    });
    return pendingVoices;
  }

  function cancel() {
    requestId += 1;
    try {
      global.speechSynthesis?.cancel();
    } catch {
      // Speech cleanup is best-effort only.
    }
  }

  async function speak(value, options = {}) {
    const text = String(value || "").trim().slice(0, Number(options.maxLength) || 500);
    const synthesis = global.speechSynthesis;
    const Utterance = global.SpeechSynthesisUtterance;
    if (!text || !synthesis || typeof Utterance !== "function") return false;

    cancel();
    const activeRequest = requestId;
    const voices = await waitForVoices(synthesis);
    if (activeRequest !== requestId) return false;

    const language = options.language || options.lang || DEFAULT_LANGUAGE;
    const utterance = new Utterance(text);
    utterance.lang = language;
    utterance.rate = Number(options.rate) || DEFAULT_RATE;
    utterance.pitch = Number(options.pitch) || DEFAULT_PITCH;
    utterance.volume = Number(options.volume) || DEFAULT_VOLUME;
    const voice = selectVoice(voices, language);
    if (voice) utterance.voice = voice;

    try {
      synthesis.cancel();
      synthesis.speak(utterance);
      return true;
    } catch {
      return false;
    }
  }

  global.AimReadSpeech = Object.freeze({
    cancel,
    selectVoice,
    speak
  });
})(globalThis);
