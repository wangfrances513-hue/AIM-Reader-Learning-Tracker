"use strict";
// Production worker and API, synthetic in-memory Chrome store and controllable clock.
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const fixture = fs.readFileSync(path.join(__dirname, "storage-broker.test.js"), "utf8")
  .split('\ntest("two different Good')[0].replace("vm.createContext({ chrome,", "vm.createContext({ Date: Clock, chrome,");
let now;
class Clock extends Date {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
}
const {worker, open} = new Function("require","__dirname","process","Clock",fixture + "\nreturn {worker,open}")(
  require, __dirname, process, Clock);
const start = day => { now = Date.parse(day + "T10:00:00"); };
const capture = (h, memory_level = "B") => h.store.saveWord({word:"meadow",memory_level});
const good = "completeReviewTask", hard = "markReviewTaskHard", again = "markReviewTaskAgain";
async function grade(h, action = good) {
  const tasks = open(await h.store.getData());
  assert.equal(tasks.length, 1);
  await h.store[action](tasks[0].id, tasks[0]);
}
function oldFile(h) {
  const file = structuredClone(h.store.buildExportPayload(h.main()));
  file.plugin_version = "1.3.6.2";
  for (const row of file.review_tasks) {
    for (const field of ["graded_memory_level", "cycle_id", "cycle_anchor", "predecessor_task_id"]) delete row[field];
  }
  return file;
}
async function restore(backup, valid = true) {
  const h = await worker();
  for (const type of ["AIMREAD_CHECK_BACKUP", "AIMREAD_RESTORE_EMPTY"]) {
    const reply = await h.send({type, backup});
    assert.equal(reply.ok, valid, type);
    if (!valid || type === "AIMREAD_CHECK_BACKUP") assert.deepEqual(h.db, {});
  }
  if (!valid) return;
  assert.deepEqual(h.main().review_tasks, structuredClone(backup.review_tasks));
  const boot = await worker(h.db);
  assert.equal((await boot.store.checkedBackup()).restorable, true);
  return boot;
}

test("a later exposure cannot lend the prior date to a recaptured root after Again or Hard", async () => {
  for (const action of [again, hard]) {
    start("2024-05-06");
    const h = await worker();
    await capture(h); await capture(h);
    for (let i = 0; i < 5; i++) await grade(h);
    start("2026-12-26"); await capture(h);
    now += 180000; await grade(h, action);
    now += 60000; await capture(h);
    const valid = oldFile(h), wrong = structuredClone(valid);
    open(wrong)[0].created_date = "2024-05-06";
    await restore(wrong, false);
    const live = await restore(valid);
    live.main().review_tasks = wrong.review_tasks;
    const before = structuredClone(live.db);
    for (const attempt of [good, again, hard]) {
      await assert.rejects(grade(live, attempt), {code:"REVIEW_CHAIN_UNKNOWN"});
      assert.deepEqual(live.db, before);
    }
    assert.equal((await live.store.checkedBackup()).restorable, false);
    const legal = await restore(valid);
    start("2027-01-12"); await grade(legal);
    const [task] = open(legal.main());
    assert.equal(task.cycle_anchor, "2026-12-26");
    assert.equal(task.review_due_date, new Date((action === again ? "2026-12-29" : "2026-12-27") + "T09:00:00").toISOString());
    await restore(await legal.store.currentBackup());
  }
});

test("reopening on the same day after early Good, by edit or recapture, survives all short/full pairs", async () => {
  for (const a of [1,5]) for (const b of [1,5]) {
    start("2026-12-20");
    const h = await worker();
    for (const [i, n] of [a,b].entries()) {
      now += 10000; await capture(h);
      if (n === 1) {
        if (!i) await h.store.updateRecord("words", h.main().words[0].id, {memory_level:"C"});
        else await capture(h, "C");
      }
      for (let j = 0; j < n; j++) { now += 5000; await grade(h); }
      assert.equal(open(h.main()).length, 0);
      assert.equal(h.main().review_tasks.at(-1).graded_memory_level, n === 1 ? "C" : "B");
      await restore(await h.store.currentBackup());
    }
    const legacy = await restore(oldFile(h));
    now += 30000; await capture(legacy); await grade(legacy);
    assert.equal(open(legacy.main())[0].review_stage, "D1");
    await restore(await legacy.store.currentBackup());
  }
});

test("the C decision belongs to the actual grade, including interrupted and retried final writes", async () => {
  start("2026-10-01");
  const h = await worker(); await capture(h); await grade(h); await grade(h);
  await capture(h, "C"); await grade(h);
  assert.equal(h.main().review_tasks.at(-1).review_stage, "D3");
  start("2026-11-01"); await capture(h);
  for (let i = 0; i < 4; i++) await grade(h);
  const w = await restore(await h.store.currentBackup());
  const before = structuredClone(w.main());
  w.faults.quota = true;
  await assert.rejects(grade(w));
  assert.deepEqual(w.main(), before);
  const clean = await worker(w.db);
  clean.faults.dropReply = true;
  await grade(clean);
  const after = await restore(await clean.store.currentBackup());
  assert.equal(open(after.main()).length, 0);
  assert.equal(after.main().review_tasks.length, 8);
  for (const field of ["A", "invalid", null]) {
    const corrupt = structuredClone(after.store.buildExportPayload(after.main()));
    corrupt.plugin_version = "1.3.6.2";
    corrupt.review_tasks[2].graded_memory_level = field;
    await restore(corrupt, false);
  }
});

