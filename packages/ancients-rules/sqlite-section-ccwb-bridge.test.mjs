import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSqliteAncientsSectionBridge as create,hasExperimentalSectionHistory as hasMode} from './sqlite-section-ccwb-bridge.mjs';
import {precheckStagedAncientsMovement} from './staged-movement-preflight.mjs';

const MATCH='123e4567-e89b-42d3-a456-426614174000';
const setup=()=>({cardInstances:[
 {instanceId:'a_card_left',definitionId:'ORDER_2_LEFT'},
 {instanceId:'b_card_right',definitionId:'ORDER_2_RIGHT'},
 {instanceId:'c_card_left',definitionId:'ORDER_3_LEFT'},
 {instanceId:'d_card_right',definitionId:'ORDER_3_RIGHT'},
 {instanceId:'e_card_left',definitionId:'ORDER_4_LEFT'},
 {instanceId:'f_card_right',definitionId:'ORDER_4_RIGHT'}],
 handSizes:{A:2,B:2},startingSide:'A',randomIndex:()=>0,
 board:{units:[{id:'unitA',side:'A',col:2,row:4},{id:'unitB',side:'B',col:10,row:4}],leaders:[]},
 sectorCells:{'2,4':['LEFT'],'10,4':['RIGHT']}
});
function fixture(fn){
 const dir=mkdtempSync(join(tmpdir(),'ccw-ccwb-section-'));
 const file=join(dir,'match.sqlite'),clients=[];
 const connect=()=>{
  const db=new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=4000; PRAGMA foreign_keys=ON');
  db.exec([
    'CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY,handle TEXT NOT NULL UNIQUE,salt TEXT NOT NULL,password_hash TEXT NOT NULL)',
    'CREATE TABLE IF NOT EXISTS sessions (token_digest TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES accounts(id),expires_at INTEGER NOT NULL)',
    'CREATE TABLE IF NOT EXISTS matches (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES accounts(id),guest_id TEXT REFERENCES accounts(id),lobby_revision INTEGER NOT NULL DEFAULT 0,game_revision INTEGER NOT NULL DEFAULT 0,private_state TEXT NOT NULL,CHECK(guest_id IS NULL OR guest_id<>owner_id))',
    'CREATE TABLE IF NOT EXISTS invitations (id TEXT PRIMARY KEY,match_id TEXT NOT NULL REFERENCES matches(id),token_digest TEXT NOT NULL UNIQUE,target_handle TEXT NOT NULL,expires_at INTEGER NOT NULL,status TEXT NOT NULL)',
    'CREATE INDEX IF NOT EXISTS invitations_by_match ON invitations(match_id)',
    'CREATE TABLE IF NOT EXISTS game_events (match_id TEXT NOT NULL REFERENCES matches(id),sequence INTEGER NOT NULL,visibility TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(match_id,sequence))',
    'CREATE TABLE IF NOT EXISTS game_commands (match_id TEXT NOT NULL REFERENCES matches(id),actor TEXT NOT NULL,idem_key TEXT NOT NULL,signature TEXT NOT NULL,committed_revision INTEGER NOT NULL,PRIMARY KEY(match_id,actor,idem_key))'
  ].join(';')+';');
  const atomic=work=>{db.exec('BEGIN IMMEDIATE');try{const r=work();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
  const getRow=id=>db.prepare('SELECT * FROM matches WHERE id=?').get(id);
  const bridge=create({db,matchId:MATCH,getRow,atomic});
  const ctx={db,bridge,getRow,atomic,close:()=>db.close()};clients.push(ctx);return ctx;
 };
 try{
  const root=connect();
  root.db.prepare('INSERT INTO accounts(id,handle,salt,password_hash) VALUES(?,?,?,?)').run('alice','alice','sample','sample');
  root.db.prepare('INSERT INTO accounts(id,handle,salt,password_hash) VALUES(?,?,?,?)').run('bob','bob','sample','sample');
  root.db.prepare('INSERT INTO matches(id,owner_id,guest_id,private_state) VALUES(?,?,?,?)')
    .run(MATCH,'alice','bob',JSON.stringify({schemaVersion:1,matchId:MATCH,status:'ACTIVE',turn:'A',board:[],hands:{A:['LEGACY_A'],B:['LEGACY_B']},deck:['LEGACY_FUTURE']}));
  return fn({root,connect});
 }finally{for(const x of clients.reverse())try{x.close()}catch{}rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:50});}
}
const req=(type,revision,extra={},key='section_lab_'+type+'_'+revision)=>({actor:'A',type,expectedRevision:revision,idempotencyKey:key,...extra});
function play(ctx){const card=ctx.bridge.view('A').yourHand[0].instanceId;
 const request=req('PLAY_SECTION_CARD',0,{cardInstanceId:card});
 assert.equal(ctx.bridge.dispatch(request).code,'SECTION_LAB_APPLIED');return request;}
function order(ctx){const request=req('ASSIGN_SECTION_ORDERS',1,{unitIds:['unitA'],leaderIds:[]});
 assert.equal(ctx.bridge.dispatch(request).code,'SECTION_LAB_APPLIED');return request;}

