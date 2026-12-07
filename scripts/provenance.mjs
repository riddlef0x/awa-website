import { createHash } from "node:crypto";

const humans = new Set(["Robin Leonard", "Tobi Webster"]);
const esc = (str) => String(str).replace(/[&<>"']/g, (char) =>
  ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char]);
const meta = {
  release: { label: "Released", icon: "M5 3l14 9-14 9z" },
  record: { label: "Site record", icon: "M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8m-8 4h8" },
  write: { label: "Written", icon: "M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8m-8 4h8" },
  assist: { label: "AI contribution", icon: "M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z" },
  edit: { label: "Human edited", icon: "M14 5l5 5M4 16l-1 5 5-1L20 8a3.5 3.5 0 0 0-5-5z" },
  approve: { label: "Human approved", icon: "m5 12 4 4L19 6" },
};
export const ELARA_AVATAR = "/elara-editorial.webp";
const dates = new Intl.DateTimeFormat("en-NZ", { dateStyle: "long", timeZone: "UTC" });
function publicDate(input) {
  if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(input)
    || !Number.isFinite(Date.parse(input))) return null;
  const date = input.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(date + "T00:00:00Z");
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== date) return null;
  return date;
}

const validVersion = (s) => typeof s === "string" && /^[\w.-]{1,30}$/.test(s);
const at = (entry) => Date.parse(entry.date);
const versionsBefore = (archive, version) => (Array.isArray(archive) ? archive : []).flatMap(record => {
  if (!validVersion(record?.version) || record.version === version || !/^[0-9a-f]{64}$/.test(record.fingerprint)
    || !Array.isArray(record.events)) return [];
  return record.events.filter(e => e?.version === record.version && publicDate(e.date)
    && typeof e.detail === "string" && e.detail.trim() && typeof e.evidence === "string" && e.evidence.trim()
    && ((["write","assist"].includes(e.kind) && e.actor === "Elara")
      || (["write","edit","approve"].includes(e.kind) && humans.has(e.actor))));
});

export const articleFingerprint = ({ title, dek, body }) =>
  createHash("sha256").update(JSON.stringify([title, dek, body])).digest("hex");

// Only exact text versions can carry article edits or approvals. A YouTube ID
// is not an immutable media fingerprint, so episode pages never infer approval
// of the media from its listing. Episode assistance can be credited separately
// when a dated scope and evidence event identifies the actual contribution.
export function getProvenance({ kind, entry, siteEvents = [], ledger = null, archive = [] }) {
  const isArticle = kind === "article";
  const exactVersion = isArticle && ledger?.fingerprint === articleFingerprint(entry)
    && validVersion(ledger.version);
  const episodeAssist = !isArticle && ledger?.videoId === entry.videoId;
  const versionEvents = (exactVersion || episodeAssist) && Array.isArray(ledger.events) ? ledger.events : [];
  const recorded = versionEvents.filter((e) => publicDate(e?.date) && typeof e.detail === "string" && e.detail.trim()
    && typeof e.evidence === "string" && e.evidence.trim()
    && ((e.kind === "assist" && e.actor === "Elara")
      || (exactVersion && e.kind === "write" && (e.actor === "Elara" || humans.has(e.actor)))
      || (exactVersion && (e.kind === "edit" || e.kind === "approve") && humans.has(e.actor)))
    && (!exactVersion || e.version === ledger.version));
  const isAiDraft = exactVersion && ledger.origin === "ai-generated" && ledger.writer === "Elara"
    && recorded.some(e => e.kind === "write" && e.actor === "Elara");
  const humanWriter = exactVersion && ledger.origin === "human-written" && humans.has(ledger.writer)
    && recorded.some(e => e.kind === "write" && e.actor === ledger.writer) ? ledger.writer : null;
  const lastEdit = recorded.filter(e => e.kind === "edit").sort((a,b) => at(b)-at(a))[0];
  const approvals = recorded.filter(e => e.kind === "approve" && (!lastEdit
    || (publicDate(e.date) !== publicDate(lastEdit.date)
      ? publicDate(e.date) > publicDate(lastEdit.date)
      : e.date.includes("T") && lastEdit.date.includes("T") && Date.parse(e.date) > Date.parse(lastEdit.date))));
  // Date-only evidence cannot order same-day events.
  const edited = Boolean(lastEdit);
  const approved = approvals.length > 0;
  const qualified = recorded.filter(e => e.kind !== "approve" || approvals.includes(e));
  const events = [...siteEvents, ...(isArticle ? versionsBefore(archive, ledger?.version) : []), ...qualified].filter(e => meta[e?.kind] && publicDate(e.date)
    && typeof e.detail === "string" && e.detail.trim())
    .sort((a,b) => at(b)-at(a));
  const badge = isAiDraft
    ? (approved ? "AI Generated | Human Approved" : edited ? "AI Generated | Human Edited" : "100% AI Generated")
    : (humanWriter && qualified.some(e=>e.kind==="assist") ? "Human Written | AI Assisted" : null);
  return {
    badge,
    version: exactVersion ? ledger.version : null,
    credits: {
      editor: [...new Set(qualified.filter(e=>e.kind==="edit").map(e=>e.actor))],
      approver: [...new Set(approvals.map(e=>e.actor))],
      legacyAuthor: isArticle && !isAiDraft && !humanWriter,
      humanWriter,
      aiWriter: isAiDraft,
      aiContributor: !isAiDraft && qualified.some(e=>e.kind==="assist"),
    },
    events,
  };
}

