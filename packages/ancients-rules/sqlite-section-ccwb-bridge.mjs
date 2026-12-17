/**
 * Laboratory-only CCWB v1 six-table adapter for a section-card history.
 * Never expose initialize() or dispatch() as an HTTP endpoint. Actor must come
 * from an authenticated server-side match membership check.
 * No migration, no rules-authorised combat and NO production scenario data.
 */
import {initializeSectionHistoryLab, applySectionHistoryLabCommand,
  assertSectionHistoryLab, projectSectionHistoryLab, sectionHistoryCommandLimit} from './section-history-journal.mjs';
import {bindLabJournalIdempotency, readLabJournalIdempotency} from './lab-idempotency-binding.mjs';
import {signSectionJournalCommand, checkSectionJournalSignature,
  matchesSectionJournalRetry} from './lab-command-signature.mjs';
import {previewVerifiedSectionFootCore} from './verified-foot-core-preview.mjs';
import {planPrivateFootPathV2SqliteStage} from './private-foot-path-v2-sqlite-stage.mjs';
import {inspectFootPathV2StageForSectionAdvance} from './private-foot-path-v2-lifecycle.mjs';
import {precheckStagedAncientsMovement,
  precheckStagedAncientsLeaderMovement,
  precheckStagedAncientsMovementSequence} from './staged-movement-preflight.mjs';

import {ANCIENTS_LAB_COMMAND_FIELDS as TYPES} from './section-command-fields.mjs';
import {projectPublicSectionHistory} from './public-section-history.mjs';

const KEY=/^[A-Za-z0-9_-]{8,80}$/;
// Bounded per-connection LRU of verified match prefixes. Reusing an entry
// still requires equality of initial state, commands, events and signatures.
// Cache contents are serialized private data, never public projections.
const verifiedPrefixes=new WeakMap();
const MAX_PREFIX_CHARS=4*1024*1024;
const MAX_PREFIX_MATCHES=8;
function readVerifiedPrefix(db,matchId){
  return verifiedPrefixes.get(db)?.entries.get(matchId)?.entry;
}
function rememberVerifiedPrefix(db,entry){
  let cache=verifiedPrefixes.get(db);
  if(!cache){cache={entries:new Map(),chars:0};verifiedPrefixes.set(db,cache);}
  const previous=cache.entries.get(entry.matchId);
  if(previous){cache.chars-=previous.chars;cache.entries.delete(entry.matchId);}
  const chars=entry.initial.length+entry.commands.length+entry.events.length+entry.keys.length+entry.snapshot.length;
  if(chars<=MAX_PREFIX_CHARS){
    cache.entries.set(entry.matchId,{entry,chars});cache.chars+=chars;
    while(cache.chars>MAX_PREFIX_CHARS||cache.entries.size>MAX_PREFIX_MATCHES){
      const oldest=cache.entries.keys().next().value;
      cache.chars-=cache.entries.get(oldest).chars;cache.entries.delete(oldest);
    }
  }
  if(!cache.entries.size)verifiedPrefixes.delete(db);
}

const denied=(status,code)=>Object.freeze({status,code});
const exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// Before V67 the plan's discriminator overwrote these five public event kinds.
// Permit the exact historical serialization only; never ignore other differences.
const legacyPreparedKinds=Object.freeze({
  SECTION_RANGED_PREPARED_LAB:'RANGED_PREVIEW',
  SECTION_CLOSE_PREPARED_LAB:'CLOSE_PREVIEW',
  SECTION_BONUS_CLOSE_PREPARED_LAB:'CLOSE_PREVIEW',
  SECTION_FIRST_STRIKE_PREPARED_LAB:'CLOSE_PREVIEW',
  SECTION_BATTLE_BACK_PREPARED_LAB:'CLOSE_PREVIEW'
});
function matchesPublicEvent(saved,event){
  const expected={...event,visibility:'public'};
  return exact(saved,expected)||(Object.hasOwn(legacyPreparedKinds,event.kind)&&
    exact(saved,{...expected,kind:legacyPreparedKinds[event.kind]}));
}

