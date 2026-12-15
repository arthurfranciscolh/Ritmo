import test from 'node:test';
import assert from 'node:assert/strict';
import * as analytics from './dist/analytics.js';
const hour=3600000;
const now=new Date(2026,10,5,12);
const folders=[{id:'math',name:'Matemática',color:'#77994f'},{id:'code',name:'Programação',color:'#7595bd'}];
const record=(day,minutes=60,folderId='math')=>({id:`${day}-${minutes}-${folderId}`,folderId,description:'Álgebra',duration:minutes*60000,startedAt:new Date(2026,10,day,10).toISOString()});

test('personalizado de 7 dias inclui hoje e zeros; comparação usa os 7 dias anteriores',()=>{
  assert.equal(typeof analytics.analyze,'function');
  const result=analytics.analyze([record(5),record(4,30),record(-2,120),record(6,180)],folders,{scale:'custom',from:'2026-10-30',to:'2026-11-05'},now);
  assert.equal(result.total,1.5*hour);
  assert.equal(result.count,2);
  assert.equal(result.range.days,7);
  assert.equal(result.days.length,7);
  assert.equal(result.activeDays,2);
  assert.equal(result.dailyAverage,1.5*hour/7);
  assert.equal(result.previous.total,2*hour);
  assert.equal(result.change,-25);
});
test('filtro de sessão é aplicado ao total e à comparação',()=>{
  assert.equal(typeof analytics.analyze,'function');
  const result=analytics.analyze([record(5),record(5,120,'code'),record(-2,30,'code')],folders,{scale:'custom',from:'2026-10-30',to:'2026-11-05',folderId:'code'},now);
  assert.equal(result.total,2*hour);assert.equal(result.previous.total,.5*hour);assert.equal(result.change,300);assert.equal(result.distribution,undefined);
});
test('datas personalizadas são inclusivas e datas inválidas são rejeitadas',()=>{
  assert.equal(typeof analytics.analyze,'function');
  const filters={scale:'custom',from:'2026-11-03',to:'2026-11-04'};
  const result=analytics.analyze([record(2),record(3),record(4),record(5)],folders,filters,now);
  assert.equal(result.count,2);assert.equal(result.range.days,2);
  for(const bad of [{from:'2026-02-30',to:'2026-11-04'},{from:'2026-11-05',to:'2026-11-03'},{from:'2026-11-04',to:'2026-11-06'}]) assert.throws(()=>analytics.analyze([],folders,{scale:'custom',...bad},now));
});
test('zero anterior não gera infinito; vazio e todo período possuem resultados finitos',()=>{
  assert.equal(typeof analytics.analyze,'function');
  const result=analytics.analyze([record(5)],folders,{scale:'custom',from:'2026-10-30',to:'2026-11-05'},now);
  assert.equal(result.change,null);
  const empty=analytics.analyze([],folders,{scale:'all'},now);
  assert.equal(empty.total,0);assert.equal(empty.dailyAverage,0);assert.equal(empty.longestStreak,0);
  assert.equal(empty.previous,null);assert.equal(empty.days.length,1);
});
test('sequência e médias por dia da semana respeitam dias sem estudos',()=>{
  assert.equal(typeof analytics.analyze,'function');
  const result=analytics.analyze([record(1),record(2),record(3),record(5)],folders,{scale:'custom',from:'2026-10-30',to:'2026-11-05'},now);
  assert.equal(result.longestStreak,3);
  assert.equal(result.currentStreak,1);
  assert.equal(result.weekdays.length,7);
  assert.equal(result.weekdays.reduce((sum,d)=>sum+d.occurrences,0),7);
  assert.equal(result.weekdays.find(d=>d.label==='Qua').average,0);
});
test('agrupamento preserva totais em períodos longos, calendário limitado a 91 dias',()=>{
  assert.equal(typeof analytics.analyze,'function');
  const result=analytics.analyze([record(-500,120),record(5,45)],folders,{scale:'all'},now);
  assert.equal(result.total,2.75*hour);
  assert.ok(result.buckets.length<=45);
  assert.equal(result.buckets.reduce((sum,b)=>sum+b.total,0),result.total);
  assert.equal(result.calendar.length,91);
});
test('CSV exporta somente registros recebidos, escapa aspas e neutraliza fórmulas',()=>{
  assert.equal(typeof analytics.toCSV,'function');
  const csv=analytics.toCSV([{...record(5),description:'=SUM(1;2)\n"teste"'}],[{...folders[0],name:'@Matemática'}]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes("'@Matemática"));assert.ok(csv.includes("'=SUM"));
  assert.ok(csv.includes('""teste""'));assert.ok(csv.includes('3600'));
});

