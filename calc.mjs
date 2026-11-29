import { RANK_EXPERIENCE } from './rank-data.mjs';

export const DATA_MAX_RANK = RANK_EXPERIENCE.length;
export const MAX_INPUT_RANK = 9999;
export const LAST_RANK_STEP = RANK_EXPERIENCE.at(-1) - RANK_EXPERIENCE.at(-2);

export const METHODS = [
  { id: 'bell-175', name: 'ベル＋学びスポット', detail: '学び 1.75倍', multiplier: '5.25', group: 'bell' },
  { id: 'bell-150', name: 'ベル＋学びスポット', detail: '学び 1.5倍', multiplier: '4.5', group: 'bell' },
  { id: 'bell-125', name: 'ベル＋学びスポット', detail: '学び 1.25倍', multiplier: '3.75', group: 'bell' },
  { id: 'bell', name: 'ベル', detail: 'スポットなし', multiplier: '3', group: 'bell' },
  { id: 'double-175', name: '2倍＋学びスポット', detail: '学び 1.75倍', multiplier: '3.5', group: 'double' },
  { id: 'double-150', name: '2倍＋学びスポット', detail: '学び 1.5倍', multiplier: '3', group: 'double' },
  { id: 'double-125', name: '2倍＋学びスポット', detail: '学び 1.25倍', multiplier: '2.5', group: 'double' },
  { id: 'double', name: '経験値2倍', detail: 'スポットなし', multiplier: '2', group: 'double' },
  { id: 'spot-175', name: '学びスポット', detail: '学び 1.75倍', multiplier: '1.75', group: 'normal' },
  { id: 'spot-150', name: '学びスポット', detail: '学び 1.5倍', multiplier: '1.5', group: 'normal' },
  { id: 'spot-125', name: '学びスポット', detail: '学び 1.25倍', multiplier: '1.25', group: 'normal' },
  { id: 'normal', name: '通常', detail: 'スポットなし', multiplier: '1', group: 'normal' },
];

export function integerInput(raw) {
  const value = String(raw ?? '').normalize('NFKC').replace(/[,\s]/g, '');
  if (!value) return null;
  if (!/^\d+$/.test(value)) return NaN;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : NaN;
}

export function experienceForRank(rank) {
  if (!Number.isInteger(rank) || rank < 1 || rank > MAX_INPUT_RANK) throw new RangeError('ランクは1〜9,999で入力してください。');
  if (rank <= DATA_MAX_RANK) return RANK_EXPERIENCE[rank - 1];
  return RANK_EXPERIENCE.at(-1) + (rank - DATA_MAX_RANK) * LAST_RANK_STEP;
}

export function rankForExperience(experience) {
  if (!Number.isSafeInteger(experience) || experience < 0) throw new RangeError('累計経験値は0以上の整数で入力してください。');
  const last = RANK_EXPERIENCE.at(-1);
  if (experience >= last) return DATA_MAX_RANK + Math.floor((experience - last) / LAST_RANK_STEP);
  let low = 0;
  let high = DATA_MAX_RANK - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (RANK_EXPERIENCE[middle] <= experience) low = middle;
    else high = middle - 1;
  }
  return low + 1;
}

export function resolveTarget({ source = 'rank', rank = '', experience = '' } = {}) {
  const empty = { rank: null, experience: null, error: '' };
  if (source === 'experience') {
    const value = integerInput(experience);
    if (value === null) return empty;
    if (!Number.isSafeInteger(value) || value < 0) return { ...empty, error: '目標累計経験値は0以上の整数で入力してください。' };
    if (value >= experienceForRank(MAX_INPUT_RANK) + LAST_RANK_STEP) return { ...empty, error: '目標累計経験値は、ランク9,999までの範囲で入力してください。' };
    return { rank: rankForExperience(value), experience: value, error: '' };
  }
  const value = integerInput(rank);
  if (value === null) return empty;
  if (!Number.isInteger(value) || value < 1 || value > MAX_INPUT_RANK) return { ...empty, error: '目標ランクは1〜9,999の整数で入力してください。' };
  return { rank: value, experience: experienceForRank(value), error: '' };
}

