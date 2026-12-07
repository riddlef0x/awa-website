// Twins Phase A build (PLANS/AWA_TWINS_V1_SCRIPTED_SPEC.md).
// Gates enforced at BUILD time (spec §4/§8):
//  - Handoff gate: every entry resolves against data/youtube.json; an
//    unpublished/unnumbered episode FAILS the build (launch-article lesson).
//  - Fact gate: named bans grepped against the whole pool; any hit fails.
//  - Contract gate: <=3 lines per entry, composed answer <=480 chars.
//  - Name gate: "Toby" anywhere in the pool fails (spec gate 5).
// Output: netlify/functions/ask-data.json, dist/twins/index.html, widget markup.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// Fact gate – binding named bans from the spec + Vera's final verdicts.
const BANNED = [
  "31%", "4.3%", "2.53", // org-chart stats; unsourced returns figure
  "australia has recently changed", "director liability", // Ep 1 law claim: UNVERIFIED
  "glm 5", "glm-5", "glm5", // no specific GLM version, ever
  "21 july 2026", // Buzz launch date: unverified without Block's own announcement
  "29 bill", "$29b", "29b", // Block/Afterpay figure: only with company-announcement citation
  "anthropic's doing 80", "80% of its coding", // only the vendor wording is cleared; not used in v1
];

// Session turn cap (two-agent spec §S6, pinned by Oksana's stamp 18 Sep): 10
// visitor messages per session, a CLIENT-ENFORCED UX BRAKE displayed honestly
// – never a security control (the rate limiter + per-request budget are the
// real cost brakes). One constant here feeds the client script; ask.mjs
// exports the same value and scripts/test-two-agent-chat.mjs asserts the two
// are identical, so the client and server can never drift apart.
const TWINS_THREAD_TURN_CAP = 10;

// Copy-surface label map of record (Oksana stamp 24 Sep, Ruling 2 amended
// after Yoshi's flag): ONE source for every visitor-facing twins name, so a
// spelling ruling flips in one line. Internal roster values (robin-twin /
// tobi-twin, advocate / counterweight) are DATA and never change. Interim =
// the WRITTEN of-record spelling "Tobi" (locked channel rule 9, event
// 1e2bd303, 13 Aug) – flips to Robin's WRITTEN spelling answer when it lands
// via Stephanie; the flip posts as an amendment receipt.
const TWINS_LABELS = { robin: "Robin", tobi: "Tobi" };
const TWINS_TWIN_LINE = "We are the digital twins of Robin and " + TWINS_LABELS.tobi + ".";

