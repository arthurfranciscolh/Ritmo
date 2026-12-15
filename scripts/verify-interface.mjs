import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {SourceTextModule} from 'node:vm';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require = createRequire(import.meta.url);
const {JSDOM} = require(process.env.RITMO_JSDOM_MODULE || 'jsdom');
const root = process.env.RITMO_TEST_ROOT ? pathToFileURL(process.env.RITMO_TEST_ROOT + '/dist/') : new URL('../dist/', import.meta.url);
const key = 'ritmo.study.v1';
const files = ['index.html','historico.html','pastas.html','estatisticas.html'];
const base = () => ({version:1, theme:'light', folders:[{id:'math',name:'Matemática',color:'#77994f'}], sessions:[],active:null,selected:'math'});
async function open(file='index.html', data=base()) {
  const html = await readFile(new URL(file,root),'utf8');
  const dom = new JSDOM(html,{url:'http://localhost/'+file,runScripts:'outside-only'});
  const w=dom.window, context=dom.getInternalVMContext();
  let time = Date.now(), tick;
  w.matchMedia=()=>({matches:false});
  w.structuredClone=structuredClone;
  w.setInterval=fn=>{tick=fn;return 1;};
  w.Date.now=()=>time;
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){if(!this.open)return;this.open=false;this.dispatchEvent(new w.Event('close'));};
  if(data!==null) w.localStorage.setItem(key,typeof data==='string'?data:JSON.stringify(data));
  const cache = new Map();
  async function load(url) {
    if(cache.has(url.href))return cache.get(url.href);
    const module=new SourceTextModule(await readFile(url,'utf8'),{context,identifier:url.href});
    cache.set(url.href,module);
    return module;
  }
  const app=await load(new URL('app.js',root));
  await app.link((specifier,parent)=>load(new URL(specifier,parent.identifier)));
  await app.evaluate();
  return {w, $:s=>w.document.querySelector(s), $$:s=>[...w.document.querySelectorAll(s)], state:()=>JSON.parse(w.localStorage.getItem(key)), advance:ms=>{time+=ms;tick();}, close:()=>w.close()};
}
function input(ui, selector, value) {const field=ui.$(selector);field.value=value;field.dispatchEvent(new ui.w.Event('input',{bubbles:true}));}
function submit(ui) {ui.$('#modal-form').dispatchEvent(new ui.w.Event('submit',{bubbles:true,cancelable:true}));}

test('cada página tem navegação real e somente seu conteúdo principal',async()=>{
  for(const [i,file] of files.entries()) {
    const ui=await open(file);
    try {
      assert.equal(ui.$$('h1').length,1);
      assert.deepEqual(ui.$$('nav a').map(a=>a.getAttribute('href')), files);
      assert.equal(ui.$('nav [aria-current="page"]').getAttribute('href'),file);
      assert.equal(!!ui.$('#clock'),i===0);
      assert.equal(!!ui.$('#sessions'),i===1);
      assert.equal(!!ui.$('#new-folder'),i===2);
      assert.equal(!!ui.$('#stats-dashboard'),i===3);
    }finally {ui.close();}
  }
});

test('inicial oferece início sem exibir encerrar; iniciar permite pausar e encerrar',async()=>{
  const ui=await open();try {
    assert.equal(ui.$('#finish-timer').hidden,true);
    assert.equal(ui.$('#toggle-timer').disabled,false);
    ui.$('#toggle-timer').click();ui.advance(6000);
    assert.equal(ui.$('#clock').textContent,'00:00:06');
    assert.equal(ui.$('#finish-timer').hidden,false);
    ui.$('#toggle-timer').click();ui.advance(8000);
    assert.equal(ui.$('#clock').textContent,'00:00:06');
    ui.$('#toggle-timer').click();ui.advance(4000);
    ui.$('#finish-timer').click();
    assert.equal(ui.state().active,null);assert.equal(ui.state().sessions.length,1);
    assert.equal(ui.state().sessions[0].duration,10000);
    assert.equal(ui.$('#finish-timer').hidden,true);
  }finally{ui.close();}
});

test('sessão sobrevive à troca de página e mostra indicador nas páginas secundárias',async()=>{
  const state=base();state.active={folderId:'math',description:'Álgebra',startedAt:new Date(Date.now()-9000).toISOString(),accumulated:3000,runningSince:Date.now()-5000};
  for(const file of files){const ui=await open(file,state);try {
    assert.ok(ui.state().active);
    assert.equal(ui.$('#active-session').hidden,file==='index.html');
    assert.ok(ui.$('#mini-clock').textContent>='00:00:08');
    if(file==='index.html'){assert.equal(ui.$('#description').value,'Álgebra');assert.equal(ui.$('#timer-folder').disabled,true);}
  }finally{ui.close();}}
});

