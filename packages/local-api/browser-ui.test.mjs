import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const MATCH='123e4567-e89b-42d3-a456-426614174000';
let serial=0;
async function withBrowser(run,{owner='alice'}={}) {
  const originals={document:globalThis.document,window:globalThis.window,fetch:globalThis.fetch,
    EventSource:globalThis.EventSource,setInterval:globalThis.setInterval,
    clearInterval:globalThis.clearInterval};
  const elements=new Map(),handlers=new Map(),requests=[],feeds=[];
  const intervals=new Map();let timerId=0;
  const setInterval=(cb,ms)=>{const id=++timerId;intervals.set(id,{cb,ms});return id;};
  const clearInterval=id=>intervals.delete(id);
  function element(id) {
    if(!elements.has(id))elements.set(id,{value:'',textContent:'',hidden:false,disabled:false,open:false,children:[],handlers:new Map(),attributes:{},
      setAttribute(name,value){this.attributes[name]=value;},
      get options(){return this.children},
      get selectedOptions(){return this.children.filter(option=>option.selected)},
      addEventListener(event,fn){this.handlers.set(event,fn)},
      replaceChildren(){this.children=[];this.value=''},
      appendChild(option){this.children.push(option);if(this.children.length===1)this.value=option.value},
      async dispatch(event){return await this.handlers.get(event)?.({preventDefault(){}})}});
    return elements.get(id);
  }
  const document={hidden:false,getElementById:element,createElement:()=>({value:'',textContent:'',children:[],appendChild(child){this.children.push(child);},attributes:{},handlers:new Map(),
    setAttribute(name,value){this.attributes[name]=value;},addEventListener(name,fn){this.handlers.set(name,fn);},
    async dispatch(name){return this.handlers.get(name)?.();}}),
    addEventListener(name,fn){handlers.set(name,fn)},async dispatch(name){await handlers.get(name)?.()}};
  const window={addEventListener(name,fn){handlers.set(name,fn)},async dispatch(name){await handlers.get(name)?.()}};
  const state={login:false,lobby:'INVITING',revision:0,deckPhase:null,
    lab:false,labRevision:0,labPhase:'AWAIT_CARD',labTurn:'A',
    labOrderedLeaderIds:[],labMovedLeaderIds:[],labLeaderAt:{col:2,row:7},
    labCombatClosed:false,labCombatPlan:null,labHistoryLimit:false,labDice:null,
    board:[{id:'synthetic-a',side:'A',col:2,row:4},
      {id:'synthetic-a2',side:'A',col:3,row:4},
      {id:'synthetic-b',side:'B',col:10,row:4}]};
  class FakeEventSource {
    constructor(url){this.url=url;this.events=new Map();this.closed=false;feeds.push(this)}
    addEventListener(name,fn){this.events.set(name,fn)}
    emit(revision){this.events.get('revision')?.({data:JSON.stringify(revision)})}
    close(){this.closed=true}
  }
  const fetch=async(path,options={})=>{
    requests.push({path,method:options.method??'GET',body:options.body});
    let response={code:'NOT_FOUND'},status=404;
    if(path==='/api/session' && options.method==='POST'){state.login=true;response={ok:true};status=200;}
    else if(path==='/api/session' && options.method==='DELETE'){state.login=false;response={ok:true};status=200;}
    else if(path==='/api/session' && state.login){response={authenticated:true,handle:owner};status=200;}
    else if(path==='/api/matches' && options.method==='POST'){response={matchId:MATCH};status=201;}
    else if(state.login && state.listPages?.has(path)){response=state.listPages.get(path);status=200;}
    else if(path==='/api/matches' && state.login){response={ok:true,handle:state.listHandle??owner,more:false,matches:[{matchId:MATCH,side:'A',opponent:'bob',status:'READY'}]};status=200;}
    else if(path===`/api/matches/${MATCH}` && state.login && state.lab){
      response={code:'SECTION_LAB_INTERNAL_ONLY'};status=409;
    }
    else if(path===`/api/matches/${MATCH}/ancients-lab/initialize` &&
      state.login && options.method==='POST'){
      if(state.lab){status=409;response={code:'SECTION_LAB_NOT_AVAILABLE'}}
      else{state.lab=true;status=201;response={code:'SECTION_LAB_INITIALIZED'}}
    }
    else if(path===`/api/matches/${MATCH}/ancients-lab/history?before=3` && state.login && state.lab){
      response={matchId:MATCH,publicHistory:state.olderHistory};status=200;
    }
    else if(path===`/api/matches/${MATCH}/ancients-lab` && state.login && state.lab){
      const own=state.labHand??[{instanceId:'card_left_A',definitionId:'ORDER_2_LEFT'}];
      response={matchId:MATCH,status:'READY',
        players:[{side:'A',handle:owner},{side:'B',handle:'bob'}],
        state:{matchId:MATCH,status:'LAB_ONLY',you:'A',turn:state.labTurn,
          revision:state.labRevision,phase:state.labPhase,yourHand:own,
          opponentCardCount:2,...(state.labPreviousCard?{previousCardEffect:state.labPreviousCard}:{}),board:[
            {id:'unitA',side:'A',col:2,row:7,unitType:'LIGHT_INFANTRY'},
            {id:'unitB',side:'B',col:10,row:1,unitType:state.labSacred?'HEAVY_INFANTRY':'MEDIUM_CAVALRY',sacredBand:state.labSacred}
          ],movedUnitIds:[],orderedUnitIds:state.labPhase==='LAB_RESOLUTION_PENDING'?['unitA']:[],
          leaders:[{id:'leaderA',side:'A',...state.labLeaderAt}],
          orderedLeaderIds:state.labPhase==='LAB_RESOLUTION_PENDING'?
            state.labOrderedLeaderIds:[],
          movedLeaderIds:[...state.labMovedLeaderIds],
          unitsLockedByLeader:[],terrain:[],
          ...(state.labPhase==='ASSIGN_ORDERS'&&state.labTurn==='A'?{selectionCard:state.labSelection??{family:'ORDINARY_SECTION',section:'LEFT',maximumOrders:2,unitIds:['unitA'],leaderIds:['leaderA']}}:{}),
          ...(state.labHistoryLimit?{historyLimitReached:true}:{}),
          ...(state.labDice?{diceLab:state.labDice}:{}),
          ...(state.labPublicHistory?{publicHistory:state.labPublicHistory}:{}),
          ...(state.moveReview?{moveReview:state.moveReview}:{}),
          ...(state.labPhaseActions?{phaseActions:state.labPhaseActions}:{}),
          ...(state.labCombatActions?{combatActions:state.labCombatActions}:{}),
          ...(state.labScenario?{scenario:state.labScenario}:{}),
          ...(state.labObjectives?{victoryObjectives:state.labObjectives}:{}),
          ...(state.labUnitExit?{scenarioUnitExit:state.labUnitExit}:{}),
          ...(state.labLeaderLoss?{scenarioLeaderLoss:state.labLeaderLoss}:{}),
          scenarioReserveStatus:state.labReserveStatus,
          ...(state.labHandGrowth?{scenarioHandGrowth:state.labHandGrowth}:{}),
          combatLab:{movementClosed:state.labCombatClosed,plan:state.labCombatPlan,
            candidates:state.labCombatClosed&&!state.labCombatPlan&&state.labTurn==='A'
              ?[{attackerId:'unitA',targetId:'unitB',diceCount:2}]:[]}}};
      status=200;
    }
    else if(path===`/api/matches/${MATCH}/ancients-lab/commands` && state.login){
      if(!state.lab){status=409;response={code:'SECTION_LAB_NOT_INITIALIZED'}}
      else{
        const command=JSON.parse(options.body);
        if(command.expectedRevision!==state.labRevision){status=409;response={code:'STALE_REVISION'}}
        else{
          const phases={PLAY_SECTION_CARD:'ASSIGN_ORDERS',
            ASSIGN_SECTION_ORDERS:'LAB_RESOLUTION_PENDING',ASSIGN_SECTION_RALLY_LAB:'LAB_RESOLUTION_PENDING',
            END_EXPERIMENTAL_TURN:'AWAIT_CARD',
            MOVE_SECTION_LEADER_PATH_V1:'LAB_RESOLUTION_PENDING',
            FINISH_SECTION_MOVEMENT_LAB:'LAB_RESOLUTION_PENDING',
            PREPARE_SECTION_RANGED_LAB:'LAB_RESOLUTION_PENDING',
            CHOOSE_SECTION_RAMPAGE_TARGET_LAB:'LAB_RESOLUTION_PENDING',
            CANCEL_SECTION_RANGED_LAB:'LAB_RESOLUTION_PENDING'};
          if(!Object.hasOwn(phases,command.type)){status=400;response={code:'INVALID_SECTION_LAB_COMMAND'}}
          else{
            state.labPhase=phases[command.type];state.labRevision++;
            if(command.type==='ASSIGN_SECTION_ORDERS')
              state.labOrderedLeaderIds=[...command.leaderIds];
            if(command.type==='MOVE_SECTION_LEADER_PATH_V1'){
              state.labLeaderAt={...command.path.at(-1)};
              state.labMovedLeaderIds.push(command.leaderId);
            }
            if(command.type==='FINISH_SECTION_MOVEMENT_LAB')state.labCombatClosed=true;
            if(command.type==='PREPARE_SECTION_RANGED_LAB')state.labCombatPlan={
              attackerId:command.attackerId,targetId:command.targetId,
              movedSteps:0,distance:2,baseDice:2,diceCount:2};
            if(command.type==='CANCEL_SECTION_RANGED_LAB')state.labCombatPlan=null;
            if(command.type==='CHOOSE_SECTION_RAMPAGE_TARGET_LAB'){
              state.labDice.rampage.selectedTarget=command.unitId;state.labDice.rampage.canChooseTarget=false;
              state.labDice.rampage.canRoll=state.labDice.rampage.remaining.find(u=>u.unitId===command.unitId).rollBy==='A';
            }
            if(command.type==='END_EXPERIMENTAL_TURN'){
              state.labTurn='B';state.labCombatClosed=false;state.labCombatPlan=null;
            }
            status=200;response={code:'SECTION_LAB_APPLIED'};
          }
        }
      }
    }
    else if(path===`/api/matches/${MATCH}` && state.login){response={matchId:MATCH,status:state.lobby,players:state.lobby==='READY'?[{side:'A',handle:owner},{side:'B',handle:owner==='alice'?'bob':'alice'}]:[{side:'A',handle:owner}],
      ...(state.lobby==='READY'?{...(state.scenarios?{ancientsScenarios:state.scenarios}:{}),state:{matchId:MATCH,you:'A',turn:state.revision?'B':'A',revision:state.revision,yourHand:['A_CARD'],opponentCardCount:3,board:state.board,
        ...(state.deckPhase?{phase:state.deckPhase,actingSide:'A',
          pendingDecision:null,movedUnitIds:[],drawPileCount:10,
          discardPile:[],cardInPlay:null}:{})}}:{})};status=200;}
    else if(path===`/api/matches/${MATCH}/commands` && state.login){state.revision++;response={code:'APPLIED'};status=200;}
    if(state.guest&&response.state){
      response.players=[{side:'A',handle:'alice'},{side:'B',handle:owner}];
      response.state.you='B';
    }
    return {ok:status<400,status,json:async()=>response};
  };
  Object.assign(globalThis,{document,window,fetch,EventSource:FakeEventSource,
    setInterval,clearInterval});
  element('handle').value=owner;element('password').value='test-only';
  try {
    await import(`./browser-ui.mjs?mock=${++serial}`);
    return await run({element,document,window,feeds,requests,state,
      timerCount:()=>intervals.size,
      pulseLobby:async()=>{
        const running=[...intervals.values()];
        for(const timer of running)await timer.cb();
      }});
  } finally {
    intervals.clear();
    Object.assign(globalThis,originals);
  }
}