test('CCWB: opt-in uses canonical six-table names without migrations',()=>fixture(({root})=>{
 assert.equal(hasMode(root.getRow(MATCH)),false);
 assert.equal(root.bridge.initialize('A',setup()).code,'SECTION_LAB_INITIALIZED');
 assert.equal(hasMode(root.getRow(MATCH)),true);
 assert.deepEqual(root.db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(x=>x.name),
  ['accounts','game_commands','game_events','invitations','matches','sessions']);
 assert.equal(root.getRow(MATCH).game_revision,0);
 assert.equal(root.getRow(MATCH).lobby_revision,1);
}));
test('CCWB: initialization is owner-only and exclusive with synthetic deck',()=>fixture(({root})=>{
 assert.equal(root.bridge.initialize('B',setup()).code,'FORBIDDEN');
 root.db.prepare('UPDATE matches SET private_state=?').run(JSON.stringify({schemaVersion:1,matchId:MATCH,board:[],commandSession:{}}));
 assert.equal(root.bridge.initialize('A',setup()).code,'SECTION_LAB_NOT_AVAILABLE');
}));
test('CCWB: second initialization cannot replace private hand or state',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());const state=root.getRow(MATCH).private_state;
 assert.equal(root.bridge.initialize('A',setup()).code,'SECTION_LAB_NOT_AVAILABLE');
 assert.equal(root.getRow(MATCH).private_state,state);
}));
test('CCWB: private hands, legacy fixture secrets and deck are never projected',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());
 const state=JSON.parse(root.getRow(MATCH).private_state),s=state.ancientsSectionHistoryLab.state;
 const a=JSON.stringify(root.bridge.view('A')),b=JSON.stringify(root.bridge.view('B'));
 for(const c of [...s.hands.B,...s.drawPile])assert.equal(a.includes(c.instanceId),false);
 for(const c of [...s.hands.A,...s.drawPile])assert.equal(b.includes(c.instanceId),false);
 for(const text of ['LEGACY_A','LEGACY_B','LEGACY_FUTURE']){
  assert.equal(a.includes(text),false);assert.equal(b.includes(text),false);
 }
 assert.equal(root.bridge.view('C'),null);
}));
test('CCWB: card and orders persist atomically as private log and public events',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());play(root);order(root);
 assert.equal(root.bridge.view('A').revision,2);
 assert.equal(root.bridge.view('A').ordersStaged,true);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_events').get().n,2);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_commands').get().n,2);
 const state=JSON.parse(root.getRow(MATCH).private_state).ancientsSectionHistoryLab;
 assert.equal(state.commands.length,2);assert.equal(state.state.revision,2);
 for(const row of root.db.prepare('SELECT visibility,payload FROM game_events').all()){
  assert.equal(row.visibility,'public');
  assert.equal(row.payload.includes('unitA'),false);
  assert.equal(row.payload.includes('card_a_left'),false);
 }
}));
test('CCWB: repeat same request is idempotent, changed payload is not',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());const original=play(root);
 assert.equal(root.bridge.dispatch(original).code,'ALREADY_APPLIED');
 assert.equal(root.bridge.dispatch({...original,cardInstanceId:'another'}).code,'IDEMPOTENCY_KEY_REUSED');
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_events').get().n,1);
}));
test('CCWB: separate connections serialize updates and reject stale revision',()=>fixture(({root,connect})=>{
 root.bridge.initialize('A',setup());const second=connect();const card=root.bridge.view('A').yourHand[0].instanceId;
 play(root);
 const stale=second.bridge.dispatch(req('PLAY_SECTION_CARD',0,{cardInstanceId:card},'other_second_key'));
 assert.equal(stale.code,'STALE_REVISION');
 assert.equal(second.bridge.view('A').revision,1);
}));
test('CCWB: unknown commands, oversized keys and extra authority fields fail closed',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());
 for(const invalid of [
  req('pass_demo_turn',0),req('__proto__',0),req('constructor',0),
  req('toString',0),req('PLAY_SECTION_CARD',0,{cardInstanceId:'x',hands:{A:[]}}),
  {...req('PLAY_SECTION_CARD',0,{cardInstanceId:'x'}),idempotencyKey:'short'}
 ])assert.equal(root.bridge.dispatch(invalid).code,'INVALID_SECTION_LAB_COMMAND');
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_commands').get().n,0);
}));
test('CCWB: rejection of invalid orders does not mutate persisted state',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());play(root);
 const before=root.getRow(MATCH);
 assert.equal(root.bridge.dispatch(req('ASSIGN_SECTION_ORDERS',1,{unitIds:['unitB'],leaderIds:[]})).code,'INVALID_ORDER_IDENTITIES');
 assert.deepEqual(root.getRow(MATCH),before);
}));
test('CCWB: event tampering blocks all reads and new commands',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());play(root);
 root.db.prepare('UPDATE game_events SET payload=?').run('{}');
 assert.throws(()=>root.bridge.view('A'),/SECTION_CCWB_HISTORY_TAMPERED/);
 assert.throws(()=>root.bridge.dispatch(req('END_EXPERIMENTAL_TURN',1)),/SECTION_CCWB_HISTORY_TAMPERED/);
}));
test('CCWB: deleted idempotency row blocks replay and does not grant new turn',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());play(root);
 root.db.exec('DELETE FROM game_commands');
 assert.throws(()=>root.bridge.view('B'),/SECTION_CCWB_EVENT_COUNT/);
}));
test('CCWB: changing only persisted private snapshot cannot rewrite event history',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());play(root);
 const row=root.getRow(MATCH),state=JSON.parse(row.private_state);
 state.ancientsSectionHistoryLab.state.hands.A=[];
 root.db.prepare('UPDATE matches SET private_state=?').run(JSON.stringify(state));
 assert.throws(()=>root.bridge.view('A'),/SECTION_CCWB_SNAPSHOT_DRIFT/);
}));
test('CCWB: lab turn-ending command has no combat effects and turns swap',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());play(root);order(root);
 const result=root.bridge.dispatch(req('END_EXPERIMENTAL_TURN',2));
 assert.equal(result.code,'SECTION_LAB_APPLIED');assert.equal(result.view.turn,'B');
 assert.equal(result.combatResolved,false);assert.equal(result.view.attackAuthorized,false);
 assert.equal(root.bridge.view('B').opponentCardCount,2);
}));
test('CCWB: transaction rolls back state and idempotency after failed public event insert',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());
 const card=root.bridge.view('A').yourHand[0].instanceId;
 const before=root.getRow(MATCH);
 root.db.exec("CREATE TRIGGER fail_section_event BEFORE INSERT ON game_events BEGIN SELECT RAISE(ABORT, 'SIMULATED_EVENT_FAILURE'); END;");
 assert.throws(()=>root.bridge.dispatch(req('PLAY_SECTION_CARD',0,{cardInstanceId:card})),/SIMULATED_EVENT_FAILURE/);
 assert.deepEqual(root.getRow(MATCH),before);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_commands').get().n,0);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_events').get().n,0);
 root.db.exec('DROP TRIGGER fail_section_event');
 assert.equal(root.bridge.dispatch(req('PLAY_SECTION_CARD',0,{cardInstanceId:card})).code,'SECTION_LAB_APPLIED');
}));

