// The one server function behind the site. It serves the leads and saves stages,
// call notes, added leads, names and calls in Netlify Blobs, so every phone sees the same data.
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

// A person is known by name alone. "sam" and " Sam " are the same person.
const DAY = 864e5;
const cleanName = (value) => (typeof value === "string" ? value.normalize("NFC").replace(/[\p{C}\s]+/gu, " ").trim().slice(0, 40).trim() : "");
const personId = (name) => Buffer.from(name.toLowerCase()).toString("base64url");
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

async function savePerson(store, value) {
  const name = cleanName(value);
  if (!/[\p{L}\p{N}]/u.test(name)) return null;
  const id = personId(name);
  const known = await store.get("person/" + id, { type: "json" });
  if (known) return { id, name: known.name };
  await store.setJSON("person/" + id, { name, at: new Date().toISOString() }, { onlyIfNew: true });
  return { id, name };
}

const readPeople = async (store) =>
  (await readAll(store, "person/")).map((row) => ({ id: row.key, name: row.value.name })).sort((a, b) => a.name.localeCompare(b.name));

// A call is one empty record. Its key holds the day, person, lead and time,
// so counting calls never has to open a record.
async function readCalls(store, from, to) {
  const days = Math.floor(to / DAY) - Math.floor(from / DAY) + 1;
  const prefixes = days > 40 ? ["call/"] : Array.from({ length: days }, (_, i) => `call/${dayOf(from + i * DAY)}/`);
  const lists = await Promise.all(prefixes.map((prefix) => store.list({ prefix })));
  return lists
    .flatMap(({ blobs }) => blobs)
    .map(({ key }) => {
      const [, , person, lead, stamp] = key.split("/");
      return { person, lead, at: parseInt(stamp, 10) };
    })
    .filter((call) => call.at >= from && call.at < to)
    .sort((a, b) => b.at - a.at);
}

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
  if (!["leads", "people", "calls"].includes(root)) return bad("Not found", 404);

  let body = {};
  if (method === "POST" || method === "PUT") {
    if (!(req.headers.get("content-type") || "").includes("application/json")) return bad("Send JSON", 415);
    try {
      body = (await req.json()) || {};
    } catch {
      return bad("That was not valid JSON");
    }
  }

  if (root === "people" && !id) {
    if (method === "GET") return json(await readPeople(store));
    if (method === "POST") {
      const person = await savePerson(store, body.name);
      return person ? json(person, 201) : bad("Put in your name first");
    }
  }

  // The call tracker site reads this.
  if (root === "calls" && !id && method === "GET") {
    const query = new URL(req.url).searchParams;
    const now = Date.now();
    const to = Math.min(Number(query.get("to")) || Infinity, now + DAY);
    const from = Math.max(Number(query.get("from")) || 0, 0);
    if (!(from < to)) return bad("The start has to be before the end");
    const [people, calls, added] = await Promise.all([readPeople(store), readCalls(store, from, to), readAll(store, "lead/")]);
    const called = new Set(calls.map((call) => call.lead));
    const leads = Object.fromEntries([...seed, ...added.map((row) => row.value)].filter((lead) => called.has(lead.id)).map((lead) => [lead.id, lead.title]));
    return json({ people, calls, leads });
  }

  // One tap on a Call button. The phone picks the key, so a repeat of the same tap is not counted twice.
  if (root === "calls" && !id && method === "POST") {
    const now = Date.now();
    if (!ID.test(body.lead || "") || !/^[a-z0-9]{4,12}$/.test(body.key || "")) return bad("That call is missing something");
    if (!seedIds.has(body.lead) && !(await store.get("lead/" + body.lead))) return bad("That lead is no longer here", 404);
    const person = await savePerson(store, body.name);
    if (!person) return bad("Put in your name first");
    const at = Number.isInteger(body.at) && body.at > now - 7 * DAY && body.at < now + 6e4 ? body.at : now;
    await store.set(`call/${dayOf(at)}/${person.id}/${body.lead}/${at}-${body.key}`, "1");
    return json({ ok: true }, 201);
  }
  if (root !== "leads") return bad("Not found", 404);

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
