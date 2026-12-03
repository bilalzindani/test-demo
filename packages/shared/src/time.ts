const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isHHMM(value: string): boolean {
  return HHMM.test(value);
}

/** "08:30" → 510 */
export function parseHHMM(value: string): number {
  const m = HHMM.exec(value);
  if (!m) throw new RangeError(`Invalid time "${value}", expected HH:MM`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Whether `minutes` (since local midnight) falls in [from, to). Null bounds mean "always".
 * Windows may wrap midnight, e.g. 22:00–02:00.
 */
export function isWithinWindow(minutes: number, from: string | null, to: string | null): boolean {
  if (!from || !to) return true;
  const start = parseHHMM(from);
  const end = parseHHMM(to);
  if (start === end) return true;
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

export interface LocalClock {
  /** Local calendar date, YYYY-MM-DD */
  date: string;
  /** Minutes since local midnight */
  minutes: number;
}

/** Wall-clock date and time in an IANA timezone. */
export function localClock(at: Date, timeZone: string): LocalClock {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}
