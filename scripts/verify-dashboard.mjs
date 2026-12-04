import assert from 'node:assert/strict';
import {mkdir, readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.RITMO_PLAYWRIGHT_MODULE || 'playwright');
const browser=await chromium.launch({headless:true,...(process.env.RITMO_BROWSER_PATH?{executablePath:process.env.RITMO_BROWSER_PATH}:{})});
const url=process.env.RITMO_URL || 'http://127.0.0.1:3000';
const key='ritmo.study.v1', errors=[];
const folders=[{id:'math',name:'Matemática',color:'#77994f',symbol:'🧠'},{id:'code',name:'Programação',color:'#7595bd',symbol:'icon:code'},{id:'english',name:'Inglês',color:'#b28bc0',symbol:'📚'}];
const date=(ago,hour=9)=>{const d=new Date();d.setDate(d.getDate()-ago);d.setHours(hour,0,0,0);return d;};
const localKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const sessions=[];
for(let ago=1;ago<110;ago++) {
  if(ago%6===0)continue;
  for(let i=0;i<(ago%3===0?2:1);i++)sessions.push({id:`${ago}-${i}`,folderId:folders[(ago+i)%3].id,description:['Revisão de funções','Exercícios e prática','Leitura e anotações'][(ago+i)%3],duration:(20+(ago*7+i*15)%100)*60000,startedAt:date(ago,9+i*6).toISOString()});
}
const seed=()=>({version:1,theme:'light',folders:structuredClone(folders),sessions:structuredClone(sessions),active:null,selected:'math',trash:[]});
let checks=0;
async function check(name,fn){await fn();checks++;console.log(`PASS ${name}`);}
async function open(data=seed(),width=1440) {
 const context=await browser.newContext({viewport:{width,height:1000},acceptDownloads:true});
 await context.route('https://fonts.googleapis.com/**',route=>route.abort());
 await context.route('https://fonts.gstatic.com/**',route=>route.abort());
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url);await page.evaluate(({key,data})=>localStorage.setItem(key,JSON.stringify(data)),{key,data});
 await page.goto(`${url}/estatisticas.html`);await page.locator('#stats-dashboard').waitFor();
 return {page,context};
}
const state=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
await mkdir('artifacts/stats',{recursive:true});
try {
 await check('filtros sincronizam indicadores, gráficos e registros sem mudar dados',async()=>{
  const {page,context}=await open();const original=await state(page);
  assert.equal(await page.locator('[data-scale="month"]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-bucket]').count(),new Date().getDate());
  await page.locator('[data-scale="week"]').click();
  assert.equal(await page.locator('[data-bucket]').count(),(new Date().getDay()+6)%7+1);
  const monday=new Date();monday.setDate(monday.getDate()-(monday.getDay()+6)%7);monday.setHours(0,0,0,0);
  assert.equal(Number(await page.locator('#stats-count').innerText()),original.sessions.filter(s=>new Date(s.startedAt)>=monday).length);
  await page.locator('[data-scale="year"]').click();
  assert.equal(await page.locator('[data-bucket]').count(),new Date().getMonth()+1);
  assert.equal(await page.locator('#trend-granularity').innerText(),'Por mês');
  await page.locator('#stats-folder').selectOption('math');
  assert.equal(await page.locator('[data-stats-folder]').count(),1);
  for(const row of await page.locator('#stats-records .record-name').allTextContents())assert.ok(row.includes('Matemática'));
  await page.locator('[data-metric="count"]').click();assert.equal(await page.locator('[data-metric="count"]').getAttribute('aria-pressed'),'true');
  assert.ok((await page.locator('#trend-axis span').allTextContents()).every(label=>Number.isInteger(Number(label.replace(',','.')))),'study counts must have integer axis labels');
  await page.locator('#reset-stats').click();assert.equal(await page.locator('#stats-folder').inputValue(),'');
  assert.equal(await page.locator('[data-scale="month"]').getAttribute('aria-pressed'),'true');
  assert.deepEqual(await state(page),original);
  await context.close();
 });
 await check('navegação ‹ › percorre meses e some em Tudo e Personalizado',async()=>{
  const {page,context}=await open();
  assert.equal(await page.locator('#period-nav').isVisible(),true);assert.equal(await page.locator('#period-next').isDisabled(),true);
  await page.locator('#period-prev').click();
  const prev=new Date();prev.setDate(1);prev.setMonth(prev.getMonth()-1);
  const monthName=prev.toLocaleDateString('pt-BR',{month:'long'});
  assert.ok((await page.locator('#period-label').innerText()).toLowerCase().includes(monthName),'label do mês anterior');
  assert.equal(await page.locator('#period-next').isDisabled(),false);
  assert.equal(await page.locator('[data-bucket]').count(),new Date(prev.getFullYear(),prev.getMonth()+1,0).getDate());
  assert.match(await page.locator('#stats-change').innerText(),/vs\./);
  assert.equal(await page.locator('[data-stats-folder]').count(),3);
  assert.ok((await page.locator('#summary-total').innerText()).startsWith(await page.locator('#all-total').innerText()),'resumo bate com o total');
  await page.locator('#period-next').click();assert.equal(await page.locator('#period-next').isDisabled(),true);
  await page.locator('[data-scale="all"]').click();assert.equal(await page.locator('#period-nav').isVisible(),false);
  await page.locator('[data-scale="custom"]').click();assert.equal(await page.locator('#period-nav').isVisible(),false);
  await context.close();
 });
 await check('resumo filtra sessão; barras, meses e calendário detalham resumo e registros pelo teclado',async()=>{
  const {page,context}=await open();
  const count=async()=>Number((await page.locator('#records-description').innerText()).split(' ')[0]);
  const summaryCount=async()=>Number((await page.locator('#summary-total').innerText()).match(/em (\d+) estudo/)?.[1] ?? 0);
  await page.locator('[data-scale="year"]').click();
  const bars=await page.locator('[data-bucket]').count();
  if(bars>=2){const month=page.locator('[data-bucket]').nth(bars-2);await month.focus();await page.keyboard.press('Enter');
   assert.equal(await page.locator('#clear-detail').isVisible(),true);assert.equal(await summaryCount(),await count());await page.locator('#clear-detail').click();}
  await page.locator('[data-scale="month"]').click();await page.locator('#period-prev').click();
  await page.locator('[data-stats-folder="code"]').click();assert.equal(await page.locator('#stats-folder').inputValue(),'code');
  assert.equal(await page.locator('[data-stats-folder]').count(),1);
  await page.locator('[data-stats-folder="code"]').click();assert.equal(await page.locator('#stats-folder').inputValue(),'');
  const bar=page.locator('[data-bucket]').nth(27);await bar.focus();await page.keyboard.press('Enter');
  assert.equal(await page.locator('#clear-detail').isVisible(),true);
  assert.ok((await page.locator('#records-description').innerText()).includes('registro'));
  assert.equal(await summaryCount(),await count());
  await page.locator('#clear-detail').click();
  const day=page.locator('[data-day]').nth(27);await day.focus();await page.keyboard.press('Enter');
  assert.equal(await page.locator('#clear-detail').isVisible(),true);
  const target=new Date();target.setDate(1);target.setMonth(target.getMonth()-1);target.setDate(28);
  const expected=seed().sessions.filter(s=>localKey(new Date(s.startedAt))===localKey(target)).length;
  assert.equal(await page.locator('#stats-records tr').count(),expected);
  await context.close();
 });
 await check('datas personalizadas, validação, comparação e CSV do recorte',async()=>{
  const {page,context}=await open();
  await page.locator('[data-scale="custom"]').click();
  await page.locator('#stats-from').fill(localKey(date(1)));await page.locator('#stats-to').fill(localKey(date(4)));
  await page.locator('#stats-date-form button').click();assert.match(await page.locator('#stats-date-error').innerText(),/inicial/);
  await page.locator('#stats-from').fill(localKey(date(4)));await page.locator('#stats-to').fill(localKey(date(1)));
  await page.locator('#stats-date-form button').click();assert.equal(await page.locator('[data-bucket]').count(),4);
  await page.locator('#stats-folder').selectOption('code');
  const downloadPromise=page.waitForEvent('download');await page.locator('#export-stats').click();const download=await downloadPromise;
  const csv=await readFile(await download.path(),'utf8');assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('Programação'));assert.equal(csv.includes('Matemática'),false);
  const count=Number(await page.locator('#stats-count').innerText());assert.equal(csv.split('\r\n').length,count+1);
  assert.deepEqual(await state(page),seed());
  await context.close();
 });
 await check('ano e todo período agrupam sem perder totais',async()=>{
  const {page,context}=await open();await page.locator('[data-scale="year"]').click();
  assert.equal(await page.locator('[data-bucket]').count(),new Date().getMonth()+1);
  await page.locator('[data-scale="all"]').click();assert.equal(Number(await page.locator('#stats-count').innerText()),sessions.length);
  assert.equal(await page.locator('[data-day]').count(),91);
  assert.equal(await page.locator('#stats-change').innerText(),'Todo o histórico disponível');
  await page.locator('.chart-data summary').click();assert.equal(await page.locator('#trend-table tr').count(),await page.locator('[data-bucket]').count());
  await context.close();
 });
 await check('sem registros, um registro, nomes longos e conteúdo HTML são seguros',async()=>{
  const empty=seed();empty.sessions=[];let ui=await open(empty);
  assert.equal(await ui.page.locator('#stats-empty').isVisible(),true);assert.equal(await ui.page.locator('#period-summary .chart-empty').count(),1);assert.equal(await ui.page.locator('#export-stats').isDisabled(),true);
  await ui.page.screenshot({path:'artifacts/stats/empty-desktop.png',fullPage:true});await ui.context.close();
  const data=seed();data.sessions=[{...sessions[0],duration:60000}];data.folders.find(f=>f.id===sessions[0].folderId).name='<img src=x onerror=alert(1)> Sessão com um nome longo para testar';
  data.sessions[0].description='x'.repeat(120);
  ui=await open(data,390);await ui.page.locator('[data-scale="all"]').click();assert.equal(await ui.page.locator('#stats-count').innerText(),'1');
  assert.ok((await ui.page.locator('#period-summary').innerText()).includes('x'.repeat(20)));
  assert.equal(await ui.page.locator('#stats-dashboard img').count(),0);
  assert.match(await ui.page.locator('#trend-axis').innerText(),/1min/);
  assert.equal(await ui.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await ui.context.close();
 });
 await check('atualizações entre abas refletem no painel e preservam filtros',async()=>{
  const {page,context}=await open();await page.locator('#stats-folder').selectOption('math');
  const other=await context.newPage();await other.goto(url);
  const data=seed();data.sessions=[];
  await other.evaluate(({key,data})=>localStorage.setItem(key,JSON.stringify(data)),{key,data});
  await page.waitForFunction(()=>document.querySelector('#stats-count').textContent==='0');
  assert.equal(await page.locator('#stats-folder').inputValue(),'math');await context.close();
 });
 await check('layout claro/escuro desktop e mobile, sem overflow',async()=>{
  for(const width of [1440,1024,390,320]) {
   const data=seed();data.theme=width===1024||width===390?'dark':'light';const {page,context}=await open(data,width);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`overflow ${width}`);
   const layout=await page.evaluate(()=>({labels:new Set([...document.querySelectorAll('.calendar-layout .calendar-weekdays span')].map(s=>Math.round(s.getBoundingClientRect().top))).size,
     cell:Math.max(...[...document.querySelectorAll('.heat-day')].map(d=>d.getBoundingClientRect().width)),
     gap:document.querySelector('.records-panel').getBoundingClientRect().top-document.querySelector('.analytics-secondary-grid').getBoundingClientRect().bottom}));
   assert.equal(layout.labels,7,`dias da semana empilhados ${width}`);assert.ok(layout.cell<=64,`célula do calendário ${layout.cell}px ${width}`);assert.ok(layout.gap>=16,`espaço antes dos registros ${width}`);
   await page.screenshot({path:`artifacts/stats/dashboard-${width}.png`,fullPage:true});
   await page.locator('[data-scale="year"]').click();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`overflow ano ${width}`);
   if(width===1440||width===390)await page.screenshot({path:`artifacts/stats/year-${width}.png`,fullPage:true});
   await context.close();
  }
 });
 assert.deepEqual(errors,[]);console.log(`${checks} dashboard scenarios passed; no browser runtime errors.`);
}finally{await browser.close();}