const ASK_STYLES = `
.twins-intro{padding:14px 14px 0}
.twins-intro strong{display:block;font-size:16px;margin-bottom:2px}
.twins-intro p{color:#A9B8CC;font-size:13px;line-height:1.45;margin:0 0 8px}
.twins-starters{display:flex;flex-wrap:wrap;gap:6px;padding:4px 0 9px}
.twins-starters button,.twins-reset,.twins-clip{color:#C8FF3D;border:1px solid #42554E;background:#131E33;border-radius:8px;padding:7px 10px;cursor:pointer;font-size:12px;line-height:1.3}
.twins-reset{float:right}
.twins-status{font-size:12px;color:#A9B8CC;margin:0 14px}
.twins-log .twins-a{background:#182743;border:1px solid #2B3B54;border-radius:10px;padding:9px 10px;margin:8px 0;font-size:14px}
.twins-a strong{display:block;margin-bottom:3px;color:#C8FF3D}
.twins-log .twins-q{margin:12px 0 8px auto;border-radius:10px;background:#273A52;padding:7px 10px;max-width:86%;width:fit-content}
.twins-sources{display:flex;gap:5px;flex-wrap:wrap;margin:7px 0 9px}
.twins-player iframe{display:block;border:0;width:100%;aspect-ratio:16/9;border-radius:8px;background:#0A1628}
.twins-player a,.twins-player button{display:inline-block;margin:5px 8px 8px 0;color:#C8FF3D;background:none;border:0;font:inherit;cursor:pointer}
.twins-ask [hidden]{display:none!important}
.twins-ask button:focus-visible,.twins-ask a:focus-visible,.twins-input:focus-visible{outline:2px solid #C8FF3D;outline-offset:2px}
.twins-row .twins-input{min-width:135px}
.twins-ask{background:#131E33;border:1px solid #22304A;border-radius:12px;color:#F4F7FB;box-shadow:0 8px 24px rgba(0,0,0,.35)}
.twins-log{max-height:300px;overflow-y:auto;padding:4px 12px 0;font-size:13px;line-height:1.45}
.twins-q{color:#F4F7FB;margin:8px 0 2px;font-weight:600}
.twins-a{color:#C9D4E3;margin:2px 0 8px;white-space:pre-line}
.twins-cite{font-size:11px;color:#9AA7BA}
.twins-sys{color:#9AA7BA;font-size:12px;line-height:1.4;margin:6px 0 2px;font-style:italic}
.twins-sys a{color:#C8FF3D}
.twins-handoff{display:inline-block;margin:6px 0 10px;padding:7px 12px;border-radius:8px;background:#C8FF3D;color:#0A1628;font-weight:700;font-size:13px;text-decoration:none}
.twins-row{display:flex;gap:6px;flex-wrap:wrap;padding:10px 12px 12px}
/* P2-2 avatar toggles (Robin 23 Sep): tap toggles a twin in/out, replacing
   the dropdown. Monogram interim until host photos land (About-rebuild
   blocker). aria-pressed is the state; off = dashed + dimmed, never hidden. */
.twins-who{display:flex;gap:6px;flex:none}
.twins-avatar{display:inline-flex;align-items:center;gap:6px;background:#0A1628;border:1px solid #22304A;border-radius:999px;color:#F4F7FB;padding:3px 10px 3px 3px;cursor:pointer;font-size:16px}
.twins-avatar:hover{border-color:#C8FF3D}
.twins-mono{width:26px;height:26px;border-radius:50%;background:#C8FF3D;color:#0A1628;font-weight:700;display:inline-flex;align-items:center;justify-content:center;font-size:14px;flex:none}
.twins-av-name{font-size:13px}
.twins-avatar[aria-pressed="false"]{opacity:.55;border-style:dashed}
.twins-avatar[aria-pressed="false"] .twins-mono{background:#22304A;color:#9AA7BA}
.twins-hint{color:#FFB86B;font-size:12px;margin:0 12px 10px}
.twins-input{flex:1;background:#0A1628;border:1px solid #22304A;border-radius:8px;color:#F4F7FB;padding:8px 10px;font-size:16px;min-width:0}
.twins-go{background:#C8FF3D;border:0;border-radius:8px;color:#0A1628;font-weight:700;padding:8px 12px;cursor:pointer}
.twins-err{color:#FFB86B;font-size:12px;margin:0 12px 10px}
.twins-note{color:#9AA7BA;font-size:12px;line-height:1.4;margin:0 12px 10px}
.twins-note a{color:#C8FF3D}
/* C01 honeypot decoy: invisible to people, never focusable (tabindex -1),
   machine-ignored (aria-hidden). 16px font so no iOS auto-zoom if anything
   ever focuses it (the 5 Sept mobile lesson). */
.twins-hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;font-size:16px}
.twins-tag{display:inline-block;font-size:11px;letter-spacing:.02em;color:#C8FF3D;background:rgba(200,255,61,.08);border:1px solid rgba(200,255,61,.25);border-radius:6px;padding:4px 8px;margin:10px 12px 0}
.twins-widget{position:fixed;right:16px;bottom:74px;z-index:9999;max-width:min(360px,calc(100vw - 32px))}
.twins-bar{display:flex;align-items:center;gap:8px;padding:10px 12px;cursor:pointer;user-select:none}
.twins-dot{width:8px;height:8px;border-radius:50%;background:#C8FF3D;flex:none}
.twins-ticker{font-size:13px;color:#9AA7BA;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.twins-panel{display:none;border-top:1px solid #22304A}
.twins-open .twins-panel{display:block}
.twins-hidden{display:none}
@media (prefers-reduced-motion: reduce){.twins-ask *{transition:none!important;animation:none!important}}
/* Desktop: floating pill as built.
   Mobile (≤640px): Robin's 23 Sep voice note SUPERSEDES the 5 Sep un-dock
   ruling (owner directive relayed Stephanie f4c38670, stamped spec
   PLANS/AWA_TWINS_PHASE2_SPEC_2026-09-24.md P2-1). COLLAPSED the widget is
   still a docked bar above the subscribe bar – one ticker line, with a new
   DISMISS control (×) that hides the dock for the session (sessionStorage);
   the dock's height stays RESERVED on <body> by the script. EXPANDED the
   widget becomes a BOTTOM SHEET pinned to the viewport bottom: log scrolls
   inside the sheet, input row pinned at the sheet's bottom edge, the
   subscribe bar hides while the sheet is open – no mid-page seat, no
   scrollIntoView, nothing else in the space. Escape still closes. Seam
   untouched: same markup family, same /api/ask contract, same keyboard
   open/close. */
.twins-dismiss{margin-left:auto;background:none;border:0;color:#9AA7BA;font-size:18px;line-height:1;cursor:pointer;padding:2px 4px;flex:none}
.twins-dismiss:hover{color:#F4F7FB}
@media (max-width:640px){
  .twins-widget{position:fixed;left:12px;right:12px;bottom:108px;max-width:none;margin:0;z-index:9998}
  /* Expanded = bottom sheet (Robin 23 Sep). Fixed to the viewport bottom;
     the log scrolls internally, the input row stays reachable with zero
     scroll. dvh with a vh fallback for older engines. */
  .twins-widget.twins-open-sheet{bottom:0;border-radius:14px 14px 0 0;max-height:85vh;max-height:85dvh;display:flex;flex-direction:column}
  .twins-widget.twins-open-sheet .twins-ask{max-height:none;overflow:visible;display:flex;flex-direction:column;min-height:0;flex:1}
  .twins-widget.twins-open-sheet .twins-panel{display:flex;flex-direction:column;min-height:0;flex:1}
  .twins-widget.twins-open-sheet .twins-panel .twins-ask{flex:1;min-height:0}
  .twins-widget.twins-open-sheet .twins-log{max-height:none;flex:1;min-height:0;overflow-y:auto}
  .twins-widget .twins-ask{max-height:none;overflow:visible}
}
`;

