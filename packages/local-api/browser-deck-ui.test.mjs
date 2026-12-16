import test from 'node:test';
import assert from 'node:assert/strict';

const MATCH='123e4567-e89b-42d3-a456-426614174000';
const MATCH_B='123e4567-e89b-42d3-a456-426614174001';
let serial=0;
async function withBrowser(run, {onMoveCommand=null,onInvite=null}={}) {
 const original={document:globalThis.document,window:globalThis.window,fetch:globalThis.fetch,EventSource:globalThis.EventSource,
   setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval};
 const elements=new Map(), handlers=new Map(), requests=[], sources=[];
 // Periodic lobby refresh must not leak into the next suite's fake browser.
 const intervals=new Map();let timerId=0;
 const setInterval=(fn,delay)=>{const id=++timerId;intervals.set(id,{fn,delay});return id;};
 const clearInterval=id=>intervals.delete(id);
 function element(id) {
   if(!elements.has(id))elements.set(id,{
     value:'',textContent:'',disabled:false,hidden:false,children:[],listeners:new Map(),attributes:{},
     setAttribute(name,value){this.attributes[name]=value;},
     addEventListener(type,fn){this.listeners.set(type,fn)},
     async dispatch(type){await this.listeners.get(type)?.({preventDefault(){}})},
     replaceChildren(){this.children=[];this.value=''},
     appendChild(option){this.children.push(option);if(this.children.length===1)this.value=option.value}
   });
   return elements.get(id);
 }
 const document={hidden:false,getElementById:element,createElement(type){return {type,value:'',textContent:''}},
   addEventListener(type,fn){handlers.set(type,fn)},async dispatch(type){await handlers.get(type)?.()}};
 const window={addEventListener(type,fn){handlers.set(type,fn)}};
 const state={login:false,handle:'alice',denyLobby:false,sessionUnavailable:false,lobby:'INVITING',initialized:false,phase:'AWAIT_CARD',revision:0,
   handA:['own_1','own_2'],handB:['other_1','other_2','other_3'],discard:[],inPlay:null,turn:'A',
   board:[{id:'unit_a',side:'A',col:3,row:6},{id:'unit_b',side:'B',col:9,row:2}],movedUnitIds:[]};
 class FakeEventSource {
   constructor(url){this.url=url;this.closed=false;this.listeners=new Map();sources.push(this)}
   addEventListener(type,fn){this.listeners.set(type,fn)}
   close(){this.closed=true}
   emit(x){this.listeners.get('revision')?.({data:JSON.stringify(x)})}
 }
 const fetch=async(path,options={})=>{
   const data=options.body?JSON.parse(options.body):undefined;
   requests.push({path,method:options.method,body:data,headers:options.headers});
   let code='NOT_FOUND',status=404,response={code};
   if(path==='/api/session'&&options.method==='POST'){state.login=true;state.handle=data.handle;status=200;response={ok:true}}
   else if(path==='/api/session'&&options.method==='DELETE'){state.login=false;status=200;response={ok:true}}
   else if(path==='/api/session'&&state.login&&state.sessionUnavailable){status=503;response={code:'SERVICE_UNAVAILABLE'}}
   else if(path==='/api/session'&&state.login){status=200;response={authenticated:true,handle:state.handle}}
   else if(path==='/api/session'){status=401;response={code:'UNAUTHENTICATED'}}
   else if(path==='/api/matches'&&options.method==='POST'){status=201;response={matchId:MATCH}}
   else if(path===`/api/matches/${MATCH}`&&state.login&&state.denyLobby){
     status=404;response={code:'NOT_FOUND'};
   }
   else if(path===`/api/invitations/accept`&&options.method==='POST'){
     status=200;response={matchId:MATCH_B};
   }
   else if((path===`/api/matches/${MATCH}`||path===`/api/matches/${MATCH_B}`)&&state.login){
     const view={matchId:path.endsWith(MATCH_B)?MATCH_B:MATCH,you:state.forceSide??'A',turn:state.turn,revision:state.revision,yourHand:[...state.handA],
       opponentCardCount:state.handB.length,board:structuredClone(state.board),movedUnitIds:[...state.movedUnitIds]};
     if(state.initialized)Object.assign(view,{phase:state.phase,actingSide:state.turn,drawPileCount:13,
       discardPile:[...state.discard],cardInPlay:state.inPlay,pendingDecision:null});
     status=200;response={matchId:view.matchId,status:state.lobby,
       players:state.lobby==='READY'?[{side:'A',handle:'alice'},{side:'B',handle:'bob'}]:[{side:'A',handle:'alice'}],
       ...(state.lobby==='READY'?{state:view}:{})};
   }
   else if(path===`/api/matches/${MATCH}/invitations`&&options.method==='POST'){
     if(onInvite) await onInvite();
     status=201;response={token:'test-secret-invitation'};
   }
   else if(path===`/api/matches/${MATCH}/deck/initialize`&&options.method==='POST'){
     if(state.lobby==='READY'&&!state.initialized&&Object.keys(data).length===0){state.initialized=true;status=201;response={code:'DECK_INITIALIZED'}}
     else{status=409;response={code:'NOT_AVAILABLE'}}
   }
   else if(path===`/api/matches/${MATCH}/commands`&&options.method==='POST'){
     if(data?.type==='move_synthetic_unit' && onMoveCommand) await onMoveCommand();
     if(!state.initialized || data.expectedRevision!==state.revision){status=409;response={code:'STALE_REVISION'}}
     else{
       const next={
         play_synthetic_card:'ASSIGN_ORDERS',assign_synthetic_orders:'MOVEMENT',
         undo_synthetic_orders:'ASSIGN_ORDERS',move_synthetic_unit:'MOVEMENT',finish_synthetic_movement:'COMBAT',
         finish_synthetic_combat:'DRAW_CARD',acknowledge_synthetic_draw:'AWAIT_CARD'
       };
       if(!Object.hasOwn(next,data.type)){status=400;response={code:'UNSUPPORTED_COMMAND'}}
       else{if(data.type==='play_synthetic_card'){state.inPlay=data.cardRef;state.handA.splice(state.handA.indexOf(data.cardRef),1)}
         if(data.type==='move_synthetic_unit'){
           const unit=state.board.find(x=>x.id===data.unitId);
           if(unit){unit.col=data.path.at(-1).col;unit.row=data.path.at(-1).row;state.movedUnitIds.push(unit.id);}
         }
         if(data.type==='acknowledge_synthetic_draw'){state.discard.push(state.inPlay);state.inPlay=null;state.handA.push('new_card');state.turn='B'}
         state.phase=next[data.type];state.revision++;status=200;response={code:'APPLIED'};}
     }
   }
   return {ok:status<400,status,json:async()=>response};
 };
 Object.assign(globalThis,{document,window,fetch,EventSource:FakeEventSource,setInterval,clearInterval});
 element('handle').value='alice';element('password').value='test-password';
 try {
   await import(`./browser-ui.mjs?deckmock=${++serial}`);
   return await run({element,state,requests,sources,document});
 } finally {intervals.clear();Object.assign(globalThis,original)}
}

