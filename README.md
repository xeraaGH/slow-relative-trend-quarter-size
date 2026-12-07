# Slow Relative Trend, Quarter Size

[![make.fun bounty](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/xeraaGH/slow-relative-trend-quarter-size/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/xeraaGH/slow-relative-trend-quarter-size/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A causal trading bot for the make.fun BTC Ledger bounty:
https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4

It trades ETH, SOL and RAY against BTC on 15-minute candles. Entries need a
proven relative uptrend (fast/slow EMA gap plus 6-hour momentum), the asset
must be the strongest of the three, and each buy is 25% of total holdings.
Exits run on a 3% trailing stop, a 1.6% hard stop, a trend break, or an
equity drawdown brake. See STRATEGY.md for the full rules.

`main.ts` is a single dependency-free Node 22 program speaking the
one-JSON-line-in, one-JSON-decision-out protocol on stdin/stdout. It mirrors
its own ledger (next-open fills, 0.3% fee) because the feed carries no
balance, and it is fully deterministic.

Local practice-window result (exact ledger simulator, verified twice with
identical decisions): score 1.01506, final BTC 1.02606, worst drawdown
1.07%, 6 filled trades.
