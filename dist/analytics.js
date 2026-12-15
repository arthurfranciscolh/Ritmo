import {recordDay} from './core.js';
const DAY = 86400000;
const weekdayNames = ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];

// Calendar ordinals make local-day arithmetic independent of daylight saving time.
function ordinal(date) {
  const utc = new Date(0);
  utc.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate());
  utc.setUTCHours(0,0,0,0);
  return Math.floor(utc.getTime() / DAY);
}
export function dayKey(day) { return new Date(day * DAY).toISOString().slice(0,10); }
export function localDayKey(date = new Date()) { return dayKey(ordinal(date)); }
// Registros vindos de analyze() carregam o dia como ordinal; os brutos, como texto opcional.
export function entryDayKey(s) { return typeof s.day === 'number' ? dayKey(s.day) : recordDay(s); }
function parseDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) throw Error('Informe as duas datas do período.');
  const [year,month,day] = value.split('-').map(Number);
  const date = new Date(0);date.setFullYear(year,month-1,day);date.setHours(0,0,0,0);
  if (date.getFullYear() !== year || date.getMonth() !== month-1 || date.getDate() !== day) throw Error('Informe uma data válida.');
  return ordinal(date);
}
function weekday(day) { return (new Date(day * DAY).getUTCDay() + 6) % 7; }

function ymd(day) { const d = new Date(day * DAY); return [d.getUTCFullYear(), d.getUTCMonth()]; }
function fromYM(year, month, date = 1) { const u = new Date(0); u.setUTCFullYear(year, month, date); u.setUTCHours(0,0,0,0); return Math.floor(u.getTime() / DAY); }
// Calendar units (week starts on Monday): first day, last day and neighbour unit starts, all as ordinals.
function unitStart(scale, day) {
  const [y,m] = ymd(day);
  return scale === 'week' ? day - weekday(day) : scale === 'month' ? fromYM(y,m) : fromYM(y,0);
}
function unitEnd(scale, start) { return shiftUnit(scale, start, 1) - 1; }
function shiftUnit(scale, start, step) {
  const [y,m] = ymd(start);
  return scale === 'week' ? start + 7*step : scale === 'month' ? fromYM(y,m+step) : fromYM(y+step,0);
}
function safeDay(value, fallback) { try { const day = parseDay(value); return day > fallback ? fallback : day; } catch { return fallback; } }