async function nextTurn() {await new Promise(resolve=>setImmediate(resolve));}

test('browser UI: browse saved-match pages and clear navigation on logout',()=>withBrowser(async ctx=>{
  await ctx.element('login-form').dispatch('submit');
  const matches=Array.from({length:100},(_,i)=>({
    matchId:'123e4567-e89b-42d3-a456-'+String(i+1).padStart(12,'0'),
    side:'A',opponent:null,status:'INVITING'}));
  const nextCursor=matches.at(-1).matchId;
  ctx.state.listPages=new Map([
    ['/api/matches',{ok:true,handle:'alice',more:true,nextCursor,matches}],
    ['/api/matches?before='+nextCursor,{ok:true,handle:'alice',more:false,
      matches:[{matchId:MATCH,side:'A',opponent:'bob',status:'READY'}]}]
  ]);
  await ctx.element('list-matches').dispatch('click');
  assert.equal(ctx.element('my-matches').children.length,101);
  assert.equal(ctx.element('next-my-matches').disabled,false);
  assert.equal(ctx.element('prev-my-matches').disabled,true);
  await ctx.element('next-my-matches').dispatch('click');
  assert.equal(ctx.element('my-matches').children[1].value,MATCH);
  assert.equal(ctx.element('next-my-matches').disabled,true);
  assert.equal(ctx.element('prev-my-matches').disabled,false);
  await ctx.element('prev-my-matches').dispatch('click');
  assert.equal(ctx.element('my-matches').children.length,101);
  await ctx.element('next-my-matches').dispatch('click');
  ctx.element('my-matches').value=MATCH;
  await ctx.element('my-matches').dispatch('change');
  await ctx.element('open-my-match').dispatch('click');
  assert.equal(ctx.element('match-id').value,MATCH);
  await ctx.element('logout').dispatch('click');
  assert.equal(ctx.element('prev-my-matches').disabled,true);
  assert.equal(ctx.element('next-my-matches').disabled,true);
  assert.equal(ctx.element('my-matches').children.length,1);
}));

test('browser UI: auto-refresca al recibir revisión SSE sin mostrar la mano contraria',()=>withBrowser(async ctx=>{
  await ctx.element('login-form').dispatch('submit');
  ctx.state.listHandle='another';
  await ctx.element('list-matches').dispatch('click');
  assert.equal(ctx.element('my-matches').children.length,1);
  assert.equal(ctx.element('my-matches').disabled,true);
  ctx.state.listHandle=undefined;
  await ctx.element('list-matches').dispatch('click');
  assert.equal(ctx.element('my-matches').children[1].value,MATCH);
  ctx.element('my-matches').value=MATCH;
  await ctx.element('my-matches').dispatch('change');
  await ctx.element('open-my-match').dispatch('click');
  assert.equal(ctx.element('match-id').value,MATCH);
  assert.equal(ctx.feeds.length,1);
  assert.equal(ctx.feeds[0].url,`/api/matches/${MATCH}/updates`);
  assert.equal(ctx.element('state').textContent.includes('Esperando segundo'),true);
  ctx.state.lobby='READY';
  const reads=()=>ctx.requests.filter(r=>r.path===`/api/matches/${MATCH}`).length;
  const before=reads();
  ctx.feeds[0].emit({lobbyRevision:1,gameRevision:0});
  await nextTurn();
  assert.equal(reads(),before+1);
  assert.equal(ctx.element('state').textContent.includes('A_CARD'),true);
  assert.equal(ctx.element('state').textContent.includes('PRIVATE_B'),false);
  ctx.feeds[0].emit({lobbyRevision:1,gameRevision:0});
  await nextTurn();
  assert.equal(reads(),before+1); // avoid duplicate fetches for same revision
  ctx.state.revision=1;
  ctx.feeds[0].emit({lobbyRevision:1,gameRevision:1});
  await nextTurn();
  assert.equal(ctx.element('state').textContent.includes('"revision": 1'),true);
  await ctx.element('logout').dispatch('click');
  assert.equal(ctx.feeds[0].closed,true);
  assert.equal(ctx.element('my-matches').children.length,1);
  assert.equal(ctx.element('my-matches').disabled,true);
}));