export function todayInJapan(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function dateNumber(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const [year, month, day] = date.split('-').map(Number);
  if (year < 2000 || year > 2100) return NaN;
  const time = Date.UTC(year, month - 1, day);
  const parsed = new Date(time);
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day ? time / 86400000 : NaN;
}

export function inclusiveDays(today, target) {
  const result = dateNumber(target) - dateNumber(today) + 1;
  return Number.isFinite(result) ? result : null;
}

export function dateAfterDays(today, count) {
  return new Date((dateNumber(today) + count) * 86400000).toISOString().slice(0, 10);
}

// Multiply decimal factors as exact fractions before rounding once.
// This avoids an extra point when floating-point products are barely above an integer.
export function experiencePerRun(factors) {
  let numerator = 1n;
  let denominator = 1n;
  for (const factor of factors) {
    const value = String(factor);
    if (!/^\d+(\.\d+)?$/.test(value)) throw new RangeError('経験値倍率を確認してください。');
    const [whole, fraction = ''] = value.split('.');
    numerator *= BigInt(whole + fraction);
    denominator *= 10n ** BigInt(fraction.length);
  }
  const result = Number((numerator + denominator - 1n) / denominator);
  if (!Number.isSafeInteger(result) || result <= 0) throw new RangeError('1周の経験値は1以上になるように設定してください。');
  return result;
}

export function runPlan(required, days, perRun, runsPerHour) {
  const totalRuns = required == null ? null : Math.ceil(required / perRun);
  const dailyExperience = required == null || days == null || days <= 0 ? null : Math.ceil(required / days);
  const dailyRuns = dailyExperience == null ? null : Math.ceil(dailyExperience / perRun);
  const time = runs => runs == null || !Number.isFinite(runsPerHour) || runsPerHour <= 0 ? null : Math.ceil(runs * 10 / runsPerHour) / 10;
  return { totalRuns, dailyExperience, dailyRuns, totalHours: time(totalRuns), dailyHours: time(dailyRuns) };
}

// Bell capacity is an independently configured number of runs per item.
// Real-world runs per hour are used only for time estimates, never bell usage.
export function bellPlan(totalRuns, runsPerBell, usesBell) {
  const capacity = Number.isSafeInteger(runsPerBell) && runsPerBell >= 1 ? runsPerBell : null;
  const hasTarget = Number.isSafeInteger(totalRuns) && totalRuns >= 0;
  return {
    runsPerBell: usesBell ? capacity : null,
    bellsRequired: !hasTarget ? null : !usesBell || totalRuns === 0 ? 0 : capacity == null ? null : Math.ceil(totalRuns / capacity),
  };
}

// Level 10 is reserved for completion; levels 1–9 follow ten-percent milestones.
export function goalProgress(current, target) {
  if (![current, target].every(value => Number.isSafeInteger(value) && value >= 0)) return null;
  const ratio = target === 0 ? 1 : Math.min(1, current / target);
  const level = ratio === 1 ? 10 : Math.max(1, Math.floor(ratio * 10));
  // Truncate so an unfinished goal never rounds up to 100%.
  return { level, percent: Math.floor(ratio * 1000) / 10 };
}

// Stock forecasts use measured runs per bell, independently of hourly speed and target date.
export function bellStockPlan(currentExperience, bells, runsPerBell, perRun) {
  if(!Number.isSafeInteger(currentExperience)||currentExperience<0||
    !Number.isSafeInteger(bells)||bells<0||
    !Number.isSafeInteger(runsPerBell)||runsPerBell<1||
    !Number.isSafeInteger(perRun)||perRun<1)return null;
  const totalRuns=bells*runsPerBell;
  const gainedExperience=totalRuns*perRun;
  const totalExperience=currentExperience+gainedExperience;
  if(![totalRuns,gainedExperience,totalExperience].every(Number.isSafeInteger))return null;
  const actualRank=rankForExperience(totalExperience);
  return {totalRuns,gainedExperience,totalExperience,rank:Math.min(MAX_INPUT_RANK,actualRank),estimated:actualRank>DATA_MAX_RANK,aboveLimit:actualRank>MAX_INPUT_RANK};
}
