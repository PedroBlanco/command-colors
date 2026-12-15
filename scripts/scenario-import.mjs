/** Load trusted local JSON files once at startup. Never exposed as an upload API. */
import {readdirSync,openSync,fstatSync,readSync,closeSync,constants} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {initializeSectionHistoryLab,replaySectionHistoryLab,projectSectionHistoryLab} from '../packages/ancients-rules/section-history-journal.mjs';
import {createAncientsScenarioCatalog} from '../packages/ancients-rules/scenario-catalog.mjs';
import {assertBase15} from './scenario-batch-policy.mjs';

const MAX_FILE_BYTES=256*1024;
function readScenarioDirectory(directory){
  if(typeof directory!=='string'||!directory.trim())throw Error('INVALID_SCENARIO_DIRECTORY');
  const root=resolve(directory),entries=readdirSync(root,{withFileTypes:true})
    .filter(e=>e.name.toLowerCase().endsWith('.json')).sort((a,b)=>a.name.localeCompare(b.name));
  if(entries.length>500)throw Error('TOO_MANY_SCENARIO_FILES');
  const documents=[];
  for(const entry of entries){
    try{
      if(!entry.isFile()||entry.isSymbolicLink())throw Error('SCENARIO_NOT_REGULAR_FILE');
      const fd=openSync(join(root,entry.name),constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
      try{
        const stat=fstatSync(fd);
        if(!stat.isFile()||stat.size<1||stat.size>MAX_FILE_BYTES)throw Error('SCENARIO_FILE_SIZE');
        const bytes=Buffer.alloc(stat.size+1);
        let count=0,n;
        while(count<bytes.length&&(n=readSync(fd,bytes,count,bytes.length-count,null))>0)count+=n;
        if(count!==stat.size)throw Error('SCENARIO_FILE_CHANGED');
        const data=bytes.subarray(0,count);
        documents.push({filename:entry.name,bytes:count,sha256:createHash('sha256').update(data).digest('hex'),
          document:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data))});
      }finally{closeSync(fd);}
    }catch(error){throw new Error('SCENARIO_IMPORT_FAILED '+entry.name+': '+error.message,{cause:error});}
  }
  return documents;
}

function readCatalog(directory){
  const files=readScenarioDirectory(directory);
  // Validate the entire batch before returning: no partial catalog on error.
  return {files,catalog:createAncientsScenarioCatalog(files.map(f=>f.document),{sourceNames:files.map(f=>f.filename)})};
}

export function loadAncientsScenarioDirectory(directory,{expectBase15=false}={}){
  if(typeof expectBase15!=='boolean')throw Error('INVALID_EXPECT_BASE_15');
  if(directory===undefined){
    if(expectBase15)throw Error('SCENARIO_BASE_15_DIRECTORY_REQUIRED');
    return createAncientsScenarioCatalog();
  }
  const batch=readCatalog(directory);
  if(expectBase15){
    assertBase15(batch.files.map(f=>f.document));
    // Audit the exact in-memory catalog that will serve the matches; no second disk read.
    for(const {filename,document} of batch.files){
      try{auditInitialScenario(batch.catalog,document.id);}
      catch(error){throw new Error('SCENARIO_IMPORT_FAILED '+filename+': '+error.message,{cause:error});}
    }
  }
  return batch.catalog;
}