test('rascunho do assunto e tema são preservados ao navegar',async()=>{
  const ui=await open();let saved;
  try {input(ui,'#description','Integrais');ui.$('#theme').click();saved=ui.state();assert.equal(saved.theme,'dark');assert.equal(saved.draft,'Integrais');}finally{ui.close();}
  const next=await open('index.html',saved);try {assert.equal(next.$('#description').value,'Integrais');assert.equal(next.$('#subject-details').open,true);assert.equal(next.w.document.body.dataset.theme,'dark');}finally{next.close();}
});

test('histórico edita sessão existente e estatísticas refletem o novo tempo',async()=>{
  const state=base();state.sessions=[{id:'one',folderId:'math',description:'Teste',duration:60000,startedAt:new Date(Date.now()-3600000).toISOString()}];
  const ui=await open('historico.html',state);let saved;
  try {
    assert.equal(ui.$$('#sessions tr').length,1);ui.$('[data-edit-session]').click();
    input(ui,'#session-duration','01:30:00');input(ui,'#session-description','Revisão');submit(ui);
    saved=ui.state();assert.equal(saved.sessions[0].duration,5400000);assert.equal(saved.sessions[0].description,'Revisão');assert.equal(ui.$('#modal').open,false);
  }finally{ui.close();}
  const stats=await open('estatisticas.html',saved);try {assert.equal(stats.$('#all-total').textContent,'1h 30min');assert.match(stats.$('#period-summary').textContent,/1h 30min/);}finally{stats.close();}
});

test('sem pastas desabilita início e oferece navegação para criar uma',async()=>{
  const state=base();state.folders=[];state.selected=null;
  const ui=await open('index.html',state);try {assert.equal(ui.$('#toggle-timer').disabled,true);assert.equal(ui.$('#create-first-folder').hidden,false);}finally{ui.close();}
  const folders=await open('pastas.html',state);try {
    assert.equal(folders.$('#empty-folders').hidden,false);folders.$('#new-folder').click();input(folders,'#folder-name','Física');submit(folders);
    assert.equal(folders.state().folders.length,1);assert.equal(folders.state().folders[0].name,'Física');assert.equal(folders.$('#empty-folders').hidden,true);
  }finally{folders.close();}
});

test('pasta da sessão ativa não pode ser excluída',async()=>{
  const state=base();state.active={folderId:'math',description:'',startedAt:new Date().toISOString(),accumulated:2000,runningSince:null};
  const ui=await open('pastas.html',state);try {
    ui.$('[data-edit-folder]').click();ui.$('#remove-folder').click();
    assert.match(ui.$('#form-error').textContent,/Encerre o estudo/);assert.equal(ui.state().folders.length,1);assert.ok(ui.state().active);
  }finally{ui.close();}
});

test('voltar pelo cache do navegador relê sessão atualizada em outra página',async()=>{
  const state=base();state.active={folderId:'math',description:'',startedAt:new Date().toISOString(),accumulated:2000,runningSince:null};
  const ui=await open('index.html',state);try {
    assert.equal(ui.$('#finish-timer').hidden,false);
    const updated=ui.state();updated.active=null;ui.w.localStorage.setItem(key,JSON.stringify(updated));
    ui.w.dispatchEvent(new ui.w.PageTransitionEvent('pageshow',{persisted:true}));
    assert.equal(ui.$('#finish-timer').hidden,true);assert.equal(ui.$('#clock').textContent,'00:00:00');
  }finally{ui.close();}
});

test('dados inválidos bloqueiam início e não são sobrescritos',async()=>{
  const raw='{invalid';const ui=await open('index.html',raw);try {
    assert.equal(ui.$('#toggle-timer').disabled,true);ui.$('#theme').click();assert.equal(ui.w.localStorage.getItem(key),raw);
  }finally{ui.close();}
});

test('nomes e assuntos salvos são tratados como texto, não HTML',async()=>{
  const state=base();state.folders[0].name='<img src=x onerror=alert(1)>';state.sessions=[{id:'one',folderId:'math',description:'<script>alert(2)</script>',duration:3000,startedAt:new Date().toISOString()}];
  for(const file of ['pastas.html','historico.html','estatisticas.html']) {const ui=await open(file,state);try {
    assert.equal(ui.$('main img'),null);assert.equal(ui.$('main script'),null);assert.ok(ui.$('main').textContent.includes('<img src=x onerror=alert(1)>'));
  }finally{ui.close();}}
});