// The new UI accumulates explicit orders via a dropdown of OWN units.
async function addOrderedUnit(c,unitId) {
 const field=c.element('deck-units');
 assert.equal(field.children.some(option=>option.value===unitId),true,
   'own unit must be in authenticated board projection');
 field.value=unitId;
 await field.dispatch('change');
 assert.equal(c.element('deck-unit-add').disabled,false);
 await c.element('deck-unit-add').dispatch('click');
 assert.match(c.element('deck-unit-selected').textContent,new RegExp(unitId));
}

async function loginReady(c){
 await c.element('login-form').dispatch('submit');
 await c.element('create').dispatch('click');
 c.state.lobby='READY';
 await c.element('refresh').dispatch('click');
}

test('deck controls are hidden on legacy and only available after owner initializes',()=>withBrowser(async c=>{
 await loginReady(c);
 assert.equal(c.element('deck-panel').hidden,true);
 assert.equal(c.element('deck-initialize').disabled,false);
 await c.element('deck-initialize').dispatch('click');
 assert.equal(c.state.initialized,true);
 assert.equal(c.element('deck-panel').hidden,false);
 assert.equal(c.element('turn').disabled,true);
 assert.equal(c.element('deck-play').disabled,false);
 assert.deepEqual(c.element('deck-card').children.map(x=>x.value),['own_1','own_2']);
 assert.equal(c.element('state').textContent.includes('other_1'),false);
 assert.equal(c.element('state').textContent.includes('own_1'),true);
 assert.equal(c.element('deck-initialize').disabled,true);
}));