test("after a short C cycle, Again before Good still opens a separate cycle", async () => {
  start("2026-09-01");
  const h = await worker(); await capture(h); await capture(h,"C"); await grade(h);
  start("2026-10-01");
  await capture(h); await grade(h,again); now += 3000; await capture(h);
  const live = await restore(oldFile(h));
  await grade(live);
  assert.equal(open(live.main())[0].cycle_id, live.main().review_tasks[1].id);
  const legacy = await restore(oldFile(live));
  await grade(legacy);
  assert.equal(open(legacy.main())[0].review_stage,"D7");
  await restore(await legacy.store.currentBackup());
});

test("an unsigned Again root with two possible civil days must not silently choose one", async () => {
  const first = "2026-12-25", second = "2026-12-26";
  now = Date.parse(first+"T00:15:00Z");
  const h = await worker();
  const save = date => h.store.saveWord({word:"shore",date});
  await save(first); await save(first);
  for (let i=0;i<5;i++) await grade(h);
  now = Date.parse(second+"T00:15:00Z");
  await save(second); await grade(h,again); now += 60000; await save(second);
  await restore(await h.store.currentBackup());
  const legacy = oldFile(h);
  // Both dates have a spare exposure and are reachable in UTC−12…+14.
  await restore(legacy,false);
  open(legacy)[0].created_date = first;
  await restore(legacy,false);
});

// Optional independent synthetic evidence. Never point this at a personal library.
if (process.env.AIM_CYCLE_FIXTURES) {
  for (const [name, valid] of Object.entries({
    "valid":true, "wrong-cycle":false, "rc4-before-D14":true, "stable-after-D14":true,
    "rc4-cycle1-after":true, "rc4-cycle2-before":true, "stable-cycle2-after":true, "stable-D1-Again":true,
    "rc3-cross-cycle-input":false, "rc3-invalid-input":false, "rc3-valid-cycle-input":true, "rc3-valid-input":true
  })) test("frozen synthetic v4 " + name, async () => {
    start("2026-12-31");
    const file = JSON.parse(fs.readFileSync(path.join(process.env.AIM_CYCLE_FIXTURES,name+".json"),"utf8"));
    const h = await restore(file, valid);
    if (!valid) return;
    const [prior] = open(h.main());
    if (!prior) {
      const {word, original_sentence} = h.main().words[0];
      await h.store.saveWord({word,original_sentence,memory_level:"B"});
      assert.equal(h.main().words.length,1);
    }
    await grade(h);
    if (name === "valid") assert.equal(open(h.main())[0].review_due_date, new Date("2026-12-29T09:00:00").toISOString());
    if (["rc4-before-D14","rc4-cycle2-before"].includes(name)) assert.equal(open(h.main()).length,0);
    await restore(await h.store.currentBackup());
  });
}

test("a later D1 Good cannot retroactively join an earlier C closure to the next Again root", async()=>{
  start("2026-10-01");
  const h=await worker();
  await capture(h);await grade(h);
  start("2026-10-02");await capture(h,"C");await grade(h);
  start("2026-11-01");await capture(h);await grade(h,again);now+=60000;await capture(h);
  for (const d of [2,4,8,15]) {
    start("2026-11-"+String(d).padStart(2,"0"));
    await grade(h);
  }
  const file=oldFile(h);
  const next=await restore(file);start("2026-11-16");
  await capture(next);await grade(next);
  assert.equal(open(next.main())[0].cycle_anchor,"2026-11-16");
  const wrong=structuredClone(file);
  for(const row of wrong.review_tasks.slice(2))row.created_date="2026-10-01";
  await restore(wrong,false);
  const noEvidence=structuredClone(file);
  delete noEvidence.words[0].daily_exposures["2026-11-01"];
  await restore(noEvidence,false);
  await restore(await next.store.currentBackup());
});

