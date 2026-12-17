/**
 * Read-only presentation of replay-verified PUBLIC section events.
 * Never pass a private command, snapshot or hand to this projection.
 * A bounded window avoids adding the entire journal to every live refresh.
 * Unknown event types retain their sequence, but no arbitrary payload.
 */
export const SECTION_PUBLIC_HISTORY_LIMIT=60;
const labels=Object.freeze({
 MOVE_CORRECTION_REQUESTED:'Rectificación solicitada',MOVE_CORRECTION_WITHDRAWN:'Solicitud retirada',
 MOVE_CORRECTION_ACCEPTED:'Rectificación aceptada y movimiento reabierto',MOVE_CORRECTION_REJECTED:'Rectificación rechazada',
 SECTION_CARD_PLAYED_LAB:'Carta jugada',SECTION_ORDERS_STAGED_LAB:'Órdenes confirmadas',
 SECTION_ORDERS_REOPENED_LAB:'Órdenes reabiertas',SECTION_MOVEMENT_REOPENED_LAB:'Movimiento rectificado',
 SECTION_FOOT_PATH_APPLIED_LAB:'Movimiento de infantería',SECTION_MOUNTED_PATH_APPLIED_LAB:'Movimiento montado',
 SECTION_LEADER_PATH_APPLIED_LAB:'Movimiento de líder',SECTION_MOVEMENT_CLOSED_LAB:'Fin de movimiento',
 SECTION_SECOND_MOVEMENT_OPENED_LAB:'Segunda fase de movimiento',
 SECTION_RANGED_PREPARED_LAB:'Disparo preparado',SECTION_CLOSE_PREPARED_LAB:'Combate cuerpo a cuerpo preparado',
 SECTION_BONUS_CLOSE_PREPARED_LAB:'Combate adicional preparado',SECTION_FIRST_STRIKE_PREPARED_LAB:'Primer golpe preparado',
 SECTION_BATTLE_BACK_PREPARED_LAB:'Contraataque preparado',SECTION_FIRST_STRIKE_DECLINED_LAB:'Primer golpe descartado',
 SECTION_BATTLE_BACK_DECLINED_LAB:'Contraataque descartado',SECTION_BONUS_CLOSE_DECLINED_LAB:'Combate adicional descartado',
 SECTION_UNIT_EVADE_CHOSEN_LAB:'Decisión de evasión de unidad',SECTION_MOMENTUM_APPLIED_LAB:'Avance de ímpetu',
 SECTION_MOMENTUM_DECLINED_LAB:'Avance de ímpetu descartado',SECTION_CLOSE_CANCELLED_LAB:'Combate cancelado',
 SECTION_RANGED_CANCELLED_LAB:'Disparo cancelado',SECTION_MORALE_CHOSEN_LAB:'Decisión de moral',
 SECTION_ELEPHANT_RED_CHOSEN_LAB:'Decisión de defensa del elefante',
 SECTION_RETREAT_STAGED_LAB:'Retirada pendiente de resolución',SECTION_ELEPHANT_RETREAT_STAGED_LAB:'Retirada de elefante pendiente de resolución',
 SECTION_RETREAT_APPLIED_LAB:'Retirada resuelta',SECTION_RANGED_DIRECT_HITS_APPLIED_LAB:'Disparo resuelto',
 SECTION_CLOSE_DIRECT_HITS_APPLIED_LAB:'Combate resuelto',SECTION_FIRST_STRIKE_RESOLVED_LAB:'Primer golpe resuelto',
 SECTION_BATTLE_BACK_RESOLVED_LAB:'Contraataque resuelto',SECTION_BONUS_CLOSE_RESOLVED_LAB:'Combate adicional resuelto',
 SECTION_RANGED_ARCHIVED_LAB:'Disparo archivado',SECTION_CLOSE_ARCHIVED_LAB:'Combate archivado',
 SECTION_FIRST_STRIKE_ARCHIVED_LAB:'Primer golpe archivado',SECTION_BATTLE_BACK_ARCHIVED_LAB:'Contraataque archivado',
 SECTION_BONUS_CLOSE_ARCHIVED_LAB:'Combate adicional archivado',SECTION_CHARGE_ROLL_DISPUTED_LAB:'Tirada de carga rechazada',
 SECTION_RAMPAGE_TARGET_CHOSEN_LAB:'Pieza seleccionada para estampida',
 SECTION_ELEPHANT_RAMPAGE_ROLL_LAB:'Tirada de estampida',SECTION_RAMPAGE_PRIMARY_ACCEPTED_LAB:'Dados de estampida aceptados',
 SECTION_RAMPAGE_LEADER_EVADED_LAB:'Evasión de líder tras estampida o retirada',
 SECTION_MARSH_LEADER_EVADED_LAB:'Evasión de líder en marisma',
 SECTION_ESCAPE_PHYSICAL_STAGED_LAB:'Ruta de evasión pendiente de dados',
 SECTION_MARSH_MOVE_STAGED_LAB:'Acción pendiente de dados de marisma',
 SECTION_DICE_MODE_PROPOSED_LAB:'Modalidad de dados propuesta',SECTION_DICE_MODE_REVIEWED_LAB:'Modalidad de dados revisada',
 SECTION_RETREAT_LEADER_CASUALTY_CAPTURED_LAB:'Comprobación de líder en retirada',
 SECTION_LEADER_CASUALTY_CAPTURED_LAB:'Comprobación de líder',
 LAB_TURN_ENDED_AFTER_RANGED_REVIEW:'Turno finalizado',LAB_TURN_ENDED_WITHOUT_COMBAT:'Turno finalizado sin combate',
 SCENARIO_RESERVE_DEPLOYED:'Reserva desplegada',SCENARIO_RESERVE_MOVED:'Movimiento de reserva',SCENARIO_UNIT_EXITED:'Salida del tablero'
});
const rollLabels=Object.freeze({RANGED:'disparo',CLOSE:'combate',FIRST_STRIKE:'primer golpe',BATTLE_BACK:'contraataque',BONUS_CLOSE:'combate adicional'});
const physicalLabels=Object.freeze({CARD:'carta',ESCAPE:'evasión de líder',MARSH:'marisma',RAMPAGE:'estampida',RAMPAGE_LEADER:'líder en estampida',BLOCKER_LEADER:'líder en retirada bloqueada',LEADER:'líder',ROLL:'combate'});
const faceLabels=Object.freeze({LIGHT:'Ligera',MEDIUM:'Media',HEAVY:'Pesada',LEADER:'Líder',FLAG:'Bandera',SWORDS:'Espadas'});
const reviewLabels=Object.freeze({AWAITING_OPPONENT:'Pendiente de revisión',ACCEPTED:'Aceptada',DISPUTED:'Rechazada',SERVER_GENERATED:'Digital',AWAITING_DECLARATION:'Pendiente de declaración'});
const id=v=>typeof v==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(v)?v:null;
const side=v=>v==='A'||v==='B'?v:null;
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const cell=v=>v&&Number.isSafeInteger(v.col)&&Number.isSafeInteger(v.row)&&v.col>=0&&v.row>=0&&v.col<100&&v.row<100?'('+(v.col+1)+','+(v.row+1)+')':null;
const route=v=>Array.isArray(v)?v.slice(0,200).map(cell).filter(Boolean).join(' → '):'';
const dice=v=>Array.isArray(v)?v.slice(0,200).filter(f=>Object.hasOwn(faceLabels,f)).map(f=>faceLabels[f]).join(', '):'';
const source=v=>v==='PHYSICAL'?'físicos':v==='DIGITAL'?'digitales':null;
const card=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{0,63}$/.test(v)?v:null;

