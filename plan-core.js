/* 100 Day Plan: dates, periods and targets. Used by the server (plan.js) and the page (plan-ui.js), so both count the
   same way. Dates are YYYY-MM-DD strings. Holds no data about anyone. */
const D = 86400e3, t = d => Date.parse(d + 'T00:00:00Z'), s = n => new Date(n).toISOString().slice(0, 10);
export const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(t(d)) && s(t(d)) === d;
export const addDays = (d, n) => s(t(d) + n * D);
export const daysBetween = (a, b) => Math.round((t(b) - t(a)) / D);
export const isWeekend = d => [0, 6].includes(new Date(t(d)).getUTCDay());
export const addMonths = (d, n) => {
  const [y, m, day] = d.split('-').map(Number), last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return s(Date.UTC(y, m - 1 + n, Math.min(day, last)));
};
export const planEnd = plan => addDays(plan.start, plan.days - 1);
export const CADENCES = { day: 'per day', week: 'per week', month: 'per month', once: 'in total' };

/** The day, week, month or whole plan that a date falls in for this goal. Weeks and months count from the start date. */
export function period(goal, plan, date) {
  const end = planEnd(plan), n = daysBetween(plan.start, date);
  if (goal.cadence === 'day') return { from: date, to: date, no: n + 1 };
  if (goal.cadence === 'week') { const w = Math.floor(n / 7), from = addDays(plan.start, w * 7); return { from, to: addDays(from, 6), no: w + 1 }; }
  if (goal.cadence === 'month') {
    let k = 0;
    if (n < 0) while (addMonths(plan.start, k) > date) k--; else while (addMonths(plan.start, k + 1) <= date) k++;
    return { from: addMonths(plan.start, k), to: addDays(addMonths(plan.start, k + 1), -1), no: k + 1 };
  }
  return { from: plan.start, to: goal.dueOn || end, no: 1 };
}
const workdays = (from, count) => { let n = 0; for (let i = 0; i < count; i++) if (!isWeekend(addDays(from, i))) n++; return n; };
/** How many are due in the first `days` days of the plan (whole weeks and months; a part week counts by its share). */
export function targetFor(goal, plan, days) {
  const d = Math.max(0, Math.min(days, plan.days));
  if (goal.cadence === 'day') return goal.target * (goal.weekdaysOnly ? workdays(plan.start, d) : d);
  if (goal.cadence === 'week') return Math.round(goal.target * d / 7);
  if (goal.cadence === 'month') return Math.round(goal.target * d * 12 / 365);
  return goal.target;
}
/** Done so far against what should be done by the end of yesterday (today still has time). One-time goals are never "behind" before their date. */
export function progress(goal, plan, done, today) {
  const total = targetFor(goal, plan, plan.days);
  const gone = Math.max(0, Math.min(plan.days, daysBetween(plan.start, today)));
  const expected = goal.cadence === 'once' ? (today > (goal.dueOn || planEnd(plan)) ? goal.target : 0)
    : goal.cadence === 'day' ? targetFor(goal, plan, gone)
      : goal.cadence === 'week' ? Math.min(total, goal.target * Math.floor(gone / 7))
        : Math.min(total, goal.target * (period(goal, plan, addDays(plan.start, gone)).no - 1));
  return { done, total, expected, behind: Math.max(0, expected - done) };
}
