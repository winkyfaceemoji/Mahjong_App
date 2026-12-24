// Lesson progress, kept in this browser: { stepId: { done, best } }.
const KEY = 'mj-learn';
export function readProgress() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { return {}; }
}
export function saveStep(id, { done, best }) {
  const p = readProgress(), old = p[id] || {};
  p[id] = { done: !!(old.done || done), best: Math.max(old.best || 0, best || 0) };
  localStorage.setItem(KEY, JSON.stringify(p));
}