test('browser commands send expected revision and fields, never actor',()=>withBrowser(async c=>{
 await loginReady(c); await c.element('deck-initialize').dispatch('click');
 await c.element('deck-play').dispatch('click');
 let sent=c.requests.find(x=>x.body?.type==='play_synthetic_card');
 assert.equal(sent.body.cardRef,'own_1');
 assert.equal(sent.body.expectedRevision,0);
 assert.equal(Object.hasOwn(sent.body,'actor'),false);
 assert.match(sent.body.idempotencyKey,/^[a-z0-9]{32}$/i);
 assert.equal(c.element('deck-orders').disabled,true,'no unit selected yet');
 assert.deepEqual(c.element('deck-units').children.map(option=>option.value).filter(Boolean),['unit_a'],
   'the dropdown never offers enemy units');
 await addOrderedUnit(c,'unit_a');
 assert.equal(c.element('deck-orders').disabled,false);
 await c.element('deck-orders').dispatch('click');
 sent=c.requests.find(x=>x.body?.type==='assign_synthetic_orders');
 assert.deepEqual(sent.body.unitIds,['unit_a']);
 assert.equal(sent.body.unitIds.includes('unit_b'),false);
 assert.equal(sent.body.expectedRevision,1);
 assert.equal(c.element('deck-undo').disabled,false);
 await c.element('deck-movement').dispatch('click');
 assert.equal(c.element('deck-combat').disabled,false);
 await c.element('deck-combat').dispatch('click');
 assert.equal(c.element('deck-draw').disabled,false);
 await c.element('deck-draw').dispatch('click');
 assert.equal(c.state.turn,'B');
 assert.equal(c.element('deck-play').disabled,true);
 assert.equal(c.element('deck-status').textContent.includes('debe actuar B'),true);
}));

test('a forged card or invalid orders are rejected before HTTP mutation',()=>withBrowser(async c=>{
 await loginReady(c);await c.element('deck-initialize').dispatch('click');
 const before=c.requests.length;
 c.element('deck-card').value='enemy_secret';
 await c.element('deck-play').dispatch('click');
 assert.equal(c.requests.length,before);
 assert.equal(c.element('message').textContent,'Esa carta no está disponible en tu mano.');
 c.element('deck-card').value='own_1';
 await c.element('deck-play').dispatch('click');
 const count=c.requests.length;
 for(const forgedId of ['same','unit_b']) {
   c.element('deck-units').value=forgedId;
   await c.element('deck-units').dispatch('change');
   assert.equal(c.element('deck-unit-add').disabled,true,
     'nonexistent or enemy units must not be selectable');
   // Even an artificial event on the disabled add button must fail closed.
   await c.element('deck-unit-add').dispatch('click');
   assert.equal(c.requests.length,count);
   assert.equal(c.element('message').textContent,'La unidad elegida no está disponible para esta orden.');
   assert.equal(c.element('deck-orders').disabled,true);
 }
}));

test('SSE refresh and logout never revive cards from a previous session',()=>withBrowser(async c=>{
 await loginReady(c);await c.element('deck-initialize').dispatch('click');
 const source=c.sources[0];
 assert.equal(source.closed,false);
 c.state.revision=1;source.emit({lobbyRevision:1,gameRevision:1});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(c.element('deck-panel').hidden,false);
 await c.element('logout').dispatch('click');
 assert.equal(source.closed,true);
 assert.equal(c.element('deck-panel').hidden,true);
 assert.equal(c.element('state').textContent.includes('own_1'),false);
}));

test('switching browser identity clears cards, lobby and invitation token',()=>withBrowser(async c=>{
 await loginReady(c);await c.element('deck-initialize').dispatch('click');
 assert.equal(c.element('state').textContent.includes('own_1'),true);
 c.element('invite-token').textContent='temporary-secret-invitation';
 const previousFeed=c.sources[0];
 c.element('handle').value='bob';
 await c.element('login-form').dispatch('submit');
 assert.equal(previousFeed.closed,true);
 assert.equal(c.element('deck-panel').hidden,true);
 assert.equal(c.element('deck-initialize').disabled,true);
 assert.equal(c.element('state').textContent.includes('own_1'),false);
 assert.equal(c.element('invite-token').textContent,'—');
 assert.equal(c.element('match-id').value,'');
 assert.equal(c.element('lobby').textContent,'Sin partida cargada');
}));