// Audit only. No private hands, RNG seed or full initial state leave this helper.
function auditInitialScenario(catalog,id){
  const setup=catalog.setup(id);
  const initial=initializeSectionHistoryLab({...setup,randomIndex:n=>n-1});
  if(!isDeepStrictEqual(replaySectionHistoryLab(initial,[]),initial))throw Error('SCENARIO_INITIAL_REPLAY_MISMATCH');
  const viewA=projectSectionHistoryLab(initial,'A'),viewB=projectSectionHistoryLab(initial,'B');
  for(const [side,view,other] of [['A',viewA,'B'],['B',viewB,'A']]){
    if(!view||view.you!==side||view.revision!==0||view.turn!==setup.startingSide||
       view.phase!=='AWAIT_CARD'||view.scenario?.id!==id||view.diceLab?.victory?.winner!==null||
       !isDeepStrictEqual(view.yourHand,initial.hands[side])||view.opponentCardCount!==initial.hands[other].length)
      throw Error('SCENARIO_INITIAL_PROJECTION_MISMATCH');
  }
  if(initial.totalCards!==60||initial.drawPile.length+initial.hands.A.length+initial.hands.B.length!==60)
    throw Error('SCENARIO_INITIAL_DECK_MISMATCH');
  return {startingSide:initial.turn,handSizes:{A:initial.hands.A.length,B:initial.hands.B.length},
    units:{A:initial.board.units.filter(u=>u.side==='A').length,B:initial.board.units.filter(u=>u.side==='B').length},
    leaders:{A:initial.board.leaders.filter(u=>u.side==='A').length,B:initial.board.leaders.filter(u=>u.side==='B').length},
    terrainCount:initial.footLab.terrain.length,victoryTargets:{...initial.diceLab.victoryTargets},
    rulesVersion:initial.diceLab.version,emptyReplayVerified:true,initialViewsChecked:true};
}

/** Read-only batch preflight: same parser and initialization as server startup. */
export function auditAncientsScenarioDirectory(directory,{expectedOfficialCount,expectBase15=false}={}){
  if(expectedOfficialCount!==undefined&&(!Number.isSafeInteger(expectedOfficialCount)||expectedOfficialCount<0||expectedOfficialCount>500))
    throw Error('INVALID_EXPECTED_OFFICIAL_COUNT');
  if(typeof expectBase15!=='boolean')throw Error('INVALID_EXPECT_BASE_15');
  const {files,catalog}=readCatalog(directory);
  if(expectBase15)assertBase15(files.map(f=>f.document));
  const scenarios=files.map(({filename,bytes,sha256,document:d})=>{
    try{
      return {filename,bytes,sha256,id:d.id,title:d.title,kind:d.provenance.kind,geometry:d.geometry,
        initial:auditInitialScenario(catalog,d.id)};
    }catch(error){throw new Error('SCENARIO_IMPORT_FAILED '+filename+': '+error.message,{cause:error});}
  });
  const counts={OFFICIAL:0,COMMUNITY:0,ORIGINAL:0};
  for(const s of scenarios)counts[s.kind]++;
  if(expectedOfficialCount!==undefined&&counts.OFFICIAL!==expectedOfficialCount)
    throw Error('SCENARIO_OFFICIAL_COUNT_MISMATCH: expected '+expectedOfficialCount+', found '+counts.OFFICIAL);
  return {schemaVersion:1,externalCount:scenarios.length,catalogCount:catalog.list().length,counts,scenarios};
}

export function parseScenarioAuditArgs(args){
  const usage='Uso: node scripts/scenario-import.mjs <directorio> [--expect-official N] [--expect-base-15]';
  if(!Array.isArray(args)||typeof args[0]!=='string'||!args[0].trim()||args[0].startsWith('--'))throw Error(usage);
  const options={};
  for(let i=1;i<args.length;i++){
    if(args[i]==='--expect-base-15'&&!Object.hasOwn(options,'expectBase15'))options.expectBase15=true;
    else if(args[i]==='--expect-official'&&!Object.hasOwn(options,'expectedOfficialCount')&&/^\d+$/.test(args[i+1]??'')){
      options.expectedOfficialCount=Number(args[++i]);
      if(!Number.isSafeInteger(options.expectedOfficialCount)||options.expectedOfficialCount>500)throw Error('INVALID_EXPECTED_OFFICIAL_COUNT');
    }else throw Error(usage);
  }
  if(options.expectBase15&&options.expectedOfficialCount!==undefined&&options.expectedOfficialCount!==15)throw Error('CONFLICTING_SCENARIO_EXPECTATIONS');
  return {directory:args[0],options};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{
    const {directory,options}=parseScenarioAuditArgs(process.argv.slice(2));
    console.log(JSON.stringify(auditAncientsScenarioDirectory(directory,options),null,2));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