const ASK_SCRIPT = `
(function(){
  function initAsk(root){
    var log=root.querySelector(".twins-log"),input=root.querySelector(".twins-input"),
        go=root.querySelector(".twins-go"),err=root.querySelector(".twins-err"),
        hp=root.querySelector(".twins-hp"),avs=[].slice.call(root.querySelectorAll(".twins-avatar")),
        hint=root.querySelector(".twins-hint"),status=root.querySelector(".twins-status"),
        starter=root.querySelector(".twins-starters"),reset=root.querySelector(".twins-reset");
    if(!log||!input||!go)return;
    var busy=false;
    // Two-agent thread layer (spec S1/S6): the visitor's browser holds the
    // thread – in-memory ONLY (never localStorage: first-party storage of
    // question text is Option B territory, gated separately). Each request
    // sends the last 8 turns (the server's structural cap; anything over is
    // refused wholesale, so pre-trimming here avoids a needless refusal).
    // THREAD_CAP is the pinned client UX brake (spec S6 = 10 visitor
    // messages), NOT a security control – the rate limiter and budget are.
    // The value is interpolated from the TWINS_THREAD_TURN_CAP constant in
    // this file and cross-checked against ask.mjs's export by
    // scripts/test-two-agent-chat.mjs, so the two can never drift apart.
    var THREAD_CAP=${TWINS_THREAD_TURN_CAP};
    var thread=[],asked=0,lastPlayer=null;
    // P2-2 avatar state: exactly one of advocate/counterweight on = that
    // roster value on the wire; both on (default) = field ABSENT (server
    // default path untouched); both off = asking disabled (at-least-one
    // invariant – the visible state matches the wire, never a silent
    // coercion to "both").
    function addresseeOf(){
      var on=avs.filter(function(b){return b.getAttribute("aria-pressed")==="true";});
      if(on.length===1)return on[0].getAttribute("data-twin");
      return "both";
    }
    function syncAvatars(){
      var any=avs.some(function(b){return b.getAttribute("aria-pressed")==="true";});
      if(hint)hint.hidden=any;
      input.disabled=!any;
      go.disabled=busy||!any;
    }
    avs.forEach(function(b){b.addEventListener("click",function(){
      b.setAttribute("aria-pressed",b.getAttribute("aria-pressed")==="true"?"false":"true");
      syncAvatars();
    });});
    function esc(s){var d=document.createElement("div");d.textContent=s;return d.innerHTML;}
    function sysLine(text,href,label){
      var e=document.createElement("div");e.className="twins-sys";e.textContent=text;
      if(href){var a=document.createElement("a");a.href=href;a.textContent=label||href;a.style.marginLeft="6px";e.appendChild(a);}
      log.appendChild(e);
    }
    function addAnswer(speaker,text){
      var block=document.createElement("div");block.className="twins-a";
      if(speaker){var n=document.createElement("strong");n.textContent=speaker;block.appendChild(n);}
      var body=document.createElement("div");body.textContent=text;block.appendChild(body);log.appendChild(block);
    }
    function moment(c){
      if(!c||!Number.isInteger(c.episode)||c.episode<1||!c.videoId||!/^[A-Za-z0-9_-]{11}$/.test(c.videoId))return null;
      var stamp=String(c.timestamp||"");if(!/^(?:[0-9]{1,3}:)?[0-9]{1,2}:[0-5][0-9]$/.test(stamp))return null;
      var n=stamp.split(":").reduce(function(acc,x){return 60*acc+Number(x);},0);
      return {stamp:stamp,time:n,id:c.videoId,episode:c.episode};
    }
    function playMoment(m,button){
      if(lastPlayer)lastPlayer.remove();
      var div=document.createElement("div");div.className="twins-player";
      var iframe=document.createElement("iframe");iframe.title="Act Without Asking episode "+m.episode+" at "+m.stamp;
      iframe.src="https://www.youtube-nocookie.com/embed/"+m.id+"?start="+m.time+"&rel=0&autoplay=1";
      iframe.allow="autoplay; encrypted-media; picture-in-picture; fullscreen";iframe.allowFullscreen=true;
      var link=document.createElement("a");link.href="https://www.youtube.com/watch?v="+m.id+"&t="+m.time+"s";
      link.target="_blank";link.rel="noopener noreferrer";link.textContent="Open on YouTube";
      var close=document.createElement("button");close.type="button";close.textContent="Close clip";
      close.addEventListener("click",function(){div.remove();lastPlayer=null;button.focus();});
      div.appendChild(iframe);div.appendChild(link);div.appendChild(close);
      button.closest(".twins-sources").after(div);lastPlayer=div;close.focus();div.scrollIntoView({block:"nearest"});
    }
    function sourceLines(sources){
      var seen={},row=document.createElement("div");row.className="twins-sources";
      sources.forEach(function(c){
        var m=moment(c);if(!m)return;var key=m.id+":"+m.time;if(seen[key]||row.children.length>=3)return;seen[key]=true;
        var b=document.createElement("button");b.type="button";b.className="twins-clip";b.textContent="▶ Play Ep "+m.episode+" · "+m.stamp;
        b.addEventListener("click",function(){playMoment(m,b);});row.appendChild(b);
      });
      if(row.children.length){log.appendChild(row);return true;}
      return false;
    }
    function handoffLink(b){
      var url;try{url=new URL(b.handoff.url,location.origin);}catch(e){return;}
      var onSite=url.origin===location.origin||url.origin==="https://awa-website.netlify.app";
      if(onSite){if(!["/","/episodes/","/articles/","/about/"].includes(url.pathname))return;}
      else if(url.origin!=="https://www.youtube.com"||url.pathname!=="/watch"||!/^[A-Za-z0-9_-]{11}$/.test(url.searchParams.get("v")||""))return;
      var h=document.createElement("a");h.className="twins-handoff";
      if(onSite)h.href=url.pathname;
      else{url.searchParams.set("utm_source","awa_site");url.searchParams.set("utm_medium","twins");h.href=url.href;h.target="_blank";h.rel="noopener noreferrer";}
      h.textContent=b.handoff.label||"Browse episodes";log.appendChild(h);
    }
    function ask(){
      if(busy)return;
      if(asked>=THREAD_CAP){sysLine("That's the ten questions for this visit – the twins are handing you over to the episodes.","/episodes/","Watch the episodes");return;}
      var q=input.value.trim();if(!q)return;
      err.hidden=true;busy=true;go.disabled=true;if(reset)reset.disabled=true;
      if(status)status.textContent="Checking the podcast…";
      if(starter)starter.hidden=true;
      var qEl=document.createElement("div");qEl.className="twins-q";qEl.textContent="You: "+q;log.appendChild(qEl);
      input.value="";log.scrollTop=log.scrollHeight;
      // C01: source names the surface (page vs widget) for the anonymous
      // consent record; the honeypot field is sent back only if a bot filled it.
      var payload={question:q,source:root.closest("#twinsWidget")?"widget":"twins"};
      if(hp&&hp.value)payload.website=hp.value;
      // Addressee (spec S2/plan 3.3, P2-2 avatar control): optional; "both"
      // is the default and is sent as ABSENT so the server's default path
      // stays untouched. An unknown server-side reroute comes back flagged
      // and renders a visible system line below – never a silent reroute.
      var addr=addresseeOf();
      if(addr!=="both")payload.addressee=addr;
      if(thread.length)payload.history=thread.slice(-8);
      fetch("/api/ask",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)})
      .then(function(r){return r.json().then(function(b){return {status:r.status,body:b};});})
      .then(function(res){
        var b=res.body||{};
        if(res.status>=400||(!b.answer&&!b.turns)){
          qEl.remove();input.value=q;err.textContent=res.status===429?"Too many questions just now. Try again in a minute.":"That question didn't go through. Try again.";err.hidden=false;return;
        }
        thread.push({role:"visitor",text:q});
        if(b.historyAccepted===false)sysLine("I couldn't use the earlier turns. This answer starts from your latest question.");
        if(b.addresseeRerouted)sysLine("Both twins answered this one.");
        var sources=[];
        if(b.turns&&b.turns.length){
          b.turns.forEach(function(t){
            addAnswer(t.speaker==="robin-twin"?"Robin":"Tobi",t.text);
            if(t.citations)sources=sources.concat(t.citations);
            thread.push({role:"agent",text:t.text});
          });
        }else if(b.answer){
          var answer=b.answer;
          if(b.mode==="fallback")answer="We don't have a good answer from the show for that yet. Try a different question or browse the episodes.";
          var parts=answer.split(/\\n+/).filter(Boolean);
          parts.forEach(function(line){
            var m=/^(Robin|Tobi)-twin:\\s*(.+)$/.exec(line);
            addAnswer(m?m[1]:"",m?m[2]:line);
          });
          sources=b.citations||[];
          thread.push({role:"agent",text:answer});
        }
        if(!sourceLines(sources)&&b.handoff&&b.handoff.url)handoffLink(b);
        asked+=1;
        if(asked>=THREAD_CAP)sysLine("You've reached the ten-question limit for this chat. Start fresh or watch the episodes.","/episodes/","Browse episodes");
      })
      .catch(function(){qEl.remove();input.value=q;err.textContent="Couldn't connect. Your question is ready to retry.";err.hidden=false;})
      .finally(function(){busy=false;syncAvatars();if(reset)reset.disabled=false;if(status)status.textContent="";log.scrollTop=log.scrollHeight;});
    }
    go.addEventListener("click",ask);
    input.addEventListener("keydown",function(e){if(e.key==="Enter"&&!e.isComposing){e.preventDefault();ask();}});
    if(starter)starter.addEventListener("click",function(e){var b=e.target.closest("button[data-question]");if(!b||busy)return;input.value=b.getAttribute("data-question");ask();});
    if(reset)reset.addEventListener("click",function(){if(busy)return;thread=[];asked=0;lastPlayer=null;log.replaceChildren();err.hidden=true;if(starter)starter.hidden=false;input.value="";input.focus();});
    syncAvatars();
  }
  // P2-2 fix (found by the identity probe): the widget nests .twins-ask
  // (outer card wraps the inner ask root), so a naive forEach attached every
  // handler TWICE – invisible for years because ask()'s busy guard made the
  // doubled go/keydown handlers self-cancel and the old select read was
  // idempotent, but the avatar toggle is stateful per click and a double
  // toggle is a no-op. Attach only to the INNERMOST ask root.
  document.querySelectorAll(".twins-ask").forEach(function(r){ if(!r.querySelector(".twins-ask")) initAsk(r); });

  // Corner widget: idle ticker + expand-to-ask.
  var widget=document.getElementById("twinsWidget");
  if(!widget)return;
  var dataEl=document.getElementById("twins-data");
  var tickerLines=dataEl?JSON.parse(dataEl.textContent).ticker:[];
  var card=widget.querySelector(".twins-ask"),bar=widget.querySelector(".twins-bar"),
      ticker=widget.querySelector(".twins-ticker");
  ticker.textContent="Ask Robin & Tobi";
  function setOpen(o){card.classList.toggle("twins-open",o);bar.setAttribute("aria-expanded",o?"true":"false");
    if(docked.matches){
      // Robin 23 Sep: expanded = bottom sheet pinned to the viewport bottom
      // (supersedes the 5 Sep un-dock). The subscribe bar hides while the
      // sheet is open so nothing else competes with the chat input.
      var barEl=document.querySelector(".subscribe-bar");
      widgetEl.classList.toggle("twins-open-sheet",o);
      if(barEl)barEl.style.display=o?"none":"";
      sizeToBar();
    }
    if(o){var i=widget.querySelector(".twins-input");if(i)setTimeout(function(){i.focus();},60);}}
  var docked=window.matchMedia("(max-width: 640px)");
  bar.addEventListener("click",function(){setOpen(!card.classList.contains("twins-open"));});
  bar.addEventListener("keydown",function(e){
    // The dismiss × is its own control – Enter/Space on it must not also
    // toggle the dock (keydown bubbles from the button to the bar).
    if(e.target===dismissBtn)return;
    if(e.key==="Enter"||e.key===" "){e.preventDefault();setOpen(!card.classList.contains("twins-open"));}
  });
  // Yoshi gate #2 (5 Sep): Escape closes the open panel – keyboard close,
  // not just tap. Listener on document so Escape works from input focus too;
  // scoped to this widget only.
  document.addEventListener("keydown",function(e){
    if(e.key!=="Escape")return;
    if(!card.classList.contains("twins-open"))return;
    setOpen(false);
    bar.focus();
  });
  // Robin 23 Sep: the floating dock must be dismissible. The × hides the dock
  // for THIS VISIT only (sessionStorage); the next visit restores it. It is a
  // distinct control from open/close and never fires on a bar toggle.
  var dismissBtn=widget.querySelector(".twins-dismiss");
  var DISMISS_KEY="awTwinsDockDismissed";
  if(dismissBtn){
    // Init hide-check uses "widget" (already assigned here) – "widgetEl" is
    // queried later in document order; referencing it at init threw and any
    // silent catch would swallow the restore-failure (found by the P2 probe).
    var hideForSession=function(){widget.classList.add("twins-hidden");};
    try{if(sessionStorage.getItem(DISMISS_KEY)==="1")hideForSession();}catch(e){}
    dismissBtn.addEventListener("click",function(e){
      e.stopPropagation();
      hideForSession();
      try{sessionStorage.setItem(DISMISS_KEY,"1");}catch(err){}
    });
  }
  // Keep the widget above the fixed subscribe bar at every width – the bar
  // wraps to two rows on phones, so a constant offset guesses wrong (QA
  // Medium, Yoshi 1 Sep). Measure the real bar; CSS offsets are the no-JS
  // fallback. No bar (/twins) -> clear the inline override.
  var widgetEl=document.getElementById("twinsWidget");
  // NOTE: the bar is injected AFTER this script in document order, so it must
  // be queried at call time, not captured at parse time.
  var dockH=0;
  function sizeToBar(){
    if(!widgetEl)return;
    var barEl=document.querySelector(".subscribe-bar");
    var sheetOpen=widgetEl.classList.contains("twins-open-sheet");
    // Three-state bottom write (Oksana stamp 24 Sep: the old two-state write
    // pinned the pill flush to the viewport bottom on bar-less pages such as
    // /twins, overlapping the footer – found in her review, invisible to a
    // homepage-only probe):
    //   no bar        -> clear the inline style; the CSS default applies
    //                    (desktop 74px, mobile 108px)
    //   sheet open    -> 0px (the sheet owns the bottom; the bar is hidden)
    //   visible bar   -> bar height + 14px breathing gap
    var base;
    if(sheetOpen){ base=0; widgetEl.style.bottom="0px"; }
    else if(!barEl || barEl.offsetHeight<=0){ base=0; widgetEl.style.bottom=""; }
    else { base=barEl.offsetHeight+14; widgetEl.style.bottom=base+"px"; }
    if(docked.matches){
      // Robin 23 Sep: the open sheet OVERLAYS by design (it owns the space;
      // the subscribe bar hides), so reserving its live height here re-opens
      // the 2x resize-path double-count (P0 rider). The reserve therefore
      // uses the cached COLLAPSED dock height in every state, measured only
      // while closed – same Jane-5-Sep guarantee, no state-dependent
      // double-count.
      var open=widgetEl.classList.contains("twins-open-sheet");
      if(!open)dockH=widgetEl.offsetHeight||0;
      document.body.style.paddingBottom=(base+dockH)+"px";
    }else{
      document.body.style.paddingBottom="";
    }
  }
  window.addEventListener("resize",sizeToBar);
  window.addEventListener("load",sizeToBar);
  if(document.readyState==="loading"){document.addEventListener("DOMContentLoaded",sizeToBar);}else{sizeToBar();}
})();
`;

