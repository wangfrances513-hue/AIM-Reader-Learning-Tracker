"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {fixture}=require("./reader-fixture.js");

test("a page cannot supply an unconfirmed endpoint, count or title on direct load or after navigation",async()=>{
  for(const label of ["Reading progress 80%","已看 37%","阅读进度：90%","Sales rose 98%"]){
    const f=fixture();f.article.innerText=label;
    for(const path of [null,"/daily-feed/b","/daily-feed/a"]){
      if(path)f.navigate(path);
      await f.click();
      assert.equal(f.requests.length,0);
      for(const key of ["progress","count","url","title","time"])assert.equal(f.fields[key].value,"");
    }
    f.fill("a","Manual",31);
    const pending=f.click();assert.equal(f.requests[0].payload.progress_percent,31);
    f.commit();await pending;
  }
});

test("A -> B -> A retains title and time without borrowing 87% or a later reading",async()=>{
  const f=fixture();f.fill("a","Draft",null);f.type("time",4);f.navigate("/daily-feed/b");
  f.page.progress=87;f.navigate("/daily-feed/a","popstate");await f.click();
  f.page.progress=37;await f.click();
  assert.equal(f.requests.length,0);assert.equal(f.fields.progress.value,"");
  f.enterProgress(37);const pending=f.click();
  const {source_title,effective_duration_ms,progress_percent_source,progress_percent}=f.requests[0].payload;
  assert.deepEqual([source_title,effective_duration_ms,progress_percent_source,progress_percent],["Draft",240000,"manual",37]);
  f.commit();await pending;
});

test("untrusted edits cannot replace individual trusted fields",async()=>{
  for(const key of ["title","url","progress","time","count","status","round"]){
    const f=fixture();f.fill();f.type(key,"88",false);f.type("round"===key?"title":"round","test");
    await f.click();assert.equal(f.requests.length,0,key);
  }
});

test("explicit zero survives, out-of-range progress and non-HTTP source are refused",async()=>{
  const f=fixture();f.fill();
  for(const raw of ["","101","-1","NaN","Infinity"]){f.enterProgress(raw);await f.click();assert.equal(f.requests.length,0)}
  f.enterProgress(0);f.type("url","file:///tmp/example");await f.click();assert.equal(f.requests.length,0);
  f.type("url","");const done=f.click();
  const row=f.requests[0].payload;
  assert.equal(row.progress_percent,0);assert.equal(row.source_url,"");assert.equal(row.article_id,"");
  f.commit();await done;
});