test('voltar à página fecha editores vinculados ao estado antigo',async()=>{
  const ui=await open('pastas.html');try {
    ui.$('[data-edit-folder]').click();assert.equal(ui.$('#modal').open,true);
    ui.w.dispatchEvent(new ui.w.PageTransitionEvent('pageshow',{persisted:true}));
    assert.equal(ui.$('#modal').open,false);
    ui.$('[data-edit-folder]').click();input(ui,'#folder-name','Álgebra');submit(ui);
    assert.equal(ui.state().folders[0].name,'Álgebra');
  }finally{ui.close();}
});

test('abas Sessões e Matérias, frase e vocabulário de matéria',async()=>{
  const ui=await open();try {
    assert.deepEqual(ui.$$('nav a').map(a=>a.querySelector('span:last-child').textContent),['Cronômetro','Sessões','Matérias','Estatísticas']);
    assert.equal(ui.$('.timer-intro p').textContent,'Com foco e determinação, não há objetivo que não possa ser alcançado.');
    assert.equal(ui.$('label[for="timer-folder"]').textContent,'Matéria');
  }finally{ui.close();}
  const history=await open('historico.html');try {
    assert.equal(history.$('#history-filter option').textContent,'Todas as matérias');
    assert.match(history.$('h1').textContent,/Suas sessões/);
  }finally{history.close();}
  const folders=await open('pastas.html');try {
    assert.match(folders.$('h1').textContent,/Suas matérias/);assert.match(folders.$('#new-folder').textContent,/Nova matéria/);
    assert.doesNotMatch(folders.$('main').textContent,/[Ss]ess(ão|ões)/);
  }finally{folders.close();}
});

test('cabeçalhos e explicação das estatísticas usam matéria e o dia escolhido',async()=>{
  for(const file of ['historico.html','estatisticas.html']){const ui=await open(file);try {
    assert.doesNotMatch(ui.$$('main th').map(th=>th.textContent).join(' '),/SESSÃO/i);
    if(file==='estatisticas.html')assert.doesNotMatch(ui.$('main').textContent,/pertence à sua data de início/);
  }finally{ui.close();}}
});

test('estatísticas mostram a data real de início de um estudo guardado no dia seguinte',async()=>{
  const start=new Date(Date.now());start.setDate(start.getDate()-1);start.setHours(23,0,0,0);
  const state=base();state.sessions=[{id:'one',folderId:'math',description:'Noite',duration:2*3600000,startedAt:start.toISOString(),day:dayKeyOf(new Date(Date.now()))}];
  const ui=await open('estatisticas.html',state);try {
    const row=ui.$('#stats-records tr').textContent;
    assert.ok(row.includes(start.toLocaleDateString('pt-BR',{day:'numeric',month:'short',year:'numeric'})),row);
  }finally{ui.close();}
});

test('edição não oferece guardar em um dia futuro',async()=>{
  const state=base();state.sessions=[{id:'one',folderId:'math',description:'',duration:60000,startedAt:new Date(Date.now()-3600000).toISOString()}];
  const ui=await open('historico.html',state);try {
    ui.$('[data-edit-session]').click();input(ui,'#session-duration','48:00:00');
    assert.equal(ui.$$('input[name="record-day"]').length,0);
  }finally{ui.close();}
});

function withTrash(){const state=base();const at=Date.now()-86400000;state.trash=[
  {id:'t1',kind:'record',deletedAt:at,folder:state.folders[0],sessions:[{id:'r1',folderId:'math',description:'Álgebra',duration:60000,startedAt:new Date(at).toISOString()}]},
  {id:'t2',kind:'record',deletedAt:at,folder:state.folders[0],sessions:[{id:'r2',folderId:'math',description:'Funções',duration:60000,startedAt:new Date(at).toISOString()}]}];return state;}