export function analyze(sessions, folders, filters = {}, now = new Date()) {
  const today = ordinal(now), known = new Set(folders.map(f => f.id));
  const entries = sessions.filter(s => known.has(s.folderId) && Number.isFinite(s.duration) && s.duration > 0 && Number.isFinite(Date.parse(s.startedAt)) && Date.parse(s.startedAt) <= now.getTime())
    .map(s => ({...s, day:parseDay(recordDay(s))}));
  const scale = ['week','month','year','all','custom'].includes(filters.scale) ? filters.scale : 'month';
  const calendarUnit = ['week','month','year'].includes(scale);
  const firstDay = entries.length ? entries.reduce((min,s) => Math.min(min,s.day),today) : null;
  let start, end = today, fullEnd, prevStart, prevEnd, partial = false, nav = null;
  if (scale === 'custom') {
    start = parseDay(filters.from);end = parseDay(filters.to);
    if (start > end) throw Error('A data inicial deve vir antes da data final.');
    if (end > today) throw Error('Escolha uma data final até hoje.');
  } else if (scale === 'all') start = firstDay ?? today;
  else {
    start = unitStart(scale, safeDay(filters.anchor, today));
    fullEnd = unitEnd(scale, start);end = Math.min(fullEnd, today);partial = end < fullEnd;
    prevStart = shiftUnit(scale, start, -1);
    prevEnd = partial ? Math.min(prevStart + (end - start), start - 1) : start - 1;
    const nextStart = fullEnd + 1;
    nav = {prevAnchor: firstDay !== null && start - 1 >= firstDay ? dayKey(prevStart) : null, nextAnchor: nextStart <= today ? dayKey(nextStart) : null};
  }
  const length = end - start + 1;
  if (!calendarUnit) { prevStart = start - length; prevEnd = start - 1; }
  const scoped = entries.filter(s => !filters.folderId || s.folderId === filters.folderId);
  const records = scoped.filter(s => s.day >= start && s.day <= end).sort((a,b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  const total = records.reduce((sum,s) => sum+s.duration,0);
  const previousRecords = scale === 'all' ? [] : scoped.filter(s => s.day >= prevStart && s.day <= prevEnd);
  const previous = scale === 'all' ? null : {total:previousRecords.reduce((sum,s) => sum+s.duration,0), count:previousRecords.length, from:dayKey(prevStart), to:dayKey(prevEnd), partial};
  const byDay = new Map();
  for (const s of records) {
    const day = byDay.get(s.day) || {day:s.day,key:dayKey(s.day),total:0,count:0};
    day.total += s.duration;day.count++;byDay.set(s.day,day);
  }
  const getDay = day => byDay.get(day) || {day,key:dayKey(day),total:0,count:0};
  // Bound chart/DOM size even when someone has years of history.
  let bucketSize = length <= 45 ? 1 : length <= 315 ? 7 : Math.ceil(length / 40), bucketUnit = bucketSize === 1 ? 'day' : 'group', buckets;
  if (scale === 'year') {
    bucketUnit = 'month';bucketSize = null;buckets = [];
    for (let first = start; first <= end; first = shiftUnit('month', first, 1)) {
      const last = Math.min(end, shiftUnit('month', first, 1) - 1);
      buckets.push({start:first,end:last,from:dayKey(first),to:dayKey(last),total:0,count:0});
    }
  } else buckets = Array.from({length:Math.ceil(length/bucketSize)},(_,i) => {
    const first = start+i*bucketSize, last = Math.min(end,first+bucketSize-1);
    return {start:first,end:last,from:dayKey(first),to:dayKey(last),total:0,count:0};
  });
  const bucketOf = day => scale === 'year' ? buckets.findIndex(b => day >= b.start && day <= b.end) : Math.floor((day-start)/bucketSize);
  for (const s of records) { const bucket = buckets[bucketOf(s.day)];bucket.total+=s.duration;bucket.count++; }
  const calendar = Array.from({length:Math.min(length,91)},(_,i) => getDay(Math.max(start,end-90)+i));
  const weekdays = weekdayNames.map((label,index) => {
    const first = start + (index-weekday(start)+7)%7;
    return {label,index,occurrences:first>end?0:Math.floor((end-first)/7)+1,total:0,count:0,average:0};
  });
  for (const s of records) { weekdays[weekday(s.day)].total+=s.duration;weekdays[weekday(s.day)].count++; }
  weekdays.forEach(d => { d.average=d.occurrences?d.total/d.occurrences:0; });
  let longestStreak=0, run=0, last=-Infinity;
  for (const day of [...byDay.keys()].sort((a,b)=>a-b)) { run=day===last+1?run+1:1;longestStreak=Math.max(longestStreak,run);last=day; }
  let currentStreak=0, cursor=end;
  if (end===today && !byDay.has(cursor)) cursor--;
  while(cursor>=start && byDay.has(cursor)) { currentStreak++;cursor--; }
  const bestDay = [...byDay.values()].sort((a,b)=>b.total-a.total || b.day-a.day)[0] || null;
  return {
    range:{from:dayKey(start),to:dayKey(end),start,end,days:length,scale,unitEnd:dayKey(fullEnd ?? end)},records,total,count:records.length,
    dailyAverage:total/length,recordAverage:records.length?total/records.length:0,activeDays:byDay.size,
    consistency:byDay.size/length*100,previous,change:previous?.total ? (total-previous.total)/previous.total*100 : null,
    days:length<=91?calendar:[],calendar,buckets,bucketSize,bucketUnit,nav,weekdays,longestStreak,currentStreak,bestDay,
  };
}

export function toCSV(records, folders) {
  const names = new Map(folders.map(f => [f.id,f.name]));
  const cell = value => {
    let text = String(value);
    if (/^[\s]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"','""')}"`;
  };
  const rows = [['Matéria','Assunto','Início (ISO com fuso UTC)','Data local','Duração (segundos)','Duração (minutos)'],
    ...records.map(s => [names.get(s.folderId) || '',s.description,s.startedAt,entryDayKey(s),Math.round(s.duration/1000),(s.duration/60000).toFixed(2).replace('.',',')])];
  return '\uFEFF'+rows.map(row=>row.map(cell).join(';')).join('\r\n');
}

// Session → subject breakdown of the given records; subjects merge ignoring case and surrounding spaces.
export function summarize(records, folders) {
  const groups = new Map(folders.map(f => [f.id, {id:f.id,name:f.name,color:f.color,total:0,count:0,share:0,subjects:new Map()}]));
  let total = 0;
  for (const s of records) {
    const group = groups.get(s.folderId);if (!group) continue;
    const text = String(s.description || '').trim(), key = text.toLocaleLowerCase('pt-BR');
    const subject = group.subjects.get(key) || {name:text || 'Sem assunto',total:0,count:0,latest:-Infinity};
    const time = Date.parse(s.startedAt);
    if (time > subject.latest) { subject.latest = time;subject.name = text || 'Sem assunto'; }
    subject.total += s.duration;subject.count++;group.subjects.set(key,subject);
    group.total += s.duration;group.count++;total += s.duration;
  }
  const byTime = (a,b) => b.total-a.total || a.name.localeCompare(b.name,'pt-BR');
  return [...groups.values()].filter(g => g.count).map(g => ({...g,share:total ? g.total/total*100 : 0,
    subjects:[...g.subjects.values()].map(({name,total,count}) => ({name,total,count})).sort(byTime)})).sort(byTime);
}