test('CCWB: changing a persisted idempotency key cannot pass journal verification',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());play(root);
 const before=JSON.parse(root.getRow(MATCH).private_state).ancientsSectionHistoryLab.commands[0];
 assert.equal(typeof before.idempotencyKey,'string');
 root.db.prepare('UPDATE game_commands SET idem_key=? WHERE match_id=?').run('altered_section_key_0001',MATCH);
 assert.throws(()=>root.bridge.view('A'),/SECTION_CCWB_HISTORY_TAMPERED/);
 assert.throws(()=>root.bridge.dispatch(req('ASSIGN_SECTION_ORDERS',1,{unitIds:['unitA'],leaderIds:[]})),
   /SECTION_CCWB_HISTORY_TAMPERED/);
}));

test('CCWB: older keyless lab commands remain readable with explicit legacy limitation',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());play(root);
 const state=JSON.parse(root.getRow(MATCH).private_state);
 // Simulate a genuinely older (pre-v2) database, not only a key deletion:
 // old rows stored an unversioned JSON signature.
 const first=state.ancientsSectionHistoryLab.commands[0];
 const {idempotencyKey,...legacyCommand}=first;
 delete state.ancientsSectionHistoryLab.commands[0].idempotencyKey;
 root.db.prepare('UPDATE game_commands SET signature=? WHERE match_id=?')
   .run(JSON.stringify(legacyCommand),MATCH);
 root.db.prepare('UPDATE matches SET private_state=? WHERE id=?').run(JSON.stringify(state),MATCH);
 assert.equal(root.bridge.view('A').revision,1);
 const cardRequest=req('PLAY_SECTION_CARD',0,{cardInstanceId:legacyCommand.cardInstanceId});
 assert.equal(root.bridge.dispatch(cardRequest).code,'ALREADY_APPLIED');
 order(root);
 const stored=JSON.parse(root.getRow(MATCH).private_state).ancientsSectionHistoryLab.commands;
 assert.equal(Object.hasOwn(stored[0],'idempotencyKey'),false);
 assert.equal(stored[1].idempotencyKey,'section_lab_ASSIGN_SECTION_ORDERS_1');
 assert.equal(root.bridge.view('A').revision,2);
}));

test('CCWB: persisted idempotency metadata remains private to the journal',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());play(root);
 const journal=JSON.parse(root.getRow(MATCH).private_state).ancientsSectionHistoryLab;
 const key=journal.commands[0].idempotencyKey;
 assert.equal(typeof key,'string');
 for(const v of [root.bridge.view('A'),root.bridge.view('B'),
   ...root.db.prepare('SELECT payload FROM game_events').all().map(x=>JSON.parse(x.payload))]){
   assert.equal(JSON.stringify(v).includes(key),false);
 }
}));

test('CCWB v2: new persisted signature binds the idempotency key',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());play(root);
 const row=root.db.prepare('SELECT idem_key,signature FROM game_commands WHERE match_id=?').get(MATCH);
 assert.ok(row.signature.startsWith('CCW_SECTION_COMMAND_V2:'));
 assert.ok(row.signature.includes(row.idem_key));
 assert.equal(root.bridge.view('B').revision,1);
}));

test('CCWB v2: deleting journal key alone fails closed, including retries',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());
 const request=play(root);
 const row=root.getRow(MATCH),state=JSON.parse(row.private_state);
 delete state.ancientsSectionHistoryLab.commands[0].idempotencyKey;
 root.db.prepare('UPDATE matches SET private_state=? WHERE id=?').run(JSON.stringify(state),MATCH);
 assert.throws(()=>root.bridge.view('A'),/SECTION_CCWB_HISTORY_TAMPERED/);
 assert.throws(()=>root.bridge.dispatch(request),/SECTION_CCWB_HISTORY_TAMPERED/);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_commands').get().n,1);
}));

test('CCWB v2: idempotent retry works with new versioned signature',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());
 const request=play(root);
 assert.equal(root.bridge.dispatch(request).code,'ALREADY_APPLIED');
 assert.equal(root.bridge.dispatch({...request,cardInstanceId:'forged_card'}).code,'IDEMPOTENCY_KEY_REUSED');
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_events').get().n,1);
}));

test('CCWB v2: legacy entry followed by a new entry uses stronger signature',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());play(root);
 const row=root.getRow(MATCH),state=JSON.parse(row.private_state);
 const {idempotencyKey,...oldCommand}=state.ancientsSectionHistoryLab.commands[0];
 delete state.ancientsSectionHistoryLab.commands[0].idempotencyKey;
 root.db.prepare('UPDATE matches SET private_state=? WHERE id=?').run(JSON.stringify(state),MATCH);
 root.db.prepare('UPDATE game_commands SET signature=? WHERE match_id=?')
   .run(JSON.stringify(oldCommand),MATCH);
 order(root);
 const signatures=root.db.prepare('SELECT signature FROM game_commands ORDER BY committed_revision')
   .all().map(x=>x.signature);
 assert.equal(signatures[0],JSON.stringify(oldCommand));
 assert.ok(signatures[1].startsWith('CCW_SECTION_COMMAND_V2:'));
 assert.equal(root.bridge.view('B').revision,2);
}));