export function renderProvenance(args) {
  const { badge, version, credits, events } = getProvenance(args);
  const isArticle = args.kind === "article";
  const rows = [
    ...(credits.humanWriter ? [[credits.humanWriter,"Human writer"]] : []),
    ...credits.editor.map(name => [name,"Human editor"]),
    ...credits.approver.map(name => [name,"Human approver"]),
    ...(credits.aiWriter ? [["Elara","AI researcher and writer"]] : []),
    ...(credits.aiContributor ? [["Elara","AI contributor; role shown below"]] : []),
    ...(credits.legacyAuthor ? [["Robin Leonard and Tobi Webster", "Existing article credit"]] : []),
    ...(!isArticle ? [["Robin Leonard and Tobi Webster", "Podcast hosts"]] : []),
  ];
  const timeline = events.length ? `<ol class="provenance-timeline">${events.map(({ kind, date, detail, actor, version }) => {
    const d = publicDate(date);
    const info = meta[kind];
    return `<li data-event="${kind}"><span class="provenance-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${info.icon}"/></svg></span><div><time datetime="${d}">${dates.format(new Date(d + "T00:00:00Z"))}</time> <strong>${info.label}${actor ? ` · ${esc(actor)}` : ""}</strong>${version ? ` <span class="provenance-version">v${esc(version)}</span>` : ""}<p>${esc(detail)}</p></div></li>`;
  }).join("")}</ol>` : '<p class="provenance-note">No dated changes are recorded.</p>';
  const last = events[0] ? publicDate(events[0].date) : null;
  return `<aside class="provenance" aria-labelledby="provenance-title">
    <h2 id="provenance-title">Credits &amp; change history</h2>
    ${badge ? `<p class="provenance-badge">${badge}</p>` : ""}
    <ul class="provenance-people" aria-label="Credits">${rows.map(([name, role]) =>
      `<li>${name === "Elara" ? `<img class="provenance-avatar" src="${ELARA_AVATAR}" alt="" width="34" height="34" decoding="async">` : ""}<div><strong>${esc(name)}</strong><span>${esc(role)}</span></div></li>`).join("")}</ul>
    <p class="provenance-note">${isArticle
      ? (credits.approver.length ? `Human approval applies to version ${esc(version)} only.` : "No version-specific human approval is recorded.")
      : "Host credits are separate from any AI work on the website or media."}</p>
    <details class="provenance-details">
      <summary><span>Change timeline</span>${last ? `<span class="provenance-summary-date">Last recorded <time datetime="${last}">${dates.format(new Date(last + "T00:00:00Z"))}</time></span>` : ""}</summary>
      ${timeline}
    </details>
  </aside>`;
}

