// Run with: node --test demo/demo.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { createFakeSupabase } from "./fake-supabase.mjs";
import { sampleData, ymd } from "./sample-data.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const APP = read("../app.js");
const total = (rows) => Number(rows.reduce((sum, x) => sum + x.amount, 0).toFixed(2));
const inMonth = (rows, month) => rows.filter((x) => x.spent_on.startsWith(month));

describe("sample data", () => {
  const days = {
    "the 1st": { today: new Date(2026, 10, 1), months: ["2026-09", "2026-10", "2026-11"] },
    "the 31st": { today: new Date(2026, 11, 31), months: ["2026-10", "2026-11", "2026-12"] },
    "January": { today: new Date(2027, 0, 15), months: ["2026-11", "2026-12", "2027-01"] },
    "the end of February": { today: new Date(2027, 1, 28), months: ["2026-12", "2027-01", "2027-02"] },
  };

  for (const [name, { today, months }] of Object.entries(days)) {
    describe(`on ${name}`, () => {
      const { settings, expenses } = sampleData(today);
      const budget = settings.monthly_budget;

      test("covers this month and the two before it", () => {
        assert.deepEqual([...new Set(expenses.map((x) => x.spent_on.slice(0, 7)))].sort(), months);
      });
      test("has nothing dated after today", () => {
        assert.deepEqual(expenses.filter((x) => x.spent_on > ymd(today)), []);
      });
      test("spends RM 69.60 today, like the card's picture", () => {
        const todays = expenses.filter((x) => x.spent_on === ymd(today));
        assert.equal(todays.length, 3);
        assert.equal(total(todays), 69.6);
      });
      test("keeps this month within the budget", () => {
        assert.ok(total(inMonth(expenses, months[2])) < budget);
      });
      test("brings last month close to the budget, so its warning shows", () => {
        const used = total(inMonth(expenses, months[1])) / budget;
        assert.ok(used >= 0.8 && used < 1, `used ${used}`);
      });
    });
  }

  test("starts with the app's own categories and a budget", () => {
    const [, list] = APP.match(/const DEFAULT_CATEGORIES = (\[.*?\]);/);
    const { settings } = sampleData(new Date(2026, 11, 27));
    assert.deepEqual(settings.categories, JSON.parse(list));
    assert.equal(settings.monthly_budget, 1800);
  });
  test("uses every category, and no others", () => {
    const { settings, expenses } = sampleData(new Date(2026, 11, 27));
    assert.deepEqual([...new Set(expenses.map((x) => x.category))].sort(), [...settings.categories].sort());
  });
  test("gives every entry its own id and a positive amount in whole sen", () => {
    const { expenses } = sampleData(new Date(2026, 11, 27));
    assert.equal(new Set(expenses.map((x) => x.id)).size, expenses.length);
    assert.deepEqual(expenses.filter((x) => !(x.amount > 0) || Number(x.amount.toFixed(2)) !== x.amount), []);
  });
  test("counts every sample as added before now, so a Visitor's own entry is listed first", () => {
    const now = new Date(2026, 11, 27, 0, 5);
    assert.deepEqual(sampleData(now).expenses.filter((x) => x.created_at >= now.toISOString()), []);
  });
});

/** Like sessionStorage: strings only. */
function tabStorage() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, String(value)),
    removeItem: (key) => void items.delete(key),
  };
}
const row = (id, spent_on, time, amount = 5, category = "Food") =>
  ({ id, spent_on, created_at: `${spent_on}T${time}:00.000Z`, amount, category, note: null });
const seed = () => ({
  settings: { monthly_budget: 100, categories: ["Food", "Fun"] },
  expenses: [
    row("nov", "2026-11-30", "09:00"),
    row("early", "2026-12-01", "09:00", 1),
    row("late", "2026-12-01", "10:00", 2, "Fun"),
    row("mid", "2026-12-15", "09:00", 3),
    row("jan", "2027-01-01", "09:00"),
  ],
});
const start = (storage = tabStorage(), day = "2026-12-27") => createFakeSupabase({ storage, seed, today: () => day });

// The queries below are written the way app.js writes them.
async function december(client) {
  const { data, error } = await client.from("expenses").select("*")
    .gte("spent_on", "2026-12-01").lt("spent_on", "2027-01-01")
    .order("spent_on", { ascending: false }).order("created_at", { ascending: false });
  assert.equal(error, null);
  return data;
}
const ids = (rows) => rows.map((x) => x.id);