test('CCWB: initialization authorization runs inside SQLite write transaction',()=>fixture(({root})=>{
 let checked=0;
 const denied=root.bridge.initialize('A',setup(),()=>{
   checked++;
   assert.equal(root.db.isTransaction,true);
   return {status:401,code:'UNAUTHENTICATED'};
 });
 assert.equal(denied.code,'UNAUTHENTICATED');
 assert.equal(checked,1);
 assert.equal(hasMode(root.getRow(MATCH)),false);
 assert.equal(root.getRow(MATCH).lobby_revision,0);
 assert.equal(root.db.prepare('SELECT COUNT(*) AS n FROM game_events').get().n,0);
 assert.equal(root.bridge.initialize('A',setup()).code,'SECTION_LAB_INITIALIZED');
}));

test('CCWB: revoked session guard prevents all command writes and idempotency rows',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());
 const card=root.bridge.view('A').yourHand[0].instanceId;
 const request=req('PLAY_SECTION_CARD',0,{cardInstanceId:card},'revoked_section_0001');
 const before=root.getRow(MATCH);
 let checked=0;
 const denied=root.bridge.dispatch(request,()=>{
   checked++;
   assert.equal(root.db.isTransaction,true);
   return {status:401,code:'UNAUTHENTICATED'};
 });
 assert.equal(denied.code,'UNAUTHENTICATED');
 assert.equal(checked,1);
 assert.deepEqual(root.getRow(MATCH),before);
 assert.equal(root.db.prepare('SELECT COUNT(*) AS n FROM game_events').get().n,0);
 assert.equal(root.db.prepare('SELECT COUNT(*) AS n FROM game_commands').get().n,0);
 assert.equal(root.bridge.dispatch(request).code,'SECTION_LAB_APPLIED');
}));

test('CCWB: passing authorization guard is checked exactly once inside transaction',()=>fixture(({root})=>{
 let calls=0;
 assert.equal(root.bridge.initialize('A',setup(),()=>{
   assert.equal(root.db.isTransaction,true);
   calls++;
   return true;
 }).status,201);
 const card=root.bridge.view('A').yourHand[0].instanceId;
 const request=req('PLAY_SECTION_CARD',0,{cardInstanceId:card},'authorized_once_0001');
 assert.equal(root.bridge.dispatch(request,()=>{
   assert.equal(root.db.isTransaction,true);
   calls++;
   return true;
 }).status,200);
 assert.equal(calls,2);
 assert.equal(root.bridge.view('A').revision,1);
}));

test('CCWB: staged movement screen reads private persisted orders without mutations',()=>fixture(({root})=>{
 root.bridge.initialize('A',setup());play(root);order(root);
 const rowBefore=root.getRow(MATCH);
 const eventsBefore=root.db.prepare('SELECT * FROM game_events ORDER BY sequence').all();
 const commandsBefore=root.db.prepare('SELECT * FROM game_commands ORDER BY committed_revision').all();
 const state=JSON.parse(rowBefore.private_state).ancientsSectionHistoryLab.state;
 const trusted={unitTypes:{unitA:'LIGHT_INFANTRY',unitB:'HEAVY_INFANTRY'},terrain:[]};
 const proposal=precheckStagedAncientsMovement({
   state,actor:'A',expectedRevision:2,unitId:'unitA',
   path:[{col:3,row:4}],serverContext:trusted
 });
 assert.equal(proposal.status,'CANDIDATE');
 assert.equal(proposal.movementAuthorized,false);
 assert.equal(proposal.attackAuthorized,false);
 assert.equal(proposal.stateChanged,false);
 const denied=precheckStagedAncientsMovement({
   state,actor:'A',expectedRevision:2,unitId:'unitB',
   path:[{col:9,row:4}],serverContext:trusted
 });
 assert.equal(denied.reason,'UNIT_NOT_ORDERED');
 assert.deepEqual(root.getRow(MATCH),rowBefore);
 assert.deepEqual(root.db.prepare('SELECT * FROM game_events ORDER BY sequence').all(),eventsBefore);
 assert.deepEqual(root.db.prepare('SELECT * FROM game_commands ORDER BY committed_revision').all(),commandsBefore);
 assert.equal(root.bridge.view('A').revision,2);
 assert.equal(root.bridge.view('B').revision,2);
}));

const footSetup=()=>{
 const c=setup();
 c.sectorCells=Object.fromEntries(Array.from({length:117},(_,i)=>{
  const col=Math.floor(i/9),row=i%9;
  return [col+','+row,[col<4?'LEFT':col>8?'RIGHT':'CENTER']];
 }));
 c.movementUnitTypes={unitA:'LIGHT_INFANTRY',unitB:'HEAVY_INFANTRY'};
 return c;
};

test('CCWB: committed LAB foot path atomically updates board, event, key and full replay',()=>fixture(({root,connect})=>{
 assert.equal(root.bridge.initialize('A',footSetup()).code,'SECTION_LAB_INITIALIZED');
 play(root);order(root);
 const move=req('MOVE_SECTION_FOOT_PATH_V2',2,{unitId:'unitA',
  path:[{col:3,row:4},{col:4,row:4}]},'foot_move_lab_0001');
 const applied=root.bridge.dispatch(move);
 assert.equal(applied.code,'SECTION_LAB_APPLIED');
 assert.equal(applied.movementAppliedInLab,true);
 assert.equal(applied.officialMovementAuthorized,false);
 assert.equal(applied.view.revision,3);
 assert.deepEqual(applied.view.movedUnitIds,['unitA']);
 assert.equal(applied.view.board.find(u=>u.id==='unitA').col,4);
 const third=root.db.prepare('SELECT visibility,payload FROM game_events WHERE match_id=? AND sequence=3').get(MATCH);
 assert.equal(third.visibility,'public');
 const event=JSON.parse(third.payload);
 assert.equal(event.kind,'SECTION_FOOT_PATH_APPLIED_LAB');
 assert.equal(event.unitId,'unitA');
 assert.equal(Object.hasOwn(event,'unitTypes'),false);
 assert.equal(JSON.stringify(event).includes('card_'),false);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_commands WHERE match_id=?').get(MATCH).n,3);
 const other=connect();
 assert.equal(other.bridge.view('B').board.find(u=>u.id==='unitA').col,4);
 assert.equal(other.bridge.dispatch(move).code,'ALREADY_APPLIED');
 assert.equal(other.bridge.dispatch({...move,path:[{col:3,row:4}]}).code,'IDEMPOTENCY_KEY_REUSED');
 assert.equal(other.bridge.dispatch(req('MOVE_SECTION_FOOT_PATH_V2',2,{
  unitId:'unitA',path:[{col:3,row:4}]
 },'foot_move_lab_0002')).code,'STALE_REVISION');
 assert.equal(root.getRow(MATCH).game_revision,3);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_events WHERE match_id=?').get(MATCH).n,3);
}));

