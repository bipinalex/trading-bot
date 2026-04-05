import { readdir, readFile } from 'fs/promises';
import path from 'path';

function isDateFolder(name) {
  return /^\d{4}-\d{2}-\d{2}$/.test(name);
}

function inRange(date, from, to) {
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

async function readJson(filePath) {
  const text = await readFile(filePath, 'utf8');
  return JSON.parse(text);
}

function interpolateTemplate(template, values) {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) => {
    if (values[key] === undefined || values[key] === null) {
      return '';
    }
    return String(values[key]);
  });
}

function parseDate(value) {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid ISO date: ${value}`);
  }
  return date;
}

function formatDate(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildDateRange(from, to) {
  const start = parseDate(from);
  const end = parseDate(to);

  if (start > end) {
    throw new Error(`Invalid range: from (${from}) is after to (${to}).`);
  }

  const dates = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    dates.push(formatDate(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

async function fetchJsonOrNull(fetchImpl, url) {
  const response = await fetchImpl(url);
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} when fetching historical data: ${url}`);
  }
  return response.json();
}

export function createOutputsHistoricalDataProvider({ outputsDir }) {
  if (!outputsDir) {
    throw new Error('createOutputsHistoricalDataProvider requires outputsDir.');
  }

  return {
    source: 'outputs',

    async listTradeDates({ from, to } = {}) {
      const entries = await readdir(outputsDir, { withFileTypes: true });
      return entries
        .filter((entry) => entry.isDirectory() && isDateFolder(entry.name))
        .map((entry) => entry.name)
        .filter((date) => inRange(date, from, to))
        .sort();
    },

    async getPremarketSnapshot({ tradeDate }) {
      const filePath = path.join(outputsDir, tradeDate, 'premarket_0900_SPY_ES1_snapshot.json');
      try {
        return await readJson(filePath);
      } catch {
        return null;
      }
    },

    async getExecutionSnapshot({ tradeDate }) {
      const filePath = path.join(outputsDir, tradeDate, 'execution_0948_check_SPY_ES1_snapshot.json');
      try {
        return await readJson(filePath);
      } catch {
        return null;
      }
    },
  };
}

export function createHttpHistoricalDataProvider({
  baseUrl,
  from,
  to,
  premarketUrlTemplate = '{baseUrl}/snapshot/{date}/premarket',
  executionUrlTemplate = '{baseUrl}/snapshot/{date}/execution',
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!baseUrl) {
    throw new Error('createHttpHistoricalDataProvider requires baseUrl.');
  }
  if (!from || !to) {
    throw new Error('HTTP historical provider requires both from and to dates.');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('HTTP historical provider requires a fetch implementation.');
  }

  const normalizedBase = baseUrl.replace(/\/$/, '');

  return {
    source: 'http',

    async listTradeDates() {
      return buildDateRange(from, to);
    },

    async getPremarketSnapshot({ tradeDate }) {
      const url = interpolateTemplate(premarketUrlTemplate, {
        baseUrl: normalizedBase,
        date: tradeDate,
      });
      return fetchJsonOrNull(fetchImpl, url);
    },

    async getExecutionSnapshot({ tradeDate }) {
      const url = interpolateTemplate(executionUrlTemplate, {
        baseUrl: normalizedBase,
        date: tradeDate,
      });
      return fetchJsonOrNull(fetchImpl, url);
    },
  };
}