# Contributing

Thanks for your interest in contributing to tradingview-mcp.

## Scope

This tool is a **local bridge** between Claude Code and the TradingView Desktop app running on your machine. All contributions must stay within this scope.

### What's in scope

- Improving reliability of existing tools (better selectors, error handling, timeouts)
- Adding CLI commands that mirror existing MCP tool capabilities
- Bug fixes and test coverage
- Documentation improvements
- Pine Script development workflow enhancements
- UI automation for the locally running Desktop app

### What's out of scope

Contributions **must not** add features that:

- **Connect directly to TradingView's servers** — all data access must go through the locally running Desktop app via CDP
- **Bypass authentication or subscription restrictions** — this tool requires a valid TradingView account and subscription
- **Scrape, cache, or redistribute market data** — no data storage, no databases, no export-to-CSV of price data
- **Enable automated trading or order execution** — this is a chart reading/development tool, not a trading bot framework
- **Reverse-engineer or redistribute TradingView's proprietary code** — no bundled TradingView source, no charting library code
- **Access other users' data** — private scripts, watchlists, or account information of others

If you're unsure whether a feature fits, open an issue to discuss before submitting a PR.

## Development

```bash
npm install
npm test          # offline tests
tv status         # verify CDP connection (TradingView must be running)
```

## Adding a New Strategy

This repository is a strategy host. A new strategy is not just an agent prompt update.

To contribute a new strategy, use this flow:

1. Add a strategy module under `src/strategies/<strategy-id>/`.
2. Implement the strategy contract (`id`, `stages`, `triggers`, `evaluate`).
3. Optionally implement `backtest.loadHistoricalInputs(...)` for custom historical sources.
4. Register the strategy in `src/strategies/index.js`.
5. Add tests for runtime behavior and backtest data-loading behavior.
6. Validate with backtests before live workflow usage.

Minimum files for a strategy module:

- `src/strategies/<strategy-id>/index.js`
- `src/strategies/<strategy-id>/schema.js`
- `src/strategies/<strategy-id>/rules.js`

Recommended validation commands:

```bash
npm run test:unit
npm run test:backtest
npm run backtest -- --strategy <strategy-id> --source outputs --from YYYY-MM-DD --to YYYY-MM-DD
```

If your strategy supports external historical data, also validate the HTTP source mode:

```bash
npm run backtest -- --strategy <strategy-id> --source http --http-base-url https://your-history-service --from YYYY-MM-DD --to YYYY-MM-DD
```

Notes:

- Agent prompt files under `agents/` are optional analysis aids. They do not replace strategy module implementation in the runtime.
- Keep strategy logic isolated to the strategy module layer; avoid embedding strategy-specific rules in platform adapters.

## Pull Requests

- Keep changes focused — one feature or fix per PR
- Add tests for new functionality where possible
- Ensure `npm test` passes
- Test against a live TradingView Desktop instance before submitting