test('browser UI: cambio de partida y pestaña oculta cierran o posponen avisos',()=>withBrowser(async ctx=>{
  await ctx.element('login-form').dispatch('submit');
  await ctx.element('create').dispatch('click');
  const feed=ctx.feeds[0];
  ctx.document.hidden=true;
  const before=ctx.requests.length;
  feed.emit({lobbyRevision:1,gameRevision:0});
  await nextTurn();
  assert.equal(ctx.requests.length,before); // defer while hidden
  ctx.document.hidden=false;
  await ctx.document.dispatch('visibilitychange');
  await nextTurn();
  assert.ok(ctx.requests.length>before);
  ctx.element('match-id').value='not-a-match';
  await ctx.element('match-id').dispatch('input');
  assert.equal(feed.closed,true);
  assert.equal(ctx.element('connection').textContent,'Avisos en tiempo real desconectados');
}));


test('late callbacks from a closed SSE feed cannot affect a new login to the same match',()=>withBrowser(async ctx=>{
  await ctx.element('login-form').dispatch('submit');
  await ctx.element('create').dispatch('click');
  const stale=ctx.feeds[0];
  await ctx.element('logout').dispatch('click');
  assert.equal(stale.closed,true);
  await ctx.element('login-form').dispatch('submit');
  await ctx.element('create').dispatch('click');
  const current=ctx.feeds.at(-1);
  assert.notEqual(stale,current);
  const reads=()=>ctx.requests.filter(x=>x.path===`/api/matches/${MATCH}`).length;
  const before=reads();
  stale.emit({lobbyRevision:77,gameRevision:77});
  await nextTurn();
  assert.equal(reads(),before);
  current.emit({lobbyRevision:1,gameRevision:0});
  await nextTurn();
  assert.equal(reads(),before+1);
}));

test('multiple SSE notices while hidden coalesce into one refreshed projection',()=>withBrowser(async ctx=>{
  await ctx.element('login-form').dispatch('submit');
  await ctx.element('create').dispatch('click');
  const feed=ctx.feeds[0];
  const reads=()=>ctx.requests.filter(x=>x.path===`/api/matches/${MATCH}`).length;
  const before=reads();
  ctx.document.hidden=true;
  await ctx.document.dispatch('visibilitychange');
  feed.emit({lobbyRevision:1,gameRevision:0});
  feed.emit({lobbyRevision:1,gameRevision:1});
  feed.emit({lobbyRevision:1,gameRevision:1});
  await nextTurn();
  assert.equal(reads(),before);
  ctx.document.hidden=false;
  await ctx.document.dispatch('visibilitychange');
  await nextTurn();
  assert.equal(reads(),before+1);
}));

test('visibility race: hiding during session revalidation must not resume queued SSE',()=>withBrowser(async ctx=>{
  await ctx.element('login-form').dispatch('submit');
  await ctx.element('create').dispatch('click');
  const feed=ctx.feeds[0];
  const reads=()=>ctx.requests.filter(x=>x.path===`/api/matches/${MATCH}`).length;
  ctx.document.hidden=true;
  await ctx.document.dispatch('visibilitychange');
  feed.emit({lobbyRevision:1,gameRevision:0});
  await nextTurn();
  const before=reads();
  const originalFetch=globalThis.fetch;
  let release=null;
  globalThis.fetch=(path,options)=>path==='/api/session' && options?.method==='GET'
    ? new Promise(resolve=>{release=()=>originalFetch(path,options).then(resolve);})
    : originalFetch(path,options);
  try {
    ctx.document.hidden=false;
    const pendingVisible=ctx.document.dispatch('visibilitychange');
    await nextTurn();
    assert.equal(typeof release,'function','the visible handler must be awaiting session');
    ctx.document.hidden=true;
    await ctx.document.dispatch('visibilitychange');
    const finishSession=release;release=null;finishSession();
    await pendingVisible;
    await nextTurn();
    assert.equal(reads(),before,'a stale visibility event must not start a private GET in a hidden tab');
  } finally {
    globalThis.fetch=originalFetch;
    release?.();
  }
  ctx.document.hidden=false;
  await ctx.document.dispatch('visibilitychange');
  await nextTurn();
  assert.equal(reads(),before+1,'the queued notice resumes only after a fresh visible session check');
}));


test('stage panels collapse unused login/lobby/board and preserve manual folding on refresh',()=>withBrowser(async ctx=>{
  assert.equal(ctx.element('login-details').open,true);
  assert.equal(ctx.element('match-details').open,false);
  assert.equal(ctx.element('movement-details').open,false);
  await ctx.element('login-form').dispatch('submit');
  assert.equal(ctx.element('login-details').open,false);
  assert.equal(ctx.element('login-form').hidden,true);
  assert.equal(ctx.element('logout').disabled,false);
  assert.equal(ctx.element('match-details').open,true);
  assert.equal(ctx.element('invite-details').open,true);
  await ctx.element('create').dispatch('click');
  assert.equal(ctx.element('movement-details').open,false);
  ctx.state.lobby='READY';
  await ctx.element('refresh').dispatch('click');
  assert.equal(ctx.element('match-details').open,false);
  assert.equal(ctx.element('state-details').open,true);
  assert.equal(ctx.element('deck-details').open,true);
  ctx.state.deckPhase='ASSIGN_ORDERS';
  await ctx.element('refresh').dispatch('click');
  assert.equal(ctx.element('movement-details').open,true);
  ctx.element('movement-details').open=false;
  await ctx.element('refresh').dispatch('click');
  assert.equal(ctx.element('movement-details').open,false,'preserve user collapse during same phase');
  await ctx.element('logout').dispatch('click');
  assert.equal(ctx.element('login-form').hidden,false);
  assert.equal(ctx.element('login-details').open,true);
  assert.equal(ctx.element('deck-details').open,false);
  assert.equal(ctx.element('movement-details').open,false);
}));

test('unit selectors offer current own units, enemy targets and submit selected IDs only',()=>withBrowser(async ctx=>{
  await ctx.element('login-form').dispatch('submit');
  await ctx.element('create').dispatch('click');
  ctx.state.lobby='READY';
  ctx.state.deckPhase='ASSIGN_ORDERS';
  await ctx.element('refresh').dispatch('click');
  const values=id=>ctx.element(id).children.map(option=>option.value).filter(Boolean);
  assert.deepEqual(values('deck-units'),['synthetic-a','synthetic-a2']);
  assert.deepEqual(values('deck-move-unit'),['synthetic-a','synthetic-a2']);
  assert.deepEqual(values('deck-target'),['synthetic-b']);
  assert.equal(ctx.element('deck-move-unit').value,'','no implicit own unit selected');
  const select=ctx.element('deck-units');
  assert.equal(ctx.element('deck-orders').disabled,true);
  select.value='synthetic-a';
  await select.dispatch('change');
  assert.equal(ctx.element('deck-unit-add').disabled,false);
  await ctx.element('deck-unit-add').dispatch('click');
  select.value='synthetic-a2';
  await select.dispatch('change');
  await ctx.element('deck-unit-add').dispatch('click');
  assert.equal(ctx.element('deck-orders').disabled,false);
  assert.match(ctx.element('deck-unit-selected').textContent,/synthetic-a2/);
  await ctx.element('deck-orders').dispatch('click');
  const request=ctx.requests.find(entry=>entry.path===`/api/matches/${MATCH}/commands`);
  const payload=JSON.parse(request.body);
  assert.equal(payload.type,'assign_synthetic_orders');
  assert.deepEqual(payload.unitIds,['synthetic-a','synthetic-a2']);
  assert.equal(payload.unitIds.includes('synthetic-b'),false);
}));


