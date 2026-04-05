export class ChartDataAdapter {
  constructor(client) {
    this.client = client;
  }

  setLayout(name) {
    return this.client.run(['layout', 'switch', name]);
  }

  setSymbol(symbol) {
    return this.client.run(['symbol', symbol]);
  }

  setTimeframe(timeframe) {
    return this.client.run(['timeframe', String(timeframe)]);
  }

  setSymbolAndTimeframe(symbol, timeframe) {
    this.setSymbol(symbol);
    this.setTimeframe(timeframe);
  }

  getOhlcv(count = 500) {
    return this.client.run(['ohlcv', '-n', String(count)]);
  }

  getFirst2m(tradeDate, side) {
    return this.client.run(['data', 'first2m', '--date', tradeDate, '--side', side]);
  }

  sendBiasAlert(snapshotPath, topic = 'spy-bot') {
    return this.client.run(['alert', 'bias', '--snapshot', snapshotPath, '--topic', topic]);
  }
}