test('switching match input clears old cards and invitation secrets before the next lobby',()=>withBrowser(async c=>{
 await loginReady(c);await c.element('deck-initialize').dispatch('click');
 assert.equal(c.element('state').textContent.includes('own_1'),true);
 c.element('invite-token').textContent='OLD_MATCH_INVITATION_SECRET';
 c.element('received').value='RECEIVED_SECRET';
 const feed=c.sources[0];
 c.element('match-id').value='invalid-new-match';
 await c.element('match-id').dispatch('input');
 assert.equal(feed.closed,true);
 assert.equal(c.element('state').textContent.includes('own_1'),false);
 assert.equal(c.element('deck-panel').hidden,true);
 assert.equal(c.element('invite-token').textContent,'—');
 assert.equal(c.element('received').value,'');
 assert.equal(c.element('lobby').textContent,'Sin partida cargada');
}));

test('manual movement button sends sanitized own-unit path after order assignment',()=>withBrowser(async c=>{
 await loginReady(c);await c.element('deck-initialize').dispatch('click');
 await c.element('deck-play').dispatch('click');
 await addOrderedUnit(c,'unit_a');
 await c.element('deck-orders').dispatch('click');
 assert.equal(c.element('deck-move').disabled,false);
 c.element('deck-move-unit').value='unit_a';
 c.element('deck-move-path').value=' 4,6 ';
 await c.element('deck-move').dispatch('click');
 const sent=c.requests.find(x=>x.body?.type==='move_synthetic_unit');
 assert.ok(sent);
 assert.deepEqual(sent.body.path,[{col:4,row:6}]);
 assert.equal(sent.body.unitId,'unit_a');
 assert.equal(sent.body.expectedRevision,2);
 assert.equal(Object.hasOwn(sent.body,'actor'),false);
 assert.equal(c.state.board[0].col,4);
 assert.equal(c.state.board[0].row,6);
 assert.equal(c.element('deck-undo').disabled,true);
 assert.equal(c.element('deck-movement').disabled,false);
 const before=c.requests.length;
 c.element('deck-move-path').value='13,4';
 await c.element('deck-move').dispatch('click');
 assert.equal(c.requests.length,before);
 assert.equal(c.element('message').textContent,'La ruta indicada no es válida. Revisa sus hexágonos.');
}));


test('late movement success after switching match never refreshes or overwrites the new view',()=>{
 let enter,release;
 const entered=new Promise(resolve=>enter=resolve);
 const gate=new Promise(resolve=>release=resolve);
 return withBrowser(async c=>{
   await loginReady(c);
   await c.element('deck-initialize').dispatch('click');
   await c.element('deck-play').dispatch('click');
   await addOrderedUnit(c,'unit_a');
   await c.element('deck-orders').dispatch('click');
   c.element('deck-move-unit').value='unit_a';
   c.element('deck-move-path').value='4,6';
   const pending=c.element('deck-move').dispatch('click');
   await entered;
   c.element('match-id').value='123e4567-e89b-42d3-a456-426614174001';
   await c.element('match-id').dispatch('input');
   c.element('message').textContent='NEW_SESSION_MESSAGE';
   const previousReads=c.requests.filter(x=>x.path===`/api/matches/${MATCH}`).length;
   release();
   await pending;
   assert.equal(c.element('message').textContent,'NEW_SESSION_MESSAGE');
   assert.equal(c.element('state').textContent,'null');
   assert.equal(c.element('deck-panel').hidden,true);
   assert.equal(c.requests.filter(x=>x.path===`/api/matches/${MATCH}`).length,previousReads);
 },{onMoveCommand:async()=>{enter();await gate}});
});

test('late movement success after logout never restores the former private board',()=>{
 let enter,release;
 const entered=new Promise(resolve=>enter=resolve);
 const gate=new Promise(resolve=>release=resolve);
 return withBrowser(async c=>{
   await loginReady(c);
   await c.element('deck-initialize').dispatch('click');
   await c.element('deck-play').dispatch('click');
   await addOrderedUnit(c,'unit_a');
   await c.element('deck-orders').dispatch('click');
   c.element('deck-move-unit').value='unit_a';
   c.element('deck-move-path').value='4,6';
   const pending=c.element('deck-move').dispatch('click');
   await entered;
   await c.element('logout').dispatch('click');
   c.element('message').textContent='LOGGED_OUT_MESSAGE';
   release();
   await pending;
   assert.equal(c.element('message').textContent,'LOGGED_OUT_MESSAGE');
   assert.equal(c.element('match-id').value,'');
   assert.equal(c.element('deck-panel').hidden,true);
   assert.equal(c.element('state').textContent.includes('own_1'),false);
 },{onMoveCommand:async()=>{enter();await gate}});
});


