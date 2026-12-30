"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const harness = fs.readFileSync(path.join(__dirname, "storage-broker.test.js"), "utf8").split('\ntest("two different Good')[0];
const { worker } = new Function("require", "__dirname", "process", harness + "\nreturn {worker}")(require, __dirname, process);
const date = "2026-03-08";
const url = "https://aim-read.top/daily-feed/";
function draft(end, overrides = {}) {
  // Each simulated window opened the article before the first commit.
  return {
    date, source_url: url + "a", source_title: "Shared title", article_id: "a", source_type: "aim_daily_feed",
    word_count: 1000, article_total_words: 1000, total_words: 1000, article_total_words_source: "manual",
    progress_percent: end, progress_percent_source: "manual", progress_max_percent: end, last_position_percent: end,
    start_percent: 0, end_percent: end, exposure_start_percent: 0, exposure_end_percent: end,
    words_read_estimated: end * 10, new_progress_words: end * 10, exposure_words_estimated: end * 10,
    duration_source: "manual", manual_duration_ms: 60000, completion_status: "partial", ...overrides
  };
}
function interval(row, start, end, max, words) {
  assert.deepEqual([row.start_percent, row.end_percent, row.progress_percent, row.last_position_percent,
    row.progress_max_percent, row.exposure_start_percent, row.exposure_end_percent,
    row.words_read_estimated, row.new_progress_words, row.exposure_words_estimated],
    [start, end, end, end, max, start, end, words, words, words]);
}
function stats(w, sessions, articles, unique, exposure, day = date) {
  const row = w.main().daily_stats.find(item => item.date === day);
  assert.deepEqual([row.reading_session_count, row.reading_article_count, row.daily_unique_reading_words,
    row.reading_words, row.exposure_words_today], [sessions, articles, unique, exposure, exposure]);
}

test("two stale windows commit 51 then 72 on the serialized worker with just 210 new words", async () => {
  const w = await worker();
  const a = draft(51), b = draft(72, { source_title: "Retitled" });
  await Promise.all([w.store.saveReadingSession(a), w.store.saveReadingSession(b)]);
  const [first, second] = w.main().reading_sessions;
  interval(first, 0, 51, 51, 510);
  interval(second, 51, 72, 72, 210);
  assert.equal(second.effective_duration_ms, 60000);
  assert.equal(b.start_percent, 0);
  stats(w, 2, 1, 720, 2000);
});

test("restart and lost acknowledgement preserve progress on a lower reread and the next day", async () => {
  const original = await worker();
  await original.store.saveReadingSession(draft(72));
  const prior = structuredClone(original.main().reading_sessions[0]);
  const w = await worker(original.db);
  w.faults.dropReply = true;
  await w.store.saveReadingSession(draft(30, {reading_round: "2"}));
  interval(w.main().reading_sessions[1], 30, 30, 72, 0);
  assert.equal(w.main().reading_sessions[1].reading_round, "2");
  stats(w, 2, 1, 720, 2000);
  const next = "2026-03-09";
  await w.store.saveReadingSession(draft(83.5, {date: next, progress_max_percent: 99, start_percent: 99}));
  interval(w.main().reading_sessions[2], 72, 83.5, 83.5, 115);
  stats(w, 1, 1, 115, 1000, next);
  assert.deepEqual(w.main().reading_sessions[0], prior);
  const dest = await worker();
  const result = await dest.send({type:"AIMREAD_RESTORE_EMPTY", backup: await w.store.currentBackup()});
  assert.equal(result.ok, true);
  assert.deepEqual(dest.main().reading_sessions, w.main().reading_sessions);
});

for (const [description, first, second] of [
  ["letter case in feed IDs", {}, {source_url: url + "A", article_id: "A"}],
  ["different article with the same title", {}, {source_url: url + "b", article_id: "b"}],
  ["URL path case", {source_url: "https://example.org/story", article_id:""}, {source_url: "https://example.org/Story", article_id:""}],
  ["URL query case", {source_url: "https://example.org/?q=x", article_id:""}, {source_url: "https://example.org/?q=X", article_id:""}],
  ["manual entries without a URL or ID", {source_url:"", article_id:""}, {source_url:"", article_id:""}]
]) {
  test(description + " keeps same-title reading sessions separate", async () => {
    const w = await worker();
    await w.store.saveReadingSession(draft(51, first));
    await w.store.saveReadingSession(draft(72, {...second, start_percent: 51, new_progress_words:210}));
    interval(w.main().reading_sessions[1], 0, 72, 72, 720);
    stats(w, 2, 2, 1230, 2000);
  });
}

test("host case does not split a URL and archived sessions do not supply a watermark", async () => {
  const w = await worker();
  await w.store.saveReadingSession(draft(95, {archived_at: "2026-03-10T00:00:00.000Z"}));
  await w.store.saveReadingSession(draft(51, {source_url:"https://AIM-READ.TOP/daily-feed/a"}));
  await w.store.saveReadingSession(draft(72));
  interval(w.main().reading_sessions[1], 0, 51, 51, 510);
  interval(w.main().reading_sessions[2], 51, 72, 72, 210);
  stats(w, 2, 1, 720, 2000);
});

test("only the active profile contributes progress, and older records stay untouched", async () => {
  const a = await worker();
  await a.store.saveReadingSession(draft(98));
  const data = a.main(), before = structuredClone(data.reading_sessions[0]);
  data.profiles.push({...data.profiles[0], id:"profile_b"});
  data.active_profile_id = "profile_b";
  const b = await worker(a.db);
  await b.store.saveReadingSession(draft(45));
  await b.store.saveReadingSession(draft(70));
  interval(b.main().reading_sessions[1], 0, 45, 45, 450);
  interval(b.main().reading_sessions[2], 45, 70, 70, 250);
  assert.deepEqual(b.main().reading_sessions[0], before);
  stats(b, 2, 1, 700, 2000);
});

test("legacy payloads with no manual progress and explicit estimates are preserved", async () => {
  const w = await worker();
  await w.store.saveReadingSession({date, source_url:url+"a", word_count:333, new_progress_words:123});
  const row = w.main().reading_sessions[0];
  assert.equal(row.progress_percent, null);
  assert.equal(row.new_progress_words, 123);
  stats(w, 1, 1, 333, 333);
});