test('CCWB: a rejected laboratory movement writes no event or command',()=>fixture(({root})=>{
 root.bridge.initialize('A',footSetup());play(root);order(root);
 const before=root.getRow(MATCH).private_state;
 const rejected=root.bridge.dispatch(req('MOVE_SECTION_FOOT_PATH_V2',2,{
  unitId:'unitB',path:[{col:9,row:4}]
 },'foot_move_lab_0003'));
 assert.equal(rejected.status,409);
 assert.equal(root.getRow(MATCH).game_revision,2);
 assert.equal(root.getRow(MATCH).private_state,before);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_events WHERE match_id=?').get(MATCH).n,2);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_commands WHERE match_id=?').get(MATCH).n,2);
}));

test('CCWB: server-owned forest blocks through-movement without any SQLite write',()=>fixture(({root,connect})=>{
 const c=footSetup();
 c.movementTerrain=[{col:3,row:4,kind:'FOREST'}];
 assert.equal(root.bridge.initialize('A',c).code,'SECTION_LAB_INITIALIZED');
 play(root);order(root);
 const before=root.getRow(MATCH);
 const forbidden=root.bridge.dispatch(req('MOVE_SECTION_FOOT_PATH_V2',2,{
  unitId:'unitA',path:[{col:3,row:4},{col:4,row:4}]
 },'foot_forest_long_0001'));
 assert.equal(forbidden.code,'MUST_STOP_ON_FOREST_ENTRY');
 assert.equal(root.getRow(MATCH).private_state,before.private_state);
 assert.equal(root.getRow(MATCH).game_revision,2);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_events WHERE match_id=?').get(MATCH).n,2);
 const accepted=root.bridge.dispatch(req('MOVE_SECTION_FOOT_PATH_V2',2,{
  unitId:'unitA',path:[{col:3,row:4}]
 },'foot_forest_stop_0001'));
 assert.equal(accepted.code,'SECTION_LAB_APPLIED');
 assert.equal(accepted.view.board.find(u=>u.id==='unitA').col,3);
 assert.equal(accepted.view.terrain[0].kind,'FOREST');
 const second=connect().bridge.view('B');
 assert.equal(second.board.find(u=>u.id==='unitA').col,3);
 const last=root.db.prepare('SELECT payload FROM game_events WHERE match_id=? AND sequence=3').get(MATCH);
 assert.equal(JSON.parse(last.payload).destinationTerrain,'FOREST');
}));

test('CCWB: mounted path writes one replayable SQLite event, revision and command',()=>fixture(({root,connect})=>{
 const c=footSetup();c.movementUnitTypes.unitA='LIGHT_CAVALRY';
 root.bridge.initialize('A',c);play(root);order(root);
 const move=req('MOVE_SECTION_MOUNTED_PATH_V1',2,{unitId:'unitA',
  path:[{col:3,row:4},{col:4,row:4},{col:5,row:4},{col:6,row:4}]
 },'mounted_path_lab_001');
 const r=root.bridge.dispatch(move);
 assert.equal(r.code,'SECTION_LAB_APPLIED');
 assert.equal(r.movementAppliedInLab,true);
 assert.equal(r.officialMovementAuthorized,false);
 assert.equal(r.view.board.find(u=>u.id==='unitA').col,6);
 assert.deepEqual(r.view.movedUnitIds,['unitA']);
 assert.equal(root.getRow(MATCH).game_revision,3);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_events WHERE match_id=?').get(MATCH).n,3);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_commands WHERE match_id=?').get(MATCH).n,3);
 const event=JSON.parse(root.db.prepare('SELECT payload FROM game_events WHERE match_id=? AND sequence=3')
  .get(MATCH).payload);
 assert.equal(event.kind,'SECTION_MOUNTED_PATH_APPLIED_LAB');
 assert.equal(event.unitId,'unitA');
 assert.equal(event.battleAfterMovement,'POSSIBLE');
 const reopened=connect();
 assert.equal(reopened.bridge.view('B').board.find(u=>u.id==='unitA').col,6);
 assert.equal(reopened.bridge.dispatch(move).code,'ALREADY_APPLIED');
 assert.equal(reopened.bridge.dispatch({...move,path:[{col:3,row:4}]}).code,'IDEMPOTENCY_KEY_REUSED');
 assert.equal(reopened.bridge.dispatch(req('MOVE_SECTION_MOUNTED_PATH_V1',2,{
  unitId:'unitA',path:[{col:3,row:4}]
 },'mounted_path_lab_002')).code,'STALE_REVISION');
}));

test('CCWB: mounted terrain rejection preserves all persisted rows',()=>fixture(({root})=>{
 const c=footSetup();
 c.movementUnitTypes.unitA='LIGHT_CAVALRY';
 c.movementTerrain=[{col:3,row:4,kind:'FOREST'}];
 root.bridge.initialize('A',c);play(root);order(root);
 const before=root.getRow(MATCH).private_state;
 const rejected=root.bridge.dispatch(req('MOVE_SECTION_MOUNTED_PATH_V1',2,{
  unitId:'unitA',path:[{col:3,row:4},{col:4,row:4}]
 },'mounted_path_lab_003'));
 assert.equal(rejected.code,'MUST_STOP_ON_FOREST_ENTRY');
 assert.equal(root.getRow(MATCH).private_state,before);
 assert.equal(root.getRow(MATCH).game_revision,2);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_events WHERE match_id=?').get(MATCH).n,2);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_commands WHERE match_id=?').get(MATCH).n,2);
}));

