/* Run with node --test tests/storage-broker.test.js, or AIM_ROOT=/path/to/repo.
   Each worker loads real packaged code against synthetic, in-memory storage. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const root = process.env.AIM_ROOT || path.resolve(__dirname, "..");
const clone = (v) => JSON.parse(JSON.stringify(v));

async function worker(db = {}) {
  const sink = { addListener() {} };
  const faults = {};
  const runtime = {
    id: "synthetic-extension",
    getURL: (name) => "chrome-extension://synthetic-extension/" + name,
    onMessage: { addListener(listener) { runtime.listener = listener; } },
    onStartup: sink, onInstalled: sink,
    sendMessage(message) {
      return new Promise((resolve, reject) => {
        const sender = { id: runtime.id, url: faults.sender || runtime.getURL("popup.html#backup"), frameId: 0 };
        const handled = runtime.listener(clone(message), sender, (reply) => {
          if (faults.dropReply && message.type === store.MUTATION_MESSAGE_TYPE) {
            faults.dropReply = false;
            reject(new Error("Message port closed"));
            return;
          }
          resolve(clone(reply));
        });
        if (!handled) reject(new Error("Message was not handled"));
      });
    }
  };
  const local = {
    async get(keys) {
      if (faults.failReadback && keys === store.STORE_KEY) {
        faults.failReadback = false;
        throw new Error("Synthetic readback failure");
      }
      if (keys == null) return clone(db);
      return clone(Object.fromEntries([].concat(keys).filter(k => Object.hasOwn(db, k)).map(k => [k, db[k]])));
    },
    async set(changes) {
      if (faults.quota && Object.hasOwn(changes, store.STORE_KEY)) {
        throw new Error("QUOTA_BYTES exceeded");
      }
      Object.assign(db, clone(changes));
      if (Object.hasOwn(changes, store.STORE_KEY)) {
        faults.afterMain = clone(db);
      } else if (changes[store.RECOVERY_KEY]?.state === "pending") {
        faults.beforeMain = clone(db);
      }
    }
  };
  const chrome = { runtime, storage: {local}, contextMenus: {onClicked: sink},
    alarms: {onAlarm: sink}, notifications: {onClicked: sink} };
  const ctx = vm.createContext({ chrome, TextEncoder, crypto: webcrypto, URL, console: {log() {}, warn() {}},
    importScripts(...names) {
      for (const name of names) {
        vm.runInContext(fs.readFileSync(path.join(root, name), "utf8"), ctx, { filename: name });
      }
    }
  });
  ctx.self = ctx;
  ctx.addEventListener = () => {};
  ctx.importScripts("background.js");
  const store = ctx.AimReadStore;
  await vm.runInContext("mutationQueue", ctx);
  return { db, faults, store, send: runtime.sendMessage, main: () => db[store.STORE_KEY], journal: () => db[store.RECOVERY_KEY] };
}

const word = { word: "synthetic", date: "2025-01-01", memory_level: "B" };
const video = { season: 3, episode: 2, mode: "EN_SUB", round: 2, duration_minutes: 7 };
const open = data => data.review_tasks.filter(t => !t.reviewed && !t.archived);

test("two different Good requests on the same card produce exactly one successor", async () => {
  const { store, main } = await worker();
  await store.saveWord(word);
  const id = open(main())[0].id;
  await Promise.allSettled([store.completeReviewTask(id), store.completeReviewTask(id)]);
  assert.deepEqual(open(main()).map(t => t.review_stage), ["D1"]);
  assert.equal(main().review_tasks.length, 2);
  assert.equal(main().meta.storage_revision, 2);
});

for (const method of ["completeReviewTask", "markReviewTaskHard", "markReviewTaskAgain"]) {
  test("a stale D0 " + method + " cannot rewind D3 or erase history", async () => {
    const { store, main } = await worker();
    await store.saveWord(word);
    const id = open(main())[0].id;
    await store.completeReviewTask(id);
    await store.completeReviewTask(open(main())[0].id);
    assert.deepEqual(open(main()).map(t => t.review_stage), ["D3"]);
    const before = clone(main());
    await Promise.allSettled([store[method](id)]);
    assert.deepEqual(open(main()).map(t => t.review_stage), ["D3"]);
    assert.deepEqual(main(), before);
  });
}

test("normal Hard, Again and a full Good sequence remain usable", async () => {
  const { store, main } = await worker();
  await store.saveWord(word);
  const d0 = open(main())[0];
  await store.markReviewTaskHard(d0.id);
  assert.notEqual(open(main())[0].review_due_date, d0.review_due_date);
  await store.markReviewTaskAgain(d0.id);
  for (const stage of ["D1", "D3", "D7", "D14"]) {
    assert.deepEqual(open(main()).map(t => t.review_stage), [stage]);
    await store.completeReviewTask(open(main())[0].id);
  }
  assert.equal(open(main()).length, 0);
});

test("a dropped service worker reply does not duplicate word exposure; unrelated writes survive", async () => {
  const { store, main, faults } = await worker();
  faults.dropReply = true;
  await Promise.all([store.saveWord(word), store.saveVideoSession(video), store.saveReadingSession({word_count: 10})]);
  assert.equal(main().words[0].count, 1);
  assert.equal(main().video_sessions[0].duration_minutes, 7);
  assert.equal(main().reading_sessions[0].word_count, 10);
  assert.equal(main().meta.storage_revision, 3);
});

for (const checkpoint of ["beforeMain", "afterMain"]) {
  test("worker restarted at " + checkpoint + " commits Friends once", async () => {
    const {store, faults} = await worker();
    const save = s => s.requestBrokerOperation("SAVE_VIDEO_SESSION", video, {mutationId: "duplicate"});
    await save(store);
    const restarted = await worker(faults[checkpoint]);
    await save(restarted.store);
    assert.equal(restarted.main().video_sessions.length, 1);
    assert.equal(restarted.main().meta.storage_revision, 1);
    assert.equal(restarted.journal().state, "idle");
  });
}

test("a transient readback failure followed by a matching commit does not lock future saves", async () => {
  const {store, db, faults} = await worker();
  faults.failReadback = true;
  const save = s => s.requestBrokerOperation("SAVE_VIDEO_SESSION", video, {mutationId: "transient"});
  await save(store).catch(e => assert.equal(e.code, "READBACK_FAILED"));
  const restarted = await worker(db);
  await save(restarted.store);
  await restarted.store.saveWord(word);
  assert.equal(restarted.main().video_sessions.length, 1);
  assert.equal(restarted.main().meta.storage_revision, 2);
  assert.equal(restarted.journal().state, "idle");
});

test("a conflicting recovery marker blocks writes after restart", async () => {
  const {store, faults} = await worker();
  await store.saveVideoSession(video);
  const db = faults.afterMain;
  db[store.RECOVERY_KEY].state = "ambiguous";
  db[store.RECOVERY_KEY].last_error = { code: "READBACK_FAILED" };
  db[store.STORE_KEY].meta.last_mutation_id = "different";
  const before = clone(db[store.STORE_KEY]);
  const restarted = await worker(db);
  await assert.rejects(restarted.store.saveWord(word), {code: "RECOVERY_AMBIGUOUS"});
  assert.deepEqual(restarted.main(), before);
});

test("quota failure preserves records and does not resurrect the rejected save", async () => {
  const {store, db, main, faults} = await worker();
  await store.saveWord(word);
  const before = clone(main());
  faults.quota = true;
  await assert.rejects(store.saveVideoSession(video), {code: "QUOTA_EXCEEDED"});
  assert.deepEqual(main(), before);
  const restarted = await worker(db);
  await restarted.store.saveReadingSession({word_count: 11});
  assert.equal(main().video_sessions.length, 0);
  assert.equal(main().words[0].id, before.words[0].id);
});

test("a rescheduled but still open card rejects old Good, Hard and Again snapshots", async () => {
  const {store, main} = await worker();
  await store.saveWord(word);
  const shown = open(await store.getData())[0];
  await store.markReviewTaskHard(shown.id, shown);
  const after = clone(main());
  for (const method of ["completeReviewTask","markReviewTaskHard","markReviewTaskAgain"]) {
    await assert.rejects(store[method](shown.id, shown), {code: "STALE_REVIEW"});
    assert.deepEqual(main(), after);
  }
});

test("an ambiguous read cannot replay even if the base still matches", async () => {
  const {store, faults} = await worker();
  await store.saveVideoSession(video);
  const db = faults.beforeMain;
  db[store.RECOVERY_KEY].state = "ambiguous";
  db[store.RECOVERY_KEY].last_error = {code: "READBACK_FAILED"};
  const restarted = await worker(db);
  await assert.rejects(restarted.store.saveWord(word), {code: "RECOVERY_AMBIGUOUS"});
  assert.equal(restarted.main(), undefined);
});

async function sampleBackup() {
  const {store, main} = await worker();
  await store.saveWord({...word, original_sentence: "A synthetic example.", note: "合成笔记"});
  await store.completeReviewTask(open(main())[0].id);
  await store.saveReadingSession({word_count: 325, progress_percent: 47, active_duration_ms: 30500});
  await store.saveVideoSession({...video,date:"2025-01-02",study_time:"14:20",notes:"Demo"});
  await store.updateSetting("focus",true);
  const backup = clone(await store.currentBackup());
  assert.equal(backup.review_tasks.length, main().review_tasks.length);
  return backup;
}
const restore = (w, backup) => w.send({type:"AIMREAD_RESTORE_EMPTY", backup});
const legacy = ({checksum, settings, ...rest}) => ({...rest, plugin_version: "1.3.6.2"});

test("export, dry run, empty restore and restart preserve all collections and settings",async()=>{
  const backup = await sampleBackup();
  const fresh = await worker();
  const preview = await fresh.send({type:"AIMREAD_CHECK_BACKUP",backup});
  assert.equal(preview.ok,true);
  assert.deepEqual(fresh.db,{});
  assert.equal((await restore(fresh, backup)).ok,true);
  const frozen = clone(fresh.db);
  assert.equal((await restore(fresh, backup)).reason,"occupied");
  assert.deepEqual(fresh.db,frozen);
  const restarted = await worker(fresh.db);
  const second = clone(await restarted.store.currentBackup());
  for(const key of ["profiles","active_profile_id","settings",...fresh.store.collections]) assert.deepEqual(second[key],backup[key]);
  await restarted.store.completeReviewTask(open(restarted.main())[0].id);
  assert.equal(open(restarted.main())[0].review_stage,"D3");
});

test("1.3.6.2 complete v4 export restores without inventing saved settings",async()=>{
  const fresh = await worker();
  const backup = legacy(await sampleBackup());
  assert.equal((await restore(fresh,backup)).ok,true);
  assert.deepEqual(fresh.main().video_sessions,backup.video_sessions);
  assert.deepEqual(fresh.main().review_tasks,backup.review_tasks);
  assert.equal(Object.hasOwn(fresh.db,fresh.store.STORE_KEY+"Settings"), false);
});

test("restore refuses altered, partial, invalid, orphaned or duplicate data without writes",async()=>{
  const backup=await sampleBackup();
  const fresh=await worker();
  for(const bad of [
    {...backup,words:[]}, {...backup,settings:{focus:false,recall:false}},
    {...legacy(backup), date:"2025-01-01"}, {...legacy(backup), export_format_version:99},
    {...legacy(backup), words:[]}, {...legacy(backup), words:[...backup.words,...backup.words]},
    {...legacy(backup), video_sessions:undefined}, {...legacy(backup), profiles:[]},
    {...legacy(backup), review_tasks:[{...backup.review_tasks[0],review_stage:"D2"}]},
    {...legacy(backup), review_tasks:[{...backup.review_tasks[0],item_id:"missing"}]},
    {...legacy(backup), active_profile_id:"wrong"}, {...legacy(backup), video_sessions:[{season:1,episode:2}]}
  ]) {
    assert.equal((await restore(fresh,bad)).ok,false);
    assert.deepEqual(fresh.db,{});
  }
});

test("restore rechecks emptiness inside broker, rejects shared DOM messages and quota errors",async()=>{
  const backup=await sampleBackup();
  const fresh=await worker();
  fresh.faults.sender="https://aim-read.top/home";
  await assert.rejects(restore(fresh,backup));
  assert.deepEqual(fresh.db,{});
  delete fresh.faults.sender;
  fresh.faults.quota=true;
  assert.equal((await restore(fresh,backup)).reason,"unverified");
  assert.deepEqual(fresh.db,{});
  for(const pair of [[fresh.store.STORE_KEY+"Settings",{focus:false}],[fresh.store.RECOVERY_KEY,{state:"ambiguous"}],[fresh.store.STORE_KEY,{}]]) {
    const db=Object.fromEntries([pair]);
    const occupied=await worker(clone(db));
    assert.equal((await restore(occupied,backup)).reason,"occupied");
    assert.deepEqual(occupied.db,db);
  }
  const target=await worker();
  await target.store.getLibraryContext(); // the page has loaded before Save
  const result=await Promise.all([target.store.saveWord(word), restore(target,backup)]);
  assert.equal(result[1].reason,"occupied");
  assert.equal(target.main().video_sessions.length,0);
});

test("stats and duplicate identity rules preserve profile and original ID types",async()=>{
  const {store}=await worker();
  const backup=await sampleBackup();
  const data=store.normalizeData(backup);
  const [one,two]=data.review_tasks;
  one.id=123; two.id="123";
  assert.equal(store.applyBrokerOperation(data,"REPAIR_INTEGRITY").changed,false);
  two.id=123;
  assert.throws(()=>store.applyBrokerOperation(data,"REPAIR_INTEGRITY"),{code:"AMBIGUOUS_TARGET"});
  two.profile_id="p2";
  assert.equal(store.applyBrokerOperation(data,"REPAIR_INTEGRITY").changed,false);
  for (const row of store.buildDailyStats(data)) {
    const {updated_at, ...actual}=row;
    const {updated_at: ignored,...expected}=store.statsForDate(data,row.date);
    assert.deepEqual(actual,expected);
  }
});

test("a transient readback error is verified before reporting success, not returned as a failed save", async()=>{
  const {store,main,faults,journal}=await worker();
  faults.failReadback=true;
  await store.saveVideoSession(video);
  assert.equal(journal().state,"idle");
  assert.equal(main().meta.storage_revision,1);
  assert.equal(main().video_sessions.length,1);
});

test("legacy files with a missing D0 are rejected and idless Friends are retained as archive only", async()=>{
  const backup=legacy(await sampleBackup());
  const w=await worker();
  assert.equal((await restore(w,{...backup,review_tasks:[]})).reason,"invalid");
  assert.equal((await restore(w,{...backup,review_tasks:backup.review_tasks.filter(t=>t.reviewed)})).reason,"invalid");
  assert.deepEqual(w.db,{});
  await w.store.saveVideoSession(video);
  delete w.main().video_sessions[0].id;
  const {backup:archive,restorable}=await w.store.checkedBackup();
  assert.equal(restorable,false);
  assert.equal(archive.video_sessions.length,1);
  assert.equal("id" in archive.video_sessions[0],false);
});

test("worker restart can confirm a known committed write after a previous read fault only", async()=>{
  const source=await worker();
  await source.store.saveVideoSession(video);
  const db=source.faults.afterMain;
  const state=db[source.store.RECOVERY_KEY];
  state.state="ambiguous";
  state.last_error={code:"READBACK_FAILED"};
  const mismatch=clone(db);
  mismatch[source.store.RECOVERY_KEY].last_error.code="READBACK_MISMATCH";
  const refused=await worker(mismatch);
  await assert.rejects(refused.store.saveWord(word),{code:"RECOVERY_AMBIGUOUS"});
  const verified=await worker(db);
  assert.equal(verified.journal().state,"idle");
  await verified.store.saveWord(word);
  assert.equal(verified.main().video_sessions.length,1);
  assert.equal(verified.main().meta.storage_revision,2);
});

test("concurrent restore requests serialize and an occupied destination never changes",async()=>{
  const target=await worker(), file=await sampleBackup();
  const results=await Promise.all([restore(target,file),restore(target,file)]);
  assert.deepEqual(results.map(r=>r.ok),[true,false]);
  assert.equal(results[1].reason,"occupied");
  assert.equal(target.main().words.length,1);
  assert.equal(target.main().meta.storage_revision,1);
});
