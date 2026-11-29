import { monthDates, recordGain, goalDateLabel } from './calendar-data.mjs';
import { rankForExperience, DATA_MAX_RANK, todayInJapan } from './calc.mjs';
const format=value=>value===null?'—':new Intl.NumberFormat('ja-JP').format(value);

// Draw every calendar cell, independent of the viewport or horizontal scroll position.
export function drawCalendarImage({month,records,goal}) {
  const dates=monthDates(month);
  if(!dates.length)throw new Error('表示中の月を確認してください。');
  const offset=new Date(dates[0]+'T12:00:00+09:00').getUTCDay();
  const weeks=Math.ceil((offset+dates.length)/7);
  const width=1260,margin=40,gap=7,cellWidth=(width-margin*2-gap*6)/7;
  const gridTop=369,cellHeight=196,height=gridTop+weeks*(cellHeight+gap)+80;
  const canvas=document.createElement('canvas');canvas.width=width*2;canvas.height=height*2;
  const context=canvas.getContext('2d');
  if(!context)throw new Error('このブラウザでは画像を作成できません。');
  context.scale(2,2);
  const box=(x,y,w,h,fill,stroke=null,radius=10)=>{
    context.beginPath();context.roundRect(x,y,w,h,radius);context.fillStyle=fill;context.fill();
    if(stroke){context.strokeStyle=stroke;context.lineWidth=1;context.stroke();}
  };
  const text=(value,x,y,size=16,color='#183e73',weight=400,maxWidth=Infinity)=>{
    context.fillStyle=color;context.textAlign='left';context.textBaseline='top';
    do {context.font=`${weight} ${size}px system-ui, -apple-system, sans-serif`;if(context.measureText(String(value)).width<=maxWidth)break;size--;}while(size>10);
    context.fillText(String(value),x,y);
  };
  context.fillStyle='#f1f6ff';context.fillRect(0,0,width,height);
  text('MONSTER STRIKE / MY EXPERIENCE LOG',margin,28,13,'#4772b1',650);
  text(`${Number(month.slice(0,4))}年${Number(month.slice(5))}月`,margin,55,34,'#123771',700);
  text('経験値カレンダー',margin+280,64,24,'#234b82',600);
  box(margin,115,width-margin*2,138,'#1554e8');
  text('目標のための1日の獲得経験値',margin+22,132,16,'#e5eeff',500);
  text(`${format(goal.daily)} EXP`,margin+22,164,28,'#fff',650,500);
  text('目標の累計獲得経験値',width/2+22,132,16,'#e5eeff',500);
  text(`${format(goal.target)} EXP`,width/2+22,164,28,'#fff',650,500);
  text(`目標ランク：${format(goal.rank)}${goal.rank>DATA_MAX_RANK?'（推定）':''}`,width/2+22,201,16,'#e5eeff',550,500);
  text(`目標日：${goalDateLabel(goal.date)}`,width/2+22,225,16,'#e5eeff',550,500);
  let monthlyTotal=0,known=0;
  for(const date of dates){const gain=recordGain(records,date);if(gain.daily!==null){monthlyTotal+=gain.daily;known++;}}
  text(`今月の獲得経験値：${format(monthlyTotal)} EXP`,margin,271,20,'#1554e8',650);
  text(`獲得経験値を算出できた ${known} 日分の合計`,margin,302,13,'#657d9f');
  const weekdays=['日','月','火','水','木','金','土'];
  weekdays.forEach((day,i)=>text(day,margin+i*(cellWidth+gap)+cellWidth/2-8,339,16,'#536b8e',600));
  for(let i=0;i<dates.length;i++){
    const date=dates[i],position=offset+i,column=position%7,row=Math.floor(position/7);
    const x=margin+column*(cellWidth+gap),y=gridTop+row*(cellHeight+gap);
    const record=records.find(item=>item.date===date),gain=recordGain(records,date);
    const rank=record?rankForExperience(record.cumulative):null;
    const future=date>todayInJapan();
    box(x,y,cellWidth,cellHeight,record?'#ecf3ff':future?'#f7f9fc':'#fff',date===todayInJapan()?'#1554e8':'#d5e0f0',8);
    text(Number(date.slice(-2)),x+11,y+8,15,future?'#97a7bd':'#365a87',650);
    const sections=[
      {label:rank>DATA_MAX_RANK?'ランク（推定）':'ランク',value:format(rank),color:'#163e78'},
      {label:'1日の獲得 EXP',value:gain.daily===null?'—':`+${format(gain.daily)}`,color:'#1554e8'},
      {label:'累計 EXP',value:record?format(record.cumulative):'—',color:'#274e83'},
    ];
    sections.forEach((section,j)=>{
      const top=y+32+j*54;
      if(j>0){context.beginPath();context.moveTo(x+1,top-3);context.lineTo(x+cellWidth-1,top-3);context.strokeStyle='#dae5f5';context.lineWidth=1;context.stroke();}
      text(section.label,x+10,top+2,12,future?'#a2aec1':'#7387a4',400,cellWidth-20);
      text(section.value,x+10,top+22,j===0?23:19,future?'#a2aec1':section.color,650,cellWidth-20);
    });
  }
  text('「—」は未記録・未算出。1日の獲得経験値は前日の記録との差、または手入力の値です。',margin,height-57,13,'#607897');
  text('モンスト ランクプランナー',margin,height-31,12,'#607897');
  return canvas;
}
