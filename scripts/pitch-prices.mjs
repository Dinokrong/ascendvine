// Fetches free daily closes for every AIG stock pitch (stock-sdk, ISC license) and saves them
// through the Supabase function "pitch-prices". Run by .github/workflows/pitch-prices.yml.
import { StockSDK } from 'stock-sdk';

const URL = 'https://tkzxbjbsdqucpavvcdnb.supabase.co/functions/v1/pitch-prices';
const SECRET = process.env.PITCH_JOB_SECRET;
if (!SECRET) throw new Error('PITCH_JOB_SECRET is not set');
const call = async (body) => {
  const r = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-job-secret': SECRET }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(r.status + ' ' + JSON.stringify(j));
  return j;
};
const ymd = (d) => d.toISOString().slice(0, 10).replaceAll('-', '');

const sdk = new StockSDK({ timeout: 20000 });
const { pitches } = await call({ action: 'list' });
const first = new Map();
for (const p of pitches) if (!first.has(p.symbol) || p.pitch_date < first.get(p.symbol)) first.set(p.symbol, p.pitch_date);

const prices = [], adjBy = new Map(), failed = [];
for (const [sym, d0] of first) {
  try {
    const start = new Date(d0); start.setDate(start.getDate() - 21);
    // split- and dividend-adjusted closes, so returns are real returns
    const k = await sdk.kline.us(sym, { period: 'daily', startDate: ymd(start), adjust: 'qfq' });
    const m = new Map();
    for (const x of k) if (x.close > 0) { prices.push({ symbol: sym, d: x.date, close: x.close }); m.set(x.date, x.close); }
    adjBy.set(sym, m);
    console.log(sym, k.length, 'days');
  } catch (e) { failed.push(sym); console.log(sym, 'failed', e.message); }
}

// factor = adjusted / as-traded close on the pitch day, so old (pre-split) targets line up
const factors = [];
for (const p of pitches) {
  const adj = adjBy.get(p.symbol); if (!adj) continue;
  try {
    const a = new Date(p.pitch_date); a.setDate(a.getDate() - 10);
    const b = new Date(p.pitch_date); b.setDate(b.getDate() + 7);
    const raw = await sdk.kline.us(p.symbol, { period: 'daily', startDate: ymd(a), endDate: ymd(b), adjust: '' });
    const day = raw.filter((x) => x.date <= p.pitch_date && adj.has(x.date)).at(-1);
    if (day && day.close > 0) factors.push({ id: p.id, adj: adj.get(day.date) / day.close });
  } catch { /* keep the old factor */ }
}

console.log(await call({ action: 'save', prices, factors }));
if (failed.length === first.size) process.exit(1);
