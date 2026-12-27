// Stands in for the Supabase client in the demo. It has only the calls ../app.js makes, keeps the data in this
// browser tab and sends nothing anywhere. If app.js starts using another Supabase call, add it here.

const KEY = "daily-expenses-demo-v1";
const USER = { id: "demo", email: "demo@example.com" };

/**
 * @param storage sessionStorage, or null when the browser refuses it
 * @param seed    returns the data the demo starts with: { settings, expenses }
 * @param today   returns today's date; data last saved on another day is dropped, because the samples are dated around today
 */
export function createFakeSupabase({ storage, seed, today }) {
  const tables = load() ?? fresh();

  function fresh() {
    const { settings, expenses } = seed();
    return { settings: [{ user_id: USER.id, ...settings }], expenses };
  }
  function load() {
    try {
      const saved = JSON.parse(storage.getItem(KEY));
      return saved?.day === today() ? saved.tables : null;
    } catch {
      return null; // refused or damaged
    }
  }
  function save() {
    try {
      storage.setItem(KEY, JSON.stringify({ day: today(), tables }));
    } catch { /* refused or full: the changes last until the page is reloaded */ }
  }

  /** One query. Like Supabase's, it is built up call by call and runs when awaited. */
  function from(table) {
    const filters = [];
    const sorts = [];
    let action = "select";
    let values; // what to insert or update
    let slice = [0, Infinity];
    let single = false;

    const matches = (row) => filters.every((test) => test(row));
    const compare = (a, b) => {
      for (const [column, direction] of sorts) {
        if (a[column] !== b[column]) return a[column] < b[column] ? -direction : direction;
      }
      return 0;
    };

    const run = {
      select() {
        const rows = structuredClone(tables[table].filter(matches).sort(compare).slice(...slice));
        return single ? rows[0] ?? null : rows;
      },
      insert() {
        const id = `${Date.now()}-${Math.random()}`;
        tables[table].push({ id, created_at: new Date().toISOString(), ...values });
        save();
        return null;
      },
      update() {
        for (const row of tables[table].filter(matches)) Object.assign(row, structuredClone(values));
        save();
        return null;
      },
      delete() {
        tables[table] = tables[table].filter((row) => !matches(row));
        save();
        return null;
      },
    };

    const query = {
      select: () => query, // every column, whichever were asked for
      insert(row) { [action, values] = ["insert", row]; return query; },
      update(patch) { [action, values] = ["update", patch]; return query; },
      delete() { action = "delete"; return query; },
      eq(column, value) { filters.push((row) => row[column] === value); return query; },
      gte(column, value) { filters.push((row) => row[column] >= value); return query; },
      lt(column, value) { filters.push((row) => row[column] < value); return query; },
      order(column, { ascending = true } = {}) { sorts.push([column, ascending ? 1 : -1]); return query; },
      range(first, last) { slice = [first, last + 1]; return query; },
      maybeSingle() { single = true; return query; },
      then: (resolve, reject) =>
        Promise.resolve().then(() => ({ data: run[action](), error: null })).then(resolve, reject),
    };
    return query;
  }

  return {
    client: {
      from,
      auth: { onAuthStateChange: (callback) => callback("INITIAL_SESSION", { user: USER }) },
    },
    /** Forgets the Visitor's changes; reload the page afterwards. */
    reset() {
      try {
        storage.removeItem(KEY);
      } catch { /* refused: nothing was saved */ }
    },
  };
}