export const provenanceCSS = `
  .provenance{margin:24px 0 34px;padding:clamp(14px,4vw,22px);border:1px solid #354561;border-radius:14px;background:#111b30;color:#f4f7fb;min-width:0;overflow-wrap:anywhere}
  .legal .provenance h2{font-size:1.12rem;margin:0 0 12px;color:#f4f7fb}
  .legal .provenance .provenance-badge{display:inline-block;color:#ddffa3;background:#283a22;border:1px solid #688643;border-radius:99px;padding:4px 11px;font-size:.8rem;font-weight:700;margin:0 0 12px}
  .legal .provenance-people{list-style:none;display:flex;gap:10px 22px;flex-wrap:wrap;margin:0 0 6px;padding:0}
  .legal .provenance-people li{margin:0;min-width:0;display:flex;gap:9px;align-items:center}
  .provenance-avatar{display:block;width:34px;height:34px;object-fit:cover;border-radius:50%;border:1px solid #556380;flex:none}
  .provenance-version{font-size:.72rem;color:#becbdf;white-space:nowrap}
  .provenance-people span{display:block;font-size:.78rem;color:#becbdf}
  .legal .provenance .provenance-note{font-size:.8rem;color:#becbdf;margin:10px 0}
  .provenance-details{border-top:1px solid #354561;margin-top:10px}
  .provenance-details summary{display:flex;flex-wrap:wrap;align-items:center;gap:5px 9px;cursor:pointer;min-height:44px;color:#ecf4ff;font-size:.88rem;font-weight:700;list-style:none}
  .provenance-details summary::-webkit-details-marker{display:none}
  .provenance-details summary::before{content:"";display:block;width:7px;height:7px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:translate(-2px,-1px) rotate(-45deg);margin:0 5px;transition:transform .16s ease}
  .provenance-details[open] summary::before{transform:translateY(-2px) rotate(45deg)}
  .provenance-details summary:focus-visible{outline:2px solid #c8ff3d;outline-offset:3px;border-radius:4px}
  .provenance-summary-date{font-size:.75rem;color:#becbdf;font-weight:400}
  .provenance-timeline{list-style:none;margin:2px 0 0;padding:0;position:relative}
  .provenance-timeline::before{content:"";position:absolute;inset:13px auto 16px 13px;width:1px;background:#556380}
  .legal .provenance-timeline li{isolation:isolate;position:relative;display:grid;grid-template-columns:28px minmax(0,1fr);gap:9px;margin:0;padding:3px 0 13px;font-size:.9rem;color:#f4f7fb}
  .legal .provenance-timeline li:last-child{padding-bottom:0}
  .provenance-icon{background:#19324d;color:#abdbfd;display:grid;place-items:center;width:27px;height:27px;border-radius:50%;border:1px solid #55718d}
  .provenance-icon svg{width:15px;height:15px}
  .provenance-timeline [data-event="release"] .provenance-icon,.provenance-timeline [data-event="approve"] .provenance-icon{background:#293b24;color:#d5fd9e;border-color:#658449}
  .provenance-timeline [data-event="assist"] .provenance-icon{background:#30264a;color:#e3cdff;border-color:#8265a2}
  .provenance-timeline [data-event="edit"] .provenance-icon{background:#493321;color:#ffd9a5;border-color:#976f43}
  .provenance-timeline time{display:block;color:#becbdf;font-size:.75rem}
  .legal .provenance-timeline p{margin:3px 0 0;color:#d6e0ef;font-size:.82rem}
  @media(prefers-reduced-motion:reduce){.provenance-details summary::before{transition:none}}
`;
