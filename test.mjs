import { test } from "node:test";
import assert from "node:assert/strict";
import { estimateVoice, planVoices } from "./mod.ts";
import { readFileSync } from "node:fs";
const block = "elevenlabs/text-to-speech-turbo-2-5";
const prop = "elevenlabs/text-to-speech-v4-turbo";
const estimate = (text, model = block) => estimateVoice({model,text});
const text = "文".repeat(999) + "𠮷";
const demo = [{model:block,text},{model:block,text:text+"。"},{model:prop,text:"Ready"}];
test("a supplementary character fits, punctuation crosses the block", () => {
  assert.equal(text.length,1001);
  assert.deepEqual(estimate(text),{characters:1000,credits:"6",blockHeadroom:0});
  assert.deepEqual(estimate(text+"。"),{characters:1001,credits:"12",blockHeadroom:999});
});
test("mixed model cap, including equality", () => {
  const batch=planVoices(demo,"18");
  assert.equal(batch.totalCredits,"18.028");
  assert.equal(batch.firstOverBudget,2);
  assert.equal(planVoices(demo,"18.028000").firstOverBudget,null);
  assert.equal(planVoices(demo,"18.027999").firstOverBudget,2);
  assert.equal(planVoices(demo,"0").firstOverBudget,0);
  assert.equal(planVoices(demo).firstOverBudget,null);
  assert.ok(!JSON.stringify(batch).includes("Ready"));
});
test("empty plan",()=>assert.deepEqual(planVoices([],"0"),{clips:[],totalCredits:"0",firstOverBudget:null}));
test("sample table and per-job rounding",()=>{
  for (const [n,b,p] of [[999,"6","5.5944"],[1000,"6","5.6"],[1001,"12","5.6056"]]){
    assert.equal(estimate("a".repeat(n)).credits,b);
    assert.equal(estimate("a".repeat(n),prop).credits,p);
  }
  for (const [model,total] of [[block,"12"],[prop,"5.6"]]) {
    assert.equal(planVoices(Array(2).fill({model,text:"a".repeat(500)})).totalCredits,total);
  }
});
test("tags, combining marks, emoji and newlines remain as typed",()=>{
  for (const [s,n] of [["e\u0301",2],["é",1],[" 👩‍💻 ",5],["\r\n",2],["[whispers] 𠮷",12]]){
    assert.equal(estimate(s,prop).characters,n);
    assert.equal(estimate(s,prop).blockHeadroom,null);
  }
});
test("limit in code points",()=>{
  for(const [m,n,c] of [[block,5000,"30"],[prop,10000,"56"]]){
    assert.equal(estimate("𠮷".repeat(n),m).credits,c);
    assert.throws(()=>estimate("𠮷".repeat(n+1),m),RangeError);
  }
});
test("invalid text or model",()=>{
  for(const t of [1,null,"\udfff","a\ud800"])assert.throws(()=>estimate(t),TypeError);
  assert.throws(()=>estimate(""),RangeError);
  assert.throws(()=>estimate("hello","unlisted"),TypeError);
  assert.throws(()=>planVoices([undefined]),TypeError);
});
test("invalid limits",()=>{
  for(const limit of ["","-1","+2"," 2","1e2","1.0000001",null,0,"2.","2\n"]){
    assert.throws(()=>planVoices(demo,limit),TypeError);
  }
});
test("no rounding drift over many clips",()=>{
  assert.equal(planVoices(Array(10000).fill({model:prop,text:"a"}),"56").totalCredits,"56");
});
test("public metadata and unique source",()=>{
  const load=name=>readFileSync(new URL(name,import.meta.url),"utf8");
  const cfg=JSON.parse(load("jsr.json"));
  assert.equal(cfg.exports,"./mod.ts");
  for (const file of cfg.publish.include) assert.ok(load(file).length>0);
  assert.deepEqual(load("README.md").match(/https:\/\/[^)\s]+/g),["https://vezapi.com/models/elevenlabs/#pricing"]);
});
