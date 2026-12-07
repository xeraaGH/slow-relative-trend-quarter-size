// BTC Ledger bot: slow cross-sectional relative trend vs BTC, quarter-size
// entries, trailing stop + hard stop + equity drawdown brake.
// Causal only: every decision uses candles already seen. No schedule, no
// hardcoded prices or timestamps. Deterministic, no randomness, no deps.

type Asset = "ETH" | "SOL" | "RAY";
const ASSETS: Asset[] = ["ETH", "SOL", "RAY"];

// Strategy parameters (15-minute candles).
const FAST = 12; // fast EMA span
const SLOW = 56; // slow EMA span
const MOM = 24; // momentum lookback (6h)
const MOM_W = 0.5; // momentum weight in the cross-sectional rank score
const TREND_MIN = 0.005; // fast/slow EMA gap needed to enter
const MOM_MIN = 0.02; // 6h return needed to enter (fee-aware: >> 0.6% round trip)
const EXIT_BAND = 0.003; // exit when EMA gap falls below -0.3%
const MOM_EXIT = 0.01; // exit when 6h return falls below -1%
const TRAIL = 0.03; // trailing stop from highest close since entry
const STOP = 0.016; // hard stop below entry fill price
// Revision after local grading + synthetic-regime tests: 30 -> 25. The
// smaller per-asset size scored slightly lower on the practice window but
// held up better across synthetic up/down/flat/chop regimes (shallower
// drawdown, less fee drag), and three assets at 25 still reach ~75%
// exposure when the whole complex trends against BTC.
const SIZE = 25; // buy size, percent of total holdings, per asset
const COOLDOWN = 32; // steps to sit out after an exit in that asset
const BRAKE = 0.04; // equity drawdown that forces a full exit
const BRAKE_COOL = 32; // steps to sit out after a brake exit
const WARMUP = 20; // candles per asset before first entry
const LAST_ENTRY_STEP = 272; // no fresh entries in the last 16 steps
const MAX_EXPOSURE = 0.85; // cap on invested fraction of equity
const VOL_MAX = 0.02; // skip entries when 15m return stdev exceeds 2%
const MIN_HOLD = 4; // steps before trend/momentum exits may fire

interface Pending {
  action: "buy" | "sell";
  amount: number; // BTC spend for a buy, asset units for a sell
  t: number;
}

const closes: Record<string, number[]> = { ETH: [], SOL: [], RAY: [] };
const emaFast: Record<string, number> = {};
const emaSlow: Record<string, number> = {};
const rankScore: Record<string, number> = { ETH: -9, SOL: -9, RAY: -9 };
const qty: Record<string, number> = { ETH: 0, SOL: 0, RAY: 0 };
const lastPrice: Record<string, number> = {};
const pending: Record<string, Pending | undefined> = {};
const peakClose: Record<string, number> = {};
const entryPrice: Record<string, number> = {};
const entryStep: Record<string, number> = {};
const cooldownUntil: Record<string, number> = { ETH: -1, SOL: -1, RAY: -1 };

let cash = 1.0; // mirrored BTC balance (bot receives no balance feed)
let equityPeak = 1.0;
let brakeUntil = -1;
let stepCount = 0;
let lastT: number | null = null;

function equity(): number {
  let total = cash;
  for (const a of ASSETS) total += qty[a] * (lastPrice[a] ?? 0);
  return total;
}

