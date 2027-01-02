(() => {
  const STAGES = ["New", "Called", "Talking", "Won", "Passed"];
  // What Google's own policy pages said on December 30, 2026.
  const TRADES = [
    { id: "repair", name: "Repair stores", no: true, rule: ["Google bars regular ads for this trade", "Phone and computer repair counts as third-party tech support, which Google Ads does not allow. Support sold only to businesses is exempt. Google does list cell phone and laptop repair as a Local Services Ads category, with checks, though one shop reported it was still blocked. Offer SEO, a website or Business Profile help first."], url: "https://support.google.com/adspolicy/answer/13527027?hl=en" },
    { id: "hvac", name: "HVAC", rule: ["No limit found on Google Ads", "Google's policy pages name no US limit on regular search ads for this trade. Local Services Ads need business and background checks, including checks on field staff."], url: "https://support.google.com/localservices/answer/12174778?hl=en" },
    { id: "plumbing", name: "Plumbing", rule: ["No limit found on Google Ads", "Google's policy pages name no US limit on regular search ads for this trade. Local Services Ads need business and background checks, including checks on field staff."], url: "https://support.google.com/localservices/answer/12174778?hl=en" },
    { id: "electrical", name: "Electrical", rule: ["No limit found on Google Ads", "Google's policy pages name no US limit on regular search ads for this trade. Local Services Ads need business and background checks, including checks on field staff."], url: "https://support.google.com/localservices/answer/12174778?hl=en" },
    { id: "garage-door", name: "Garage doors", no: true, rule: ["Google asks for extra verification", "In the US, garage door repair ads are restricted. The business has to pass Google's Advanced Verification before its ads can run."], url: "https://support.google.com/adspolicy/answer/13527633" },
    { id: "roofing", name: "Roofing", rule: ["No limit found on Google Ads", "Google's policy pages name no US limit on regular search ads for this trade. Local Services Ads need business and background checks."], url: "https://support.google.com/localservices/answer/12174778?hl=en" },
    { id: "remodeling", name: "Remodeling", rule: ["No limit found on Google Ads", "Google's policy pages name no US limit on regular search ads for this trade. Local Services Ads need business and background checks."], url: "https://support.google.com/localservices/answer/12174778?hl=en" },
    { id: "interior-design", name: "Interior design", rule: ["No limit found on Google Ads", "Google's policy pages name no US limit on regular search ads for this trade. Local Services Ads for this trade run only in California and Florida, with checks."], url: "https://support.google.com/localservices/answer/12174778?hl=en" },
  ];
  const CHECKED = "December 30, 2026";
  const $ = (s, r = document) => r.querySelector(s);
  const main = $("#main");
  let leads = [], stages = {}, counts = {}, loaded = false, tab = "notes";
  // The name on this phone. It goes on call notes and on the count of calls.
  const memory = {
    get: (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  };
  let who = memory.get("leadsbot-person");
  const filter = { q: "", stage: "", kind: "", sort: "first", phone: false, open: false, other: false };

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === false || v == null) continue;
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    n.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
    return n;
  };
  const safe = (u) => (typeof u === "string" && u.startsWith("https://") ? u : "");
  const out = (u, words) => (safe(u) ? el("a", { href: u, target: "_blank", rel: "noopener noreferrer" }, words) : null);
  let toastTimer;
  const toast = (m) => {
    const t = $("#toast");
    t.textContent = m;
    t.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("on"), 3500);
  };
  const send = async (path, method = "GET", body, keepalive = false) => {
    const r = await fetch("/api/" + path, { method, keepalive, headers: body ? { "content-type": "application/json" } : {}, body: body && JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || "The site did not answer. Please try again."), { status: r.status });
    return d;
  };
  const api = (path, method, body) => send("leads" + path, method, body);

  // Each tap on a Call button is kept on the phone until the site has saved it,
  // because the phone may leave the page or lose signal when the dialer opens.
  const waiting = () => { try { const q = JSON.parse(memory.get("leadsbot-calls") || "[]"); return Array.isArray(q) ? q : []; } catch { return []; } };
  const keep = (q) => memory.set("leadsbot-calls", JSON.stringify(q.slice(-200)));
  const sending = new Set();
  const sendCall = async (call) => {
    if (sending.has(call.key)) return;
    sending.add(call.key);
    let done = true;
    try { await send("calls", "POST", call, true); } catch (e) { done = e.status >= 400 && e.status < 500 && e.status !== 429; }
    if (done) keep(waiting().filter((c) => c.key !== call.key));
    sending.delete(call.key);
  };
  const sendCalls = () => waiting().forEach(sendCall);
  const lastTap = {};
  const countCall = (l) => {
    const at = Date.now();
    // A second tap on the same lead within a minute is the same call.
    if (at - (lastTap[l.id] || 0) < 6e4) return;
    lastTap[l.id] = at;
    const call = { key: Math.random().toString(36).slice(2, 12).padEnd(4, "0"), name: who, lead: l.id, at };
    keep([...waiting(), call]);
    sendCall(call);
  };
  // US numbers become +1 links, which every phone dialer understands.
  const dial = (p) => {
    const ext = /(?:ext\.?|x)\s*(\d+)\s*$/i.exec(p || "");
    const d = (ext ? p.slice(0, ext.index) : p || "").replace(/\D/g, "");
    const full = d.length === 10 ? "+1" + d : d.length === 11 && d[0] === "1" ? "+" + d : "";
    return full && "tel:" + full + (ext ? "," + ext[1] : "");
  };
  const stageOf = (l) => stages[l.id] || "New";
  const andList = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
  const opener = (l) => {
    if (l.opener) return l.opener;
    const NEED = { Website: "your website", "Business Profile": "your Google Business Profile", "More customers": "getting more customers", Marketing: "marketing", "Social media": "social media" };
    const needs = andList((l.needs || []).map((n) => NEED[n] || n));
    const forWhat = l.role ? ` for ${/^[aeiou]/i.test(l.role) ? "an" : "a"} ${l.role}` : needs ? ` asking for help with ${needs}` : "";
    if (!l.source) return "Hi, are you still looking for help with your marketing?";
    // The offer to repair stores is Google Business Profile and SEO help. It promises no results.
    const offer = l.trade === "repair" && !l.role ? " We help repair stores with their Google Business Profile and SEO." : "";
    return `Hi, we saw your ${l.role ? "job post" : "post"} on ${l.source}${forWhat}.${offer} Are you still looking?`;
  };
  // Owners asking for the service itself come before companies hiring for a marketing job.
  const hiring = (l) => !!l.role;
  const newest = (a, b) => String(b.date).localeCompare(String(a.date));
  // The list holds businesses that want SEO or more leads. Anything else stays one tap away,
  // and a lead that the team is already working never drops off the list.
  const listed = (l) => filter.other || !l.other || stageOf(l) !== "New" || counts[l.id] > 0;
  const SORTS = {
    first: (a, b) => !!dial(b.phone) - !!dial(a.phone) || hiring(a) - hiring(b) || !!b.open - !!a.open || newest(a, b),
    newest,
  };
  const callLink = (l) => (dial(l.phone) ? el("a", { class: "call", href: dial(l.phone), onclick: () => countCall(l), "aria-label": `Call ${l.title} at ${l.phone}` }, "Call " + l.phone) : null);

  function stagePicker(l) {
    const s = el("select", { "aria-label": "Stage for " + l.title, onchange: async () => {
      const old = stageOf(l);
      stages[l.id] = s.value;
      try { await api(`/${l.id}/stage`, "PUT", { stage: s.value }); toast("Stage saved."); }
      catch (e) { stages[l.id] = old; s.value = old; toast(e.message); }
    } }, STAGES.map((x) => el("option", { value: x, selected: x === stageOf(l) }, x)));
    return s;
  }

  function drawNav(current) {
    const link = (href, name, n, on) => el("a", { href, "data-link": true, "aria-current": on ? "page" : false }, name, el("span", {}, String(n)));
    $("#trades").replaceChildren(
      link("/", "Ready to call", leads.filter((l) => listed(l) && dial(l.phone)).length, current === ""),
      ...TRADES.map((t) => link("/" + t.id, t.name, leads.filter((l) => listed(l) && l.trade === t.id).length, current === t.id)));
    const on = $("#trades [aria-current]");
    if (on) $("#trades").scrollLeft = Math.max(0, on.offsetLeft - $("#trades").clientWidth / 3);
  }

  function row(l) {
    const href = `/${l.trade}/${l.id}`, call = callLink(l), n = counts[l.id] || 0;
    const picker = stagePicker(l);
    picker.className = "btn";
    return el("li", { class: "lead" },
      el("div", {},
        el("h3", {}, el("a", { href, "data-link": true }, l.title)),
        el("p", { class: "meta" }, [l.source && "Posted on " + l.source, l.posted, l.status].filter(Boolean).join(" · ") || "Added by your team"),
        !l.added && el("p", { class: "tags" }, el("span", {}, hiring(l) ? "Hiring for a job" : "Asking for the service"), l.open && el("span", { class: "open" }, "Still open")),
        l.ask && el("p", { class: "ask" }, l.ask)),
      el("div", { class: "acts" },
        call || el("p", { class: "none" }, "No published number"),
        el("a", { class: "btn", href, "data-link": true }, n ? `Notes (${n} from calls)` : "Notes"),
        picker));
  }

  function drawList(trade) {
    const t = TRADES.find((x) => x.id === trade);
    document.title = (t ? t.name : "Ready to call") + " · LeadsBot";
    const list = el("ul", { class: "list" }), count = el("p", { class: "quiet", role: "status" });
    const fill = () => {
      const q = filter.q.toLowerCase();
      const rows = leads.filter((l) => listed(l) && (t ? l.trade === trade : dial(l.phone)) && (!filter.stage || stageOf(l) === filter.stage) && (!t || !filter.phone || dial(l.phone)) && (!filter.open || l.open) && (!filter.kind || (filter.kind === "hiring") === hiring(l)) && (!q || [l.title, l.ask, (l.needs || []).join(" ")].join(" ").toLowerCase().includes(q))).sort(SORTS[filter.sort]);
      list.replaceChildren(...rows.map(row));
      count.textContent = rows.length === 1 ? "1 lead" : rows.length + " leads";
    };
    const search = el("input", { type: "search", placeholder: "Search by name, place or service", "aria-label": "Search leads", oninput: () => { filter.q = search.value; fill(); } });
    search.value = filter.q;
    const pick = (key, label, options, then) => {
      const s = el("select", { "aria-label": label, onchange: () => { filter[key] = s.value; fill(); then?.(); } }, options.map(([v, words]) => el("option", { value: v, selected: v === (filter[key] || "") }, words)));
      return s;
    };
    const toggle = (key, words) => {
      const b = el("button", { class: "btn", type: "button", "aria-pressed": String(filter[key]), onclick: () => { filter[key] = !filter[key]; b.setAttribute("aria-pressed", String(filter[key])); fill(); } }, words);
      return b;
    };
    const controls = el("div", { class: "controls" },
      pick("sort", "Sort leads", [["first", "Call first"], ["newest", "Newest first"]]),
      pick("kind", "Asking or hiring", [["", "All kinds"], ["asking", "Asking only"], ["hiring", "Hiring only"]]),
      pick("stage", "Show one stage", [["", "All stages"], ...STAGES.map((x) => [x, x])]),
      pick("other", "Which leads", [["", "SEO and leads"], ["1", "All requests"]], () => drawNav(trade)),
      toggle("open", "Still open"),
      t && toggle("phone", "With a number"));
    main.replaceChildren(...[
      el("h1", {}, t ? t.name : "Ready to call"),
      t ? el("div", { class: "rule" + (t.no ? " no" : "") }, el("b", {}, t.rule[0]), t.rule[1] + " ", out(t.url, "Google's page"))
        : el("p", { class: "quiet", style: "margin-top:8px;max-width:62ch" }, "Businesses that want SEO or more leads and publish a number, from all industries. Pick an industry above to see the rest."),
      el("div", { class: "tools" }, search, controls), count, el("div", { style: "height:8px" }), list].filter(Boolean));
    fill();
  }

  function drawLead(l) {
    document.title = l.title + " · LeadsBot";
    const t = TRADES.find((x) => x.id === l.trade);
    const panel = el("div", { class: "panel", role: "tabpanel" });
    const button = (id, words) => el("button", { type: "button", role: "tab", "data-tab": id, onclick: () => { tab = id; show(); } }, words);
    const tabs = el("div", { class: "tabs", role: "tablist" }, button("notes", "Notes"), button("calls", "Call notes"));
    const fact = (k, ...v) => (v.some(Boolean) ? [el("dt", {}, k), el("dd", {}, v)] : null);
    const pair = (k, ...v) => { const f = fact(k, ...v); return f && el("div", {}, f); };
    const show = () => {
      tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
      if (tab === "notes") {
        panel.replaceChildren(
          el("div", { class: "say" }, el("small", {}, "Opening line"), opener(l)),
          el("dl", {},
            pair("What they asked for", l.ask),
            pair("Kind of lead", !l.added && (hiring(l) ? "Hiring for a marketing job" : "Asking for the service")),
            pair("Services", (l.needs || []).join(", ")),
            pair("Where they posted", l.source),
            pair("When", l.posted),
            pair("Budget or pay", l.budget),
            pair("Status", l.status && `${l.status}, last checked ${l.checked || CHECKED}`),
            pair("Their post", out(l.url, "Open the post")),
            pair("Where the number is from", dial(l.phone) && out(l.phoneUrl, "See the page")),
            pair("Good to know", l.note)));
      } else calls();
    };
    const calls = async () => {
      const box = el("textarea", { rows: 3, maxlength: 4000 });
      const save = el("button", { class: "btn main", type: "submit" }, "Save note");
      const list = el("div", {}, el("p", { class: "quiet" }, "Loading call notes…"));
      const load = async () => {
        try {
          const notes = await api(`/${l.id}/notes`);
          counts[l.id] = notes.length;
          list.replaceChildren(...(notes.length ? notes.map((n) => el("div", { class: "note" }, el("p", {}, n.text),
            el("div", { class: "meta" }, [n.by, new Date(n.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })].filter(Boolean).join(", "), remove(n)))) : [el("p", { class: "quiet" }, "No call notes yet.")]));
        } catch (e) { list.replaceChildren(el("p", { class: "quiet" }, e.message)); }
      };
      const remove = (n) => {
        const b = el("button", { class: "link", type: "button", onclick: async () => {
          if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Tap again to delete"; setTimeout(() => { delete b.dataset.sure; b.textContent = "Delete"; }, 4000); return; }
          try { await api(`/${l.id}/notes/${n.key}`, "DELETE"); toast("Note deleted."); load(); } catch (e) { toast(e.message); }
        } }, "Delete");
        return b;
      };
      const form = el("form", { onsubmit: async (e) => {
        e.preventDefault();
        if (!box.value.trim()) return box.focus();
        save.disabled = true;
        try {
          await api(`/${l.id}/notes`, "POST", { text: box.value, by: who });
          box.value = ""; toast("Note saved."); await load();
        } catch (err) { toast(err.message); }
        save.disabled = false;
      } }, el("label", {}, "What happened on the call", box), el("p", { class: "quiet" }, "Saved as " + who), save);
      panel.replaceChildren(form, list);
      load();
    };
    const picker = stagePicker(l);
    const gone = l.added && el("button", { class: "link", type: "button", onclick: async () => {
      if (!gone.dataset.sure) { gone.dataset.sure = 1; gone.textContent = "Tap again to remove this lead"; return; }
      try { await api("/" + l.id, "DELETE"); leads = leads.filter((x) => x !== l); go("/" + l.trade); toast("Lead removed."); } catch (e) { toast(e.message); }
    } }, "Remove this lead");
    main.replaceChildren(el("article", { class: "detail" },
      el("a", { class: "back", href: "/" + l.trade, "data-link": true }, "Back to " + (t ? t.name : "leads")),
      el("h1", {}, l.title),
      callLink(l) || el("p", { class: "none", style: "margin-top:14px" }, "No published number. ", safe(l.url) ? "Reach them through their post, in Notes below." : ""),
      el("label", { class: "stage" }, "Stage", picker), tabs, panel, gone));
    show();
  }

  // The first page: nobody sees the leads until there is a name.
  function drawGate() {
    document.title = "Your name · LeadsBot";
    $("#trades").hidden = $("#addBtn").hidden = $("#whoBtn").hidden = true;
    const box = el("input", { name: "name", required: true, maxlength: 40, autocomplete: "name", autocapitalize: "words" });
    box.value = who ? "" : memory.get("leadsbot-name");
    const start = el("button", { class: "btn main", type: "submit" }, "Open the leads");
    const enter = async (name) => {
      start.disabled = true;
      try {
        who = (await send("people", "POST", { name })).name;
        memory.set("leadsbot-person", who);
        open();
      } catch (e) { toast(e.message); start.disabled = false; }
    };
    const names = el("div", { class: "names" });
    const known = el("div", { hidden: true }, el("p", { class: "quiet", style: "margin-bottom:8px" }, "Been here before? Tap your name."), names);
    main.replaceChildren(el("div", { class: "gate" },
      el("div", {}, el("h1", {}, "Who is calling?"),
        el("p", { class: "quiet", style: "margin-top:8px" }, "Your name goes on your call notes and on the count of calls you make.")),
      known,
      el("form", { onsubmit: (e) => { e.preventDefault(); if (box.value.trim()) enter(box.value); else box.focus(); } },
        el("label", {}, "Your name", box),
        el("p", { class: "quiet" }, "If someone else has the same name, add your last initial."),
        start,
        who && el("button", { class: "btn", type: "button", onclick: () => open() }, "Stay as " + who))));
    send("people").then((list) => {
      names.replaceChildren(...list.map((p) => el("button", { class: "btn", type: "button", onclick: () => enter(p.name) }, p.name)));
      known.hidden = !list.length;
    }).catch(() => {});
  }
  let gate = false;
  function open() {
    gate = !who;
    if (gate) return drawGate();
    $("#trades").hidden = $("#addBtn").hidden = $("#whoBtn").hidden = false;
    $("#whoBtn").textContent = who;
    $("#whoBtn").setAttribute("aria-label", `Calling as ${who}. Change name`);
    sendCalls();
    if (loaded) return route();
    main.replaceChildren(el("p", { class: "quiet pad" }, "Loading leads…"));
    load(true);
  }
  $("#whoBtn").onclick = () => { gate = true; drawGate(); scrollTo(0, 0); };

  function route() {
    if (!loaded || gate) return;
    const [trade = "", id] = location.pathname.split("/").filter(Boolean);
    const lead = id && leads.find((l) => l.id === id);
    const known = TRADES.some((t) => t.id === trade) ? trade : "";
    drawNav(known);
    lead ? drawLead(lead) : drawList(known);
  }
  const go = (path) => { history.pushState(null, "", path); tab = "notes"; route(); scrollTo(0, 0); main.focus({ preventScroll: true }); };
  addEventListener("popstate", () => { tab = "notes"; route(); });
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-link]");
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    go(a.getAttribute("href"));
  });

  async function load(first) {
    try {
      const d = await api("");
      const changed = JSON.stringify([d.leads.length, d.stages]) !== JSON.stringify([leads.length, stages]);
      ({ leads, stages } = d);
      counts = d.noteCounts;
      loaded = true;
      // Refresh the list only when nobody is typing and no lead is open.
      const busy = document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
      if (first || (changed && !busy && !location.pathname.split("/")[2])) route();
    } catch (e) {
      if (first) main.replaceChildren(el("p", {}, "The leads did not load. "), el("button", { class: "btn", type: "button", onclick: () => load(true) }, "Try again"));
    }
  }
  setInterval(() => document.hidden || gate || load(false), 30000);
  document.addEventListener("visibilitychange", () => { if (document.hidden || gate) return; sendCalls(); if (loaded) load(false); });
  addEventListener("online", sendCalls);

  const dlg = $("#addDialog"), form = $("#addForm");
  $("#addTrade").append(...TRADES.map((t) => el("option", { value: t.id }, t.name)));
  $("#addBtn").onclick = () => { const t = location.pathname.split("/")[1]; if (TRADES.some((x) => x.id === t)) $("#addTrade").value = t; dlg.showModal(); };
  $("#addCancel").onclick = () => dlg.close();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const b = $("[type=submit]", form);
    b.disabled = true;
    try {
      const lead = await api("", "POST", Object.fromEntries(new FormData(form)));
      leads.unshift(lead);
      form.reset(); dlg.close(); go(`/${lead.trade}/${lead.id}`); toast("Lead added.");
    } catch (err) { toast(err.message); }
    b.disabled = false;
  };
  open();
})();
