export function etParts(unixSec) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(unixSec * 1000));

  const values = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      values[part.type] = part.value;
    }
  }

  return {
    date: `${values.year}-${values.month}-${values.day}`,
    time: `${values.hour}:${values.minute}:${values.second}`,
  };
}

export function etDateToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getTimeZoneParts(epochMs, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(epochMs));

  const values = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      values[part.type] = Number(part.value);
    }
  }
  return values;
}

function getOffsetString(epochMs, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'longOffset',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(epochMs));

  const zone = parts.find((part) => part.type === 'timeZoneName')?.value || 'GMT+00:00';
  const normalized = zone.replace('GMT', '');
  if (/^[+-]\d{2}:\d{2}$/.test(normalized)) {
    return normalized;
  }
  return '+00:00';
}

function toEpochForZonedLocal(dateStr, timeStr, timeZone) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute, second] = timeStr.split(':').map(Number);

  const targetComparable = Date.UTC(year, month - 1, day, hour, minute, second);
  let guess = targetComparable;

  for (let i = 0; i < 4; i++) {
    const p = getTimeZoneParts(guess, timeZone);
    const actualComparable = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diffMs = targetComparable - actualComparable;
    guess += diffMs;
    if (Math.abs(diffMs) < 1000) {
      break;
    }
  }

  return guess;
}

export function buildEtTimestamp(tradeDate, time = '09:00:00', timeZone = 'America/New_York') {
  const epochMs = toEpochForZonedLocal(tradeDate, time, timeZone);
  const offset = getOffsetString(epochMs, timeZone);
  return `${tradeDate}T${time}${offset}`;
}

export function previousDate(dateStr) {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function max(values) {
  return values.length ? Math.max(...values) : null;
}

function min(values) {
  return values.length ? Math.min(...values) : null;
}

export function deriveSpyLevels(spyBars, tradeDateEt) {
  const prev = previousDate(tradeDateEt);
  const withEt = spyBars.map((bar) => ({ ...bar, et: etParts(bar.time) }));

  const premarket = withEt.filter((bar) => (
    bar.et.date === tradeDateEt && bar.et.time >= '04:00:00' && bar.et.time <= '09:00:00'
  ));

  const overnight = withEt.filter((bar) => {
    if (bar.et.date === prev && bar.et.time >= '18:00:00') {
      return true;
    }
    if (bar.et.date === tradeDateEt && bar.et.time <= '09:00:00') {
      return true;
    }
    return false;
  });

  const bar0900 = withEt.find((bar) => bar.et.date === tradeDateEt && bar.et.time === '09:00:00');

  return {
    premarket_high: max(premarket.map((bar) => bar.high)),
    premarket_low: min(premarket.map((bar) => bar.low)),
    overnight_high: max(overnight.map((bar) => bar.high)),
    overnight_low: min(overnight.map((bar) => bar.low)),
    planned_trigger_level: bar0900 ? bar0900.close : null,
  };
}
