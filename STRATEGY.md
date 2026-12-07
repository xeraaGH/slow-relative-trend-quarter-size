# Strategy

Slow cross-sectional relative trend against BTC, sized small enough that a
wrong regime costs little. The score is final BTC times one minus the worst
drawdown, so this bot treats drawdown as a second fee: it would rather sit
in BTC through chop than pay 0.3% a side to find out a move was noise.

## Signals (per asset, BTC-quoted closes, causal only)

- Trend: fast EMA (12 candles) versus slow EMA (56 candles).
- Momentum: return over the last 24 candles (6 hours).
- Rank score across ETH/SOL/RAY: EMA gap plus half the 6h momentum.
- Volatility guard: 15-minute log-return stdev over the last 16 candles.

## Entry

Buy 25% of total holdings in an asset only when all of these hold:

- EMA gap at least +0.5% and 6h momentum at least +2% (a move big enough to
  clear the 0.6% round-trip fee with room to spare),
- it is the strongest of the three assets by rank score,
- recent volatility is under 2% per candle,
- total exposure stays under the 85% cap and cash covers the buy,
- at least 20 candles seen, not in post-exit cooldown (32 steps), not in a
  drawdown-brake cooldown, and not in the last 16 steps of the window.

Three assets at 25% each still reach roughly 75% exposure when the whole
alt complex trends up against BTC, without any single name dominating.

## Exit (sell the whole position)

- Trailing stop: close 3% below the highest close since entry.
- Hard stop: close 1.6% below the entry fill price.
- Trend break: EMA gap below -0.3%, or 6h momentum below -1% (after a
  minimum hold of 4 steps).
- Drawdown brake: mirrored equity 4% below its peak forces an exit and a
  32-step sit-out; the brake reference then resets, because that drawdown
  is already paid in the score and blocking recovery would only add loss.

## Bookkeeping

The bot gets no balance feed, so it mirrors its own ledger: pending orders
fill at the next candle's open (a missing candle means no fill), fees are
0.3%, and equity is cash plus positions at their latest closes. Decisions
are deterministic; there is no randomness, no schedule, and no hardcoded
price, date, or step tied to any particular window.

## Why these parameters

Chosen for a plateau, not a peak: neighbouring settings (size 20-35, EMA
spans 8/40 to 12/56, momentum lookback 24-32, entry momentum 1.7-2%,
trailing stop 2.5-3%) all behaved similarly on the practice window, on its
individual days, on rolling 96-step windows, and on synthetic up, down,
flat, chop, and reversal regimes. Smaller size traded a little practice
score for materially shallower drawdowns in down and flat regimes, which
is the right trade when the final window is unseen.