test('late invitation response is discarded after switching match',()=>{
 let enter,release;
 const entered=new Promise(resolve=>enter=resolve);
 const gate=new Promise(resolve=>release=resolve);
 return withBrowser(async c=>{
   await loginReady(c);
   c.element('invitee').value='bob';
   const pending=c.element('invite').dispatch('click');
   await entered;
   c.element('match-id').value='123e4567-e89b-42d3-a456-426614174001';
   await c.element('match-id').dispatch('input');
   c.element('message').textContent='MATCH_CHANGED';
   release();
   await pending;
   assert.equal(c.element('invite-token').textContent,'—');
   assert.equal(c.element('message').textContent,'MATCH_CHANGED');
 },{onInvite:async()=>{enter();await gate}});
});


test('visibility revalidation removes private cards after an externally revoked session',()=>withBrowser(async c=>{
 await loginReady(c);await c.element('deck-initialize').dispatch('click');
 assert.equal(c.element('state').textContent.includes('own_1'),true);
 c.state.login=false;
 c.document.hidden=false;
 await c.document.dispatch('visibilitychange');
 assert.equal(c.element('current').textContent,'Sin sesión');
 assert.equal(c.element('match-id').value,'');
 assert.equal(c.element('deck-panel').hidden,true);
 assert.equal(c.element('state').textContent.includes('own_1'),false);
 assert.equal(c.element('invite-token').textContent,'—');
}));

test('visibility revalidation removes previous hand after another tab changes account',()=>withBrowser(async c=>{
 await loginReady(c);await c.element('deck-initialize').dispatch('click');
 assert.equal(c.element('state').textContent.includes('own_1'),true);
 c.state.handle='bob';
 c.document.hidden=false;
 await c.document.dispatch('visibilitychange');
 assert.equal(c.element('current').textContent,'Conectado: bob');
 assert.equal(c.element('match-id').value,'');
 assert.equal(c.element('deck-panel').hidden,true);
 assert.equal(c.element('state').textContent.includes('own_1'),false);
 assert.match(c.element('message').textContent,/cambiado la identidad/);
}));


test('a revoked match purges board and invitation state on refresh',()=>withBrowser(async c=>{
 await loginReady(c);await c.element('deck-initialize').dispatch('click');
 assert.equal(c.element('state').textContent.includes('own_1'),true);
 c.element('invite-token').textContent='STALE_INVITATION';
 c.state.denyLobby=true;
 await c.element('refresh').dispatch('click');
 assert.equal(c.element('match-id').value,'');
 assert.equal(c.element('deck-panel').hidden,true);
 assert.equal(c.element('invite-token').textContent,'—');
 assert.equal(c.element('state').textContent.includes('own_1'),false);
 assert.match(c.element('message').textContent,/partida ya no están disponibles/);
}));


test('accepting an invitation programmatically replaces old tokens and private match',()=>withBrowser(async c=>{
 await loginReady(c);
 c.element('invite-token').textContent='OLD_MATCH_INVITE_TOKEN';
 c.element('received').value='NEW_MATCH_INVITE_TOKEN';
 await c.element('accept').dispatch('click');
 assert.equal(c.element('match-id').value,MATCH_B);
 assert.equal(c.element('invite-token').textContent,'—');
 assert.equal(c.element('received').value,'');
 assert.equal(c.element('deck-panel').hidden,true);
 assert.match(c.element('lobby').textContent,/READY/);
}));

test('creating a match from a different context clears its former invitation',()=>withBrowser(async c=>{
 await loginReady(c);
 c.element('match-id').value=MATCH_B;
 await c.element('refresh').dispatch('click');
 c.element('invite-token').textContent='OTHER_MATCH_PRIVATE_TOKEN';
 c.element('received').value='OTHER_MATCH_RECEIVED_TOKEN';
 await c.element('create').dispatch('click');
 assert.equal(c.element('match-id').value,MATCH);
 assert.equal(c.element('invite-token').textContent,'—');
 assert.equal(c.element('received').value,'');
 assert.equal(c.element('state').textContent.includes('own_1'),true);
}));


