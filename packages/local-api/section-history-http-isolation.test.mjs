/**
 * CCW-015: regression for accidental exposure of internal section-card lab
 * through previously existing generic HTTP routes (no new HTTP endpoint).
 * Uses real SQLite identity, invitations and the loopback HTTP gateway.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer as netServer} from 'node:net';
import {openSqliteComposition} from '../sqlite-store/sqlite.mjs';
import {createAccessGateway} from './gateway.mjs';
import {loadAncientsScenarioDirectory} from '../../scripts/scenario-import.mjs';
import {createAncientsScenarioCatalog,createAncientsScenarioSetup} from '../ancients-rules/scenario-catalog.mjs';
import {OFFICIAL_BOARD_GEOMETRY,officialSectorCells} from '../hex-grid/hex.mjs';
import {fileURLToPath} from 'node:url';

const PASSWORD='CCW-local-HTTP-lab-test-only-password-2026';
const setup=()=>({cardInstances:[
  {instanceId:'card_a_left',definitionId:'ORDER_2_LEFT'},
  {instanceId:'card_b_right',definitionId:'ORDER_2_RIGHT'},
  {instanceId:'card_c_left',definitionId:'ORDER_3_LEFT'},
  {instanceId:'card_d_right',definitionId:'ORDER_3_RIGHT'},
  {instanceId:'card_e_left',definitionId:'ORDER_4_LEFT'},
  {instanceId:'card_f_right',definitionId:'ORDER_4_RIGHT'}],
  handSizes:{A:2,B:2},startingSide:'A',randomIndex:()=>0,
  board:{units:[{id:'unitA',side:'A',col:2,row:4},
    {id:'unitB',side:'B',col:10,row:4}],leaders:[]},
  sectorCells:{'2,4':['LEFT'],'10,4':['RIGHT']}
});
async function availablePort(){
  const server=netServer();
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
}
async function fixture(work,{createReadyMatch=true}={}){
  const dir=mkdtempSync(join(tmpdir(),'ccw-http-lab-isolation-'));
  const file=join(dir,'lab.sqlite');
  let app=openSqliteComposition({file});
  const servers=[];
  async function closeServers(){
    while(servers.length){
      const srv=servers.pop();
      srv.closeAllConnections?.();
      await new Promise(resolve=>srv.close(()=>resolve()));
    }
  }
  async function reopen(){
    await closeServers();
    app.close();
    app=null;
    app=openSqliteComposition({file});
  }
  try {
    for(const handle of ['alice','bob','outsider'])
      assert.equal((await app.identity.provisionAccount({handle,password:PASSWORD})).ok,true);
    const tokens={};
    for(const handle of ['alice','bob','outsider'])
      tokens[handle]=(await app.identity.logIn({handle,password:PASSWORD})).token;
    let matchId;
    if(createReadyMatch){
      const created=app.invitations.createMatch({sessionToken:tokens.alice});
      matchId=created.matchId;
      const invited=app.invitations.issueInvitation({sessionToken:tokens.alice,
        matchId,targetHandle:'bob'});
      assert.equal(app.invitations.acceptInvitation({
        sessionToken:tokens.bob,invitationToken:invited.token
      }).ok,true);
    }
    const start=async({browser=false,revisionPollMs=30,storeFactory=app.getStore,
      ancientsBrowserLab=false,ancientsScenarioCatalog=undefined}={})=>{
      const port=await availablePort();
      const origin=`http://127.0.0.1:${port}`;
      const srv=createAccessGateway({
        identity:app.identity,invitations:app.invitations,getStore:storeFactory,
        revisionPollMs,ancientsBrowserLab,ancientsScenarioCatalog,...(browser?{browser:{origin,insecureLoopback:true}}:{})
      });
      await new Promise((resolve,reject)=>srv.once('error',reject).listen(port,'127.0.0.1',resolve));
      servers.push(srv);
      return {origin,srv};
    };
    return await work({app,tokens,matchId,start,reopen});
  } finally {
    await closeServers();
    app?.close();
    rmSync(dir,{recursive:true,force:true,maxRetries:12,retryDelay:100});
  }
}
async function api(origin,path,token,{method='GET',body}={}){
  const r=await fetch(origin+path,{
    method,headers:{authorization:`Bearer ${token}`,
      ...(body!==undefined?{'content-type':'application/json'}:{})},
    ...(body!==undefined?{body:JSON.stringify(body)}:{})
  });
  const raw=await r.text();
  return {status:r.status,raw,body:JSON.parse(raw)};
}

test('HTTP: regular synthetic match GET still works before internal lab activation',()=>fixture(async({tokens,matchId,start})=>{
  const {origin}=await start();
  for(const [who,side,opponent] of [['alice','A','bob'],['bob','B','alice']]){
    const listed=await api(origin,'/api/matches',tokens[who]);
    assert.equal(listed.status,200);
    assert.deepEqual(listed.body,{ok:true,handle:who,more:false,matches:[{matchId,side,opponent,status:'READY'}]});
  }
  assert.deepEqual((await api(origin,'/api/matches',tokens.outsider)).body,{ok:true,handle:'outsider',more:false,matches:[]});
  assert.equal((await api(origin,'/api/matches','invalid')).status,401);
  const result=await api(origin,`/api/matches/${matchId}`,tokens.alice);
  assert.equal(result.status,200);
  assert.equal(result.body.matchId,matchId);
  assert.equal(result.body.state.matchId,matchId);
}));

test('HTTP: saved matches use stable participant-only pagination',()=>fixture(async({app,tokens,matchId,start,reopen})=>{
  const ids=[matchId];
  const foreign=app.invitations.createMatch({sessionToken:tokens.outsider}).matchId;
  for(let i=0;i<101;i++)ids.push(app.invitations.createMatch({sessionToken:tokens.alice}).matchId);
  const {origin}=await start();
  const first=(await api(origin,'/api/matches',tokens.alice)).body;
  assert.equal(first.more,true);
  assert.deepEqual(first.matches.map(m=>m.matchId),ids.slice(2).reverse());
  assert.equal(first.nextCursor,ids[2]);
  const path='/api/matches?before='+first.nextCursor;
  const foreignPath='/api/matches?before='+foreign;
  const unknownPath='/api/matches?before=123e4567-e89b-42d3-a456-426614174000';
  assert.deepEqual(await api(origin,foreignPath,tokens.alice),await api(origin,unknownPath,tokens.alice));
  assert.equal((await api(origin,foreignPath,tokens.alice)).status,404);
  assert.equal((await api(origin,path,tokens.bob)).status,404);
  assert.equal((await api(origin,path,'invalid')).status,401);
  for(const query of ['before=bad','before='+first.nextCursor+'&before='+first.nextCursor,
    'before='+first.nextCursor+'&other=1','other=1'])
    assert.equal((await api(origin,'/api/matches?'+query,tokens.alice)).status,400);
  assert.equal((await api(origin,'/health?before='+first.nextCursor,tokens.alice)).status,400);
  // A new match never shifts the continuation page; reopening SQLite preserves it.
  app.invitations.createMatch({sessionToken:tokens.alice});
  await reopen();
  const reopened=await start();
  const second=await api(reopened.origin,path,tokens.alice);
  assert.equal(second.status,200);
  assert.deepEqual(second.body,{ok:true,handle:'alice',more:false,matches:[
    {matchId:ids[1],side:'A',opponent:null,status:'INVITING'},
    {matchId,side:'A',opponent:'bob',status:'READY'}]});
  assert.deepEqual((await api(reopened.origin,'/api/matches?before='+matchId,tokens.bob)).body,
    {ok:true,handle:'bob',more:false,matches:[]});
}));

test('HTTP: generic match GET never serves internal lab hand or private journal to either player',()=>fixture(async({app,tokens,matchId,start})=>{
  const {origin}=await start();
  const store=app.getStore(matchId);
  assert.equal(store.initializeExperimentalSectionHistory({
    sessionToken:tokens.alice,trustedSetup:setup()
  }).status,201);
  for(const token of [tokens.alice,tokens.bob]){
    const r=await api(origin,`/api/matches/${matchId}`,token);
    assert.equal(r.status,409);
    assert.deepEqual(r.body,{code:'SECTION_LAB_INTERNAL_ONLY'});
    assert.equal(r.raw.includes('card_a_left'),false);
    assert.equal(r.raw.includes('yourHand'),false);
    assert.equal(r.raw.includes('ancientsSectionHistoryLab'),false);
  }
  const outsider=await api(origin,`/api/matches/${matchId}`,tokens.outsider);
  assert.equal(outsider.status,404);
}));

test('HTTP: events and commands are closed in lab mode, with zero additional DB writes',()=>fixture(async({app,tokens,matchId,start})=>{
  const {origin}=await start(),store=app.getStore(matchId);
  assert.equal(store.initializeExperimentalSectionHistory({
    sessionToken:tokens.alice,trustedSetup:setup()
  }).status,201);
  const card=store.viewExperimentalSectionHistory({sessionToken:tokens.alice}).view.yourHand[0].instanceId;
  assert.equal(store.dispatchExperimentalSectionHistory({
    sessionToken:tokens.alice,type:'PLAY_SECTION_CARD',expectedRevision:0,
    idempotencyKey:'private_http_lab_card_001',cardInstanceId:card
  }).status,200);
  const db=app.unsafeTestDatabase();
  const prior={
    row:db.prepare('SELECT * FROM matches WHERE id=?').get(matchId),
    events:db.prepare('SELECT * FROM game_events WHERE match_id=? ORDER BY sequence').all(matchId),
    keys:db.prepare('SELECT * FROM game_commands WHERE match_id=? ORDER BY committed_revision').all(matchId)
  };
  for(const token of [tokens.alice,tokens.bob]){
    const events=await api(origin,`/api/matches/${matchId}/events`,token);
    assert.equal(events.status,409);assert.deepEqual(events.body,{code:'SECTION_LAB_INTERNAL_ONLY'});
    const command=await api(origin,`/api/matches/${matchId}/commands`,token,{
      method:'POST',body:{type:'pass_demo_turn',expectedRevision:1,idempotencyKey:'blocked_http_001'}
    });
    assert.equal(command.status,409);
    assert.deepEqual(command.body,{code:'SECTION_LAB_INTERNAL_ONLY'});
  }
  assert.deepEqual(db.prepare('SELECT * FROM matches WHERE id=?').get(matchId),prior.row);
  assert.deepEqual(db.prepare('SELECT * FROM game_events WHERE match_id=? ORDER BY sequence').all(matchId),prior.events);
  assert.deepEqual(db.prepare('SELECT * FROM game_commands WHERE match_id=? ORDER BY committed_revision').all(matchId),prior.keys);
}));

test('HTTP: initializing another deck in lab mode fails without returning private state',()=>fixture(async({app,tokens,matchId,start})=>{
  const {origin}=await start(),store=app.getStore(matchId);
  assert.equal(store.initializeExperimentalSectionHistory({
    sessionToken:tokens.alice,trustedSetup:setup()
  }).status,201);
  const result=await api(origin,`/api/matches/${matchId}/deck/initialize`,tokens.alice,{method:'POST',body:{}});
  assert.equal(result.status,409);
  assert.deepEqual(result.body,{code:'SECTION_LAB_MODE_ACTIVE'});
  assert.equal(result.raw.includes('yourHand'),false);
}));

test('HTTP browser SSE rejects new subscriptions to internal laboratory matches',()=>fixture(async({app,matchId,start})=>{
  const {origin}=await start({browser:true}),store=app.getStore(matchId);
  const login=await fetch(origin+'/api/session',{
    method:'POST',headers:{'content-type':'application/json',origin,'x-ccw-request':'1'},
    body:JSON.stringify({handle:'alice',password:PASSWORD})
  });
  assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const token=cookie.split('=')[1];
  assert.equal(store.initializeExperimentalSectionHistory({
    sessionToken:token,trustedSetup:setup()
  }).status,201);
  const sse=await fetch(origin+`/api/matches/${matchId}/updates`,{headers:{cookie}});
  assert.equal(sse.status,409);
  assert.deepEqual(await sse.json(),{code:'SECTION_LAB_INTERNAL_ONLY'});
}));

test('HTTP browser SSE subscription opened before lab activation closes on first lab revision',()=>fixture(async({app,matchId,start})=>{
  const {origin}=await start({browser:true,revisionPollMs:25}),store=app.getStore(matchId);
  const login=await fetch(origin+'/api/session',{
    method:'POST',headers:{'content-type':'application/json',origin,'x-ccw-request':'1'},
    body:JSON.stringify({handle:'alice',password:PASSWORD})
  });
  assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const token=cookie.split('=')[1];
  const controller=new AbortController();
  const sse=await fetch(origin+`/api/matches/${matchId}/updates`,{
    headers:{cookie},signal:controller.signal
  });
  assert.equal(sse.status,200);
  try {
    const reader=sse.body.getReader();
    const first=await reader.read();
    assert.equal(first.done,false);
    assert.match(new TextDecoder().decode(first.value),/retry:/);
    assert.equal(store.initializeExperimentalSectionHistory({
      sessionToken:token,trustedSetup:setup()
    }).status,201);
    let done=false;
    for(let i=0;i<5&&!done;i++){
      const next=await Promise.race([
        reader.read(),
        new Promise((_,reject)=>setTimeout(()=>reject(new Error('SSE_LAB_NOT_CLOSED')),1500))
      ]);
      done=next.done;
      if(!done) {
        const chunk=new TextDecoder().decode(next.value);
        assert.equal(chunk.includes('card_a_left'),false);
      }
    }
    assert.equal(done,true);
  } finally {controller.abort();}
}));

test('HTTP: malformed internal events fail closed instead of serializing a private object',()=>fixture(async({app,tokens,matchId,start})=>{
  const normal=app.getStore(matchId);
  const {origin}=await start({storeFactory:()=>({
    view:actor=>normal.view(actor),
    publicEvents:()=>({privateJournal:{yourHand:['DO_NOT_LEAK_CARD'],commands:['DO_NOT_LEAK_KEY']}})
  })});
  const response=await api(origin,`/api/matches/${matchId}/events`,tokens.alice);
  assert.equal(response.status,503);
  assert.deepEqual(response.body,{code:'SERVICE_UNAVAILABLE'});
  assert.equal(response.raw.includes('DO_NOT_LEAK'),false);
}));


test('HTTP: match, events and commands request a deny-on-read private lab snapshot',()=>fixture(async({app,tokens,matchId,start})=>{
  const real=app.getStore(matchId);
  assert.equal(real.initializeExperimentalSectionHistory({
    sessionToken:tokens.alice,trustedSetup:setup()
  }).status,201);
  const readFlags=[];
  const filtered={
    view:(actor,options)=>{
      readFlags.push(options?.denyExperimentalLab);
      assert.equal(options?.denyExperimentalLab,true,
        'HTTP must request a private-lab-denying SQLite read snapshot');
      return real.view(actor,options);
    },
    publicEvents:(...args)=>real.publicEvents(...args),
    dispatch:(...args)=>real.dispatch(...args)
  };
  const {origin}=await start({storeFactory:()=>filtered});
  const routes=[
    ['GET',`/api/matches/${matchId}`],
    ['GET',`/api/matches/${matchId}/events`],
    ['POST',`/api/matches/${matchId}/commands`]
  ];
  for(const [method,path] of routes){
    const response=await api(origin,path,tokens.alice,{
      method,...(method==='POST'?{body:{type:'pass_demo_turn',expectedRevision:0,
        idempotencyKey:'safe_private_view_001'}}:{})
    });
    assert.equal(response.status,409);
    assert.deepEqual(response.body,{code:'SECTION_LAB_INTERNAL_ONLY'});
    assert.doesNotMatch(response.raw,/yourHand|privateJournal|card_a_left/);
  }
  assert.deepEqual(readFlags,[true,true,true]);
}));


test('SEC-001 HTTP: logout between lobby check and store lookup denies every public read',async()=>{
  for(const [method,pathEnd] of [['GET',''],['GET','/events'],['POST','/commands']]){
    await fixture(async({app,tokens,matchId,start})=>{
      let revocations=0;
      const {origin}=await start({storeFactory:id=>{
        revocations++;
        app.identity.logOut(tokens.alice);
        return app.getStore(id);
      }});
      const response=await api(origin,`/api/matches/${matchId}${pathEnd}`,tokens.alice,{
        method,...(method==='POST'?{body:{
          type:'pass_demo_turn',expectedRevision:0,idempotencyKey:'revoked_before_read_001'
        }}:{})
      });
      assert.equal(revocations,1);
      assert.equal(response.status,401);
      assert.deepEqual(response.body,{code:'UNAUTHENTICATED'});
      assert.doesNotMatch(response.raw,/yourHand|PRIVATE_A|card_a_left|gameRevision/);
      assert.equal(app.getStore(matchId).view('A').revision,0);
    });
  }
});

test('SEC-001 HTTP: events revalidate session after earlier authorized match view',()=>fixture(async({app,tokens,matchId,start})=>{
  const real=app.getStore(matchId),calls=[];
  const {origin}=await start({storeFactory:()=>({
    viewForSession:request=>{
      calls.push('view');
      const response=real.viewForSession(request);
      app.identity.logOut(request.sessionToken);
      return response;
    },
    publicEventsForSession:request=>{
      calls.push('events');
      return real.publicEventsForSession(request);
    },
    view:()=>{throw new Error('UNSAFE_ACTOR_VIEW_CALLED');},
    publicEvents:()=>{throw new Error('UNSAFE_ACTOR_EVENTS_CALLED');}
  })});
  const response=await api(origin,`/api/matches/${matchId}/events`,tokens.alice);
  assert.equal(response.status,401);
  assert.deepEqual(response.body,{code:'UNAUTHENTICATED'});
  assert.deepEqual(calls,['view','events']);
  assert.doesNotMatch(response.raw,/yourHand|gameRevision|PRIVATE_A/);
}));


test('SEC-001 HTTP: command rejected after logout between read snapshot and writer lock',()=>fixture(async({app,tokens,matchId,start})=>{
  const real=app.getStore(matchId);
  const {origin}=await start({storeFactory:()=>({
    viewForSession:request=>{
      const state=real.viewForSession(request);
      app.identity.logOut(request.sessionToken);
      return state;
    },
    dispatchForSession:request=>real.dispatchForSession(request),
    view:()=>{throw new Error('UNSAFE_ACTOR_VIEW_CALLED');},
    dispatch:()=>{throw new Error('UNSAFE_ACTOR_COMMAND_CALLED');}
  })});
  const result=await api(origin,`/api/matches/${matchId}/commands`,tokens.alice,{
    method:'POST',body:{type:'pass_demo_turn',expectedRevision:0,
      idempotencyKey:'session_revoked_mid_request_001'}
  });
  assert.equal(result.status,401);
  assert.deepEqual(result.body,{code:'UNAUTHENTICATED'});
  assert.equal(real.view('A').revision,0);
  assert.equal(app.unsafeTestDatabase().prepare(
    'SELECT count(*) n FROM game_commands WHERE match_id=?').get(matchId).n,0);
}));

test('SEC-001 HTTP: deck initialization never trusts the stale preflight session',()=>fixture(async({app,tokens,matchId,start})=>{
  const {origin}=await start({storeFactory:id=>{
    app.identity.logOut(tokens.alice);
    return app.getStore(id);
  }});
  const result=await api(origin,`/api/matches/${matchId}/deck/initialize`,tokens.alice,{
    method:'POST',body:{}
  });
  assert.equal(result.status,401);
  assert.deepEqual(result.body,{code:'UNAUTHENTICATED'});
  assert.equal(app.getStore(matchId).view('A').revision,0);
  assert.equal(app.unsafeTestDatabase().prepare(
    'SELECT count(*) n FROM game_commands WHERE match_id=?').get(matchId).n,0);
}));


test('SEC-001: mid-request revocation takes precedence over private lab denial',()=>fixture(async({app,tokens,matchId})=>{
  const store=app.getStore(matchId),db=app.unsafeTestDatabase();
  assert.equal(store.initializeExperimentalSectionHistory({
    sessionToken:tokens.alice,trustedSetup:setup()
  }).status,201);
  const before={
    match:db.prepare('SELECT * FROM matches WHERE id=?').get(matchId),
    events:db.prepare('SELECT * FROM game_events WHERE match_id=? ORDER BY sequence').all(matchId),
    commands:db.prepare('SELECT * FROM game_commands WHERE match_id=? ORDER BY committed_revision').all(matchId)
  };
  const original=app.identity.resolveSession;
  let revoked=false;
  try {
    app.identity.resolveSession=token=>{
      const identity=original(token);
      if(token===tokens.alice&&identity&&!revoked){
        revoked=true;
        // Race after a successful preflight but before BEGIN IMMEDIATE.
        assert.equal(app.identity.logOut(token).ok,true);
      }
      return identity;
    };
    const result=await store.dispatchForSession({
      sessionToken:tokens.alice,type:'pass_demo_turn',
      expectedRevision:0,idempotencyKey:'revoked_lab_denial_001'
    });
    assert.equal(revoked,true);
    assert.deepEqual(result,{status:401,code:'UNAUTHENTICATED'});
    assert.equal(JSON.stringify(result).includes('SECTION_LAB'),false);
    assert.deepEqual({
      match:db.prepare('SELECT * FROM matches WHERE id=?').get(matchId),
      events:db.prepare('SELECT * FROM game_events WHERE match_id=? ORDER BY sequence').all(matchId),
      commands:db.prepare('SELECT * FROM game_commands WHERE match_id=? ORDER BY committed_revision').all(matchId)
    },before);
    assert.equal(db.isTransaction,false);
  } finally {app.identity.resolveSession=original;}
}));

test('Ancients HTTP: opt-in cannot be enabled without explicit loopback browser',()=>fixture(async({app,start,tokens,matchId})=>{
 assert.throws(()=>createAccessGateway({...app,ancientsBrowserLab:true}),
  /ANCIENTS_LAB_LOOPBACK_ONLY/);
 assert.throws(()=>createAccessGateway({...app,
  browser:{origin:'https://example.org',insecureLoopback:false},ancientsBrowserLab:true}),
  /ANCIENTS_LAB_LOOPBACK_ONLY/);
 const {origin}=await start({browser:true});
 const login=await fetch(origin+'/api/session',{
  method:'POST',headers:{'content-type':'application/json',origin,'x-ccw-request':'1'},
  body:JSON.stringify({handle:'alice',password:PASSWORD})
 });
 const cookie=login.headers.get('set-cookie').split(';')[0];
 assert.equal((await fetch(origin+`/api/matches/${matchId}/ancients-lab`,{headers:{cookie}})).status,404);
 const disabled=await fetch(origin+`/api/matches/${matchId}/ancients-lab/initialize`,{
  method:'POST',headers:{cookie,origin,'x-ccw-request':'1','content-type':'application/json'},
  body:'{}'
 });
 assert.equal(disabled.status,404);
 assert.equal(app.getStore(matchId).viewExperimentalSectionHistory({sessionToken:tokens.alice}).status,409);
}));

test('Ancients HTTP: own hand, ordered movement and SQLite replay through explicit opt-in',()=>fixture(async({app,matchId,start,reopen})=>{
 // This particular movement walkthrough needs ordinary section cards for
 // both players. Keep the production shuffle unchanged; fix only the fixture.
 const realCatalog=createAncientsScenarioCatalog();
 const deterministicCatalog={list:()=>realCatalog.list(),setup:id=>{
  const config=realCatalog.setup(id);
  if(!config)return null;
  config.cardInstances.sort((a,b)=>Number(/^ORDER_[234]_/.test(a.definitionId))-Number(/^ORDER_[234]_/.test(b.definitionId)));
  const flags=Object.entries(realCatalog.setup('open-field-v1')).filter(([k])=>k.startsWith('enable'));
  return {...config,...Object.fromEntries(flags),randomIndex:n=>n-1};
 }};
 let {origin}=await start({browser:true,ancientsBrowserLab:true,ancientsScenarioCatalog:deterministicCatalog});
 const login=async(handle)=>{
  const res=await fetch(origin+'/api/session',{
   method:'POST',headers:{origin,'x-ccw-request':'1','content-type':'application/json'},
   body:JSON.stringify({handle,password:PASSWORD})
  });
  assert.equal(res.status,200);
  return res.headers.get('set-cookie').split(';')[0];
 };
 const cookies={alice:await login('alice'),bob:await login('bob'),outsider:await login('outsider')};
 const endpoint=`/api/matches/${matchId}/ancients-lab`;
 const request=async(cookie,resource='',method='GET',data=undefined)=>{
  const res=await fetch(origin+endpoint+resource,{
   method,headers:{cookie,...(data===undefined?{}:{
    origin,'x-ccw-request':'1','content-type':'application/json'
   })},
   ...(data===undefined?{}:{body:JSON.stringify(data)})
  });
  return {status:res.status,body:await res.json()};
 };
 assert.equal((await request(cookies.alice)).body.code,'SECTION_LAB_NOT_INITIALIZED');
 assert.equal((await request(cookies.outsider)).status,404);
 assert.equal((await request(cookies.bob,'/initialize','POST',{})).status,403);
 assert.equal((await request(cookies.bob,'/initialize','POST',{scenarioId:'open-field-v1'})).status,403);
 assert.equal((await request(cookies.alice,'/initialize','POST',{scenarioId:'__proto__'})).body.code,'UNKNOWN_SECTION_SCENARIO');
 const catalog=await fetch(origin+`/api/matches/${matchId}`,{headers:{cookie:cookies.alice}});
 assert.deepEqual((await catalog.json()).ancientsScenarios.map(s=>s.id),['demo-v1','open-field-v1','crossroads-v1']);
 assert.equal((await request(cookies.alice,'/initialize','POST',{
  board:{units:[]},actor:'A'
 })).status,400);
 const init=await request(cookies.alice,'/initialize','POST',{});
 assert.equal(init.status,201);
 const a=await request(cookies.alice),b=await request(cookies.bob);
 assert.equal(a.status,200);assert.equal(b.status,200);
 assert.equal(a.body.state.status,'LAB_ONLY');
 assert.equal(b.body.state.status,'LAB_ONLY');
 assert.equal(a.body.state.board.length,6);
 assert.equal(a.body.state.yourHand.length,3);
 assert.equal(b.body.state.yourHand.length,3);
 assert.equal(a.body.state.opponentCardCount,3);
 assert.deepEqual(a.body.state.publicHistory,{total:0,firstSequence:null,items:[]});
 assert.deepEqual(b.body.state.publicHistory,a.body.state.publicHistory);
 assert.equal(JSON.stringify(a.body).includes(b.body.state.yourHand[0].instanceId),false);
 assert.equal(JSON.stringify(b.body).includes(a.body.state.yourHand[0].instanceId),false);
 // A corrupted or miswired adapter must not leak the other side's private
 // projection, even if its match ID and laboratory status are correct.
 const wrong=await start({browser:true,ancientsBrowserLab:true,storeFactory:()=>({
  viewExperimentalSectionHistory:()=>({status:200,view:b.body.state})
 })});
 const rejected=await fetch(wrong.origin+endpoint,{headers:{cookie:cookies.alice}});
 assert.equal(rejected.status,503);
 assert.deepEqual(await rejected.json(),{code:'SERVICE_UNAVAILABLE'});
 assert.equal((await fetch(origin+`/api/matches/${matchId}`,{
  headers:{cookie:cookies.alice}
 })).status,409);
 const card=a.body.state.yourHand[0];
 const section=card.definitionId.split('_').at(-1);
 const unit=section==='LEFT'?'A_light':section==='CENTER'?'A_medium':'A_cavalry';
 const path=section==='LEFT'?[{col:3,row:7}]:
  section==='CENTER'?[{col:6,row:6}]:[{col:11,row:7}];
 const action=async(type,expectedRevision,key,fields)=>request(cookies.alice,
  '/commands','POST',{type,expectedRevision,idempotencyKey:key,...fields});
 assert.equal((await action('PLAY_SECTION_CARD',0,'browser_card_001',{
  cardInstanceId:card.instanceId
 })).status,200);
 assert.equal((await action('ASSIGN_SECTION_ORDERS',1,'browser_order_001',{
  unitIds:[unit],leaderIds:[]
 })).status,200);
 const ordered=(await request(cookies.alice)).body.state;
 assert.deepEqual(ordered.orderedUnitIds,[unit]);
 assert.deepEqual((await request(cookies.bob)).body.state.orderedUnitIds,[]);
 const command={
  type:unit==='A_cavalry'?'MOVE_SECTION_MOUNTED_PATH_V1':'MOVE_SECTION_FOOT_PATH_V2',
  expectedRevision:2,idempotencyKey:'browser_move_001',unitId:unit,path
 };
 const forged=await request(cookies.alice,'/commands','POST',{...command,actor:'A'});
 assert.equal(forged.status,400);
 const moved=await request(cookies.alice,'/commands','POST',command);
 assert.equal(moved.status,200);
 assert.equal(moved.body.code,'SECTION_LAB_APPLIED');
 const movedView=(await request(cookies.alice)).body.state;
 assert.equal(movedView.revision,3);
 assert.deepEqual(movedView.movedUnitIds,[unit]);
 assert.equal(movedView.publicHistory.total,3);
 assert.deepEqual(movedView.publicHistory.items.map(e=>e.sequence),[1,2,3]);
 assert.equal(movedView.publicHistory.items[0].cardDefinitionId,card.definitionId);
 assert.equal(movedView.publicHistory.items[1].details.includes('Unidades ordenadas: 1'),true);
 assert.deepEqual((await request(cookies.bob)).body.state.publicHistory,movedView.publicHistory);
 assert.equal(JSON.stringify(movedView.publicHistory).includes(card.instanceId),false);
 assert.equal(JSON.stringify(movedView.publicHistory).includes('browser_move_001'),false);
 assert.equal((await request(cookies.outsider)).status,404);
 const at=movedView.board.find(p=>p.id===unit);
 assert.deepEqual({col:at.col,row:at.row},path.at(-1));
 assert.equal((await request(cookies.alice,'/commands','POST',command)).body.code,'ALREADY_APPLIED');
 const rows=app.unsafeTestDatabase().prepare(
  'SELECT COUNT(*) n FROM game_events WHERE match_id=?'
 ).get(matchId);
 assert.equal(rows.n,3);
 assert.equal((await request(cookies.alice,'/commands','POST',{
  ...command,idempotencyKey:'browser_move_002',expectedRevision:3
 })).status,409);
 const finalB=(await request(cookies.bob)).body.state;
 assert.equal(finalB.board.find(p=>p.id===unit).col,at.col);
 assert.equal(JSON.stringify(finalB).includes(a.body.state.yourHand[1].instanceId),false);
 // The other player now gets a complete turn, with LEFT/RIGHT understood
 // from B's rotated viewpoint rather than from side A's board coordinates.
 const finished=await request(cookies.alice,'/commands','POST',{
  type:'END_EXPERIMENTAL_TURN',expectedRevision:3,
  idempotencyKey:'browser_finish_a_001'
 });
 assert.equal(finished.status,200);
 const turnB=(await request(cookies.bob)).body.state;
 assert.equal(turnB.turn,'B');
 assert.equal(turnB.revision,4);
 const bCard=turnB.yourHand[0];
 const bSection=bCard.definitionId.split('_').at(-1);
 const bUnit=bSection==='LEFT'?'B_cavalry':
  bSection==='RIGHT'?'B_heavy':'B_auxilia';
 const bPath=bSection==='LEFT'?[{col:9,row:1}]:
  bSection==='RIGHT'?[{col:3,row:1}]:[{col:6,row:2}];
 const bCommand=async(type,revision,key,fields)=>request(cookies.bob,
  '/commands','POST',{type,expectedRevision:revision,
   idempotencyKey:key,...fields});
 assert.equal((await bCommand('PLAY_SECTION_CARD',4,'browser_card_b_001',{
  cardInstanceId:bCard.instanceId
 })).status,200);
 assert.equal((await bCommand('ASSIGN_SECTION_ORDERS',5,'browser_order_b_001',{
  unitIds:[bUnit],leaderIds:[]
 })).status,200);
 const bType=bUnit==='B_cavalry'?'MOVE_SECTION_MOUNTED_PATH_V1':
  'MOVE_SECTION_FOOT_PATH_V2';
 assert.equal((await bCommand(bType,6,'browser_move_b_001',{
  unitId:bUnit,path:bPath
 })).status,200);
 const finalA=(await request(cookies.alice)).body.state;
 assert.equal(finalA.board.find(x=>x.id===bUnit).col,bPath[0].col);
 assert.deepEqual(finalA.orderedUnitIds,[]);
 assert.equal(JSON.stringify(finalA).includes(bCard.instanceId),false);
 assert.equal((await bCommand('FINISH_SECTION_MOVEMENT_LAB',7,'close_b_01')).status,200);
 assert.equal((await bCommand('REQUEST_MOVE_CORRECTION',8,'request_b_01')).status,200);
 assert.equal((await bCommand('ANSWER_MOVE_CORRECTION',9,'self_b_01',{accept:true})).status,409);
 assert.equal((await bCommand('END_EXPERIMENTAL_TURN',9,'blocked_b_01')).status,409);
 await reopen();
 ({origin}=await start({browser:true,ancientsBrowserLab:true,ancientsScenarioCatalog:deterministicCatalog}));
 const pending=(await request(cookies.alice)).body.state;
 assert.deepEqual(pending.moveReview,{revision:7,requester:'B',pending:true});
 assert.equal(JSON.stringify(pending).includes('closedMoveReview'),false);
 assert.equal((await action('ANSWER_MOVE_CORRECTION',8,'old_a_01',{accept:true})).status,409);
 const accept=()=>action('ANSWER_MOVE_CORRECTION',9,'accept_a_01',{accept:true});
 assert.equal((await accept()).status,200);
 assert.equal((await accept()).body.code,'ALREADY_APPLIED');
 const corrected=(await request(cookies.bob)).body.state;
 assert.equal(corrected.revision,10);
 assert.deepEqual(corrected.board,turnB.board);
 assert.equal(corrected.combatLab.movementClosed,false);
 assert.equal(corrected.publicHistory.total,10);
 assert.match(corrected.publicHistory.items.at(-1).title,/aceptada/);
 assert.equal(JSON.stringify(corrected.publicHistory).includes(card.instanceId),false);
}));

test('Ancients HTTP SSE: opt-in stream notifies revision only; generic SSE remains denied',()=>fixture(async({app,matchId,start})=>{
 const {origin}=await start({browser:true,ancientsBrowserLab:true,revisionPollMs:30});
 const login=await fetch(origin+'/api/session',{
  method:'POST',
  headers:{'content-type':'application/json',origin,'x-ccw-request':'1'},
  body:JSON.stringify({handle:'alice',password:PASSWORD})
 });
 assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const token=cookie.split('=')[1];
 const store=app.getStore(matchId);
 const setupResult=store.initializeExperimentalSectionHistory({
  sessionToken:token,trustedSetup:setup()
 });
 assert.equal(setupResult.status,201);
 const generic=await fetch(origin+`/api/matches/${matchId}/updates`,{
  headers:{cookie}
 });
 assert.equal(generic.status,409);
 const controller=new AbortController();
 const endpoint=origin+`/api/matches/${matchId}/ancients-lab/updates`;
 const stream=await fetch(endpoint,{headers:{cookie},signal:controller.signal});
 assert.equal(stream.status,200);
 assert.match(stream.headers.get('content-type'),/text\/event-stream/);
 const reader=stream.body.getReader(),decoder=new TextDecoder();
 const readUntil=async pattern=>{
  let output='';
  for(let i=0;i<8&&!pattern.test(output);i++){
   const next=await Promise.race([
    reader.read(),
    new Promise((_,reject)=>setTimeout(()=>reject(Error('PRIVATE_SSE_TIMEOUT')),2500))
   ]);
   if(next.done)throw Error('PRIVATE_SSE_ENDED_UNEXPECTEDLY');
   output+=decoder.decode(next.value);
  }
  assert.match(output,pattern);
  return output;
 };
 try{
  const initial=await readUntil(/"gameRevision":0/);
  assert.match(initial,/event: revision/);
  assert.doesNotMatch(initial,/card_a_left|yourHand|privateJournal|unitId|path/);
  const own=store.viewExperimentalSectionHistory({sessionToken:token}).view.yourHand[0];
  const play=store.dispatchExperimentalSectionHistory({
   sessionToken:token,type:'PLAY_SECTION_CARD',expectedRevision:0,
   idempotencyKey:'private_sse_play_a_001',cardInstanceId:own.instanceId
  });
  assert.equal(play.status,200);
  const next=await readUntil(/"gameRevision":1/);
  assert.match(next,/event: revision/);
  assert.doesNotMatch(next,/card_a_left|yourHand|privateJournal|unitId|path/);
 }finally{
  controller.abort();
 }
}));

test('HTTP: imported scenario selected by owner survives a server without the catalog',()=>fixture(async({matchId,start})=>{
 const catalog=loadAncientsScenarioDirectory(fileURLToPath(new URL('../../scenarios/examples/',import.meta.url)));
 const {origin}=await start({browser:true,ancientsBrowserLab:true,ancientsScenarioCatalog:catalog});
 const login=async(handle)=>{
  const res=await fetch(origin+'/api/session',{method:'POST',
   headers:{origin,'x-ccw-request':'1','content-type':'application/json'},body:JSON.stringify({handle,password:PASSWORD})});
  assert.equal(res.status,200);return res.headers.get('set-cookie').split(';')[0];
 };
 const [alice,bob]=await Promise.all(['alice','bob'].map(login));
 const url='/api/matches/'+matchId,lab=url+'/ancients-lab';
 const view=async(base,cookie,path=lab)=>{const res=await fetch(base+path,{headers:{cookie}});assert.equal(res.status,200);return await res.json();};
 const init=async(cookie,body)=>fetch(origin+lab+'/initialize',{method:'POST',headers:{cookie,origin,'x-ccw-request':'1','content-type':'application/json'},body:JSON.stringify(body)});
 const entry=(await view(origin,alice,url)).ancientsScenarios.find(s=>s.id==='ford-example-v1');
 assert.deepEqual(entry.preview,{startingSide:'B',handSizes:{A:4,B:5},victoryTargets:{A:3,B:3},objectiveCount:2,features:[]});
 assert.equal((await view(origin,bob,url)).ancientsScenarios,undefined);
 assert.equal((await init(bob,{scenarioId:'ford-example-v1'})).status,403);
 assert.equal((await init(alice,{scenarioId:'ford-example-v1',board:{}})).status,400);
 assert.equal((await init(alice,{scenarioId:'ford-example-v1'})).status,201);
 const a=(await view(origin,alice)).state,b=(await view(origin,bob)).state;
 assert.equal(a.scenario.id,'ford-example-v1');assert.equal(b.scenario.id,a.scenario.id);
 assert.equal(a.yourHand.length,4);assert.equal(b.yourHand.length,5);assert.equal(a.turn,'B');
 assert.equal(a.victoryObjectives.length,2);
 assert.equal(JSON.stringify(a).includes(b.yourHand[0].instanceId),false);
 const second=await start({browser:true,ancientsBrowserLab:true});
 assert.deepEqual((await view(second.origin,alice)).state,a);
}));

async function createHttpAncientsMatch(origin){
 const login=async(handle)=>{const res=await fetch(origin+'/api/session',{method:'POST',headers:{origin,'x-ccw-request':'1','content-type':'application/json'},body:JSON.stringify({handle,password:PASSWORD})});assert.equal(res.status,200);return res.headers.get('set-cookie').split(';')[0];};
 const cookies={A:await login('alice'),B:await login('bob'),C:await login('outsider')};
 const lobby=async(side,path,body)=>{
  const res=await fetch(origin+path,{method:body===undefined?'GET':'POST',
   headers:{cookie:cookies[side],...(body===undefined?{}:{origin,'x-ccw-request':'1','content-type':'application/json'})},
   ...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:res.status,body:await res.json()};
 };
 const created=await lobby('A','/api/matches',{});
 assert.equal(created.status,201);
 const matchId=created.body.matchId,match='/api/matches/'+matchId;
 assert.equal((await lobby('B',match)).status,404);
 const invitation=await lobby('A',match+'/invitations',{targetHandle:'bob'});
 assert.equal(invitation.status,201);
 assert.equal((await lobby('C','/api/invitations/accept',{invitationToken:invitation.body.token})).status,404);
 assert.equal((await lobby('B','/api/invitations/accept',{invitationToken:invitation.body.token})).status,200);
 const lab=match+'/ancients-lab';
 const request=async(side,path='',body,base=origin)=>{const res=await fetch(base+lab+path,{method:body?'POST':'GET',headers:{cookie:cookies[side],...(body?{origin:base,'x-ccw-request':'1','content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,body:await res.json()};};
 return {request,matchId};
}

// Original synthetic configuration; no published scenario deployments.
test('HTTP: invitation, reserve entry, victory and real SQLite reopen',()=>fixture(async({start,reopen})=>{
 const c=createAncientsScenarioSetup('open-field-v1');
 c.scenario={id:'reserve-exit-http-v1',title:'Fixture',deckId:'ancients-base-2009',geometry:OFFICIAL_BOARD_GEOMETRY,provenance:{kind:'ORIGINAL',source:'test'},factions:{A:'South',B:'North'}};
 c.sectorCells=officialSectorCells();c.startingSide='A';c.handSizes={A:4,B:5};
 c.board={units:[{id:'a1',side:'A',col:5,row:1},{id:'a2',side:'A',col:1,row:0},{id:'b1',side:'B',col:10,row:2}],leaders:[]};
 c.movementUnitTypes={a1:'MEDIUM_CAVALRY',a2:'HEAVY_INFANTRY',b1:'HEAVY_INFANTRY'};c.movementTerrain=[];
 c.victoryTargets={A:1,B:5};
 c.scenarioRules={sacredBand:[],handGrowth:[],unitExit:{side:'A',sectors:['CENTER','RIGHT'],banners:1},reserve:{side:'B',units:[{id:'reserve_c',type:'MEDIUM_CAVALRY'},{id:'reserve_w1',type:'WARRIOR_INFANTRY'},{id:'reserve_w2',type:'WARRIOR_INFANTRY'}],leaderId:'reserve_l',entryTerrainPolicy:'STANDARD_V1'}};
 c.cardInstances.sort((a,b)=>Number(/^ORDER_[234]_/.test(a.definitionId))-Number(/^ORDER_[234]_/.test(b.definitionId)));
 const pick=(definition,index)=>{const i=c.cardInstances.findIndex(x=>x.definitionId===definition);[c.cardInstances[i],c.cardInstances[index]]=[c.cardInstances[index],c.cardInstances[i]];};
 pick('ORDER_MOUNTED_TROOPS',59);pick('LEADERSHIP_ANY_SECTION',55);c.randomIndex=n=>n-1;
 const catalog={list:()=>[{id:c.scenario.id,title:c.scenario.title}],setup:id=>id===c.scenario.id?c:null};
 const {origin}=await start({browser:true,ancientsBrowserLab:true,ancientsScenarioCatalog:catalog});
 const {request}=await createHttpAncientsMatch(origin);
 assert.equal((await request('B','/initialize',{scenarioId:c.scenario.id})).status,403);
 assert.equal((await request('A','/initialize',{scenarioId:c.scenario.id})).status,201);
 assert.equal((await request('C')).status,404);
 const view=async(side,base=origin)=>{const r=await request(side,'',undefined,base);assert.equal(r.status,200);return r.body.state;};
 let revision=0;
 const run=async(side,type,fields={})=>{const r=await request(side,'/commands',{type,expectedRevision:revision,idempotencyKey:'scenario_http_'+revision,...fields});assert.equal(r.status,200,type+': '+r.body.code);assert.equal(r.body.revision,++revision);};
 const pass=async(side)=>{const s=await view(side),card=s.yourHand.find(c=>/^ORDER_[234]_/.test(c.definitionId));assert.ok(card);
  await run(side,'PLAY_SECTION_CARD',{cardInstanceId:card.instanceId});await run(side,'ASSIGN_SECTION_ORDERS',{unitIds:[],leaderIds:[]});await run(side,'END_EXPERIMENTAL_TURN');};
 await pass('A');await pass('B');await pass('A');
 const b=await view('B');
 await run('B','PLAY_SECTION_CARD',{cardInstanceId:b.yourHand.find(c=>c.definitionId==='LEADERSHIP_ANY_SECTION').instanceId});
 const reserve=(await view('B')).scenarioReserveOptions,option=reserve.options.find(o=>o.section==='CENTER');
 const fields={section:option.section,placements:reserve.units.map((u,i)=>({unitId:u.id,col:option.cells[i].col})),leaderUnitId:'reserve_c'};
 const invalid=await request('B','/commands',{type:'DEPLOY_SCENARIO_RESERVE',expectedRevision:revision,idempotencyKey:'scenario_invalid_reserve',...fields,placements:fields.placements.map(p=>({...p,col:fields.placements[0].col}))});
 assert.equal(invalid.status,409);assert.equal(invalid.body.code,'INVALID_SCENARIO_RESERVE');
 await run('B','DEPLOY_SCENARIO_RESERVE',fields);
 assert.equal((await view('A')).board.length,6);
 await run('B','END_EXPERIMENTAL_TURN');
 const a=await view('A');
 await run('A','PLAY_SECTION_CARD',{cardInstanceId:a.yourHand.find(c=>c.definitionId==='ORDER_MOUNTED_TROOPS').instanceId});
 await run('A','ASSIGN_SECTION_ORDERS',{unitIds:['a1'],leaderIds:[]});
 await run('A','EXIT_SCENARIO_UNIT',{unitId:'a1',path:[{col:5,row:0}]});
 const final=await view('A');
 assert.equal(final.diceLab.victory.winner,'A');assert.equal(final.diceLab.banners.A,1);
 assert.equal(final.board.some(u=>u.id==='a1'),false);
 await reopen(); // close the original listeners AND SQLite; reconstruct through a fresh connection
 const second=await start({browser:true,ancientsBrowserLab:true});
 assert.deepEqual(await view('A',second.origin),final);
 const restoredB=await view('B',second.origin);
 assert.equal(restoredB.diceLab.victory.winner,'A');
 assert.equal(restoredB.revision,revision);
 assert.deepEqual(restoredB.publicHistory,final.publicHistory);
 const denied=await request('A','/commands',{type:'END_EXPERIMENTAL_TURN',expectedRevision:revision,idempotencyKey:'scenario_finished'},second.origin);
 assert.equal(denied.status,409);assert.equal(denied.body.code,'MATCH_FINISHED');
 assert.equal((await request('C','',undefined,second.origin)).status,404);
},{createReadyMatch:false}));

test('HTTP: agreed physical close combat, battle back victory and durable retry', {timeout:30000},()=>fixture(async({start,reopen})=>{
 const scenario={
  schemaVersion:1,id:'battle-back-http-v1',title:'Original combat fixture',
  deckId:'ancients-base-2009',geometry:OFFICIAL_BOARD_GEOMETRY,
  provenance:{kind:'ORIGINAL',source:'test'},factions:{A:'South',B:'North'},
  startingSide:'B',handSizes:{A:4,B:5},victoryTargets:{A:2,B:1},
  units:[
   {id:'a1',side:'A',col:5,row:5,type:'HEAVY_INFANTRY'},
   {id:'a2',side:'A',col:1,row:7,type:'MEDIUM_INFANTRY'},
   {id:'b1',side:'B',col:5,row:3,type:'HEAVY_INFANTRY'},
   {id:'b2',side:'B',col:10,row:1,type:'MEDIUM_INFANTRY'}
  ],leaders:[],terrain:[],sectorCells:officialSectorCells()
 };
 const real=createAncientsScenarioCatalog([scenario]);
 const catalog={list:()=>real.list(),setup:id=>{
  const c=real.setup(id);
  if(!c||id!==scenario.id)return c;
  // Control the initial cards in the fixture, never change the production RNG.
  c.cardInstances.sort((a,b)=>Number(/^ORDER_[234]_/.test(a.definitionId))-Number(/^ORDER_[234]_/.test(b.definitionId)));
  const i=c.cardInstances.findIndex(x=>x.definitionId==='ORDER_2_CENTER'),j=c.cardInstances.length-1;
  [c.cardInstances[i],c.cardInstances[j]]=[c.cardInstances[j],c.cardInstances[i]];
  return {...c,randomIndex:n=>n-1};
 }};
 let {origin}=await start({browser:true,ancientsBrowserLab:true,ancientsScenarioCatalog:catalog});
 const {request:send}=await createHttpAncientsMatch(origin);
 const request=(side,path,body,base=origin)=>send(side,path,body,base);
 assert.equal((await request('A','/initialize',{scenarioId:scenario.id})).status,201);
 const view=async(side,base=origin)=>{
  const response=await request(side,'',undefined,base);
  assert.equal(response.status,200);
  assert.equal(response.body.state.you,side);
  return response.body.state;
 };
 let revision=0,serial=0;
 const command=(type,fields={})=>({type,expectedRevision:revision,idempotencyKey:'combat_http_'+(++serial),...fields});
 const run=async(side,type,fields={})=>{
  const payload=command(type,fields),result=await request(side,'/commands',payload);
  assert.equal(result.status,200,type+': '+result.body.code);
  assert.equal(result.body.revision,++revision);
  assert.equal(Object.hasOwn(result.body,'state'),false);
  return payload;
 };
 const reject=async(side,type,fields={},expected)=>{
  const before=await view(side);
  const result=await request(side,'/commands',command(type,fields));
  assert.ok([403,409].includes(result.status),type+': '+result.body.code);
  if(expected)assert.equal(result.body.code,expected);
  assert.equal(Object.hasOwn(result.body,'state'),false);
  assert.deepEqual(await view(side),before);
  assert.equal(before.revision,revision);
 };
 const reconnect=async()=>{
  const before=await Promise.all(['A','B'].map(side=>view(side)));
  await reopen();
  ({origin}=await start({browser:true,ancientsBrowserLab:true}));
  assert.deepEqual(await Promise.all(['A','B'].map(side=>view(side))),before);
  assert.equal((await request('C')).status,404);
 };
 const a0=await view('A'),b0=await view('B');
 assert.equal(a0.turn,'B');assert.equal(a0.diceModeAgreement.mode,'DIGITAL');
 for(const card of b0.yourHand)assert.equal(JSON.stringify(a0).includes(card.instanceId),false);
 for(const card of a0.yourHand)assert.equal(JSON.stringify(b0).includes(card.instanceId),false);
 await run('B','PROPOSE_SECTION_DICE_MODE_LAB',{mode:'PHYSICAL'});
 await reject('B','REVIEW_SECTION_DICE_MODE_LAB',{accept:true},'DICE_MODE_REVIEW_NOT_AVAILABLE');
 await run('A','REVIEW_SECTION_DICE_MODE_LAB',{accept:true});
 assert.equal((await view('A')).diceModeAgreement.mode,'PHYSICAL');
 // The other side has a real turn before A attacks.
 await run('B','PLAY_SECTION_CARD',{cardInstanceId:b0.yourHand[0].instanceId});
 await run('B','ASSIGN_SECTION_ORDERS',{unitIds:[],leaderIds:[]});
 await run('B','END_EXPERIMENTAL_TURN');
 const a=await view('A');
 assert.equal(a.turn,'A');
 const card=a.yourHand.find(c=>c.definitionId==='ORDER_2_CENTER');
 assert.ok(card);
 await run('A','PLAY_SECTION_CARD',{cardInstanceId:card.instanceId});
 await run('A','ASSIGN_SECTION_ORDERS',{unitIds:['a1'],leaderIds:[]});
 await run('A','MOVE_SECTION_FOOT_PATH_V2',{unitId:'a1',path:[{col:5,row:4}]});
 await run('A','FINISH_SECTION_MOVEMENT_LAB');
 // Restore the pending agreement, compensate and continue to a real outcome.
 const proposal=await run('A','REQUEST_MOVE_CORRECTION');
 await reconnect();
 assert.equal((await request('A','/commands',proposal)).body.code,'ALREADY_APPLIED');
 await run('B','ANSWER_MOVE_CORRECTION',{accept:true});
 assert.equal((await view('A')).board.find(u=>u.id==='a1').row,5);
 await run('A','MOVE_SECTION_FOOT_PATH_V2',{unitId:'a1',path:[{col:5,row:4}]});
 await run('A','FINISH_SECTION_MOVEMENT_LAB');
 const candidate=(await view('A')).combatLab.candidates.find(c=>c.attackerId==='a1'&&c.targetId==='b1');
 assert.equal(candidate?.kind,'CLOSE_PREVIEW');assert.equal(candidate.diceCount,5);
 await run('A','PREPARE_SECTION_CLOSE_LAB',{attackerId:'a1',targetId:'b1'});
 assert.equal((await view('B')).diceLab.canDeclineFirstStrike,true);
 await reconnect();
 await run('B','DECLINE_SECTION_FIRST_STRIKE_LAB');
 await reject('A','ROLL_SECTION_RANGED_DIGITAL_LAB',{},'DICE_MODE_MISMATCH');
 await run('A','DECLARE_SECTION_RANGED_PHYSICAL_LAB',{faces:Array(5).fill('LIGHT')});
 await reject('A','REVIEW_SECTION_RANGED_PHYSICAL_LAB',{accept:true},'PHYSICAL_REVIEW_NOT_AVAILABLE');
 await run('B','REVIEW_SECTION_RANGED_PHYSICAL_LAB',{accept:true});
 await run('A','FINALIZE_SECTION_RANGED_LAB');
 const defence=await view('B');
 assert.equal(defence.diceLab.blocks.b1,4);assert.equal(defence.diceLab.canAcceptBattleBack,true);
 await reject('A','ACCEPT_SECTION_BATTLE_BACK_LAB',{},'BATTLE_BACK_NOT_AVAILABLE');
 await run('B','ACCEPT_SECTION_BATTLE_BACK_LAB');
 const counter=await view('B');
 assert.equal(counter.turn,'A');assert.equal(counter.diceLab.combatSide,'B');
 assert.equal(counter.combatLab.plan.attackerId,'b1');assert.equal(counter.combatLab.plan.diceCount,5);
 const lethal=['HEAVY','HEAVY','HEAVY','HEAVY','LIGHT'];
 await run('B','DECLARE_SECTION_RANGED_PHYSICAL_LAB',{faces:lethal});
 await run('A','REVIEW_SECTION_RANGED_PHYSICAL_LAB',{accept:false});
 const disputed=await view('B');
 assert.equal(disputed.diceLab.blocks.a1,4);assert.equal(disputed.diceLab.victory.winner,null);
 assert.equal(disputed.diceLab.canRetryPhysical,true);
 await reconnect();
 await run('B','RETRY_SECTION_PHYSICAL_LAB');
 await run('B','DECLARE_SECTION_RANGED_PHYSICAL_LAB',{faces:lethal});
 const winning=await run('A','REVIEW_SECTION_RANGED_PHYSICAL_LAB',{accept:true});
 const finalA=await view('A'),finalB=await view('B');
 assert.equal(finalA.diceLab.victory.winner,'B');assert.equal(finalB.diceLab.victory.winner,'B');
 assert.equal(finalB.diceLab.banners.B,1);assert.equal(finalB.board.some(p=>p.id==='a1'),false);
 assert.equal(finalB.board.some(p=>p.id==='a2'),true);assert.equal(finalB.combatLab.plan,null);
 assert.equal(finalB.diceLab.last.attackKind,'BATTLE_BACK');
 const page=await request('B','/history?before=4');
 assert.equal(page.status,200);
 assert.deepEqual(page.body,{matchId:finalB.matchId,publicHistory:{total:revision,firstSequence:1,items:finalB.publicHistory.items.slice(0,3)}});
 assert.equal((await request('C','/history?before=4')).status,404);
 for(const query of ['','?before=0','?before=3&before=4','?before=3&actor=A','?before=9007199254740992'])
   assert.equal((await request('A','/history'+query)).status,400);
 assert.equal(finalA.publicHistory.total,revision);assert.deepEqual(finalA.publicHistory,finalB.publicHistory);
 assert.ok(finalA.publicHistory.items.some(e=>e.title==='Combate cuerpo a cuerpo preparado'&&e.details.includes('Atacante: a1')));
 assert.ok(finalA.publicHistory.items.some(e=>e.title==='Contraataque preparado'&&e.details.includes('Atacante: b1')));
 for(const card of finalB.yourHand)assert.equal(JSON.stringify(finalA).includes(card.instanceId),false);
 for(const card of finalA.yourHand)assert.equal(JSON.stringify(finalB).includes(card.instanceId),false);
 await reopen();
 const second=await start({browser:true,ancientsBrowserLab:true});
 assert.deepEqual(await view('A',second.origin),finalA);
 assert.deepEqual(await view('B',second.origin),finalB);
 const retry=await request('A','/commands',winning,second.origin);
 assert.equal(retry.status,200);assert.equal(retry.body.code,'ALREADY_APPLIED');assert.equal(retry.body.revision,revision);
 const conflict=await request('A','/commands',{...winning,accept:false},second.origin);
 assert.equal(conflict.status,409);assert.equal(conflict.body.code,'IDEMPOTENCY_KEY_REUSED');
 const denied=await request('B','/commands',command('END_EXPERIMENTAL_TURN'),second.origin);
 assert.equal(denied.status,409);assert.equal(denied.body.code,'MATCH_FINISHED');
 assert.deepEqual(await view('A',second.origin),finalA);
 assert.deepEqual(await view('B',second.origin),finalB);
 assert.equal((await request('C','',undefined,second.origin)).status,404);
},{createReadyMatch:false}));