test('browser markup: every phase has native details and all unit fields are selectors',()=>{
  const html=readFileSync(new URL('./browser-ui.html',import.meta.url),'utf8');
  for(const id of [
    'login-details','match-details','invite-details','state-details',
    'deck-details','movement-details','ancients-details','ancients-scenario-conditions','ancients-history'
  ]) assert.match(html,new RegExp(`<details id="${id}"`));
  for(const id of ['deck-units','deck-move-unit','deck-target'])
    assert.match(html,new RegExp(`<select id="${id}"`));
  assert.match(html,/<button id="deck-unit-add"/);
  assert.match(html,/<button id="deck-unit-clear"/);
  assert.doesNotMatch(html,/<input id="deck-units"/);
  assert.equal((html.match(/<details\b/g)||[]).length,9);
  assert.equal((html.match(/<\/details>/g)||[]).length,9);
  assert.equal((html.match(/class="panel-stack"/g)||[]).length,2,
    'two independent vertical columns collapse without shared grid row height');
  assert.match(html,/\.panel-stack\{display:flex;flex-direction:column/);
  assert.match(html,/main\{display:grid;grid-template-columns:minmax\(260px,340px\) minmax\(0,1fr\)/);
  assert.match(html,/aspect-ratio:510 \/ 430/);
  assert.match(html,/viewBox="0 0 510 430"/);
  for(const mode of ["overview","detail","large"])assert.match(html,new RegExp(`id="ancients-board-${mode}"`));
  assert.match(html,/ancients-board-viewport[^>]*tabindex="0"/);
});


test('bob owner: missed SSE join still refreshes ready lobby through authorized recovery',()=>withBrowser(async ctx=>{
  await ctx.element('login-form').dispatch('submit');
  await ctx.element('create').dispatch('click');
  assert.equal(ctx.element('lobby').textContent.includes('INVITING'),true);
  assert.equal(ctx.timerCount(),1);
  const feed=ctx.feeds.at(-1);
  ctx.state.lobby='READY'; // Alice accepted, but SSE notice is deliberately dropped
  assert.equal(ctx.element('state').textContent.includes('A_CARD'),false);
  const readsBefore=ctx.requests.filter(x=>x.path===`/api/matches/${MATCH}`).length;
  await ctx.pulseLobby();
  assert.ok(ctx.requests.filter(x=>x.path===`/api/matches/${MATCH}`).length>readsBefore);
  assert.equal(ctx.element('state').textContent.includes('A_CARD'),true);
  assert.equal(ctx.element('lobby').textContent.includes('READY'),true);
  assert.equal(ctx.timerCount(),0,'recovery stops when match becomes ready');
  assert.equal(feed.closed,false,'successful fallback must preserve SSE subscription');
  assert.equal(ctx.element('state').textContent.includes('PRIVATE_B'),false);
  await ctx.element('logout').dispatch('click');
  assert.equal(ctx.timerCount(),0);
},{owner:'bob'}));

test('waiting lobby recovery is hidden-tab safe and terminates on logout',()=>withBrowser(async ctx=>{
  await ctx.element('login-form').dispatch('submit');
  await ctx.element('create').dispatch('click');
  assert.equal(ctx.timerCount(),1);
  const before=ctx.requests.length;
  ctx.document.hidden=true;
  await ctx.pulseLobby();
  assert.equal(ctx.requests.length,before,'hidden tab cannot request private match state');
  ctx.document.hidden=false;
  ctx.state.lobby='READY';
  await ctx.document.dispatch('visibilitychange');
  assert.equal(ctx.element('lobby').textContent.includes('READY'),true);
  assert.equal(ctx.timerCount(),0);
  await ctx.element('logout').dispatch('click');
  assert.equal(ctx.timerCount(),0);
},{owner:'bob'}));


test('changing the selected lobby cancels the old recovery timer before a new match',()=>withBrowser(async ctx=>{
  await ctx.element('login-form').dispatch('submit');
  await ctx.element('create').dispatch('click');
  assert.equal(ctx.timerCount(),1);
  const previousFeed=ctx.feeds.at(-1);
  ctx.element('match-id').value='not-a-match';
  await ctx.element('match-id').dispatch('input');
  assert.equal(previousFeed.closed,true);
  assert.equal(ctx.timerCount(),0,'old match poll must be canceled');
  const before=ctx.requests.length;
  await ctx.pulseLobby();
  assert.equal(ctx.requests.length,before,'old timer cannot revive a stale match');
  await ctx.element('create').dispatch('click');
  assert.equal(ctx.timerCount(),1,'fresh selected lobby receives a new recovery timer');
  await ctx.element('logout').dispatch('click');
  assert.equal(ctx.timerCount(),0);
},{owner:'bob'}));

test('browser: explicit loopback Ancients mode uses distinct authenticated routes',()=>withBrowser(async(ctx)=>{
 await ctx.element('login-form').dispatch('submit');
 await ctx.element('create').dispatch('click');
 ctx.state.lobby='READY';
 await ctx.element('refresh').dispatch('click');
 assert.equal(ctx.element('ancients-start').disabled,false);
 ctx.state.scenarios=[{id:'demo-v1',title:'Demo'},{id:'open-field-v1',title:'Campo abierto',
   preview:{startingSide:'B',handSizes:{A:4,B:5},victoryTargets:{A:5,B:6},objectiveCount:2,features:['reserve']}}];
 await ctx.element('refresh').dispatch('click');
 assert.deepEqual(ctx.element('ancients-scenario').children.map(o=>o.value),['demo-v1','open-field-v1']);
 const preview=ctx.element('ancients-preview');
 assert.equal(preview.hidden,true);
 ctx.element('ancients-scenario').value='open-field-v1';
 await ctx.element('ancients-scenario').dispatch('change');
 assert.equal(preview.hidden,false);
 assert.match(preview.textContent,/Empieza Bando B.*4 cartas.*5 medallas.*5 cartas.*6 medallas.*territoriales \(2\).*reservas/);
 assert.equal(ctx.element('deck-initialize').disabled,false);
 await ctx.element('ancients-start').dispatch('click');
 assert.equal(ctx.state.lab,true);
 assert.equal(preview.textContent,'');
 assert.equal(ctx.element('deck-panel').hidden,true);
 assert.equal(ctx.element('deck-initialize').disabled,true);
 assert.equal(ctx.element('turn').disabled,true);
 assert.equal(ctx.element('ancients-controls').hidden,false);
 const viewport=ctx.element('ancients-board-viewport'),requestsBeforeScale=ctx.requests.length;
 assert.equal(viewport.className,'ancients-board-detail');
 await ctx.element('ancients-board-large').dispatch('click');
 assert.equal(viewport.className,'ancients-board-large');
 assert.equal(ctx.element('ancients-board-large').attributes['aria-pressed'],'true');
 assert.equal(ctx.element('ancients-board-detail').attributes['aria-pressed'],'false');
 assert.equal(ctx.requests.length,requestsBeforeScale);
 viewport.scrollLeft=160;
 await ctx.element('ancients-board-overview').dispatch('click');
 assert.equal(viewport.scrollLeft,0);
 assert.equal(viewport.className,'ancients-board-overview');
 await ctx.element('ancients-board-large').dispatch('click');
 await ctx.element('ancients-refresh').dispatch('click');
 assert.equal(viewport.className,'ancients-board-large');
 assert.equal(ctx.feeds[0].closed,true);
 assert.equal(ctx.feeds[1].closed,false);
 assert.equal(ctx.feeds[1].url,`/api/matches/${MATCH}/ancients-lab/updates`);
 assert.equal(ctx.element('ancients-play').disabled,false);
 assert.equal(ctx.element('ancients-play').hidden,false);
 assert.equal(ctx.element('ancients-order-controls').hidden,true);
 assert.equal(ctx.element('ancients-route-controls').hidden,true);
 assert.match(ctx.element('ancients-status').textContent,/AWAIT_CARD/);
 assert.match(ctx.element('ancients-card').children[0].textContent,/2 unidades o líderes.*izquierda/);
 assert.match(ctx.element('ancients-card-hint').textContent,/sección indicada/);
 assert.equal(ctx.element('ancients-hand').children.length,1);
 assert.match(ctx.element('ancients-hand-count').textContent,/Tu mano: 1 · adversario: 2/);
 assert.equal(ctx.element('ancients-hand').children[0].attributes['aria-pressed'],'true');
 ctx.state.labHand=[{instanceId:'counter',definitionId:'COUNTER_ATTACK'},{instanceId:'card_left_A',definitionId:'ORDER_2_LEFT'}];
 await ctx.element('ancients-refresh').dispatch('click');
 assert.equal(ctx.element('ancients-card').children[0].disabled,true);
 assert.equal(ctx.element('ancients-hand').children[0].disabled,true);
 assert.equal(ctx.element('ancients-card').value,'card_left_A');
 ctx.element('ancients-card').value='counter';await ctx.element('ancients-card').dispatch('change');
 assert.equal(ctx.element('ancients-play').disabled,true);
 assert.match(ctx.element('ancients-card-hint').textContent,/No disponible/);
 ctx.state.labPreviousCard='ORDER_3_RIGHT';
 await ctx.element('ancients-refresh').dispatch('click');
 assert.equal(ctx.element('ancients-play').disabled,false);
 assert.match(ctx.element('ancients-card-hint').textContent,/3 unidades o líderes.*derecha/);
 const tiles=ctx.element('ancients-hand').children;
 assert.equal(tiles[0].disabled,false);
 assert.equal(tiles[0].attributes['aria-pressed'],'true');
 await tiles[1].dispatch('click');
 assert.equal(ctx.element('ancients-card').value,'card_left_A');
 assert.equal(tiles[1].attributes['aria-pressed'],'true');
 assert.equal(tiles[0].attributes['aria-pressed'],'false');
 await ctx.element('ancients-refresh').dispatch('click');
 assert.equal(ctx.element('ancients-hand').children[1],tiles[1]);
 const init=ctx.requests.find(r=>r.path===`/api/matches/${MATCH}/ancients-lab/initialize`);
 assert.equal(init.method,'POST');
 assert.deepEqual(JSON.parse(init.body),{scenarioId:'open-field-v1'});
 await ctx.element('ancients-play').dispatch('click');
 assert.equal(ctx.state.labPhase,'ASSIGN_ORDERS');
 assert.equal(ctx.element('ancients-order').disabled,false);
 assert.equal(ctx.element('ancients-order-controls').hidden,false);
 assert.equal(ctx.element('ancients-play').hidden,true);
 const option=ctx.element('ancients-units').children.find(x=>x.value==='unitA');
 option.selected=true;
 await ctx.element('ancients-units').dispatch('change');
 assert.match(ctx.element('ancients-order-hint').textContent,/1 \/ 2/);
 assert.equal(ctx.element('ancients-units').selectedOptions[0].value,'unitA');
 await ctx.element('ancients-order').dispatch('click');
 assert.equal(ctx.state.labPhase,'LAB_RESOLUTION_PENDING');
 assert.equal(ctx.element('ancients-end').disabled,false);
 assert.equal(ctx.element('ancients-order-controls').hidden,true);
 assert.equal(ctx.element('ancients-route-controls').hidden,false);
 assert.equal(ctx.element('ancients-activity-legend').hidden,false);
 assert.match(ctx.element('ancients-activity-summary').textContent,/Piezas ordenadas: 1.*Candidatas a mover: 1/);
 const labCommands=ctx.requests.filter(r=>r.path===
  `/api/matches/${MATCH}/ancients-lab/commands`);
 assert.deepEqual(labCommands.map(r=>JSON.parse(r.body).type),[
  'PLAY_SECTION_CARD','ASSIGN_SECTION_ORDERS'
 ]);
 for(const {body} of labCommands){
  const fields=JSON.parse(body);
  assert.equal('actor' in fields,false);
  assert.equal('scenario' in fields,false);
  assert.equal('trustedSetup' in fields,false);
  assert.match(fields.idempotencyKey,/^[a-f0-9]{32}$/);
 }
 assert.deepEqual(JSON.parse(labCommands[1].body).unitIds,['unitA']);
 await ctx.element('ancients-end').dispatch('click');
 assert.equal(ctx.state.labTurn,'B');
 assert.equal(ctx.element('ancients-play').disabled,true);
 assert.equal(ctx.element('ancients-activity-legend').hidden,true);
 assert.equal(ctx.element('ancients-activity-summary').textContent,'');
 assert.equal(ctx.requests.filter(r=>r.path===`/api/matches/${MATCH}`).length>2,true);
 assert.equal(ctx.requests.some(r=>r.path===`/api/matches/${MATCH}/ancients-lab`),true);
}));

test('browser: optional leader orders appear only in acting side and select an independent leader',()=>withBrowser(async(ctx)=>{
 await ctx.element('login-form').dispatch('submit');
 await ctx.element('create').dispatch('click');
 ctx.state.lobby='READY';
 await ctx.element('refresh').dispatch('click');
 await ctx.element('ancients-start').dispatch('click');
 await ctx.element('ancients-play').dispatch('click');
 const leaderOption=ctx.element('ancients-leader-orders').children.find(x=>x.value==='leaderA');
 assert.ok(leaderOption);
 leaderOption.selected=true;
 await ctx.element('ancients-order').dispatch('click');
 const order=ctx.requests.filter(r=>r.path===
  `/api/matches/${MATCH}/ancients-lab/commands`).at(-1);
 assert.deepEqual(JSON.parse(order.body).leaderIds,['leaderA']);
 assert.equal(ctx.element('ancients-select-leader').disabled,false);
 assert.equal(ctx.element('ancients-leader-choice').value,'leaderA');
 await ctx.element('ancients-select-leader').dispatch('click');
 assert.match(ctx.element('ancients-route-status').textContent,/Líder leaderA/);
 assert.equal(ctx.element('ancients-move').disabled,true);
 await ctx.element('ancients-clear-path').dispatch('click');
 assert.equal(ctx.requests.filter(r=>r.path.includes('/ancients-lab/commands')).length,2);
}));

test('browser: ranged plan uses server candidates, locks movement and displays derived dice',()=>withBrowser(async(ctx)=>{
 await ctx.element('login-form').dispatch('submit');
 await ctx.element('create').dispatch('click');
 ctx.state.lobby='READY';
 await ctx.element('refresh').dispatch('click');
 await ctx.element('ancients-start').dispatch('click');
 await ctx.element('ancients-play').dispatch('click');
 ctx.element('ancients-units').children.find(x=>x.value==='unitA').selected=true;
 await ctx.element('ancients-order').dispatch('click');
 assert.equal(ctx.element('ancients-finish-movement').disabled,false);
 // A leader surviving a marsh loss must be able to evade before movement closes.
 ctx.state.labDice={marshPending:{leaderId:'leaderA'},blocker:'LEADER_EVASION_PENDING',canEvadeLeader:true,
   leaderEvasionAvailable:true,leaderEvasionOptions:[{path:[{col:2,row:8}],exit:false,risks:[{step:1,terrain:'MARSH',diceCount:1}]}]};
 await ctx.element('ancients-refresh').dispatch('click');
 assert.equal(ctx.element('ancients-combat').hidden,false);
 assert.equal(ctx.element('ancients-dice-controls').hidden,false);
 assert.equal(ctx.element('ancients-roll-controls').hidden,true);
 assert.equal(ctx.element('ancients-route-controls').hidden,true);
 assert.equal(ctx.element('ancients-evasion-controls').hidden,false);
 assert.equal(ctx.element('ancients-evade-leader').disabled,false);
 assert.match(ctx.element('ancients-evasion-choice').children[0].textContent,/Marisma, paso 1 \(1 dado\)/);
 assert.equal(ctx.element('ancients-finish-movement').disabled,true);
 assert.equal(ctx.element('ancients-move').disabled,true);
 assert.equal(ctx.element('ancients-end').disabled,true);
 assert.match(ctx.element('ancients-next-action').textContent,/Tu acción.*marisma/);
 ctx.state.labDice=null;
 await ctx.element('ancients-refresh').dispatch('click');
 assert.equal(ctx.element('ancients-combat').hidden,true);
 await ctx.element('ancients-finish-movement').dispatch('click');
 assert.equal(ctx.element('ancients-combat').hidden,false);
 assert.equal(ctx.element('ancients-move').disabled,true);
 assert.match(ctx.element('ancients-ranged-choice').children[0].textContent,/unitA.*unitB.*2 dados/);
 assert.match(ctx.element('ancients-combat-board-hint').textContent,/Atacante unitA; objetivo unitB/);
 const beforeSelection=ctx.requests.filter(r=>r.path.endsWith('/ancients-lab/commands')).length;
 await ctx.element('ancients-ranged-choice').dispatch('change');
 assert.equal(ctx.requests.filter(r=>r.path.endsWith('/ancients-lab/commands')).length,beforeSelection);
 await ctx.element('ancients-prepare-ranged').dispatch('click');
 assert.match(ctx.element('ancients-combat-status').textContent,/2 dados/);
 assert.equal(ctx.element('ancients-end').disabled,true);
 const attack=JSON.parse(ctx.requests.filter(r=>r.path.endsWith('/ancients-lab/commands')).at(-1).body);
 assert.equal(attack.type,'PREPARE_SECTION_RANGED_LAB');
 assert.equal(attack.attackerId,'unitA');
 assert.equal(attack.targetId,'unitB');
 assert.equal(Object.hasOwn(attack,'diceCount'),false);
 const oldRoll={roll:{source:'DIGITAL',results:['LIGHT','FLAG']},review:'SERVER_GENERATED',
   interpretation:{hits:1,flagsPending:1,rerolls:['SWORDS']},loss:{remainingBlocks:3},
   outcome:'DIRECT_HITS_APPLIED',blocksApplied:1,blocksRemaining:3};
 ctx.state.labDice={last:oldRoll};
 ctx.state.labCombatActions={canRoll:false,canCancel:false};
 await ctx.element('ancients-refresh').dispatch('click');
 assert.equal(ctx.element('ancients-roll-controls').hidden,true);
 assert.equal(ctx.element('ancients-cancel-ranged').disabled,true);
 ctx.state.labCombatActions={canRoll:true,canCancel:true};
 await ctx.element('ancients-refresh').dispatch('click');
 assert.equal(ctx.element('ancients-roll-digital').disabled,false);
 assert.equal(ctx.element('ancients-cancel-ranged').disabled,false);
 delete ctx.state.labCombatActions;
 assert.match(ctx.element('ancients-dice-result-title').textContent,/Última tirada.*efectos aplicados.*ataque actual aún no tiene tirada/);
 assert.equal(ctx.element('ancients-dice-faces').children[0].attributes['aria-label'],'Ligera');
 assert.equal(ctx.element('ancients-dice-rerolls').children[0].attributes['aria-label'],'Espadas');
 ctx.state.labDice={last:oldRoll,pending:{...oldRoll,review:'AWAITING_OPPONENT',roll:{source:'PHYSICAL',results:['MEDIUM','LEADER']},interpretation:{hits:0,flagsPending:0}}};
 await ctx.element('ancients-refresh').dispatch('click');
 assert.match(ctx.element('ancients-dice-result-title').textContent,/pendiente de revisión.*no consolidados/);
 assert.equal(ctx.element('ancients-dice-faces').children[1].attributes['aria-label'],'Líder');
 assert.equal(ctx.element('ancients-dice-reroll-group').hidden,true);
 ctx.state.labDice=null;
 await ctx.element('ancients-refresh').dispatch('click');
 assert.equal(ctx.element('ancients-dice-results').hidden,true);
 await ctx.element('ancients-cancel-ranged').dispatch('click');
 assert.equal(ctx.element('ancients-end').disabled,false);
}));

test('browser: history limit and victory block commands, but keep the match readable',()=>withBrowser(async ctx=>{
 await ctx.element('login-form').dispatch('submit');
 await ctx.element('create').dispatch('click');
 ctx.state.lobby='READY';
 await ctx.element('refresh').dispatch('click');
 await ctx.element('ancients-start').dispatch('click');
 const sent=()=>ctx.requests.filter(r=>r.path.endsWith('/ancients-lab/commands')).length;
 ctx.state.labHistoryLimit=true;ctx.state.labRevision=256;
 await ctx.element('ancients-refresh').dispatch('click');
 assert.match(ctx.element('ancients-status').textContent,/Límite de comandos/);
 assert.equal(ctx.element('ancients-play').disabled,true);
 await ctx.element('ancients-play').dispatch('click');
 assert.equal(sent(),0);
 ctx.state.labHistoryLimit=false;
 ctx.state.labScenario={title:'Prueba final',factions:{A:'Sur',B:'Norte'}};
 ctx.state.labObjectives=[{side:'A',active:true,claimed:true,banners:1,cells:[{col:2,row:7}],mode:'CAPTURE',minUnits:1,occupied:0},
  {side:'B',active:false,claimed:false,banners:1,cells:[{col:3,row:4}],mode:'START_TURN_MAJORITY_CAPTURE',minUnits:2,occupied:2,opponentOccupied:1}];
 ctx.state.labLeaderLoss=[{leaderId:'leaderA',winner:'B',mode:'REMOVED'}];
 ctx.state.labHandGrowth=[{id:'growth',side:'A',trigger:'VICTORY_BANNERS',threshold:2,cards:1,granted:true},{id:'growth2',side:'B',trigger:'OWN_TURN_END',threshold:3,cards:2,granted:false,progress:1}];
 ctx.state.labSacred=true;
 ctx.state.labReserveStatus={side:'B',entered:false,firstTurnComplete:false};
 ctx.state.labUnitExit={rule:{side:'A',sectors:['CENTER'],banners:1},exited:['exitedA']};
 await ctx.element('ancients-refresh').dispatch('click');
 assert.equal(ctx.element('ancients-scenario-conditions').hidden,false);
 const conditions=()=>ctx.element('ancients-objectives').children.map(li=>li.textContent).join('\n');
 assert.match(conditions(),/Sur \(A\).*conquistado permanentemente/);
 assert.match(conditions(),/Norte \(B\).*pendiente del inicio del turno propio.*unidades propias: 2; rivales: 1/);
 assert.match(conditions(),/Victoria especial de Norte \(B\): líder leaderA eliminado o fuera del tablero/);
 assert.match(conditions(),/salida de unidades.*unidades salidas: 1; med. obtenidas: 1/);
 assert.match(conditions(),/\+1 carta al alcanzar 2 medallas totales · concedida/);
 assert.match(conditions(),/\+2 cartas al alcanzar 3 turnos propios terminados · pendiente \(1\/3\)/);
 assert.match(conditions(),/Banda Sagrada · unitB \(11,2\)/);
 assert.match(conditions(),/reservas · a partir del segundo turno propio/);
 ctx.state.labReserveStatus.entered=true;
 ctx.state.labObjectives[1].opponentOccupied=2;
 await ctx.element('ancients-refresh').dispatch('click');
 assert.match(conditions(),/reservas · desplegadas/);
 assert.match(conditions(),/Norte \(B\).*no activo.*unidades propias: 2; rivales: 2/);
 ctx.state.labObjectives[1].opponentOccupied=1;
 ctx.state.labDice={banners:{A:3,B:1},victory:{winner:'A',targets:{A:3,B:3}},
   casualties:[{id:'lostB',side:'B',kind:'UNIT',awardedTo:'A'},{id:'lostA',side:'A',kind:'LEADER',awardedTo:'B'}]};
 await ctx.element('ancients-refresh').dispatch('click');
 assert.match(ctx.element('ancients-status').textContent,/Victoria/);
 assert.match(ctx.element('ancients-banners').textContent,/A 3\/3.*B 1\/3/);
 assert.equal(ctx.element('ancients-final').hidden,false);
 assert.equal(ctx.element('ancients-final-title').textContent,'Victoria — Prueba final');
 assert.match(ctx.element('ancients-final-reason').textContent,/Vencedor: Sur/);
 assert.doesNotMatch(conditions(),/pendiente del inicio del turno propio/);
 assert.match(conditions(),/\+2 cartas al alcanzar 3 turnos propios terminados · no concedida/);
 assert.match(ctx.element('ancients-final-scores').children[0].textContent,/Sur.*3 \/ 3.*unidades enemigas: 1.*objetivos: 1.*salidas: 1/);
 assert.match(ctx.element('ancients-final-scores').children[1].textContent,/Norte.*1 \/ 3.*líderes enemigos: 1/);
 await ctx.element('ancients-play').dispatch('click');
 assert.equal(sent(),0);
 assert.equal(ctx.element('ancients-refresh').disabled,false);
 ctx.state.labDice.victory={winner:'B',reason:'DESIGNATED_LEADER_LOST',targets:{A:3,B:3}};
 await ctx.element('ancients-refresh').dispatch('click');
 assert.match(ctx.element('ancients-final-title').textContent,/Derrota/);
 assert.match(ctx.element('ancients-final-reason').textContent,/líder decisivo/);
 ctx.state.labDice.victory.winner='DRAW';
 await ctx.element('ancients-refresh').dispatch('click');
 assert.match(ctx.element('ancients-final-title').textContent,/Empate/);
 assert.match(ctx.element('ancients-final-reason').textContent,/Ambos bandos perdieron un líder decisivo/);
 await ctx.element('logout').dispatch('click');
 assert.equal(ctx.element('ancients-final').hidden,true);
 assert.equal(ctx.element('ancients-final-scores').children.length,0);
 assert.equal(ctx.element('ancients-scenario-conditions').hidden,true);
 assert.equal(ctx.element('ancients-objectives').children.length,0);
 assert.equal(ctx.element('ancients-hand').children.length,0);
 assert.equal(ctx.element('ancients-hand-count').textContent,'');
 assert.equal(ctx.element('ancients-card-hint').textContent,'');
 assert.equal(ctx.element('ancients-board-viewport').className,'ancients-board-detail');
 assert.equal(ctx.element('ancients-board-viewport').scrollLeft,0);
}));

test('browser: public Ancients history shows latest actions and clears on logout',()=>withBrowser(async ctx=>{
 await ctx.element('login-form').dispatch('submit');
 ctx.state.lobby='READY';ctx.state.lab=true;ctx.state.labRevision=2;
 ctx.state.labPublicHistory={total:2,firstSequence:1,items:[
  {sequence:1,side:'A',title:'Carta jugada',cardDefinitionId:'ORDER_2_LEFT',details:[]},
  {sequence:2,side:'B',title:'Dados revisados · marisma',details:['Revisión: Rechazada']}
 ]};
 await ctx.element('create').dispatch('click');
 assert.equal(ctx.element('ancients-history').hidden,false);
 assert.equal(ctx.element('ancients-history-items').children.length,2);
 const [recent,old]=ctx.element('ancients-history-items').children;
 assert.match(recent.children[0].textContent,/#2.*Dados revisados/);
 assert.match(recent.children[1].textContent,/Rechazada/);
 assert.match(old.children[1].textContent,/Orden a 2 unidades o líderes/);
 ctx.element('ancients-history').open=true;
 await ctx.element('ancients-refresh').dispatch('click');
 assert.equal(ctx.element('ancients-history').open,true);
 assert.equal(ctx.element('ancients-history-items').children[0],recent);
 ctx.state.labRevision=62;
 ctx.state.olderHistory={...ctx.state.labPublicHistory,total:62};
 ctx.state.labPublicHistory={total:62,firstSequence:3,items:Array.from({length:60},(_,i)=>({sequence:i+3,side:'A',title:'Acción',details:[]}))};
 await ctx.element('ancients-refresh').dispatch('click');
 await ctx.element('history-older').dispatch('click');
 assert.match(ctx.element('ancients-history-summary').textContent,/1–2 de 62/);
 assert.equal(ctx.element('history-older').disabled,true);
 await ctx.element('history-newer').dispatch('click');
 assert.match(ctx.element('ancients-history-summary').textContent,/3–62 de 62/);
 assert.equal(ctx.element('history-newer').disabled,true);
 await ctx.element('logout').dispatch('click');
 assert.equal(ctx.element('ancients-history').hidden,true);
 assert.equal(ctx.element('ancients-history').open,false);
 assert.equal(ctx.element('ancients-history-items').children.length,0);
}));

test('browser V52: selecting the next rampage piece and authoritative phase permissions',()=>withBrowser(async ctx=>{
 await ctx.element('login-form').dispatch('submit');
 Object.assign(ctx.state,{lobby:'READY',lab:true,labRevision:6,labPhase:'LAB_RESOLUTION_PENDING',labCombatClosed:true,
  labCombatPlan:{attackerId:'unitA',targetId:'unitB',distance:2,movedSteps:0,baseDice:2,diceCount:2},
  labPhaseActions:{canEndTurn:false,canFinishMovement:false},
  labDice:{combatSide:'A',blocker:'RETREAT_PENDING',rampageDiceMode:'PHYSICAL',
   pending:{review:'ACCEPTED',roll:{source:'PHYSICAL',results:['FLAG','SWORDS']},interpretation:{hits:0,flagsPending:1},loss:{}},
   rampage:{remaining:[{unitId:'unitB',side:'B',rollBy:'A'},{unitId:'unitA',side:'A',rollBy:'B'}],chooseBy:'A',selectedTarget:null,canChooseTarget:true,canRoll:false}}});
 await ctx.element('create').dispatch('click');
 assert.equal(ctx.element('ancients-choose-rampage-target').disabled,false);
 assert.equal(ctx.element('ancients-rampage-choice').children.length,2);
 assert.equal(ctx.element('ancients-declare-rampage').disabled,true);
 assert.equal(ctx.element('ancients-end').disabled,true);
 assert.equal(ctx.element('ancients-finish-movement').disabled,true);
 ctx.element('ancients-rampage-choice').value='unitA';
 await ctx.element('ancients-choose-rampage-target').dispatch('click');
 const request=ctx.requests.filter(r=>r.path.endsWith('/ancients-lab/commands')).at(-1);
 assert.equal(JSON.parse(request.body).type,'CHOOSE_SECTION_RAMPAGE_TARGET_LAB');
 assert.equal(JSON.parse(request.body).unitId,'unitA');
 assert.equal(ctx.element('ancients-choose-rampage-target').hidden,true);
 assert.equal(ctx.element('ancients-rampage-choice').children.length,1);
 assert.equal(ctx.element('ancients-declare-rampage').disabled,true);
 assert.match(ctx.element('ancients-next-action').textContent,/Esperando al adversario.*unitA/);
 ctx.state.labDice.rampage=null;
 ctx.state.labDice.rampagePhysical={blocker:true,unitId:'unitB',leaderId:'L1',count:1,roller:'A',review:'AWAITING_DECLARATION',canDeclare:true};
 await ctx.element('ancients-refresh').dispatch('click');
 assert.equal(ctx.element('ancients-rampage-controls').hidden,false);
 assert.equal(ctx.element('ancients-declare-rampage').disabled,false);
 ctx.state.labDice.rampagePhysical.review='AWAITING_OPPONENT';
 ctx.state.labDice.rampagePhysical.canDeclare=false;
 await ctx.element('ancients-refresh').dispatch('click');
 assert.equal(ctx.element('ancients-declare-rampage').disabled,true);
}));


test('Ancients recovery after visibility and SSE reconnect works without a revision notice',()=>withBrowser(async ctx=>{
 await ctx.element('login-form').dispatch('submit');ctx.state.lobby='READY';
 await ctx.element('create').dispatch('click');await ctx.element('ancients-start').dispatch('click');
 const feed=ctx.feeds.at(-1),reads=()=>ctx.requests.filter(r=>r.path===`/api/matches/${MATCH}/ancients-lab`).length;
 const before=reads();feed.onopen();await nextTurn();assert.equal(reads(),before);
 ctx.document.hidden=true;await ctx.document.dispatch('visibilitychange');
 ctx.state.labRevision=1;feed.onerror();feed.onopen();await nextTurn();assert.equal(reads(),before);
 ctx.document.hidden=false;await ctx.document.dispatch('visibilitychange');await nextTurn();
 assert.equal(reads(),before+1);
 ctx.state.labRevision=2;feed.onerror();feed.onopen();await nextTurn();assert.equal(reads(),before+2);
 await ctx.element('logout').dispatch('click');feed.onerror();feed.onopen();await nextTurn();
 assert.equal(reads(),before+2);
}));

test('guest switches from READY to private play without manual refresh',async()=>{
 for(const trigger of ['disconnect','visibility','timer'])await withBrowser(async ctx=>{
   const el=ctx.element;
   await el('login-form').dispatch('submit');
   ctx.state.guest=true;ctx.state.lobby='READY';
   el('match-id').value=MATCH;
   await el('refresh').dispatch('click');
   const lobby=ctx.feeds.at(-1);
   assert.equal(lobby.url,`/api/matches/${MATCH}/updates`);
   ctx.state.lab=true;
   if(trigger==='visibility'){
     ctx.document.hidden=true;await ctx.document.dispatch('visibilitychange');
     await ctx.pulseLobby();await nextTurn();
     assert.equal(ctx.feeds.length,1);
     ctx.document.hidden=false;await ctx.document.dispatch('visibilitychange');
   }else if(trigger==='disconnect')lobby.onerror();
   else await ctx.pulseLobby();
   await nextTurn();
   assert.equal(ctx.feeds.at(-1).url,`/api/matches/${MATCH}/ancients-lab/updates`,trigger);
   assert.equal(el('ancients-controls').hidden,false);
   assert.equal(lobby.closed,true);
   const count=ctx.requests.length;
   lobby.onerror();await nextTurn();
   assert.equal(ctx.requests.length,count);
   await el('logout').dispatch('click');
   assert.equal(ctx.timerCount(),0);
 },{owner:'bob'});
});

test('bilateral movement correction shows only the current player’s decisions',()=>withBrowser(async ctx=>{
 const el=ctx.element;
 await el('login-form').dispatch('submit');
 Object.assign(ctx.state,{lobby:'READY',lab:true,labCombatClosed:true,labPhase:'LAB_RESOLUTION_PENDING',
   labRevision:4,moveReview:{revision:3,pending:false,requester:'A'}});
 el('match-id').value=MATCH;
 await el('refresh').dispatch('click');
 assert.equal(el('request-move-review').hidden,false);
 assert.equal(el('accept-move-review').hidden,true);
 await el('request-move-review').dispatch('click');
 const last=()=>JSON.parse(ctx.requests.filter(r=>r.path.endsWith('/commands')).at(-1).body);
 assert.equal(last().type,'REQUEST_MOVE_CORRECTION');
 ctx.state.moveReview.pending=true;
 await el('refresh').dispatch('click');
 assert.equal(el('withdraw-move-review').hidden,false);
 assert.equal(el('accept-move-review').hidden,true);
 ctx.state.moveReview.requester='B';ctx.state.labTurn='B';
 await el('refresh').dispatch('click');
 assert.equal(el('withdraw-move-review').hidden,true);
 assert.equal(el('accept-move-review').hidden,false);
 assert.equal(el('reject-move-review').hidden,false);
 await el('accept-move-review').dispatch('click');
 assert.equal(last().type,'ANSWER_MOVE_CORRECTION');
 assert.equal(last().accept,true);
 await el('logout').dispatch('click');
 assert.equal(el('move-review').hidden,true);
}));

test('temporary identity outage resumes a pending decision only for the same player',async()=>{
 for(const changed of [false,true])await withBrowser(async ctx=>{
   const el=ctx.element;
   await el('login-form').dispatch('submit');
   Object.assign(ctx.state,{lobby:'READY',lab:true,labCombatClosed:true,labPhase:'LAB_RESOLUTION_PENDING',
     labTurn:'B',labRevision:5,moveReview:{revision:3,pending:true,requester:'B'}});
   el('match-id').value=MATCH;
   await el('refresh').dispatch('click');
   assert.equal(el('accept-move-review').hidden,false);
   const original=globalThis.fetch;
   globalThis.fetch=async path=>{throw new TypeError('offline');};
   try{await el('refresh').dispatch('click');}finally{globalThis.fetch=original;}
   assert.equal(el('match-id').value,'');
   assert.equal(el('ancients-controls').hidden,true);
   const before=ctx.requests.length;
   ctx.document.hidden=true;
   await ctx.window.dispatch('online');
   await ctx.pulseLobby();
   assert.equal(ctx.requests.length,before);
   if(changed)globalThis.fetch=(path,opt)=>path==='/api/session'?
     Promise.resolve({ok:true,status:200,json:async()=>({authenticated:true,handle:'bob'})}):original(path,opt);
   ctx.document.hidden=false;
   await ctx.document.dispatch('visibilitychange');
   await nextTurn();
   assert.equal(el('match-id').value,changed?'':MATCH);
   assert.equal(el('accept-move-review').hidden,changed);
   assert.equal(ctx.requests.slice(before).some(r=>r.method!=='GET'),false);
   if(changed)assert.equal(ctx.requests.length,before);
   else assert.equal(ctx.feeds.at(-1).closed,false);
 });
});

test('Rally suggestions remain editable, enforce capacity and only send confirmed dice',()=>withBrowser(async ctx=>{
 const el=ctx.element;
 await el('login-form').dispatch('submit');
 Object.assign(ctx.state,{lobby:'READY',lab:true,labPhase:'ASSIGN_ORDERS',labRevision:4,
   labSelection:{family:'RALLY',maximumOrders:2,unitIds:['unitA'],leaderIds:[],rallyCapacity:{unitA:1},
     rallyOptions:[{dieIndex:0,face:'LEADER',unitIds:['unitA']},{dieIndex:1,face:'LIGHT',unitIds:['unitA']}],
     suggestedAllocations:[{dieIndex:1,unitId:'unitA'}]}});
 await el('create').dispatch('click');
 const [wild,light]=el('ancients-rally-dice').children.map(label=>label.children[0]);
 assert.equal(el('ancients-order').disabled,true);
 const count=ctx.requests.length;
 await el('ancients-rally-suggest').dispatch('click');
 assert.equal(ctx.requests.length,count);
 assert.equal(light.value,'unitA');
 assert.equal(el('ancients-order').disabled,false);
 wild.value='unitA';await wild.dispatch('change');
 assert.equal(el('ancients-order').disabled,true);
 assert.match(el('ancients-order-hint').textContent,/Demasiados bloques/);
 light.value='';await light.dispatch('change');
 await el('ancients-refresh').dispatch('click');
 assert.equal(el('ancients-order').disabled,false);
 await el('ancients-order').dispatch('click');
 const sent=ctx.requests.find(r=>r.path.endsWith('/ancients-lab/commands'));
 assert.deepEqual(JSON.parse(sent.body).allocations,[{dieIndex:0,unitId:'unitA'}]);
 assert.equal(el('ancients-rally-dice').children.length,0);
}));