test('a visible tab rejects SSE private state after the cookie switches to another player',()=>withBrowser(async c=>{
 await loginReady(c);await c.element('deck-initialize').dispatch('click');
 assert.equal(c.element('state').textContent.includes('own_1'),true);
 const feed=c.sources[0];
 c.state.handle='bob';
 feed.emit({lobbyRevision:2,gameRevision:5});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(c.element('match-id').value,'');
 assert.equal(c.element('deck-panel').hidden,true);
 assert.equal(c.element('state').textContent.includes('own_1'),false);
 assert.equal(feed.closed,true);
 assert.match(c.element('message').textContent,/cambiado la identidad/);
}));

test('a 200 response with another side must never reveal that hand',()=>withBrowser(async c=>{
 await loginReady(c);await c.element('deck-initialize').dispatch('click');
 assert.equal(c.element('state').textContent.includes('own_1'),true);
 c.state.forceSide='B';
 await c.element('refresh').dispatch('click');
 assert.equal(c.element('match-id').value,'');
 assert.equal(c.element('deck-panel').hidden,true);
 assert.equal(c.element('state').textContent.includes('own_1'),false);
 assert.match(c.element('message').textContent,/no corresponde a la sesión vigente/);
}));


test('a temporary session check failure hides cached private information',()=>withBrowser(async c=>{
 await loginReady(c);await c.element('deck-initialize').dispatch('click');
 assert.equal(c.element('state').textContent.includes('own_1'),true);
 c.state.sessionUnavailable=true;
 await c.element('refresh').dispatch('click');
 assert.equal(c.element('match-id').value,'');
 assert.equal(c.element('deck-panel').hidden,true);
 assert.equal(c.element('state').textContent.includes('own_1'),false);
 assert.match(c.element('message').textContent,/No se puede verificar la identidad/);
}));

test('changed cookie blocks a legacy deck initialization from the previous player',()=>withBrowser(async c=>{
 await loginReady(c);
 assert.equal(c.element('deck-initialize').disabled,false);
 const previous=c.requests.filter(r=>r.path===`/api/matches/${MATCH}/deck/initialize`).length;
 c.state.handle='bob'; // another tab changed the shared cookie without a visibility event
 await c.element('deck-initialize').dispatch('click');
 assert.equal(c.requests.filter(r=>r.path===`/api/matches/${MATCH}/deck/initialize`).length,previous);
 assert.equal(c.state.initialized,false);
 assert.equal(c.element('match-id').value,'');
 assert.equal(c.element('state').textContent,'null');
 assert.equal(c.element('deck-panel').hidden,true);
}));

test('changed cookie blocks invitation and demo turn commands before HTTP mutation',()=>withBrowser(async c=>{
 await loginReady(c);
 c.state.handle='bob';
 await c.element('invite').dispatch('click');
 assert.equal(c.requests.filter(r=>r.path===`/api/matches/${MATCH}/invitations`).length,0);
 assert.equal(c.element('invite-token').textContent,'—');
 assert.equal(c.element('match-id').value,'');
 // Explicit login is required after detecting an external cookie switch.
 c.element('handle').value='alice';
 await loginReady(c);
 assert.equal(c.element('match-id').value,MATCH);
 c.state.handle='bob';
 await c.element('turn').dispatch('click');
 assert.equal(c.requests.filter(r=>r.path===`/api/matches/${MATCH}/commands` && r.body?.type==='pass_demo_turn').length,0);
 assert.equal(c.element('state').textContent,'null');
}));

test('changed cookie blocks new match creation and private event reads',()=>withBrowser(async c=>{
 await loginReady(c);
 c.state.handle='bob';
 await c.element('events').dispatch('click');
 assert.equal(c.requests.filter(r=>r.path===`/api/matches/${MATCH}/events`).length,0);
 assert.equal(c.element('state').textContent,'null');
 c.element('handle').value='alice';
 await loginReady(c);
 assert.equal(c.element('match-id').value,MATCH);
 const before=c.requests.filter(r=>r.path==='/api/matches' && r.method==='POST').length;
 c.state.handle='bob';
 await c.element('create').dispatch('click');
 assert.equal(c.requests.filter(r=>r.path==='/api/matches' && r.method==='POST').length,before);
 assert.equal(c.element('match-id').value,'');
}));