function eventTitle(kind){
 if(Object.hasOwn(labels,kind))return labels[kind];
 const captured=/^SECTION_(RANGED|CLOSE|FIRST_STRIKE|BATTLE_BACK|BONUS_CLOSE)_ROLL_CAPTURED_LAB$/.exec(kind);
 if(captured)return 'Tirada de '+rollLabels[captured[1]];
 const physical=/^SECTION_(CARD|ESCAPE|MARSH|RAMPAGE|RAMPAGE_LEADER|BLOCKER_LEADER|LEADER|ROLL)_PHYSICAL_(DECLARED|REVIEWED|RETRY)_LAB$/.exec(kind);
 if(physical)return ({DECLARED:'Dados declarados',REVIEWED:'Dados revisados',RETRY:'Repetición de dados'}[physical[2]])+' · '+physicalLabels[physical[1]];
 if(kind==='SECTION_PHYSICAL_ROLL_REVIEWED_LAB')return 'Dados de combate revisados';
 if(kind==='SECTION_PHYSICAL_ROLL_RETRY_LAB')return 'Repetición de dados de combate';
 return 'Acción registrada';
}
// Older persisted preparation events used the preview kind. Their verified
// flags identify the precise public action without rewriting stored rows.
function preparedHistoryKind(event){
 if(event.kind==='RANGED_PREVIEW')return 'SECTION_RANGED_PREPARED_LAB';
 if(event.kind!=='CLOSE_PREVIEW')return event.kind;
 if(event.firstStrike===true)return 'SECTION_FIRST_STRIKE_PREPARED_LAB';
 if(event.battleBack===true)return 'SECTION_BATTLE_BACK_PREPARED_LAB';
 if(event.bonusClose===true)return 'SECTION_BONUS_CLOSE_PREPARED_LAB';
 return 'SECTION_CLOSE_PREPARED_LAB';
}
function describe(event,corrected=false){
 const kind=preparedHistoryKind(event), title=eventTitle(kind);
 const details=[];
 const add=(label,value)=>{if(value!==null&&value!==undefined&&value!=='')details.push(label+': '+value);};
 const addDice=(label,faces,mode)=>{const text=dice(faces);if(text)add(label+(source(mode)?' ('+source(mode)+')':''),text);};
 const addLoss=(label,value)=>{if(count(value)!==null)add(label,value);};
 const addEscape=e=>{
  if(!e)return;
  add('Líder',id(e.leaderId));const path=route(e.path),rolls=Array.isArray(e.escape?.rolls)?e.escape.rolls:[];
  add(e.escape?.eliminated?'Ruta elegida':'Ruta de evasión',path);
  const interruption=rolls.find(roll=>roll.eliminated===true);
  if(e.escape?.eliminated&&count(interruption?.step)!==null&&Array.isArray(e.path))
   add('Ruta de evasión hasta la baja',route(e.path.slice(0,interruption.step)));
  if(e.trapped===true)details.push('Sin ruta legal de evasión');
  for(const roll of rolls){addDice('Riesgo '+(count(roll.step)??'?')+(roll.terrain==='MARSH'?' (marisma)':id(roll.unitId)?' ('+roll.unitId+')':''),roll.results,e.escape.source);}
  if(e.escape?.eliminated){details.push('Líder eliminado durante la evasión');const last=rolls.at(-1);if(last?.eliminated)add('Paso de interrupción',count(last.step));}
  else if(e.exit===true)details.push('Salida del tablero');
 };
 const result={sequence:event.sequence,side:side(event.side),title,details};
 // Unknown kinds are intentionally opaque. Even a future public event may
 // contain fields not suitable for this player-facing projection.
 if(title==='Acción registrada')return result;
 if(kind==='SECTION_ELEPHANT_RAMPAGE_ROLL_LAB'){
  result.side=side(event.reviewedBy)??side(event.roller)??null;
  add('Bando afectado',side(event.side));add('Lanzador',side(event.roller));
 }
 if(kind==='SECTION_CARD_PLAYED_LAB'){result.cardDefinitionId=card(event.definitionId);if(event.effectiveDefinitionId)result.effectiveCardDefinitionId=card(event.effectiveDefinitionId);}
 add('Unidad',id(event.unitId));add('Líder',id(event.leaderId));
 add('Atacante',id(event.attackerId));add('Objetivo',id(event.targetId));
 addLoss('Unidades ordenadas',event.unitCount);addLoss('Líderes ordenados',event.leaderCount);
 add('Origen',cell(event.from));
 const lastMarsh=Array.isArray(event.marshChecks)?event.marshChecks.at(-1):null;
 const stoppedByMarsh=lastMarsh&&(lastMarsh.unitEliminated||lastMarsh.leaderEliminated&&(!lastMarsh.unitId||side(event.victory?.winner)));
 if(event.to)add(stoppedByMarsh?'Último hexágono alcanzado':'Destino registrado',cell(stoppedByMarsh?lastMarsh.cell:event.to));
 if(kind.startsWith('MOVE_CORRECTION_'))addLoss('Movimiento',event.revisedRevision);
 if(kind==='SECTION_MOVEMENT_REOPENED_LAB')addLoss('Rectifica la acción',event.revisedRevision);
 if(corrected)details.push('Movimiento rectificado posteriormente; ya no está vigente');
 if(event.plannedPath)add('Ruta solicitada',route(event.plannedPath));
 const staged=kind.endsWith('_STAGED_LAB')&&kind!=='SECTION_ORDERS_STAGED_LAB';
 const path=event.path??event.retreat?.path??event.unitEvasion?.path;
 if(path&&!event.escape){
  const index=stoppedByMarsh?path.findIndex(c=>cell(c)===cell(lastMarsh.cell)):-1;
  if(index>=0&&index<path.length-1){
   add('Ruta solicitada',route(path));add('Ruta hasta la última comprobación',route(path.slice(0,index+1)));
  }else add(staged||kind==='SECTION_UNIT_EVADE_CHOSEN_LAB'||event.unitEvasion?.applied===false&&!lastMarsh?'Ruta elegida':'Ruta',route(path));
 }
 if(event.interrupted)details.push('Movimiento interrumpido');
 if(event.marshReview||event.escapeReview)details.push('Última comprobación física aceptada');
 if(event.risk){
  add('Hexágono de riesgo',cell(event.risk.cell));
  add('Unidad en riesgo',id(event.risk.unitId));add('Líder en riesgo',id(event.risk.leaderId));
  addLoss('Paso de evasión',event.risk.step);
  addLoss('Dados requeridos',event.risk.count??event.risk.diceCount);
 }
 add('Lanzador',kind==='SECTION_ELEPHANT_RAMPAGE_ROLL_LAB'?null:side(event.roller));
 addDice('Dados',event.roll?.results??event.faces??event.results,event.roll?.source??event.source);
 addDice('Repeticiones',event.interpretation?.rerolls);
 addDice('Dados de líder',event.leaderCheck?.roll?.results??event.leaderFaces,event.leaderCheck?.roll?.source??event.leaderSource);
 addDice('Dados de retirada de líder',event.retreatLeaderCheck?.faces,event.retreatLeaderCheck?.source);
 addDice('Dados de Reagrupar',event.rallyFaces,'DIGITAL');addDice('Dados de Espartaco',event.spartacusFaces,'DIGITAL');
 if(event.cardDiceRequired)addLoss('Dados de carta pendientes',event.cardDiceRequired.count);
 if(Object.hasOwn(reviewLabels,event.review))add('Revisión',reviewLabels[event.review]);
 else if(typeof event.accepted==='boolean')add('Decisión',event.withdrawn?'Retirada':event.accepted?'Aceptada':'Rechazada');
 if(event.mode==='PHYSICAL'||event.mode==='DIGITAL')add('Modalidad',event.mode==='PHYSICAL'?'Física':'Digital');
 addLoss('Banderas ignoradas',event.ignored??event.morale?.ignored);addLoss('Banderas restantes',event.remaining??event.morale?.remaining);
 if(typeof event.evading==='boolean')details.push(event.evading?'Evasión elegida':'La unidad permanece');
 if(typeof event.ignored==='boolean')details.push(event.ignored?'Impacto rojo ignorado':'Impacto rojo aceptado');
 addLoss(kind==='SECTION_ELEPHANT_RAMPAGE_ROLL_LAB'&&!event.victory?.winner?'Bloques previstos por estampida':'Bloques perdidos',event.blocksApplied??event.blocksLost);addLoss('Bloques restantes',event.blocksRemaining);
 if(event.unitEliminated)details.push('Unidad eliminada');
 if(event.leaderEliminated)details.push('Líder eliminado');
 if(event.outcome==='ARCHIVED_WITHOUT_EFFECTS')details.push('Archivado sin aplicar efectos');
 if(event.retreat||kind==='SECTION_RETREAT_STAGED_LAB'||kind==='SECTION_ELEPHANT_RETREAT_STAGED_LAB'){
  const retreat=event.retreat??event;
  addLoss('Pasos de retirada no cumplidos',retreat.missing);
  for(const loss of Array.isArray(retreat.blockingLosses)?retreat.blockingLosses:[]){
   addLoss('Pérdida prevista por bloqueo ('+(id(loss.unitId)??id(loss.leaderId)??'pieza')+')',loss.blocksLost);
  }
 }
 addLoss('Dados de líder pendientes',event.leaderDiceCount);
 if(kind==='SCENARIO_RESERVE_DEPLOYED'){
  const sector={LEFT:'Izquierda',CENTER:'Centro',RIGHT:'Derecha'};
  if(Object.hasOwn(sector,event.section))add('Sector de entrada',sector[event.section]);
  const row=side(event.side)==='A'?0:side(event.side)==='B'?8:null;
  if(row!==null&&Array.isArray(event.placements))for(const p of event.placements.slice(0,3)){
   const unit=id(p?.unitId),position=cell({col:p?.col,row});
   if(unit&&position)add('Unidad de reserva '+unit,position);
  }
  add('Unidad acompañada por el líder',id(event.leaderUnitId));
 }
 if(kind==='SCENARIO_UNIT_EXITED'){
  addLoss('Medallas por salida',event.banners);
  add('Líder que sale con la unidad',id(event.leaderExited));
 }
 // Scenario rewards are public counts, never card definitions or instances.
 for(const reward of Array.isArray(event.scenarioHandGrowth)?event.scenarioHandGrowth.slice(0,20):[]){
  const beneficiary=side(reward?.side),rule=id(reward?.id),cards=count(reward?.cards);
  if(beneficiary&&rule&&cards!==null&&cards>=1&&cards<=10)
   add('Recompensa de mano · bando '+beneficiary+' ('+rule+')','+'+cards+(cards===1?' carta':' cartas'));
 }
 if(event.drewCard===true)details.push('Carta robada (identidad privada)');
 if(event.deckRecycled===true)details.push('Mazo reciclado');
 for(const c of Array.isArray(event.marshChecks)?event.marshChecks:[]){
  addDice('Marisma '+(id(c.unitId)??id(c.leaderId)??'')+' '+(cell(c.cell)??''),[c.face],c.source);
  if(c.blocksLost)addLoss('Bloques perdidos en marisma',c.blocksLost);
  addDice('Comprobación de líder en marisma',c.leaderFaces,c.source);
  if(c.unitEliminated)details.push('Unidad eliminada en marisma');if(c.leaderEliminated)details.push('Líder eliminado en marisma');
 }
 if(event.escape)addEscape(event);
 if(event.leaderEvasion)addEscape(event.leaderEvasion);
 for(const check of Array.isArray(event.elephantChecks)?event.elephantChecks:[]){
  addDice('Líder en retirada bloqueada '+(id(check.leaderId)??''),check.faces,check.source);
  if(check.leaderEliminated)details.push('Líder eliminado en retirada bloqueada');
 }
 if(kind==='SECTION_ELEPHANT_RAMPAGE_ROLL_LAB'||staged)details.push('Consecuencias pendientes de consolidación, salvo victoria indicada');
 if(Array.isArray(event.objectivesCaptured)&&event.objectivesCaptured.length)add('Objetivos conquistados',event.objectivesCaptured.map(id).filter(Boolean).join(', '));
 const banners=event.victory?.banners??event.banners;
 if(count(banners?.A)!==null&&count(banners?.B)!==null)add('Medallas','A '+banners.A+' · B '+banners.B);
 if(event.victory?.winner==='DRAW')details.push('Partida terminada: empate');
 else if(side(event.victory?.winner))details.push('Partida terminada: victoria del bando '+event.victory.winner);
 return result;
}

