/**
 * Read-only presentation of VERIFIED public events. Never pass private
 * journal commands, snapshots or unverified SQL rows to this projection.
 * A bounded tail travels with the existing authenticated match view.
 */
export const PUBLIC_SECTION_HISTORY_LIMIT=80;
const labels={
  SECTION_CARD_PLAYED_LAB:'Carta jugada',
  SECTION_ORDERS_STAGED_LAB:'Órdenes asignadas',
  SECTION_ORDERS_REOPENED_LAB:'Órdenes rectificadas',
  SECTION_MOVEMENT_REOPENED_LAB:'Movimiento rectificado',
  SECTION_FOOT_PATH_APPLIED_LAB:'Movimiento de infantería',
  SECTION_MOUNTED_PATH_APPLIED_LAB:'Movimiento montado',
  SECTION_LEADER_PATH_APPLIED_LAB:'Movimiento de líder',
  SECTION_MOVEMENT_CLOSED_LAB:'Fase de movimiento cerrada',
  SECTION_SECOND_MOVEMENT_OPENED_LAB:'Segundo movimiento abierto',
  SECTION_RANGED_PREPARED_LAB:'Disparo preparado',
  SECTION_CLOSE_PREPARED_LAB:'Combate cercano preparado',
  SECTION_BONUS_CLOSE_PREPARED_LAB:'Combate adicional preparado',
  SECTION_FIRST_STRIKE_PREPARED_LAB:'Primer golpe preparado',
  SECTION_FIRST_STRIKE_DECLINED_LAB:'Primer golpe descartado',
  SECTION_BATTLE_BACK_PREPARED_LAB:'Respuesta al combate preparada',
  SECTION_BATTLE_BACK_DECLINED_LAB:'Respuesta al combate descartada',
  SECTION_UNIT_EVADE_CHOSEN_LAB:'Decisión de evasión de unidad',
  SECTION_MOMENTUM_APPLIED_LAB:'Avance de ímpetu',
  SECTION_MOMENTUM_DECLINED_LAB:'Avance de ímpetu descartado',
  SECTION_BONUS_CLOSE_DECLINED_LAB:'Combate adicional descartado',
  SECTION_RANGED_CANCELLED_LAB:'Disparo cancelado',
  SECTION_CLOSE_CANCELLED_LAB:'Combate cancelado',
  SECTION_DICE_MODE_PROPOSED_LAB:'Propuesta de modalidad de dados',
  SECTION_DICE_MODE_REVIEWED_LAB:'Decisión sobre modalidad de dados',
  SECTION_MARSH_MOVE_STAGED_LAB:'Ruta pendiente de dados de marisma',
  SECTION_ESCAPE_PHYSICAL_STAGED_LAB:'Evasión pendiente de dados',
  SECTION_MARSH_LEADER_EVADED_LAB:'Evasión de líder tras marisma',
  SECTION_RAMPAGE_LEADER_EVADED_LAB:'Evasión de líder tras estampida o retirada',
  SECTION_ELEPHANT_RED_CHOSEN_LAB:'Decisión sobre impacto rojo',
  SECTION_MORALE_CHOSEN_LAB:'Decisión de moral',
  SECTION_RETREAT_STAGED_LAB:'Retirada pendiente de comprobación',
  SECTION_ELEPHANT_RETREAT_STAGED_LAB:'Retirada de elefante pendiente de comprobaciones',
  SECTION_RETREAT_APPLIED_LAB:'Retirada resuelta',
  SECTION_RANGED_DIRECT_HITS_APPLIED_LAB:'Disparo resuelto',
  SECTION_CLOSE_DIRECT_HITS_APPLIED_LAB:'Combate cercano resuelto',
  SECTION_FIRST_STRIKE_RESOLVED_LAB:'Primer golpe resuelto',
  SECTION_BATTLE_BACK_RESOLVED_LAB:'Respuesta al combate resuelta',
  SECTION_BONUS_CLOSE_RESOLVED_LAB:'Combate adicional resuelto',
  SECTION_RANGED_ROLL_CAPTURED_LAB:'Tirada de disparo registrada',
  SECTION_CLOSE_ROLL_CAPTURED_LAB:'Tirada de combate cercano registrada',
  SECTION_FIRST_STRIKE_ROLL_CAPTURED_LAB:'Tirada de primer golpe registrada',
  SECTION_BATTLE_BACK_ROLL_CAPTURED_LAB:'Tirada de respuesta registrada',
  SECTION_BONUS_CLOSE_ROLL_CAPTURED_LAB:'Tirada de combate adicional registrada',
  SECTION_LEADER_CASUALTY_CAPTURED_LAB:'Tirada de líder registrada',
  SECTION_RETREAT_LEADER_CASUALTY_CAPTURED_LAB:'Tirada de líder en retirada registrada',
  SECTION_ELEPHANT_RAMPAGE_ROLL_LAB:'Resultado de estampida registrado',
  SECTION_RAMPAGE_PRIMARY_ACCEPTED_LAB:'Dados principales de estampida aceptados',
  SECTION_CHARGE_ROLL_DISPUTED_LAB:'Tirada de carga rechazada',
  LAB_TURN_ENDED_AFTER_RANGED_REVIEW:'Turno terminado',
  LAB_TURN_ENDED_WITHOUT_COMBAT:'Turno terminado sin combate',
  SCENARIO_RESERVE_DEPLOYED:'Refuerzos desplegados',
  SCENARIO_RESERVE_MOVED:'Movimiento de refuerzo',
  SCENARIO_UNIT_EXITED:'Unidad salida del tablero'
};
for(const [family,name] of [['CARD','carta'],['MARSH','marisma'],['ESCAPE','evasión de líder'],
  ['BLOCKER_LEADER','líder en retirada bloqueada'],['RAMPAGE','estampida'],['RAMPAGE_LEADER','líder en estampida'],['LEADER','líder']]){
  labels['SECTION_'+family+'_PHYSICAL_DECLARED_LAB']='Dados físicos de '+name+': declaración';
  labels['SECTION_'+family+'_PHYSICAL_REVIEWED_LAB']='Dados físicos de '+name+': revisión';
  labels['SECTION_'+family+'_PHYSICAL_RETRY_LAB']='Dados físicos de '+name+': repetición';
}
labels.SECTION_PHYSICAL_ROLL_REVIEWED_LAB='Dados físicos de combate: revisión';
labels.SECTION_PHYSICAL_ROLL_RETRY_LAB='Dados físicos de combate: repetición';
const faces={LIGHT:'ligera',MEDIUM:'media',HEAVY:'pesada',LEADER:'líder',FLAG:'bandera',SWORDS:'espadas'};
const reviews={AWAITING_OPPONENT:'pendiente de revisión',ACCEPTED:'aceptada',DISPUTED:'rechazada',SERVER_GENERATED:'digital'};
const ids=x=>typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(x)?x:null;
const number=x=>Number.isSafeInteger(x)&&x>=0;
const cell=x=>x&&number(x.col)&&number(x.row)&&x.col<13&&x.row<9?'('+(x.col+1)+','+(x.row+1)+')':null;
const route=x=>Array.isArray(x)?x.slice(0,117).map(cell).filter(Boolean).join(' → '):'';
const dice=x=>Array.isArray(x)?x.slice(0,256).map(f=>Object.hasOwn(faces,f)?faces[f]:null).filter(Boolean).join(', '):'';
const equalCell=(a,b)=>a?.col===b?.col&&a?.row===b?.row;
function summarize(e,corrected){
  const kind=e.kind,lines=[];
  const title=Object.hasOwn(labels,kind)?labels[kind]:typeof kind==='string'&&kind.endsWith('_ARCHIVED_LAB')?'Combate archivado sin aplicar efectos':'Acción registrada';
  const add=(name,value)=>{if(value!==null&&value!==undefined&&value!=='')lines.push(name+': '+value);};
  const addDice=(name,value)=>add(name,dice(value));
  const addCount=(name,value)=>{if(number(value))add(name,value);};
  const addId=(name,value)=>add(name,ids(value));
  addId('Unidad',e.unitId);addId('Líder',e.leaderId);addId('Atacante',e.attackerId);addId('Objetivo',e.targetId);
  addCount('Unidades ordenadas',e.unitCount);addCount('Líderes ordenados',e.leaderCount);
  addCount('Rectifica la acción',e.revisedRevision);
  if(corrected)lines.push('Movimiento rectificado posteriormente; ya no está vigente.');
  if(e.from)add('Origen',cell(e.from));
  const staged=typeof kind==='string'&&(kind.endsWith('_STAGED_LAB')||kind==='SECTION_UNIT_EVADE_CHOSEN_LAB');
  const checks=Array.isArray(e.marshChecks)?e.marshChecks:[];
  const stop=checks.find(c=>c.unitEliminated||c.leaderEliminated&&!c.unitId);
  const escape=e.leaderEvasion?.escape??e.escape;
  const escapeStop=escape?.rolls?.find(c=>c.eliminated===true);
  function showRoute(requested,effective,{kind='Ruta',pending=false,unapplied=false,terrain=false,leader=false}={}){
    if(!Array.isArray(requested))return;
    if(pending){add(kind+' elegida'+(e.victory?.winner?'':' (pendiente de resolución)'),route(requested)||'sin desplazamiento');return;}
    let actual=effective??requested;
    if(terrain&&stop){
      const index=actual.findIndex(c=>equalCell(c,stop.cell));
      if(index>=0)actual=actual.slice(0,index+1);
    }
    if(leader&&escapeStop&&number(escapeStop.step))actual=actual.slice(0,escapeStop.step);
    const full=route(requested),short=route(actual);
    if(full!==short){add(kind+' prevista',full);add(kind+' hasta la baja',short||'sin desplazamiento');}
    else if(unapplied)add(kind+' prevista',full||'sin desplazamiento');
    else add(kind+' registrada',short||'sin desplazamiento');
  }
  if(e.retreat)showRoute(e.retreat.path,e.retreat.path,{kind:'Retirada',terrain:true,pending:staged,unapplied:e.outcome==='ARCHIVED_WITHOUT_EFFECTS'});
  if(e.unitEvasion)showRoute(e.unitEvasion.path,e.unitEvasion.path,{kind:'Evasión de unidad',terrain:true,unapplied:!e.unitEvasion.applied&&!stop});
  if(e.leaderEvasion)showRoute(e.leaderEvasion.path,e.leaderEvasion.path,{kind:'Evasión de líder',leader:true});
  if(e.path||e.plannedPath)showRoute(e.plannedPath??e.path,e.path,{pending:staged,terrain:true,leader:!!e.escape});
  if(e.to&&!staged)add(stop?'Último hexágono alcanzado':'Destino registrado',cell(stop?.cell??e.to));
  if(e.risk){add('Comprobación en',cell(e.risk.cell));addCount('Paso de evasión',e.risk.step);addCount('Dados requeridos',e.risk.count??e.risk.diceCount);}
  if(e.withdrawn===true)lines.push('Propuesta retirada por su autor.');
  addId('Líder transportado',e.leaderCarried);addId('Se une a',e.joinedUnit);
  const review=Object.hasOwn(reviews,e.review)?reviews[e.review]:null;
  if(review)add('Revisión',review);
  else if(typeof e.accepted==='boolean')add('Decisión',e.accepted?'aceptada':'rechazada');
  if(e.marshReview?.accepted===true||e.escapeReview?.accepted===true)lines.push('Última comprobación física aceptada.');
  const source=e.roll?.source??e.source??escape?.source;
  if(source==='PHYSICAL'||source==='DIGITAL')add('Modalidad',source==='PHYSICAL'?'física':'digital');
  else if(e.mode==='PHYSICAL'||e.mode==='DIGITAL')add('Modalidad',e.mode==='PHYSICAL'?'física':'digital');
  addDice('Dados',e.roll?.results??e.faces??e.results);
  addDice('Repeticiones',e.roll?.rerolls??e.rerolls);
  addDice('Reagrupar',e.rallyFaces);addDice('Espartaco',e.spartacusFaces);
  addDice('Dados de líder',e.leaderCheck?.roll?.results??e.leaderFaces);
  addCount('Banderas ignoradas',e.ignored??e.morale?.ignored);
  if(typeof e.ignored==='boolean')add('Impacto rojo',e.ignored?'ignorado':'aceptado');
  addCount('Banderas pendientes',e.remaining??e.morale?.remaining);
  if(e.outcome==='DIRECT_HITS_APPLIED'){
    addCount('Bloques perdidos',e.blocksApplied);addCount('Bloques restantes',e.blocksRemaining);
    if(e.unitEliminated)lines.push('Unidad eliminada.');
    if(e.leaderEliminated)lines.push('Líder eliminado.');
  }else if(e.outcome==='ARCHIVED_WITHOUT_EFFECTS')lines.push('Sin efectos aplicados al tablero.');
  if(kind==='SECTION_ELEPHANT_RAMPAGE_ROLL_LAB')addCount('Pérdidas previstas por estampida',e.blocksLost);
  addCount('Pasos de retirada incumplidos',e.retreat?.missing??e.missing);
  const blocking=e.retreat?.blockingLosses??e.blockingLosses;
  if(Array.isArray(blocking))for(const loss of blocking.slice(0,117)){
    const who=ids(loss.unitId??loss.leaderId);
    if(who&&number(loss.blocksLost))add('Pérdidas previstas por bloqueo',who+' · '+loss.blocksLost);
  }
  for(const c of checks.slice(0,117)){
    const at=cell(c.cell),who=ids(c.unitId??c.leaderId),face=dice([c.face]);
    if(!at||!who||!face)continue;
    lines.push('Marisma '+at+' · '+who+' · '+(c.source==='PHYSICAL'?'física':'digital')+' · '+face+
      (number(c.blocksLost)?' · bloques perdidos: '+c.blocksLost:'')+(c.unitEliminated?' · unidad eliminada':'')+
      (c.leaderEliminated?' · líder eliminado':''));
    addDice('Comprobación de líder',c.leaderFaces);
  }
  for(const c of (Array.isArray(e.elephantChecks)?e.elephantChecks:[]).slice(0,117)){
    if(ids(c.leaderId))add('Líder en retirada bloqueada',c.leaderId+' · '+(dice(c.faces)||'comprobación reutilizada')+(c.leaderEliminated?' · eliminado':''));
  }
  if(e.retreatLeaderCheck){addId('Líder en retirada',e.retreatLeaderCheck.leaderId);addDice('Comprobación por retirada incompleta',e.retreatLeaderCheck.faces);}
  if(escape){
    for(const c of (Array.isArray(escape.rolls)?escape.rolls:[]).slice(0,117))addDice('Riesgo de evasión'+(number(c.step)?' (paso '+c.step+')':''),c.results);
    if(escape.eliminated)lines.push('Líder eliminado durante la evasión.');
    else if(e.exit||e.leaderEvasion?.exit)lines.push('Líder salió del tablero.');
  }
  if(Array.isArray(e.objectivesCaptured))for(const id of e.objectivesCaptured.slice(0,117))addId('Objetivo conquistado',id);
  const banners=e.victory?.banners??e.banners;
  if(banners&&number(banners.A)&&number(banners.B))add('Medallas','A '+banners.A+' · B '+banners.B);
  if(kind==='SCENARIO_UNIT_EXITED')addCount('Medallas por salida',e.banners);
  if(kind==='SECTION_ELEPHANT_RAMPAGE_ROLL_LAB'&&['A','B'].includes(e.side))add('Bando afectado',e.side);
  if(e.victory?.winner==='A'||e.victory?.winner==='B')add('Victoria','bando '+e.victory.winner);
  if(e.drewCard===true)lines.push('Carta robada (identidad privada).');
  return {sequence:e.sequence,side:kind==='SECTION_ELEPHANT_RAMPAGE_ROLL_LAB'?(['A','B'].includes(e.roller)?e.roller:null):['A','B'].includes(e.side)?e.side:null,title,
    ...(ids(e.definitionId)&&kind==='SECTION_CARD_PLAYED_LAB'?{card:e.definitionId}:{}),
    ...(ids(e.effectiveDefinitionId)&&kind==='SECTION_CARD_PLAYED_LAB'?{effectiveCard:e.effectiveDefinitionId}:{}),
    details:lines.slice(0,300)};
}
export function projectPublicSectionHistory(rows){
  const tail=rows.slice(-PUBLIC_SECTION_HISTORY_LIMIT).map(row=>JSON.parse(row.payload));
  const corrected=new Set(tail.filter(e=>e.kind==='SECTION_MOVEMENT_REOPENED_LAB').map(e=>e.revisedRevision));
  return {total:rows.length,limit:PUBLIC_SECTION_HISTORY_LIMIT,entries:tail.map(e=>summarize(e,corrected.has(e.sequence))).reverse()};
}
