import { drawCalendarImage } from './calendar-image.mjs';
import { todayInJapan, integerInput, inclusiveDays, dateAfterDays, rankForExperience, DATA_MAX_RANK } from './calc.mjs';
import { CALENDAR_KEY,normalizeRecords,putRecord,recordGain,parseOptionalGain,monthDates,goalDateLabel } from './calendar-data.mjs';
const $=id=>document.getElementById(id);
const format=value=>new Intl.NumberFormat('ja-JP').format(value);
export function setupCalendar(getCurrentExperience) {
  let records=[],month=todayInJapan().slice(0,7),pending=null,deleted=null,bulkDeleted=null;
  let currentGoal={daily:null,target:null,rank:null,days:null,date:null},imageURL=null,imageName='';
  try {records=normalizeRecords(JSON.parse(localStorage.getItem(CALENDAR_KEY)||'[]'));}
  catch {$('calendar-status').textContent='保存済みの記録を読み込めませんでした。バックアップを取り込むか、新しく記録してください。';}
  function persist(next) {
    try {localStorage.setItem(CALENDAR_KEY,JSON.stringify(next));}
    catch {throw new Error('記録を保存できません。ブラウザの空き容量・保存設定を確認してください。');}
    records=next;render();
  }
  function render() {
    const today=todayInJapan();
    const baseExperience=getCurrentExperience();
    // A day already entered takes precedence over the plan and starts the forecast tomorrow.
    const start=records.some(record=>record.date===today)?dateAfterDays(today,1):today;
    const planDays=inclusiveDays(start,currentGoal.date);
    const hasPlan=baseExperience!=null && currentGoal.target!=null && planDays>0;
    const lastMonth=hasPlan?currentGoal.date.slice(0,7):today.slice(0,7);
    if(month>lastMonth)month=lastMonth;
    const remaining=hasPlan?Math.max(0,currentGoal.target-baseExperience):0;
    const daily=hasPlan?Math.floor(remaining/planDays):0;
    const extraDays=hasPlan?remaining%planDays:0;
    $('calendar-month-title').textContent=`${Number(month.slice(0,4))}年${Number(month.slice(5))}月`;
    const grid=$('calendar-grid');grid.replaceChildren();
    const dates=monthDates(month);
    const offset=new Date(dates[0]+'T12:00:00+09:00').getUTCDay();
    for(let i=0;i<offset;i++) {const blank=document.createElement('div');blank.className='calendar-empty';grid.append(blank);}
    const monthly=records.filter(record=>record.date.startsWith(month));
    let total=0,known=0;
    for(const date of dates) {
      const record=records.find(item=>item.date===date),gain=recordGain(records,date);
      const button=document.createElement('button');button.type='button';button.className='calendar-day';
      button.dataset.date=date;
      const day=document.createElement('span');day.className='calendar-date';day.textContent=String(Number(date.slice(-2)));button.append(day);
      if(date===today) {button.classList.add('is-today');button.setAttribute('aria-current','date');}
      const planDay=hasPlan && date>=start && date<=currentGoal.date?inclusiveDays(start,date):0;
      const forecast=!record && planDay>0;
      const cumulative=forecast?baseExperience+daily*planDay+Math.min(planDay,extraDays):record?.cumulative??null;
      const dailyExperience=forecast?daily+Number(planDay<=extraDays):gain.daily;
      const rank=cumulative===null?null:rankForExperience(cumulative);
      const rows=[
        {kind:'rank',label:rank>DATA_MAX_RANK?'ランク（推定）':'ランク',value:rank===null?'—':format(rank)},
        {kind:'daily',label:'1日の獲得 EXP',value:dailyExperience===null?'—':`+${format(dailyExperience)}`},
        {kind:'cumulative',label:'累計 EXP',value:cumulative===null?'—':format(cumulative)},
      ];
      for(const row of rows) {
        const area=document.createElement('span');area.className=`calendar-day-part calendar-day-${row.kind}`;
        const label=document.createElement('span');label.className='calendar-part-label';label.textContent=row.label;
        const value=document.createElement('strong');value.textContent=row.value;
        if(forecast)value.style.color='#a3a3a3';
        area.append(label,value);button.append(area);
      }
      if(record) {
        button.classList.add('has-record');
        if(gain.daily!==null) {total+=gain.daily;known++;}
      }
      button.disabled=date>today;
      button.setAttribute('aria-label',`${date}${record?`、ランク ${format(rank)}${rank>DATA_MAX_RANK?"（推定）":""}、累計 ${format(record.cumulative)} EXP、${gain.daily===null?'1日の獲得経験値は未算出':`獲得 ${format(gain.daily)} EXP`}`:forecast?`、目標ペースの見込み、ランク ${format(rank)}、1日の獲得 ${format(dailyExperience)} EXP、累計 ${format(cumulative)} EXP`:'、記録なし'}`);
      button.addEventListener('click',()=>edit(date));grid.append(button);
    }
    $('calendar-total').textContent=`${format(total)} EXP`;
    $('calendar-count').textContent=`${monthly.length}日記録・獲得経験値を算出できた${known}日分の合計`;
    $('calendar-undo').hidden=!deleted;
    $('calendar-clear-all').disabled=records.length===0;
    $('calendar-clear-undo').hidden=!bulkDeleted;
    $('calendar-clear-count').textContent=`このブラウザに保存した全期間・${format(records.length)}日分のカレンダー記録を削除します。`;
    $('calendar-next').dataset.lastMonth=lastMonth;
    $('calendar-next').disabled=month>=lastMonth;
  }
  function edit(date) {
    const record=records.find(item=>item.date===date);
    $('calendar-entry-date').value=date; $('calendar-entry-date').max=todayInJapan();
    $('calendar-entry-total').value=record?format(record.cumulative):(date===todayInJapan()&&getCurrentExperience()!=null?format(getCurrentExperience()):'');
    $('calendar-entry-gain').value=record?.gainOverride===null||!record?'':format(record.gainOverride);
    $('calendar-entry-error').textContent='';
    $('calendar-delete').hidden=!record;
    $('calendar-delete').dataset.date=record?.date||'';
    const gain=recordGain(records,date);
    $('calendar-entry-info').textContent=record?`${record.source==='screenshot'?'スクショから記録':'手入力の記録'}${record.importedAt?`（反映日時：${new Date(record.importedAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})}）`:''}。${gain.daily!==null?`1日の獲得：${format(gain.daily)} EXP${gain.manual?'（手入力）':'（前日との差）'}`:gain.difference!==null?`前回記録から${gain.days}日間で +${format(gain.difference)} EXP。1日分は自動算出できないため、必要に応じて入力してください。`:'最初の記録です。1日の獲得経験値は手入力できます。'}`:'累計経験値を記録してください。前日の記録があれば差分を自動計算します。';
    $('calendar-entry-dialog').showModal();
  }
  function clearImage() {
    if(imageURL)URL.revokeObjectURL(imageURL);
    imageURL=null;
    $('calendar-image-preview').removeAttribute('src');
    $('calendar-image-download').removeAttribute('href');
  }
  $('calendar-image-close').addEventListener('click',()=>$('calendar-image-dialog').close());
  $('calendar-image-dialog').addEventListener('close',clearImage);
  $('calendar-image-save').addEventListener('click',async()=>{
    const button=$('calendar-image-save');button.disabled=true;
    const snapshot={month,records:records.map(record=>({...record})),goal:{...currentGoal}};
    $('calendar-status').textContent='表示中の月を画像にしています…';
    try {
      await document.fonts.ready;
      const canvas=drawCalendarImage(snapshot);
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('画像を作成できませんでした。')),'image/png'));
      clearImage();imageName=`monst-calendar-${snapshot.month}.png`;imageURL=URL.createObjectURL(blob);
      $('calendar-image-preview').src=imageURL;
      $('calendar-image-preview').alt=`${snapshot.month}の経験値カレンダー画像`;
      $('calendar-image-download').href=imageURL;$('calendar-image-download').download=imageName;
      $('calendar-image-dialog').showModal();
      $('calendar-status').textContent='カレンダー全体の画像を作成しました。保存方法を選んでください。';
    }catch(error){$('calendar-status').textContent=error.message||'画像を作成できませんでした。もう一度お試しください。';}
    finally{button.disabled=false;}
  });
  $('calendar-today').addEventListener('click',()=>edit(todayInJapan()));
  $('calendar-close').addEventListener('click',()=>$('calendar-entry-dialog').close());
  $('calendar-entry-form').addEventListener('submit',event=>{
    event.preventDefault();
    try {
      const date=$('calendar-entry-date').value;
      if(inclusiveDays(date,date)!==1||date>todayInJapan())throw new Error('今日以前の正しい日付を選んでください。');
      const old=records.find(item=>item.date===date);
      persist(putRecord(records,{date,cumulative:integerInput($('calendar-entry-total').value),gainOverride:parseOptionalGain($('calendar-entry-gain').value),source:old?.source||'manual',importedAt:old?.importedAt||null}));
      month=date.slice(0,7);render();$('calendar-entry-dialog').close();$('calendar-status').textContent=`${date} の記録を保存しました。`;
    } catch(error) {$('calendar-entry-error').textContent=error.message;}
  });
  $('calendar-delete').addEventListener('click',()=>{
    const date=$('calendar-delete').dataset.date;
    const record=records.find(item=>item.date===date);
    try {persist(records.filter(item=>item.date!==date));deleted=record;render();$('calendar-entry-dialog').close();$('calendar-status').textContent=`${date} の記録を削除しました。「削除を戻す」で復元できます。`;}
    catch(error) {$('calendar-entry-error').textContent=error.message;}
  });
  $('calendar-undo').addEventListener('click',()=>{try{const date=deleted.date;persist(putRecord(records,deleted));deleted=null;render();$('calendar-status').textContent=`${date} の削除を戻しました。`;}catch(error){$('calendar-status').textContent=error.message;}});
  $('calendar-clear-all').addEventListener('click',()=>{
    if(!records.length)return;
    $('calendar-clear-error').textContent='';
    $('calendar-clear-dialog').showModal();
    $('calendar-clear-cancel').focus();
  });
  $('calendar-clear-cancel').addEventListener('click',()=>$('calendar-clear-dialog').close());
  $('calendar-clear-confirm').addEventListener('click',()=>{
    if(!records.length){$('calendar-clear-dialog').close();return;}
    try {
      const previous=records.map(record=>({...record}));
      persist([]);
      bulkDeleted=previous;deleted=null;pending=null;
      $('calendar-import-confirm').hidden=true;
      $('calendar-backup-status').textContent='';
      $('calendar-import-file').value='';
      render();
      $('calendar-clear-dialog').close();
      $('calendar-status').textContent=`全期間・${format(previous.length)}日分のカレンダー記録を削除しました。このページを開いている間は「全削除を戻す」で復元できます。`;
      $('calendar-clear-undo').focus();
    }catch(error){$('calendar-clear-error').textContent=error.message;}
  });
  $('calendar-clear-undo').addEventListener('click',()=>{
    if(!bulkDeleted)return;
    try {
      // Keep any records entered after clearing; never silently replace them with older values.
      const byDate=new Map(bulkDeleted.map(record=>[record.date,record]));
      for(const record of records)byDate.set(record.date,record);
      let restored=[];
      for(const record of normalizeRecords([...byDate.values()]))restored=putRecord(restored,record);
      persist(restored);bulkDeleted=null;render();
      $('calendar-status').textContent='カレンダー記録の全削除を取り消しました。';
    }catch(error){$('calendar-status').textContent=`復元できませんでした：${error.message}`;}
  });
  function shift(amount) {const date=new Date(month+'-01T12:00:00Z');date.setUTCMonth(date.getUTCMonth()+amount);const next=date.toISOString().slice(0,7);if(next<'2000-01'||next>$('calendar-next').dataset.lastMonth)return;month=next;render();}
  $('calendar-prev').addEventListener('click',()=>shift(-1));$('calendar-next').addEventListener('click',()=>shift(1));
  $('calendar-this-month').addEventListener('click',()=>{month=todayInJapan().slice(0,7);render();});
  $('calendar-export').addEventListener('click',()=>{
    const blob=new Blob([JSON.stringify({type:'monst-rank-calendar',version:1,records},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`monst-calendar-${todayInJapan()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    $('calendar-status').textContent='バックアップをダウンロードしました。端末を変える場合は新しい端末で取り込んでください。';
  });
  $('calendar-import-file').addEventListener('change',async event=>{
    pending=null;$('calendar-import-confirm').hidden=true;
    const file=event.target.files?.[0];event.target.value='';if(!file)return;
    try {
      if(file.size>5*1024*1024)throw new Error('バックアップは5MB以内にしてください。');
      const data=JSON.parse(await file.text());
      if(data.type!=='monst-rank-calendar'||data.version!==1)throw new Error('このカレンダーのバックアップを選んでください。');
      const incoming=normalizeRecords(data.records);
      if(incoming.some(record=>record.date>todayInJapan()))throw new Error('未来の日付が含まれています。');
      mergeIncoming(incoming);
      pending=incoming;
      $('calendar-backup-status').textContent=`${incoming.length}日分を取り込みます。同じ日付の記録はバックアップの内容に置き換わります。`;
      $('calendar-import-confirm').hidden=false;
    }catch(error){$('calendar-backup-status').textContent=error.message;}
  });
  $('calendar-import-confirm').addEventListener('click',()=>{if(!pending)return;try{persist(mergeIncoming(pending));pending=null;$('calendar-import-confirm').hidden=true;$('calendar-backup-status').textContent='バックアップを取り込みました。';}catch(error){$('calendar-backup-status').textContent=error.message;}});
  function mergeIncoming(incoming) {
    const byDate=new Map(records.map(record=>[record.date,record]));
    for(const record of incoming)byDate.set(record.date,record);
    let merged=[];
    for(const record of normalizeRecords([...byDate.values()]))merged=putRecord(merged,record);
    return merged;
  }
  window.addEventListener('storage',event=>{
    if(event.key!==CALENDAR_KEY)return;
    try {records=normalizeRecords(JSON.parse(event.newValue||'[]'));render();}
    catch {$('calendar-status').textContent='別のタブの記録を読み込めませんでした。';}
  });
  window.addEventListener('focus',render);
  render();
  return {
    updateGoal({daily,target,rank,days,date}) {
      currentGoal={daily,target,rank,days,date};
      $('calendar-goal-daily').textContent=daily===null?'— EXP':`${format(daily)} EXP`;
      $('calendar-goal-total').textContent=target===null?'— EXP':`${format(target)} EXP`;
      $('calendar-goal-rank').textContent=rank===null?'目標ランク：—':`目標ランク：${format(rank)}${rank>DATA_MAX_RANK?'（推定）':''}`;
      $('calendar-goal-date').textContent=`目標日：${goalDateLabel(date)}`;
      $('calendar-goal-description').textContent=daily===null?'上の計算欄で現在・目標の経験値と目標日を設定してください。':`現在の経験値から、今日を含む${format(days)}日間で目標に到達するための目安です。未記録の日に薄い灰色で表示する数字は、目標日までの見込みです。`;
      render();
    },
    recordCurrentExperience(experience,date=todayInJapan()) {
      try {
        if(inclusiveDays(date,date)!==1||date>todayInJapan())throw new Error('記録日は今日以前の日付を選んでください。');
        const old=records.find(item=>item.date===date);
        if(old?.cumulative!==experience) {
          persist(putRecord(records,{date,cumulative:experience,gainOverride:old?.gainOverride??null,source:'manual',importedAt:null}));
        }
        month=date.slice(0,7);
        render();
        $('calendar-status').textContent=`${date} の累計経験値を記録しました。`;
        return true;
      }catch(error){$('calendar-status').textContent=`カレンダーに保存できませんでした：${error.message}`;return false;}
    },
    recordScreenshot(experience,date=todayInJapan()) {
      try {
        if(inclusiveDays(date,date)!==1||date>todayInJapan())throw new Error('記録日は今日以前の日付を選んでください。');
        const old=records.find(item=>item.date===date);
        persist(putRecord(records,{date,cumulative:experience,gainOverride:old?.gainOverride??null,source:'screenshot',importedAt:new Date().toISOString()}));
        month=date.slice(0,7);render();$('calendar-status').textContent=`${date} にスクショの経験値を記録しました。同じ日付は最後に反映した累計経験値で更新されます。`;
        return true;
      }catch(error){$('calendar-status').textContent=`カレンダーに保存できませんでした：${error.message}`;return false;}
    }
  };
}
