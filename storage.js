(function () {
  const CONFIG = globalThis.AIMREAD_CONFIG || {};
  const STORE_KEY = CONFIG.storageKey || "aimReaderLearningDataV2";
  const RECOVERY_KEY = `${STORE_KEY}RecoveryState`;
  const DEFAULT_PROFILE_ID = normalizeProfileId(CONFIG.defaultProfileId);
  const CURRENT_VERSION = 3;
  const EXPORT_FORMAT_VERSION = 4;
  const PLUGIN_VERSION = CONFIG.pluginVersion || "1.3.6.3";
  const MUTATION_MESSAGE_TYPE = "AIMREAD_BROKER_MUTATION_V1";
  const LEGACY_VIDEO_SESSION_LOCATOR = Symbol("aimreadLegacyVideoSessionLocator");
  const FRIENDS_DELETE_FIELDS = Object.freeze({
    progress: "friends_progress_deleted",
    history: "friends_history_deleted"
  });
  const FRIENDS_PRIMARY_MODES = Object.freeze(["CN_SUB", "EN_SUB", "NO_SUB"]);
  const MAX_FRIENDS_DELETE_ID_LENGTH = 256;
  const MAX_LEGACY_FRIENDS_FINGERPRINT_LENGTH = 65536;
  const MAIN_OPERATIONS = new Set([
    "SAVE_WORD",
    "UPDATE_WORD_NOTE",
    "DELETE_WORD",
    "SAVE_READING_SESSION",
    "SAVE_VIDEO_SESSION",
    "UPDATE_LEGACY_VIDEO_SESSION",
    "UPDATE_RECORD",
    "DELETE_RECORD",
    "COMPLETE_REVIEW_TASK",
    "REPAIR_INTEGRITY",
    "REPAIR_MISSING_D0",
    "CLEAR_TEST_DATA"
  ]);
  const SETTINGS_OPERATIONS = new Set(["UPDATE_SETTING"]);
  const COLLECTIONS = ["words", "reading_sessions", "video_sessions", "review_tasks", "daily_stats"];
  const PROFILE_COLLECTIONS = ["words", "reading_sessions", "video_sessions", "review_tasks"];
  const STAGES = CONFIG.reviewStages || [
    { id: "D0", label: "D0 Tonight", offsetDays: 0, hour: 21, minute: 0 },
    { id: "D1", label: "D1 Tomorrow", offsetDays: 1, hour: 9, minute: 0 },
    { id: "D3", label: "D3", offsetDays: 3, hour: 9, minute: 0 },
    { id: "D7", label: "D7", offsetDays: 7, hour: 9, minute: 0 },
    { id: "D14", label: "D14", offsetDays: 14, hour: 9, minute: 0 }
  ];

  const MODELS = {
    words: {
      idPrefix: "word",
      normalize(payload = {}, existing = {}) {
        const rawWord = normalizeText(payload.word ?? payload.expression ?? payload.text ?? existing.word ?? existing.expression ?? "");
        const normalized = normalizeWord(payload.normalized_word ?? existing.normalized_word ?? rawWord);
        const memoryLevel = normalizeMemoryLevel(payload.memory_level ?? existing.memory_level ?? "B");
        const itemType = payload.item_type || existing.item_type || (wordCount(rawWord) > 1 ? "expression" : "word");
        const sourceUrl = payload.source_url ?? existing.source_url ?? "";
        return {
          ...existing,
          ...payload,
          id: payload.id ?? existing.id ?? "",
          date: payload.date || existing.date || dateKey(),
          word: rawWord,
          expression: normalizeText(payload.expression ?? existing.expression ?? rawWord),
          normalized_word: normalized,
          item_type: itemType,
          memory_level: memoryLevel,
          meaning: normalizeText(payload.meaning ?? existing.meaning ?? ""),
          use_case: normalizeText(payload.use_case ?? existing.use_case ?? ""),
          hint: normalizeText(payload.hint ?? existing.hint ?? ""),
          original_sentence: normalizeText(payload.original_sentence ?? existing.original_sentence ?? payload.sentence ?? existing.sentence ?? ""),
          my_sentence: normalizeText(payload.my_sentence ?? existing.my_sentence ?? ""),
          sentence: normalizeText(payload.sentence ?? existing.sentence ?? ""),
          context: normalizeText(payload.context ?? existing.context ?? ""),
          source_title: cleanSourceTitle(payload.source_title ?? existing.source_title ?? ""),
          source_url: sourceUrl,
          note: payload.note ?? existing.note ?? "",
          review_status: payload.review_status || existing.review_status || "pending",
          review_schedule: payload.review_schedule || existing.review_schedule || { current_stage: "D0", completed_stages: [] },
          count: nonNegativeNumber(payload.count ?? existing.count ?? 1, 1),
          daily_exposures: normalizeDailyExposureMap(payload.daily_exposures ?? existing.daily_exposures),
          last_seen_date: payload.last_seen_date || existing.last_seen_date || payload.date || existing.date || dateKey(),
          last_seen_at: payload.last_seen_at || existing.last_seen_at || nowIso(),
          created_at: payload.created_at || existing.created_at || nowIso(),
          updated_at: payload.updated_at || nowIso(),
          archived_at: payload.archived_at || existing.archived_at || "",
          plugin_version: payload.plugin_version || existing.plugin_version || ""
        };
      },
      validate(item) {
        if (!item.word) return "word is required";
        if (!item.normalized_word) return "normalized_word is required";
        return "";
      }
    },
    reading_sessions: {
      idPrefix: "reading",
      normalize(payload = {}, existing = {}) {
        const word_count = nonNegativeNumber(payload.word_count ?? existing.word_count ?? 0);
        const exposureWords = nonNegativeNumber(payload.exposure_words ?? existing.exposure_words ?? word_count, word_count);
        const date = payload.date_key || payload.date || existing.date_key || existing.date || dateKey();
        const reading_time = durationMinutesFromRecord(payload, existing, Math.max(1, Math.round(exposureWords / 180)));
        const activeDuration = optionalField(payload, existing, "active_duration_ms", normalizeOptionalDurationMs);
        const readingStartedAt = optionalField(payload, existing, "reading_started_at", normalizeOptionalTimestamp);
        let readingEndedAt = optionalField(payload, existing, "reading_ended_at", normalizeOptionalTimestamp);
        const requestedDurationSource = optionalField(payload, existing, "duration_source", normalizeOptionalText);
        const manualCandidate = firstDurationMs(payload.manual_duration_ms, existing.manual_duration_ms);
        const manualWasUsed = manualCandidate !== null && (
          payload.duration_source === "manual" ||
          existing.duration_source === "manual" ||
          Number(manualCandidate || 0) > 0
        );
        const manual_duration_ms = manualWasUsed ? manualCandidate : 0;
        const autoCandidate = firstDurationMs(
          payload.auto_duration_ms,
          existing.auto_duration_ms,
          payload.duration_ms,
          existing.duration_ms,
          payload.elapsed_ms,
          existing.elapsed_ms,
          minutesToMs(reading_time)
        );
        const auto_duration_ms = activeDuration.present ? activeDuration.value : (autoCandidate ?? 0);
        const effective_duration_ms = manualWasUsed ? manual_duration_ms : auto_duration_ms;
        const progress_percent = normalizeProgressPercent(payload.progress_percent ?? existing.progress_percent);
        const start_percent = normalizeProgressPercent(payload.start_percent ?? existing.start_percent);
        const end_percent = normalizeProgressPercent(payload.end_percent ?? existing.end_percent);
        const progress_max_percent = normalizeProgressPercent(payload.progress_max_percent ?? existing.progress_max_percent);
        const last_position_percent = normalizeProgressPercent(payload.last_position_percent ?? existing.last_position_percent);
        const explicitProfileId = String(payload.profile_id || existing.profile_id || "").trim();
        const record = {
          ...existing,
          ...payload,
          id: payload.id ?? existing.id ?? "",
          date,
          date_key: date,
          source_title: normalizeText(payload.source_title ?? existing.source_title ?? ""),
          source_url: payload.source_url || existing.source_url || "",
          source_author_line: normalizeShortText(payload.source_author_line ?? existing.source_author_line ?? "", 200),
          source_title_en: cleanEnglishTitle(payload.source_title_en ?? existing.source_title_en ?? ""),
          source_display_name: normalizeText(payload.source_display_name ?? existing.source_display_name ?? ""),
          estimated_read_minutes: nonNegativeNumber(payload.estimated_read_minutes ?? existing.estimated_read_minutes ?? 0),
          article_total_words: nonNegativeNumber(payload.article_total_words ?? existing.article_total_words ?? 0),
          article_total_words_source: normalizeText(payload.article_total_words_source ?? existing.article_total_words_source ?? ""),
          article_id: normalizeText(payload.article_id ?? existing.article_id ?? ""),
          category_id: normalizeText(payload.category_id ?? existing.category_id ?? ""),
          chapter_number: normalizeChapterNumber(payload.chapter_number ?? existing.chapter_number ?? ""),
          total_words: nonNegativeNumber(payload.total_words ?? existing.total_words ?? payload.article_total_words ?? existing.article_total_words ?? 0),
          source_type: normalizeText(payload.source_type ?? existing.source_type ?? (payload.episode_id || existing.episode_id ? "friends_episode" : "article")),
          episode_id: normalizeText(payload.episode_id ?? existing.episode_id ?? ""),
          season: nonNegativeNumber(payload.season ?? existing.season ?? 0),
          episode: nonNegativeNumber(payload.episode ?? existing.episode ?? 0),
          word_count,
          exposure_words: exposureWords,
          new_progress_words: nonNegativeNumber(payload.new_progress_words ?? existing.new_progress_words ?? payload.words_read_estimated ?? existing.words_read_estimated ?? 0),
          progress_percent,
          progress_percent_source: normalizeText(payload.progress_percent_source ?? existing.progress_percent_source ?? ""),
          start_percent,
          end_percent,
          progress_max_percent,
          last_position_percent,
          words_read_estimated: nonNegativeNumber(payload.words_read_estimated ?? existing.words_read_estimated ?? 0),
          exposure_start_percent: normalizeProgressPercent(payload.exposure_start_percent ?? existing.exposure_start_percent),
          exposure_end_percent: normalizeProgressPercent(payload.exposure_end_percent ?? existing.exposure_end_percent),
          exposure_words_estimated: nonNegativeNumber(payload.exposure_words_estimated ?? existing.exposure_words_estimated ?? 0),
          reading_time,
          auto_duration_ms,
          manual_duration_ms,
          effective_duration_ms,
          reading_round: normalizeReadingRound(payload.reading_round ?? existing.reading_round ?? ""),
          completion_status: payload.completion_status || existing.completion_status || "completed",
          created_at: payload.created_at || existing.created_at || nowIso(),
          updated_at: payload.updated_at || nowIso(),
          review_status: payload.review_status || existing.review_status || "pending",
          archived_at: payload.archived_at || existing.archived_at || ""
        };
        if (activeDuration.present) record.active_duration_ms = activeDuration.value;
        else delete record.active_duration_ms;

        if (readingStartedAt.present) record.reading_started_at = readingStartedAt.value;
        else delete record.reading_started_at;
        if (
          readingStartedAt.present &&
          readingEndedAt.present &&
          Date.parse(readingEndedAt.value) < Date.parse(readingStartedAt.value)
        ) {
          readingEndedAt = { present: false, value: null };
        }
        if (readingEndedAt.present) record.reading_ended_at = readingEndedAt.value;
        else delete record.reading_ended_at;

        if (requestedDurationSource.present) {
          if (manualWasUsed) record.duration_source = "manual";
          else if (activeDuration.present) record.duration_source = "active_timer_v1";
          else if (requestedDurationSource.value === "active_timer_v1") delete record.duration_source;
          else record.duration_source = requestedDurationSource.value;
        } else {
          delete record.duration_source;
        }
        if (explicitProfileId) record.profile_id = normalizeProfileId(explicitProfileId);
        else delete record.profile_id;
        return record;
      },
      validate() {
        return "";
      }
    },
    video_sessions: {
      idPrefix: "video",
      normalize(payload = {}, existing = {}) {
        const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
        const record = {
          ...existing,
          ...payload,
          id: payload.id ?? existing.id ?? "",
          show_name: normalizeText(payload.show_name ?? existing.show_name ?? "Friends"),
          season: Math.max(1, finiteNumber(payload.season ?? existing.season ?? 1, 1)),
          episode: Math.max(1, finiteNumber(payload.episode ?? existing.episode ?? 1, 1)),
          speed: payload.speed || existing.speed || "1.0x",
          duration_minutes: nonNegativeNumber(payload.duration_minutes ?? existing.duration_minutes ?? 0),
          completed: Boolean(payload.completed ?? existing.completed ?? false),
          notes: payload.notes ?? existing.notes ?? "",
          created_at: payload.created_at || existing.created_at || nowIso(),
          updated_at: payload.updated_at || nowIso(),
          review_status: payload.review_status || existing.review_status || "pending",
          archived_at: payload.archived_at || existing.archived_at || ""
        };
        const hasDate = owns(payload, "date") || owns(existing, "date");
        if (hasDate) record.date = owns(payload, "date") ? payload.date : existing.date;
        else delete record.date;
        const hasRound = owns(payload, "round") || owns(existing, "round");
        if (hasRound) record.round = owns(payload, "round") ? payload.round : existing.round;
        else delete record.round;
        const hasMode = owns(payload, "mode") || owns(existing, "mode");
        if (hasMode) record.mode = owns(payload, "mode") ? payload.mode : existing.mode;
        else delete record.mode;
        const hasStudyTime = owns(payload, "study_time") || owns(existing, "study_time");
        if (hasStudyTime) record.study_time = String(payload.study_time ?? existing.study_time ?? "");
        else delete record.study_time;
        return record;
      },
      validate(item) {
        if (!item.show_name) return "show_name is required";
        if (item.season < 1) return "season must be >= 1";
        if (item.episode < 1) return "episode must be >= 1";
        return "";
      }
    },
    review_tasks: {
      idPrefix: "review",
      normalize(payload = {}, existing = {}) {
        return {
          ...existing,
          ...payload,
          id: payload.id ?? existing.id ?? "",
          item_id: payload.item_id || existing.item_id || "",
          item_type: payload.item_type || existing.item_type || "word",
          created_date: payload.created_date || existing.created_date || dateKey(),
          review_due_date: payload.review_due_date || existing.review_due_date || nowIso(),
          review_stage: payload.review_stage || existing.review_stage || "D0",
          reviewed: Boolean(payload.reviewed ?? existing.reviewed ?? false),
          reviewed_at: payload.reviewed_at || existing.reviewed_at || "",
          archived: Boolean(payload.archived ?? existing.archived ?? false),
          created_at: payload.created_at || existing.created_at || nowIso(),
          updated_at: payload.updated_at || nowIso()
        };
      },
      validate(item) {
        if (!item.item_id) return "item_id is required";
        if (!item.item_type) return "item_type is required";
        if (!item.review_stage) return "review_stage is required";
        return "";
      }
    },
    daily_stats: {
      idPrefix: "stat",
      normalize(payload = {}, existing = {}) {
        const date = payload.date || existing.date || dateKey();
        return {
          ...existing,
          ...payload,
          id: payload.id ?? existing.id ?? `stat_${date}`,
          date,
          reading_words: nonNegativeNumber(payload.reading_words ?? existing.reading_words ?? 0),
          exposure_words_today: nonNegativeNumber(payload.exposure_words_today ?? existing.exposure_words_today ?? payload.reading_words ?? existing.reading_words ?? 0),
          daily_exposure_words: nonNegativeNumber(payload.daily_exposure_words ?? existing.daily_exposure_words ?? payload.exposure_words_today ?? existing.exposure_words_today ?? payload.reading_words ?? existing.reading_words ?? 0),
          daily_unique_reading_words: nonNegativeNumber(payload.daily_unique_reading_words ?? existing.daily_unique_reading_words ?? 0),
          daily_unique_words: nonNegativeNumber(payload.daily_unique_words ?? existing.daily_unique_words ?? 0),
          unique_words_today: nonNegativeNumber(payload.unique_words_today ?? existing.unique_words_today ?? payload.daily_unique_words ?? existing.daily_unique_words ?? 0),
          word_exposures_today: nonNegativeNumber(payload.word_exposures_today ?? existing.word_exposures_today ?? 0),
          reading_session_count: nonNegativeNumber(payload.reading_session_count ?? existing.reading_session_count ?? 0),
          reading_article_count: nonNegativeNumber(payload.reading_article_count ?? existing.reading_article_count ?? 0),
          marked_words: nonNegativeNumber(payload.marked_words ?? existing.marked_words ?? 0),
          expressions: nonNegativeNumber(payload.expressions ?? existing.expressions ?? 0),
          friends_rounds: nonNegativeNumber(payload.friends_rounds ?? existing.friends_rounds ?? 0),
          due_reviews: nonNegativeNumber(payload.due_reviews ?? existing.due_reviews ?? 0),
          reviewed_today: nonNegativeNumber(payload.reviewed_today ?? existing.reviewed_today ?? 0),
          updated_at: payload.updated_at || nowIso()
        };
      },
      validate(item) {
        if (!item.date) return "date is required";
        return "";
      }
    }
  };

  function emptyData() {
    return {
      version: CURRENT_VERSION,
      meta: {
        created_at: nowIso(),
        updated_at: nowIso()
      },
      profiles: [createDefaultProfile()],
      active_profile_id: DEFAULT_PROFILE_ID,
      words: [],
      reading_sessions: [],
      video_sessions: [],
      review_tasks: [],
      daily_stats: []
    };
  }

  function log(...args) {
    if (CONFIG.debug) console.log("[AimReaderTracker]", ...args);
  }

  function uid(prefix) {
    if (typeof globalThis.crypto?.randomUUID === "function") {
      return `${prefix}_${globalThis.crypto.randomUUID()}`;
    }
    if (typeof globalThis.crypto?.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
      return `${prefix}_${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
    return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}_${Math.random().toString(16).slice(2)}`;
  }

  function createMutationId() {
    if (typeof globalThis.crypto?.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
    if (typeof globalThis.crypto?.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
    return `mutation_${Date.now()}_${Math.random().toString(16).slice(2)}_${Math.random().toString(16).slice(2)}`;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function normalizeProfileId(profileId) {
    return String(profileId || "").trim() || "local_default";
  }

  function createDefaultProfile() {
    const timestamp = nowIso();
    return {
      id: DEFAULT_PROFILE_ID,
      type: "local",
      display_name: "Local Profile",
      status: "active",
      created_at: timestamp,
      updated_at: timestamp
    };
  }

  function normalizeProfile(profile = {}) {
    const source = profile && typeof profile === "object" ? profile : {};
    const id = normalizeProfileId(source.id);
    const timestamp = nowIso();
    return {
      ...source,
      id,
      type: normalizeText(source.type) || "local",
      display_name: normalizeText(source.display_name) || (id === DEFAULT_PROFILE_ID ? "Local Profile" : id),
      status: normalizeText(source.status) || "active",
      created_at: source.created_at || timestamp,
      updated_at: source.updated_at || timestamp
    };
  }

  function normalizeProfiles(profiles) {
    const rows = Array.isArray(profiles)
      ? profiles
      : (profiles && typeof profiles === "object" ? Object.values(profiles) : []);
    const profilesById = new Map();

    rows.forEach(profile => {
      const normalized = normalizeProfile(profile);
      const previous = profilesById.get(normalized.id);
      profilesById.set(normalized.id, previous
        ? normalizeProfile({ ...previous, ...normalized, created_at: previous.created_at })
        : normalized);
    });

    if (!profilesById.has(DEFAULT_PROFILE_ID)) {
      profilesById.set(DEFAULT_PROFILE_ID, createDefaultProfile());
    }

    const defaultProfile = profilesById.get(DEFAULT_PROFILE_ID);
    return [
      defaultProfile,
      ...Array.from(profilesById.values()).filter(profile => profile.id !== DEFAULT_PROFILE_ID)
    ];
  }

  function getActiveProfileId(data) {
    const profiles = normalizeProfiles(data?.profiles);
    const requestedId = normalizeProfileId(data?.active_profile_id);
    return profiles.some(profile => profile.id === requestedId)
      ? requestedId
      : DEFAULT_PROFILE_ID;
  }

  function getRecordProfileId(record) {
    return normalizeProfileId(record?.profile_id);
  }

  function recordBelongsToProfile(record, profileId) {
    return getRecordProfileId(record) === normalizeProfileId(profileId);
  }

  function attachProfileId(record, profileId) {
    const source = record && typeof record === "object" ? record : {};
    return {
      ...source,
      profile_id: normalizeProfileId(profileId)
    };
  }

  function recordsForProfile(data, collection, profileId = getActiveProfileId(data)) {
    assertCollection(collection);
    const rows = Array.isArray(data?.[collection]) ? data[collection] : [];
    if (!PROFILE_COLLECTIONS.includes(collection)) return [...rows];
    return rows.filter(record => recordBelongsToProfile(record, profileId));
  }

  function dateKey(time = Date.now()) {
    const date = time instanceof Date ? time : new Date(time);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function timeKey(time = Date.now()) {
    const date = time instanceof Date ? time : new Date(time);
    const hour = String(date.getHours()).padStart(2, "0");
    const minute = String(date.getMinutes()).padStart(2, "0");
    return `${hour}:${minute}`;
  }

  function normalizeText(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function finiteNumber(value, fallback = 0) {
    const fallbackNumber = Number(fallback);
    const safeFallback = Number.isFinite(fallbackNumber) ? fallbackNumber : 0;
    if (value === undefined || value === null || value === "") return safeFallback;
    const number = Number(value);
    return Number.isFinite(number) ? number : safeFallback;
  }

  function nonNegativeNumber(value, fallback = 0) {
    return Math.max(0, finiteNumber(value, fallback));
  }

  function isValidLocalDateKey(value) {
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

  function isValidLocalStudyTime(value) {
    const match = String(value ?? "").match(/^(\d{2}):(\d{2})$/);
    if (!match) return false;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
  }

  function validFriendsPositiveInteger(value) {
    const number = Number(value);
    return Number.isFinite(number) && Number.isInteger(number) && number >= 1 ? number : 0;
  }

  function normalizeFriendsMode(value) {
    return String(value || "").trim().toUpperCase();
  }

  function normalizedFriendsShowName(value) {
    return normalizeText(value || "Friends").toLowerCase() || "friends";
  }

  function friendsEpisodeKey(record = {}) {
    const season = validFriendsPositiveInteger(record.season);
    const episode = validFriendsPositiveInteger(record.episode);
    if (!season || !episode) return "";
    const profileId = encodeURIComponent(getRecordProfileId(record));
    const showName = encodeURIComponent(normalizedFriendsShowName(record.show_name));
    return `friends:${profileId}:${showName}:s${season}:e${episode}`;
  }

  function nextFriendsRoundAndMode(sessions = []) {
    const rows = Array.isArray(sessions) ? sessions : [];
    let maxRound = 0;
    let hasPrimaryMode = false;
    let hasOtherMode = false;
    const completedModes = new Set();

    rows.forEach(item => {
      maxRound = Math.max(maxRound, validFriendsPositiveInteger(item?.round));
      const mode = normalizeFriendsMode(item?.mode);
      if (FRIENDS_PRIMARY_MODES.includes(mode)) hasPrimaryMode = true;
      else if (mode) hasOtherMode = true;
      if (item?.completed === true && FRIENDS_PRIMARY_MODES.includes(mode)) completedModes.add(mode);
    });

    let mode = "CN_SUB";
    if (hasOtherMode || completedModes.has("NO_SUB")) mode = "NO_SUB";
    else if (completedModes.has("EN_SUB")) mode = "NO_SUB";
    else if (completedModes.has("CN_SUB")) mode = "EN_SUB";
    else if (!hasPrimaryMode && maxRound > 0) mode = maxRound + 1 === 2 ? "EN_SUB" : (maxRound + 1 >= 3 ? "NO_SUB" : "CN_SUB");

    return { round: maxRound + 1 || 1, mode };
  }

  function isCompleteFriendsEditPatch(patch) {
    if (!isObject(patch)) return false;
    const basicExpected = ["date", "duration_minutes", "episode", "round", "season"];
    const extendedExpected = ["date", "duration_minutes", "episode", "mode", "notes", "round", "season", "study_time"];
    const actual = Object.keys(patch).sort();
    const isBasic = actual.length === basicExpected.length && actual.every((key, index) => key === basicExpected[index]);
    const isExtended = actual.length === extendedExpected.length && actual.every((key, index) => key === extendedExpected[index]);
    if (!isBasic && !isExtended) return false;
    if (![patch.round, patch.season, patch.episode].every(value =>
      typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) && value >= 1
    )) return false;
    if (!isValidLocalDateKey(patch.date)) return false;
    if (typeof patch.duration_minutes !== "number" ||
      !Number.isFinite(patch.duration_minutes) || patch.duration_minutes < 0) return false;
    if (!isExtended) return true;
    return typeof patch.mode === "string" && Boolean(patch.mode.trim()) &&
      typeof patch.notes === "string" &&
      typeof patch.study_time === "string" &&
      (!patch.study_time || isValidLocalStudyTime(patch.study_time));
  }

  function isFriendsDeletePatch(patch) {
    if (!isObject(patch)) return false;
    const keys = Object.keys(patch);
    const allowed = Object.values(FRIENDS_DELETE_FIELDS);
    return keys.length >= 1 &&
      keys.length <= allowed.length &&
      keys.every(key => allowed.includes(key) && patch[key] === true);
  }

  function isIdlessLegacyVideoSession(record) {
    return Boolean(record) && (record.id === undefined || record.id === null || record.id === "");
  }

  function canonicalFingerprintValue(value) {
    if (value === null) return ["null"];
    if (value === undefined) return ["undefined"];
    if (typeof value === "boolean") return ["boolean", value];
    if (typeof value === "number") {
      const text = Object.is(value, -0) ? "-0" : String(value);
      return ["number", text];
    }
    if (typeof value === "string") return ["string", value];
    if (Array.isArray(value)) return ["array", value.map(canonicalFingerprintValue)];
    if (typeof value === "object") {
      return [
        "object",
        Object.keys(value).sort().map(key => [key, canonicalFingerprintValue(value[key])])
      ];
    }
    return [typeof value, String(value)];
  }

  function legacyVideoSessionFingerprint(record) {
    return JSON.stringify([
      "effective_profile",
      getRecordProfileId(record),
      canonicalFingerprintValue(record)
    ]);
  }

  function normalizeShortText(text, maxLength) {
    const value = normalizeText(text);
    if (!value || value.length > maxLength) return "";
    return value;
  }

  function normalizeProgressPercent(value) {
    if (value === null || value === undefined || value === "") return null;
    const text = String(value).trim().replace(/%$/, "").trim();
    if (!text) return null;
    const number = Number(text);
    if (!Number.isFinite(number)) return null;
    return Math.round(Math.min(100, Math.max(0, number)) * 10) / 10;
  }

  function cleanEnglishTitle(value) {
    let text = normalizeText(value);
    const episodeTitle = text.match(/\bS\d{2}E\d{2}\b.*$/i);
    if (episodeTitle) text = episodeTitle[0];
    text = text.replace(/^(?:\d{1,3}%\s*)+\d*/g, "").trim();
    if (!text || text.length > 160) return "";
    if (!/[A-Za-z]/.test(text)) return "";
    if (/%|words\s+total|min\s+read|written by|directed by|progress|completed/i.test(text)) return "";
    return text;
  }

  function normalizeChapterNumber(value) {
    const text = normalizeText(value);
    if (!text || text === "0") return "";
    const match = text.match(/\d{1,4}(?:\.\d{1,4})?/);
    return match ? match[0] : "";
  }

  function normalizeDailyExposureMap(value) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    return Object.entries(source).reduce((map, [date, count]) => {
      const key = normalizeText(date);
      const number = nonNegativeNumber(count);
      if (key && Number.isFinite(number) && number > 0) map[key] = number;
      return map;
    }, {});
  }

  function incrementDailyExposureMap(value, date, amount = 1) {
    const map = normalizeDailyExposureMap(value);
    const key = normalizeText(date || dateKey());
    map[key] = nonNegativeNumber(map[key]) + Math.max(1, finiteNumber(amount, 1));
    return map;
  }

  function cleanSourceTitle(value) {
    return normalizeText(value);
  }

  function sourceHostname(url) {
    try {
      return new URL(url || "").hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  }

  function isGenericSourceTitle(value, url = "") {
    const title = cleanSourceTitle(value).toLowerCase();
    if (!title) return true;
    const host = sourceHostname(url).toLowerCase();
    return [
      "untitled",
      "unknown source",
      "aim reader",
      "aim-read",
      "aim-read.top",
      "aim reader learning tracker"
    ].includes(title) || Boolean(host && title === host);
  }

  function betterSourceUrl(existingUrl, incomingUrl) {
    return existingUrl || incomingUrl || "";
  }

  function betterSourceTitle(existingTitle, incomingTitle, sourceUrl = "") {
    const existing = cleanSourceTitle(existingTitle);
    const incoming = cleanSourceTitle(incomingTitle);

    if (existing && !isGenericSourceTitle(existing, sourceUrl)) return existing;
    if (incoming && !isGenericSourceTitle(incoming, sourceUrl)) return incoming;
    return existing || incoming || "";
  }

  function normalizeWord(word) {
    return normalizeText(word).toLowerCase().replace(/^['"`]+|['"`]+$/g, "");
  }

  function normalizeSentenceKey(text) {
    return normalizeText(text).toLowerCase();
  }

  function readingArticleKey(item) {
    const url = String(item.source_url || "").trim();
    if (url) {
      // URL normalizes the host. Paths, query values and fragments can be case-sensitive.
      try { return "url:" + new URL(url).href; }
      catch { return "url:" + url; }
    }
    const id = normalizeText(item.article_id);
    return id ? "article:" + id : "";
  }

  function normalizeReadingRound(value) {
    return normalizeText(value);
  }

  function isProgressReviewTask(task) {
    return task?.item_type === "episode" || task?.item_type === "article";
  }

  function isLearningReviewTask(task) {
    return !isProgressReviewTask(task);
  }

  function normalizeMemoryLevel(level) {
    const value = String(level || "B").trim().toUpperCase();
    return ["A", "B", "C"].includes(value) ? value : "B";
  }

  function wordCount(text) {
    return (normalizeText(text).match(/[A-Za-z][A-Za-z'-]*/g) || []).length;
  }

  function firstFiniteNumber(...values) {
    for (const value of values) {
      if (value === undefined || value === null || value === "") continue;
      const number = Number(value);
      if (Number.isFinite(number)) return number;
    }
    return null;
  }

  function minutesToMs(minutes) {
    return Math.round(nonNegativeNumber(minutes) * 60 * 1000);
  }

  function firstDurationMs(...values) {
    const number = firstFiniteNumber(...values);
    return number === null ? null : Math.max(0, Math.round(number));
  }

  function hasOwn(object, key) {
    return Boolean(object) && Object.prototype.hasOwnProperty.call(object, key);
  }

  function optionalField(payload, existing, key, normalizer) {
    if (hasOwn(payload, key)) {
      const value = normalizer(payload[key]);
      if (value !== null) return { present: true, value };
      if (hasOwn(existing, key)) {
        const previous = normalizer(existing[key]);
        if (previous !== null) return { present: true, value: previous };
      }
      return { present: false, value: null };
    }
    if (hasOwn(existing, key)) {
      const value = normalizer(existing[key]);
      if (value !== null) return { present: true, value };
    }
    return { present: false, value: null };
  }

  function normalizeOptionalDurationMs(value) {
    if (value === undefined || value === null || value === "") return null;
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) return null;
    return Math.round(number);
  }

  function normalizeOptionalText(value) {
    if (typeof value !== "string") return null;
    const text = value.trim();
    return text || null;
  }

  function normalizeOptionalTimestamp(value) {
    if (typeof value !== "string") return null;
    const timestamp = value.trim();
    const match = timestamp.match(
      /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/
    );
    if (!match) return null;
    const [, yearText, monthText, dayText, hourText, minuteText, secondText, zone] = match;
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    const hour = Number(hourText);
    const minute = Number(minuteText);
    const second = Number(secondText);
    if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return null;
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (day < 1 || day > daysInMonth) return null;
    if (zone !== "Z") {
      const [offsetHour, offsetMinute] = zone.slice(1).split(":").map(Number);
      if (offsetHour > 23 || offsetMinute > 59) return null;
    }
    return Number.isFinite(Date.parse(timestamp)) ? timestamp : null;
  }

  function durationMinutesFromRecord(payload = {}, existing = {}, fallback = 0) {
    const minutes = firstFiniteNumber(
      payload.reading_time,
      existing.reading_time,
      payload.minutes,
      existing.minutes,
      payload.time_spent,
      existing.time_spent
    );
    if (minutes !== null) return Math.max(0, minutes);

    const durationMs = firstDurationMs(
      payload.manual_duration_ms,
      existing.manual_duration_ms,
      payload.effective_duration_ms,
      existing.effective_duration_ms,
      payload.auto_duration_ms,
      existing.auto_duration_ms,
      payload.duration_ms,
      existing.duration_ms,
      payload.elapsed_ms,
      existing.elapsed_ms
    );
    if (durationMs !== null) return Math.round(durationMs / 60000);

    return nonNegativeNumber(fallback);
  }

  function scheduleDate(createdDate, stage) {
    const due = new Date(`${createdDate}T00:00:00`);
    due.setDate(due.getDate() + Number(stage.offsetDays || 0));
    due.setHours(Number(stage.hour ?? 9), Number(stage.minute ?? 0), 0, 0);
    return due.toISOString();
  }

  function stageIndex(stageId) {
    return STAGES.findIndex(stage => stage.id === stageId);
  }

  function reviewSequenceForItem(item) {
    const level = normalizeMemoryLevel(item?.memory_level || "B");
    if (level === "C") return [];
    return ["D0", "D1", "D3", "D7", "D14"];
  }

  function firstReviewStageForItem(item) {
    return reviewSequenceForItem(item)[0] || "";
  }

  function nextReviewStageForItem(item, currentStage) {
    const sequence = reviewSequenceForItem(item);
    if (!sequence.length) return "";
    const index = sequence.indexOf(currentStage);
    if (index < 0) return sequence[0] || "";
    return sequence[index + 1] || "";
  }

  function assertCollection(collection) {
    if (!COLLECTIONS.includes(collection)) throw new Error(`Unknown collection: ${collection}`);
  }

  function normalizeRecord(collection, payload, existing = {}, options = {}) {
    assertCollection(collection);
    const source = payload && typeof payload === "object" ? payload : {};
    const hadPhysicalId = Object.prototype.hasOwnProperty.call(source, "id");
    const physicalId = source.id;
    const record = MODELS[collection].normalize(payload, existing);
    if (options.preservePhysicalId === true) {
      if (hadPhysicalId) record.id = physicalId;
      else delete record.id;
    }
    const error = MODELS[collection].validate(record);
    if (error) throw new Error(`${collection}: ${error}`);
    return record;
  }

  function normalizeData(raw) {
    const base = emptyData();
    const data = raw && typeof raw === "object" ? { ...base, ...raw } : base;
    data.version = CURRENT_VERSION;
    data.meta = {
      ...(data.meta && typeof data.meta === "object" ? data.meta : {}),
      created_at: data.meta?.created_at || base.meta.created_at,
      updated_at: nowIso()
    };
    data.profiles = normalizeProfiles(data.profiles);
    data.active_profile_id = getActiveProfileId(data);
    for (const collection of COLLECTIONS) {
      const rows = data[collection];
      data[collection] = Array.isArray(rows)
        ? rows.map(row => normalizeRecord(collection, row, {}, { preservePhysicalId: true }))
        : Object.values(rows || {}).map(row => normalizeRecord(collection, row, {}, { preservePhysicalId: true }));
    }
    return data;
  }

  function collectionRows(raw, collection) {
    const rows = raw?.[collection];
    if (Array.isArray(rows)) return rows;
    if (rows && typeof rows === "object") return Object.values(rows);
    return [];
  }

  function dataHasMissingIds(raw) {
    if (!raw || typeof raw !== "object") return false;
    return COLLECTIONS.some(collection =>
      collectionRows(raw, collection).some(row => row && typeof row === "object" && !row.id)
    );
  }

  function repairDuplicateReviewTasks(data) {
    let changed = false;
    const activeByItem = new Map();
    // Preserve strict ID equality, including ID types in older stores.
    const byProfile = new Map();
    for (const task of data.review_tasks) {
      const profile = getRecordProfileId(task);
      if (!byProfile.has(profile)) byProfile.set(profile, new Set());
      const ids = byProfile.get(profile);
      if (ids.has(task.id)) throw brokerError("AMBIGUOUS_TARGET", "Review Task identity is ambiguous.");
      ids.add(task.id);
    }
    data.review_tasks.forEach(task => {
      if (!task.item_id || !task.item_type || task.reviewed || task.archived) return;
      const key = `${getRecordProfileId(task)}:${task.item_type}:${task.item_id}`;
      if (!activeByItem.has(key)) activeByItem.set(key, []);
      activeByItem.get(key).push(task);
    });

    activeByItem.forEach(tasks => {
      if (tasks.length < 2) return;
      // Never choose a branch in uncertain learning history at startup.
      if (tasks.some(isLearningReviewTask)) unknownReviewChain();
      const [keep, ...extras] = tasks.sort(compareReviewTaskPriority);
      extras.forEach(task => archiveReviewTask(task));
      changed = true;
      log("duplicate active review tasks repaired", {
        item_id: keep.item_id,
        item_type: keep.item_type,
        kept: keep.id,
        archived: extras.map(task => task.id)
      });
    });
    return changed;
  }

  function archiveEpisodeReviewTasks(data) {
    let changed = false;
    data.review_tasks.forEach(task => {
      if (task.item_type !== "episode" || task.reviewed || task.archived) return;
      archiveReviewTask(task);
      changed = true;
    });
    if (changed) log("archived open episode review tasks");
    return changed;
  }

  function repairMissingD0InData(data) {
    let created = 0;
    for (const word of recordsForProfile(data, "words")) {
      if (!isAcceptableNewId(word?.id)) continue;
      findItem(data, word.id, word.item_type || "word", getRecordProfileId(word));
      const hasTask = recordsForProfile(data, "review_tasks").some(task => task.item_id === word.id);
      if (hasTask) continue;
      if (word.review_status !== "pending" || word.archived_at ||
          word.review_schedule?.current_stage !== "D0" || word.review_schedule?.completed_stages?.length) {
        unknownReviewChain();
      }
      const firstStage = firstReviewStageForItem(word);
      if (!firstStage) continue;
      const task = createReviewTask(
        data,
        word.id,
        word.item_type || (wordCount(word.word) > 1 ? "expression" : "word"),
        word.date || dateKey(),
        firstStage
      );
      task.plugin_version = task.plugin_version || PLUGIN_VERSION;
      created += 1;
    }
    return created;
  }

  function isTestRecord(item = {}) {
    const values = [item.note, item.source_title, item.source_url, item.notes]
      .map(value => String(value || "").toLowerCase());
    return values.some(value =>
      value.includes("[test]") ||
      value.includes("localhost") ||
      value.includes("127.0.0.1") ||
      value.includes("example.test")
    );
  }

  function clearTestDataInData(data) {
    const testTargets = new Set();
    const collectionItemType = (collection, item) => collection === "reading_sessions"
      ? "article"
      : collection === "video_sessions"
        ? "episode"
        : (item.item_type || "word");
    for (const collection of ["words", "video_sessions", "reading_sessions"]) {
      data[collection].forEach(item => {
        if (!isTestRecord(item)) return;
        const profileId = getRecordProfileId(item);
        uniqueRecordIndex(data, collection, item.id, { profileId });
        testTargets.add(`${profileId}:${collectionItemType(collection, item)}:${String(item.id)}`);
      });
    }
    data.words = data.words.filter(item => {
      const keep = !isTestRecord(item);
      return keep;
    });
    data.video_sessions = data.video_sessions.filter(item => {
      const keep = !isTestRecord(item);
      return keep;
    });
    data.reading_sessions = data.reading_sessions.filter(item => {
      const keep = !isTestRecord(item);
      return keep;
    });
    data.review_tasks = data.review_tasks.filter(task =>
      !testTargets.has(`${getRecordProfileId(task)}:${task.item_type}:${String(task.item_id)}`)
    );
    return testTargets.size;
  }

  function brokerError(code, message) {
    const error = new Error(message);
    error.code = code;
    return error;
  }

  function isObject(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  function isJsonSerializable(value) {
    try {
      return JSON.stringify(value) !== undefined;
    } catch {
      return false;
    }
  }

  function validateBrokerOperation(operation, payload) {
    if (!MAIN_OPERATIONS.has(operation) && !SETTINGS_OPERATIONS.has(operation)) {
      throw brokerError("INVALID_OPERATION", "Unsupported mutation operation.");
    }
    if (!isObject(payload) || !isJsonSerializable(payload)) {
      throw brokerError("INVALID_PAYLOAD", "Mutation payload must be a JSON object.");
    }

    const requireId = value => {
      if (typeof value !== "string" || !value) {
        throw brokerError("INVALID_PAYLOAD", "Mutation target ID is required.");
      }
    };

    if (operation === "SAVE_WORD") {
      if (!normalizeText(payload.word || payload.text || "")) {
        throw brokerError("INVALID_PAYLOAD", "Word save payload is invalid.");
      }
      return true;
    }
    if (operation === "SAVE_READING_SESSION") return true;
    if (operation === "SAVE_VIDEO_SESSION") {
      const owns = key => Object.prototype.hasOwnProperty.call(payload, key);
      if (owns("season") && !validFriendsPositiveInteger(payload.season)) {
        throw brokerError("INVALID_PAYLOAD", "Friends season must be a positive integer.");
      }
      if (owns("episode") && !validFriendsPositiveInteger(payload.episode)) {
        throw brokerError("INVALID_PAYLOAD", "Friends episode must be a positive integer.");
      }
      if (owns("round") && !validFriendsPositiveInteger(payload.round)) {
        throw brokerError("INVALID_PAYLOAD", "Friends Round must be a positive integer.");
      }
      if (owns("date") && !isValidLocalDateKey(payload.date)) {
        throw brokerError("INVALID_PAYLOAD", "Friends date must be a valid local YYYY-MM-DD value.");
      }
      if (owns("study_time") && payload.study_time !== "" && !isValidLocalStudyTime(payload.study_time)) {
        throw brokerError("INVALID_PAYLOAD", "Friends study time must be empty or valid HH:mm.");
      }
      if (owns("mode") && (typeof payload.mode !== "string" || !payload.mode.trim())) {
        throw brokerError("INVALID_PAYLOAD", "Friends mode is invalid.");
      }
      if (owns("duration_minutes") && (
        typeof payload.duration_minutes !== "number" ||
        !Number.isFinite(payload.duration_minutes) ||
        payload.duration_minutes < 0
      )) {
        throw brokerError("INVALID_PAYLOAD", "Friends duration is invalid.");
      }
      return true;
    }
    if (operation === "UPDATE_LEGACY_VIDEO_SESSION") {
      if (
        typeof payload.fingerprint !== "string" || !payload.fingerprint ||
        payload.fingerprint.length > MAX_LEGACY_FRIENDS_FINGERPRINT_LENGTH ||
        typeof payload.profile_id !== "string" || !payload.profile_id.trim() ||
        payload.profile_id.length > MAX_FRIENDS_DELETE_ID_LENGTH ||
        (!isCompleteFriendsEditPatch(payload.patch) && !isFriendsDeletePatch(payload.patch))
      ) {
        throw brokerError("INVALID_PAYLOAD", "Legacy Friends update payload is invalid.");
      }
      return true;
    }
    if (operation === "UPDATE_WORD_NOTE") {
      requireId(payload.id);
      if (typeof payload.note !== "string") {
        throw brokerError("INVALID_PAYLOAD", "Word note payload is invalid.");
      }
      return true;
    }
    if (operation === "DELETE_WORD") {
      requireId(payload.id);
      return true;
    }
    if (operation === "UPDATE_RECORD") {
      if (!COLLECTIONS.includes(payload.collection) || !isObject(payload.patch)) {
        throw brokerError("INVALID_PAYLOAD", "Record update payload is invalid.");
      }
      if (payload.collection === "words" && ["review_schedule", "review_status", "archived_at",
          "date", "daily_exposures", "created_at", "last_seen_at", "last_seen_date"]
        .some(key => hasOwn(payload.patch, key))) unknownReviewChain();
      requireId(payload.id);
      return true;
    }
    if (operation === "DELETE_RECORD") {
      if (payload.collection === "review_tasks") unknownReviewChain();
      if (!COLLECTIONS.includes(payload.collection) || (payload.options != null && !isObject(payload.options))) {
        throw brokerError("INVALID_PAYLOAD", "Record delete payload is invalid.");
      }
      requireId(payload.id);
      return true;
    }
    if (operation === "COMPLETE_REVIEW_TASK") {
      requireId(payload.taskId);
      return true;
    }
    if (operation === "UPDATE_SETTING") {
      if (!["focus", "recall"].includes(payload.key) || typeof payload.value !== "boolean") {
        throw brokerError("INVALID_PAYLOAD", "Setting update payload is invalid.");
      }
      return true;
    }
    return true;
  }

  function applyBrokerOperation(rawData, operation, payload = {}) {
    validateBrokerOperation(operation, payload);
    const data = normalizeData(rawData);
    let result;
    let changed = true;
    let verifyReview;

    if (operation === "COMPLETE_REVIEW_TASK" ||
        (operation === "UPDATE_RECORD" && payload.collection === "review_tasks")) {
      const id = operation === "COMPLETE_REVIEW_TASK" ? payload.taskId : payload.id;
      const index = uniqueRecordIndex(data, "review_tasks", id);
      const task = data.review_tasks[index];
      const item = task && findItem(data, task.item_id, task.item_type, getRecordProfileId(task));
      const expected = payload.expected;
      if (!task || !item || task.reviewed || task.archived ||
          expected?.task !== reviewIdentity(task, collectionRows(rawData, "review_tasks")[index]) ||
          expected.prompt !== reviewPrompt(item)) {
        throw staleReview();
      }
      if (operation === "UPDATE_RECORD") {
        const patch = payload.patch;
        if (Object.keys(patch).some(key => !["review_due_date", "reviewed", "reviewed_at", "archived", "review_stage"].includes(key)) ||
            patch.reviewed !== false || patch.reviewed_at !== "" || patch.archived !== false ||
            (hasOwn(patch, "review_stage") && patch.review_stage !== "D1") ||
            patch.review_due_date !== scheduleDate(dateKey(), STAGES[1])) unknownReviewChain();
      }
      const rows = collectionRows(rawData, "review_tasks").filter(row => row.item_id === item.id);
      if (rows.some(row => !["word", "expression"].includes(row.item_type) ||
          !backupTimestamp(row.created_at) || !backupDate(row.created_date) ||
          !backupTimestamp(row.review_due_date) || stageIndex(row.review_stage) < 0)) unknownReviewChain();
      verifyReview = () => checkBackupReviews({
        words: [item], review_tasks: data.review_tasks.filter(row => row.item_id === item.id)
      }, unknownReviewChain);
      // Verify the whole chain in the serialized worker, before journaling.
      // Materialize only the task being explicitly acted upon.
      Object.assign(task, verifyReview());
    }

    if (operation === "SAVE_WORD") result = saveWordInData(data, payload);
    else if (operation === "UPDATE_WORD_NOTE") result = updateRecordInData(data, "words", payload.id, { note: payload.note || "" });
    else if (operation === "DELETE_WORD") result = deleteRecordInData(data, "words", payload.id);
    else if (operation === "SAVE_READING_SESSION") result = saveReadingSessionInData(data, payload);
    else if (operation === "SAVE_VIDEO_SESSION") result = saveVideoSessionInData(data, payload);
    else if (operation === "UPDATE_LEGACY_VIDEO_SESSION") {
      result = updateLegacyVideoSessionInData(rawData, data, payload);
    }
    else if (operation === "UPDATE_RECORD") result = updateRecordInData(data, payload.collection, payload.id, payload.patch);
    else if (operation === "DELETE_RECORD") result = deleteRecordInData(data, payload.collection, payload.id, payload.options || {});
    else if (operation === "COMPLETE_REVIEW_TASK") result = completeReviewTaskInData(data, payload.taskId);
    else if (operation === "REPAIR_MISSING_D0") {
      result = repairMissingD0InData(data);
      changed = result > 0;
    } else if (operation === "CLEAR_TEST_DATA") {
      result = clearTestDataInData(data);
      changed = result > 0;
    } else if (operation === "REPAIR_INTEGRITY") {
      const repairedIds = false;
      const repairedReviewTasks = repairDuplicateReviewTasks(data);
      const repairedEpisodeTasks = archiveEpisodeReviewTasks(data);
      changed = repairedIds || repairedReviewTasks || repairedEpisodeTasks;
      result = { changed, repairedIds, repairedReviewTasks, repairedEpisodeTasks };
    } else {
      throw brokerError("INVALID_OPERATION", "Unsupported main-data mutation operation.");
    }

    if (verifyReview) verifyReview();
    return { data, result, changed };
  }

  // A client is pinned for its lifetime. A restore requires a new view,
  // never a transparent refresh of the generation on an old draft.
  let libraryContext;
  let acquiringContext;

  function staleLibrary() {
    return brokerError("STALE_LIBRARY", "Library changed. Reload before saving. / 学习库已变化，请刷新后再操作。");
  }

  async function loadLibraryContext() {
    const stored = await chrome.storage.local.get([STORE_KEY, RECOVERY_KEY]);
    const data = stored[STORE_KEY];
    const durable = data?.meta?.library_generation || stored[RECOVERY_KEY]?.library_generation;
    if (durable) return { library_generation: durable, profile_id: getActiveProfileId(data) };
    // Pre-generation stores and pristine profiles have no persistent ID.
    // Only the worker may allocate the provisional ID shared by all views.
    for (let attempt = 0; ; attempt++) {
      try {
        const reply = await chrome.runtime.sendMessage({type: "AIMREAD_LIBRARY_CONTEXT", unbound: true});
        if (!reply?.ok || !reply.library_generation || !reply.profile_id) throw staleLibrary();
        return {library_generation: reply.library_generation, profile_id: reply.profile_id};
      } catch (error) {
        if (attempt || error.code || /context invalidated/i.test(error.message)) throw error;
      }
    }
  }

  function getLibraryContext() {
    if (!acquiringContext) acquiringContext = loadLibraryContext().then(context => {
      libraryContext = Object.freeze(context);
      return libraryContext;
    }, error => {
      acquiringContext = null;
      throw error;
    });
    return acquiringContext;
  }

  async function readSetting(key) {
    if (!["focus", "recall"].includes(key)) throw brokerError("INVALID_PAYLOAD");
    const bound = libraryContext || await getLibraryContext();
    const settingsKey = STORE_KEY + "Settings";
    const stored = await chrome.storage.local.get([STORE_KEY, RECOVERY_KEY, settingsKey]);
    const journal = stored[RECOVERY_KEY];
    const data = stored[STORE_KEY];
    if ((data?.meta?.library_generation && data.meta.library_generation !== bound.library_generation) ||
        (journal?.library_generation && journal.library_generation !== bound.library_generation) ||
        getActiveProfileId(data) !== bound.profile_id) throw staleLibrary();
    const revision = journal?.settings_revisions?.[key] ?? 0;
    if (!Number.isSafeInteger(revision) || revision < 0) throw brokerError("RECOVERY_AMBIGUOUS");
    return { key, value: Boolean(stored[settingsKey]?.[key]), settings_revision: revision,
      library_generation: bound.library_generation };
  }

  async function getData() {
    // The worker's reminder pass does not display cards or send mutations.
    const worker = typeof ServiceWorkerGlobalScope !== "undefined" && globalThis instanceof ServiceWorkerGlobalScope;
    const bound = worker ? null : libraryContext || await getLibraryContext();
    const result = await chrome.storage.local.get(STORE_KEY);
    const raw = result[STORE_KEY];
    const data = normalizeData(raw);
    if (bound) {
      if ((raw?.meta?.library_generation && raw.meta.library_generation !== bound.library_generation) ||
          getActiveProfileId(data) !== bound.profile_id) throw staleLibrary();
      rememberReviewCards(data, collectionRows(raw, "review_tasks"), bound);
    }
    const rawVideoSessions = collectionRows(raw, "video_sessions");
    data.video_sessions.forEach((record, index) => {
      const rawRecord = rawVideoSessions[index];
      if (!isObject(rawRecord) || !isIdlessLegacyVideoSession(rawRecord)) return;
      Object.defineProperty(record, LEGACY_VIDEO_SESSION_LOCATOR, {
        configurable: false,
        enumerable: false,
        writable: false,
        value: {
          fingerprint: legacyVideoSessionFingerprint(rawRecord),
          profile_id: getRecordProfileId(rawRecord)
        }
      });
    });
    return data;
  }

  function getStorageRevision(data) {
    const value = data?.meta?.storage_revision;
    if (value === undefined || value === null || value === "") return 0;
    if (typeof value !== "number" || !Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
      throw brokerError("INVALID_CANDIDATE", "Stored revision metadata is invalid.");
    }
    return value;
  }

  function containsNonFiniteNumber(value, seen = new WeakSet()) {
    if (typeof value === "number") return !Number.isFinite(value);
    if (!value || typeof value !== "object") return false;
    if (seen.has(value)) return false;
    seen.add(value);
    return Object.values(value).some(item => containsNonFiniteNumber(item, seen));
  }

  function validateCommitCandidate(candidate) {
    if (!isObject(candidate)) throw brokerError("INVALID_CANDIDATE", "Main data candidate is invalid.");
    if (!Array.isArray(candidate.profiles)) throw brokerError("INVALID_CANDIDATE", "Profile collection is invalid.");
    for (const collection of COLLECTIONS) {
      if (!Array.isArray(candidate[collection])) {
        throw brokerError("INVALID_CANDIDATE", "Main data collection is invalid.");
      }
    }
    if (candidate.active_profile_id !== getActiveProfileId(candidate)) {
      throw brokerError("INVALID_CANDIDATE", "Active Profile metadata is invalid.");
    }
    getStorageRevision(candidate);
    if (containsNonFiniteNumber(candidate)) {
      throw brokerError("INVALID_CANDIDATE", "Main data contains an invalid number.");
    }
    return true;
  }

  function prepareDataForCommit(data, commitMeta = {}) {
    const normalized = normalizeData(data);
    normalized.daily_stats = buildDailyStats(normalized);
    normalized.meta = {
      ...normalized.meta,
      ...commitMeta,
      updated_at: nowIso()
    };
    return normalized;
  }

  // If the response channel closes twice, consult the same durable proof
  // locally. This path never dispatches a new operation or writes any data.
  async function confirmLostReply(operation, body, id, context) {
    const digest = await backupChecksum([context.library_generation, id, context.profile_id, operation, body]);
    const snapshot = await chrome.storage.local.get([STORE_KEY, RECOVERY_KEY]);
    const data = snapshot[STORE_KEY], journal = snapshot[RECOVERY_KEY];
    if (journal?.library_generation !== context.library_generation ||
        (data?.meta?.library_generation && data.meta.library_generation !== context.library_generation) ||
        getActiveProfileId(data) !== context.profile_id) return;
    const last = data?.meta?.last_mutation_id === id;
    if (last && data.meta.last_request_fingerprint !== digest) return;
    const pending = journal.pending;
    const recent = journal.recent?.find(row => row.mutation_id === id);
    let receipt;
    if (pending?.mutation_id === id) {
      if (!last || pending.target_revision !== data.meta.storage_revision ||
          pending.library_generation !== context.library_generation || pending.profile_id !== context.profile_id) return;
      receipt = pending;
    } else if (recent) {
      if (recent.status !== "verified" || recent.revision > data?.meta?.storage_revision) return;
      receipt = recent;
    } else if (Object.hasOwn(journal.retired_receipts || {}, id)) {
      receipt = journal.retired_receipts[id];
    }
    if (receipt?.fingerprint !== digest || receipt.result == null) return;
    if (operation === "UPDATE_SETTING") return {...await readSetting(body.key), already_committed:true};
    if (data?.meta?.library_generation !== context.library_generation) return;
    return typeof receipt.result === "object" ? {...receipt.result, already_committed:true} : receipt.result;
  }

  async function requestBrokerOperation(operation, payload = {}, options = {}) {
    const mutationId = options.mutationId || createMutationId();
    // Capture actual message JSON before any asynchronous context lookup.
    const body = JSON.parse(JSON.stringify(payload));
    const context = libraryContext || await getLibraryContext();
    if (options.library_generation != null && options.library_generation !== context.library_generation) throw staleLibrary();
    let response;
    let cause;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        response = await chrome.runtime.sendMessage({
          type: MUTATION_MESSAGE_TYPE,
          operation,
          mutation_id: mutationId,
          ...context,
          retry_only: attempt > 0,
          payload: body
        });
        cause = null;
        // Recheck a transient read once using the same ID before asking a person to retry.
        if (attempt === 0 && (!response || response.error?.code === "READBACK_FAILED")) continue;
        break;
      } catch (error) {
        cause = error;
        const message = String(error?.message || error || "");
        if (attempt > 0 || message.includes("Extension context invalidated")) break;
      }
    }
    if (cause || !response || response.error?.code === "READBACK_FAILED") {
      const confirmed = await confirmLostReply(operation, body, mutationId, context).catch(() => undefined);
      if (confirmed !== undefined) return confirmed;
      throw brokerError("UNVERIFIED_RETRY", "Save unconfirmed. Check history before trying again. / 保存未确认，请先核对历史记录。");
    }
    if (response?.ok) return response.result;
    const error = new Error(response?.error?.message || "The requested change could not be saved.");
    error.code = response?.error?.code || "MUTATION_FAILED";
    throw error;
  }

  async function repairIntegrity() {
    return requestBrokerOperation("REPAIR_INTEGRITY", {});
  }

  async function repairMissingD0() {
    return requestBrokerOperation("REPAIR_MISSING_D0", {});
  }

  async function clearTestData() {
    return requestBrokerOperation("CLEAR_TEST_DATA", {});
  }

  async function updateSetting(key, value) {
    return requestBrokerOperation("UPDATE_SETTING", { key, value: Boolean(value) });
  }

  async function listRecords(collection, options = {}) {
    const data = await getData();
    const rows = options.allProfiles === true
      ? data[collection]
      : recordsForProfile(data, collection);
    return queryRows(rows, options);
  }

  async function getWords(options = {}) {
    return listRecords("words", options);
  }

  async function getTodayStats(date = dateKey()) {
    const data = await getData();
    return statsForDate(data, date);
  }

  async function getRecord(collection, id, options = {}) {
    assertCollection(collection);
    const data = await getData();
    const rows = options.allProfiles === true
      ? data[collection]
      : recordsForProfile(data, collection);
    const matches = rows.filter(item => item.id === id);
    if (matches.length > 1) throw brokerError("AMBIGUOUS_TARGET", "The requested record is ambiguous.");
    return matches[0] || null;
  }

  async function updateRecord(collection, id, patch) {
    return requestBrokerOperation("UPDATE_RECORD", { collection, id, patch });
  }

  async function updateLegacyVideoSession(record, patch) {
    const locator = record?.[LEGACY_VIDEO_SESSION_LOCATOR];
    if (!locator) throw brokerError("NOT_FOUND", "The legacy Friends record identity is unavailable.");
    return requestBrokerOperation("UPDATE_LEGACY_VIDEO_SESSION", {
      fingerprint: locator.fingerprint,
      profile_id: locator.profile_id,
      patch
    });
  }

  function friendsDeleteField(view) {
    if (typeof view !== "string" || !Object.prototype.hasOwnProperty.call(FRIENDS_DELETE_FIELDS, view)) {
      throw brokerError("INVALID_PAYLOAD", "Friends deletion view is invalid.");
    }
    return FRIENDS_DELETE_FIELDS[view];
  }

  function validateFriendsDeleteRecord(record, view) {
    const field = friendsDeleteField(view);
    if (!isObject(record)) throw brokerError("INVALID_PAYLOAD", "Friends deletion record is invalid.");
    const rawId = record.id;
    const hasId = rawId !== undefined && rawId !== null && rawId !== "";
    if (hasId) {
      if (
        typeof rawId !== "string" || !rawId.trim() ||
        rawId.length > MAX_FRIENDS_DELETE_ID_LENGTH ||
        /[\u0000-\u001f\u007f]/.test(rawId)
      ) {
        throw brokerError("INVALID_PAYLOAD", "Friends deletion record ID is invalid.");
      }
      return { field, id: rawId };
    }

    const locator = record[LEGACY_VIDEO_SESSION_LOCATOR];
    if (
      !locator || typeof locator.fingerprint !== "string" || !locator.fingerprint ||
      locator.fingerprint.length > MAX_LEGACY_FRIENDS_FINGERPRINT_LENGTH ||
      typeof locator.profile_id !== "string" || !locator.profile_id.trim() ||
      locator.profile_id.length > MAX_FRIENDS_DELETE_ID_LENGTH
    ) {
      throw brokerError("NOT_FOUND", "The legacy Friends record identity is unavailable.");
    }
    return { field, id: "" };
  }

  async function deleteFriendView(record, view) {
    const target = validateFriendsDeleteRecord(record, view);
    if (record[target.field] === true) {
      return {
        id: target.id,
        profile_id: getRecordProfileId(record),
        view,
        already_deleted: true
      };
    }
    const patch = { [target.field]: true };
    return target.id
      ? updateRecord("video_sessions", target.id, patch)
      : updateLegacyVideoSession(record, patch);
  }

  function deleteFriendProgress(record) {
    return deleteFriendView(record, "progress");
  }

  function deleteFriendHistory(record) {
    return deleteFriendView(record, "history");
  }

  async function deleteFriendSession(record) {
    const target = validateFriendsDeleteRecord(record, "history");
    if (isFriendRecordFullyDeleted(record)) {
      return {
        id: target.id,
        profile_id: getRecordProfileId(record),
        view: "session",
        already_deleted: true
      };
    }
    const patch = {
      [FRIENDS_DELETE_FIELDS.progress]: true,
      [FRIENDS_DELETE_FIELDS.history]: true
    };
    return target.id
      ? updateRecord("video_sessions", target.id, patch)
      : updateLegacyVideoSession(record, patch);
  }

  function isFriendProgressDeleted(record) {
    return record?.[FRIENDS_DELETE_FIELDS.progress] === true;
  }

  function isFriendHistoryDeleted(record) {
    return record?.[FRIENDS_DELETE_FIELDS.history] === true;
  }

  function isFriendRecordFullyDeleted(record) {
    return isFriendProgressDeleted(record) && isFriendHistoryDeleted(record);
  }

  async function deleteRecord(collection, id, options = {}) {
    return requestBrokerOperation("DELETE_RECORD", { collection, id, options });
  }

  function createRecordInData(data, collection, payload) {
    assertCollection(collection);
    const suppliedId = payload && Object.prototype.hasOwnProperty.call(payload, "id") ? payload.id : undefined;
    let recordId;
    if (suppliedId !== undefined) {
      if (!isAcceptableNewId(suppliedId) || recordIdExists(data, suppliedId)) {
        throw brokerError("ID_GENERATION_FAILED", "A unique record ID could not be established.");
      }
      recordId = suppliedId;
    } else {
      recordId = collection === "daily_stats"
        ? `stat_${payload?.date || dateKey()}`
        : generateUniqueRecordId(data, MODELS[collection].idPrefix);
      if (recordIdExists(data, recordId)) {
        throw brokerError("ID_GENERATION_FAILED", "A unique record ID could not be established.");
      }
    }
    let ownedPayload = { ...payload, id: recordId };
    if (["words", "reading_sessions", "video_sessions"].includes(collection)) {
      ownedPayload = attachProfileId(ownedPayload, getActiveProfileId(data));
    } else if (collection === "review_tasks") {
      ownedPayload = attachProfileId(ownedPayload, reviewTaskProfileId(
        data,
        ownedPayload.item_id,
        ownedPayload.item_type,
        ownedPayload
      ));
    }
    const record = normalizeRecord(collection, ownedPayload);
    data[collection].push(record);
    return record;
  }

  function recordIdExists(data, id) {
    return COLLECTIONS.some(collection =>
      (Array.isArray(data?.[collection]) ? data[collection] : []).some(record => record?.id === id)
    );
  }

  function isAcceptableNewId(value) {
    return typeof value === "string" && Boolean(value.trim()) &&
      value.length <= 256 && !/[\u0000-\u001f\u007f]/.test(value);
  }

  function generateUniqueRecordId(data, prefix, options = {}) {
    const maxAttempts = Number.isInteger(options.maxAttempts) && options.maxAttempts > 0
      ? Math.min(options.maxAttempts, 32)
      : 8;
    const candidateFactory = typeof options.candidateFactory === "function"
      ? options.candidateFactory
      : () => uid(prefix);
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const candidate = candidateFactory(prefix, attempt);
      if (isAcceptableNewId(candidate) && !recordIdExists(data, candidate)) {
        return candidate;
      }
    }
    throw brokerError("ID_GENERATION_FAILED", "A unique record ID could not be established.");
  }

  function matchingRecordIndexes(data, collection, id, options = {}) {
    assertCollection(collection);
    const profileScoped = PROFILE_COLLECTIONS.includes(collection);
    const intendedProfileId = profileScoped
      ? normalizeProfileId(options.profileId || getActiveProfileId(data))
      : "";
    const indexes = [];
    data[collection].forEach((item, index) => {
      if (item.id !== id) return;
      if (profileScoped && !recordBelongsToProfile(item, intendedProfileId)) return;
      if (options.itemType && item.item_type !== options.itemType) return;
      indexes.push(index);
    });
    return indexes;
  }

  function uniqueRecordIndex(data, collection, id, options = {}) {
    const indexes = matchingRecordIndexes(data, collection, id, options);
    if (indexes.length > 1) throw brokerError("AMBIGUOUS_TARGET", "The requested record is ambiguous.");
    return indexes.length ? indexes[0] : -1;
  }

  function assertUniqueTaskIds(tasks) {
    const seen = new Set();
    for (const task of tasks) {
      const key = `${getRecordProfileId(task)}\u0000${String(task.id)}`;
      if (seen.has(key)) throw brokerError("AMBIGUOUS_TARGET", "Review Task identity is ambiguous.");
      seen.add(key);
    }
  }

  function updateRecordInData(data, collection, id, patch, options = {}) {
    assertCollection(collection);
    const index = uniqueRecordIndex(data, collection, id, options);
    if (index < 0) throw new Error(`${collection}: record not found`);
    const previous = data[collection][index];
    const nextPatch = typeof patch === "function" ? patch(previous) : patch;
    let ownedPayload = { ...previous, ...nextPatch, id, updated_at: nowIso() };
    if (collection === "words" && !options.recapture) applyWordSourceEdit(previous, nextPatch, ownedPayload);
    if (["words", "reading_sessions", "video_sessions"].includes(collection)) {
      ownedPayload = attachProfileId(ownedPayload, getRecordProfileId(previous));
    } else if (collection === "review_tasks") {
      ownedPayload = attachProfileId(ownedPayload, getRecordProfileId(previous));
      ownedPayload.updated_at = nextTaskVersion(previous);
      assertReviewTaskParentAgreement(data, ownedPayload);
    }
    const record = normalizeRecord(collection, ownedPayload, previous);
    data[collection][index] = record;
    // Apply the same D0 rule as repairMissingD0 to this explicit level change
    // only. Never repair unrelated records or create a second review cycle.
    if (collection === "words" && previous.memory_level === "C" && firstReviewStageForItem(record) &&
        !record.archived_at && !data.review_tasks.some(task => task.item_id === id)) {
      createReviewTask(data, id, record.item_type, record.date, firstReviewStageForItem(record));
    }
    // Detached task copies also need a version that changes when the prompt is edited.
    if (collection === "words" && (previous.created_at !== record.created_at || reviewPrompt(previous) !== reviewPrompt(record))) {
      for (const task of data.review_tasks) {
        if (task.item_id === id && !task.reviewed && !task.archived &&
            task.item_type !== "article" && task.item_type !== "episode" &&
            recordBelongsToProfile(task, getRecordProfileId(record))) {
          task.updated_at = nextTaskVersion(task);
        }
      }
    }
    if (collection === "review_tasks" && !record.reviewed && !record.archived) {
      archiveOpenReviewTasksForItem(data, record.item_id, record.item_type, record.id, getRecordProfileId(record));
    }
    return record;
  }

  function updateLegacyVideoSessionInData(rawData, data, payload) {
    const profileId = normalizeProfileId(payload.profile_id);
    if (profileId !== getActiveProfileId(data)) {
      throw brokerError("NOT_FOUND", "The legacy Friends record is not in the active Profile.");
    }

    const rawRows = collectionRows(rawData, "video_sessions");
    const matches = [];
    rawRows.forEach((rawRecord, index) => {
      if (!isObject(rawRecord) || !isIdlessLegacyVideoSession(rawRecord)) return;
      if (getRecordProfileId(rawRecord) !== profileId) return;
      if (legacyVideoSessionFingerprint(rawRecord) === payload.fingerprint) matches.push(index);
    });

    if (matches.length > 1) {
      throw brokerError("AMBIGUOUS_TARGET", "The legacy Friends record identity is ambiguous.");
    }
    if (!matches.length || !data.video_sessions[matches[0]]) {
      throw brokerError("NOT_FOUND", "The legacy Friends record was not found.");
    }

    const index = matches[0];
    const id = generateUniqueRecordId(data, MODELS.video_sessions.idPrefix);
    data.video_sessions[index] = { ...data.video_sessions[index], id };
    return updateRecordInData(data, "video_sessions", id, payload.patch, { profileId });
  }

  function deleteRecordInData(data, collection, id, options = {}) {
    assertCollection(collection);
    const profileScoped = PROFILE_COLLECTIONS.includes(collection);
    const intendedProfileId = normalizeProfileId(options.profileId || getActiveProfileId(data));
    const index = uniqueRecordIndex(data, collection, id, { profileId: intendedProfileId });
    if (index < 0) return false;

    const target = data[collection][index];
    const targetProfileId = profileScoped ? getRecordProfileId(target) : "";
    if (options.cascadeReviewTasks !== false && collection !== "review_tasks") {
      const cascadeTargets = data.review_tasks.filter(task =>
        task.item_id === id && (!targetProfileId || getRecordProfileId(task) === targetProfileId)
      );
      assertUniqueTaskIds(cascadeTargets);
    }
    data[collection].splice(index, 1);
    if (options.cascadeReviewTasks !== false && collection !== "review_tasks") {
      data.review_tasks = data.review_tasks.filter(task =>
        task.item_id !== id || (targetProfileId && getRecordProfileId(task) !== targetProfileId)
      );
    }
    return true;
  }

  function queryRows(rows, options = {}) {
    let result = [...rows];
    if (options.where) result = result.filter(row => matches(row, options.where));
    if (options.sortBy) {
      const direction = options.sortDir === "asc" ? 1 : -1;
      result.sort((a, b) => compareValues(a[options.sortBy], b[options.sortBy]) * direction);
    }
    if (Number.isFinite(options.limit)) result = result.slice(0, Number(options.limit));
    return result;
  }

  function matches(row, matcher) {
    if (typeof matcher === "function") return Boolean(matcher(row));
    return Object.entries(matcher || {}).every(([key, value]) => row[key] === value);
  }

  function defaultMerge(existing, payload) {
    return { ...existing, ...payload };
  }

  function compareValues(a, b) {
    if (a === b) return 0;
    if (a == null) return -1;
    if (b == null) return 1;
    return String(a).localeCompare(String(b));
  }

  function compareReviewTaskPriority(a, b) {
    const aDue = new Date(a.review_due_date).getTime();
    const bDue = new Date(b.review_due_date).getTime();
    const dueDiff = (Number.isFinite(aDue) ? aDue : 0) - (Number.isFinite(bDue) ? bDue : 0);
    if (dueDiff) return dueDiff;
    const aCreated = new Date(a.created_at).getTime();
    const bCreated = new Date(b.created_at).getTime();
    return (Number.isFinite(aCreated) ? aCreated : 0) - (Number.isFinite(bCreated) ? bCreated : 0);
  }

  function archiveReviewTask(task) {
    task.archived = true;
    task.updated_at = nowIso();
  }

  function reviewTaskProfileId(data, itemId, itemType, fallbackTask = {}) {
    const existingProfileId = String(fallbackTask?.profile_id || "").trim();
    if (existingProfileId) {
      const normalizedProfileId = normalizeProfileId(existingProfileId);
      if (findItem(data, itemId, itemType, normalizedProfileId)) return normalizedProfileId;
      if (findItem(data, itemId, itemType)) {
        throw new Error("Review task profile does not match its parent item.");
      }
      throw brokerError("NOT_FOUND", "The Review Task parent was not found.");
    }

    const sourceItem = findItem(data, itemId, itemType);
    if (!sourceItem) throw brokerError("NOT_FOUND", "The Review Task parent was not found.");
    return getRecordProfileId(sourceItem);
  }

  function assertReviewTaskParentAgreement(data, task) {
    const taskProfileId = getRecordProfileId(task);
    const matchingParent = findItem(data, task.item_id, task.item_type, taskProfileId);
    if (matchingParent) return matchingParent;
    if (findItem(data, task.item_id, task.item_type)) {
      throw new Error("Review task profile does not match its parent item.");
    }
    throw brokerError("NOT_FOUND", "The Review Task parent was not found.");
  }

  function createReviewTask(data, itemId, itemType, createdDate, stageId, fallbackTask = {}) {
    const stage = STAGES.find(item => item.id === stageId) || STAGES[0];
    const profileId = reviewTaskProfileId(data, itemId, itemType, fallbackTask);
    const activeTasks = data.review_tasks
      .filter(task =>
        task.item_id === itemId &&
        task.item_type === itemType &&
        getRecordProfileId(task) === profileId &&
        !task.reviewed &&
        !task.archived
      )
      .sort(compareReviewTaskPriority);
    assertUniqueTaskIds(activeTasks);
    if (activeTasks.length) {
      const keep = activeTasks[0];
      activeTasks.slice(1).forEach(task => archiveReviewTask(task));
      return keep;
    }
    const root = stage.id === "D0";
    if (!root && (!fallbackTask.cycle_id || fallbackTask.cycle_anchor !== createdDate)) unknownReviewChain();
    const task = createRecordInData(data, "review_tasks", {
      item_id: itemId,
      item_type: itemType,
      created_date: createdDate,
      review_due_date: scheduleDate(createdDate, stage),
      review_stage: stage.id,
      reviewed: false,
      reviewed_at: "",
      archived: false,
      profile_id: profileId
    });
    return Object.assign(task, {
      cycle_id: root ? task.id : fallbackTask.cycle_id,
      cycle_anchor: createdDate,
      predecessor_task_id: root ? null : fallbackTask.id
    });
  }

  function archiveOpenReviewTasksForItem(data, itemId, itemType, exceptId = "", profileId = "") {
    const matchingTasks = data.review_tasks.filter(task =>
      task.id !== exceptId &&
      task.item_id === itemId &&
      task.item_type === itemType &&
      (!profileId || getRecordProfileId(task) === profileId) &&
      !task.reviewed &&
      !task.archived
    );
    assertUniqueTaskIds(matchingTasks);
    matchingTasks.forEach(task => {
      if (
        !task.reviewed && !task.archived
      ) {
        archiveReviewTask(task);
      }
    });
  }

  // A task is a scheduling record. Never use an older task snapshot to fill
  // fields the user may have explicitly removed from the owning word.
  function cardSource(item) {
    return {
      sentence: normalizeText(item?.original_sentence || item?.source_sentence || item?.sentence || item?.context),
      title: cleanSourceTitle(item?.source_title || item?.article_title || item?.title),
      url: normalizeText(item?.source_url || item?.article_url || item?.url)
    };
  }

  function applyWordSourceEdit(previous, patch, next) {
    const source = cardSource(previous);
    const sentence = patch.original_sentence ?? patch.sentence;
    // A note-only edit can submit the same sentence. Keep any longer context.
    if (sentence != null && normalizeText(sentence) !== source.sentence) {
      next.original_sentence = next.sentence = next.context = normalizeText(sentence);
      if (hasOwn(previous, "source_sentence")) next.source_sentence = next.original_sentence;
    }
    for (const [field, value, aliases] of [
      ["source_title", source.title, ["article_title", "title"]],
      ["source_url", source.url, ["article_url", "url"]]
    ]) {
      if (!hasOwn(patch, field) || next[field] === value) continue;
      for (const alias of aliases) {
        if (hasOwn(previous, alias)) next[alias] = next[field];
      }
    }
  }

  // Preserve due order and real history. Displayed text, including a source
  // sentence or URL, is editable and never identifies a scheduled card.
  function distinctReviewTasks(tasks) {
    const ids = new Set(), openParents = new Set();
    return (Array.isArray(tasks) ? tasks : []).filter(task => {
      if (!task?.id) return false;
      const profile = getRecordProfileId(task);
      const id = JSON.stringify([profile, task.id]);
      if (ids.has(id)) return false;
      ids.add(id);
      if (!task.reviewed && !task.archived && task.item_id) {
        const parent = JSON.stringify([profile, task.item_id]);
        if (openParents.has(parent)) return false;
        openParents.add(parent);
      }
      return true;
    });
  }

  function wordDuplicateKey(item = {}) {
    const source = cardSource(item);
    return {
      expression: normalizeWord(item.expression || item.word || item.text),
      sentence: normalizeSentenceKey(source.sentence),
      sourceUrl: source.url,
      titleOnly: source.url ? "" : source.title
    };
  }

  function findDuplicateWord(data, key) {
    const exact = [], missingSentence = [];
    const profile = getActiveProfileId(data);
    for (const item of data.words) {
      if (!recordBelongsToProfile(item, profile)) continue;
      const existing = wordDuplicateKey(item);
      if (!key.expression || existing.expression !== key.expression ||
          existing.sourceUrl !== key.sourceUrl || existing.titleOnly !== key.titleOnly) continue;
      if (existing.sentence === key.sentence) exact.push(item);
      else if (!key.sentence || !existing.sentence) missingSentence.push(item);
    }
    // Preserve the existing unique missing-sentence match. Never silently
    // choose between separately edited cards that now look identical.
    const matches = exact.length ? exact : missingSentence;
    if (matches.length > 1) throw brokerError("AMBIGUOUS_TARGET", "Multiple cards match this source.");
    return matches[0];
  }

  function archiveItemIfComplete(data, itemId, itemType, profileId = "") {
    const target = findItem(data, itemId, itemType, profileId);
    if (target) {
      target.review_status = "archived";
      target.archived_at = nowIso();
      target.updated_at = nowIso();
    }
  }

  function saveWordInData(data, payload) {
      const date = payload.date || dateKey();
      const rawWord = normalizeText(payload.word || payload.text || "");
      if (!rawWord) throw new Error("No word or phrase to save.");
      const duplicateKey = wordDuplicateKey({ ...payload, word: rawWord });
      const duplicate = findDuplicateWord(data, duplicateKey);
      if (duplicate) {
        // A new encounter overwrites last_seen_at and can turn a unique
        // legacy date into an ambiguous one. Preserve only proven Again
        // roots in this same user-initiated transaction, never on read.
        const history = data.review_tasks.filter(t => t.item_id === duplicate.id);
        if (history.length > 1 && history.some(t => t.review_stage === "D1" && !hasOwn(t, "cycle_id"))) {
          const roots = [];
          checkBackupReviews({words:[duplicate], review_tasks:history}, unknownReviewChain, roots);
          for (const row of roots) Object.assign(row, {
            cycle_id: row.id, cycle_anchor: row.created_date, predecessor_task_id: null
          });
        }
        const previousSource = cardSource(duplicate);
        const mergedSourceUrl = betterSourceUrl(previousSource.url, payload.source_url);
        const item = updateRecordInData(data, "words", duplicate.id, {
          count: (duplicate.count || 1) + 1,
          expression: payload.expression || duplicate.expression || rawWord,
          sentence: duplicate.sentence || payload.sentence || "",
          context: duplicate.context || payload.context || "",
          source_title: betterSourceTitle(previousSource.title, payload.source_title, mergedSourceUrl),
          source_url: mergedSourceUrl,
          memory_level: payload.memory_level || duplicate.memory_level,
          meaning: payload.meaning || duplicate.meaning || "",
          use_case: payload.use_case || duplicate.use_case || "",
          hint: payload.hint || duplicate.hint || "",
          original_sentence: previousSource.sentence || payload.original_sentence || payload.sentence || "",
          my_sentence: payload.my_sentence || duplicate.my_sentence || "",
          note: payload.note || duplicate.note || "",
          daily_exposures: incrementDailyExposureMap(duplicate.daily_exposures, date),
          last_seen_date: date,
          last_seen_at: nowIso(),
          plugin_version: payload.plugin_version || duplicate.plugin_version || PLUGIN_VERSION
        }, { recapture: true });
        const firstStage = firstReviewStageForItem(item);
        const hasOpenTask = data.review_tasks.some(task =>
          task.item_id === item.id &&
          recordBelongsToProfile(task, getRecordProfileId(item)) &&
          !task.reviewed &&
          !task.archived
        );
        if (firstStage && !hasOpenTask) createReviewTask(data, item.id, item.item_type, date, firstStage);
        log("duplicate save blocked", { id: item.id });
        return { item, duplicate: true };
      }

      const item = createRecordInData(data, "words", {
        date,
        word: rawWord,
        expression: payload.expression || rawWord,
        item_type: payload.item_type || (wordCount(rawWord) > 1 ? "expression" : "word"),
        memory_level: payload.memory_level || "B",
        meaning: payload.meaning || "",
        use_case: payload.use_case || "",
        hint: payload.hint || "",
        original_sentence: payload.original_sentence || payload.sentence || "",
        my_sentence: payload.my_sentence || "",
        sentence: payload.sentence || "",
        context: payload.context || "",
        source_title: payload.source_title || "",
        source_url: payload.source_url || "",
        note: payload.note || "",
        daily_exposures: incrementDailyExposureMap({}, date),
        last_seen_date: date,
        last_seen_at: nowIso(),
        plugin_version: payload.plugin_version || PLUGIN_VERSION
      });
      const firstStage = firstReviewStageForItem(item);
      if (firstStage) createReviewTask(data, item.id, item.item_type, date, firstStage);
      log("card saved", { id: item.id, expression: item.normalized_word, review_stage: firstStage || "none" });
      return { item, duplicate: false };
  }

  async function saveWord(payload) {
    return requestBrokerOperation("SAVE_WORD", payload);
  }

  async function updateWordNote(id, note) {
    return requestBrokerOperation("UPDATE_WORD_NOTE", { id, note: note || "" });
  }

  async function deleteWord(id) {
    return requestBrokerOperation("DELETE_WORD", { id });
  }

  function rebaseManualReadingProgress(data, record) {
    if (record.progress_percent_source !== "manual") return;
    const end = normalizeProgressPercent(record.progress_percent);
    if (end === null) return;

    // A tab may have computed these fields before a different tab committed.
    // The serialized worker owns the watermark across dates and reading rounds.
    const key = readingArticleKey(record);
    let previous = 0;
    if (key) {
      for (const row of recordsForProfile(data, "reading_sessions")) {
        if (row.archived_at || readingArticleKey(row) !== key) continue;
        previous = Math.max(previous, normalizeProgressPercent(row.progress_max_percent) ?? 0,
          normalizeProgressPercent(row.progress_percent) ?? 0, normalizeProgressPercent(row.last_position_percent) ?? 0);
      }
    }
    const start = Math.min(end, previous);
    const total = nonNegativeNumber(record.total_words || record.article_total_words || record.word_count);
    const words = Math.round(total * (end - start) / 100);
    Object.assign(record, {
      start_percent: start, end_percent: end, progress_max_percent: Math.max(previous, end), last_position_percent: end,
      exposure_start_percent: start, exposure_end_percent: end,
      new_progress_words: words, words_read_estimated: words, exposure_words_estimated: words
    });
  }

  function saveReadingSessionInData(data, payload) {
      const date = payload.date || dateKey();
      const record = { ...payload, date, reading_round: normalizeReadingRound(payload.reading_round || "") };
      rebaseManualReadingProgress(data, record);
      const wordCountValue = nonNegativeNumber(firstFiniteNumber(record.exposure_words, record.word_count) ?? 0);
      const readingTime = durationMinutesFromRecord(record, {}, Math.max(1, Math.round(wordCountValue / 180)));
      const newProgressWords = firstFiniteNumber(record.new_progress_words, record.words_read_estimated) ?? 0;
      const item = createRecordInData(data, "reading_sessions", {
        ...record,
        word_count: wordCountValue,
        exposure_words: wordCountValue,
        new_progress_words: nonNegativeNumber(newProgressWords),
        reading_time: readingTime
      });
      return { item, updated: false };
  }

  async function saveReadingSession(payload) {
    return requestBrokerOperation("SAVE_READING_SESSION", payload);
  }

  function saveVideoSessionInData(data, payload) {
      const date = payload.date || dateKey();
      const item = createRecordInData(data, "video_sessions", {
        ...payload,
        date,
        round: payload.round ?? 1,
        mode: payload.mode ?? "CN_SUB"
      });
      return item;
  }

  async function saveVideoSession(payload) {
    return requestBrokerOperation("SAVE_VIDEO_SESSION", payload);
  }

  function completeReviewTaskInData(data, taskId) {
      const taskIndex = uniqueRecordIndex(data, "review_tasks", taskId, {
        profileId: getActiveProfileId(data)
      });
      const task = taskIndex >= 0 ? data.review_tasks[taskIndex] : null;
      if (!task) throw new Error("Review task not found.");
      const taskProfileId = getRecordProfileId(task);
      const item = assertReviewTaskParentAgreement(data, task);
      updateRecordInData(data, "review_tasks", task.id, {
        reviewed: true,
        // Keep the decision on the graded row. Both memory_level and
        // archived_at on the parent describe only its latest state.
        graded_memory_level: item.memory_level,
        reviewed_at: nowIso(),
        archived: true
      }, { profileId: taskProfileId });
      archiveOpenReviewTasksForItem(
        data,
        task.item_id,
        task.item_type,
        task.id,
        taskProfileId
      );

      const nextStageId = nextReviewStageForItem(item, task.review_stage);
      const nextStage = STAGES.find(stage => stage.id === nextStageId);
      if (nextStage) {
        createReviewTask(data, task.item_id, task.item_type, task.created_date, nextStage.id, task);
        if (item) {
          item.review_status = "reviewing";
          item.review_schedule = item.review_schedule || { completed_stages: [] };
          item.review_schedule.current_stage = nextStage.id;
          item.review_schedule.completed_stages = Array.from(new Set([...(item.review_schedule.completed_stages || []), task.review_stage]));
          item.updated_at = nowIso();
        }
      } else {
        archiveItemIfComplete(data, task.item_id, task.item_type, taskProfileId);
      }
      return task;
  }

  // Bind the normalized card the reader actually saw. The transient snapshot
  // stays outside the task. Unrelated library edits do not change the card.
  const reviewCards = new WeakMap();
  const promptFields = [
    "item_type", "word", "expression", "normalized_word", "memory_level", "hint",
    "translation", "meaning", "use_case", "english_definition", "definition", "note",
    "original_sentence", "source_sentence", "sentence", "context", "my_sentence",
    "source_title", "source_url", "article_title", "article_url", "title", "url",
    "episode_title", "show_name", "exposure_count", "encounter_count", "encounters",
    "count", "date", "review_status", "archived_at"
  ];

  function reviewPrompt(item) {
    return JSON.stringify([...promptFields.map(field => item[field]),
      item.review_schedule?.current_stage, item.review_schedule?.completed_stages]);
  }

  function reviewIdentity(task, raw) {
    // Missing legacy timestamps are synthesized on each read. Compare only
    // persisted versions and include legacy details stored directly on tasks.
    return JSON.stringify([task.id, getRecordProfileId(task), task.item_id, task.item_type,
      task.created_date, task.review_stage, task.review_due_date, task.stage,
      task.reviewed, task.archived, raw?.updated_at, reviewPrompt(task),
      task.cycle_id, task.cycle_anchor, task.predecessor_task_id]);
  }

  function nextTaskVersion(task) {
    // Two edits, or a pair of Hard grades, can share the same clock tick.
    return new Date(Math.max(Date.now(), (Date.parse(task.updated_at) || 0) + 1)).toISOString();
  }

  function rememberReviewCards(data, rawTasks, bound) {
    const words = new Map(recordsForProfile(data, "words").map(item => [item.id, item]));
    const profile = getActiveProfileId(data);
    data.review_tasks.forEach((task, index) => {
      if (task.archived || task.reviewed || !recordBelongsToProfile(task, profile)) return;
      if (task.item_type === "article" || task.item_type === "episode") return;
      const item = words.get(task.item_id);
      if (item) reviewCards.set(task, { ...bound, task: reviewIdentity(task, rawTasks[index]), prompt: reviewPrompt(item) });
    });
  }

  function staleReview() {
    return brokerError("STALE_REVIEW", "Review changed. Check the current card. / 卡片已变化，请重新核对。");
  }

  async function reviewSnapshot(taskId, shown) {
    // An untracked detached copy cannot prove which library displayed it.
    // Only the ID-only API intentionally resolves a fresh card.
    const task = shown || await getRecord("review_tasks", taskId);
    const expected = reviewCards.get(task);
    if (!expected || task.id !== taskId || expected.library_generation !== libraryContext?.library_generation) {
      throw staleReview();
    }
    return expected;
  }

  async function completeReviewTask(taskId, shown) {
    const expected = await reviewSnapshot(taskId, shown);
    return requestBrokerOperation("COMPLETE_REVIEW_TASK", { taskId, expected });
  }

  async function markReviewTaskHard(taskId, shown) {
    const expected = await reviewSnapshot(taskId, shown);
    const tomorrow = STAGES.find(stage => stage.id === "D1") || STAGES[0];
    return requestBrokerOperation("UPDATE_RECORD", { collection: "review_tasks", id: taskId, expected, patch: {
      review_due_date: scheduleDate(dateKey(), tomorrow),
      reviewed: false,
      reviewed_at: "",
      archived: false
    } });
  }

  async function markReviewTaskAgain(taskId, shown) {
    const expected = await reviewSnapshot(taskId, shown);
    const tomorrow = STAGES.find(stage => stage.id === "D1") || STAGES[0];
    return requestBrokerOperation("UPDATE_RECORD", { collection: "review_tasks", id: taskId, expected, patch: {
      review_stage: "D1",
      review_due_date: scheduleDate(dateKey(), tomorrow),
      reviewed: false,
      reviewed_at: "",
      archived: false
    } });
  }

  function findItem(data, itemId, itemType, profileId = "") {
    const rows = itemType === "article"
      ? data.reading_sessions
      : itemType === "episode"
        ? data.video_sessions
        : data.words;
    const matches = rows.filter(item =>
      item.id === itemId && (!profileId || recordBelongsToProfile(item, profileId))
    );
    if (matches.length > 1) throw brokerError("AMBIGUOUS_TARGET", "The requested parent item is ambiguous.");
    return matches[0] || null;
  }

  function wordExposureCountForDate(item, date) {
    const map = normalizeDailyExposureMap(item.daily_exposures);
    if (map[date]) return nonNegativeNumber(map[date]);
    return item.date === date ? Math.max(1, finiteNumber(item.count, 1)) : 0;
  }

  function estimateDailyUniqueReadingWords(sessions) {
    const groups = new Map();
    const fallbackWordsBySource = new Map();
    sessions.forEach(item => {
      const key = readingSourceIdentity(item);
      if (!key) return;
      const total = nonNegativeNumber(item.total_words || item.article_total_words || item.word_count || 0);
      const interval = readingInterval(item);
      if (interval && total) {
        if (!groups.has(key)) groups.set(key, { total, intervals: [] });
        const group = groups.get(key);
        group.total = Math.max(group.total, total);
        group.intervals.push(interval);
        return;
      }
      fallbackWordsBySource.set(key, Math.max(
        nonNegativeNumber(fallbackWordsBySource.get(key)),
        total || nonNegativeNumber(item.exposure_words || item.word_count || 0)
      ));
    });

    const intervalWords = Array.from(groups.values()).reduce((sum, group) => {
      const coverage = mergedIntervalLength(group.intervals);
      return sum + Math.round(group.total * coverage / 100);
    }, 0);
    const intervalKeys = new Set(groups.keys());
    const fallbackWords = Array.from(fallbackWordsBySource.entries())
      .filter(([key]) => !intervalKeys.has(key))
      .reduce((sum, [, words]) => sum + nonNegativeNumber(words), 0);
    return intervalWords + fallbackWords;
  }

  function readingSourceIdentity(item) {
    const key = readingArticleKey(item);
    if (key) return key;
    if (item.article_total_words_source === "manual" || item.progress_percent_source === "manual") {
      return item.id ? "session:" + item.id : "";
    }
    return normalizeText(item.episode_id || item.source_title || item.id || "").toLowerCase();
  }

  function readingInterval(item) {
    const start = normalizeProgressPercent(item.exposure_start_percent ?? item.start_percent);
    const end = normalizeProgressPercent(item.exposure_end_percent ?? item.end_percent ?? item.progress_percent);
    if (start === null || end === null) return null;
    return {
      start: Math.min(start, end),
      end: Math.max(start, end)
    };
  }

  function mergedIntervalLength(intervals) {
    const sorted = intervals
      .filter(item => item && item.end > item.start)
      .sort((a, b) => a.start - b.start);
    let total = 0;
    let current = null;
    sorted.forEach(interval => {
      if (!current) {
        current = { ...interval };
        return;
      }
      if (interval.start <= current.end) {
        current.end = Math.max(current.end, interval.end);
        return;
      }
      total += current.end - current.start;
      current = { ...interval };
    });
    if (current) total += current.end - current.start;
    return Math.min(100, Math.max(0, total));
  }

  function statsForDate(data, date = dateKey()) {
    return statsForNormalizedDate(normalizeData(data), date);
  }

  function statsForNormalizedDate(normalized, date) {
    const words = recordsForProfile(normalized, "words");
    const readingSessions = recordsForProfile(normalized, "reading_sessions");
    const videoSessions = recordsForProfile(normalized, "video_sessions");
    const visibleVideoSessions = videoSessions.filter(item => !isFriendRecordFullyDeleted(item));
    const reviewTasks = recordsForProfile(normalized, "review_tasks");
    const start = new Date(`${date}T00:00:00`).getTime();
    const end = new Date(`${date}T23:59:59`).getTime();
    const todayWords = words.filter(item => item.date === date);
    const reviewedToday = reviewTasks.filter(task => {
      if (!isLearningReviewTask(task)) return false;
      if (!task.reviewed_at) return false;
      const time = new Date(task.reviewed_at).getTime();
      return time >= start && time <= end;
    });
    const dueToday = reviewTasks.filter(task => {
      if (!isLearningReviewTask(task)) return false;
      if (task.reviewed || task.archived) return false;
      const due = new Date(task.review_due_date).getTime();
      return due <= end;
    });
    const todayReadingSessions = readingSessions.filter(item =>
      !item.archived_at && (item.date === date || item.date_key === date)
    );
    const exposureWordsToday = todayReadingSessions
      .reduce((sum, item) => sum + nonNegativeNumber(item.exposure_words || item.word_count || 0), 0);
    const dailyUniqueReadingWords = estimateDailyUniqueReadingWords(todayReadingSessions);
    const readingArticleCount = new Set(todayReadingSessions.map(readingSourceIdentity).filter(Boolean)).size;
    const wordExposuresToday = words.reduce((sum, item) => sum + wordExposureCountForDate(item, date), 0);
    const uniqueWordsToday = new Set(words
      .filter(item => wordExposureCountForDate(item, date) > 0)
      .map(item => item.normalized_word || normalizeWord(item.word || item.expression || ""))
      .filter(Boolean)).size;
    return normalizeRecord("daily_stats", {
      date,
      reading_words: exposureWordsToday,
      exposure_words_today: exposureWordsToday,
      daily_exposure_words: exposureWordsToday,
      daily_unique_reading_words: dailyUniqueReadingWords,
      daily_unique_words: uniqueWordsToday,
      unique_words_today: uniqueWordsToday,
      word_exposures_today: wordExposuresToday,
      reading_session_count: todayReadingSessions.length,
      reading_article_count: readingArticleCount,
      marked_words: todayWords.filter(item => item.item_type === "word").length,
      expressions: todayWords.filter(item => item.item_type === "expression").length,
      friends_rounds: visibleVideoSessions.filter(item => item.date === date).length,
      due_reviews: dueToday.length,
      reviewed_today: reviewedToday.length
    });
  }

  function friendsMinutesForDate(data, date = dateKey(), profileId = getActiveProfileId(data)) {
    const normalized = normalizeData(data);
    const targetDate = normalizeText(date);
    return recordsForProfile(normalized, "video_sessions", profileId)
      .filter(item => !isFriendRecordFullyDeleted(item) && normalizeText(item.date) === targetDate)
      .reduce((sum, item) => sum + nonNegativeNumber(item.duration_minutes), 0);
  }

  function buildDailyStats(raw) {
    const data = normalizeData(raw);
    const words = recordsForProfile(data, "words");
    const readingSessions = recordsForProfile(data, "reading_sessions");
    const videoSessions = recordsForProfile(data, "video_sessions");
    const reviewTasks = recordsForProfile(data, "review_tasks");
    const existingByDate = new Map();
    const dates = new Set();
    (Array.isArray(data.daily_stats) ? data.daily_stats : []).forEach(item => {
      if (!item?.date) return;
      if (existingByDate.has(item.date)) {
        throw brokerError("AMBIGUOUS_TARGET", "Daily statistics contain an ambiguous date identity.");
      }
      dates.add(item.date);
      existingByDate.set(item.date, item);
    });
    words.forEach(item => dates.add(item.date));
    readingSessions.forEach(item => dates.add(item.date));
    videoSessions.forEach(item => dates.add(item.date));
    reviewTasks.forEach(task => {
      if (task.reviewed_at) dates.add(dateKey(new Date(task.reviewed_at).getTime()));
      if (task.review_due_date) dates.add(dateKey(new Date(task.review_due_date).getTime()));
    });
    return Array.from(dates)
      .filter(Boolean)
      .sort()
      .map(date => {
        const existing = existingByDate.get(date);
        const payload = {
          ...(existing || {}),
          ...statsForNormalizedDate(data, date)
        };
        if (existing) {
          if (Object.prototype.hasOwnProperty.call(existing, "id")) payload.id = existing.id;
          else delete payload.id;
        }
        return normalizeRecord("daily_stats", payload, {}, {
          preservePhysicalId: Boolean(existing)
        });
      });
  }

  const DIAGNOSTIC_FORMAT_VERSION = 1;
  const MAX_DIAGNOSTIC_ID_LENGTH = 256;
  const DIAGNOSTIC_COLLECTIONS = ["profiles", ...COLLECTIONS];
  const KNOWN_NUMERIC_FIELDS = {
    words: ["count"],
    reading_sessions: [
      "word_count", "exposure_words", "new_progress_words", "reading_time",
      "auto_duration_ms", "manual_duration_ms", "effective_duration_ms", "active_duration_ms",
      "progress_percent", "start_percent", "end_percent", "progress_max_percent",
      "last_position_percent", "words_read_estimated", "exposure_start_percent",
      "exposure_end_percent", "exposure_words_estimated", "season", "episode"
    ],
    video_sessions: ["season", "episode", "round", "duration_minutes"],
    daily_stats: [
      "reading_words", "exposure_words_today", "daily_exposure_words",
      "daily_unique_reading_words", "daily_unique_words", "unique_words_today",
      "word_exposures_today", "reading_session_count", "reading_article_count",
      "marked_words", "expressions", "friends_rounds", "due_reviews", "reviewed_today"
    ]
  };

  function diagnosticRows(rawData, collection) {
    if (collection === "profiles") {
      const profiles = rawData?.profiles;
      if (Array.isArray(profiles)) return profiles;
      if (profiles && typeof profiles === "object") return Object.values(profiles);
      return [];
    }
    return collectionRows(rawData, collection);
  }

  function opaqueRecordRef(value) {
    const text = `${typeof value}:${String(value)}`;
    let hash = 0x811c9dc5;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193);
    }
    return `id_${(hash >>> 0).toString(16).padStart(8, "0")}`;
  }

  function safeDiagnosticProfileId(value) {
    const text = String(value || "").trim() || DEFAULT_PROFILE_ID;
    return /^[A-Za-z0-9._:-]{1,128}$/.test(text) ? text : `profile_${opaqueRecordRef(text).slice(3)}`;
  }

  function rawRecordProfileId(record, collection) {
    if (!PROFILE_COLLECTIONS.includes(collection)) return DEFAULT_PROFILE_ID;
    return normalizeProfileId(record?.profile_id);
  }

  function diagnosticIssueCollector() {
    const descriptors = [];
    const byCode = {};
    const byCollection = {};
    let total = 0;
    return {
      add(code, collection, details = {}) {
        total += 1;
        byCode[code] = (byCode[code] || 0) + 1;
        byCollection[collection] = (byCollection[collection] || 0) + 1;
        if (descriptors.length < 256) {
          descriptors.push({
            code,
            collection,
            count: 1,
            ...(details.recordRef ? { record_ref: details.recordRef } : {}),
            ...(details.profileId ? { profile_id: safeDiagnosticProfileId(details.profileId) } : {}),
            ...(details.relationship ? { relationship: details.relationship } : {})
          });
        }
      },
      result() {
        return { total, by_code: byCode, by_collection: byCollection, descriptors };
      }
    };
  }

  function buildIntegrityDiagnostics(rawData, rawRecovery = {}, options = {}) {
    const source = rawData && typeof rawData === "object" ? rawData : {};
    const recovery = rawRecovery && typeof rawRecovery === "object" ? rawRecovery : {};
    const issues = diagnosticIssueCollector();
    const occurrencesById = new Map();
    const rowsByCollection = {};

    for (const collection of DIAGNOSTIC_COLLECTIONS) {
      const rows = diagnosticRows(source, collection);
      rowsByCollection[collection] = rows;
      rows.forEach(record => {
        const hasId = Boolean(record && Object.prototype.hasOwnProperty.call(record, "id"));
        const id = hasId ? record.id : undefined;
        const recordRef = opaqueRecordRef(id);
        const profileId = collection === "profiles"
          ? normalizeProfileId(id)
          : rawRecordProfileId(record, collection);
        if (!hasId || id === undefined || id === null) {
          issues.add("MISSING_ID", collection, { recordRef, profileId });
        } else if (typeof id !== "string") {
          issues.add("NON_STRING_ID", collection, { recordRef, profileId });
        } else {
          if (!id.trim()) issues.add("EMPTY_ID", collection, { recordRef, profileId });
          if (/[\u0000-\u001f\u007f]/.test(id)) issues.add("CONTROL_CHARACTER_ID", collection, { recordRef, profileId });
          if (id.length > MAX_DIAGNOSTIC_ID_LENGTH) issues.add("OVERLONG_ID", collection, { recordRef, profileId });
          const occurrence = { collection, record, id, profileId, recordRef };
          if (!occurrencesById.has(id)) occurrencesById.set(id, []);
          occurrencesById.get(id).push(occurrence);
        }

        for (const field of KNOWN_NUMERIC_FIELDS[collection] || []) {
          if (!Object.prototype.hasOwnProperty.call(record || {}, field)) continue;
          const value = record[field];
          if (value === "" || value === null || value === undefined) continue;
          const numeric = Number(value);
          if (!Number.isFinite(numeric) || numeric < 0) {
            issues.add("INVALID_NUMERIC_FIELD", collection, {
              recordRef,
              profileId,
              relationship: `field:${field}`
            });
          }
        }
      });
    }

    for (const occurrences of occurrencesById.values()) {
      const byCollectionProfile = new Map();
      occurrences.forEach(item => {
        const key = `${item.collection}\u0000${item.profileId}`;
        if (!byCollectionProfile.has(key)) byCollectionProfile.set(key, []);
        byCollectionProfile.get(key).push(item);
      });
      for (const group of byCollectionProfile.values()) {
        if (group.length > 1) {
          const first = group[0];
          issues.add("DUPLICATE_ID_SAME_COLLECTION_PROFILE", first.collection, {
            recordRef: first.recordRef,
            profileId: first.profileId,
            relationship: `physical_count:${group.length}`
          });
        }
      }
      const profiles = new Set(occurrences.map(item => item.profileId));
      const collections = new Set(occurrences.map(item => item.collection));
      if (profiles.size > 1) {
        const first = occurrences[0];
        issues.add("DUPLICATE_ID_ACROSS_PROFILES", first.collection, {
          recordRef: first.recordRef,
          relationship: `profile_count:${profiles.size}`
        });
      }
      if (collections.size > 1) {
        const first = occurrences[0];
        issues.add("DUPLICATE_ID_ACROSS_COLLECTIONS", first.collection, {
          recordRef: first.recordRef,
          relationship: `collection_count:${collections.size}`
        });
      }
      const reviewTasks = occurrences.filter(item => item.collection === "review_tasks");
      if (reviewTasks.length > 1) {
        issues.add("DUPLICATE_REVIEW_TASK_ID", "review_tasks", {
          recordRef: reviewTasks[0].recordRef,
          relationship: `physical_count:${reviewTasks.length}`
        });
      }
    }

    const parentCollection = itemType => itemType === "article"
      ? "reading_sessions"
      : itemType === "episode"
        ? "video_sessions"
        : "words";
    for (const task of rowsByCollection.review_tasks) {
      const taskRef = opaqueRecordRef(task?.id);
      const taskProfileId = rawRecordProfileId(task, "review_tasks");
      const collection = parentCollection(task?.item_type);
      const parents = rowsByCollection[collection].filter(item => item?.id === task?.item_id);
      const matchingParents = parents.filter(item => rawRecordProfileId(item, collection) === taskProfileId);
      if (matchingParents.length > 1) {
        issues.add("AMBIGUOUS_PARENT", "review_tasks", {
          recordRef: taskRef,
          profileId: taskProfileId,
          relationship: `parent:${collection}`
        });
      } else if (!matchingParents.length && parents.length) {
        issues.add("TASK_PARENT_PROFILE_MISMATCH", "review_tasks", {
          recordRef: taskRef,
          profileId: taskProfileId,
          relationship: `parent:${collection}`
        });
      } else if (!parents.length) {
        issues.add("ORPHAN_REVIEW_TASK", "review_tasks", {
          recordRef: taskRef,
          profileId: taskProfileId,
          relationship: `parent:${collection}`
        });
      }
    }

    const validProfileIds = new Set(rowsByCollection.profiles
      .map(profile => typeof profile?.id === "string" ? profile.id.trim() : "")
      .filter(Boolean));
    validProfileIds.add(DEFAULT_PROFILE_ID);
    if (Object.prototype.hasOwnProperty.call(source, "active_profile_id")) {
      const active = source.active_profile_id;
      if (typeof active !== "string" || !active.trim() || !validProfileIds.has(active.trim())) {
        issues.add("INVALID_ACTIVE_PROFILE_ID", "profiles", { relationship: "active_profile" });
      }
    }

    const revisionValue = source.meta?.storage_revision;
    const revision = revisionValue === undefined || revisionValue === null || revisionValue === ""
      ? 0
      : revisionValue;
    if (!Number.isInteger(revision) || revision < 0 || !Number.isFinite(revision)) {
      issues.add("INVALID_NUMERIC_FIELD", "meta", { relationship: "field:storage_revision" });
    }
    if (options.storageBytesAvailable === false) {
      issues.add("STORAGE_SIZE_UNAVAILABLE", "storage", { relationship: "getBytesInUse" });
    }

    const issueResult = issues.result();
    const blockedCodes = new Set([
      "DUPLICATE_ID_SAME_COLLECTION_PROFILE",
      "AMBIGUOUS_PARENT"
    ]);
    const recoveryState = ["idle", "pending", "failed", "ambiguous"].includes(recovery.state)
      ? recovery.state
      : "idle";
    const blocked = recoveryState === "ambiguous" ||
      Object.keys(issueResult.by_code).some(code => blockedCodes.has(code));
    const warning = issueResult.total > 0 || recoveryState !== "idle" || Boolean(recovery.pending);
    const activeProfileId = getActiveProfileId(source);

    return {
      format_version: DIAGNOSTIC_FORMAT_VERSION,
      generated_at: nowIso(),
      plugin_version: PLUGIN_VERSION,
      internal_data_version: CURRENT_VERSION,
      export_format_version: EXPORT_FORMAT_VERSION,
      active_profile_id: safeDiagnosticProfileId(activeProfileId),
      storage_revision: Number.isInteger(revision) && revision >= 0 ? revision : 0,
      recovery_state: recoveryState,
      recovery_pending: Boolean(recovery.pending),
      recent_verified_count: Array.isArray(recovery.recent)
        ? recovery.recent.filter(item => item?.status === "verified").length
        : 0,
      storage_bytes_in_use: Number.isFinite(options.storageBytes) && options.storageBytes >= 0
        ? Math.floor(options.storageBytes)
        : 0,
      collection_counts: DIAGNOSTIC_COLLECTIONS.reduce((counts, collection) => {
        counts[collection] = rowsByCollection[collection].length;
        return counts;
      }, {}),
      issues: issueResult,
      status: blocked ? "blocked" : warning ? "warning" : "healthy"
    };
  }

  async function getLocalDiagnostics() {
    const stored = await chrome.storage.local.get([STORE_KEY, RECOVERY_KEY]);
    let storageBytes = 0;
    let storageBytesAvailable = true;
    try {
      storageBytes = await chrome.storage.local.getBytesInUse(null);
    } catch {
      storageBytesAvailable = false;
    }
    return buildIntegrityDiagnostics(
      stored[STORE_KEY],
      stored[RECOVERY_KEY],
      { storageBytes, storageBytesAvailable }
    );
  }

  function collectionCounts(data) {
    return COLLECTIONS.reduce((counts, collection) => {
      counts[collection] = data[collection].length;
      return counts;
    }, {});
  }

  function buildExportPayload(data) {
    const normalized = normalizeData(data);
    return {
      export_format_version: EXPORT_FORMAT_VERSION,
      data_version: CURRENT_VERSION,
      plugin_version: PLUGIN_VERSION,
      exported_at: nowIso(),
      active_profile_id: getActiveProfileId(normalized),
      profiles: normalizeProfiles(normalized.profiles),
      words: normalized.words,
      reading_sessions: normalized.reading_sessions,
      video_sessions: normalized.video_sessions,
      review_tasks: normalized.review_tasks,
      daily_stats: normalized.daily_stats.length
        ? normalized.daily_stats
        : buildDailyStats(normalized)
    };
  }

  // Stable comparison across Chrome messages and storage, which can reorder object keys.
  function stableJson(value) {
    return JSON.stringify(value, (_key, item) => item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
  }

  async function backupChecksum(snapshot) {
    const bytes = new TextEncoder().encode(stableJson(snapshot));
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
  }

  async function currentBackup() {
    const settingsKey = STORE_KEY + "Settings";
    const stored = await chrome.storage.local.get([STORE_KEY, settingsKey, RECOVERY_KEY]);
    const journal = stored[RECOVERY_KEY];
    const rejected = journal?.state === "failed" &&
      ["QUOTA_EXCEEDED", "STORAGE_WRITE_FAILED"].includes(journal.last_error?.code);
    if (journal?.pending || (journal && journal.state !== "idle" && !rejected)) throw new Error("Check pending writes.");
    const settings = stored[settingsKey] || {};
    const snapshot = {
      ...buildExportPayload(stored[STORE_KEY]),
      // Preserve missing chain fields for inspection instead of supplying today's defaults.
      review_tasks: collectionRows(stored[STORE_KEY], "review_tasks"),
      settings: { focus: Boolean(settings.focus), recall: Boolean(settings.recall) }
    };
    return { ...snapshot, checksum: await backupChecksum(snapshot) };
  }

  async function checkedBackup() {
    const backup = await currentBackup();
    try {
      await inspectBackup(backup);
      return {backup, restorable: true};
    } catch (error) {
      return {backup, restorable: false, reason: error?.code === "REVIEW_CHAIN_UNKNOWN" ? "review_chain_unknown" : "invalid"};
    }
  }

  // Date.parse alone rolls impossible dates into the next month. Require the
  // original calendar and clock fields to be valid before any normalization.
  function backupDate(value) {
    return typeof value === "string" && isValidLocalDateKey(value);
  }

  function backupTimestamp(value) {
    return typeof value === "string" && backupDate(value.slice(0, 10)) &&
      normalizeOptionalTimestamp(value) === value;
  }

  function checkBackupRecords(data, invalid) {
    for (const collection of ["profiles", ...COLLECTIONS]) {
      for (const row of data[collection]) {
        if (!backupTimestamp(row.updated_at) ||
            (collection !== "daily_stats" && !backupTimestamp(row.created_at)) ||
            (hasOwn(row, "date") && !backupDate(row.date)) ||
            (hasOwn(row, "profile_id") && row.profile_id !== getRecordProfileId(row))) invalid();
        if (["words", "reading_sessions", "video_sessions"].includes(collection) &&
            (!["pending", "reviewing", "archived"].includes(row.review_status) ||
             (row.archived_at !== "" && !backupTimestamp(row.archived_at)) ||
             (row.review_status === "archived" && !row.archived_at))) invalid();
      }
    }
    if (!data.profiles.some(row => row.id === data.active_profile_id && row.status === "active")) invalid();
    for (const row of data.reading_sessions) {
      if (!backupDate(row.date) || row.date_key !== row.date ||
          !["completed", "partial", "planned"].includes(row.completion_status) ||
          typeof row.source_url !== "string" ||
          ["reading_started_at", "reading_ended_at"].some(k => hasOwn(row, k) && !backupTimestamp(row[k]))) invalid();
    }
    for (const row of data.video_sessions) {
      // Historical Friends rows may lack round, mode, date or clock fields.
      // Validate all supplied fields by the same rules used for a new save.
      validateBrokerOperation("SAVE_VIDEO_SESSION", row);
      // The 1.3.6.2 save path preserved round as entered, including numeric
      // strings. Do not coerce booleans or arrays to an episode/round.
      if (!Number.isSafeInteger(row.season) || !Number.isSafeInteger(row.episode) || !friendsEpisodeKey(row) ||
          (hasOwn(row, "round") && !(Number.isSafeInteger(row.round) ||
            (typeof row.round === "string" && /^\d+$/.test(row.round) && Number.isSafeInteger(Number(row.round))))) ||
          (hasOwn(row, "study_time") && typeof row.study_time !== "string") ||
          typeof row.notes !== "string" || typeof row.speed !== "string" || !row.speed.trim() ||
          Object.values(FRIENDS_DELETE_FIELDS).some(k => hasOwn(row, k) && typeof row[k] !== "boolean")) invalid();
    }
    const days = new Set(data.daily_stats.map(row => row.date));
    if (days.size !== data.daily_stats.length || !data.daily_stats.every(row => backupDate(row.date))) invalid();
    for (const collection of ["words", "reading_sessions", "video_sessions"]) {
      if (data[collection].some(row => row.date && recordBelongsToProfile(row, data.active_profile_id) &&
          !days.has(row.date))) invalid();
    }
  }

  // V4 records the origin as a civil date and due as an instant, without
  // the source time zone. Compare possible wall clocks, never the importing
  // computer's local day. Current civil offsets span UTC-12 through UTC+14.
  function checkReviewTimeline(task, hasPrevious, invalid) {
    const minute = 60000, day = 1440 * minute;
    const origin = Date.parse(task.created_date + "T00:00:00Z");
    const due = Date.parse(task.review_due_date);
    const created = Date.parse(task.created_at);
    const updated = Date.parse(task.updated_at);
    const last = task.reviewed ? Date.parse(task.reviewed_at) : updated;
    if (last < created || updated < last || due < origin - 14 * 60 * minute || due % minute !== 0) invalid();

    const index = stageIndex(task.review_stage);
    const stage = STAGES[index];
    const clock = s => (s.hour * 60 + s.minute) * minute;
    const nominal = origin + stage.offsetDays * day + clock(stage);
    const offset = (nominal - due) / minute;
    const scheduled = offset >= -720 && offset <= 840 && offset % 15 === 0;
    // Good always retains the cycle origin. Again can turn even the initial
    // D0 into a D1 without a completed D0. No action skips directly to D3+.
    if (index > 1 && !hasPrevious) invalid();
    if (scheduled && (index === 0 || hasPrevious)) return;

    // Hard keeps the stage and Again changes it to D1. Both set tomorrow's
    // local D1 clock. A later edit can move updated_at beyond the action.
    // The original offset and any daylight change are not recorded.
    const tomorrow = STAGES.find(s => s.id === "D1");
    const firstDay = Math.floor((created - 12 * 60 * minute) / day) * day;
    const lastDay = Math.floor((last + 14 * 60 * minute) / day) * day;
    const localDue = due - clock(tomorrow);
    for (let zone = -720; zone <= 840; zone += 15) {
      const actionDate = localDue + zone * minute - tomorrow.offsetDays * day;
      if (actionDate % day !== 0 || actionDate < firstDay || actionDate > lastDay) continue;
      // The action must fit the local day before this due time. Allow for
      // seasonal UTC offset transitions rather than requiring 24 hours.
      if (last >= due - clock(tomorrow) - day - 2 * 3600000 &&
          created < due - clock(tomorrow) + 2 * 3600000) return;
    }
    invalid();
  }

  function unknownReviewChain() {
    throw brokerError("REVIEW_CHAIN_UNKNOWN",
      "Review history is unclear. Keep the original data. / 无法确认复习轮次，原记录未变。");
  }

  // A stable v4 recapture creates a fresh task in the capture transaction.
  // Again can turn this D0 into D1 before any Good, replacing its due clock.
  // An earlier cycle's unused exposures cannot witness this new capture.
  function checkRecaptures(word, roots, starts, invalid) {
    const latest = Date.parse(word.last_seen_at);
    const lastRoot = roots[roots.length - 1];
    if (latest <= Date.parse(lastRoot.created_at)) {
      if (word.last_seen_date !== lastRoot.created_date) invalid();
    } else {
      // Reserve the later encounter. It cannot also have created a task.
      const day = word.last_seen_date;
      const used = (starts.get(day) || 0) + 1;
      if (used > word.daily_exposures[day]) invalid();
      starts.set(day, used);
    }
    for (const root of roots) {
      // Explicit links commit the supplied study date. Old exports lack
      // these links and the source zone. Accept the last capture as direct
      // evidence only while no newer exposure has replaced it.
      if (hasOwn(root, "cycle_id") || (root === lastRoot && latest <= Date.parse(root.created_at))) continue;
      const stamp = Date.parse(root.created_at);
      const days = new Set([-12, 0, 14].map(hours =>
        new Date(stamp + hours * 3600000).toISOString().slice(0, 10)));
      if (!days.has(root.created_date)) invalid();
      // At a date boundary a legacy D1 without a D0 Good may have several
      // possible capture days. Refuse to choose among unaccounted exposures.
      if (root.review_stage === "D1") {
        for (const day of days) {
          if (day !== root.created_date && word.daily_exposures[day] > (starts.get(day) || 0)) invalid();
        }
      }
    }
  }

  // createRecordInData appends tasks. Updates replace rows in place and v4
  // preserves this order, even when two actions share a millisecond. Replay
  // the per-word stream. A date or a previously completed stage is not an ID.
  function reviewLineage(word, tasks, invalid, verifiedRoots) {
    const starts = new Map(), recaptures = [];
    const stages = new Set();
    const archivedAt = Date.parse(word.archived_at);
    let root, previous, link, terminal;
    let scheduled = "D0";
    for (let i = 0; i < tasks.length; ++i) {
      const task = tasks[i], next = tasks[i + 1];
      const created = Date.parse(task.created_at);
      const prior = tasks[i - 1];
      if ((prior && (!prior.reviewed || Date.parse(prior.reviewed_at) > created)) ||
          (!task.reviewed && task.archived)) invalid();
      if (!previous) {
        root = task;
        const count = (starts.get(root.created_date) || 0) + 1;
        starts.set(root.created_date, count);
        if (count > (word.daily_exposures[root.created_date] || (root.created_date === word.date ? 1 : 0))) invalid();
        if (prior) {
          if (Date.parse(word.last_seen_at) < Date.parse(prior.reviewed_at)) invalid();
          recaptures.push(root);
        }
      }
      const expected = previous ? STAGES[stageIndex(previous.review_stage) + 1]?.id : "D0";
      if (!expected || (task.review_stage !== expected && task.review_stage !== "D1") ||
          task.created_date !== root.created_date) invalid();
      link = { cycle_id: root.id, cycle_anchor: root.created_date, predecessor_task_id: previous?.id ?? null };
      const fields = Object.keys(link);
      if (fields.some(k => hasOwn(task, k)) && fields.some(k => task[k] !== link[k])) invalid();
      checkReviewTimeline(task, Boolean(previous) && task.review_stage === expected, invalid);

      const recordedLevel = hasOwn(task, "graded_memory_level");
      if (recordedLevel && (!task.reviewed || !["A", "B", "C"].includes(task.graded_memory_level))) invalid();
      if (!task.reviewed) {
        const status = previous ? "reviewing" : terminal ? "archived" : "pending";
        if (word.review_status !== status) invalid();
        break;
      }
      // D14 and a Good on C both end their own cycle. For older rows, a
      // reviewed task followed by a fresh D0 or explicit root cannot have
      // produced that row as a successor. Validate its capture separately.
      // The parent's sole archive timestamp witnesses only the last closure.
      // An old D0 can become D1 before its first Good. The old format
      // has neither per-grade levels nor a transaction ID. A C closure
      // can be witnessed by the last archive *between* the two actions,
      // even for a recapture with the same date. Earlier closures may
      // instead be forced by a change of anchor. A successor of Good
      // cannot change that anchor. Independently check every proposed
      // root against the dated captures below, including terminal D1s.
      const separateCapture = !recordedLevel && next?.review_stage === "D1" &&
        !hasOwn(next, "cycle_id") && (
          (archivedAt >= Date.parse(task.reviewed_at) && archivedAt < Date.parse(next.created_at)) ||
          (next.created_date !== task.created_date && next.reviewed &&
           Date.parse(next.created_at) > Date.parse(task.reviewed_at)) ||
          new Date(Date.parse(next.created_at) - 12 * 3600000).toISOString().slice(0, 10) >
          new Date(Date.parse(task.reviewed_at) + 14 * 3600000).toISOString().slice(0, 10)
        );
      const legacyEnd = !recordedLevel && (!next || next.review_stage === "D0" ||
        next.cycle_id === next.id || (!next.reviewed && word.review_status === "archived") ||
        (next.review_stage === "D1" && (separateCapture ||
          !word.review_schedule.completed_stages.includes(task.review_stage))));
      if (task.review_stage === "D14" || task.graded_memory_level === "C" || legacyEnd) {
        terminal = i + 1;
        previous = null;
      } else {
        if (!next) invalid();
        stages.add(task.review_stage);
        scheduled = STAGES[stageIndex(task.review_stage) + 1].id;
        previous = task;
      }
    }
    if (recaptures.length) checkRecaptures(word, recaptures, starts, invalid);
    if (Boolean(terminal) !== Boolean(word.archived_at) ||
        (terminal && !(archivedAt >= Date.parse(tasks[terminal - 1].reviewed_at))) ||
        (terminal && tasks[terminal] && archivedAt > Date.parse(tasks[terminal].created_at)) ||
        (terminal === tasks.length && word.review_status !== "archived") ||
        word.review_schedule.current_stage !== scheduled ||
        stages.size !== word.review_schedule.completed_stages.length ||
        word.review_schedule.completed_stages.some(stage => !stages.has(stage))) invalid();
    if (verifiedRoots) for (const row of recaptures) {
      if (row.review_stage === "D1" && !hasOwn(row, "cycle_id")) verifiedRoots.push(row);
    }
    return link;
  }

  function checkBackupReviews(data, invalid, verifiedRoots) {
    const words = new Map(data.words.map(word => [word.id, word]));
    const streams = new Map();
    const ids = new Set();
    let link;
    const completed = new Map();
    const active = new Map();
    for (const task of data.review_tasks) {
      if (ids.has(task.id) || !isAcceptableNewId(task.id) || normalizeText(task.id) !== task.id ||
          !backupTimestamp(task.created_at) || !backupTimestamp(task.updated_at) ||
          stageIndex(task.review_stage) < 0 ||
          !["word", "expression", "article", "episode"].includes(task.item_type) ||
          !backupDate(task.created_date) || !backupTimestamp(task.review_due_date) ||
          typeof task.reviewed !== "boolean" || typeof task.archived !== "boolean" ||
          (task.reviewed ? !task.archived || !backupTimestamp(task.reviewed_at) : task.reviewed_at !== "")) invalid();
      ids.add(task.id);
      if (!isProgressReviewTask(task)) {
        const parent = words.get(task.item_id);
        if (!parent || getRecordProfileId(task) !== getRecordProfileId(parent) ||
            !(parent.date === task.created_date || parent.daily_exposures?.[task.created_date] > 0)) invalid();
        // A prior exposure can start a later cycle, but it cannot retroactively
        // create a task. The first date can itself be a supplied study date.
        const created = Date.parse(task.created_at);
        if (created < Date.parse(parent.created_at) ||
            (parent.date !== task.created_date &&
             Date.parse(task.created_date + "T00:00:00+14:00") > created)) invalid();
        if (!streams.has(parent.id)) streams.set(parent.id, []);
        streams.get(parent.id).push(task);
      }
      if (task.reviewed) {
        if (!completed.has(task.item_id)) completed.set(task.item_id, new Set());
        completed.get(task.item_id).add(task.review_stage);
      }
      if (task.archived) continue;
      if (isProgressReviewTask(task) || active.has(task.item_id)) invalid();
      active.set(task.item_id, task);
    }
    for (const word of data.words) {
      const schedule = word.review_schedule;
      const done = completed.get(word.id);
      const open = active.get(word.id);
      if (!["word", "expression"].includes(word.item_type) ||
          !backupDate(word.date) || !backupDate(word.last_seen_date) || !backupTimestamp(word.last_seen_at) ||
          !isObject(word.daily_exposures) || !Object.keys(word.daily_exposures).every(backupDate) ||
          (word.last_seen_date !== word.date && !(word.daily_exposures[word.last_seen_date] > 0)) ||
          typeof word.note !== "string" || typeof word.source_url !== "string" ||
          !isObject(schedule) || stageIndex(schedule.current_stage) < 0 ||
          !Array.isArray(schedule.completed_stages) ||
          new Set(schedule.completed_stages).size !== schedule.completed_stages.length ||
          schedule.completed_stages.some(stage => !done?.has(stage)) ||
          (word.review_status === "pending" ? done || schedule.current_stage !== "D0" || word.archived_at : !done) ||
          (firstReviewStageForItem(word) && !open && word.review_status !== "archived")) invalid();
      if (streams.has(word.id)) link = reviewLineage(word, streams.get(word.id), unknownReviewChain, verifiedRoots);
      if (!open) continue;
      const next = STAGES.find(stage => stage.id === nextReviewStageForItem(word, open.review_stage));
      if (next && !backupTimestamp(scheduleDate(open.created_date, next))) invalid();
    }
    return link;
  }

  async function inspectBackup(payload) {
    const invalid = () => { throw new Error("Use a complete, unmodified JSON export. / 请选择完整的原始 JSON 备份。"); };
    if (!isObject(payload) || payload.export_format_version !== EXPORT_FORMAT_VERSION ||
        payload.data_version !== CURRENT_VERSION || !backupTimestamp(payload.exported_at)) invalid();
    const legacy = payload.plugin_version === "1.3.6.2";
    const keys = ["export_format_version", "data_version", "exported_at", "plugin_version",
      "active_profile_id", "profiles", ...COLLECTIONS];
    if (!legacy) keys.push("settings", "checksum");
    if (Object.keys(payload).length !== keys.length || keys.some(key => !Object.hasOwn(payload, key))) invalid();
    if (!legacy) {
      const { checksum, ...snapshot } = payload;
      if (payload.plugin_version !== PLUGIN_VERSION || !isObject(snapshot.settings) ||
          Object.keys(snapshot.settings).length !== 2 ||
          !["focus", "recall"].every(k => typeof snapshot.settings[k] === "boolean") ||
          checksum !== await backupChecksum(snapshot)) invalid();
    }
    const data = { version: CURRENT_VERSION, active_profile_id: payload.active_profile_id };
    for (const key of ["profiles", ...COLLECTIONS]) {
      if (!Array.isArray(payload[key]) || !payload[key].every(isObject)) invalid();
      data[key] = payload[key];
    }
    const profiles = new Set(data.profiles.map(row => row.id));
    if (!profiles.has(DEFAULT_PROFILE_ID) || !profiles.has(data.active_profile_id)) invalid();
    for (const collection of PROFILE_COLLECTIONS) {
      if (data[collection].some(row => !profiles.has(getRecordProfileId(row)))) invalid();
    }
    checkBackupRecords(data, invalid);
    checkBackupReviews(data, invalid);
    validateCommitCandidate(data);
    const report = buildIntegrityDiagnostics(data);
    if (report.status !== "healthy" || applyBrokerOperation(data, "REPAIR_INTEGRITY").changed) invalid();
    // Reject inputs that would silently change when read back through the normal store.
    const normalized = normalizeData(data);
    for (const key of ["profiles", ...COLLECTIONS]) {
      if (stableJson(normalized[key]) !== stableJson(data[key])) invalid();
    }
    return { data, settings: legacy ? null : payload.settings, counts: report.collection_counts };
  }

  function exportJson(data) {
    return JSON.stringify(buildExportPayload(data), null, 2);
  }

  function exportCsv(data) {
    const normalized = normalizeData(data);
    normalized.daily_stats = normalized.daily_stats.length ? normalized.daily_stats : buildDailyStats(normalized);
    return COLLECTIONS.map(collection => csvSection(collection, normalized[collection])).join("\n\n");
  }

  function csvSection(name, rows) {
    if (!rows.length) return `[${name}]\n`;
    const headers = Array.from(rows.reduce((set, row) => {
      Object.keys(row).forEach(key => set.add(key));
      return set;
    }, new Set()));
    return [
      `[${name}]`,
      headers.join(","),
      ...rows.map(row => headers.map(key => csvCell(row[key])).join(","))
    ].join("\n");
  }

  function csvCell(value) {
    if (value == null) return "";
    const text = typeof value === "object" ? JSON.stringify(value) : String(value);
    return `"${text.replace(/"/g, '""')}"`;
  }

  globalThis.AimReadStore = {
    cardSource,
    distinctReviewTasks,
    STORE_KEY,
    RECOVERY_KEY,
    MUTATION_MESSAGE_TYPE,
    mainOperations: Array.from(MAIN_OPERATIONS),
    DEFAULT_PROFILE_ID,
    getData,
    listRecords,
    getWords,
    getTodayStats,
    getRecord,
    updateRecord,
    updateLegacyVideoSession,
    deleteFriendProgress,
    deleteFriendHistory,
    deleteFriendSession,
    isFriendsDeletePatch,
    isFriendProgressDeleted,
    isFriendHistoryDeleted,
    isFriendRecordFullyDeleted,
    deleteRecord,
    normalizeRecord,
    normalizeData,
    prepareDataForCommit,
    getStorageRevision,
    validateCommitCandidate,
    validateBrokerOperation,
    applyBrokerOperation,
    generateUniqueRecordId,
    createMutationId,
    requestBrokerOperation,
    createDefaultProfile,
    normalizeProfile,
    normalizeProfiles,
    getActiveProfileId,
    getRecordProfileId,
    recordBelongsToProfile,
    attachProfileId,
    recordsForProfile,
    saveWord,
    updateWordNote,
    deleteWord,
    saveReadingSession,
    saveVideoSession,
    createReviewTask,
    completeReviewTask,
    markReviewTaskHard,
    markReviewTaskAgain,
    repairIntegrity,
    repairMissingD0,
    clearTestData,
    updateSetting,
    readSetting,
    getLibraryContext,
    statsForDate,
    friendsMinutesForDate,
    buildDailyStats,
    buildIntegrityDiagnostics,
    getLocalDiagnostics,
    dateKey,
    timeKey,
    isValidLocalDateKey,
    isValidLocalStudyTime,
    validFriendsPositiveInteger,
    normalizeFriendsMode,
    friendsEpisodeKey,
    nextFriendsRoundAndMode,
    friendsPrimaryModes: FRIENDS_PRIMARY_MODES,
    normalizeText,
    normalizeWord,
    wordCount,
    buildExportPayload,
    stableJson,
    backupChecksum,
    currentBackup,
    checkedBackup,
    inspectBackup,
    exportJson,
    exportCsv,
    stages: STAGES,
    collections: COLLECTIONS,
    models: MODELS,
    log
  };
})();
