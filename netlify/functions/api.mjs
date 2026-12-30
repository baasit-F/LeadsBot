// The one server function behind the site. It serves the leads and saves stages,
// call notes and added leads in Netlify Blobs, so every phone sees the same data.
import { getStore } from "@netlify/blobs";
import seed from "../../data/leads.mjs";

export const config = { path: "/api/*" };

const STAGES = ["New", "Called", "Talking", "Won", "Passed"];
const TRADES = ["repair", "hvac", "plumbing", "electrical", "garage-door", "roofing", "remodeling", "interior-design"];
const ID = /^[a-z0-9][a-z0-9-]{0,90}$/;
const seedIds = new Set(seed.map((lead) => lead.id));

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow, noarchive",
    },
  });
const bad = (message, status = 400) => json({ error: message }, status);
const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const https = (value) => (/^https:\/\/\S+$/.test(value) ? value : "");
const newKey = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

async function readAll(store, prefix) {
  const { blobs } = await store.list({ prefix });
  const rows = await Promise.all(
    blobs.map(async ({ key }) => ({ key: key.slice(prefix.length), value: await store.get(key, { type: "json" }) })),
  );
  return rows.filter((row) => row.value);
}

export default async (req) => {
  const store = getStore({ name: "leadsbot", consistency: "strong" });
  const [root, id, what, noteKey] = new URL(req.url).pathname.split("/").filter(Boolean).slice(1);
  const method = req.method;
  if (root !== "leads") return bad("Not found", 404);

  let body = {};
  if (method === "POST" || method === "PUT") {
    if (!(req.headers.get("content-type") || "").includes("application/json")) return bad("Send JSON", 415);
    try {
      body = (await req.json()) || {};
    } catch {
      return bad("That was not valid JSON");
    }
  }

  // Everything the list needs, in one call.
  if (!id && method === "GET") {
    const [added, stages, notes] = await Promise.all([
      readAll(store, "lead/"),
      readAll(store, "stage/"),
      store.list({ prefix: "note/" }),
    ]);
    const counts = {};
    for (const { key } of notes.blobs) {
      const lead = key.split("/")[1];
      counts[lead] = (counts[lead] || 0) + 1;
    }
    return json({
      leads: [...added.map((row) => row.value), ...seed],
      stages: Object.fromEntries(stages.map((row) => [row.key, row.value.stage])),
      noteCounts: counts,
    });
  }

  if (!id && method === "POST") {
    const title = text(body.title, 140);
    const trade = TRADES.includes(body.trade) ? body.trade : "";
    if (!title || !trade) return bad("A lead needs a name and an industry");
    const lead = {
      id: "added-" + newKey(),
      trade,
      title,
      phone: text(body.phone, 30),
      phoneUrl: "",
      ask: text(body.ask, 1000),
      url: https(text(body.url, 600)),
      needs: [],
      source: "",
      posted: "",
      status: "",
      open: false,
      date: new Date().toISOString().slice(0, 7),
      added: new Date().toISOString(),
    };
    await store.setJSON("lead/" + lead.id, lead);
    return json(lead, 201);
  }

  if (!id || !ID.test(id)) return bad("Not found", 404);
  if (!seedIds.has(id) && !(await store.get("lead/" + id))) return bad("That lead is no longer here", 404);

  if (!what && method === "DELETE") {
    if (seedIds.has(id)) return bad("Mark this lead as Passed instead");
    const { blobs } = await store.list({ prefix: `note/${id}/` });
    await Promise.all([...blobs.map((b) => store.delete(b.key)), store.delete("stage/" + id), store.delete("lead/" + id)]);
    return json({ ok: true });
  }

  if (what === "stage" && method === "PUT") {
    if (!STAGES.includes(body.stage)) return bad("Unknown stage");
    await store.setJSON("stage/" + id, { stage: body.stage, at: new Date().toISOString() });
    return json({ ok: true });
  }

  // Each call note is its own record, so two people can write at the same time.
  if (what === "notes") {
    const prefix = `note/${id}/`;
    if (method === "GET" && !noteKey) {
      const rows = await readAll(store, prefix);
      return json(rows.map((r) => ({ key: r.key, ...r.value })).sort((a, b) => b.at.localeCompare(a.at)));
    }
    if (method === "POST" && !noteKey) {
      const note = { text: text(body.text, 4000), by: text(body.by, 40), at: new Date().toISOString() };
      if (!note.text) return bad("Write something first");
      const key = newKey();
      await store.setJSON(prefix + key, note);
      return json({ key, ...note }, 201);
    }
    if (method === "DELETE" && noteKey && ID.test(noteKey)) {
      await store.delete(prefix + noteKey);
      return json({ ok: true });
    }
  }
  return bad("Not found", 404);
};
