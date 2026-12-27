// Runs before ../app.js and gives it a stand-in for Supabase, filled with sample data.
import { createFakeSupabase } from "./fake-supabase.mjs";
import { sampleData, ymd } from "./sample-data.mjs";

function tabStorage() {
  try {
    return sessionStorage;
  } catch {
    return null; // blocked by the browser's settings
  }
}

const now = new Date();
const demo = createFakeSupabase({ storage: tabStorage(), seed: () => sampleData(now), day: ymd(now) });

window.APP_CONFIG = {}; // app.js reads the Supabase address and key from here; the demo has none
window.supabase = { createClient: () => demo.client };

document.getElementById("demo-reset").addEventListener("click", () => {
  demo.reset();
  location.reload();
});
