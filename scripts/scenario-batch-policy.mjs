/** Shared identity gate for the owner's base-game batch, not a licence or rules certification. */
const BASE_15_IDS=Object.freeze(['akragas','crimissos','bagradas','ticinus','trebbia','trasimeno','cannae','dertosa','beneventum-ii','castulo','baecula','metaurus','ilipa','great-plains','zama'].map(id=>id+'-v1'));

export function assertBase15(documents){
  const official=documents.filter(d=>d.provenance.kind==='OFFICIAL').map(d=>d.id);
  const ids=new Set(official);
  const missing=BASE_15_IDS.filter(id=>!ids.has(id));
  const unexpected=[...ids].filter(id=>!BASE_15_IDS.includes(id));
  if(missing.length||unexpected.length||official.length!==15)
    throw Error('SCENARIO_BASE_15_MISMATCH: missing '+(missing.join(', ')||'none')+'; unexpected '+(unexpected.join(', ')||'none')+'; official count '+official.length);
}

export function parseBase15Mode(value){
  if(value===undefined||value==='0')return false;
  if(value==='1')return true;
  throw Error('CCW_ANCIENTS_EXPECT_BASE_15 debe ser 0 o 1');
}