const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const parse=row=>{
  if (!row||row.guest_id===null)throw new Error('MATCH_NOT_READY');
  const state=JSON.parse(row.private_state);
  if (!record(state)||state.schemaVersion!==1||state.matchId!==row.id)
    throw new Error('CORRUPT_MATCH');
  return state;
};

export function hasExperimentalSectionHistory(row){
  return !!row&&Object.hasOwn(parse(row),'ancientsSectionHistoryLab');
}

/**
 * getRow(matchId) and atomic(fn) originate from the CCWB composition.
 * game_events must only contain public projections. Full initial state and
 * commands remain inside matches.private_state, never game_events.
 */
export function createSqliteAncientsSectionBridge({db,matchId,getRow,atomic}={}){
  if(!db||typeof matchId!=='string'||typeof getRow!=='function'||typeof atomic!=='function')
    throw new TypeError('INVALID_SECTION_BRIDGE_DEPENDENCIES');
  const events=db.prepare('SELECT sequence,visibility,payload FROM game_events WHERE match_id=? ORDER BY sequence');
  const keys=db.prepare('SELECT actor,idem_key,signature,committed_revision FROM game_commands WHERE match_id=? ORDER BY committed_revision');
  const getKey=db.prepare('SELECT signature,committed_revision FROM game_commands WHERE match_id=? AND actor=? AND idem_key=?');
  const update=db.prepare('UPDATE matches SET private_state=?,game_revision=? WHERE id=? AND game_revision=?');
  const eventInsert=db.prepare('INSERT INTO game_events(match_id,sequence,visibility,payload) VALUES(?,?,?,?)');
  const keyInsert=db.prepare('INSERT INTO game_commands(match_id,actor,idem_key,signature,committed_revision) VALUES(?,?,?,?,?)');
  const resultRow=()=>getRow(matchId);

  function verify(row){
    const persisted=parse(row);
    const journal=persisted.ancientsSectionHistoryLab;
    if(!record(journal)||Object.hasOwn(persisted,'commandSession')||
       !record(journal.initial)||!Array.isArray(journal.commands)||!record(journal.state)||
       !Number.isSafeInteger(row.game_revision)||row.game_revision<0)
      throw new Error('SECTION_CCWB_HISTORY_INVALID');
    assertSectionHistoryLab(journal.initial);
    if(row.game_revision>sectionHistoryCommandLimit(journal.initial))throw new Error('SECTION_CCWB_HISTORY_INVALID');
    if(journal.initial.revision!==0||journal.commands.length!==row.game_revision)
      throw new Error('SECTION_CCWB_COMMAND_COUNT');
    const storedEvents=events.all(row.id),storedKeys=keys.all(row.id);
    if(storedEvents.length!==row.game_revision||storedKeys.length!==row.game_revision)
      throw new Error('SECTION_CCWB_EVENT_COUNT');
    const initialBytes=JSON.stringify(journal.initial);
    const prefix=readVerifiedPrefix(db,row.id);
    const reuse=prefix?.matchId===row.id&&prefix.revision<=row.game_revision&&prefix.initial===initialBytes&&
      prefix.commands===JSON.stringify(journal.commands.slice(0,prefix.revision))&&
      prefix.events===JSON.stringify(storedEvents.slice(0,prefix.revision))&&
      prefix.keys===JSON.stringify(storedKeys.slice(0,prefix.revision));
    let snapshot=reuse?JSON.parse(prefix.snapshot):structuredClone(journal.initial);
    for(let i=reuse?prefix.revision:0;i<journal.commands.length;i++){
      const {command,idempotencyKey}=
        readLabJournalIdempotency(journal.commands[i]);
      const step=applySectionHistoryLabCommand(snapshot,command),revision=i+1;
      if(!step.accepted||step.nextState.revision!==revision)
        throw new Error('SECTION_CCWB_HISTORY_REPLAY_FAILED');
      const evt=storedEvents[i],saved=JSON.parse(evt.payload),key=storedKeys[i];
      if(evt.sequence!==revision||evt.visibility!=='public'||
         !matchesPublicEvent(saved,step.publicEvent)||
         key.actor!==command.actor||key.committed_revision!==revision)
        throw new Error('SECTION_CCWB_HISTORY_TAMPERED');
      checkSectionJournalSignature({
        signature:key.signature,command,journalKey:idempotencyKey,sqlKey:key.idem_key
      });
      snapshot=step.nextState;
    }
    if(snapshot.revision!==row.game_revision||!exact(snapshot,journal.state))
      throw new Error('SECTION_CCWB_SNAPSHOT_DRIFT');
    const entry={matchId:row.id,revision:row.game_revision,initial:initialBytes,
      commands:JSON.stringify(journal.commands),events:JSON.stringify(storedEvents),
      keys:JSON.stringify(storedKeys),snapshot:JSON.stringify(snapshot)};
    rememberVerifiedPrefix(db,entry);
    return {persisted,journal,snapshot,storedEvents};
  }
  function projectVerifiedView(row,actor,snapshot,storedEvents,before){
    return Object.freeze({matchId,rowRevision:row.game_revision,
      status:'LAB_ONLY',...projectSectionHistoryLab(snapshot,actor),
      publicHistory:projectPublicSectionHistory(storedEvents,before)});
  }
  function safeView(row,actor,before){
    const {snapshot,storedEvents}=verify(row);
    return projectVerifiedView(row,actor,snapshot,storedEvents,before);
  }
  /** Explicit TEST-ONLY server setup. Never accept browser-supplied setup. */
  function initialize(actor,setup,authorizeInTransaction=()=>true){
    if(actor!=='A')return denied(403,'FORBIDDEN');
    if(typeof authorizeInTransaction!=='function')
      throw new TypeError('INVALID_SECTION_LAB_AUTH_GUARD');
    return atomic(()=>{
      // Recheck live session and membership after BEGIN IMMEDIATE, not only
      // before entering this bridge. Another connection may have revoked it.
      const authorization=authorizeInTransaction();
      if(authorization!==true)return authorization;
      const row=resultRow(),persisted=parse(row);
      if(row.game_revision!==0||Object.hasOwn(persisted,'commandSession')||
         Object.hasOwn(persisted,'ancientsSectionHistoryLab')||
         events.all(row.id).length>0||keys.all(row.id).length>0)
        return denied(409,'SECTION_LAB_NOT_AVAILABLE');
      const initial=initializeSectionHistoryLab(setup);
      const clone={...persisted,ancientsSectionHistoryLab:{initial,commands:[],state:structuredClone(initial)}};
      // Distinguish this from the ordinary synthetic deck even if revision=0.
      const changed=db.prepare('UPDATE matches SET private_state=?,lobby_revision=lobby_revision+1 WHERE id=? AND game_revision=0')
        .run(JSON.stringify(clone),matchId);
      if(changed.changes!==1)throw new Error('SECTION_CCWB_CONCURRENT_INITIALIZATION');
      const updated={...row,private_state:JSON.stringify(clone)};
      return Object.freeze({status:201,code:'SECTION_LAB_INITIALIZED',
        view:safeView(updated,actor),cardPlayAuthorized:false,attackAuthorized:false});
    });
  }
  function view(actor,before){
    if(!['A','B'].includes(actor))return null;
    return safeView(resultRow(),actor,before);
  }
  function dispatch(request={},authorizeInTransaction=()=>true){
    if(!record(request)||!['A','B'].includes(request.actor))return denied(403,'FORBIDDEN');
    if(typeof authorizeInTransaction!=='function')
      throw new TypeError('INVALID_SECTION_LAB_AUTH_GUARD');
    const fields=Object.hasOwn(TYPES,request.type) ? TYPES[request.type] : null;
    if(!fields)return denied(400,'INVALID_SECTION_LAB_COMMAND');
    const expected=['actor','type','expectedRevision','idempotencyKey',...fields];
    if(Object.keys(request).length!==expected.length||
       !expected.every(key=>Object.hasOwn(request,key))||
       !Number.isSafeInteger(request.expectedRevision)||request.expectedRevision<0||
       typeof request.idempotencyKey!=='string'||!KEY.test(request.idempotencyKey))
      return denied(400,'INVALID_SECTION_LAB_COMMAND');
    return atomic(()=>{
      // Mutating command: revalidate the original session under the same SQLite
      // write transaction that records revision, events and command.
      const authorization=authorizeInTransaction();
      if(authorization!==true)return authorization;
      const row=resultRow(),{persisted,journal,snapshot,storedEvents}=verify(row);
      const command={type:request.type,actor:request.actor,expectedRevision:request.expectedRevision};
      for(const field of fields)command[field]=structuredClone(request[field]);
      const signature=signSectionJournalCommand(command,request.idempotencyKey);
      const previous=getKey.get(row.id,request.actor,request.idempotencyKey);
      if(previous)return matchesSectionJournalRetry(previous.signature,command,request.idempotencyKey)
        ? Object.freeze({status:200,code:'ALREADY_APPLIED',revision:previous.committed_revision,view:projectVerifiedView(row,request.actor,snapshot,storedEvents)})
        : denied(409,'IDEMPOTENCY_KEY_REUSED');
      if(row.game_revision!==request.expectedRevision)return denied(409,'STALE_REVISION');
      const result=applySectionHistoryLabCommand(snapshot,command);
      if(!result.accepted)return denied(result.code==='NOT_YOUR_TURN'?403:409,result.code);
      // A private V2 proposal cannot claim a real section command key.
      // Expire it only after an accepted command and only inside this writer
      // transaction. Corruption or key collision blocks advancement.
      const pathV2=inspectFootPathV2StageForSectionAdvance({
        persisted,matchId:row.id,gameRevision:row.game_revision,
        actor:request.actor,idempotencyKey:request.idempotencyKey
      });
      if(pathV2.status==='CORRUPT')
        return denied(409,'SECTION_LAB_FOOT_PATH_V2_INTEGRITY_FAILED');
      if(pathV2.status==='KEY_CONFLICT'){
        // A private V2 draft is NEVER movement authority. A matching draft
        // may reuse its key only for this exact LAB foot command; the reducer
        // above has already independently validated the current replayed board,
        // card/orders, type and complete path under this writer lock.
        const draft=persisted.ancientsFootPathJournalV2Lab?.entries?.[0]?.command;
        const sameFootRequest=request.type==='MOVE_SECTION_FOOT_PATH_V2'&&
          record(draft)&&draft.actor===request.actor&&
          draft.expectedRevision===request.expectedRevision&&
          draft.unitId===request.unitId&&exact(draft.path,request.path);
        if(!sameFootRequest)
          return denied(409,'SECTION_LAB_FOOT_PATH_V2_KEY_IN_USE');
      }
      if(pathV2.status!=='ABSENT'&&Object.hasOwn(persisted,'ancientsFootMovementJournalLab'))
        return denied(409,'SECTION_LAB_FOOT_STAGE_VERSION_CONFLICT');
      const next=result.nextState;
      const updated={...persisted,ancientsSectionHistoryLab:{
        initial:journal.initial,
        commands:[...journal.commands,bindLabJournalIdempotency(command,request.idempotencyKey)],
        state:next}};
      delete updated.ancientsFootPathJournalV2Lab;
      if(update.run(JSON.stringify(updated),next.revision,row.id,row.game_revision).changes!==1)
        throw new Error('SECTION_CCWB_CONCURRENT_UPDATE');
      eventInsert.run(row.id,next.revision,'public',JSON.stringify({...result.publicEvent,visibility:'public'}));
      keyInsert.run(row.id,request.actor,request.idempotencyKey,signature,next.revision);
      return Object.freeze({status:200,code:'SECTION_LAB_APPLIED',revision:next.revision,
        view:safeView({...row,private_state:JSON.stringify(updated),game_revision:next.revision},request.actor),
        cardPlayAuthorized:false,ordersAuthorized:false,attackAuthorized:false,
        movementAppliedInLab:result.movementAppliedInLab,
        officialMovementAuthorized:false,combatResolved:false});
    });
  }
  // This helper deliberately does not authenticate sessions: callers already
  // hold the appropriate read or writer transaction and derive the actor.
  function withVerifiedPreview(actor,project){
    if(!['A','B'].includes(actor))return denied(403,'FORBIDDEN');
    const {snapshot}=verify(resultRow());
    return project(snapshot);
  }
  /** Verified, private CCWB snapshot. Caller MUST authenticate actor and hold
   *  the session/membership read transaction; no raw journal leaves the bridge. */
  function previewMovement(actor,request,trustedContext){
    return withVerifiedPreview(actor,snapshot=>{
      const preview=precheckStagedAncientsMovement({
        state:snapshot,actor,expectedRevision:request.expectedRevision,
        unitId:request.unitId,path:request.path,serverContext:trustedContext
      });
      return Object.freeze({status:200,code:'SECTION_LAB_MOVEMENT_PREVIEW',preview});
    });
  }
  /** INTERNAL LAB ONLY: a leader was explicitly ordered by the private
   *  card journal. Never return or persist a move; no HTTP exposure. */
  function previewLeaderMovement(actor,request,trustedContext){
    return withVerifiedPreview(actor,snapshot=>{
      const preview=precheckStagedAncientsLeaderMovement({
        state:snapshot,actor,expectedRevision:request.expectedRevision,
        leaderId:request.leaderId,path:request.path,serverContext:trustedContext
      });
      return Object.freeze({status:200,code:'SECTION_LAB_LEADER_MOVEMENT_PREVIEW',preview});
    });
  }
  /** Read-only laboratory simulation, from a verified and authenticated
   *  private journal. The result NEVER commits candidate board positions. */
  function previewMovementSequence(actor,request,trustedContext){
    return withVerifiedPreview(actor,snapshot=>{
      const preview=precheckStagedAncientsMovementSequence({
        state:snapshot,actor,expectedRevision:request.expectedRevision,
        actions:request.actions,serverContext:trustedContext
      });
      return Object.freeze({status:200,code:'SECTION_LAB_SEQUENCE_PREVIEW',preview});
    });
  }
  function previewVerifiedFootCore(actor,request,trustedScenario){
    return withVerifiedPreview(actor,snapshot=>{
      const preview=previewVerifiedSectionFootCore({
        verifiedState:snapshot,actor,expectedRevision:request.expectedRevision,
        actions:request.actions,trustedScenario
      });
      return Object.freeze({
        status:200,code:'SECTION_LAB_VERIFIED_FOOT_CORE_PREVIEW',
        preview,movementAuthorized:false,officialMovementAuthorized:false,
        attackAuthorized:false,boardChanged:false,canCommit:false
      });
    });
  }
  /** The caller holds BEGIN IMMEDIATE and has authenticated membership.
   * Re-verify the complete CCWB history before constructing a V2 private
   * full-path proposal from a server-controlled synthetic scenario. */
  function proposeFootPathV2JournalStage(actor,request,trustedScenario,previousJournal){
    return withVerifiedPreview(actor,snapshot=>{
      return planPrivateFootPathV2SqliteStage({
        matchId,verifiedState:snapshot,actor,
        expectedRevision:request.expectedRevision,actions:request.actions,
        idempotencyKey:request.idempotencyKey,trustedScenario,previousJournal
      });
    });
  }
  return Object.freeze({initialize,view,dispatch,previewMovement,
    previewLeaderMovement,previewMovementSequence,previewVerifiedFootCore,
    proposeFootPathV2JournalStage});
}