for (const stop of [1, 3, 7]) {
  test("legacy D" + stop + " closed on C, recaptured the same evening and graded past that stage", async () => {
    const h = await worker();
    const evening = n => { now = new Date(2026, 10, 1 + n, 21, 10).getTime(); };
    evening(0);
    await capture(h);
    for (const stage of [0, 1, 3, 7]) {
      evening(stage);
      if (stage === stop) {
        await capture(h, "C");
        now += 60000;
        await grade(h);
        break;
      }
      await grade(h);
    }
    const first = h.main().review_tasks.length;
    now += 9 * 60000;
    await capture(h);
    const root = open(h.main())[0];
    now += 3 * 60000;
    await grade(h, again);
    now += 60000;
    await capture(h);
    const wrong = oldFile(h);
    open(wrong)[0].created_date = wrong.words[0].date;
    await restore(wrong, false);

    for (const stage of [1, 3, 7, 14]) {
      evening(stop + stage);
      const file = oldFile(h);
      // Every possible cutover must allow the next Good, including the one
      // that adds the prior closing stage to the word's cumulative summary.
      const migrated = await restore(file);
      await grade(migrated);
      const graded = migrated.main().review_tasks.at(stage === 14 ? -1 : -2);
      assert.equal(graded.cycle_id, root.id);
      assert.equal(graded.cycle_anchor, root.created_date);
      await restore(await migrated.store.currentBackup());
      await grade(h);
    }
    const finished = oldFile(h);
    const reopened = await restore(finished);
    await capture(reopened);
    await grade(reopened);
    assert.equal(open(reopened.main())[0].review_stage, "D1");
    await restore(await reopened.store.currentBackup());
    for (const change of [
      f => { f.review_tasks[first].created_date = f.words[0].date; },
      f => { f.review_tasks[first + 1].created_date = f.words[0].date; },
      f => { f.review_tasks[first - 1].graded_memory_level = "B"; },
      f => { f.review_tasks[first + 1].predecessor_task_id = f.review_tasks[0].id; },
      f => { delete f.words[0].daily_exposures[root.created_date]; }
    ]) {
      const damaged = structuredClone(finished);
      change(damaged);
      await restore(damaged, false);
    }
  });
}

test("an inherited D3 date cannot resolve two possible exposure days at a legacy restart", async () => {
  const h = await worker();
  const save = (date, memory_level = "B") => h.store.saveWord({word:"shore", date, memory_level});
  start("2026-11-01");
  await save("2026-11-01");
  await grade(h);
  now = Date.parse("2026-11-03T23:55:00Z");
  await save("2026-11-03", "C");
  await grade(h);
  now = Date.parse("2026-11-04T00:05:00Z");
  await save("2026-11-04");
  await grade(h, again);
  now += 60000;
  await save("2026-11-04");
  start("2026-11-06");
  await grade(h);
  assert.equal(open(h.main())[0].review_stage, "D3");
  await restore(await h.store.currentBackup());
  await restore(oldFile(h), false);
});

for (const earlier of ["earlier Again", "completed round", "same-day closure"]) {
  test("two short legacy rounds ending in C after " + earlier, async () => {
    const h = await worker();
    const at = d => { now = new Date(2026, 10, d, 21, 10).getTime(); };
    const finish = async () => {
      await h.store.updateRecord("words", h.main().words[0].id, {memory_level:"C"});
      now += 60000;
      await grade(h);
      now += 8 * 60000;
    };
    if (earlier === "completed round") {
      at(1);
      await capture(h);
      for (const d of [1, 2, 4, 8, 15]) { at(d); await grade(h); }
    }
    at(20); await capture(h); now += 60000; await grade(h);
    if (earlier === "earlier Again") {
      at(21); await grade(h); at(23); await grade(h, again); at(24);
    } else if (earlier === "completed round") at(21);
    await finish();
    await capture(h); now += 60000; await grade(h, again);
    const root = open(h.main())[0];
    const mid = await restore(oldFile(h));
    at(25); await finish();
    const old = oldFile(h);
    const live = await restore(old);
    if (earlier !== "same-day closure") {
      const wrong = structuredClone(old);
      wrong.review_tasks.at(-1).created_date = "2026-11-01";
      await restore(wrong, false);
    }
    await mid.store.updateRecord("words", mid.main().words[0].id, {memory_level:"C"});
    await grade(mid);
    for (const w of [live, mid]) {
      at(28); await capture(w);
      assert.equal(w.main().review_tasks.at(-2).id, root.id);
      now += 60000; await grade(w);
      assert.equal(open(w.main())[0].review_stage, "D1");
      assert.equal(open(w.main())[0].cycle_anchor, "2026-11-28");
      await restore(await w.store.currentBackup());
    }
  });
}

test("preserve a proven legacy Again capture before replacing the last encounter", async () => {
  const h = await worker();
  now = Date.parse("2026-11-20T12:00:00Z");
  await capture(h); now += 60000; await grade(h);
  now = Date.parse("2026-11-21T12:00:00Z");
  await capture(h,"C"); now += 60000; await grade(h);
  now += 8 * 60000;
  await capture(h); now += 60000; await grade(h,again);
  now = Date.parse("2026-11-22T12:00:00Z");
  await capture(h,"C"); now += 60000; await grade(h);
  const old = oldFile(h);
  const live = await restore(old);
  now += 8 * 60000;
  await capture(live);
  const root = live.main().review_tasks.at(-2);
  assert.equal(root.id, old.review_tasks.at(-1).id);
  assert.equal(root.cycle_id, root.id);
  assert.equal(root.cycle_anchor, old.review_tasks.at(-1).created_date);
  assert.equal(root.predecessor_task_id, null);
  await grade(live);
  await restore(await live.store.currentBackup());
});
