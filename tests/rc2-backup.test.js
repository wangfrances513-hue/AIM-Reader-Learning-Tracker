// Synthetic v4 files only. Exercise both broker messages with in-memory Chrome storage.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {createHash, webcrypto} = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = process.env.AIM_ROOT || path.resolve(__dirname, "..");
const clone = value => JSON.parse(JSON.stringify(value));
const date = "2024-02-29";
const open = data => data.review_tasks.find(row => !row.archived && !row.reviewed);

async function worker() {
  const db = {}, noop = {addListener() {}};
  const runtime = {
    id: "fixture", getURL: name => "chrome-extension://fixture/" + name,
    onMessage: {addListener(fn) { runtime.receive = fn; }}, onStartup: noop, onInstalled: noop,
    sendMessage(message) {
      return new Promise((resolve, reject) => {
        const sender = {id: runtime.id, url: runtime.getURL("popup.html#backup"), frameId: 0};
        if (!runtime.receive(clone(message), sender, result => resolve(clone(result)))) reject(Error("unhandled"));
      });
    }
  };
  const local = {
    async get(keys) {
      const names = keys == null ? Object.keys(db) : [keys].flat();
      return clone(Object.fromEntries(names.filter(k => Object.hasOwn(db, k)).map(k => [k, db[k]])));
    },
    async set(items) { Object.assign(db, clone(items)); }
  };
  const ctx = vm.createContext({
    chrome: {runtime, storage: {local}, alarms: {onAlarm: noop},
      contextMenus: {onClicked: noop}, notifications: {onClicked: noop}},
    crypto: webcrypto, URL, TextEncoder, addEventListener() {},
    importScripts(...files) {
      for (const name of files) vm.runInContext(fs.readFileSync(path.join(root, name), "utf8"), ctx, {filename: name});
    }
  });
  ctx.self = ctx;
  ctx.importScripts("background.js");
  await vm.runInContext("mutationQueue", ctx);
  const s = ctx.AimReadStore;
  return {db, s, main: () => db[s.STORE_KEY],
    check: backup => runtime.sendMessage({type: "AIMREAD_CHECK_BACKUP", backup}),
    restore: backup => runtime.sendMessage({type: "AIMREAD_RESTORE_EMPTY", backup})};
}

async function sample() {
  const w = await worker();
  await w.s.saveWord({word: "fixture", date});
  await w.s.completeReviewTask(open(w.main()).id);
  await w.s.saveVideoSession({season: 2, episode: 3, round: 1, date, mode: "CN_SUB", study_time: "23:59"});
  await w.s.saveReadingSession({date, completion_status: "planned", word_count: 25});
  return clone(w.s.buildExportPayload(w.main()));
}

// A valid checksum cannot replace structural checks. Exercise identical changes
// in both the previous unsigned export and a checksummed snapshot.
async function refused(changes) {
  const target = await worker();
  const source = await sample();
  for (const [name, change] of Object.entries(changes)) {
    const file = clone(source);
    change(file);
    const legacy = {...file, plugin_version: "1.3.6.2"};
    const current = {...file, settings: {focus: false, recall: true}};
    current.checksum = createHash("sha256").update(target.s.stableJson(current)).digest("hex");
    for (const version of [legacy, current]) {
      const label = name + " " + version.plugin_version;
      assert.equal((await target.check(version)).reason, "invalid", "check " + label);
      assert.equal((await target.restore(version)).reason, "invalid", "restore " + label);
      assert.deepEqual(target.db, {}, label);
    }
  }
}

test("backup rejects impossible dates, invalid clocks and rolled timestamps before any write", () => refused({
  origin: f => open(f).created_date = "2026-13-01",
  leap: f => open(f).created_date = "2100-02-29",
  array: f => open(f).created_date = [date],
  due: f => open(f).review_due_date = "2026-02-30T01:00:00.000Z",
  hour: f => open(f).review_due_date = "2026-01-01T24:00:00Z",
  unzoned: f => open(f).review_due_date = "2026-01-01T00:00:00",
  exported: f => f.exported_at = "2026-02-29T01:00:00.000+08:00",
  seen: f => f.words[0].last_seen_date = "2027-02-29",
  exposure: f => f.words[0].daily_exposures["2024-04-31"] = 1,
  archivedTask: f => f.review_tasks[0].reviewed_at = "yesterday",
  daily: f => f.daily_stats[0].date = "2024-00-31",
  reading: f => f.reading_sessions[0].date = f.reading_sessions[0].date_key = "2024-04-31",
  friends: f => f.video_sessions[0].date = "2026-04-31",
  clock: f => f.video_sessions[0].study_time = "32:65"
}));

