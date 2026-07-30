var AIMREAD_CONFIG = {
  appName: "Aim Reader Learning Tracker",
  pluginVersion: "1.3.6.2",
  versionName: "V1.3.6.2 Stable",
  siteLabel: "aim-read.top",
  storageKey: "aimReaderLearningDataV2",
  defaultProfileId: "local_default",
  debug: false,
  reading: {
    wordsPerMinute: 180,
    minArticleChars: 300,
    activityIdleTimeoutMs: 90000
  },
  speech: {
    language: "en-US",
    rate: 0.86,
    pitch: 0.95,
    volume: 1,
    voiceWaitMs: 1200,
    preferredEnglishVoices: [
      "Samantha",
      "Microsoft Guy Online (Natural) - English (United States)",
      "Microsoft Christopher Online (Natural) - English (United States)",
      "Microsoft Aria Online (Natural) - English (United States)",
      "Microsoft Jenny Online (Natural) - English (United States)",
      "Google US English"
    ]
  },
  reviewStages: [
    { id: "D0", label: "D0 Tonight", offsetDays: 0, hour: 21, minute: 0 },
    { id: "D1", label: "D1 Tomorrow", offsetDays: 1, hour: 9, minute: 0 },
    { id: "D3", label: "D3", offsetDays: 3, hour: 9, minute: 0 },
    { id: "D7", label: "D7", offsetDays: 7, hour: 9, minute: 0 },
    { id: "D14", label: "D14", offsetDays: 14, hour: 9, minute: 0 }
  ],
  friends: {
    showName: "Friends",
    modes: ["CN_SUB", "EN_SUB", "NO_SUB", "SPEED_REVIEW"],
    speeds: ["1.0x", "1.25x", "1.5x", "2.0x"]
  },
  reminders: {
    enabled: true,
    checkEveryMinutes: 60,
    repeatDueReminderMinutes: 180
  }
};

globalThis.AIMREAD_CONFIG = AIMREAD_CONFIG;