test('CCWB: ordered leader move persists atomically and binds idempotent retry',()=>fixture(({root,connect})=>{
 const c=footSetup();
 c.enableLeaderLab=true;
 c.board.leaders=[{id:'leaderA',side:'A',col:2,row:4}];
 assert.equal(root.bridge.initialize('A',c).code,'SECTION_LAB_INITIALIZED');
 play(root);
 const orderRequest=req('ASSIGN_SECTION_ORDERS',1,{
  unitIds:['unitA'],leaderIds:['leaderA']
 },'section_leader_order_0001');
 assert.equal(root.bridge.dispatch(orderRequest).code,'SECTION_LAB_APPLIED');
 const command=req('MOVE_SECTION_LEADER_PATH_V1',2,{
  leaderId:'leaderA',path:[{col:2,row:3}]
 },'section_leader_move_0001');
 const applied=root.bridge.dispatch(command);
 assert.equal(applied.code,'SECTION_LAB_APPLIED');
 assert.equal(applied.movementAppliedInLab,true);
 assert.deepEqual(applied.view.movedLeaderIds,['leaderA']);
 assert.equal(applied.view.leaders[0].row,3);
 const saved=root.db.prepare('SELECT visibility,payload FROM game_events WHERE match_id=? AND sequence=3')
  .get(MATCH);
 assert.equal(saved.visibility,'public');
 assert.equal(JSON.parse(saved.payload).kind,'SECTION_LEADER_PATH_APPLIED_LAB');
 assert.equal(JSON.stringify(saved).includes('card_'),false);
 const next=connect();
 assert.equal(next.bridge.view('B').leaders[0].row,3);
 assert.equal(next.bridge.dispatch(command).code,'ALREADY_APPLIED');
 assert.equal(next.bridge.dispatch({...command,path:[{col:3,row:3}]}).code,'IDEMPOTENCY_KEY_REUSED');
 assert.equal(next.bridge.dispatch(req('MOVE_SECTION_LEADER_PATH_V1',3,{
  leaderId:'leaderA',path:[{col:3,row:3}]
 },'section_leader_move_0002')).code,'LEADER_ALREADY_MOVED');
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_events WHERE match_id=?').get(MATCH).n,3);
}));

test('CCWB: ranged preparation is replayable, server-derived and idempotent',()=>fixture(({root,connect})=>{
 const c=footSetup();
 c.enableCombatLab=true;c.board.units[1].col=4;
 assert.equal(root.bridge.initialize('A',c).code,'SECTION_LAB_INITIALIZED');
 play(root);order(root);
 const close=req('FINISH_SECTION_MOVEMENT_LAB',2,{},'section_close_move_001');
 assert.equal(root.bridge.dispatch(close).code,'SECTION_LAB_APPLIED');
 assert.deepEqual(root.bridge.view('B').combatLab.candidates,[]);
 const attack=req('PREPARE_SECTION_RANGED_LAB',3,{
  attackerId:'unitA',targetId:'unitB'
 },'section_prepare_shot_001');
 assert.equal(root.bridge.dispatch({...attack,diceCount:99}).status,400);
 const before=root.getRow(MATCH);
 assert.equal(before.game_revision,3);
 const applied=root.bridge.dispatch(attack);
 assert.equal(applied.code,'SECTION_LAB_APPLIED');
 assert.equal(applied.combatResolved,false);
 assert.equal(applied.view.combatLab.plan.diceCount,2);
 const second=connect();
 assert.equal(second.bridge.view('B').combatLab.plan.diceCount,2);
 assert.equal(second.bridge.dispatch(attack).code,'ALREADY_APPLIED');
 assert.equal(second.bridge.dispatch({...attack,targetId:'unitA'}).code,'IDEMPOTENCY_KEY_REUSED');
 assert.equal(second.bridge.dispatch(req('END_EXPERIMENTAL_TURN',4)).code,'COMBAT_PLAN_PENDING');
 const event=root.db.prepare('SELECT payload FROM game_events WHERE match_id=? AND sequence=4').get(MATCH);
 assert.equal(JSON.parse(event.payload).kind,'SECTION_RANGED_PREPARED_LAB');
 assert.equal(root.getRow(MATCH).game_revision,4);
 assert.equal(second.bridge.view('B').publicHistory.items.at(-1).title,'Disparo preparado');
 // The pre-V67 serializer wrote the preview discriminator. Reopen using a
 // fresh connection, verify the historical form and retry without rewriting.
 const legacy={...JSON.parse(event.payload),kind:'RANGED_PREVIEW'};
 const rewrite=root.db.prepare('UPDATE game_events SET payload=? WHERE match_id=? AND sequence=4');
 rewrite.run(JSON.stringify(legacy),MATCH);
 const third=connect();
 assert.deepEqual(third.bridge.view('B'),second.bridge.view('B'));
 assert.equal(third.bridge.dispatch(attack).code,'ALREADY_APPLIED');
 assert.equal(root.db.prepare('SELECT payload FROM game_events WHERE match_id=? AND sequence=4').get(MATCH).payload,JSON.stringify(legacy));
 // Compatibility must not relax the remaining replay checks.
 rewrite.run(JSON.stringify({...legacy,diceCount:99}),MATCH);
 assert.throws(()=>third.bridge.view('B'),/SECTION_CCWB_HISTORY_TAMPERED/);
 rewrite.run(JSON.stringify({...legacy,kind:'CLOSE_PREVIEW'}),MATCH);
 assert.throws(()=>third.bridge.view('B'),/SECTION_CCWB_HISTORY_TAMPERED/);
}));

