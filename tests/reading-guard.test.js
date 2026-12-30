"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {fixture,select}=require("./reader-fixture.js");
test("rapid Save Reading clicks create one session and leave manual overrides intact", async () => {
  const f = fixture();
  f.fill();
  f.type("time","3");
  f.fields.time.dataset.durationEdited = "true";
  const clicks = [f.click(), f.click()];
  assert.equal(f.requests.length, 1);
  f.commit();
  await Promise.all(clicks);
  const rows = f.h.state.data.reading_sessions;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].progress_percent, 42);
  assert.equal(rows[0].progress_percent_source, "manual");
  assert.equal(rows[0].effective_duration_ms, 180000);
  await f.click("save-reading", 2);
  assert.equal(f.requests.length, 1);
});

test("an untouched Reading form cannot adopt a labeled page value",async()=>{
  const f=fixture();f.page.progress=80;await f.click();
  assert.equal(f.requests.length,0);assert.equal(f.fields.progress.value,"");
});
test("URL change without a navigation event cannot submit a stale form",async()=>{
  const f=fixture();f.fill("a","Held");
  f.navigate("/daily-feed/b",null);await f.click();
  assert.equal(f.requests.length,0);assert.equal(f.fields.title.value,"");
  f.navigate("/daily-feed/a","popstate");
  assert.equal(f.fields.title.value,"Held");
});
test("navigation isolates A and B and preserves the A draft on return",async()=>{
  const f=fixture();f.fill("a","A draft",31);
  f.navigate("/daily-feed/b");await f.click();
  assert.equal(f.requests.length,0);f.fill("b","B draft",82);
  f.navigate("/daily-feed/a","popstate");
  assert.equal(f.fields.title.value,"A draft");
  const done=f.click();assert.equal(f.requests[0].payload.article_id,"a");
  f.commit();await done;
  f.navigate("/daily-feed/b");assert.equal(f.fields.title.value,"B draft");
});

test("late save acknowledgement cannot reset the next article's clock or change the active tab", async () => {
  const f = fixture();
  f.fill();
  const done = f.click();
  f.h.state.selectedTab = "words";
  f.navigate("/daily-feed/b", "popstate");
  let resets = 0;
  f.h.state.readingActivityClock = { reset() { resets++; }, setVisible() {}, setFocused() {} };
  f.commit();
  await done;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(resets, 0);
  assert.equal(f.h.state.selectedTab, "words");
});

test("cleanup removes both route handlers and repeated installation is safe", () => {
  const f = fixture();
  f.h.installRouteChangeHandling();
  f.h.cleanupTransientRuntime();
  const identity = f.h.state.routeIdentity;
  f.navigate("/daily-feed/b", "popstate");
  f.navigate("/daily-feed/c");
  assert.equal(f.h.state.routeIdentity, identity);
});

test("home overview does not enter reading history, the review and history actions remain", async () => {
  for (const route of ["/home", "/home/"]) {
    const f = fixture(route);
    assert.match(f.body.html, /Reading history/);
    assert.doesNotMatch(f.body.html, /data-action="save-reading"/);
    f.h.state.selectedTab = "today";
    f.h.renderToday();
    assert.match(f.body.html, /open-review-sidecar/);
    assert.match(f.body.html, /打开文章/);
    assert.doesNotMatch(f.body.html, /data-action="save-reading"/);
    await f.click();
    assert.equal(f.requests.length, 0);
  }
});

test("failed save reports uncertainty, retains draft and releases the lock for retry", async () => {
  const f = fixture();
  f.fill("a","Keep this");
  const first = f.click();
  assert.equal(f.button.disabled, true);
  f.requests[0].reject(new Error("Quota"));
  await first;
  assert.match(f.toast.textContent, /not confirmed/);
  assert.equal(f.button.disabled, false);
  assert.equal(f.fields.title.value, "Keep this");
  const retry = f.click();
  f.commit(1);
  await retry;
  assert.equal(f.h.state.data.reading_sessions.length, 1);
});

test("a loading article cannot save placeholder text, then a ready article can be saved", async () => {
  const f = fixture();
  f.page.loading = true;
  await f.click();
  assert.equal(f.requests.length, 0);
  f.page.loading = false;
  f.fill("a","Manual",10);
  const done = f.click();
  f.commit();
  await done;
  assert.equal(f.h.state.data.reading_sessions.length, 1);
});

test("URL changes before the DOM, even with no draft, cannot attach A to B", async () => {
  const f = fixture();
  f.navigate("/daily-feed/b");
  const pending = f.click();
  assert.equal(f.requests.length, 0);
  await pending;
  f.page.title = "Synthetic B";
  f.page.count = 2000;
  // A heading and word count can change before the old text is replaced.
  const partial = f.click();
  assert.equal(f.requests.length, 0);
  await partial;
  f.page.prose = "New article B. ";
  f.fill("b","Manual B",20);f.type("count",2000);
  const done = f.click();
  assert.equal(f.requests[0].payload.source_title, "Manual B");
  assert.equal(f.requests[0].payload.article_id, "b");
  assert.equal(f.requests[0].payload.word_count, 2000);
  f.commit();
  await done;
});

test("a long-lived shimmer is not proof the new article is ready", async () => {
  const f = fixture();
  f.page.loading = true;
  f.h.state.routeLoadingStartedAt = 0;
  const pending = f.click();
  assert.equal(f.requests.length, 0);
  await pending;
});