describe("the stand-in for Supabase", () => {
  test("lists one month, newest first", async () => {
    assert.deepEqual(ids(await december(start().client)), ["mid", "late", "early"]);
  });

  test("pages through everything, oldest first, for the CSV backup", async () => {
    const { client } = start();
    const page = (from, to) => client.from("expenses").select("spent_on,category,amount,note")
      .order("spent_on").order("created_at").order("id").range(from, to);
    assert.deepEqual(ids((await page(0, 2)).data), ["nov", "early", "late"]);
    assert.deepEqual(ids((await page(3, 5)).data), ["mid", "jan"]);
  });

  test("adds an expense and lists it before the day's earlier ones", async () => {
    const { client } = start();
    const { error } = await client.from("expenses").insert({ amount: 9.9, category: "Fun", note: "Arcade", spent_on: "2026-12-15" });
    assert.equal(error, null);
    const [first, second] = await december(client);
    assert.deepEqual([first.amount, first.category, first.note], [9.9, "Fun", "Arcade"]);
    assert.equal(second.id, "mid");
  });

  test("gives each added expense its own id", async () => {
    const { client } = start();
    for (const amount of [1, 2]) await client.from("expenses").insert({ amount, category: "Fun", note: null, spent_on: "2026-12-20" });
    const added = (await december(client)).slice(0, 2);
    assert.ok(added.every((x) => x.id));
    assert.notEqual(added[0].id, added[1].id);
  });

  test("changes only the expense that was edited", async () => {
    const { client } = start();
    const { error } = await client.from("expenses").update({ amount: 42 }).eq("id", "late");
    assert.equal(error, null);
    assert.deepEqual((await december(client)).map((x) => x.amount), [3, 42, 1]);
  });

  test("deletes only the expense that was deleted", async () => {
    const { client } = start();
    const { error } = await client.from("expenses").delete().eq("id", "late");
    assert.equal(error, null);
    assert.deepEqual(ids(await december(client)), ["mid", "early"]);
  });

  test("relabels every entry of a renamed category", async () => {
    const { client } = start();
    await client.from("expenses").update({ category: "Meals" }).eq("category", "Food");
    assert.deepEqual((await december(client)).map((x) => x.category), ["Meals", "Fun", "Meals"]);
  });

  test("saves the signed-in user's settings", async () => {
    const { client } = start();
    const user = await signedInUser(client);
    const { error } = await client.from("settings").update({ monthly_budget: 250 }).eq("user_id", user.id);
    assert.equal(error, null);
    const { data } = await client.from("settings").select("*").maybeSingle();
    assert.equal(data.monthly_budget, 250);
    assert.deepEqual(data.categories, ["Food", "Fun"]);
  });

  test("hands out copies, so the app can't change what is saved by accident", async () => {
    const { client } = start();
    (await december(client))[0].amount = 999;
    assert.equal((await december(client))[0].amount, 3);
  });

  test("signs the Visitor in as a made-up user", async () => {
    assert.equal((await signedInUser(start().client)).email, "demo@example.com");
  });

  test("keeps changes when the page is reloaded", async () => {
    const storage = tabStorage();
    await start(storage).client.from("expenses").delete().eq("id", "mid");
    assert.deepEqual(ids(await december(start(storage).client)), ["late", "early"]);
  });

  test("starts again after a reset", async () => {
    const storage = tabStorage();
    const demo = start(storage);
    await demo.client.from("expenses").delete().eq("id", "mid");
    demo.reset();
    assert.deepEqual(ids(await december(start(storage).client)), ["mid", "late", "early"]);
  });

  test("starts again on a new day, so the sample data is never out of date", async () => {
    const storage = tabStorage();
    await start(storage, "2026-12-27").client.from("expenses").delete().eq("id", "mid");
    assert.equal((await december(start(storage, "2026-12-28").client)).length, 3);
  });

  test("keeps a change made after midnight in a page opened the day before", async () => {
    const storage = tabStorage();
    let day = "2026-12-27";
    const open = () => createFakeSupabase({ storage, seed, today: () => day }).client;
    const client = open();
    day = "2026-12-28";
    await client.from("expenses").delete().eq("id", "mid");
    assert.deepEqual(ids(await december(open())), ["late", "early"]);
  });

  test("starts again when what it saved is damaged", async () => {
    const storage = { ...tabStorage(), getItem: () => "{oops" };
    assert.equal((await december(start(storage).client)).length, 3);
  });

  for (const [name, storage] of [["refused", null], ["full", { ...tabStorage(), setItem() { throw new Error("full"); } }]]) {
    test(`still works in the open page when the browser's storage is ${name}`, async () => {
      const demo = start(storage);
      const { error } = await demo.client.from("expenses").delete().eq("id", "mid");
      assert.equal(error, null);
      assert.deepEqual(ids(await december(demo.client)), ["late", "early"]);
      demo.reset();
    });
  }
});

describe("the demo page", () => {
  const page = read("index.html");
  /** The app's screens: everything from the sign-in form to the toast. */
  const screens = (html) => html.match(/<!-- Sign-in -->.*<div id="toast"[^\n]*/s)?.[0];

  test("has the same screens as the real app (if this fails, copy them from ../index.html)", () => {
    assert.ok(screens(page), "no screens found");
    assert.equal(screens(page), screens(read("../index.html")));
  });
  test("runs the real app's code and styles, after the stand-in is ready", () => {
    assert.match(page, /<link rel="stylesheet" href="\.\.\/style\.css">/);
    const scripts = [...page.matchAll(/<script ([^>]*)>/g)].map(([, attributes]) => attributes);
    assert.deepEqual(scripts, ['type="module" src="demo.mjs"', 'defer src="../app.js"']);
  });
  test("may not connect to any server", () => {
    const [, policy] = page.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/) ?? [, ""];
    assert.match(policy, /default-src 'none'/);
    assert.match(policy, /connect-src 'none'/);
    assert.doesNotMatch(policy, /unsafe|https?:|\*/);
  });
  test("hides the password, the CSV backup and signing out", () => {
    const [, hidden] = read("demo.css").match(/([^{}]*)\{ display: none; \}/);
    for (const id of ["password-form", "export", "signout"]) assert.match(hidden, new RegExp(`#${id}\\b`));
  });
  test("is left out of search results", () => {
    assert.match(page, /<meta name="robots" content="noindex">/);
  });
});

function signedInUser(client) {
  return new Promise((resolve) => client.auth.onAuthStateChange((event, session) => resolve(session.user)));
}
