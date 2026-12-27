// The demo's sample data: this month so far and the two months before it, always relative to today.

const CATEGORIES = ["Food", "Transport", "Groceries", "Shopping", "Bills", "Health", "Fun", "Other"]; // as in ../app.js
const BUDGET = 1800;

/** One month of spending: [day, category, amount, note]. Days stop at 28, so every month has them all. */
const MONTH = [
  [1, "Bills", 45, "Phone plan"],
  [1, "Food", 8.5, "Nasi lemak"],
  [2, "Groceries", 32.4, "Fruit and veg"],
  [2, "Transport", 6.2, "LRT"],
  [3, "Bills", 139, "Internet"],
  [4, "Food", 10.5, "Chicken rice"],
  [5, "Bills", 118.6, "Electricity"],
  [5, "Transport", 50, "Petrol"],
  [6, "Fun", 22, "Cinema"],
  [7, "Food", 64.8, "Family dinner"],
  [7, "Groceries", 86.3, "Weekly shop"],
  [8, "Health", 38.9, "Vitamins"],
  [9, "Food", 7.2, "Kopi and toast"],
  [10, "Bills", 18.4, "Water"],
  [10, "Transport", 30, "Toll top-up"],
  [11, "Food", 11, "Mixed rice"],
  [12, "Shopping", 159, "Running shoes"],
  [13, "Food", 5.6, "Roti canai"],
  [13, "Transport", 17.5, "Grab"],
  [14, "Groceries", 92.15, "Weekly shop"],
  [15, "Fun", 24, "Badminton court"],
  [16, "Food", 13.5, "Laksa"],
  [17, "Other", 60, "Birthday gift"],
  [18, "Food", 26.8, "Team lunch"],
  [18, "Transport", 6.2, "LRT"],
  [19, "Health", 90, "Dentist"],
  [20, "Transport", 50, "Petrol"],
  [21, "Groceries", 78.9, "Weekly shop"],
  [22, "Food", 42.6, "Sushi"],
  [23, "Fun", 17.9, "Music subscription"],
  [24, "Food", 16.5, "Banana leaf rice"],
  [25, "Shopping", 35, "Phone case"],
  [26, "Food", 7.2, "Kopi and toast"],
  [27, "Transport", 8, "Parking"],
  [28, "Groceries", 84.75, "Weekly shop"],
];

/** Today's entries, RM 69.60 in all: the same as in the Portfolio's picture of the app. */
const TODAY = [
  ["Food", 14.5, "Lunch"],
  ["Transport", 6.2, "LRT"],
  ["Groceries", 48.9, "Weekly shop"],
];

export function ymd(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Bills stay the same each month; the rest is scaled, to the nearest 5 sen, so the months differ. */
function scaled(category, amount, by) {
  return category === "Bills" ? amount : Math.round(amount * by * 20) / 20;
}

/** What the app's two tables hold when the demo starts. */
export function sampleData(today) {
  const [year, month] = [today.getFullYear(), today.getMonth()];
  const expenses = [];
  function add(date, category, amount, note) {
    const n = expenses.length;
    // Just after midnight, in order: the app lists the newest first, and a Visitor's own entries come later.
    const created_at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, n).toISOString();
    expenses.push({ id: `sample-${n}`, amount, category, note, spent_on: ymd(date), created_at });
  }

  for (const [back, by] of [[2, 0.85], [1, 1.1], [0, 1]]) {
    for (const [day, category, amount, note] of MONTH) {
      const date = new Date(year, month - back, day);
      if (back > 0 || day < today.getDate()) add(date, category, scaled(category, amount, by), note);
    }
  }
  for (const entry of TODAY) add(today, ...entry);

  return { settings: { monthly_budget: BUDGET, categories: CATEGORIES }, expenses };
}