test('lixeira abre em modal com restaurar e excluir para sempre',async()=>{
  const ui=await open('historico.html',withTrash());try {
    assert.equal(ui.$('#trash-dialog').open,false);
    ui.$('#toggle-trash').click();
    assert.equal(ui.$('#trash-dialog').open,true);assert.equal(ui.$('#toggle-trash').getAttribute('aria-expanded'),'true');
    assert.equal(ui.$$('#trash-list [data-restore]').length,2);assert.equal(ui.$$('#trash-list [data-purge]').length,2);
    assert.match(ui.$('#trash-dialog').textContent,/O que você exclui fica aqui por 15 dias/);
    ui.$('[data-purge="t1"]').click();
    assert.equal(ui.$('#modal').open,true);assert.equal(ui.$('#save-modal').textContent,'Excluir para sempre');
    submit(ui);
    assert.deepEqual(ui.state().trash.map(t=>t.id),['t2']);assert.equal(ui.state().sessions.length,0);
    assert.equal(ui.$('#trash-dialog').open,true);assert.equal(ui.$$('#trash-list [data-purge]').length,1);
    ui.$('[data-restore="t2"]').click();
    assert.equal(ui.state().trash.length,0);assert.equal(ui.state().sessions.length,1);
    assert.equal(ui.$('#empty-trash').hidden,false);
    ui.$('#close-trash').click();
    assert.equal(ui.$('#trash-dialog').open,false);assert.equal(ui.$('#toggle-trash').getAttribute('aria-expanded'),'false');
    assert.equal(ui.w.document.activeElement,ui.$('#toggle-trash'));
  }finally{ui.close();}
});

test('cancelar exclusão definitiva mantém o item',async()=>{
  const ui=await open('historico.html',withTrash());try {
    ui.$('#toggle-trash').click();ui.$('[data-purge="t1"]').click();ui.$('#cancel-modal').click();
    assert.equal(ui.state().trash?.length ?? 2,2);assert.equal(ui.$('#trash-dialog').open,true);
  }finally{ui.close();}
});

const dayKeyOf=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
function overnight(daysBack=1){const start=new Date(Date.now());start.setDate(start.getDate()-daysBack);start.setHours(23,0,0,0);const state=base();state.active={folderId:'math',description:'',startedAt:start.toISOString(),accumulated:Date.now()-start.getTime(),runningSince:null};return {state,start};}

test('encerrar após virar o dia pergunta o dia e grava a escolha',async()=>{
  for(const pickEnd of [true,false]){
    const {state,start}=overnight();const ui=await open('index.html',state);try {
      ui.$('#finish-timer').click();
      assert.equal(ui.$('#modal').open,true);
      const radios=ui.$$('input[name="record-day"]');assert.equal(radios.length,2);assert.equal(radios[0].checked,true);
      assert.equal(radios[0].value,dayKeyOf(start));assert.equal(radios[1].value,dayKeyOf(new Date(Date.now())));
      if(pickEnd)radios[1].checked=true;
      submit(ui);
      const saved=ui.state();assert.equal(saved.active,null);assert.equal(saved.sessions.length,1);
      assert.equal(saved.sessions[0].day,pickEnd?dayKeyOf(new Date(Date.now())):undefined);
    }finally{ui.close();}
  }
});

test('cancelar a escolha do dia mantém o cronômetro',async()=>{
  const {state}=overnight();const ui=await open('index.html',state);try {
    ui.$('#finish-timer').click();ui.$('#cancel-modal').click();
    assert.ok(ui.state().active);assert.equal(ui.state().sessions.length,0);
  }finally{ui.close();}
});

test('estudo que atravessa duas meias-noites oferece só início e término',async()=>{
  const {state}=overnight(2);const ui=await open('index.html',state);try {
    ui.$('#finish-timer').click();assert.equal(ui.$$('input[name="record-day"]').length,2);
  }finally{ui.close();}
});

test('editar registro mostra escolha do dia e remove day quando não vira mais o dia',async()=>{
  const start=new Date(Date.now());start.setDate(start.getDate()-1);start.setHours(23,0,0,0);
  const end=new Date(start.getTime()+2*3600000);
  const state=base();state.sessions=[{id:'one',folderId:'math',description:'',duration:2*3600000,startedAt:start.toISOString(),day:dayKeyOf(end)}];
  const ui=await open('historico.html',state);try {
    ui.$('[data-edit-session]').click();
    const radios=ui.$$('input[name="record-day"]');assert.equal(radios.length,2);assert.equal(radios[1].checked,true);
    input(ui,'#session-duration','00:30:00');
    assert.equal(ui.$$('input[name="record-day"]').length,0);
    submit(ui);assert.equal(ui.state().sessions[0].day,undefined);assert.equal(ui.state().sessions[0].duration,1800000);
  }finally{ui.close();}
});