test('late invitation token is not revealed after a same-match cookie change',()=>{
 let enter,release;
 const entered=new Promise(done=>enter=done),gate=new Promise(done=>release=done);
 return withBrowser(async c=>{
   await loginReady(c);
   c.element('invitee').value='bob';
   const waiting=c.element('invite').dispatch('click');
   await entered;
   c.state.handle='bob';
   release();
   await waiting;
   assert.equal(c.element('invite-token').textContent,'—');
   assert.equal(c.element('state').textContent,'null');
   assert.equal(c.element('match-id').value,'');
 },{onInvite:async()=>{enter();await gate;}});
});

test('late event response is not rendered after the shared cookie changes',()=>withBrowser(async c=>{
 await loginReady(c);
 const originalFetch=globalThis.fetch;
 let enter,release;
 const entered=new Promise(done=>enter=done),gate=new Promise(done=>release=done);
 globalThis.fetch=async(path,options={})=>{
   if(path===`/api/matches/${MATCH}/events`){
     enter();await gate;
     return {ok:true,status:200,json:async()=>[{event:'SYNTHETIC_PRIVATE_TEST_DATA'}]};
   }
   return originalFetch(path,options);
 };
 try{
   const waiting=c.element('events').dispatch('click');
   await entered;
   c.state.handle='bob';
   release();
   await waiting;
   assert.equal(c.element('state').textContent,'null');
   assert.equal(c.element('match-id').value,'');
 } finally {
   globalThis.fetch=originalFetch;
   release?.();
 }
}));

// SEC-001 SSE isolation retained from secure main after historical UI adaptation.
test('late SSE callbacks from a closed feed cannot revive connection or fetch private state',()=>withBrowser(async c=>{
 await loginReady(c);
 const old=c.sources[0];
 assert.equal(old.closed,false);
 c.element('match-id').value=MATCH_B;
 await c.element('match-id').dispatch('input');
 assert.equal(old.closed,true);
 const count=c.requests.length;
 old.onopen?.();
 old.onerror?.();
 old.emit({lobbyRevision:3,gameRevision:3});
 old.listeners.get('revision')?.({data:'malformed JSON'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(c.requests.length,count);
 assert.equal(c.element('connection').textContent,'Avisos en tiempo real desconectados');
 assert.equal(c.element('lobby').textContent,'Sin partida cargada');
 assert.equal(c.element('message').textContent.includes('interpretar el aviso'),false);
}));

test('old SSE callbacks do not interfere with the newly subscribed match',()=>withBrowser(async c=>{
 await loginReady(c);
 const old=c.sources[0];
 c.element('match-id').value=MATCH_B;
 await c.element('match-id').dispatch('input');
 await c.element('refresh').dispatch('click');
 const fresh=c.sources.at(-1);
 assert.equal(old.closed,true);
 assert.equal(fresh.closed,false);
 assert.equal(fresh.url,`/api/matches/${MATCH_B}/updates`);
 fresh.onopen?.();
 const before=c.requests.length;
 old.onerror?.();
 old.emit({lobbyRevision:7,gameRevision:7});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(c.requests.length,before);
 assert.equal(c.element('connection').textContent,'Avisos de partida conectados');
}));

test('command feedback is local to a control and cleared on match switch',()=>withBrowser(async c=>{
  await loginReady(c);await c.element('deck-initialize').dispatch('click');
  c.element('deck-card').value='enemy_secret';
  await c.element('deck-play').dispatch('click');
  assert.equal(c.element('deck-card-feedback').textContent,'Esa carta no está disponible en tu mano.');
  assert.equal(c.element('deck-orders-feedback').textContent,'');
  c.element('deck-card').value='own_1';
  c.state.revision=5;
  await c.element('deck-play').dispatch('click');
  assert.equal(c.element('deck-card-feedback').textContent,'La partida ha cambiado. Actualiza su estado antes de repetir la acción.');
  c.element('match-id').value=MATCH_B;
  await c.element('match-id').dispatch('input');
  assert.equal(c.element('deck-card-feedback').textContent,'');
}));
