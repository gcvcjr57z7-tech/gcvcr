import { inclusiveDays, dateAfterDays, integerInput, resolveTarget } from './calc.mjs';
export const CALENDAR_KEY = 'monst-rank-calendar.v1';
export function validRecord(record) {
  return !!record && typeof record.date === 'string' && inclusiveDays(record.date,record.date) === 1 &&
    Number.isSafeInteger(record.cumulative) && resolveTarget({source:'experience',experience:String(record.cumulative)}).experience !== null &&
    (record.gainOverride === null || (Number.isSafeInteger(record.gainOverride) && record.gainOverride >= 0));
}
export function normalizeRecords(records) {
  if (!Array.isArray(records) || records.length > 37000 || !records.every(validRecord)) throw new Error('記録の形式が正しくありません。');
  const dates = new Set();
  return records.map(record => {
    if (dates.has(record.date)) throw new Error('日付が重複しています。');
    dates.add(record.date);
    return {date:record.date,cumulative:record.cumulative,gainOverride:record.gainOverride,source:record.source === 'screenshot' ? 'screenshot' : 'manual',importedAt:typeof record.importedAt === 'string' ? record.importedAt.slice(0,40) : null};
  }).sort((a,b)=>a.date.localeCompare(b.date));
}
export function putRecord(records, record) {
  if (!validRecord(record)) throw new Error('日付と0以上の経験値を確認してください。');
  const result = normalizeRecords([...records.filter(item=>item.date!==record.date),record]);
  for (let i=1;i<result.length;i++) if (result[i].cumulative<result[i-1].cumulative) throw new Error('累計経験値が前後の記録と逆転しています。日付と数値を確認してください。');
  return result;
}
export function recordGain(records,date) {
  const sorted=[...records].sort((a,b)=>a.date.localeCompare(b.date));
  const index=sorted.findIndex(item=>item.date===date);
  if(index<0) return {daily:null,difference:null,days:null,manual:false};
  const record=sorted[index],previous=sorted[index-1];
  const days=previous?inclusiveDays(previous.date,date)-1:null;
  const difference=previous?record.cumulative-previous.cumulative:null;
  return {daily:record.gainOverride??(days===1 && difference>=0?difference:null),difference,days,manual:record.gainOverride!==null};
}
export function parseOptionalGain(raw) {
  const value=integerInput(raw);
  if(value===null) return null;
  if(!Number.isSafeInteger(value)||value<0) throw new Error('1日の獲得経験値は0以上の整数で入力してください。');
  return value;
}
export function monthDates(month) {
  const first=month+'-01';
  if(inclusiveDays(first,first)!==1) return [];
  const dates=[];
  for(let i=0;i<31;i++) {const date=dateAfterDays(first,i);if(!date.startsWith(month))break;dates.push(date);}
  return dates;
}

export function goalDateLabel(date) {
  if(typeof date!=='string'||inclusiveDays(date,date)!==1)return '—';
  const [year,month,day]=date.split('-').map(Number);
  return `${year}年${month}月${day}日`;
}
