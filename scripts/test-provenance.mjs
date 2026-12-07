import assert from "node:assert/strict";
import { articleFingerprint, getProvenance, renderProvenance } from "./provenance.mjs";

const entry = { title: "A test", dek: "Intro", body: ["One paragraph."] };
const event = (kind, actor, date, version="1.0.0", detail="Test change") =>
  ({ kind, actor, date, version, detail, evidence:"test-evidence" });
const write = event("write","Elara","2026-12-05");
const edit = event("edit","Robin Leonard","2026-12-06T01:00:00Z");
const approve = event("approve","Tobi Webster","2026-12-06T02:00:00Z");
const ledger = { origin:"ai-generated", writer:"Elara", version:"1.0.0", fingerprint:articleFingerprint(entry) };
const result = (events, overrides) => getProvenance({ kind:"article", entry, ledger:{ ...ledger, events, ...overrides } });
assert.equal(result([]).badge,null,"configuration alone is not evidence of writing");
assert.equal(result([write]).badge,"100% AI Generated");
assert.equal(result([write,edit]).badge,"AI Generated | Human Edited");
assert.equal(result([write,edit,approve]).badge,"AI Generated | Human Approved");
assert.equal(result([write,edit,{ ...approve, version:"0.9.0" }]).badge,"AI Generated | Human Edited");
assert.equal(result([write,edit,approve],{ fingerprint:articleFingerprint({ ...entry, body:["Changed"] }) }).badge,null);
assert.equal(result([write,edit,{ ...approve, date:"2026-12-06" }]).badge,"AI Generated | Human Edited");
assert.equal(result([write,{...edit, date:"2026-12-06"},{ ...approve, date:"2026-12-06" }]).badge,"AI Generated | Human Edited");
assert.equal(result([write,edit,{ ...approve, evidence:null }]).badge,"AI Generated | Human Edited");
assert.equal(result([write,edit,{ ...approve, actor:"Elara" }]).badge,"AI Generated | Human Edited");
assert.equal(result([event("write","Robin Leonard","2026-12-05"),event("assist","Elara","2026-12-06")],{ origin:"human-written",writer:"Robin Leonard" }).badge,"Human Written | AI Assisted");
assert.deepEqual(result([write,edit,approve]).events.map(e => e.kind),["approve","edit","write"]);
const html = renderProvenance({ kind:"article", entry, ledger:{ ...ledger, events:[write,edit,approve] } });
assert.match(html, /Robin Leonard[\s\S]*Tobi Webster[\s\S]*Elara/);
assert.match(html, /Human approval applies to version 1\.0\.0 only/);
assert.match(html, /<details/);
const legacy = renderProvenance({ kind:"article", entry });
assert.match(legacy, /No dated changes are recorded/);
assert.match(legacy, /Existing article credit/);
assert.doesNotMatch(legacy,/Elara|AI Generated\s*\|\s*Human Approved/);
const episode = renderProvenance({ kind:"episode", entry:{ videoId:"published" },
  ledger:{ videoId:"published", events:[approve,event("assist","Elara","2026-12-06")] } });
assert.match(episode, /Podcast hosts/);
assert.match(episode, /AI contribution · Elara/);
assert.doesNotMatch(episode, /Human approved|100% AI Generated/);
assert.doesNotMatch(renderProvenance({ kind:"episode", entry:{ videoId:"published" },
  ledger:{ videoId:"other", events:[event("assist","Elara","2026-12-06")] } }), /Elara/);
const escaped = renderProvenance({ kind:"article", entry, siteEvents:[
 { kind:"record",date:"2026-09-01",detail:"<script>bad()</script>" },
 { kind:"record",date:"2026-02-30",detail:"invalid date" },
] });
assert.doesNotMatch(escaped,/<script>|invalid date/);
assert.match(escaped,/&lt;script&gt;/);


const historical = getProvenance({kind:"article",entry, ledger:{...ledger,events:[write]}, archive:[
  {version:"0.9.0",fingerprint:articleFingerprint({...entry,body:["Earlier"]}),events:[{...approve,version:"0.9.0"}]}]});
assert.equal(historical.badge,"100% AI Generated");
assert.equal(historical.credits.approver.length,0);
assert.equal(historical.events.find(e=>e.kind==="approve").version,"0.9.0");

assert.match(renderProvenance({kind:"episode", entry:{videoId:"published"}, siteEvents:[
 {kind:"release",date:"2026-08-10T12:27:21+00:00",detail:"Episode release."}
]}), /datetime="2026-08-10"/);
console.log("AWA provenance: writing, editing, versioned approval, legacy dates, escaping and episode separation passed.");