test('CCWB dice: physical declaration, opponent review and nonlethal hits survive reopen and idempotent retry',()=>fixture(({root,connect})=>{
 const c=footSetup();c.enableCombatLab=true;c.enableDiceLab=true;c.board.units[1].col=4;
 assert.equal(root.bridge.initialize('A',c).code,'SECTION_LAB_INITIALIZED');
 play(root);order(root);
 const dispatch=(type,revision,fields={},key='dice_'+type+'_'+revision)=>
   root.bridge.dispatch(req(type,revision,fields,key));
 assert.equal(dispatch('FINISH_SECTION_MOVEMENT_LAB',2).code,'SECTION_LAB_APPLIED');
 assert.equal(dispatch('PREPARE_SECTION_RANGED_LAB',3,{attackerId:'unitA',targetId:'unitB'}).code,'SECTION_LAB_APPLIED');
 assert.equal(dispatch('ROLL_SECTION_RANGED_DIGITAL_LAB',4,{faces:['HEAVY','HEAVY']}).status,400);
 const declare=req('DECLARE_SECTION_RANGED_PHYSICAL_LAB',4,{faces:['HEAVY','HEAVY']},'dice_physical_001');
 assert.equal(root.bridge.dispatch(declare).code,'SECTION_LAB_APPLIED');
 const next=connect();
 assert.equal(next.bridge.view('B').diceLab.canReview,true);
 assert.equal(next.bridge.dispatch(declare).code,'ALREADY_APPLIED');
 assert.equal(next.bridge.dispatch(req('REVIEW_SECTION_RANGED_PHYSICAL_LAB',5,{actor:'B',accept:true},'dice_review_001')).code,'SECTION_LAB_APPLIED');
 const finish=req('FINALIZE_SECTION_RANGED_LAB',6,{},'dice_finish_001');
 const applied=next.bridge.dispatch(finish);
 assert.equal(applied.code,'SECTION_LAB_APPLIED');
 assert.equal(applied.view.board.find(u=>u.id==='unitB').blocksRemaining,2);
 assert.equal(root.bridge.dispatch(finish).code,'ALREADY_APPLIED');
 assert.equal(root.bridge.view('B').diceLab.blocks.unitB,2);
 assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_events WHERE match_id=?').get(MATCH).n,7);
 const stored=JSON.parse(root.getRow(MATCH).private_state).ancientsSectionHistoryLab.initial.diceLab.key;
 for(const side of ['A','B'])assert.equal(JSON.stringify(root.bridge.view(side)).includes(stored),false);
 assert.equal(root.db.prepare('SELECT payload FROM game_events WHERE match_id=? AND sequence=7').get(MATCH).payload.includes(stored),false);
}));

test('CCWB casualties: elimination and banner survive reopen and do not double award on retry',()=>fixture(({root,connect})=>{
 const c=footSetup();c.enableCombatLab=true;c.enableDiceLab=true;c.enableCasualtyLab=true;
 c.board.units[1].col=4;c.movementUnitTypes.unitB='ELEPHANT';
 assert.equal(root.bridge.initialize('A',c).code,'SECTION_LAB_INITIALIZED');
 play(root);order(root);
 const dispatch=(type,revision,fields={})=>root.bridge.dispatch(req(type,revision,fields,'casualty_'+type+'_'+revision));
 assert.equal(dispatch('FINISH_SECTION_MOVEMENT_LAB',2).code,'SECTION_LAB_APPLIED');
 assert.equal(dispatch('PREPARE_SECTION_RANGED_LAB',3,{attackerId:'unitA',targetId:'unitB'}).code,'SECTION_LAB_APPLIED');
 assert.equal(dispatch('DECLARE_SECTION_RANGED_PHYSICAL_LAB',4,{faces:['HEAVY','HEAVY']}).code,'SECTION_LAB_APPLIED');
 assert.equal(dispatch('REVIEW_SECTION_RANGED_PHYSICAL_LAB',5,{actor:'B',accept:true}).code,'SECTION_LAB_APPLIED');
 const command=req('FINALIZE_SECTION_RANGED_LAB',6,{},'casualty_finish_001');
 assert.equal(root.bridge.dispatch(command).code,'SECTION_LAB_APPLIED');
 const other=connect();
 assert.deepEqual(other.bridge.view('B').diceLab.banners,{A:1,B:0});
 assert.equal(other.bridge.view('B').board.some(u=>u.id==='unitB'),false);
 assert.equal(other.bridge.dispatch(command).code,'ALREADY_APPLIED');
 assert.deepEqual(root.bridge.view('A').diceLab.banners,{A:1,B:0});
 assert.equal(dispatch('END_EXPERIMENTAL_TURN',7).code,'SECTION_LAB_APPLIED');
 assert.deepEqual(other.bridge.view('B').diceLab.banners,{A:1,B:0});
 assert.equal(JSON.parse(root.db.prepare('SELECT payload FROM game_events WHERE match_id=? AND sequence=7').get(MATCH).payload).unitEliminated,true);
}));

