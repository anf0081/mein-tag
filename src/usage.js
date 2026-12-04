// Nutzung der Claude-API mitschreiben und Kosten schätzen (USD pro 1 Mio. Tokens).
export const PRICES = {
  'claude-sonnet-5-5': { in: 2, out: 10 },
  'claude-haiku-5-5': { in: 0.10, out: 0.50 },
  'deepseek-flash': { in: 0.14, out: 0.28 },
  'deepseek-v4-pro': { in: 0.43, out: 0.87 },
};
const SEARCH_USD = 10 / 1000;

/** Geschätzte Kosten eines einzelnen Aufrufs in USD (null, wenn das Modell keinen Preis hat). */
export function callCost(model, u) {
  const p = PRICES[model]; if (!p || !u) return null;
  const tin = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
  return (tin / 1e6) * p.in + ((u.output_tokens || 0) / 1e6) * p.out + (u.server_tool_use?.web_search_requests || 0) * SEARCH_USD;
}

export function recordUsage(state, model, u, month, day = null) {
  if (!u) return;
  if (day) { // Tageskosten (für Tageslimits bei geteiltem Schlüssel), nur die letzten Tage behalten
    const d = (state.usage_days ||= {}); const c = callCost(model, u) ?? 0;
    const e = (d[day] ||= { usd: 0, calls: 0 }); e.usd += c; e.calls += 1;
    for (const k of Object.keys(d).sort().slice(0, -40)) delete d[k];
  }
  const m = ((state.usage ||= {})[month] ||= {});
  const r = (m[model] ||= { calls: 0, in: 0, out: 0, searches: 0 });
  r.calls += 1;
  r.in += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
  r.out += u.output_tokens || 0;
  r.searches += u.server_tool_use?.web_search_requests || 0;
  const months = Object.keys(state.usage).sort();
  for (const old of months.slice(0, -6)) delete state.usage[old];
}

export function usageSummary(state, month) {
  const m = state.usage?.[month] || {};
  let usd = 0, calls = 0, known = true;
  const rows = [];
  for (const [model, r] of Object.entries(m)) {
    const p = PRICES[model]; calls += r.calls;
    const cost = p ? (r.in / 1e6) * p.in + (r.out / 1e6) * p.out + r.searches * SEARCH_USD : null;
    if (cost === null) known = false; else usd += cost;
    rows.push({ model, provider: model.startsWith('deepseek') ? 'DeepSeek' : model.startsWith('claude') ? 'Claude' : 'Andere', calls: r.calls, usd: cost === null ? null : Math.round(cost * 10000) / 10000 });
  }
  rows.sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0));
  return { month, calls, usd: Math.round(usd * 10000) / 10000, known, models: m, rows };
}

/** Verbrauch und Limits eines Kontos mit geteiltem Schlüssel */
export function budgetOf(state, s, today) {
  const day = state.usage_days?.[today] || { usd: 0, calls: 0 };
  const month = Object.entries(state.usage_days || {}).filter(([k]) => k.slice(0, 7) === today.slice(0, 7)).reduce((n, [, v]) => n + v.usd, 0);
  const msgs = state.shared_msgs?.date === today ? state.shared_msgs.n : 0;
  const over = day.usd >= s.daily_usd ? 'day' : month >= s.monthly_usd ? 'month' : null;
  return { day_usd: Math.round(day.usd * 1000) / 1000, month_usd: Math.round(month * 1000) / 1000, daily_usd: s.daily_usd, monthly_usd: s.monthly_usd, msgs, daily_msgs: s.daily_msgs, over: !!over, reason: over === 'month' ? 'Monatslimit für den geteilten KI-Zugang erreicht' : over ? 'Tageslimit für den geteilten KI-Zugang erreicht' : null, kind: over };
}