function askRootMarkup(honest = true) {
  // Two-agent surface (plan §3.3/§5, P2-2 per Robin's 23 Sep voice note):
  // avatar toggle buttons replace the dropdown – tap toggles a twin in/out;
  // both-in is the default and maps to NO payload field (server default
  // path), one-in maps to its roster value (advocate/counterweight). The
  // values are the fixed internal roster ids and never change; the rendered
  // names come from TWINS_LABELS (one map, one spelling ruling). At-least-one
  // invariant (Oksana stamp 24 Sep): both out = Ask disabled + visible hint –
  // no silent coercion, the visible state matches the wire addressee.
  return `<div class="twins-ask">
  <div class="twins-intro">
    <button type="button" class="twins-reset">New chat</button>
    <strong>Ask Robin &amp; Tobi</strong>
    <p>Two AI twins, not the hosts. Get their perspectives from the show, then play the part they’re drawing on.</p>
    <div class="twins-starters" aria-label="Example questions">
      <button type="button" data-question="What is Act Without Asking?">About the show</button>
      <button type="button" data-question="How do you give an AI agent memory?">Give AI memory</button>
      <button type="button" data-question="When should I use multiple agents?">Use multiple agents</button>
    </div>
  </div>
  <div class="twins-log" aria-live="polite" aria-label="Conversation"></div>
  <p class="twins-status" role="status"></p>
  <div class="twins-row">
    <div class="twins-who" role="group" aria-label="Who answers">
      <button type="button" class="twins-avatar" data-twin="advocate" aria-pressed="true"><span class="twins-mono" aria-hidden="true">R</span><span class="twins-av-name">${TWINS_LABELS.robin}</span></button>
      <button type="button" class="twins-avatar" data-twin="counterweight" aria-pressed="true"><span class="twins-mono" aria-hidden="true">T</span><span class="twins-av-name">${TWINS_LABELS.tobi}</span></button>
    </div>
    <input class="twins-input" maxlength="280" placeholder="What do you want to figure out?" aria-label="Ask the twins">
    <button class="twins-go">Ask</button>
  </div>
  <p class="twins-err" role="alert" hidden></p>
  <p class="twins-hint" hidden>Pick at least one twin to ask.</p>
  ${honest ? `<p class="twins-note">Answers are drafted with the help of an AI service. We don't keep your questions – just an anonymous record that one was asked; <a href="/privacy/">what happens to your question</a>.</p>` : ""}
  <input class="twins-hp" name="website" type="text" tabindex="-1" aria-hidden="true" autocomplete="off">
</div>`;
}

export function buildWidget(pool) {
  const ticker = pool.entries
    .filter((e) => e.tickerOk)
    .map((e) => e.lines.map((l) => l.text).sort((a, b) => a.length - b.length)[0]);
  const payload = JSON.stringify({ ticker }).replace(/<\//g, "<\\/");
  return `
<style>${ASK_STYLES}</style>
<div class="twins-widget" id="twinsWidget">
  <div class="twins-ask">
    <div class="twins-bar" role="button" tabindex="0" aria-expanded="false" aria-controls="twinsPanel">
      <span class="twins-dot" aria-hidden="true"></span>
      <span class="twins-ticker"></span>
      <button class="twins-dismiss" type="button" aria-label="Hide the twins dock for this visit">×</button>
    </div>
    <div class="twins-panel" id="twinsPanel">
      ${askRootMarkup()}
    </div>
  </div>
</div>
<script id="twins-data" type="application/json">${payload}</script>
<script>${ASK_SCRIPT}</script>`;
}

export async function buildTwins(data, siteUrl) {
  if (!siteUrl) throw new Error("[twins-gate] buildTwins requires SITE_URL — canonical must derive from the one domain constant, never a hardcoded host");
  const pool = JSON.parse(await readFile(path.join(ROOT, "data", "twins", "pool.json"), "utf8"));
  const episodes = new Map(data.episodes.map((e) => [e.episodeNumber, e]));
  const fail = (msg) => {
    throw new Error(`[twins-gate] ${msg}`);
  };

  // Name gate (spec §4.5) – entry content only; pool.notes may document the correction.
  if (/toby/i.test(JSON.stringify(pool.entries))) fail('"Toby" found in pool entries — spec gate 5 requires "Tobi" everywhere');

  // Fact gate (spec §4.2)
  const poolText = JSON.stringify(pool.entries).toLowerCase();
  for (const banned of BANNED) {
    if (poolText.includes(banned.toLowerCase())) fail(`banned string "${banned}" found in pool`);
  }

  const out = [];
  for (const e of pool.entries) {
    if (!e.id || !Array.isArray(e.lines) || !e.lines.length) fail(`${e.id || "(no id)"}: malformed entry`);
    if (e.lines.length > 3) fail(`${e.id}: ${e.lines.length} lines — spec caps exchanges at 3`);
    for (const l of e.lines) {
      if (!["robin-twin", "tobi-twin"].includes(l.speaker)) fail(`${e.id}: bad speaker "${l.speaker}"`);
      if (typeof l.text !== "string" || !l.text.trim()) fail(`${e.id}: empty line`);
    }
    const answerLen = e.lines.reduce((n, l) => n + l.text.length + 12, 0);
    if (answerLen > 480) fail(`${e.id}: composed answer ${answerLen} chars > 480 (contract)`);
    if (e.attributionStatus !== "unattributed" && e.attributionStatus !== "confirmed") {
      fail(`${e.id}: attributionStatus must be confirmed | unattributed`);
    }
    if (!e.citations || !e.citations.length) fail(`${e.id}: citations REQUIRED (contract)`);
    for (const c of e.citations) {
      if (!episodes.get(c.episode)) fail(`${e.id}: citation episode ${c.episode} not published`);
    }
    const ref = episodes.get(e.episodeRef && e.episodeRef.episode);
    if (!ref || !ref.url || !ref.videoId) {
      fail(`entry ${e.id} references episode ${e.episodeRef && e.episodeRef.episode} — not a published episode in data/youtube.json (handoff gate)`);
    }
    out.push({
      id: e.id,
      keywords: e.topics,
      lines: e.lines,
      citations: e.citations.map((c) => ({ ...c, videoId: episodes.get(c.episode).videoId })),
      handoff: {
        episode: e.episodeRef.episode,
        url: ref.url,
        label: `This argument started in Episode ${e.episodeRef.episode}`,
      },
    });
  }

  const latest = data.episodes.reduce((a, b) => (a.episodeNumber > b.episodeNumber ? a : b));

  // Greeting router topics (fallback-honesty unit, 17 Sep ruling): the topics
  // the scripted greeting may promise. Each label must contain its anchor
  // VERBATIM and the anchor must be one of that entry's pool keywords – that
  // guarantees a phrase match (+3) at the ask.mjs threshold, so the router
  // can never promise more than the pool genuinely answers.
  const GREETING_TOPICS = [
    { id: "seed-01", anchor: "sovereign ai", label: "the sovereign AI deal" },
    { id: "seed-04", anchor: "50 first dates", label: "the 50 first dates memory problem" },
    { id: "seed-22", anchor: "maltesers", label: "the Maltesers rule" },
  ];
  const greetingTopics = [];
  for (const t of GREETING_TOPICS) {
    const e = out.find((x) => x.id === t.id);
    if (!e) fail(`greeting topic: entry ${t.id} not in pool`);
    if (!e.keywords.includes(t.anchor)) fail(`greeting topic ${t.id}: anchor "${t.anchor}" is not one of its pool topics`);
    if (!t.label.toLowerCase().includes(t.anchor.toLowerCase())) fail(`greeting topic ${t.id}: label "${t.label}" must contain its anchor "${t.anchor}" verbatim`);
    greetingTopics.push(t.label);
  }

  const askData = {
    generatedAt: new Date().toISOString(),
    entries: out,
    fallbackLines: pool.fallback,
    fallbackHandoff: {
      // Pointer genericization (ruled 17 Sep, Oksana `626fcdb8` §1/§2 + the
      // sealed follow-up; landed with F-NEW-2 per consolidation `6150aced`):
      // the neutral pointer goes to the SITE'S EPISODES INDEX, not one
      // specific episode – "the real version lives in the episodes" handing
      // the visitor a today's-latest-episode deep link read as a soft pointer
      // to "the answer". The internal `episode` datum dies with it: the
      // fallback tier (handoffResponse) ships this object VERBATIM, so the
      // field must not exist at the source – stripping only on the
      // llm-decline path left the fallback wire carrying it. No episode
      // attribution on any tier now, source or wire.
      url: siteUrl.replace(/\/+$/, "") + "/episodes/",
      label: "The real version lives in the episodes",
      // Fallback-honesty ruling (17 Sep): NO citations on the fallback tier.
      // The old `citations: [{episode 5 · 0:00}]` here was fabricated
      // provenance – a scripted deflection was never spoken on that episode.
      // The handoff stays: it is a general, true pointer, not a citation.
    },
    disagreementIds: pool.disagreement,
    greetingTopics,
  };
  await writeFile(path.join(ROOT, "netlify", "functions", "ask-data.json"), JSON.stringify(askData, null, 2));

  return { widget: buildWidget(pool), twinsPage: renderTwinsPage(pool, out, buildWidget(pool), siteUrl, data.episodes.length ? data.episodes[data.episodes.length - 1].thumbnail : "") };
}

function renderTwinsPage(pool, entries, widgetMarkup, siteUrl, ogImage = "") {
  const cards = entries
    .map((e) => {
      const lines = e.lines
        .map((l) => `<p class="t-line"><strong>${l.speaker === "robin-twin" ? TWINS_LABELS.robin : TWINS_LABELS.tobi}:</strong> ${l.text}</p>`)
        .join("\n      ");
      const cite = e.citations[0];
      const href = `${e.handoff.url}&utm_source=awa_site&utm_medium=twins&utm_campaign=archive&utm_content=${e.id}`;
      return `<article class="t-card">
      ${lines}
      <a class="t-link" href="${href}" target="_blank" rel="noopener">Episode ${e.handoff.episode}${cite && cite.timestamp ? " · " + cite.timestamp : ""} – ${e.handoff.label}</a>
    </article>`;
    })
    .join("\n");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<link rel="icon" href="/favicon.ico">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>The twins – Act Without Asking</title>
<meta name="description" content="AI twins built from the show's best arguments. Ask them anything – they may be wrong, and they always hand you the episode where it really happened.">
<meta property="og:title" content="The twins – Act Without Asking">
<meta property="og:description" content="Two AI twins built from the show's arguments. They may be wrong – and they always hand you the episode.">
<meta property="og:image" content="${ogImage}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="The twins – Act Without Asking">
<meta name="twitter:description" content="Two AI twins built from the show's arguments. They may be wrong – and they always hand you the episode.">
<meta name="twitter:image" content="${ogImage}">
<link rel="canonical" href="${siteUrl}/twins/">
<meta property="og:url" content="${siteUrl}/twins/">
<style>
body{margin:0;background:#0A1628;color:#F4F7FB;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;line-height:1.55}
.wrap{max-width:760px;margin:0 auto;padding:48px 20px 96px}
.kicker{color:#C8FF3D;text-transform:uppercase;letter-spacing:.14em;font-size:12px;margin:0 0 8px}
h1{font-size:clamp(28px,5vw,40px);margin:0 0 12px}
h2{font-size:20px;margin:32px 0 12px}
.dek{color:#C9D4E3;font-size:17px;margin:0 0 10px}
.t-honest{color:#FFB86B;font-size:14px;margin:0 0 8px}
.t-ask{margin:28px 0 8px}
.t-note{color:#9AA7BA;font-size:12px;margin:10px 2px}
.t-card{background:#131E33;border:1px solid #22304A;border-radius:12px;padding:16px 18px;margin:14px 0}
.t-line{margin:6px 0;color:#C9D4E3}
.t-link{display:inline-block;margin-top:10px;color:#C8FF3D;font-size:13px;font-weight:700;text-decoration:none;border:1px solid rgba(200,255,61,.35);border-radius:8px;padding:6px 10px}
.t-link:hover{background:rgba(200,255,61,.1)}
.t-foot{color:#9AA7BA;font-size:12px;margin-top:40px}
</style>
<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-1DTPHLYG60"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());

  gtag('config', 'G-1DTPHLYG60');
</script>
</head>
<body>
<main class="wrap">
  <p class="kicker">Act Without Asking</p>
  <h1>The twins</h1>
  <p class="dek">Ask two AI versions of the hosts about an idea they’ve covered, get two perspectives, and play the relevant clip without leaving the chat.</p>
  <p class="t-honest">AI responses can be wrong. Use the episode clips to hear what the hosts actually said.</p>
  <section class="t-ask">
    <h2>Ask the twins</h2>
    ${askRootMarkup(false)}
    <p class="t-note">Answers are drafted with the help of an AI service –
    grounded in the show, with the episode cited. We don't keep your
    questions – just an anonymous record that one was asked. See
    the <a href="/privacy/">privacy page</a> for exactly what happens to your
    question.</p>
  </section>
  <section>
    <h2>Best exchanges</h2>
    ${cards}
  </section>
  <p class="t-foot">Act Without Asking – a show from Axela, hosted by Robin Leonard with Tobi Webster.</p>
</main>
${widgetMarkup}
</body>
</html>`;
}