test("backup rejects malformed Friends, hidden tasks, invalid schedules and mismatched links", () => refused({
  nonCanonicalId: f => open(f).id = " spaced ",
  round: f => f.video_sessions[0].round = 0,
  booleanRound: f => f.video_sessions[0].round = true,
  episode: f => f.video_sessions[0].episode = 1.2,
  mode: f => f.video_sessions[0].mode = "  ",
  deleted: f => f.video_sessions[0].friends_history_deleted = "false",
  status: f => f.reading_sessions[0].completion_status = "invalid",
  wordStatus: f => f.words[0].review_status = "archived",
  staleStatus: f => f.words[0].review_status = "pending",
  profile: f => open(f).profile_id = [f.active_profile_id],
  unreviewed: f => open(f).reviewed_at = f.exported_at,
  unarchived: f => f.review_tasks[0].archived = false,
  invalidStage: f => open(f).review_stage = "D7",
  orphan: f => open(f).item_id = f.video_sessions[0].id,
  wrongParent: f => open(f).item_type = "article",
  malformedSchedule: f => f.words[0].review_schedule.completed_stages = {D0: true},
  fabricatedStage: f => f.words[0].review_schedule.completed_stages = ["D3"],
  droppedHistory: f => f.review_tasks = [open(f)],
  missingDay: f => f.daily_stats = []
}));

test("legacy optional fields, word-to-expression edit and Again retain actionable records", async () => {
  const source = await worker();
  const file = await sample();
  file.plugin_version = "1.3.6.2";
  for (const key of ["round", "mode", "date", "study_time"]) delete file.video_sessions[0][key];
  assert.equal((await source.restore(file)).ok, true);
  await source.s.completeReviewTask(open(source.main()).id);
  await source.s.markReviewTaskAgain(open(source.main()).id);
  await source.s.updateRecord("words", file.words[0].id, {
    word: "fixture two", expression: "fixture two", normalized_word: "fixture two", item_type: "expression"
  });
  const {backup, restorable} = await source.s.checkedBackup();
  assert.equal(restorable, true);
  assert.equal(open(backup).review_stage, "D1");
  assert.equal(backup.words[0].review_schedule.current_stage, "D3");
  const dest = await worker();
  assert.equal((await dest.check(backup)).ok, true);
  assert.deepEqual(dest.db, {});
  assert.equal((await dest.restore(backup)).ok, true);
  assert.deepEqual(dest.main().video_sessions, file.video_sessions);
  await dest.s.completeReviewTask(open(dest.main()).id);
  assert.equal(open(dest.main()).review_stage, "D3");
  assert.equal((await dest.s.checkedBackup()).restorable, true);
});

test("archived word captured again, optional empty clock and legacy numeric round survive readback", async () => {
  const source = await worker();
  await source.s.saveVideoSession({season: 1, episode: 1, date, round: "2", study_time: ""});
  await source.s.saveWord({word: "repeat", date});
  for (const stage of ["D0", "D1", "D3", "D7", "D14"]) {
    const task = open(source.main());
    assert.equal(task.review_stage, stage);
    await source.s.completeReviewTask(task.id);
  }
  assert.equal(open(source.main()), undefined);
  await source.s.saveWord({word: "repeat", date});
  const {backup, restorable} = await source.s.checkedBackup();
  assert.equal(restorable, true);
  const dest = await worker();
  assert.equal((await dest.restore(backup)).ok, true);
  assert.equal(dest.main().video_sessions[0].round, "2");
  assert.equal(open(dest.main()).review_stage, "D0");
  await dest.s.completeReviewTask(open(dest.main()).id);
  assert.equal(open(dest.main()).review_stage, "D1");
  assert.equal((await dest.s.checkedBackup()).restorable, true);
});
test("editing C to B starts one D0 in the same commit, with a usable backup", async()=>{
  const source=await worker();
  await source.s.saveWord({word:"quay",date,memory_level:"C"});
  const id=source.main().words[0].id;
  assert.equal(source.main().review_tasks.length,0);
  await source.s.updateRecord("words",id,{memory_level:"B"});
  assert.equal(source.main().review_tasks.length,1);
  assert.equal(await source.s.repairMissingD0(),0);
  const file=await source.s.checkedBackup();
  assert.equal(file.restorable,true);
  const dest=await worker();
  assert.equal((await dest.restore(file.backup)).ok,true);
  await dest.s.completeReviewTask(open(dest.main()).id);
  assert.equal(open(dest.main()).review_stage,"D1");
});