function decide(asset: string, t: number, open: number, close: number): string {
  if (t !== lastT) {
    stepCount += 1;
    lastT = t;
  }
  // Mirror the fill of our own pending order: it fills at this candle's open
  // only when this is the very next step; a gap means it never filled.
  const pend = pending[asset];
  delete pending[asset];
  if (pend && t - pend.t === 900000) {
    if (pend.action === "buy") {
      const bought = (pend.amount * 0.997) / open;
      cash -= pend.amount;
      qty[asset] += bought;
      peakClose[asset] = Math.max(open, close);
      entryPrice[asset] = open;
      entryStep[asset] = stepCount;
    } else {
      const sold = Math.min(pend.amount, qty[asset]);
      cash += sold * open * 0.997;
      qty[asset] -= sold;
      if (qty[asset] <= 1e-12) {
        qty[asset] = 0;
        cooldownUntil[asset] = stepCount + COOLDOWN;
      }
    }
  }

  lastPrice[asset] = close;
  const hist = closes[asset];
  hist.push(close);
  const n = hist.length;

  const aFast = 2 / (FAST + 1);
  const aSlow = 2 / (SLOW + 1);
  emaFast[asset] =
    emaFast[asset] === undefined
      ? close
      : emaFast[asset] + aFast * (close - emaFast[asset]);
  emaSlow[asset] =
    emaSlow[asset] === undefined
      ? close
      : emaSlow[asset] + aSlow * (close - emaSlow[asset]);

  const trend = emaFast[asset] / emaSlow[asset] - 1;
  const mom = n > MOM ? close / hist[n - 1 - MOM] - 1 : 0;
  let vol = 0;
  if (n > 17) {
    const rets: number[] = [];
    for (let i = n - 16; i < n; i++) rets.push(Math.log(hist[i] / hist[i - 1]));
    const mean = rets.reduce((s, x) => s + x, 0) / rets.length;
    vol = Math.sqrt(
      rets.reduce((s, x) => s + (x - mean) * (x - mean), 0) / rets.length,
    );
  }
  rankScore[asset] = trend + MOM_W * mom;

  const eq = equity();
  if (eq > equityPeak) equityPeak = eq;
  const drawdown = equityPeak > 0 ? 1 - eq / equityPeak : 0;

  if (qty[asset] > 0) {
    peakClose[asset] = Math.max(peakClose[asset] ?? close, close);
    const held = stepCount - (entryStep[asset] ?? stepCount);
    let exitNow = false;
    if (close <= peakClose[asset] * (1 - TRAIL)) exitNow = true;
    if (close <= (entryPrice[asset] ?? close) * (1 - STOP)) exitNow = true;
    if (trend < -EXIT_BAND && held >= MIN_HOLD) exitNow = true;
    if (mom < -MOM_EXIT && held >= MIN_HOLD) exitNow = true;
    if (drawdown > BRAKE) {
      exitNow = true;
      brakeUntil = stepCount + BRAKE_COOL;
      equityPeak = eq; // that drawdown is already paid; reset the brake
    }
    if (exitNow) {
      pending[asset] = { action: "sell", amount: qty[asset], t };
      return '{"action":"sell","pct":100}';
    }
    return '{"action":"hold"}';
  }

  // Entry: only a proven relative uptrend, only the strongest asset(s),
  // only with cash and exposure headroom, never late in the window.
  if (n < WARMUP || stepCount > LAST_ENTRY_STEP) return '{"action":"hold"}';
  if (stepCount <= cooldownUntil[asset] || stepCount <= brakeUntil) {
    return '{"action":"hold"}';
  }
  if (pending[asset]) return '{"action":"hold"}';
  const exposure = eq > 0 ? (eq - cash) / eq : 0;
  if (exposure > MAX_EXPOSURE - 0.15) return '{"action":"hold"}';
  if (trend < TREND_MIN || mom < MOM_MIN) return '{"action":"hold"}';
  if (vol > VOL_MAX) return '{"action":"hold"}';
  let bestOther = -9;
  for (const a of ASSETS) {
    if (a !== asset && rankScore[a] > bestOther) bestOther = rankScore[a];
  }
  if (rankScore[asset] < bestOther) return '{"action":"hold"}';

  const cashPct = eq > 0 ? Math.floor((cash / eq) * 100) : 0;
  const pct = Math.min(SIZE, cashPct);
  if (pct < 20) return '{"action":"hold"}';
  pending[asset] = { action: "buy", amount: (eq * pct) / 100, t };
  return `{"action":"buy","pct":${pct}}`;
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk: string) => {
  buffer += chunk;
  let idx: number;
  while ((idx = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let answer = '{"action":"hold"}';
    try {
      const msg = JSON.parse(line);
      const asset = String(msg.asset);
      if (asset === "ETH" || asset === "SOL" || asset === "RAY") {
        answer = decide(
          asset,
          Number(msg.t),
          Number(msg.open) / 1e12,
          Number(msg.close) / 1e12,
        );
      }
    } catch {
      answer = '{"action":"hold"}';
    }
    process.stdout.write(answer + "\n");
  }
});