export function projectPublicSectionHistory(rows,before){
 if(before!==undefined&&(!Number.isSafeInteger(before)||before<1))throw new Error('INVALID_SECTION_HISTORY_CURSOR');
 const end=before===undefined?rows.length:Math.min(rows.length,before-1);
 const readEvent=row=>{
  // The bridge already compares these exact bytes with deterministic replay.
  // Fail closed on any mismatch rather than falling back to an internal object.
  const event=JSON.parse(row.payload);
  if(row.visibility!=='public'||event.visibility!=='public'||event.sequence!==row.sequence||
    !Number.isSafeInteger(row.sequence)||row.sequence<1||typeof event.kind!=='string')throw new Error('INVALID_SECTION_PUBLIC_HISTORY');
  return event;
 };
 const events=rows.slice(Math.max(0,end-SECTION_PUBLIC_HISTORY_LIMIT),end).map(readEvent);
 const corrected=new Set(events.filter(e=>e.kind==='SECTION_MOVEMENT_REOPENED_LAB'||e.kind==='MOVE_CORRECTION_ACCEPTED').map(e=>e.revisedRevision));
 // A later page may contain the correction of a move on this page.
 for(let i=end;i<rows.length;i++){
  if(!rows[i].payload.includes('"revisedRevision"'))continue;
  const event=readEvent(rows[i]);
  if(event.kind==='SECTION_MOVEMENT_REOPENED_LAB'||event.kind==='MOVE_CORRECTION_ACCEPTED')corrected.add(event.revisedRevision);
 }
 const items=events.map(event=>describe(event,corrected.has(event.sequence)&&['SECTION_FOOT_PATH_APPLIED_LAB','SECTION_MOUNTED_PATH_APPLIED_LAB','SECTION_LEADER_PATH_APPLIED_LAB'].includes(event.kind)));
 return {total:rows.length,firstSequence:items[0]?.sequence??null,items};
}
