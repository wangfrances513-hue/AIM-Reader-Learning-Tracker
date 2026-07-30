(function () {
  const CONFIG = globalThis.AIMREAD_CONFIG || {};
  const STORE_KEY = CONFIG.storageKey || "aimReaderLearningDataV2";
  const RECOVERY_KEY = `${STORE_KEY}RecoveryState`;
  const DEFAULT_PROFILE_ID = normalizeProfileId(CONFIG.defaultProfileId);
  const CURRENT_VERSION = 3;
  const EXPORT_FORMAT_VERSION = 4;
  const PLUGIN_VERSION = CONFIG.pluginVersion || "1.3.6.2";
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
        const sourceUrl = payload.source_url || existing.source_url || "";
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
          source_title: betterSourceTitle(existing.source_title, payload.source_title, sourceUrl),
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
    return existing || incoming || sourceHostname(sourceUrl) || "";
  }

  function normalizeWord(word) {
    return normalizeText(word).toLowerCase().replace(/^['"`]+|['"`]+$/g, "");
  }

  function normalizeSentenceKey(text) {
    return normalizeText(text).toLowerCase();
  }

  function normalizeSourceKey(url) {
    return normalizeText(url).toLowerCase();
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
    data.review_tasks.forEach(task => {
      uniqueRecordIndex(data, "review_tasks", task.id, { profileId: getRecordProfileId(task) });
    });
    data.review_tasks.forEach(task => {
      if (!task.item_id || !task.item_type || task.reviewed || task.archived) return;
      const key = `${getRecordProfileId(task)}:${task.item_type}:${task.item_id}`;
      if (!activeByItem.has(key)) activeByItem.set(key, []);
      activeByItem.get(key).push(task);
    });

    activeByItem.forEach(tasks => {
      if (tasks.length < 2) return;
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
      requireId(payload.id);
      return true;
    }
    if (operation === "DELETE_RECORD") {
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

    return { data, result, changed };
  }

  async function getData() {
    const result = await chrome.storage.local.get(STORE_KEY);
    const raw = result[STORE_KEY];
    const data = normalizeData(raw);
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

  async function requestBrokerOperation(operation, payload = {}, options = {}) {
    const mutationId = options.mutationId || createMutationId();
    let response;
    let cause;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        response = await chrome.runtime.sendMessage({
          type: MUTATION_MESSAGE_TYPE,
          operation,
          mutation_id: mutationId,
          payload
        });
        cause = null;
        break;
      } catch (error) {
        cause = error;
        const message = String(error?.message || error || "");
        if (attempt > 0 || message.includes("Extension context invalidated")) break;
      }
    }
    if (cause) {
      const error = new Error(String(cause?.message || "The background mutation broker is unavailable."));
      error.code = "MUTATION_FAILED";
      throw error;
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
    if (["words", "reading_sessions", "video_sessions"].includes(collection)) {
      ownedPayload = attachProfileId(ownedPayload, getRecordProfileId(previous));
    } else if (collection === "review_tasks") {
      ownedPayload = attachProfileId(ownedPayload, getRecordProfileId(previous));
      assertReviewTaskParentAgreement(data, ownedPayload);
    }
    const record = normalizeRecord(collection, ownedPayload, previous);
    data[collection][index] = record;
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
    return createRecordInData(data, "review_tasks", {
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

  function wordDuplicateKey(payload = {}) {
    const expression = normalizeWord(payload.expression || payload.word || payload.text || "");
    const sentence = normalizeSentenceKey(payload.original_sentence || payload.sentence || payload.context || "");
    const sourceUrl = normalizeSourceKey(payload.source_url || "");
    return { expression, sentence, sourceUrl };
  }

  function wordRecordDuplicateKey(item = {}) {
    const expression = normalizeWord(item.expression || item.word || item.text || "");
    const sentence = normalizeSentenceKey(item.original_sentence || item.sentence || item.context || "");
    const sourceUrl = normalizeSourceKey(item.source_url || "");
    return { expression, sentence, sourceUrl };
  }

  function isDuplicateWordRecord(item, key) {
    const existing = wordRecordDuplicateKey(item);
    if (!key.expression || existing.expression !== key.expression) return false;
    if (key.sentence && existing.sentence) return existing.sentence === key.sentence;
    if (key.sourceUrl && existing.sourceUrl) return existing.sourceUrl === key.sourceUrl;
    return true;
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
      const normalized = normalizeWord(rawWord);
      const duplicateKey = wordDuplicateKey({ ...payload, word: rawWord });
      const activeProfileId = getActiveProfileId(data);
      const duplicate = data.words.find(item =>
        recordBelongsToProfile(item, activeProfileId) && isDuplicateWordRecord(item, duplicateKey)
      );
      if (duplicate) {
        const mergedSourceUrl = betterSourceUrl(duplicate.source_url, payload.source_url);
        const item = updateRecordInData(data, "words", duplicate.id, {
          count: (duplicate.count || 1) + 1,
          expression: payload.expression || duplicate.expression || rawWord,
          sentence: duplicate.sentence || payload.sentence || "",
          context: duplicate.context || payload.context || "",
          source_title: betterSourceTitle(duplicate.source_title, payload.source_title, mergedSourceUrl),
          source_url: mergedSourceUrl,
          memory_level: payload.memory_level || duplicate.memory_level,
          meaning: payload.meaning || duplicate.meaning || "",
          use_case: payload.use_case || duplicate.use_case || "",
          hint: payload.hint || duplicate.hint || "",
          original_sentence: payload.original_sentence || duplicate.original_sentence || payload.sentence || "",
          my_sentence: payload.my_sentence || duplicate.my_sentence || "",
          note: payload.note || duplicate.note || "",
          daily_exposures: incrementDailyExposureMap(duplicate.daily_exposures, date),
          last_seen_date: date,
          last_seen_at: nowIso(),
          plugin_version: payload.plugin_version || duplicate.plugin_version || PLUGIN_VERSION
        });
        const firstStage = firstReviewStageForItem(item);
        const hasOpenTask = data.review_tasks.some(task =>
          task.item_id === item.id &&
          recordBelongsToProfile(task, getRecordProfileId(item)) &&
          !task.reviewed &&
          !task.archived
        );
        if (firstStage && !hasOpenTask) createReviewTask(data, item.id, item.item_type, date, firstStage);
        log("duplicate save blocked", { id: item.id, expression: duplicateKey.expression, original_sentence: duplicateKey.sentence });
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

  function saveReadingSessionInData(data, payload) {
      const date = payload.date || dateKey();
      const record = { ...payload, date, reading_round: normalizeReadingRound(payload.reading_round || "") };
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

  async function completeReviewTask(taskId) {
    return requestBrokerOperation("COMPLETE_REVIEW_TASK", { taskId });
  }

  async function markReviewTaskHard(taskId) {
    const task = await getRecord("review_tasks", taskId);
    if (!task) throw new Error("Review task not found.");
    const tomorrow = STAGES.find(stage => stage.id === "D1") || STAGES[0];
    return updateRecord("review_tasks", task.id, {
      review_stage: task.review_stage,
      review_due_date: scheduleDate(dateKey(), tomorrow),
      reviewed: false,
      reviewed_at: "",
      archived: false
    });
  }

  async function markReviewTaskAgain(taskId) {
    const task = await getRecord("review_tasks", taskId);
    if (!task) throw new Error("Review task not found.");
    const tomorrow = STAGES.find(stage => stage.id === "D1") || STAGES[0];
    return updateRecord("review_tasks", task.id, {
      review_stage: "D1",
      review_due_date: scheduleDate(dateKey(), tomorrow),
      reviewed: false,
      reviewed_at: "",
      archived: false
    });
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
    return normalizeText(
      normalizeSourceKey(item.source_url || "") ||
      item.article_id ||
      item.episode_id ||
      item.source_title ||
      item.id ||
      ""
    ).toLowerCase();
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
    const normalized = normalizeData(data);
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

  function buildDailyStats(data) {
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
          ...statsForDate(data, date)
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
    exportJson,
    exportCsv,
    stages: STAGES,
    collections: COLLECTIONS,
    models: MODELS,
    log
  };
})();