test('CCWB V21: persists beyond revision 256 and verifies replay after reopening',()=>fixture(({root,connect})=>{
  const c=setup();
  c.cardInstances=c.cardInstances.slice(0,2);c.handSizes={A:1,B:1};
  c.sectorCells=Object.fromEntries(Array.from({length:13},(_,col)=>Array.from({length:9},(_,row)=>[
    col+','+row,[col<4?'LEFT':col>8?'RIGHT':'CENTER']])).flat());
  Object.assign(c,{movementUnitTypes:{unitA:'LIGHT_INFANTRY',unitB:'HEAVY_INFANTRY'},enableCombatLab:true,
    enableDiceLab:true,enableCasualtyLab:true,enableMoraleLab:true,enableRetreatLab:true,
    enableRetreatLeaderLab:true,enableLeaderEscapeLab:true,enableRampageLab:true,enableRampageLeaderLab:true,
    enableElephantRetreatLeaderLab:true,enableCloseCombatLab:true,enableUnitEvadeLab:true,enableBattleBackLab:true,
    enableMomentumLab:true,enableBonusCloseLab:true,enableElephantCloseLab:true,enableSpecialCloseLab:true,
    enableSpecialFootLab:true,enableLoneLeaderCombatLab:true,enableDeckRecycleLab:true,enableLongHistoryLab:true,victoryTargets:{A:3,B:3}});
  const boot=root.bridge.initialize('A',c);assert.equal(boot.code,'SECTION_LAB_INITIALIZED');
  let actor='A',revision=0,last,view=root.bridge.view(actor);
  const run=(type,fields={})=>{
    last=req(type,revision,{actor,...fields});
    const out=root.bridge.dispatch(last);
    assert.equal(out.code,'SECTION_LAB_APPLIED');
    revision=out.revision;view=out.view;
  };
  for(let i=0;i<87;i++){
    run('PLAY_SECTION_CARD',{cardInstanceId:view.yourHand[0].instanceId});
    run('ASSIGN_SECTION_ORDERS',{unitIds:[],leaderIds:[]});
    run('END_EXPERIMENTAL_TURN');
    actor=actor==='A'?'B':'A';view=root.bridge.view(actor);
    assert.equal(view.historyLimitReached,undefined);
  }
  assert.equal(revision,261);
  const second=connect();
  assert.deepEqual(second.bridge.view(actor),view);
  // Warm the connection cache; a new bridge sharing the same connection
  // must still detect same-revision drift rather than trusting its prefix.
  const warm=second.bridge.view(actor);
  assert.deepEqual(warm,view);
  assert.equal(second.bridge.dispatch(last).code,'ALREADY_APPLIED');
  assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_events').get().n,261);
  assert.equal(root.db.prepare('SELECT COUNT(*) n FROM game_commands').get().n,261);
  const event=root.db.prepare('SELECT payload FROM game_events WHERE sequence=257').get();
  const altered=JSON.parse(event.payload);altered.side=altered.side==='A'?'B':'A';
  root.db.prepare('UPDATE game_events SET payload=? WHERE sequence=257').run(JSON.stringify(altered));
  assert.throws(()=>second.bridge.view(actor),/SECTION_CCWB_HISTORY_TAMPERED/);
  root.db.prepare('UPDATE game_events SET payload=? WHERE sequence=257').run(event.payload);
  assert.deepEqual(second.bridge.view(actor),view);
  const oldKey=root.db.prepare('SELECT signature FROM game_commands WHERE committed_revision=257').get();
  root.db.prepare('UPDATE game_commands SET signature=? WHERE committed_revision=257').run(oldKey.signature+' ');
  assert.throws(()=>second.bridge.view(actor),/SECTION_CCWB_HISTORY_TAMPERED/);
  root.db.prepare('UPDATE game_commands SET signature=? WHERE committed_revision=257').run(oldKey.signature);
  assert.deepEqual(second.bridge.view(actor),view);
  const persisted=root.getRow(MATCH).private_state,corrupt=JSON.parse(persisted);
  corrupt.ancientsSectionHistoryLab.state.turn=corrupt.ancientsSectionHistoryLab.state.turn==='A'?'B':'A';
  root.db.prepare('UPDATE matches SET private_state=? WHERE id=?').run(JSON.stringify(corrupt),MATCH);
  assert.throws(()=>second.bridge.view(actor),/SECTION_CCWB_SNAPSHOT_DRIFT/);
  root.db.prepare('UPDATE matches SET private_state=? WHERE id=?').run(persisted,MATCH);
  assert.deepEqual(second.bridge.view(actor),view);
}));

test('CCWB: alternating verified matches on one connection preserves isolation and detects drift',()=>fixture(({root})=>{
 const other='123e4567-e89b-42d3-a456-426614174001';
 root.db.prepare('INSERT INTO matches(id,owner_id,guest_id,private_state) VALUES(?,?,?,?)')
   .run(other,'alice','bob',JSON.stringify({schemaVersion:1,matchId:other,status:'ACTIVE',turn:'A'}));
 const second=create({db:root.db,matchId:other,getRow:root.getRow,atomic:root.atomic});
 assert.equal(root.bridge.initialize('A',setup()).code,'SECTION_LAB_INITIALIZED');
 const c=setup();c.cardInstances=c.cardInstances.map(card=>({...card,instanceId:'other_'+card.instanceId}));
 assert.equal(second.initialize('A',c).code,'SECTION_LAB_INITIALIZED');
 const a=play(root),b=play({bridge:second});
 for(let i=0;i<3;i++){
   const first=root.bridge.view('A'),next=second.view('A');
   assert.equal(first.matchId,MATCH);assert.equal(next.matchId,other);
   assert.equal(first.revision,1);assert.equal(next.revision,1);
   assert.ok(next.yourHand.every(card=>card.instanceId.startsWith('other_')));
   assert.ok(first.yourHand.every(card=>!card.instanceId.startsWith('other_')));
 }
 assert.equal(root.bridge.dispatch(a).code,'ALREADY_APPLIED');
 assert.equal(second.dispatch(b).code,'ALREADY_APPLIED');
 const saved=root.db.prepare('SELECT payload FROM game_events WHERE match_id=? AND sequence=1').get(MATCH).payload;
 const changed=JSON.parse(saved);changed.side='B';
 root.db.prepare('UPDATE game_events SET payload=? WHERE match_id=? AND sequence=1').run(JSON.stringify(changed),MATCH);
 assert.throws(()=>root.bridge.view('A'),/SECTION_CCWB_HISTORY_TAMPERED/);
 assert.equal(second.view('A').revision,1);
 root.db.prepare('UPDATE game_events SET payload=? WHERE match_id=? AND sequence=1').run(saved,MATCH);
 assert.equal(root.bridge.view('A').revision,1);
}));
