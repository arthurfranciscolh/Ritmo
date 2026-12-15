export function elapsed(active, now=Date.now()) { return active ? Math.max(0, active.accumulated + (active.runningSince === null ? 0 : now-active.runningSince)) : 0; }
export function clock(ms){const seconds=Math.floor(ms/1000);return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');}
export function duration(ms){const minutes=Math.floor(ms/60000);return `${Math.floor(minutes/60)}h ${String(minutes%60).padStart(2,'0')}min`;}
const pad=n=>String(n).padStart(2,'0');
export function localKey(date){return `${String(date.getFullYear()).padStart(4,'0')}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`;}
export function validDay(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const [y,m,d]=value.split('-').map(Number),date=new Date(0);date.setFullYear(y,m-1,d);
 return date.getFullYear()===y&&date.getMonth()===m-1&&date.getDate()===d;
}
// Dia em que o registro conta: o escolhido pelo usuário ou o dia local de início.
export function recordDay(record){return validDay(record.day)?record.day:localKey(new Date(record.startedAt));}
export function periodTotals(sessions, now=new Date()){
 const today=new Date(now);today.setHours(0,0,0,0);
 const week=new Date(today);week.setDate(today.getDate()-(today.getDay()+6)%7);const weekEnd=new Date(week);weekEnd.setDate(week.getDate()+6);
 const todayKey=localKey(today),weekKey=localKey(week),weekEndKey=localKey(weekEnd);
 return sessions.reduce((a,s)=>{a.total+=s.duration;const d=recordDay(s);if(d===todayKey)a.today+=s.duration;if(d>=weekKey&&d<=weekEndKey)a.week+=s.duration;return a;},{today:0,week:0,total:0});
}
function validFolder(f) {
 return !!f && typeof f.id === 'string' && typeof f.name === 'string' && /^#[0-9a-f]{6}$/i.test(f.color) && (f.symbol === undefined || typeof f.symbol === 'string' && f.symbol.length <= 200);
}
function validRecord(x) {
 return !!x && typeof x.id === 'string' && typeof x.folderId === 'string' && typeof x.description === 'string' && Number.isFinite(x.duration) && x.duration > 0 && typeof x.startedAt === 'string' && Number.isFinite(Date.parse(x.startedAt)) && (x.day === undefined || validDay(x.day));
}
export function validState(s) {
 return s?.version === 1 && Array.isArray(s.folders) && s.folders.every(validFolder)
  && Array.isArray(s.sessions) && s.sessions.every(x => validRecord(x) && s.folders.some(f => f.id === x.folderId))
  && (s.trash === undefined || Array.isArray(s.trash) && s.trash.every(t => t && typeof t.id === 'string'
   && ['record','group'].includes(t.kind) && Number.isFinite(t.deletedAt) && t.deletedAt >= 0 && validFolder(t.folder)
   && Array.isArray(t.sessions) && (t.kind !== 'record' || t.sessions.length === 1)
   && t.sessions.every(x => validRecord(x) && x.folderId === t.folder.id)))
  && (!s.active || (s.folders.some(f => f.id === s.active.folderId) && typeof s.active.description === 'string'
   && Number.isFinite(s.active.accumulated) && s.active.accumulated >= 0
   && (s.active.runningSince === null || Number.isFinite(s.active.runningSince)) && Number.isFinite(Date.parse(s.active.startedAt))));
}