test('média por dia da semana usa todas as ocorrências, inclusive sem registros',()=>{
  const result=analytics.analyze([record(2,120)],folders,{scale:'custom',from:'2026-10-07',to:'2026-11-05'},now);
  const monday=result.weekdays.find(d=>d.label==='Seg');
  assert.equal(monday.occurrences,4);assert.equal(monday.average,30*60000);
});
test('duração atravessando meia-noite pertence ao início e futuros de hoje são excluídos',()=>{
  const crossing={...record(4,180),startedAt:new Date(2026,10,4,23).toISOString()};
  const future={...record(5),startedAt:new Date(2026,10,5,23).toISOString()};
  const result=analytics.analyze([crossing,future],folders,{scale:'custom',from:'2026-10-30',to:'2026-11-05'},now);
  assert.equal(result.count,1);assert.equal(result.days.find(d=>d.key==='2026-11-04').total,3*hour);
  assert.equal(result.days.find(d=>d.key==='2026-11-05').total,0);
});
test('ano bissexto e comparação entre meses mantêm a quantidade correta de dias',()=>{
  const result=analytics.analyze([],folders,{scale:'custom',from:'2024-02-01',to:'2024-02-29'},new Date(2024,2,1));
  assert.equal(result.range.days,29);assert.equal(result.previous.from,'2024-01-03');assert.equal(result.previous.to,'2024-01-31');
});
test('semana começa na segunda e compara com os mesmos dias da semana anterior',()=>{
  const r=analytics.analyze([record(2),record(5),record(-6,30),record(-3,45)],folders,{scale:'week'},now);
  assert.equal(r.range.from,'2026-11-02');assert.equal(r.range.to,'2026-11-05');assert.equal(r.range.unitEnd,'2026-11-08');
  assert.equal(r.range.days,4);assert.equal(r.total,2*hour);
  assert.deepEqual([r.previous.from,r.previous.to,r.previous.partial],['2026-10-26','2026-10-29',true]);
  assert.equal(r.previous.total,45*60000); // record(-3)=28/out entra; record(-6)=25/out fica fora
});
test('mês em andamento vai até hoje e mês completo compara com o mês anterior inteiro',()=>{
  const cur=analytics.analyze([],folders,{scale:'month'},now);
  assert.deepEqual([cur.range.from,cur.range.to,cur.range.days],['2026-11-01','2026-11-05',5]);
  assert.deepEqual([cur.previous.from,cur.previous.to,cur.previous.partial],['2026-10-01','2026-10-05',true]);
  const oct=analytics.analyze([],folders,{scale:'month',anchor:'2026-10-15'},now);
  assert.deepEqual([oct.range.from,oct.range.to,oct.range.days],['2026-10-01','2026-10-31',31]);
  assert.deepEqual([oct.previous.from,oct.previous.to,oct.previous.partial],['2026-09-01','2026-09-30',false]);
  assert.equal(oct.buckets.length,31);
});
test('31 de março compara com fevereiro até o dia 28',()=>{
  const r=analytics.analyze([],folders,{scale:'month'},new Date(2026,2,31,12));
  assert.deepEqual([r.previous.from,r.previous.to],['2026-02-01','2026-02-28']);
});
test('ano agrupa por mês até o mês atual',()=>{
  const r=analytics.analyze([record(5,60),record(-2,30)],folders,{scale:'year'},now);
  assert.equal(r.bucketUnit,'month');assert.equal(r.buckets.length,11);
  assert.deepEqual([r.buckets[9].from,r.buckets[9].to,r.buckets[9].total],['2026-10-01','2026-10-31',30*60000]);
  assert.deepEqual([r.buckets[10].from,r.buckets[10].to],['2026-11-01','2026-11-05']);
  assert.deepEqual([r.previous.from,r.previous.to],['2025-01-01','2025-11-05']);
});
test('semana atravessa a virada do ano',()=>{
  const r=analytics.analyze([],folders,{scale:'week',anchor:'2026-12-31'},new Date(2027,0,10,12));
  assert.deepEqual([r.range.from,r.range.to],['2026-12-28','2027-01-03']);
  assert.equal(r.nav.nextAnchor,'2027-01-04');
});
test('navegação para no primeiro registro e em hoje',()=>{
  const sessions=[record(-2),record(5)]; // 29/out e 5/nov
  const nov=analytics.analyze(sessions,folders,{scale:'month'},now);
  assert.deepEqual([nov.nav.prevAnchor,nov.nav.nextAnchor],['2026-10-01',null]);
  const oct=analytics.analyze(sessions,folders,{scale:'month',anchor:'2026-10-01'},now);
  assert.deepEqual([oct.nav.prevAnchor,oct.nav.nextAnchor],[null,'2026-11-01']);
  const jan=analytics.analyze([{...record(5),startedAt:new Date(2025,11,3,10).toISOString()}],folders,{scale:'month',anchor:'2026-01-31'},now);
  assert.equal(jan.nav.prevAnchor,'2025-12-01');
  assert.equal(analytics.analyze([],folders,{scale:'month'},now).nav.prevAnchor,null);
  assert.equal(analytics.analyze([],folders,{scale:'all'},now).nav,null);
});
test('escala desconhecida, anchor inválido ou futuro caem no mês atual',()=>{
  for(const f of [{period:'7'},{scale:'month',anchor:'2026-02-30'},{scale:'month',anchor:'2027-01-01'},{scale:'x'}]) {
    const r=analytics.analyze([],folders,f,now);
    assert.deepEqual([r.range.scale,r.range.from,r.range.to],['month','2026-11-01','2026-11-05']);
  }
});
test('resumo agrupa sessão e assunto, unifica grafias e soma o total',()=>{
  const at=(d,h)=>new Date(2026,10,d,h).toISOString();
  const recs=[
    {...record(1,30),description:' álgebra ',startedAt:at(1,9)},
    {...record(2,60),description:'Álgebra',startedAt:at(2,9)},
    {...record(3,15),description:'',startedAt:at(3,9)},
    {...record(3,90,'code'),description:'Testes',startedAt:at(3,10)},
    {...record(3,10,'ghost'),description:'x',startedAt:at(3,11)},
  ];
  const s=analytics.summarize(recs,folders);
  assert.deepEqual(s.map(f=>[f.id,f.total,f.count]),[['math',105*60000,3],['code',90*60000,1]]);
  assert.deepEqual(s[0].subjects.map(x=>[x.name,x.total,x.count]),[['Álgebra',90*60000,2],['Sem assunto',15*60000,1]]);
  assert.equal(Math.round(s[0].share*10)/10,53.8);
  assert.equal(s.reduce((a,f)=>a+f.total,0),195*60000);
  assert.deepEqual(analytics.summarize([],folders),[]);
});
test('mês e ano completos comparam com a unidade anterior inteira mesmo quando ela é mais longa',()=>{
  const apr=analytics.analyze([],folders,{scale:'month',anchor:'2026-04-10'},now);
  assert.deepEqual([apr.previous.from,apr.previous.to,apr.previous.partial],['2026-03-01','2026-03-31',false]);
  const feb=analytics.analyze([],folders,{scale:'month',anchor:'2026-02-10'},now);
  assert.deepEqual([feb.previous.from,feb.previous.to],['2026-01-01','2026-01-31']);
  const y=analytics.analyze([],folders,{scale:'year',anchor:'2025-06-01'},now);
  assert.deepEqual([y.previous.from,y.previous.to],['2024-01-01','2024-12-31']);
});
test('estatísticas agrupam pelo dia escolhido do registro',()=>{
  const s={id:'x',folderId:'math',description:'',duration:2*hour,startedAt:new Date(2026,10,3,23).toISOString(),day:'2026-11-04'};
  assert.equal(analytics.analyze([s],folders,{scale:'custom',from:'2026-11-04',to:'2026-11-04'},now).total,2*hour);
  assert.equal(analytics.analyze([s],folders,{scale:'custom',from:'2026-11-03',to:'2026-11-03'},now).total,0);
});
test('CSV usa o dia escolhido do registro',()=>{
  const s={id:'x',folderId:'math',description:'',duration:2*hour,startedAt:new Date(2026,10,3,23).toISOString(),day:'2026-11-04'};
  const result=analytics.analyze([s],folders,{scale:'custom',from:'2026-11-04',to:'2026-11-04'},now);
  assert.match(analytics.toCSV(result.records,folders),/;"2026-11-04";/);
});
