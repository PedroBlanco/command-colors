/** Local-only browser lab; no licensed artwork, card texts or legal Ancients rules. */
import {deckActions, deckCommand, deckSummary, parseSyntheticMovementPath} from './deck-controls.mjs';
import {createMovementBoard,renderMovementBoard} from './movement-board-ui.mjs';
import {getBoardGeometry} from '../hex-grid/hex.mjs';
import {describeCommandError} from './command-feedback.mjs';
import {createPrivateViewScope} from './private-view-scope.mjs';
import {privateProjectionMatches} from './private-projection.mjs';
import {createRevisionRefresh} from './revision-refresh.mjs';

const el = id => document.getElementById(id);
const message = value => {el('message').textContent = value;};
const stateText = value => {el('state').textContent = JSON.stringify(value,null,2);};
// Report command errors in their originating control group, not only in #message.
const deckFeedbackSlots=Object.freeze({
  'deck-initialize':'deck-init-feedback','deck-play':'deck-card-feedback',
  'deck-unit-add':'deck-orders-feedback','deck-unit-clear':'deck-orders-feedback',
  'deck-orders':'deck-orders-feedback','deck-undo':'deck-orders-feedback',
  'deck-move':'deck-move-feedback','deck-movement':'deck-move-feedback',
  'deck-ask-defense':'deck-combat-feedback','deck-stand':'deck-combat-feedback',
  'deck-evade':'deck-combat-feedback','deck-combat':'deck-combat-feedback',
  'deck-draw':'deck-combat-feedback',
  'ancients-finish-movement':'ancients-combat-feedback',
  'ancients-revise-orders':'ancients-combat-feedback',
  'request-move-review':'move-review-feedback',
  'accept-move-review':'move-review-feedback',
  'reject-move-review':'move-review-feedback',
  'withdraw-move-review':'move-review-feedback',
  'ancients-revise-movement':'ancients-combat-feedback',
  'ancients-card-dice-declare':'ancients-card-dice-feedback',
  'ancients-card-dice-accept':'ancients-card-dice-feedback',
  'ancients-card-dice-reject':'ancients-card-dice-feedback',
  'ancients-card-dice-retry':'ancients-card-dice-feedback',
  'ancients-propose-dice-mode':'ancients-dice-mode-feedback',
  'ancients-accept-dice-mode':'ancients-dice-mode-feedback',
  'ancients-reject-dice-mode':'ancients-dice-mode-feedback',
  'ancients-reserve-deploy':'ancients-reserve-feedback','ancients-exit-unit':'ancients-exit-feedback',
  'ancients-prepare-ranged':'ancients-combat-feedback',
  'ancients-cancel-ranged':'ancients-combat-feedback',
  'ancients-roll-digital':'ancients-combat-feedback',
  'ancients-declare-physical':'ancients-combat-feedback',
  'ancients-elephant-red-ignore':'ancients-combat-feedback',
  'ancients-elephant-red-accept':'ancients-combat-feedback',
  'ancients-accept-physical':'ancients-combat-feedback',
  'ancients-dispute-physical':'ancients-combat-feedback',
  'ancients-finalize-ranged':'ancients-combat-feedback',
  'ancients-archive-ranged':'ancients-combat-feedback',
  'ancients-retry-physical':'ancients-combat-feedback',
  'ancients-decline-battle-back':'ancients-combat-feedback',
  'ancients-accept-battle-back':'ancients-combat-feedback',
  'ancients-confirm-momentum':'ancients-combat-feedback',
  'ancients-decline-bonus-close':'ancients-combat-feedback',
  'ancients-confirm-unit-evade':'ancients-combat-feedback',
  'ancients-roll-leader':'ancients-combat-feedback',
  'ancients-declare-leader-physical':'ancients-combat-feedback',
  'ancients-accept-leader-physical':'ancients-combat-feedback',
  'ancients-dispute-leader-physical':'ancients-combat-feedback',
  'ancients-retry-leader-physical':'ancients-combat-feedback',
  'ancients-evade-leader':'ancients-combat-feedback',
  'ancients-confirm-morale':'ancients-combat-feedback',
  'ancients-confirm-retreat':'ancients-combat-feedback',
  'ancients-choose-rampage-target':'ancients-combat-feedback',
  'ancients-roll-rampage':'ancients-combat-feedback',
  'ancients-declare-rampage':'ancients-combat-feedback',
  'ancients-accept-rampage':'ancients-combat-feedback',
  'ancients-reject-rampage':'ancients-combat-feedback',
  'ancients-retry-rampage':'ancients-combat-feedback',
  'ancients-evade-rampage':'ancients-combat-feedback'
});
function clearDeckFeedback() {
  for(const id of new Set(Object.values(deckFeedbackSlots))) el(id).textContent='';
}
let cached = null;
let signedInHandle = null;
let recovery=null;
let matchListSequence=0,matchListCursors=[null],matchListNext=null;
const privateScope = createPrivateViewScope();
let movementBoard = null;
let ancientsDraft = null;
let ancientsDraftScope = null;
let ancientsRetry = null, ancientsInFlight = null;
let ancientsWatch = null, ancientsWatchMatchId = null;
// Activation closes the generic stream without a new revision. The guest
// must re-read the authorized view before selecting the private stream.
function waitingForStart(){
  return lobbyStatus==='READY'&&cached?.you==='B'&&!cached.phase&&cached.revision===0;
}
function needsMatchWatch(){
  return cached?.status==='LAB_ONLY'||waitingForStart();
}
function syncAncientsWatch(){
  const id=needsMatchWatch()&&signedInHandle
    ? privateScope.capture().matchId:null;
  if(!id||ancientsWatchMatchId!==id){
    if(ancientsWatch!==null)clearInterval(ancientsWatch);
    ancientsWatch=null;ancientsWatchMatchId=null;
  }
  if(!id||ancientsWatch!==null)return;
  ancientsWatchMatchId=id;
  ancientsWatch=setInterval(()=>{
    if(document.hidden||!needsMatchWatch()||
       privateScope.capture().matchId!==id)return;
    revisionRefresh.request();
  },12000); // Fallback in case a private SSE notice is missed.
  ancientsWatch.unref?.();
}
let updates = null, updateMatchId = null, inspectionSequence = 0;
let lobbyStatus = null, panelKey = null;
let lobbyWatch = null, lobbyWatchMatchId = null, lobbyWatchBusy = false;

// SSE is primary; a bounded authorized recheck only while INVITING
// avoids a stuck lobby if the READY transition notice is missed.
function syncLobbyWatch(mode, matchId) {
  const waiting = mode === 'invite' && Boolean(signedInHandle && matchId);
  if (!waiting || lobbyWatchMatchId !== matchId) {
    if (lobbyWatch !== null) clearInterval(lobbyWatch);
    lobbyWatch = null;
    lobbyWatchMatchId = null;
  }
  if (!waiting || lobbyWatch !== null) return;
  const watching = matchId;
  lobbyWatchMatchId = watching;
  lobbyWatch = setInterval(async () => {
    if (lobbyWatchBusy || document.hidden || !signedInHandle ||
        privateScope.capture().matchId !== watching ||
        lobbyStatus === 'READY') return;
    lobbyWatchBusy = true;
    try {
      await inspect(); // independently revalidates session and match
    } catch {
      // A transient GET error cannot leak state or stop later recovery.
    } finally { lobbyWatchBusy = false; }
  }, 2500);
  lobbyWatch.unref?.(); // Node test harness; no effect on browsers
}
let selectedOrderUnits = new Set(), orderSelectionContext = null;

// Fold irrelevant application phases, but do not override a player's manual
// expand/collapse choice on every SSE update. Never expose private data merely
// because a panel has been opened: authorized GET and projection still rule.
function updatePanels() {
  const matchId = privateScope.capture().matchId;
  const mode = !signedInHandle ? 'login' : !matchId ? 'browse' :
    lobbyStatus !== 'READY' ? 'invite' :
      typeof cached?.phase === 'string' ? 'game' : 'ready';
  el('login-form').hidden = Boolean(signedInHandle);
  el('logout').disabled = !signedInHandle&&!recovery;
  el('list-matches').disabled = !signedInHandle;
  syncLobbyWatch(mode,matchId);
  const key = [signedInHandle ?? '', matchId ?? '', mode].join(':');
  if (key === panelKey) return;
  panelKey = key;
  const open = {
    'login-details': mode === 'login',
    'match-details': mode === 'browse' || mode === 'invite',
    'invite-details': mode === 'browse' || mode === 'invite',
    'state-details': mode === 'ready' || mode === 'game',
    'deck-details': mode === 'ready' || mode === 'game',
    'movement-details': mode === 'game' && cached?.status !== 'LAB_ONLY',
    'ancients-details': mode === 'game' && cached?.status === 'LAB_ONLY'
  };
  for (const [id,expanded] of Object.entries(open)) el(id).open = expanded;
}

// A dropdown is only a convenience: the server independently validates all
// unit IDs and all orders. Never present hidden hands or opponent units as
// selectable own units.
function updateUnitOptions(id, side, multiple = false) {
  const select = el(id);
  const previous = new Set(Array.from(select.selectedOptions ?? [],option=>option.value));
  const previousValue = select.value;
  select.replaceChildren();
  if (!multiple) {
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Selecciona una unidad';
    select.appendChild(placeholder);
  }
  const units = Array.isArray(cached?.board) ? cached.board : [];
  for (const unit of units) {
    if (!unit || unit.side !== side || typeof unit.id !== 'string' ||
        !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(unit.id) ||
        !Number.isSafeInteger(unit.col) || !Number.isSafeInteger(unit.row)) continue;
    const option = document.createElement('option');
    option.value = unit.id;
    option.textContent = `${unit.id} (col. ${unit.col+1}, fila ${unit.row+1})`;
    option.selected = multiple ? previous.has(unit.id) : previousValue === unit.id;
    select.appendChild(option);
  }
  if (!multiple && !Array.from(select.options ?? select.children ?? [])
    .some(option=>option.value === previousValue && option.selected)) select.value = '';
}
const revisionRefresh = createRevisionRefresh({
  inspect: () => inspect(),
  onError: error => message(error.message)
});
revisionRefresh.setPaused(document.hidden);

// Optional, explicitly local Ancients laboratory. This control surface is
// completely separate from the old synthetic deck command contract.
// Presentation only: all command permissions still belong to the server.
function ancientsNextAction(state){
  const d=state.diceLab,c=state.combatLab,turn=state.turn,other=s=>s==='A'?'B':'A';
  const combatSide=d?.combatSide??turn,defender=other(combatSide);
  const step=(side,label)=>({side,label});
  if(d?.victory?.winner)return step(null,'Partida terminada.');
  if(state.historyLimitReached)return step(null,'Límite del diario alcanzado.');
  if(state.moveReview?.pending)return step(other(state.moveReview.requester),'Aceptar o rechazar la rectificación.');
  const cardDice=state.cardDicePhysical;
  if(cardDice)return step(cardDice.review==='AWAITING_OPPONENT'?other(turn):turn,cardDice.review==='AWAITING_OPPONENT'?'Revisar los dados físicos de la carta.':cardDice.review==='DISPUTED'?'Repetir la tirada rechazada de la carta.':'Declarar los dados físicos de la carta.');
  if(d?.marshMovePhysical){const p=d.marshMovePhysical;return step(p.review==='AWAITING_OPPONENT'?other(p.roller):p.roller,p.review==='AWAITING_OPPONENT'?'Revisar los dados físicos de marisma.':p.review==='DISPUTED'?'Repetir la tirada de marisma rechazada.':'Declarar los dados físicos de marisma.');}
  if(d?.escapePhysical){const p=d.escapePhysical;return step(p.review==='AWAITING_OPPONENT'?other(p.roller):p.roller,p.review==='AWAITING_OPPONENT'?'Revisar los dados físicos de evasión.':p.review==='DISPUTED'?'Repetir la tirada de evasión rechazada.':'Declarar los dados físicos de evasión.');}
  if(d?.marshPending)return step(state.leaders?.find(l=>l.id===d.marshPending.leaderId)?.side??turn,'Resolver la evasión del líder en marisma.');
  if(d?.firstStrikePending)return step(other(turn),'Decidir si juega Primer golpe.');
  if(d?.unitEvadePending)return step(defender,'Decidir si la unidad evade o permanece.');
  if(d?.pending?.review==='AWAITING_OPPONENT')return step(defender,'Revisar la declaración de dados físicos.');
  if(d?.pending?.review==='DISPUTED')return step(combatSide,'Resolver el desacuerdo sobre los dados físicos.');
  if(d?.elephantRedPending)return step(defender,'Decidir si ignora el impacto rojo.');
  if(d?.rampagePhysical){
    const p=d.rampagePhysical;
    return step(p.review==='AWAITING_OPPONENT'?other(p.roller):p.roller,p.blocker?
      (p.review==='AWAITING_OPPONENT'?'Revisar los dados físicos del líder en retirada bloqueada.':p.review==='DISPUTED'?'Repetir los dados rechazados del líder.':'Declarar los dados del líder en retirada bloqueada.'):
      p.review==='AWAITING_OPPONENT'?'Revisar la declaración física de estampida.':p.review==='AWAITING_DECLARATION'?'Declarar dados físicos de comprobación del líder.':'Repetir la tirada de estampida rechazada.');
  }
  if(d?.rampage?.evasion)return step(d.rampage.evasion.side,'Resolver la evasión del líder afectado por la estampida o retirada.');
  if(d?.leaderPhysical?.review==='AWAITING_OPPONENT')return step(defender,'Revisar la declaración física del líder.');
  if(d?.leaderPhysical?.review==='DISPUTED')return step(combatSide,'Repetir la comprobación física rechazada del líder.');
  if(d?.blocker==='LEADER_CHECK_PENDING')return step(combatSide,'Tirar los dados de comprobación del líder.');
  if(d?.blocker==='LEADER_EVASION_PENDING')return step(defender,'Elegir la evasión del líder.');
  if(d?.blocker==='MORALE_CHOICE_PENDING')return step(defender,'Elegir cuántas banderas ignora.');
  if(d?.blocker==='RETREAT_PENDING'){
    if(d.rampage?.remaining?.length){
      if(Object.hasOwn(d.rampage,'selectedTarget')){
        if(!d.rampage.selectedTarget)return step(d.rampage.chooseBy,'Elegir la siguiente pieza de la estampida.');
        const piece=d.rampage.remaining.find(u=>u.unitId===d.rampage.selectedTarget);
        return step(piece?.rollBy??combatSide,'Resolver los dados de estampida contra '+d.rampage.selectedTarget+'.');
      }
      const rollers=[...new Set(d.rampage.remaining.map(u=>u.rollBy??combatSide))];
      return step(rollers.includes(state.you)?state.you:rollers[0],
        d.rampage.remaining.some(u=>u.rollBy)?'Resolver las tiradas de estampida contra las piezas del adversario.':'Resolver las tiradas de estampida.');
    }
    if(d.retreat?.options?.length||!d.retreat?.reason)return step(defender,'Elegir la ruta de retirada.');
    return step(combatSide,'Resolver el efecto pendiente de la retirada.');
  }
  if(d?.pending)return step(combatSide,d.blocker?'Resolver el efecto pendiente: '+describeCommandError(new Error(d.blocker)):'Aplicar las bajas y medallas.');
  if(d?.battleBackPending)return step(other(turn),'Decidir si responde al combate.');
  if(d?.momentumPending)return step(turn,'Decidir si realiza un avance de ímpetu.');
  if(d?.bonusClosePending)return step(turn,'Elegir un combate adicional o renunciar.');
  if(c?.plan)return step(combatSide,'Tirar los dados del combate.');
  if(state.phase==='AWAIT_CARD')return step(turn,'Jugar una carta de mando.');
  if(state.phase==='ASSIGN_ORDERS')return step(turn,'Asignar las órdenes de la carta.');
  if(state.phase==='LAB_RESOLUTION_PENDING'){
    if(d?.moveFireMove==='SECOND')return step(turn,'Realizar el segundo movimiento o terminar el turno.');
    if(!c?.movementClosed)return step(turn,'Mover las unidades ordenadas o terminar la fase.');
    if(c.pendingWarriorCharges?.length)return step(turn,'Resolver las cargas obligatorias.');
    return step(turn,d?.moveFireMove==='FIRST'?'Resolver disparos o iniciar el segundo movimiento.':'Resolver combates o terminar el turno.');
  }
  return step(turn,'Consultar la fase actual.');
}

// Read-only summary of server-projected scenario conditions, not rule enforcement.
function ancientsScenarioConditions(state){
  if(!state)return [];
  const name=side=>state.scenario?.factions?.[side]?state.scenario.factions[side]+' ('+side+')':'Bando '+side;
  const modes={OCCUPY:'ocupación temporal',CAPTURE:'captura permanente',START_TURN_CAPTURE:'captura al inicio del turno',MAJORITY_OCCUPY:'mayoría relativa temporal',START_TURN_MAJORITY_CAPTURE:'conquista por mayoría al inicio del turno'};
  const sectors={LEFT:'izquierda',CENTER:'centro',RIGHT:'derecha'};
  const lines=[],finished=!!state.diceLab?.victory?.winner;
  for(const o of state.victoryObjectives??[]){
    const majority=['MAJORITY_OCCUPY','START_TURN_MAJORITY_CAPTURE'].includes(o.mode);
    const start=['START_TURN_CAPTURE','START_TURN_MAJORITY_CAPTURE'].includes(o.mode);
    const eligible=o.occupied>=o.minUnits&&(!majority||o.occupied>o.opponentOccupied);
    const status=o.claimed?'conquistado permanentemente':o.active?'activo':start&&eligible&&!finished?'condición de ocupación cumplida; pendiente del inicio del turno propio':'no activo';
    const occupancy=Number.isSafeInteger(o.occupied)?majority?'unidades propias: '+o.occupied+'; rivales: '+o.opponentOccupied+' (mín. '+o.minUnits+')':o.occupied+'/'+o.minUnits+' unidades':null;
    lines.push(name(o.side)+' · '+(modes[o.mode]??'objetivo territorial')+' · '+o.banners+' med. · '+status+(occupancy?' · '+occupancy:'')+' · '+o.cells.map(c=>'('+(c.col+1)+','+(c.row+1)+')').join(', '));
  }
  for(const rule of state.scenarioLeaderLoss??[]){
    const condition=rule.mode==='REMOVED'?'eliminado o fuera del tablero':'eliminado';
    lines.push('Victoria especial de '+name(rule.winner)+': líder '+rule.leaderId+' '+condition+'.');
  }
  const exit=state.scenarioUnitExit;
  if(exit){
    const r=exit.rule,n=exit.exited.length;
    lines.push(name(r.side)+' · salida de unidades por el borde enemigo (sectores '+r.sectors.map(s=>sectors[s]??s).join(', ')+') · '+r.banners+' med. por unidad · unidades salidas: '+n+'; med. obtenidas: '+n*r.banners+'.');
  }
  for(const unit of state.board??[]){
    if(unit.sacredBand)lines.push(name(unit.side)+' · Banda Sagrada · '+unit.id+' ('+(unit.col+1)+','+(unit.row+1)+').');
  }
  const reserve=state.scenarioReserveStatus;
  if(reserve){
    const status=reserve.entered?'desplegadas':finished?'sin desplegar':
      !reserve.firstTurnComplete?'a partir del segundo turno propio':
      state.scenarioReserveOptions?'puedes desplegarlas ahora':'requieren una carta de liderazgo y espacio de entrada';
    lines.push(name(reserve.side)+' · reservas · '+status+'.');
  }
  const triggers={OWN_TURN_END:'turnos propios terminados',CASUALTY_BANNERS:'medallas por bajas',VICTORY_BANNERS:'medallas totales'};
  for(const r of state.scenarioHandGrowth??[]){
    lines.push(name(r.side)+' · recompensa de mano: +'+r.cards+(r.cards===1?' carta':' cartas')+' al alcanzar '+r.threshold+' '+(triggers[r.trigger]??'del umbral')+' · '+(r.granted?'concedida':finished?'no concedida':'pendiente')+
      (!finished&&!r.granted&&Number.isInteger(r.progress)?' ('+r.progress+'/'+r.threshold+')':'')+'.');
  }
  return lines;
}
function renderAncientsScenarioConditions(state){
  const panel=el('ancients-scenario-conditions'),items=el('ancients-objectives');
  const lines=ancientsScenarioConditions(state);
  panel.hidden=!lines.length;
  items.replaceChildren();
  for(const line of lines){const li=document.createElement('li');li.textContent=line;items.appendChild(li);}
}

// Report only facts already present in the authenticated public projection.
// No new persisted result, no reveal of hands or unrevealed cards.
function ancientsFinalReport(state){
  const d=state.diceLab,v=d?.victory;
  if(!v?.winner)return null;
  const name=side=>state.scenario?.factions?.[side]??'Bando '+side;
  const outcome=v.winner==='DRAW'?'Empate':v.winner===state.you?'Victoria':'Derrota';
  const reason=v.reason==='DESIGNATED_LEADER_LOST'?(v.winner==='DRAW'?'Ambos bandos perdieron un líder decisivo.':'Pérdida del líder decisivo.'):
    v.winner==='DRAW'?'Ambos bandos alcanzaron su objetivo de medallas.':'Se alcanzó el objetivo de medallas.';
  const scores=['A','B'].map(side=>{
    const casualties=Array.isArray(d.casualties)?d.casualties.filter(c=>c.awardedTo===side):null;
    const objectives=(state.victoryObjectives??[]).filter(o=>o.side===side&&o.active).reduce((n,o)=>n+o.banners,0);
    const exit=state.scenarioUnitExit;
    const exits=exit?.rule?.side===side?exit.exited.length*exit.rule.banners:0;
    const breakdown=casualties===null?null:{
      units:casualties.filter(c=>c.kind==='UNIT').length,
      leaders:casualties.filter(c=>c.kind==='LEADER').length,objectives,exits
    };
    return {side,name:name(side),score:v.banners?.[side]??d.banners?.[side]??0,target:v.targets[side],breakdown};
  });
  return {outcome,title:state.scenario?.title??'Ancients experimental',reason,
    winner:v.winner==='DRAW'?null:name(v.winner),scores,revision:state.revision};
}
function renderAncientsFinal(state){
  const report=ancientsFinalReport(state),panel=el('ancients-final');
  panel.hidden=!report;
  const rows=el('ancients-final-scores');rows.replaceChildren();
  el('ancients-final-title').textContent=report?report.outcome+' — '+report.title:'';
  el('ancients-final-reason').textContent=report?(report.winner?'Vencedor: '+report.winner+'. ':'')+report.reason+' Revisión final: '+report.revision+'.':'';
  if(!report)return;
  for(const s of report.scores){
    const row=document.createElement('li');
    const b=s.breakdown;
    row.textContent=s.name+' ('+s.side+'): '+s.score+' / '+s.target+' medallas'+
      (b?' — unidades enemigas: '+b.units+'; líderes enemigos: '+b.leaders+'; objetivos: '+b.objectives+'; salidas: '+b.exits:'');
    rows.appendChild(row);
  }
}
// The server supplies the candidates; selecting a hex only changes the local
// choice. Never derive attack permission from distance or terrain in the UI.
function availableAncientsCombats(state){
  const c=state?.combatLab,d=state?.diceLab;
  return state?.status==='LAB_ONLY'&&state.you===state.turn&&state.phase==='LAB_RESOLUTION_PENDING'&&
    c?.movementClosed&&!c.plan&&d?.moveFireMove!=='SECOND'&&!d?.victory?.winner&&
    !state.historyLimitReached&&!d?.marshPending&&!d?.marshMovePhysical&&!d?.battleBackPending&&!d?.momentumPending
    ?c.candidates??[]:[];
}
function ancientsCombatHexChoice(state,cell,index){
  const candidates=availableAncientsCombats(state),current=candidates[index];
  const unit=(state.board??[]).find(u=>u.col===cell.col&&u.row===cell.row);
  const piece=unit??(state.leaders??[]).find(l=>l.col===cell.col&&l.row===cell.row);
  if(!piece)return -1;
  if(piece.side===state.you){
    return current?.attackerId===piece.id?index:candidates.findIndex(c=>c.attackerId===piece.id);
  }
  return current?candidates.findIndex(c=>c.attackerId===current.attackerId&&c.targetId===piece.id):-1;
}
const cardNames={ORDER_LIGHT_TROOPS:'Orden a tropas ligeras',ORDER_MEDIUM_TROOPS:'Orden a tropas medias',ORDER_HEAVY_TROOPS:'Orden a tropas pesadas',ORDER_MOUNTED_TROOPS:'Orden a tropas montadas',COORDINATED_ATTACK:'Ataque coordinado',OUT_FLANKED:'Ataque por los flancos',LINE_COMMAND:'Orden en línea',DOUBLE_TIME:'Paso acelerado',MOUNTED_CHARGE:'Carga de tropas montadas',CLASH_OF_SHIELDS:'Choque de escudos',LEADERSHIP_ANY_SECTION:'Liderazgo en cualquier sección',INSPIRED_LEFT_LEADERSHIP:'Liderazgo inspirado izquierdo',INSPIRED_CENTER_LEADERSHIP:'Liderazgo inspirado central',INSPIRED_RIGHT_LEADERSHIP:'Liderazgo inspirado derecho',DARKEN_THE_SKY:'Oscurecer el cielo',MOVE_FIRE_MOVE:'Mover, disparar y mover',RALLY:'Reagrupar',I_AM_SPARTACUS:'Yo soy Espartaco',COUNTER_ATTACK:'Contraataque',FIRST_STRIKE:'Primer golpe'};
function ancientsCardName(id){
  const section=/^ORDER_([234])_(LEFT|CENTER|RIGHT)$/.exec(id??'');
  if(section)return 'Orden a '+section[1]+' unidades o líderes · '+({LEFT:'izquierda',CENTER:'centro',RIGHT:'derecha'}[section[2]]);
  return Object.hasOwn(cardNames,id)?cardNames[id]:id??'';
}
function ancientsCardHint(id,previous){
  if(/^ORDER_[234]_(LEFT|CENTER|RIGHT)$/.test(id??''))return 'Elige piezas de la sección indicada, desde tu perspectiva.';
  const hints={
    ORDER_LIGHT_TROOPS:'Ordena tropas ligeras; la infantería ligera puede atravesar una unidad amiga.',
    ORDER_MEDIUM_TROOPS:'Ordena tropas medias según el tamaño de tu mano.',
    ORDER_HEAVY_TROOPS:'Ordena tropas pesadas según el tamaño de tu mano.',
    ORDER_MOUNTED_TROOPS:'Selecciona tropas montadas o líderes.',
    COORDINATED_ATTACK:'Distribuye una orden por sección.',
    OUT_FLANKED:'Distribuye hasta dos órdenes por cada flanco.',
    LINE_COMMAND:'Selecciona una línea de unidades a pie conectadas.',
    DOUBLE_TIME:'Ordena un grupo de hasta cuatro unidades a pie para combatir de cerca.',
    MOUNTED_CHARGE:'Refuerza el combate cercano de tropas montadas, también el adicional.',
    CLASH_OF_SHIELDS:'Ataca con las unidades ya adyacentes; sin movimiento previo.',
    LEADERSHIP_ANY_SECTION:'Ordena un grupo conectado desde un líder o una unidad alternativa.',
    INSPIRED_LEFT_LEADERSHIP:'Activa un grupo desde un líder de la izquierda o una unidad alternativa.',
    INSPIRED_CENTER_LEADERSHIP:'Activa un grupo desde un líder del centro o una unidad alternativa.',
    INSPIRED_RIGHT_LEADERSHIP:'Activa un grupo desde un líder de la derecha o una unidad alternativa.',
    DARKEN_THE_SKY:'Las unidades con disparo pueden disparar dos veces, por separado.',
    MOVE_FIRE_MOVE:'Separa el movimiento inicial, los disparos y el segundo movimiento.',
    RALLY:'Recupera bloques de unidades elegibles cercanas a líderes y ordénalas.',
    I_AM_SPARTACUS:'Las tiradas determinan las órdenes y el combate recibe una bonificación.',
    FIRST_STRIKE:'Reacción defensiva antes de una tirada de combate cercano.'
  };
  if(id==='COUNTER_ATTACK')return previous?'Reproduce la orden anterior: '+ancientsCardName(previous)+'. El motor aplica el cambio de sección que corresponda.':'No disponible: aún no hay una carta anterior que copiar.';
  return Object.hasOwn(hints,id)?hints[id]:'';
}
function ancientsCardFamily(id){
  if(/^ORDER_[234]_(LEFT|CENTER|RIGHT)$/.test(id??''))return 'Sección';
  if(id==='FIRST_STRIKE')return 'Reacción';
  return 'Táctica';
}
function ancientsCardPlayable(card,state){
  return !!card&&(card.definitionId!=='COUNTER_ATTACK'||!!state.previousCardEffect);
}
function renderAncientsHand(state){
  const grid=el('ancients-hand'),count=el('ancients-hand-count');
  const lab=state?.status==='LAB_ONLY',hand=lab?state.yourHand??[]:[];
  count.textContent=lab?'Tu mano: '+hand.length+' · adversario: '+(state.opponentCardCount??'—')+
    (Number.isSafeInteger(state.drawPileCount)?' · mazo: '+state.drawPileCount:''):'';
  const labels=hand.map(card=>ancientsCardFamily(card.definitionId)+'\n'+ancientsCardName(card.definitionId)+
    (ancientsCardPlayable(card,state)?'':'\nNo disponible'));
  const current=Array.from(grid.children);
  // Preserve focused buttons across refreshes when the hand has not changed.
  if(current.length!==hand.length||current.some((b,i)=>b.value!==hand[i].instanceId||b.textContent!==labels[i])){
    grid.replaceChildren();
    for(const [index,card] of hand.entries()){
      const button=document.createElement('button');
      button.type='button';button.value=card.instanceId;
      button.className='ancients-hand-card '+(ancientsCardFamily(card.definitionId)==='Sección'?'hand-section':ancientsCardFamily(card.definitionId)==='Reacción'?'hand-reaction':'hand-tactical');
      button.textContent=labels[index];
      button.addEventListener('click',()=>{
        if(!Array.from(grid.children).includes(button)||button.disabled||
           cached?.status!=='LAB_ONLY'||!cached.yourHand?.some(c=>c.instanceId===button.value))return;
        el('ancients-card').value=button.value;
        updateAncientsCardChoice(cached);
      });
      grid.appendChild(button);
    }
  }
  for(const [i,button] of Array.from(grid.children).entries()){
    button.disabled=!ancientsCardPlayable(hand[i],state);
    button.title=ancientsCardHint(hand[i].definitionId,state.previousCardEffect);
  }
}
function updateAncientsCardChoice(state){
  const select=el('ancients-card'),button=el('ancients-play'),hint=el('ancients-card-hint');
  const lab=state?.status==='LAB_ONLY',hand=lab?state.yourHand??[]:[];
  const card=hand.find(c=>c.instanceId===select.value);
  const playable=ancientsCardPlayable(card,state);
  for(const tile of Array.from(el('ancients-hand').children))tile.setAttribute('aria-pressed',String(!!card&&tile.value===card.instanceId));
  hint.textContent=card?ancientsCardHint(card.definitionId,state.previousCardEffect):'';
  button.disabled=!lab||state.turn!==state.you||state.phase!=='AWAIT_CARD'||!!state.diceLab?.victory?.winner||!!state.historyLimitReached||!playable;
}

const ancientsBoardScales=Object.freeze({
  overview:'Vista general: todo el tablero cabe a lo ancho. Amplía para seleccionar hexágonos pequeños.',
  detail:'Vista detallada: desplaza el tablero lateralmente si no cabe en la pantalla.',
  large:'Vista ampliada: desplaza el tablero lateralmente para explorar y seleccionar con más precisión.'
});
let ancientsBoardScale='detail';
function setAncientsBoardScale(mode,resetScroll=false){
  if(!Object.hasOwn(ancientsBoardScales,mode))return;
  ancientsBoardScale=mode;
  const viewport=el('ancients-board-viewport');
  viewport.className='ancients-board-'+mode;
  for(const key of Object.keys(ancientsBoardScales))
    el('ancients-board-'+key).setAttribute('aria-pressed',String(key===mode));
  el('ancients-board-scale-hint').textContent=ancientsBoardScales[mode];
  if(resetScroll||mode==='overview'){viewport.scrollLeft=0;viewport.scrollTop=0;}
}

function ancientsOrderBoardHints(state){
  if(state?.status!=='LAB_ONLY'||state.turn!==state.you||state.phase!=='ASSIGN_ORDERS'||
     state.historyLimitReached||state.diceLab?.victory?.winner||!state.selectionCard||state.selectionCard.rallyOptions)return null;
  const selection=state.selectionCard;
  const selectedIds=[...Array.from(el('ancients-units').selectedOptions??[],o=>o.value),
    ...Array.from(el('ancients-leader-orders').selectedOptions??[],o=>o.value)];
  return {candidateIds:[...selection.unitIds,...selection.leaderIds],selectedIds};
}
function toggleAncientsOrderHex(state,cell){
  const hints=ancientsOrderBoardHints(state);
  if(!hints)return false;
  const selection=state.selectionCard;
  const at=p=>p.side===state.you&&p.col===cell.col&&p.row===cell.row;
  const unit=(state.board??[]).find(p=>at(p)&&selection.unitIds.includes(p.id));
  const leader=(state.leaders??[]).find(p=>at(p)&&selection.leaderIds.includes(p.id));
  // Shared hex: eligible unit first; attached leader uses separate selector.
  const piece=unit??leader;
  if(!piece||selection.allRequired)return false;
  const select=el(unit?'ancients-units':'ancients-leader-orders');
  const option=Array.from(select.options??[]).find(o=>o.value===piece.id);
  if(!option||option.disabled)return false;
  option.selected=!option.selected;
  return true;
}
let rallyScope=null;
const rallyInputs=new Map();
function rallyAllocations(){
  return [...rallyInputs].filter(([,select])=>select.value).map(([dieIndex,select])=>({dieIndex,unitId:select.value}));
}
function updateRallyHint(){
  const selection=cached?.selectionCard;
  if(!selection?.rallyOptions)return;
  const remaining={...selection.rallyCapacity},allocations=rallyAllocations();
  let issue='';
  for(const {unitId} of allocations){
    if(--remaining[unitId]<0)issue='Demasiados bloques para '+unitId+'. Cambia el reparto.';
  }
  const unused=selection.rallyOptions.find(o=>!rallyInputs.get(o.dieIndex)?.value&&o.unitIds.some(id=>remaining[id]>0));
  if(!issue&&unused)issue='Asigna el dado '+(unused.dieIndex+1)+'.';
  el('ancients-order').disabled=!!issue;
  el('ancients-order-hint').textContent=issue||(allocations.length?
    'Bloques que se recuperarán al confirmar: '+allocations.length+'.':'Ningún dado permite recuperar bloques. Confirma para continuar.');
}
function renderRally(state){
  const selection=state?.selectionCard;
  const scope=selection?.rallyOptions?[state.matchId,state.you,state.revision].join(':'):null;
  el('ancients-normal-orders').hidden=!!scope;
  el('ancients-rally').hidden=!scope;
  if(scope!==rallyScope){
    rallyScope=scope;
    rallyInputs.clear();
    const group=el('ancients-rally-dice');
    group.replaceChildren();
    if(!scope)return;
    for(const die of selection.rallyOptions){
      const label=document.createElement('label'),select=document.createElement('select');
      label.textContent='Dado '+(die.dieIndex+1)+' · '+ancientsDieFaces[die.face][1]+' ';
      const blank=document.createElement('option');
      blank.value='';blank.textContent=die.unitIds.length?'Sin asignar':'Sin unidad elegible';
      select.appendChild(blank);
      for(const id of die.unitIds){
        const unit=state.board.find(u=>u.id===id),option=document.createElement('option');
        option.value=id;
        option.textContent=id+' ('+(unit.col+1)+','+(unit.row+1)+') · bloques que faltan: '+selection.rallyCapacity[id];
        select.appendChild(option);
      }
      select.disabled=!die.unitIds.length;
      select.addEventListener('change',updateRallyHint);
      rallyInputs.set(die.dieIndex,select);
      label.appendChild(select);group.appendChild(label);
    }
    el('ancients-rally-suggest').disabled=!selection.suggestedAllocations.length;
  }
  if(scope)updateRallyHint();
}
el('ancients-rally-suggest').addEventListener('click',()=>{
  if(!rallyScope)return;
  const suggested=new Map(cached.selectionCard.suggestedAllocations.map(a=>[a.dieIndex,a.unitId]));
  for(const [index,select] of rallyInputs)select.value=suggested.get(index)??'';
  updateRallyHint();
});
function renderAncientsOrderSummary(state){
  const active=state?.status==='LAB_ONLY'&&state.turn===state.you&&state.phase==='ASSIGN_ORDERS'&&!state.historyLimitReached&&!state.diceLab?.victory?.winner;
  const hint=el('ancients-order-hint'),selection=state?.selectionCard;
  renderRally(active&&!state.cardDicePhysical?state:null);
  if(!active||state.cardDicePhysical){hint.textContent='';return;}
  if(selection?.rallyOptions)return;
  const count=Array.from(el('ancients-units').selectedOptions??[]).length+Array.from(el('ancients-leader-orders').selectedOptions??[]).length;
  hint.textContent='Órdenes seleccionadas: '+count+(Number.isSafeInteger(selection?.maximumOrders)?' / '+selection.maximumOrders:'')+'. '+
    (selection?.allRequired?'Todas las unidades indicadas son obligatorias.':selection?'Toca una pieza resaltada para seleccionarla o quitarla. Usa el selector de líderes para ordenar por separado un líder adjunto.':'Usa los selectores de unidades y líderes.')+
    (Number.isSafeInteger(selection?.maximumOrders)&&count>selection.maximumOrders?' Has superado el máximo.':'')+
    ' El servidor valida la combinación al confirmar.';
}

function ancientsActivityHints(state){
  if(state?.status!=='LAB_ONLY'||state.turn!==state.you||state.phase!=='LAB_RESOLUTION_PENDING'||
     state.historyLimitReached||state.diceLab?.victory?.winner)return null;
  const units=(state.board??[]).filter(p=>p.side===state.you);
  const leaders=(state.leaders??[]).filter(p=>p.side===state.you);
  const living=(pieces,ids)=>pieces.filter(p=>(ids??[]).includes(p.id)).map(p=>p.id);
  return {
    orderedIds:[...living(units,state.orderedUnitIds),...living(leaders,state.orderedLeaderIds)],
    movedIds:[...living(units,state.movedUnitIds),...living(leaders,state.movedLeaderIds)],
    battledIds:living(units,state.diceLab?.resolvedUnitIds),
    twiceIds:living(units,state.diceLab?.darken?.twice)
  };
}
function renderAncientsActivity(state,moveIds=[],leaderMoveIds=[],attackIds=[]){
  const summary=el('ancients-activity-summary'),legend=el('ancients-activity-legend');
  const hints=ancientsActivityHints(state);
  legend.hidden=!hints;
  summary.textContent=hints?'Piezas ordenadas: '+hints.orderedIds.length+
    ' · Movimiento registrado: '+hints.movedIds.length+
    ' · Combate consumido: '+hints.battledIds.length+
    (hints.twiceIds.length?' · Doble disparo completado: '+hints.twiceIds.length:'')+
    (state.combatLab?.movementClosed&&state.diceLab?.moveFireMove!=='SECOND'
      ?' · Atacantes disponibles: '+attackIds.length
      :' · Candidatas a mover: '+(moveIds.length+leaderMoveIds.length)):'';
  return hints;
}

// Presentation only; existing command permissions remain authoritative.
// Defensive decisions do not belong exclusively to the turn owner.
let ancientsCardDiceScope='';
function renderAncientsCardDice(state){
  const escape=state?.diceLab?.escapePhysical,marsh=state?.diceLab?.marshMovePhysical;
  const p=state?.status==='LAB_ONLY'?(marsh??escape??state.cardDicePhysical):null;
  const active=!!p&&!state.historyLimitReached&&!state.diceLab?.victory?.winner;
  el('ancients-card-dice').hidden=!p;
  el('ancients-card-dice-status').textContent=p?(marsh?'Marisma · '+(['ATTACHED_LEADER','RETREAT_LEADER'].includes(marsh.risk.kind)?'comprobación de líder '+marsh.risk.leaderId:marsh.risk.unitId??marsh.risk.leaderId)+' · hexágono '+marsh.risk.cell.col+','+marsh.risk.cell.row:escape?'Evasión del líder '+escape.leaderId+' · '+(escape.risk.terrain?'marisma':'unidad '+escape.risk.unitId)+' · paso '+escape.risk.step:p.field==='rallyFaces'?'Reagrupar':'Yo soy Espartaco')+': '+p.count+' dados. '+(p.faces?'Declaración: '+p.faces.join(', ')+'. ':'')+(p.review==='DISPUTED'?'Declaración rechazada.':p.review==='AWAITING_OPPONENT'?'Pendiente de revisión.':'Pendiente de declaración.'):'';
  const input=el('ancients-card-dice-faces');
  const scope=p?[state.matchId,state.you,state.revision].join(':'):'';
  if(ancientsCardDiceScope!==scope){input.value='';ancientsCardDiceScope=scope;}
  input.disabled=!active||!p.canDeclare;
  el('ancients-card-dice-label').hidden=input.disabled;
  for(const [id,allowed] of [['declare',p?.canDeclare],['accept',p?.canReview],['reject',p?.canReview],['retry',p?.canRetry]]){
    const button=el('ancients-card-dice-'+id);button.hidden=button.disabled=!active||!allowed;
  }
}

function renderAncientsDiceMode(state){
  const a=state?.status==='LAB_ONLY'?state.diceModeAgreement:null;
  const panel=el('ancients-dice-mode'),p=a?.proposal;
  panel.hidden=!a;
  const names={DIGITAL:'digitales',PHYSICAL:'físicos (combate, comprobaciones de líder y cartas compatibles)'};
  el('ancients-dice-mode-status').textContent=a?'Dados acordados: '+names[a.mode]+'.'+
    (p?' '+(p.side===state.you?'Has propuesto':'El adversario propone')+' dados '+names[p.mode]+'.':''):'';
  const propose=el('ancients-propose-dice-mode'),accept=el('ancients-accept-dice-mode'),reject=el('ancients-reject-dice-mode');
  propose.hidden=propose.disabled=!a?.canPropose;
  propose.textContent=a?.mode==='DIGITAL'?'Proponer dados físicos':'Proponer dados digitales';
  accept.hidden=accept.disabled=!a?.canAccept;
  reject.hidden=reject.disabled=!a?.canReject;
  reject.textContent=p?.side===state?.you?'Retirar propuesta':'Rechazar propuesta';
}

function renderAncientsPhaseControls(state,{mayRoll=false,canMove=false,hasLeaderMove=false,hasAttacks=false}={}){
  const active=state?.status==='LAB_ONLY'&&!state.historyLimitReached&&!state.diceLab?.victory?.winner;
  const own=active&&state.turn===state.you;
  const resolution=own&&state.phase==='LAB_RESOLUTION_PENDING';
  const review=state?.diceLab?.pending?.review==='AWAITING_OPPONENT';
  const show=(id,value)=>{el(id).hidden=!value;};
  renderAncientsDiceMode(state);
  renderAncientsCardDice(state);
  show('ancients-play',own&&state.phase==='AWAIT_CARD');
  show('ancients-order-controls',own&&state.phase==='ASSIGN_ORDERS'&&!state.cardDicePhysical);
  show('ancients-leader-move-controls',resolution&&canMove&&hasLeaderMove);
  show('ancients-route-controls',resolution&&canMove);
  show('ancients-route-status',resolution&&canMove);
  const revise=resolution&&state.canReviseSectionOrders===true;
  el('ancients-revise-orders').disabled=!revise;
  show('ancients-revise-orders',revise);
  const reviseMovement=resolution&&state.canReviseSectionMovement===true;
  el('ancients-revise-movement').disabled=!reviseMovement;
  show('ancients-revise-movement',reviseMovement);
  show('ancients-finish-movement',resolution&&!el('ancients-finish-movement').disabled);
  show('ancients-end',resolution&&!state.moveReview?.pending);
  show('ancients-attack-controls',active&&hasAttacks);
  show('ancients-combat-board-hint',active&&hasAttacks);
  show('ancients-roll-controls',active&&mayRoll);
  show('ancients-accept-physical',active&&review);
  show('ancients-dispute-physical',active&&review);
  for(const id of ['ancients-cancel-ranged','ancients-roll-leader','ancients-finalize-ranged','ancients-archive-ranged'])
    show(id,active&&!el(id).disabled);
}

const ancientsDieFaces=Object.freeze({
  LIGHT:['L','Ligera','light'],MEDIUM:['M','Media','medium'],HEAVY:['P','Pesada','heavy'],
  LEADER:['★','Líder','leader'],FLAG:['⚑','Bandera','flag'],SWORDS:['⚔','Espadas','swords']
});
function renderAncientsDiceGroup(id,faces){
  const row=el(id);
  row.replaceChildren();
  for(const face of Array.isArray(faces)?faces:[]){
    if(!Object.hasOwn(ancientsDieFaces,face))continue;
    const [symbol,name,kind]=ancientsDieFaces[face];
    const die=document.createElement('span');
    die.className='ancients-die die-'+kind;
    die.textContent=symbol;
    die.title=name;
    die.setAttribute('role','img');
    die.setAttribute('aria-label',name);
    row.appendChild(die);
  }
  row.hidden=!row.children.length;
  return row.children.length;
}
function renderAncientsDiceResults(state){
  const dice=state?.status==='LAB_ONLY'?state.diceLab:null;
  const pending=dice?.pending,last=dice?.last,shown=pending??last;
  const main=renderAncientsDiceGroup('ancients-dice-faces',shown?.roll?.results);
  const extra=renderAncientsDiceGroup('ancients-dice-rerolls',shown?.interpretation?.rerolls);
  const leader=pending?(dice?.leaderPhysical??dice?.leaderCheck):last?.leaderCheck;
  const checks=renderAncientsDiceGroup('ancients-dice-leader-faces',leader?.roll?.results);
  el('ancients-dice-reroll-group').hidden=!extra;
  el('ancients-dice-leader-group').hidden=!checks;
  el('ancients-dice-results').hidden=!main&&!extra&&!checks;
  const reviews={SERVER_GENERATED:'Dados digitales',AWAITING_OPPONENT:'Declaración física pendiente de revisión',
    ACCEPTED:'Declaración física aceptada',DISPUTED:'Declaración física rechazada'};
  let status='';
  if(shown){
    status=(pending?'Tirada actual':'Última tirada del turno')+' — '+(reviews[shown.review]??'Tirada');
    if(pending)status+=' · efectos todavía no consolidados';
    else if(last.outcome==='DIRECT_HITS_APPLIED')status+=' · efectos aplicados';
    else if(last.outcome==='ARCHIVED_WITHOUT_EFFECTS')status+=' · archivada sin efectos';
    if(!pending&&state.combatLab?.plan)status+=' · el ataque actual aún no tiene tirada';
  }
  el('ancients-dice-result-title').textContent=status;
}

function ancientsExitDraftAllowed(state,draft){
  if(!draft||draft.kind==='LEADER'||state?.scenarioUnitExit?.rule.side!==state.you)return false;
  if(Array.isArray(state.scenarioExitOptions))return state.scenarioExitOptions.some(o=>o.unitId===draft.unitId&&
    o.paths.some(path=>path.length===draft.path.length&&path.every((c,i)=>c.col===draft.path[i].col&&c.row===draft.path[i].row)));
  const end=draft.path.at(-1)??draft.origin;
  return Array.isArray(state.scenarioExitCells)?state.scenarioExitCells.some(c=>c.col===end.col&&c.row===end.row):end.row===(state.you==='A'?0:8);
}

function ancientsEscapeRiskName(risk){
  return risk.terrain==='MARSH'?'Marisma, paso '+risk.step:
    risk.unitId?'Unidad enemiga '+risk.unitId+', paso '+risk.step:'Comprobación de escape';
}
function ancientsEscapeRouteLabel(option){
  if(option.trapped)return 'Sin salida: confirmar baja del líder';
  const route=option.path.map(p=>'('+(p.col+1)+','+(p.row+1)+')').join(' → ');
  return (option.exit?(route?route+' → fuera del tablero':'Salir del tablero'):route)+
    (option.risks?.length?' · riesgos: '+option.risks.map(r=>ancientsEscapeRiskName(r)+' ('+r.diceCount+(r.diceCount===1?' dado)':' dados)')).join('; '):'');
}

let ancientsHistoryScope='',historyPage=null,historyCursors=[],historyRequest=0;
function historyButtons(busy=false){
  el('history-older').disabled=busy||!(historyPage?.firstSequence>1);
  el('history-newer').disabled=busy||!historyCursors.length;
  el('history-latest').disabled=busy||!historyCursors.length;
}
async function navigateHistory(direction){
  if(!historyPage||!cached)return;
  const ticket=privateScope.capture(),id=cached.matchId,request=++historyRequest;
  const cursors=direction==='older'?[...historyCursors,historyPage.firstSequence]:
    direction==='newer'?historyCursors.slice(0,-1):[];
  const current=()=>request===historyRequest&&privateScope.isCurrent(ticket,id);
  historyButtons(true);
  try{
    let page=cached.publicHistory;
    if(cursors.length){
      const before=cursors.at(-1);
      const data=await api('GET','/api/matches/'+id+'/ancients-lab/history?before='+before);
      if(!current())return;
      page=data.publicHistory;
      if(data.matchId!==id||page?.total!==cached.revision||page.items?.at(-1)?.sequence!==before-1){
        revisionRefresh.request();
        message('El historial ha cambiado. Actualizando la partida.');
        return;
      }
    }
    historyCursors=cursors;
    showHistoryPage(cached,page);
  }catch(error){
    if(current()){
      message('No se pudo consultar el historial. Vuelve a intentarlo.');
      revisionRefresh.request();
    }
  }finally{if(current())historyButtons();}
}
for(const direction of ['older','newer','latest']){
  el('history-'+direction).addEventListener('click',()=>navigateHistory(direction));
}
function renderAncientsHistory(state){
  const history=state?.status==='LAB_ONLY'&&Array.isArray(state.publicHistory?.items)?state.publicHistory:null;
  const panel=el('ancients-history');
  panel.hidden=!history;
  const scope=history?[state.matchId,state.you,state.revision].join(':'):'';
  if(history&&ancientsHistoryScope===scope)return;
  ancientsHistoryScope=scope;
  historyRequest++;
  historyCursors=[];
  showHistoryPage(state,history);
}
function showHistoryPage(state,history){
  const panel=el('ancients-history'),list=el('ancients-history-items');
  historyPage=history;
  historyButtons();
  list.replaceChildren();
  list.scrollTop=0;
  el('ancients-history-summary').textContent=!history?'':history.total===0?'Todavía no hay acciones registradas.':
    'Acciones públicas '+history.firstSequence+'–'+history.items.at(-1).sequence+' de '+history.total+'.';
  if(!history){panel.open=false;return;}
  for(const entry of [...history.items].reverse()){
    const item=document.createElement('li'),heading=document.createElement('strong');
    const faction=state.scenario?.factions?.[entry.side]??entry.side;
    heading.textContent='#'+entry.sequence+(faction?' · '+faction:'')+' · '+entry.title;
    item.appendChild(heading);
    const lines=[...(entry.cardDefinitionId?['Carta: '+ancientsCardName(entry.cardDefinitionId)]:[]),
      ...(entry.effectiveCardDefinitionId?['Efecto: '+ancientsCardName(entry.effectiveCardDefinitionId)]:[]),...entry.details];
    if(lines.length){const body=document.createElement('p');body.textContent=lines.join(' · ');item.appendChild(body);}
    list.appendChild(item);
  }
}
function renderMoveReview(state){
  const review=state?.moveReview,own=review?.requester===state?.you;
  el('move-review').hidden=!review;
  el('request-move-review').hidden=!review||!own||review.pending;
  el('withdraw-move-review').hidden=!review?.pending||!own;
  el('accept-move-review').hidden=el('reject-move-review').hidden=!review?.pending||own;
  el('move-review-description').textContent=!review?'':
    (review.pending?(own?'Has pedido rectificar':'Tu rival pide rectificar'):'Puedes solicitar rectificar')+
    ' el movimiento #'+review.revision+'. Si se acepta, se deshace ese movimiento y se reabre la fase.';
}
function renderScenarioPreview(){
  const panel=el('ancients-preview');
  panel.textContent='';
  panel.hidden=true;
  if(el('ancients-scenario-label').hidden)return;
  const entry=cached?.ancientsScenarios?.find(s=>s.id===el('ancients-scenario').value);
  const info=entry?.preview;
  if(!info)return;
  const labels={sacredBand:'Banda Sagrada',handGrowth:'ampliación de mano',
    leaderLoss:'victoria por pérdida de líder',unitExit:'salida de unidades',reserve:'reservas'};
  const name=side=>entry.factions?.[side]?entry.factions[side]+' ('+side+')':'Bando '+side;
  const lines=['Empieza '+name(info.startingSide)+'.'];
  for(const side of ['A','B']){
    const cards=info.handSizes[side],target=info.victoryTargets[side];
    lines.push(name(side)+' · '+cards+(cards===1?' carta':' cartas')+' de inicio · '+
      target+(target===1?' medalla':' medallas')+' para ganar.');
  }
  if(info.objectiveCount)lines.push('Objetivos territoriales ('+info.objectiveCount+').');
  const features=info.features.map(key=>labels[key]).filter(Boolean);
  if(features.length)lines.push('Reglas especiales · '+features.join(', ')+'.');
  panel.textContent=lines.join(' ');
  panel.hidden=false;
}
el('ancients-scenario').addEventListener('change',renderScenarioPreview);
function renderAncients() {
  const lab=cached?.status==='LAB_ONLY';
  const ready=lobbyStatus==='READY'&&Boolean(cached?.matchId);
  syncAncientsWatch();
  renderMoveReview(lab?cached:null);
  el('ancients-details').hidden=!ready;
  el('ancients-start').disabled=!ready||lab||cached?.you!=='A'||
    cached?.revision!==0||Boolean(cached?.phase);
  const available=Array.isArray(cached?.ancientsScenarios)?cached.ancientsScenarios:[];
  const scenarioSelect=el('ancients-scenario'),selectedScenario=scenarioSelect.value;
  scenarioSelect.replaceChildren();
  for(const entry of available){const option=document.createElement('option');option.value=entry.id;option.textContent=entry.title+(entry.provenance?.kind==='OFFICIAL'?' — oficial':entry.provenance?.kind==='COMMUNITY'?' — comunidad':entry.provenance?.kind==='ORIGINAL'?' — original':'');scenarioSelect.appendChild(option);}
  if(available.some(e=>e.id===selectedScenario))scenarioSelect.value=selectedScenario;
  el('ancients-scenario-label').hidden=el('ancients-start').disabled||!available.length;
  renderScenarioPreview();
  el('ancients-refresh').disabled=!ready;
  el('ancients-controls').hidden=!lab;
  renderAncientsFinal(lab?cached:{});
  renderAncientsHistory(lab?cached:null);
  renderAncientsScenarioConditions(lab?cached:null);
  if(!lab){
    ancientsDraft=null;ancientsDraftScope=null;ancientsRetry=null;
    el('ancients-ranged-choice').replaceChildren();
    el('ancients-card').replaceChildren();
    renderAncientsHand(null);
    updateAncientsCardChoice(null);
    setAncientsBoardScale('detail',true);
    el('ancients-units').replaceChildren();el('ancients-leader-orders').replaceChildren();
    renderAncientsOrderSummary(null);
    renderAncientsActivity(null);
    renderAncientsPhaseControls(null);
    renderAncientsDiceResults(null);
    el('ancients-status').textContent=ready
      ? 'Demo de Ancients no iniciada. Requiere activación local expresa.'
      : 'No hay partida preparada.';
    return;
  }
  const victory=cached.diceLab?.victory,finished=!!victory?.winner;
  const stopped=finished||cached.historyLimitReached===true||!!cached.moveReview?.pending;
  const isTurn=!stopped&&cached.turn===cached.you;
  const combat=cached.combatLab;
  const mfm=cached.diceLab?.moveFireMove,secondMove=mfm==='SECOND';
  const movementClosed=combat?.movementClosed===true&&!secondMove;
  const marshPending=!!(cached.diceLab?.marshPending||cached.diceLab?.marshMovePhysical);
  const movementLocked=movementClosed||marshPending;
  const next=ancientsNextAction(cached);
  el('ancients-next-action').textContent=next.side===null?next.label:
    (next.side===cached.you?'Tu acción: ':'Esperando al adversario: ')+next.label;
  const scope=[cached.matchId,cached.you,cached.revision,cached.phase].join(':');
  if(ancientsDraftScope!==scope){
    ancientsDraft=null;ancientsRetry=null;ancientsDraftScope=scope;
    for(const n of [1,2])el('ancients-rampage-die-'+n).value='';
    el('ancients-ranged-choice').value='';
    el('ancients-units').replaceChildren();el('ancients-leader-orders').replaceChildren();
    for(let i=1;i<=7;i++)el('ancients-physical-die-'+i).value='';
    for(let i=1;i<=2;i++)el('ancients-leader-die-'+i).value='';
  }
  el('ancients-status').textContent=
    finished?`Partida terminada · ${victory.winner==='DRAW'?'Empate':victory.winner===cached.you?'Victoria':'Derrota'} · revisión ${cached.revision}`:
    cached.historyLimitReached?'Límite de comandos del laboratorio alcanzado. Consulta disponible; partida sin resolución.':
    `${cached.scenario?.title??'Ancients experimental'} · ${cached.phase} · turno ${cached.scenario?.factions?.[cached.turn]??cached.turn} · revisión ${cached.revision}`;
  const terrainNames={FOREST:'bosque',HILL:'colina',
    BROKEN_GROUND:'terreno accidentado',RIVER:'río infranqueable',FORDABLE_RIVER:'río vadeable',SEACOAST:'costa',BRIDGE:'puente',FORTIFIED_CAMP:'campamento fortificado',RAMPART:'empalizada',MARSH:'marisma',BUILDING:'edificio',FORTIFIED_CITY_WALL:'muralla infranqueable',LAKE:'lago infranqueable',STEEP_HILL:'colina escarpada infranqueable'};
  el('ancients-terrain-info').textContent='Terreno del escenario: '+
    (cached.terrain?.length
      ?cached.terrain.map(x=>`${terrainNames[x.kind]??'desconocido'} (${x.col+1},${x.row+1})`).join('; ')
      :'solo hexágonos despejados')+'.';
  if(cached.diceLab?.marshLast?.length)el('ancients-terrain-info').textContent+=' Última comprobación de marisma: '+cached.diceLab.marshLast.map(c=>(c.unitId??c.leaderId)+' ('+(c.cell.col+1)+','+(c.cell.row+1)+'): '+c.face+(c.blocksLost?' · un bloque perdido':'')+(c.unitEliminated?' · unidad eliminada':'')+(c.leaderFaces?.length?' · líder: '+c.leaderFaces.join(', '):'')+(c.leaderEliminated?' · líder eliminado':'')).join('; ')+'.';
  const selection=cached.selectionCard;
  const clash=(cached.effectiveCardInPlay??cached.cardInPlay)==='CLASH_OF_SHIELDS',darken=!!cached.diceLab?.darken,noMove=clash||darken;
  if(cached.cardInPlay)el('ancients-status').textContent+=' · '+ancientsCardName(cached.cardInPlay);
  if(isTurn&&selection&&!selection.rallyOptions)el('ancients-status').textContent+=' · máximo '+selection.maximumOrders+' órdenes'+(selection.fallback?' (sin tropas de esa clase)':selection.family==='LEADERSHIP'?' (grupo contiguo desde un líder válido o una sola unidad; sin separar líderes adjuntos)':selection.connected?' (grupo de unidades contiguas)':'');
  if(cached.cardInPlay==='COUNTER_ATTACK')el('ancients-status').textContent+=' · Contraataque: '+ancientsCardName(cached.effectiveCardInPlay);
  if(darken)el('ancients-status').textContent+=' · Doble disparo: '+cached.diceLab.resolvedUnitIds.length+' unidades han disparado, '+cached.diceLab.darken.twice.length+' dos veces';
  if(mfm)el('ancients-status').textContent+=' · '+(secondMove?'Segundo movimiento':movementClosed?'Disparos':'Primer movimiento');
  if(cached.diceLab?.rallyFaces)el('ancients-status').textContent+=' · Dados de reagrupación: '+cached.diceLab.rallyFaces.map(face=>ancientsDieFaces[face][1]).join(', ');
  if(cached.diceLab?.spartacusFaces)el('ancients-status').textContent+=' · Dados de Espartaco: '+cached.diceLab.spartacusFaces.join(', ')+' · Cada símbolo de unidad da una orden; cada líder es comodín';
  const cardSelect=el('ancients-card');
  const chosen=cardSelect.value;
  cardSelect.replaceChildren();
  for(const card of cached.yourHand??[]){
    const option=document.createElement('option');
    option.value=card.instanceId;
    option.textContent=ancientsCardName(card.definitionId);
    option.disabled=!ancientsCardPlayable(card,cached);
    cardSelect.appendChild(option);
  }
  const playableCards=(cached.yourHand??[]).filter(c=>ancientsCardPlayable(c,cached));
  cardSelect.value=playableCards.some(c=>c.instanceId===chosen)?chosen:playableCards[0]?.instanceId??'';
  renderAncientsHand(cached);
  updateAncientsCardChoice(cached);
  const unitSelect=el('ancients-units');
  const selected=new Set(Array.from(unitSelect.selectedOptions??[],x=>x.value));
  unitSelect.replaceChildren();
  if(!selection?.rallyOptions)for(const unit of cached.board??[]){
    if(unit.side!==cached.you||selection&&!selection.unitIds.includes(unit.id))continue;
    const option=document.createElement('option');
    option.value=unit.id;
    option.textContent=`${unit.id} (${unit.unitType}${unit.sacredBand?', Banda Sagrada':''}, ${unit.col+1},${unit.row+1})`;
    option.selected=!!selection?.allRequired||selected.has(unit.id);
    option.disabled=!!selection?.allRequired;
    unitSelect.appendChild(option);
  }
  const leaderOrderSelect=el('ancients-leader-orders');
  const chosenLeaders=new Set(Array.from(
    leaderOrderSelect.selectedOptions??[],o=>o.value));
  leaderOrderSelect.replaceChildren();
  for(const leader of cached.leaders??[]){
    if(leader.side!==cached.you||selection&&!selection.leaderIds.includes(leader.id))continue;
    const option=document.createElement('option');
    option.value=leader.id;
    option.textContent=`${leader.id} (${leader.col+1},${leader.row+1})`;
    option.selected=chosenLeaders.has(leader.id);
    leaderOrderSelect.appendChild(option);
  }
  const orderedLeaders=new Set(cached.orderedLeaderIds??[]);
  const movedLeaders=new Set(cached.movedLeaderIds??[]);
  const availableLeaders=(cached.leaders??[]).filter(l=>l.side===cached.you&&
    orderedLeaders.has(l.id)&&!movedLeaders.has(l.id));
  const leaderChoice=el('ancients-leader-choice');
  const previousLeader=leaderChoice.value;
  leaderChoice.replaceChildren();
  const blank=document.createElement('option');
  blank.value='';blank.textContent='Selecciona un líder';
  leaderChoice.appendChild(blank);
  for(const leader of availableLeaders){
    const option=document.createElement('option');
    option.value=leader.id;
    option.textContent=leader.id;
    leaderChoice.appendChild(option);
  }
  leaderChoice.value=availableLeaders.some(l=>l.id===previousLeader)
    ?previousLeader:(availableLeaders[0]?.id??'');
  el('ancients-select-leader').disabled=!isTurn||
    cached.phase!=='LAB_RESOLUTION_PENDING'||movementLocked||noMove||availableLeaders.length===0;
  const ordered=new Set(Array.isArray(cached.orderedUnitIds)?cached.orderedUnitIds:[]);
  const moved=new Set((cached.movedUnitIds??[]).filter(id=>!(cached.scenarioReserveMovableIds??[]).includes(id)));
  const locked=new Set(Array.isArray(cached.unitsLockedByLeader)?cached.unitsLockedByLeader:[]);
  const selectable=movementLocked||!isTurn||noMove?[]:(cached.board??[]).filter(u=>u.side===cached.you&&
    ordered.has(u.id)&&!moved.has(u.id)&&!locked.has(u.id)).map(u=>u.id);
  el('ancients-order').disabled=!isTurn||cached.phase!=='ASSIGN_ORDERS'||!!cached.cardDicePhysical;
  renderAncientsOrderSummary(cached);
  const reserve=cached.scenarioReserveOptions,rc=el('ancients-reserve-controls');
  if(rc){
    rc.hidden=!isTurn||!reserve;
    if(reserve&&isTurn){
      const section=el('ancients-reserve-section'),leader=el('ancients-reserve-leader'),oldSection=section.value,oldLeader=leader.value;
      section.replaceChildren();leader.replaceChildren();
      for(const o of reserve.options){const option=document.createElement('option');option.value=o.section;option.textContent=o.section+' ('+o.cells.map(c=>c.col+1).join(', ')+')';section.appendChild(option);}
      for(const u of reserve.units){const option=document.createElement('option');option.value=u.id;option.textContent=u.id+' '+u.type;leader.appendChild(option);}
      if(reserve.options.some(o=>o.section===oldSection))section.value=oldSection;
      if(reserve.units.some(u=>u.id===oldLeader))leader.value=oldLeader;
      el('ancients-reserve-info').textContent='Orden alternativo de liderazgo: '+reserve.units.map(u=>u.id+' ('+u.type+')').join(', ')+'. Selecciona tres columnas libres del mismo sector en la última fila enemiga.';
    }
  }
  const exitButton=el('ancients-exit-unit');
  if(exitButton){const rule=cached.scenarioUnitExit?.rule;
    exitButton.hidden=rule?.side!==cached.you;
    const authorized=ancientsExitDraftAllowed(cached,ancientsDraft);
    el('ancients-exit-options-hint').textContent=rule?.side===cached.you&&Array.isArray(cached.scenarioExitOptions)&&isTurn&&cached.phase==='LAB_RESOLUTION_PENDING'&&!movementLocked
      ?cached.scenarioExitOptions.length+' unidades con una ruta de salida disponible. '+(authorized?'La ruta seleccionada permite salir del tablero.':'La salida consume un paso adicional de movimiento.'):'';

    exitButton.disabled=!isTurn||movementLocked||noMove||cached.phase!=='LAB_RESOLUTION_PENDING'||!ancientsDraft||ancientsDraft.kind==='LEADER'||!authorized;
    exitButton.textContent='Salir por borde enemigo (+'+(rule?.banners??1)+' med.)';
  }
  el('ancients-end').disabled=stopped||(cached.phaseActions?!cached.phaseActions.canEndTurn:!isTurn||cached.phase!=='LAB_RESOLUTION_PENDING'||Boolean(combat?.plan)||!!cached.diceLab?.battleBackPending||!!cached.diceLab?.momentumPending||!!cached.diceLab?.bonusClosePending||!!combat?.pendingWarriorCharges?.length||marshPending);
  el('ancients-finish-movement').hidden=!combat;
  const finishMove=el('ancients-finish-movement');
  finishMove.textContent=mfm==='FIRST'&&movementClosed?'Terminar disparos / segundo movimiento':'Terminar movimiento';
  finishMove.disabled=stopped||(cached.phaseActions?!cached.phaseActions.canFinishMovement:marshPending||!combat||!isTurn||cached.phase!=='LAB_RESOLUTION_PENDING'||secondMove||(movementClosed&&(!mfm||!!combat.plan)));
  el('ancients-clear-path').disabled=!ancientsDraft;
  el('ancients-move').disabled=!isTurn||movementLocked||noMove||cached.phase!=='LAB_RESOLUTION_PENDING'||
    !ancientsDraft?.path.length||!!(ancientsDraft?.kind!=='LEADER'&&ancientsDraft?.path.length&&(cached.board??[]).some(u=>u.col===ancientsDraft.path.at(-1).col&&u.row===ancientsDraft.path.at(-1).row));
  el('ancients-route-status').textContent=ancientsDraft
    ? `${ancientsDraft.kind==='LEADER'?'Líder':'Unidad'} ${ancientsDraft.unitId}: ${ancientsDraft.path.length} hexágonos. Confirma para validar en el servidor.`
    : marshPending?'Resuelve los dados de marisma o la evasión del líder antes de continuar.':darken&&!movementClosed?'Oscurecer el cielo: solo disparos; cierra la fase de movimiento.':clash&&!movementClosed?'Choque de escudos: las unidades no se mueven antes del combate. Cierra la fase de movimiento.':movementClosed?'Movimiento cerrado. Prepara un ataque si está disponible.':`${selectable.length} unidades ordenadas disponibles; selecciona una sobre el tablero.`;
  el('ancients-combat').hidden=!combat||(!movementClosed&&!marshPending);
  const choice=el('ancients-ranged-choice'),oldChoice=choice.value;
  choice.replaceChildren();
  const candidates=availableAncientsCombats(cached);
  for(const [index,candidate] of candidates.entries()){
    const option=document.createElement('option');
    option.value=String(index);
    option.textContent=`${candidate.bonusClose?'Combate adicional':candidate.kind==='CLOSE_PREVIEW'?'Cuerpo a cuerpo':'A distancia'}: ${candidate.attackerId} → ${candidate.loneLeader?'líder ':''}${candidate.targetId} (${candidate.diceCount} dados)`;
    choice.appendChild(option);
  }
  if(candidates.length)choice.value=candidates[Number(oldChoice)]?oldChoice||'0':'0';
  const chosenAttack=candidates[Number(choice.value)];
  const attackers=[...new Set(candidates.map(c=>c.attackerId))];
  const targets=chosenAttack?[...new Set(candidates.filter(c=>c.attackerId===chosenAttack.attackerId).map(c=>c.targetId))]:[];
  el('ancients-combat-board-hint').textContent=chosenAttack?
    'Atacante '+chosenAttack.attackerId+'; objetivo '+chosenAttack.targetId+'. Pulsa una unidad propia destacada y después un rival marcado, o cambia la lista. Confirma para preparar el ataque.':'';
  el('ancients-prepare-ranged').disabled=!chosenAttack;
  const dice=cached.diceLab,pending=dice?.pending,last=dice?.last;
  el('ancients-cancel-ranged').disabled=stopped||(cached.combatActions?!cached.combatActions.canCancel:!isTurn||!combat?.plan||!!pending||marshPending||!!dice?.escapePhysical||!!dice?.rampagePhysical||!!dice?.leaderPhysical||!!combat?.plan?.evadeOptions?.length||!!combat?.plan?.battleBack||!!combat?.plan?.bonusClose||!!dice?.firstStrikePending||!!dice?.firstStrikeResumed);
  const plan=combat?.plan;
  el('ancients-combat-status').textContent=plan
    ?`Preparación: ${plan.attackerId} → ${plan.targetId}. Distancia ${plan.distance}; movimiento ${plan.movedSteps}; ${plan.diceCount} dados (base: ${plan.baseDice}${plan.cardBonusDice?' · carta +'+plan.cardBonusDice:''}).`
    :!isTurn?'El adversario prepara su combate.':candidates.length
      ?`${candidates.length} ataques disponibles.`:'No hay ataques disponibles en esta posición.';
  el('ancients-banners').textContent=dice?.banners?`Medallas: A ${dice.banners.A}${victory?'/'+victory.targets.A:''} · B ${dice.banners.B}${victory?'/'+victory.targets.B:''}`+(finished?` · ${victory.winner==='DRAW'?'Empate':'Vencedor: '+victory.winner}${victory.reason==='DESIGNATED_LEADER_LOST'?' (pérdida del líder decisivo)':''}`:''):'';
  el('ancients-dice-controls').hidden=!dice||(!movementClosed&&!marshPending);
  const unitEvadeChoice=el('ancients-unit-evade-choice'),oldUnitEvade=unitEvadeChoice.value;
  unitEvadeChoice.replaceChildren();
  if(dice?.unitEvadePending&&dice.canChooseUnitEvade){
    for(const path of [[],...(plan?.evadeOptions??[])]){
      const option=document.createElement('option');
      option.value=JSON.stringify(path);
      option.textContent=path.length?'Evadir: '+path.map(c=>'('+ (c.col+1)+','+(c.row+1)+')').join(' → '):'Permanecer y combatir';
      unitEvadeChoice.appendChild(option);
    }
    if([...unitEvadeChoice.options].some(o=>o.value===oldUnitEvade))unitEvadeChoice.value=oldUnitEvade;
  }
  el('ancients-unit-evade-controls').hidden=!dice?.unitEvadePending;
  el('ancients-confirm-unit-evade').disabled=stopped||!dice?.canChooseUnitEvade;
  unitEvadeChoice.disabled=stopped||!dice?.canChooseUnitEvade;
  el('ancients-unit-evade-status').textContent=dice?.unitEvadePending
    ?dice.canChooseUnitEvade?'Elige permanecer o evadir antes de la tirada.':'El defensor debe decidir antes de tirar.'
    :'';
  const mayRoll=!!dice&&!stopped&&(cached.combatActions?cached.combatActions.canRoll:!marshPending&&!dice.escapePhysical&&!dice.rampagePhysical&&!dice.leaderPhysical&&(dice.combatSide??cached.turn)===cached.you&&!!plan&&!pending&&!dice.unitEvadePending&&!dice.firstStrikePending);
  const mode=cached.diceModeAgreement?.mode;
  const digitalAllowed=mode!=='PHYSICAL',physicalAllowed=mode!=='DIGITAL';
  el('ancients-roll-digital').disabled=!mayRoll||!digitalAllowed;
  el('ancients-roll-digital').hidden=!digitalAllowed;
  el('ancients-declare-physical').disabled=!mayRoll||!physicalAllowed;
  el('ancients-physical-inputs').hidden=!physicalAllowed;
  const rerollField=el('ancients-elephant-rerolls');
  const repeats=!!plan?.elephantAttack&&plan.swordsHit&&!plan.evadePath?.length;
  el('ancients-elephant-reroll-controls').hidden=!repeats;
  rerollField.disabled=!mayRoll||!physicalAllowed||!repeats;
  if(!repeats||pending)rerollField.value='';
  el('ancients-elephant-red-controls').hidden=!dice?.elephantRedPending;
  el('ancients-elephant-red-ignore').disabled=stopped||!dice?.canChooseElephantRed;
  el('ancients-elephant-red-accept').disabled=stopped||!dice?.canChooseElephantRed;
  for(let i=1;i<=7;i++){
    el('ancients-physical-die-'+i).disabled=!mayRoll||!physicalAllowed||i>(plan?.diceCount??0);
    if(i>1)el('ancients-physical-die-'+i+'-label').hidden=i>(plan?.diceCount??0);
  }
  const first=dice?.firstStrikePending;
  el('ancients-decline-battle-back').textContent=first?'No jugar Primer golpe':'Renunciar a responder';
  el('ancients-decline-battle-back').hidden=!first&&!dice?.battleBackPending;
  el('ancients-decline-battle-back').disabled=stopped||!(first?dice.canDeclineFirstStrike:dice?.canDeclineBattleBack);
  el('ancients-accept-battle-back').textContent=first?'Jugar Primer golpe':'Responder al combate';
  el('ancients-accept-battle-back').hidden=!first&&!dice?.battleBackPending;
  el('ancients-accept-battle-back').disabled=stopped||!(first?dice.canAcceptFirstStrike:dice?.canAcceptBattleBack);
  if(first)el('ancients-combat-status').textContent='Primer golpe: el defensor debe decidir antes de la tirada.';
  else if(dice?.battleBackPending)el('ancients-combat-status').textContent=
    'Respuesta al combate pendiente. El defensor debe decidir si responde o renuncia.';
  const momentumChoice=el('ancients-momentum-choice'),oldMomentum=momentumChoice.value;
  momentumChoice.replaceChildren();
  const momentumOptions=dice?.momentumOptions??[];
  if(dice?.canChooseMomentum){
    for(const path of [[],...momentumOptions.map(o=>o.path)]){
      const option=document.createElement('option');option.value=JSON.stringify(path);
      option.textContent=path.length?'Avanzar: '+path.map(c=>'('+(c.col+1)+','+(c.row+1)+')').join(' → '):'Renunciar al avance';
      momentumChoice.appendChild(option);
    }
    if([[],...momentumOptions.map(o=>o.path)].some(p=>JSON.stringify(p)===oldMomentum))momentumChoice.value=oldMomentum;
  }
  el('ancients-momentum-controls').hidden=!dice?.momentumPending;
  el('ancients-confirm-momentum').disabled=stopped||!dice?.canChooseMomentum;
  momentumChoice.disabled=stopped||!dice?.canChooseMomentum;
  el('ancients-momentum-status').textContent=dice?.canChooseMomentum?'Puedes avanzar al hexágono liberado o renunciar.':'El atacante debe decidir si avanza.';
  el('ancients-decline-bonus-close').hidden=!dice?.bonusClosePending;
  el('ancients-decline-bonus-close').disabled=stopped||marshPending||!dice?.canDeclineBonusClose;
  if(dice?.bonusClosePending)el('ancients-combat-status').textContent='Combate adicional disponible: el atacante puede seleccionar un objetivo adyacente o renunciar.';
  if(isTurn&&!plan&&!dice?.momentumPending&&!dice?.battleBackPending&&!dice?.bonusClosePending&&combat?.pendingWarriorCharges?.length)
    el('ancients-combat-status').textContent='Carga obligatoria pendiente: '+combat.pendingWarriorCharges.join(', ')+'. Selecciona un combate cuerpo a cuerpo.';
  if(plan?.bonusClose)el('ancients-combat-status').textContent=`Combate adicional: ${plan.attackerId} → ${plan.targetId} (${plan.diceCount} dados).`;
  if(plan?.firstStrike)el('ancients-combat-status').textContent=`Primer golpe: ${plan.attackerId} → ${plan.targetId} (${plan.diceCount} dados).`;
  else if(plan?.battleBack)el('ancients-combat-status').textContent=`Respuesta al combate: ${plan.attackerId} → ${plan.targetId} (${plan.diceCount} dados).`;
  el('ancients-accept-physical').disabled=stopped||!dice?.canReview;
  el('ancients-dispute-physical').disabled=stopped||!dice?.canReview;
  el('ancients-finalize-ranged').disabled=stopped||!dice?.canFinalize;
  el('ancients-roll-leader').disabled=stopped||!digitalAllowed||!dice?.canRollLeader;
  el('ancients-roll-leader').hidden=!dice?.banners;
  const leaderPhysical=dice?.leaderPhysical,leaderCount=dice?.leaderDiceCount;
  const mayDeclareLeader=!stopped&&physicalAllowed&&dice?.canRollLeader&&[1,2].includes(leaderCount);
  el('ancients-leader-physical-controls').hidden=!mayDeclareLeader&&!leaderPhysical;
  el('ancients-leader-physical-inputs').hidden=!mayDeclareLeader;
  el('ancients-leader-die-2-label').hidden=leaderCount!==2;
  for(let i=1;i<=2;i++)el('ancients-leader-die-'+i).disabled=!mayDeclareLeader||i>leaderCount;
  el('ancients-declare-leader-physical').disabled=!mayDeclareLeader;
  el('ancients-accept-leader-physical').hidden=leaderPhysical?.review!=='AWAITING_OPPONENT';
  el('ancients-dispute-leader-physical').hidden=leaderPhysical?.review!=='AWAITING_OPPONENT';
  el('ancients-retry-leader-physical').hidden=leaderPhysical?.review!=='DISPUTED';
  el('ancients-accept-leader-physical').disabled=stopped||!dice?.canReviewLeaderPhysical;
  el('ancients-dispute-leader-physical').disabled=stopped||!dice?.canReviewLeaderPhysical;
  el('ancients-retry-leader-physical').disabled=stopped||!dice?.canRetryLeaderPhysical;
  el('ancients-retry-physical').hidden=pending?.review!=='DISPUTED';
  el('ancients-retry-physical').disabled=stopped||marshPending||!dice?.canRetryPhysical;
  // Retain the historical archive operation only for other unsupported lab
  // outcomes. The normal response to a physical dispute is a fresh roll.
  el('ancients-archive-ranged').hidden=pending?.review==='DISPUTED';
  el('ancients-archive-ranged').disabled=stopped||marshPending||pending?.review==='DISPUTED'||!dice?.canArchive||!!dice?.leaderEvasionAvailable;
  const evadeChoice=el('ancients-evasion-choice'),oldEvasion=evadeChoice.value;
  const evasionOptions=dice?.leaderEvasionOptions??[];
  evadeChoice.replaceChildren();
  for(const candidate of evasionOptions){
    const option=document.createElement('option');
    option.value=JSON.stringify(candidate);
    option.textContent=ancientsEscapeRouteLabel(candidate);
    evadeChoice.appendChild(option);
  }
  if(evasionOptions.some(o=>JSON.stringify(o)===oldEvasion))evadeChoice.value=oldEvasion;
  el('ancients-evasion-controls').hidden=!!dice?.escapePhysical||dice?.blocker!=='LEADER_EVASION_PENDING';
  el('ancients-evade-leader').disabled=stopped||!dice?.canEvadeLeader;
  el('ancients-evasion-status').textContent=dice?.leaderEvasionAvailable
    ?dice.canEvadeLeader?(dice.marshPending?'Pérdida de unidad en marisma: elige la evasión del líder.':'Elige la ruta de evasión de tu líder.'):'El adversario debe elegir la evasión de su líder.'
    :'No hay una ruta sin enemigos disponible en este laboratorio.';
  const morale=dice?.moralePreview,decision=dice?.morale??last?.morale;
  const moraleChoice=el('ancients-morale-choice'),previousMorale=moraleChoice.value;
  moraleChoice.replaceChildren();
  if(dice?.canChooseMorale){
    for(let n=0;n<=morale.maxIgnored;n++){
      const option=document.createElement('option');option.value=String(n);
      option.textContent=`Ignorar ${n}; aceptar ${morale.flags-n}`;moraleChoice.appendChild(option);
    }
    moraleChoice.value=previousMorale!==''&&Number(previousMorale)<=morale.maxIgnored?previousMorale:String(morale.maxIgnored);
  }
  el('ancients-morale-controls').hidden=!morale&&!decision;
  el('ancients-confirm-morale').disabled=stopped||!dice?.canChooseMorale;
  el('ancients-morale-status').textContent=morale
    ?`Banderas: ${morale.flags}; máximo ignorable: ${morale.maxIgnored}. Líder: ${morale.attachedLeader?'sí':'no'}; apoyo: ${morale.supported?'sí':'no'}; guerreros al completo: ${morale.fullWarrior?'sí':'no'}.`+(morale.sacredBand?' Banda Sagrada: una bandera adicional.':'')+(morale.bridgeDefense?' Protección del puente: una bandera adicional.':'')+(morale.fortificationDefense?' Protección de fortificación: una bandera adicional.':'')+(decision?` Ignoradas: ${decision.ignored}; pendientes de retirada: ${decision.remaining}.`:'')
    :decision?`Banderas ignoradas: ${decision.ignored}; aceptadas: ${decision.remaining}.`:'';
  const retreat=dice?.retreat,retreatChoice=el('ancients-retreat-choice'),oldRetreat=retreatChoice.value;
  retreatChoice.replaceChildren();
  for(const candidate of retreat?.options??[]){
    const option=document.createElement('option');option.value=JSON.stringify(candidate.path);
    const route=candidate.path.map(p=>`(${p.col+1},${p.row+1})`).join(' → ')||'Sin desplazamiento';
    const marshCount=candidate.path.filter(c=>(cached.terrain??[]).some(t=>t.kind==='MARSH'&&t.col===c.col&&t.row===c.row)).length;
    option.textContent=route+(marshCount?' · controles de marisma: '+marshCount:'')+` · bajas por retirada incompleta: ${candidate.blocksLost}`+(candidate.joinedLeaderId?' · unión a '+candidate.joinedLeaderId:'')+(candidate.needsLeaderResolution?' · comprobar consecuencias del líder':'');
    if(candidate.blockingLosses?.length)option.textContent+=' · pérdidas de bloqueadores: '+candidate.blockingLosses.map(l=>(l.unitId??l.leaderId)+' ('+l.blocksLost+')').join(', ');
    retreatChoice.appendChild(option);
  }
  if(retreat?.options.some(o=>JSON.stringify(o.path)===oldRetreat))retreatChoice.value=oldRetreat;
  el('ancients-retreat-controls').hidden=!retreat&&!last?.retreat&&!dice?.retreatPending&&!dice?.elephantRetreatPending;
  el('ancients-confirm-retreat').disabled=stopped||!dice?.canRetreat;
  el('ancients-retreat-status').textContent=retreat
    ?`Retirada de ${retreat.required} hexágonos por ${retreat.flags} bandera(s). `+
       (retreat.reason==='ELEPHANT_RAMPAGE_PENDING'?'Resuelve las tiradas de estampida pendientes según el bando de cada pieza.':
        retreat.reason==='ELEPHANT_LEADER_EFFECTS_PENDING'?'Líder unido al elefante: caso pendiente.':
        retreat.reason==='RAMPAGE_LEADER_EVASION_PENDING'?'Resuelve primero la evasión del líder.':
        retreat.reason==='ELEPHANT_BLOCKER_LEADERS_PENDING'?'Pérdidas de bloqueadores con líderes aún no disponibles.':
        retreat.reason?'Consecuencias para el líder aún no implementadas.':
        dice.canRetreat?'Elige una ruta validada.':'El defensor debe elegir la ruta.')
    :dice?.retreatPending?`Ruta confirmada: ${dice.retreatPending.choice.path.length} pasos; ${dice.retreatPending.choice.blocksLost} bajas previstas. Pendiente de resolver el líder.`
    :last?.retreat?`Retirada aplicada: ${last.retreat.path.length} pasos, ${last.retreat.blocksLost} bloques perdidos.`:'';
  const rampage=dice?.rampage,rampageChoice=el('ancients-rampage-choice'),oldRampage=rampageChoice.value;
  rampageChoice.replaceChildren();
  const orderedRampage=!!rampage&&Object.hasOwn(rampage,'selectedTarget');
  const chooseRampage=orderedRampage&&rampage.canChooseTarget&&!stopped;
  const rollable=(rampage?.remaining??[]).filter(u=>orderedRampage?(chooseRampage||u.unitId===rampage.selectedTarget):(u.rollBy??dice.combatSide??cached.turn)===cached.you);
  el('ancients-choose-rampage-target').hidden=!chooseRampage;
  el('ancients-choose-rampage-target').disabled=!chooseRampage;
  for(const u of rollable){
    const option=document.createElement('option');option.value=u.unitId;
    option.textContent=u.unitId+' ('+(u.side===cached.you?'propia':'adversaria')+')';rampageChoice.appendChild(option);
  }
  if(rollable.some(u=>u.unitId===oldRampage))rampageChoice.value=oldRampage;
  const rampagePhysical=dice?.rampagePhysical,rampageIsPhysical=dice?.rampageDiceMode==='PHYSICAL';
  el('ancients-rampage-controls').hidden=!rampage&&!last?.rampage&&!rampagePhysical;
  const mayDeclareRampage=!stopped&&rampageIsPhysical&&(rampagePhysical?!!rampagePhysical.canDeclare:!!rampage?.canRoll);
  rampageChoice.disabled=!!rampagePhysical||stopped||!rollable.length||orderedRampage&&!chooseRampage;
  if(rampagePhysical?.primaryFaces&&rollable.some(u=>u.unitId===rampagePhysical.unitId))rampageChoice.value=rampagePhysical.unitId;
  const rampageCount=rampagePhysical?.count??2;
  el('ancients-rampage-die-2-label').hidden=rampageCount===1;
  el('ancients-rampage-die-2').disabled=rampageCount===1||!mayDeclareRampage;
  el('ancients-rampage-die-1').disabled=!mayDeclareRampage;
  el('ancients-roll-rampage').disabled=stopped||rampageIsPhysical||!!rampagePhysical||!rampage?.canRoll;
  el('ancients-roll-rampage').hidden=rampageIsPhysical;
  el('ancients-rampage-physical-inputs').hidden=!mayDeclareRampage;
  el('ancients-declare-rampage').disabled=!mayDeclareRampage;
  el('ancients-rampage-physical-status').textContent=rampagePhysical?`${rampagePhysical.unitId}: ${rampagePhysical.blocker?'líder '+rampagePhysical.leaderId+' · retirada bloqueada ('+rampageCount+' dados) · ':''}${rampagePhysical.primaryFaces?'estampida aceptada '+rampagePhysical.primaryFaces.join(', ')+' · comprobación de líder ('+rampageCount+' dados) · ':''}${rampagePhysical.faces?.join(', ')??''} (${rampagePhysical.review==='DISPUTED'?'rechazada':rampagePhysical.review==='AWAITING_DECLARATION'?'pendiente de declaración':'pendiente de revisión'})`:'';
  for(const [id,allowed] of [['accept',rampagePhysical?.canReview],['reject',rampagePhysical?.canReview],['retry',rampagePhysical?.canRetry]]){
    const button=el('ancients-'+id+'-rampage');button.disabled=button.hidden=stopped||!allowed;
  }
  const rampageEvasion=rampage?.evasion,rampageRoute=el('ancients-rampage-evasion'),oldRampageRoute=rampageRoute.value;
  rampageRoute.replaceChildren();
  for(const o of rampageEvasion?.options??[]){
    const option=document.createElement('option');option.value=JSON.stringify(o);
    option.textContent=ancientsEscapeRouteLabel(o);
    rampageRoute.appendChild(option);
  }
  if(rampageEvasion?.options.some(o=>JSON.stringify(o)===oldRampageRoute))rampageRoute.value=oldRampageRoute;
  el('ancients-rampage-evasion-controls').hidden=!!dice?.escapePhysical||!rampageEvasion;
  el('ancients-evade-rampage').disabled=stopped||!rampageEvasion?.options.length;
  el('ancients-rampage-evasion-status').textContent=rampageEvasion?'Evasión de '+rampageEvasion.leaderId+' (bando '+rampageEvasion.side+').':'';
  const elephantStage=dice?.elephantRetreatPending;
  if(elephantStage)el('ancients-retreat-status').textContent=rampagePhysical?.blocker
    ?'Retirada confirmada: resolver los dados físicos del líder antes de aplicar las bajas.'
    :dice.blocker?'Retirada confirmada: resolver las evasiones de líderes antes de aplicar las bajas.'
    :'Evasiones resueltas: el atacante puede aplicar las bajas y medallas.';
  const faceNames={LIGHT:'Ligera',MEDIUM:'Media',HEAVY:'Pesada',
    LEADER:'Líder',FLAG:'Bandera',SWORDS:'Espadas'};
  el('ancients-rampage-status').textContent=(rampage?.rolls??last?.rampage??[]).map(r=>r.unitId+': '+r.results.map(f=>faceNames[f]??f).join(', ')+'; bajas: '+r.blocksLost+(r.leaderId?' · líder '+r.leaderId+(r.leaderEliminated||r.evasion?.escape.eliminated?' eliminado':r.needsEvasion&&!r.evasion?' debe evadirse':' superviviente'):'')).join(' | ');
  const elephantChecks=elephantStage?.checks??last?.elephantChecks;
  if(elephantChecks?.length)el('ancients-rampage-status').textContent+=' | Comprobaciones de retirada: '+elephantChecks.map(c=>c.leaderId+': '+(c.reused?'tirada anterior':c.faces.map(f=>faceNames[f]??f).join(', '))+(c.leaderEliminated?' (baja)':c.needsEvasion?' (evasión)':' (superviviente)')).join('; ');
  const reviewNames={SERVER_GENERATED:'Digital, generada por el servidor',
    AWAITING_OPPONENT:'Física, pendiente de revisión del adversario',
    ACCEPTED:'Física, aceptada por el adversario',DISPUTED:'Física, en desacuerdo'};
  const shown=pending??last;
  renderAncientsDiceResults(cached);
  const blockerNames={ELIMINATION_PENDING:'eliminación de unidad',
    LEADER_CHECK_PENDING:'comprobación de líder',RETREAT_PENDING:'retirada',
    LEADER_EVASION_PENDING:'evasión del líder superviviente',MORALE_CHOICE_PENDING:'decisión de moral del defensor',ELEPHANT_RETREAT_EVASION_PENDING:'evasión de líder tras retirada de elefante',ELEPHANT_BLOCKER_PHYSICAL_PENDING:'dados físicos de líder en retirada bloqueada',
    PHYSICAL_ROLL_DISPUTED:'desacuerdo sobre la tirada física'};
  el('ancients-dice-status').textContent=shown?.loss.kind==='LONE_LEADER_LOSS'
    ?`${reviewNames[shown.review]??'Tirada'} contra líder: ${shown.roll.results.map(x=>faceNames[x]??x).join(', ')}. ${shown.loss.leaderWouldBeEliminated?'Impacto de líder.':'Sin impacto de líder.'}`+
      (pending?(dice.blocker?` Pendiente: ${blockerNames[dice.blocker]??'efecto no disponible'}.`:' Aún no se ha aplicado el resultado.'):'')
    :shown
    ?`${reviewNames[shown.review]??'Tirada'}: ${shown.roll.results.map(x=>faceNames[x]??x).join(', ')}${shown.interpretation.rerolls?.length?' · Repeticiones: '+shown.interpretation.rerolls.map(x=>faceNames[x]??x).join(', '):''}${shown.interpretation.chariotSwordIgnored?' · Primera espada ignorada':''}${shown.interpretation.fortificationSwordIgnored?' · Espada ignorada por fortificación':''}. Impactos: ${shown.interpretation.hits??shown.interpretation.matchingColorHits}; banderas: ${shown.interpretation.flagsPending}; bloques previstos tras impactos: ${shown.loss.remainingBlocks}.`+
      (pending?(dice.blocker?` Pendiente: ${blockerNames[dice.blocker]??'efecto no disponible'}.`:' Aún no se han aplicado bajas.')
        :last.outcome==='DIRECT_HITS_APPLIED'?` Bloques retirados: ${last.blocksApplied}; quedan ${last.blocksRemaining}.`:' Archivado sin aplicar efectos (solo laboratorio).')
    :plan?'Elige tirada digital o registra los dados físicos.':'Sin tirada registrada en este turno.';
  if(!pending&&last&&plan)el('ancients-dice-status').textContent='Última tirada del turno (no corresponde al ataque actual). '+el('ancients-dice-status').textContent;
  const leaderCheck=pending?dice?.leaderCheck:last?.leaderCheck;
  el('ancients-leader-check-status').textContent=leaderCheck
    ?`Líder ${leaderCheck.leaderId}: ${leaderCheck.roll.results.map(x=>faceNames[x]??x).join(', ')}. ${leaderCheck.outcome.leaderWouldBeEliminated?'Resultado: baja de líder.':'Resultado: líder superviviente.'}`
    :leaderPhysical?`Comprobación física del líder ${leaderPhysical.review==='DISPUTED'?'rechazada':'pendiente de revisión'}: ${leaderPhysical.roll.results.map(x=>faceNames[x]??x).join(', ')}.`:mayDeclareLeader?`Comprobación del líder: ${leaderCount} dado(s). Elige digital o física.`:'';
  el('ancients-casualty-status').textContent=last?.unitEliminated||last?.leaderEliminated
    ?`Bajas aplicadas: ${last.unitEliminated?'unidad '+last.targetId:''}${last.unitEliminated&&last.leaderEliminated?' y ':''}${last.leaderEliminated?'líder '+(last.loneLeader?last.targetId:last.leaderCheck?.leaderId??last.leaderEvasion?.leaderId??'') :''}.`
    :'';
  if(last?.leaderEvasion?.escape?.eliminated)el('ancients-casualty-status').textContent+=last.leaderEvasion.trapped
    ?' Líder eliminado por imposibilidad de escapar.':' Líder eliminado durante el escape.';
  else if(last?.leaderEvasion)el('ancients-casualty-status').textContent+=last.leaderEvasion.exit
    ?' El líder salió del tablero sin conceder medalla.'
    :' El líder se desplazó a ('+(last.leaderEvasion.path.at(-1).col+1)+','+(last.leaderEvasion.path.at(-1).row+1)+').';
  if(last?.leaderEvasion?.escape?.rolls.length)el('ancients-casualty-status').textContent+=' Tiradas de escape: '+last.leaderEvasion.escape.rolls.map(r=>ancientsEscapeRiskName(r)+': '+r.results.map(x=>faceNames[x]??x).join(', ')).join('; ')+'.';
  renderAncientsPhaseControls(cached,{mayRoll,canMove:!movementLocked&&!noMove,
    hasLeaderMove:availableLeaders.length>0,hasAttacks:candidates.length>0});
  const activityHints=renderAncientsActivity(cached,selectable,
    movementLocked||noMove||!isTurn?[]:availableLeaders.map(l=>l.id),attackers);
  // Changing the visual scale never redraws the SVG or alters a movement draft.
  const svg=el('ancients-board');
  if(svg?.ownerDocument?.createElementNS){
    renderMovementBoard(svg,cached.board??[],ancientsDraft,selectAncientsHex,cached.you,{
      terrain:Array.isArray(cached.terrain)?cached.terrain:[],
      selectableUnitIds:movementClosed?attackers:selectable,
      orderHints:ancientsOrderBoardHints(cached),activityHints,
      selectedAttackerId:chosenAttack?.attackerId??null,
      combatTargetIds:targets,selectedTargetId:chosenAttack?.targetId??null,
      leaders:Array.isArray(cached.leaders)?cached.leaders:[],
      objectiveCells:(cached.victoryObjectives??[]).filter(o=>!o.claimed).flatMap(o=>o.cells),
      geometryId:cached.scenario?.geometry
    });
  }
}
function selectAncientsHex(cell){
  if(cached?.phase==='ASSIGN_ORDERS'){
    if(toggleAncientsOrderHex(cached,cell))renderAncients();
    return;
  }
  if(availableAncientsCombats(cached).length){
    const choice=el('ancients-ranged-choice');
    const index=ancientsCombatHexChoice(cached,cell,Number(choice.value));
    if(index>=0){choice.value=String(index);renderAncients();}
    return;
  }
  if(cached?.status!=='LAB_ONLY'||cached.diceLab?.victory?.winner||cached.historyLimitReached||cached.turn!==cached.you||
     cached.phase!=='LAB_RESOLUTION_PENDING'||cached.diceLab?.marshPending||cached.diceLab?.marshMovePhysical||(cached.combatLab?.movementClosed&&cached.diceLab?.moveFireMove!=='SECOND')||(cached.effectiveCardInPlay??cached.cardInPlay)==='CLASH_OF_SHIELDS'||cached.diceLab?.darken)return;
  const geometry=getBoardGeometry(cached.scenario?.geometry);
  if(!geometry.inBounds(cell))return;
  const units=cached.board??[];
  const at=units.find(u=>u.col===cell.col&&u.row===cell.row);
  const ordered=new Set(cached.orderedUnitIds??[]);
  const moved=new Set((cached.movedUnitIds??[]).filter(id=>!(cached.scenarioReserveMovableIds??[]).includes(id)));
  const locked=new Set(cached.unitsLockedByLeader??[]);
  const transit=!!ancientsDraft&&ancientsDraft.kind!=='LEADER'&&((cached.effectiveCardInPlay??cached.cardInPlay)==='ORDER_LIGHT_TROOPS'||!!cached.diceLab?.moveFireMove)&&ancientsDraft.path.length===0&&at?.side===cached.you&&at.id!==ancientsDraft.unitId&&['LIGHT_INFANTRY','LIGHT_SLING_INFANTRY','LIGHT_BOW_INFANTRY','AUXILIA_INFANTRY'].includes(units.find(u=>u.id===ancientsDraft.unitId)?.unitType)&&geometry.distance(ancientsDraft.origin,cell)===1;
  if(!transit&&ancientsDraft?.kind!=='LEADER'&&at?.side===cached.you&&ordered.has(at.id)&&!moved.has(at.id)&&!locked.has(at.id)){
    ancientsDraft={unitId:at.id,origin:{col:at.col,row:at.row},
      path:[],revision:cached.revision};
  }else if(ancientsDraft){
    const key=p=>`${p.col},${p.row}`;
    const previous=ancientsDraft.path.at(-1)??ancientsDraft.origin;
    const index=ancientsDraft.path.findIndex(p=>key(p)===key(cell));
    if(key(ancientsDraft.origin)===key(cell)){
      ancientsDraft.path=[];
    }else if(index>=0){
      ancientsDraft.path=ancientsDraft.path.slice(0,index+1);
    }else if(geometry.distance(previous,cell)!==1){
      el('ancients-route-status').textContent='El siguiente hexágono debe ser contiguo.';
      return;
    }else if(at && !transit && !(ancientsDraft.kind==='LEADER'&&at.side===cached.you)){
      el('ancients-route-status').textContent='El hexágono está ocupado.';
      return;
    }else if(ancientsDraft.path.length >= (ancientsDraft.kind==='LEADER'?3:4)){
      el('ancients-route-status').textContent='Superado el máximo de recorrido de esta pieza.';
      return;
    }else{
      ancientsDraft.path.push({col:cell.col,row:cell.row});
    }
  }
  renderAncients();
}
async function sendAncients(type,fields={},idempotencyKey=null){
  if(cached?.status!=='LAB_ONLY'||!cached?.matchId)
    throw Error('LABORATORIO_NO_DISPONIBLE');
  const matchId=cached.matchId,ticket=privateScope.capture(),revision=cached.revision;
  if(cached.diceLab?.victory?.winner)throw Error('MATCH_FINISHED');
  if(cached.historyLimitReached)throw Error('SECTION_HISTORY_LIMIT_REACHED');
  // Reserve this view before awaiting session: simultaneous clicks must not
  // produce competing commands. An older view cannot lock a newer one.
  if(ancientsInFlight?.revision===revision&&privateScope.isCurrent(ancientsInFlight.ticket,matchId))return false;
  const flight={ticket,revision};
  ancientsInFlight=flight;
  try{
    if(!await confirmCurrentSession(ticket,matchId))return false;
    // Never attach a newer revision to fields selected from an older view.
    if(cached?.revision!==revision)throw Error('STALE_REVISION');
    if(cached.diceLab?.victory?.winner)throw Error('MATCH_FINISHED');
    if(cached.historyLimitReached)throw Error('SECTION_HISTORY_LIMIT_REACHED');
    const signature=JSON.stringify({matchId,side:cached.you,revision,type,fields});
    if(!ancientsRetry||ancientsRetry.signature!==signature){
      ancientsRetry={signature,key:idempotencyKey??crypto.randomUUID().replaceAll('-','')};
    }
    const command={type,expectedRevision:revision,idempotencyKey:ancientsRetry.key,...fields};
    // Keep the key until an authorized newer view replaces this one, even
    // after a successful POST if the following GET fails. Never resend
    // automatically or clear a newer session's retry key from a late POST.
    try{
      await api('POST',`/api/matches/${matchId}/ancients-lab/commands`,command);
    }catch(error){
      if(privateScope.isCurrent(ticket,matchId)&&cached?.revision===revision){
        if(document.hidden)revisionRefresh.setPaused(true);
        revisionRefresh.request();
      }
      throw error;
    }
    if(!privateScope.isCurrent(ticket,matchId))return false;
    try{await inspect();}
    catch(error){
      if(privateScope.isCurrent(ticket,matchId)){
        if(document.hidden)revisionRefresh.setPaused(true);
        revisionRefresh.request();
      }
      throw error;
    }
    return privateScope.isCurrent(ticket,matchId);
  }finally{
    if(ancientsInFlight===flight)ancientsInFlight=null;
  }
}

function renderDeck() {
  const isDeck = cached && cached.status !== 'LAB_ONLY' && typeof cached.phase === 'string';
  const options = isDeck ? deckActions(cached) : [];
  const orderContext = cached?.phase === 'ASSIGN_ORDERS'
    ? [cached.matchId,cached.you,cached.revision].join(':') : null;
  if (orderContext !== orderSelectionContext) {
    selectedOrderUnits.clear();
    orderSelectionContext = orderContext;
  }
  el('deck-panel').hidden = !isDeck;
  el('deck-initialize').disabled = !cached || cached.you !== 'A' || cached.revision !== 0 || isDeck || cached.status === 'LAB_ONLY';
  el('turn').disabled = Boolean(isDeck || cached?.status === 'LAB_ONLY');
  const select = el('deck-card');
  const selected = select.value;
  select.replaceChildren();
  if (isDeck && Array.isArray(cached.yourHand)) {
    for (const cardRef of cached.yourHand) {
      const option = document.createElement('option');
      option.value = cardRef;
      option.textContent = cardRef;
      select.appendChild(option);
    }
    if (cached.yourHand.includes(selected)) select.value = selected;
  }
  updateUnitOptions('deck-units',cached?.you);
  updateUnitOptions('deck-move-unit',cached?.you);
  updateUnitOptions('deck-target',cached?.you === 'A' ? 'B' : 'A');
  const currentUnits = new Set((Array.isArray(cached?.board) ? cached.board : [])
    .filter(unit => unit?.side === cached?.you).map(unit => unit.id));
  for (const id of selectedOrderUnits) {
    if (!currentUnits.has(id)) selectedOrderUnits.delete(id);
  }
  el('deck-unit-selected').textContent = selectedOrderUnits.size
    ? `Unidades seleccionadas: ${[...selectedOrderUnits].join(', ')}`
    : 'Ninguna unidad seleccionada';
  el('deck-unit-add').disabled = !options.includes('assign_synthetic_orders') ||
    !currentUnits.has(el('deck-units').value) ||
    selectedOrderUnits.has(el('deck-units').value);
  el('deck-unit-clear').disabled = selectedOrderUnits.size === 0;
  for (const [id,type] of [
    ['deck-play','play_synthetic_card'],['deck-orders','assign_synthetic_orders'],
    ['deck-undo','undo_synthetic_orders'],['deck-move','move_synthetic_unit'],['deck-movement','finish_synthetic_movement'],
    ['deck-ask-defense','ask_synthetic_defense'],['deck-stand','answer_synthetic_defense'],
    ['deck-evade','answer_synthetic_defense'],['deck-combat','finish_synthetic_combat'],
    ['deck-draw','acknowledge_synthetic_draw']
  ]) el(id).disabled = !options.includes(type) ||
    (id === 'deck-play' && select.value === '') ||
    (id === 'deck-orders' && selectedOrderUnits.size === 0);
  el('deck-status').textContent = isDeck
    ? `Mazo de prueba · fase ${cached.phase} · turno ${cached.turn} · debe actuar ${cached.actingSide}`
    : 'El mazo de prueba aún no está inicializado';
  movementBoard?.setView(cached?.status==='LAB_ONLY'?null:cached);
  renderAncients();
  updatePanels();
}

function clearMatchPresentation() {
  lobbyStatus = null;
  cached = null;
  stateText(null);
  el('lobby').textContent = 'Sin partida cargada';
  el('invite-token').textContent = '—';
  el('received').value = '';
  clearDeckFeedback();
  renderDeck();
}
// A transient session failure must hide all private information immediately.
// Keep only an in-memory destination. Never store or resubmit a pending action.
function cancelRecovery(){
  if(!recovery)return;
  clearInterval(recovery.timer);
  recovery=null;
  el('logout').disabled=!signedInHandle;
}
function scheduleRecovery(handle,id){
  const job={handle,id,busy:false,expires:Date.now()+240000};
  recovery=job;
  job.timer=setInterval(resumeMatch,12000);
  job.timer.unref?.();
  el('logout').disabled=false;
  message('No se puede verificar la identidad. Se reintentará recuperar la partida.');
}
async function resumeMatch(){
  const job=recovery;
  if(!job)return;
  if(Date.now()>=job.expires){
    cancelRecovery();
    message('Vuelve a identificarte para recuperar la partida.');
    return;
  }
  if(document.hidden||job.busy)return;
  job.busy=true;
  try{
    const data=await api('GET','/api/session');
    if(recovery!==job||document.hidden)return;
    cancelRecovery();
    if(data?.handle!==job.handle||Date.now()>=job.expires){
      message('Comprueba tu sesión y vuelve a abrir la partida.');
      return;
    }
    signedInHandle=data.handle;
    el('current').textContent='Conectado: '+data.handle;
    el('match-id').value=job.id;
    selectActiveMatch(job.id);
    revisionRefresh.setPaused(false);
    revisionRefresh.request();
    message('Sesión recuperada.');
  }catch(error){
    if(recovery===job&&/^4[0-9]{2}:/.test(error.message)){
      cancelRecovery();
      el('current').textContent='Sin sesión';
      message('Vuelve a identificarte para recuperar la partida.');
    }
  }finally{job.busy=false;}
}
window.addEventListener('online',resumeMatch);
el('login-form').addEventListener('input',cancelRecovery);
function clearPrivateView() {
  cancelRecovery();
  signedInHandle = null;
  clearMyMatches();
  privateScope.reset();
  inspectionSequence++; // invalidate GETs started under an earlier session
  clearMatchPresentation();
  el('match-id').value = '';
  updatePanels();
}
function selectActiveMatch(id) {
  cancelRecovery();
  // Programmatic navigation (create/accept) must clear private tokens too,
  // not just edits from the match-id input event.
  if (privateScope.capture().matchId !== id) {
    closeUpdates();
    inspectionSequence++;
    clearMatchPresentation();
  }
  privateScope.selectMatch(id);
  updatePanels();
}
function closeUpdates() {
  if (updates) updates.close();
  updates = null;
  updateMatchId = null;
  revisionRefresh.reset();
  el('connection').textContent = 'Avisos en tiempo real desconectados';
}
function subscribeTo(matchId,kind='synthetic') {
  if (typeof EventSource !== 'function') return;
  const subscriptionKey=matchId+':'+kind;
  if (updates && updateMatchId === subscriptionKey) return;
  closeUpdates();
  updateMatchId = subscriptionKey;
  const stream = new EventSource(`/api/matches/${matchId}/${kind==='ancients'
    ?'ancients-lab/updates':'updates'}`);
  const ticket = privateScope.capture();
  updates = stream;
  const active = () => updates === stream && privateScope.isCurrent(ticket,matchId) &&
    el('match-id').value.trim() === matchId;
  el('connection').textContent = 'Conectando avisos de partida…';
  let reconnecting = false;
  stream.onopen = () => {
    if (!active()) return;
    el('connection').textContent = 'Avisos de partida conectados';
    if (reconnecting && kind==='ancients') {
      if (document.hidden) revisionRefresh.setPaused(true);
      revisionRefresh.request();
    }
    reconnecting = false;
  };
  stream.onerror = () => {
    if (!active()) return;
    reconnecting = true;
    if(kind==='synthetic'&&waitingForStart()&&!document.hidden)revisionRefresh.request();
    el('connection').textContent = 'Reconectando avisos de partida…';
  };
  stream.addEventListener('revision', event => {
    // Ignore callbacks queued before logout or a match / identity switch.
    if (!active()) return;
    try {
      const {lobbyRevision, gameRevision} = JSON.parse(event.data);
      if (!Number.isSafeInteger(lobbyRevision) || !(gameRevision === null || Number.isSafeInteger(gameRevision))) return;
      // The event can arrive just before visibilitychange is dispatched.
      // Never launch a private GET from a hidden tab merely for a notice.
      if (document.hidden) revisionRefresh.setPaused(true);
      // A revision is acknowledged only after inspect() really succeeds.
      // Failed HTTP requests remain pending for bounded automatic retry.
      revisionRefresh.notice(`${lobbyRevision}:${gameRevision}`);
    } catch {if (active()) message('No se ha podido interpretar el aviso de revisión');}
  });
}
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) {
    revisionRefresh.setPaused(true);
    return;
  }
  if(recovery)return resumeMatch();
  // Confirm the current cookie identity before resuming deferred notices.
  if (!await session() || document.hidden) return;
  // A second visibilitychange may hide the tab while the session GET awaits.
  // Never unpause based on a stale visible event.
  if (needsMatchWatch()) revisionRefresh.request();
  revisionRefresh.setPaused(false);
  // A focused waiting lobby must refresh even if the SSE revision was missed.
  if (lobbyStatus === 'INVITING' && !document.hidden) {
    try { await inspect(); } catch { /* the periodic guard will retry */ }
  }
});
window.addEventListener('beforeunload', closeUpdates);

async function api(method,path,data) {
  const res = await fetch(path, {
    method, credentials:'same-origin', cache:'no-store',
    ...(method==='GET'&&typeof AbortSignal!=='undefined'&&AbortSignal.timeout?
      {signal:AbortSignal.timeout(15000)}:{}),
    headers: method === 'GET' ? {} : {'content-type':'application/json','x-ccw-request':'1'},
    ...(data===undefined ? {} : {body:JSON.stringify(data)})
  });
  const result = await res.json();
  if (!res.ok) throw new Error(`${res.status}: ${result.code ?? 'Error'}`);
  return result;
}
async function session() {
  const ticket=privateScope.capture();
  try {
    const data=await api('GET','/api/session');
    if (!privateScope.isCurrent(ticket)) return false;
    if (!data || typeof data.handle !== 'string' || !data.handle.trim()) {
      closeUpdates();clearPrivateView();
      el('current').textContent='Sin sesión';
      return false;
    }
    if (signedInHandle && signedInHandle !== data.handle) {
      closeUpdates();clearPrivateView();
      signedInHandle=data.handle;
      el('current').textContent=`Conectado: ${data.handle}`;
      updatePanels();
      message('Ha cambiado la identidad de la sesión. Vuelve a abrir la partida.');
      return false;
    }
    signedInHandle=data.handle;
    el('current').textContent=`Conectado: ${data.handle}`;
    updatePanels();
    return true;
  } catch (error) {
    if (!privateScope.isCurrent(ticket)) return false;
    if (/^401:/.test(error.message)) {
      closeUpdates();clearPrivateView();
      el('current').textContent='Sin sesión';
      message('La sesión ha caducado o se ha cerrado.');
    } else {
      const handle=signedInHandle;
      const recover=handle&&ticket.matchId&&ticket.matchId===cached?.matchId&&
        (error instanceof TypeError||error.name==='TimeoutError'||/^5[0-9]{2}:/.test(error.message));
      closeUpdates();clearPrivateView();
      el('current').textContent='No se ha podido verificar la sesión';
      if(recover)scheduleRecovery(handle,ticket.matchId);
      else message('No se puede verificar la identidad; vuelve a identificarte.');
    }
    return false;
  }
}
async function inspect() {
  const id = el('match-id').value.trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw Error('Introduce el identificador de partida');
  selectActiveMatch(id);
  const sequence = ++inspectionSequence;
  const ticket = privateScope.capture();
  // Recheck the session before processing SSE or another private snapshot.
  // Another tab may have logged in with a different cookie while we were open.
  if (!await session() || !privateScope.isCurrent(ticket,id) ||
      sequence !== inspectionSequence || el('match-id').value.trim() !== id) return false;
  let lobby;
  try {
    lobby=await api('GET',`/api/matches/${id}`);
  } catch(initialError) {
    let error=initialError;
    if(error.message==='409: SECTION_LAB_INTERNAL_ONLY'){
      try {
        // This route exists only on explicitly opt-in loopback instances.
        lobby=await api('GET',`/api/matches/${id}/ancients-lab`);
      }catch(labError){error=labError;}
    }
    if(!lobby){
      if (!privateScope.isCurrent(ticket,id) || sequence !== inspectionSequence || el('match-id').value.trim() !== id) return false;
      if (/^(401|403|404):/.test(error.message)) {
        closeUpdates();clearPrivateView();
        if (/^401:/.test(error.message)) el('current').textContent='Sin sesión';
        message('La sesión o la partida ya no están disponibles.');
        return false;
      }
      throw error;
    }
  }
  if (!privateScope.isCurrent(ticket,id) || sequence !== inspectionSequence || el('match-id').value.trim() !== id) return false;
  if (!privateProjectionMatches(lobby,signedInHandle,id)) {
    // Refuse to render a side that does not belong to the verified account,
    // including a 200 response after an inter-tab cookie transition.
    closeUpdates();clearPrivateView();
    message('La respuesta de partida no corresponde a la sesión vigente.');
    return false;
  }
  subscribeTo(id,lobby.state?.status==='LAB_ONLY'?'ancients':'synthetic');
  el('lobby').textContent=JSON.stringify({status:lobby.status,players:lobby.players},null,2);
  lobbyStatus = lobby.status;
  cached=lobby.state?{...lobby.state,...(Array.isArray(lobby.ancientsScenarios)?{ancientsScenarios:lobby.ancientsScenarios}: {})}:null;
  renderDeck();
  stateText(cached ? (deckSummary(cached) ?? {tuBando:cached.you,turno:cached.turn,revision:cached.revision,
    tuMano:cached.yourHand,cartasDelRival:cached.opponentCardCount,unidadesPublicas:cached.board})
    : {estado:'Esperando segundo jugador'});
  return lobby;
}
function action(id,callback) {
  const feedbackId=Object.hasOwn(deckFeedbackSlots,id) ? deckFeedbackSlots[id] : null;
  el(id).addEventListener('click',async() => {
    const ticket=privateScope.capture();
    if (feedbackId && privateScope.isCurrent(ticket)) el(feedbackId).textContent='';
    try {
      const outcome = await callback();
      if (outcome !== false && privateScope.isCurrent(ticket)) {
        message('Operación realizada');
        if (feedbackId) el(feedbackId).textContent='Operación realizada';
      }
    } catch(error) {
      if (privateScope.isCurrent(ticket)) {
        const explanation=feedbackId ? describeCommandError(error) : error.message;
        message(explanation);
        if (feedbackId) el(feedbackId).textContent=explanation;
      }
    }
  });
}
/** A cookie may have changed in another tab since the current view was drawn. */
async function confirmCurrentSession(ticket, matchId = ticket.matchId) {
  if (!privateScope.isCurrent(ticket,matchId)) return false;
  if (!await session()) return false;
  return privateScope.isCurrent(ticket,matchId) &&
    (matchId === null || el('match-id').value.trim() === matchId);
}
async function sendDeck(type, fields = {}, retryKey = null) {
  if (!cached?.matchId) throw new Error('No hay partida activa');
  const matchId = cached.matchId;
  const ticket = privateScope.capture();
  if (!privateScope.isCurrent(ticket,matchId) || el('match-id').value.trim() !== matchId)
    throw new Error('PARTIDA_DESACTUALIZADA');
  const key = retryKey ?? crypto.randomUUID().replaceAll('-','');
  const request = deckCommand(cached,type,fields,key);
  // A command cannot rely only on a cached client-side actor. Validate the
  // current cookie identity before issuing this mutation.
  if (!await session() || !privateScope.isCurrent(ticket,matchId) ||
      el('match-id').value.trim() !== matchId) return false;
  try {
    await api('POST',`/api/matches/${matchId}/commands`,request);
  } catch (error) {
    // An old failure cannot overwrite a new account's status message.
    if (!privateScope.isCurrent(ticket,matchId) || el('match-id').value.trim() !== matchId) return false;
    throw error;
  }
  if (!privateScope.isCurrent(ticket,matchId) || el('match-id').value.trim() !== matchId) return false;
  await inspect();
  return privateScope.isCurrent(ticket,matchId);
}
el('login-form').addEventListener('submit',async(event) => {
  event.preventDefault();
  // Invalidate all old GET/POST responses as soon as identity changes.
  closeUpdates(); clearPrivateView();
  const ticket = privateScope.capture();
  try {
    await api('POST','/api/session',{handle:el('handle').value,password:el('password').value});
    if (!privateScope.isCurrent(ticket)) return;
    el('password').value='';
    if (await session() && privateScope.isCurrent(ticket)) message('Sesión iniciada');
  } catch(error){if(privateScope.isCurrent(ticket)) message(error.message);}
});
action('logout',async()=>{
  closeUpdates();clearPrivateView();
  const ticket=privateScope.capture();
  await api('DELETE','/api/session');
  if(!privateScope.isCurrent(ticket))return false;
  await session();
  return privateScope.isCurrent(ticket);
});
function clearMyMatchesPresentation(){
  const select=el('my-matches');
  select.replaceChildren();
  const placeholder=document.createElement('option');
  placeholder.value='';placeholder.textContent='Consultar mis partidas';
  select.appendChild(placeholder);
  select.disabled=true;el('open-my-match').disabled=true;el('my-matches-status').textContent='';
  el('prev-my-matches').disabled=true;el('next-my-matches').disabled=true;
}
function clearMyMatches(){
  matchListSequence++;matchListCursors=[null];matchListNext=null;
  clearMyMatchesPresentation();
}
async function fetchMyMatches(cursors){
  const ticket=privateScope.capture(),previous=el('my-matches').value,sequence=++matchListSequence;
  const active=()=>sequence===matchListSequence&&privateScope.isCurrent(ticket);
  clearMyMatchesPresentation();
  matchListNext=null;
  el('my-matches-status').textContent='Consultando partidas…';
  try {
    if(!await confirmCurrentSession(ticket)||!active())return false;
    const owner=signedInHandle,before=cursors.at(-1);
    const result=await api('GET','/api/matches'+(before?'?before='+encodeURIComponent(before):''));
    if(!active()||!await confirmCurrentSession(ticket)||!active()||owner!==signedInHandle)return false;
    if(result.handle!==owner)throw Error('El listado no corresponde a la sesión vigente.');
    if(!Array.isArray(result.matches)||typeof result.more!=='boolean'||result.matches.length>100||
       result.matches.some(m=>!m||typeof m.matchId!=='string'||!/^[0-9a-f-]{36}$/i.test(m.matchId)||
         !['A','B'].includes(m.side)||!['READY','INVITING'].includes(m.status)||
         !(m.opponent===null||typeof m.opponent==='string'))||
       new Set(result.matches.map(m=>m.matchId)).size!==result.matches.length||
       (result.more?(result.matches.length!==100||result.nextCursor!==result.matches.at(-1)?.matchId):
         result.nextCursor!==undefined))throw Error('Listado de partidas inválido');
    const select=el('my-matches');
    select.replaceChildren();
    const placeholder=document.createElement('option');
    placeholder.value='';placeholder.textContent='Selecciona una partida';
    select.appendChild(placeholder);
    for(const match of result.matches){
      const option=document.createElement('option');
      option.value=match.matchId;
      option.textContent=(match.opponent?'Contra '+match.opponent:'Esperando invitado')+' · '+match.side+' · '+match.matchId.slice(0,8);
      select.appendChild(option);
    }
    select.disabled=result.matches.length===0;
    if(result.matches.some(m=>m.matchId===previous))select.value=previous;
    el('open-my-match').disabled=!select.value;
    matchListCursors=cursors;matchListNext=result.more?result.nextCursor:null;
    el('prev-my-matches').disabled=cursors.length<=1;
    el('next-my-matches').disabled=!matchListNext;
    el('my-matches-status').textContent=result.matches.length?
      'Página '+cursors.length+' · '+result.matches.length+' partidas'+(result.more?' · Hay partidas más antiguas.':'.'):
      'No hay partidas en esta página.';
  } catch(error){
    if(active()){
      el('my-matches-status').textContent='No se pudo consultar el listado. Pulsa Mis partidas para volver a intentarlo.';
      throw error;
    }
  } finally {
    if(sequence===matchListSequence&&!privateScope.isCurrent(ticket))
      clearMyMatches();
  }
  return false;
}
action('list-matches',()=>fetchMyMatches([null]));
action('next-my-matches',()=>matchListNext?fetchMyMatches([...matchListCursors,matchListNext]):false);
action('prev-my-matches',()=>matchListCursors.length>1?fetchMyMatches(matchListCursors.slice(0,-1)):false);
el('my-matches').addEventListener('change',()=>{el('open-my-match').disabled=!el('my-matches').value||!signedInHandle;});
action('open-my-match',async()=>{
  const id=el('my-matches').value,ticket=privateScope.capture();
  if(!/^[0-9a-f-]{36}$/i.test(id)||!await confirmCurrentSession(ticket))return false;
  el('match-id').value=id;selectActiveMatch(id);
  const next=privateScope.capture();
  await inspect();
  return privateScope.isCurrent(next,id);
});
action('create',async()=>{
  const ticket=privateScope.capture();
  if(!await confirmCurrentSession(ticket))return false;
  const result=await api('POST','/api/matches');
  if(!privateScope.isCurrent(ticket))return false;
  el('match-id').value=result.matchId;
  selectActiveMatch(result.matchId);
  const nextTicket=privateScope.capture();
  await inspect();
  return privateScope.isCurrent(nextTicket,result.matchId);
});
el('match-id').addEventListener('input', () => {
  cancelRecovery();
  if (el('match-id').value.trim() !== updateMatchId) {
    privateScope.reset();closeUpdates();inspectionSequence++;
    clearMatchPresentation();
  }
});
action('refresh',inspect);
action('invite',async()=>{
  const id=el('match-id').value.trim(),ticket=privateScope.capture();
  if(!privateScope.isCurrent(ticket,id))throw Error('PARTIDA_DESACTUALIZADA');
  if(!await confirmCurrentSession(ticket,id))return false;
  const data=await api('POST',`/api/matches/${id}/invitations`,{targetHandle:el('invitee').value});
  if(!privateScope.isCurrent(ticket,id) || el('match-id').value.trim()!==id)return false;
  // A cookie might change in a second tab while the token POST is pending.
  // Never display a secret response until identity has been rechecked.
  if(!await confirmCurrentSession(ticket,id))return false;
  el('invite-token').textContent=data.token;
});
action('accept',async()=>{
  const ticket=privateScope.capture();
  if(!await confirmCurrentSession(ticket))return false;
  const data=await api('POST','/api/invitations/accept',{invitationToken:el('received').value.trim()});
  if(!privateScope.isCurrent(ticket))return false;
  el('match-id').value=data.matchId;
  selectActiveMatch(data.matchId);
  const nextTicket=privateScope.capture();
  await inspect();
  return privateScope.isCurrent(nextTicket,data.matchId);
});
action('reject',async()=>{
  const ticket=privateScope.capture();
  if(!await confirmCurrentSession(ticket))return false;
  await api('POST','/api/invitations/reject',{invitationToken:el('received').value.trim()});
  return privateScope.isCurrent(ticket);
});
action('turn',async()=>{
  if(!cached?.matchId)throw Error('No hay partida activa');
  const matchId=cached.matchId,revision=cached.revision,ticket=privateScope.capture();
  if(!privateScope.isCurrent(ticket,matchId))throw Error('PARTIDA_DESACTUALIZADA');
  if(!await confirmCurrentSession(ticket,matchId))return false;
  await api('POST',`/api/matches/${matchId}/commands`,{type:'pass_demo_turn',expectedRevision:revision,
    idempotencyKey:crypto.randomUUID().replaceAll('-','')});
  if(!privateScope.isCurrent(ticket,matchId))return false;
  await inspect();
  return privateScope.isCurrent(ticket,matchId);
});
action('events',async()=>{
  const id=el('match-id').value.trim(),ticket=privateScope.capture();
  if(!privateScope.isCurrent(ticket,id))throw Error('PARTIDA_DESACTUALIZADA');
  if(!await confirmCurrentSession(ticket,id))return false;
  const events=await api('GET',`/api/matches/${id}/events`);
  if(!privateScope.isCurrent(ticket,id) || el('match-id').value.trim()!==id)return false;
  // Event contents are not accepted from a request whose cookie identity
  // may have changed while its HTTP response was in flight.
  if(!await confirmCurrentSession(ticket,id))return false;
  stateText(events);
});
action('deck-initialize',async()=>{
  if(!cached?.matchId || cached.you !== 'A' || cached.revision !== 0 || cached.phase)throw Error('INICIALIZACION_NO_DISPONIBLE');
  const id=cached.matchId,ticket=privateScope.capture();
  if(!privateScope.isCurrent(ticket,id))throw Error('PARTIDA_DESACTUALIZADA');
  if(!await confirmCurrentSession(ticket,id))return false;
  await api('POST',`/api/matches/${id}/deck/initialize`,{});
  if(!privateScope.isCurrent(ticket,id))return false;
  await inspect();
  return privateScope.isCurrent(ticket,id);
});
action('ancients-start',async()=>{
  const id=cached?.matchId,ticket=privateScope.capture();
  if(!id||cached.you!=='A'||cached.revision!==0||cached.phase)
    throw Error('INICIALIZACION_NO_DISPONIBLE');
  const scenarioId=el('ancients-scenario').value;
  if(!await confirmCurrentSession(ticket,id))return false;
  await api('POST',`/api/matches/${id}/ancients-lab/initialize`,scenarioId&&scenarioId!=='demo-v1'?{scenarioId}:{});
  if(!privateScope.isCurrent(ticket,id))return false;
  await inspect();
  return privateScope.isCurrent(ticket,id);
});
action('ancients-refresh',inspect);
for(const mode of Object.keys(ancientsBoardScales)){
  el('ancients-board-'+mode).addEventListener('click',()=>{
    if(cached?.status==='LAB_ONLY')setAncientsBoardScale(mode);
  });
}
setAncientsBoardScale(ancientsBoardScale);
el('ancients-card').addEventListener('change',()=>updateAncientsCardChoice(cached));
for(const id of ['ancients-units','ancients-leader-orders'])el(id).addEventListener('change',()=>{
  if(cached?.status==='LAB_ONLY'&&cached.phase==='ASSIGN_ORDERS'&&cached.turn===cached.you)renderAncients();
});
action('ancients-play',()=>sendAncients('PLAY_SECTION_CARD',{
  cardInstanceId:el('ancients-card').value
}));
action('ancients-order',()=>cached?.selectionCard?.rallyOptions?sendAncients('ASSIGN_SECTION_RALLY_LAB',{
  allocations:rallyAllocations()
}):sendAncients('ASSIGN_SECTION_ORDERS',{
  unitIds:cached?.selectionCard?.allRequired?[...cached.selectionCard.unitIds]:Array.from(el('ancients-units').selectedOptions??[],x=>x.value),
  leaderIds:Array.from(el('ancients-leader-orders').selectedOptions??[],x=>x.value)
}));
if(el('ancients-reserve-deploy'))action('ancients-reserve-deploy',()=>{
  const reserve=cached?.scenarioReserveOptions,section=el('ancients-reserve-section').value;
  const raw=el('ancients-reserve-columns').value.trim().split(',').map(x=>x.trim());
  if(!reserve||raw.length!==3||raw.some(x=>!/^\d{1,2}$/.test(x)))throw Error('INVALID_SCENARIO_RESERVE');
  const columns=raw.map(x=>Number(x)-1),option=reserve.options.find(o=>o.section===section);
  const leaderUnitId=el('ancients-reserve-leader').value;
  if(!option||new Set(columns).size!==3||columns.some(col=>!option.cells.some(c=>c.col===col))||
     !reserve.units.some(u=>u.id===leaderUnitId))throw Error('INVALID_SCENARIO_RESERVE');
  return sendAncients('DEPLOY_SCENARIO_RESERVE',{section,placements:reserve.units.map((u,i)=>({unitId:u.id,col:columns[i]})),leaderUnitId});
});
if(el('ancients-exit-unit'))action('ancients-exit-unit',()=>{
  if(!ancientsDraft||ancientsDraft.kind==='LEADER'||ancientsDraft.revision!==cached?.revision)throw Error('BORRADOR_DESACTUALIZADO');
  if(!ancientsExitDraftAllowed(cached,ancientsDraft))throw Error('INVALID_SCENARIO_EXIT');
  return sendAncients('EXIT_SCENARIO_UNIT',{unitId:ancientsDraft.unitId,path:ancientsDraft.path.map(p=>({col:p.col,row:p.row}))});
});
action('ancients-select-leader',async()=>{
  if(cached?.status!=='LAB_ONLY'||cached.diceLab?.victory?.winner||cached.historyLimitReached||cached.turn!==cached.you||
     cached.phase!=='LAB_RESOLUTION_PENDING'||cached.diceLab?.marshPending||cached.diceLab?.marshMovePhysical||(cached.combatLab?.movementClosed&&cached.diceLab?.moveFireMove!=='SECOND')||(cached.effectiveCardInPlay??cached.cardInPlay)==='CLASH_OF_SHIELDS'||cached.diceLab?.darken)throw Error('ACCION_NO_DISPONIBLE');
  const leader=(cached.leaders??[]).find(l=>l.id===
    el('ancients-leader-choice').value&&l.side===cached.you);
  if(!leader||!(cached.orderedLeaderIds??[]).includes(leader.id)||
     (cached.movedLeaderIds??[]).includes(leader.id))
    throw Error('LIDER_NO_DISPONIBLE');
  ancientsDraft={kind:'LEADER',unitId:leader.id,leaderId:leader.id,
    origin:{col:leader.col,row:leader.row},path:[],
    revision:cached.revision};
  renderAncients();
  return false;
});
action('ancients-clear-path',async()=>{
  ancientsDraft=null;renderAncients();return false;
});
action('ancients-move',()=>{
  if(!ancientsDraft?.path.length||ancientsDraft.revision!==cached?.revision)
    throw Error('BORRADOR_DESACTUALIZADO');
  const path=ancientsDraft.path.map(p=>({col:p.col,row:p.row}));
  if(ancientsDraft.kind==='LEADER')
    return sendAncients('MOVE_SECTION_LEADER_PATH_V1',{
      leaderId:ancientsDraft.leaderId,path
    });
  const selected=(cached?.board??[]).find(u=>u.id===ancientsDraft.unitId);
  const type=['LIGHT_CAVALRY','MEDIUM_CAVALRY','HEAVY_CAVALRY',
    'ELEPHANT','HEAVY_CHARIOT'].includes(selected?.unitType)
    ?'MOVE_SECTION_MOUNTED_PATH_V1':'MOVE_SECTION_FOOT_PATH_V2';
  return sendAncients(type,{unitId:ancientsDraft.unitId,path});
});
action('request-move-review',()=>sendAncients('REQUEST_MOVE_CORRECTION'));
action('withdraw-move-review',()=>sendAncients('WITHDRAW_MOVE_CORRECTION'));
action('accept-move-review',()=>sendAncients('ANSWER_MOVE_CORRECTION',{accept:true}));
action('reject-move-review',()=>sendAncients('ANSWER_MOVE_CORRECTION',{accept:false}));
action('ancients-revise-orders',()=>sendAncients('REVISE_SECTION_ORDERS_LAB'));
action('ancients-revise-movement',()=>sendAncients('REVISE_SECTION_MOVEMENT_LAB'));
function sendSharedPhysicalDice(action,fields){
  const family=cached?.diceLab?.marshMovePhysical?'MARSH':cached?.diceLab?.escapePhysical?'ESCAPE':'CARD';
  return sendAncients(action+'_SECTION_'+family+'_PHYSICAL_LAB',fields);
}
action('ancients-card-dice-declare',()=>sendSharedPhysicalDice('DECLARE',{faces:el('ancients-card-dice-faces').value.toUpperCase().trim().split(/[\s,;]+/).filter(Boolean)}));
action('ancients-card-dice-accept',()=>sendSharedPhysicalDice('REVIEW',{accept:true}));
action('ancients-card-dice-reject',()=>sendSharedPhysicalDice('REVIEW',{accept:false}));
action('ancients-card-dice-retry',()=>sendSharedPhysicalDice('RETRY'));
action('ancients-propose-dice-mode',()=>sendAncients('PROPOSE_SECTION_DICE_MODE_LAB',{mode:cached.diceModeAgreement?.mode==='DIGITAL'?'PHYSICAL':'DIGITAL'}));
action('ancients-accept-dice-mode',()=>sendAncients('REVIEW_SECTION_DICE_MODE_LAB',{accept:true}));
action('ancients-reject-dice-mode',()=>sendAncients('REVIEW_SECTION_DICE_MODE_LAB',{accept:false}));
action('ancients-finish-movement',()=>sendAncients('FINISH_SECTION_MOVEMENT_LAB'));
el('ancients-ranged-choice').addEventListener('change',()=>renderAncients());
action('ancients-prepare-ranged',()=>{
  const candidate=availableAncientsCombats(cached)[Number(el('ancients-ranged-choice').value)];
  if(!candidate)throw Error('ACCION_NO_DISPONIBLE');
  return sendAncients(candidate.kind==='CLOSE_PREVIEW'?'PREPARE_SECTION_CLOSE_LAB':'PREPARE_SECTION_RANGED_LAB',{
    attackerId:candidate.attackerId,targetId:candidate.targetId
  });
});
action('ancients-cancel-ranged',()=>sendAncients('CANCEL_SECTION_RANGED_LAB'));
action('ancients-roll-digital',()=>sendAncients('ROLL_SECTION_RANGED_DIGITAL_LAB'));
action('ancients-declare-physical',()=>{
  const n=cached?.combatLab?.plan?.diceCount;
  const faces=Array.from({length:Number.isInteger(n)&&n>=1&&n<=7?n:0},(_,i)=>el('ancients-physical-die-'+(i+1)).value);
  if(![1,2,3,4,5,6,7].includes(n)||faces.some(x=>!['LIGHT','MEDIUM','HEAVY','LEADER','FLAG','SWORDS'].includes(x)))
    throw Error('INVALID_PHYSICAL_DECLARATION');
  const plan=cached.combatLab.plan;
  if(plan.elephantAttack&&plan.swordsHit&&!plan.evadePath?.length){
    const extra=(el('ancients-elephant-rerolls').value??'').trim();
    if(extra)faces.push(...extra.toUpperCase().split(/[\s,;]+/));
  }
  return sendAncients('DECLARE_SECTION_RANGED_PHYSICAL_LAB',{faces});
});
action('ancients-elephant-red-ignore',()=>sendAncients('CHOOSE_SECTION_ELEPHANT_RED_LAB',{ignore:true}));
action('ancients-elephant-red-accept',()=>sendAncients('CHOOSE_SECTION_ELEPHANT_RED_LAB',{ignore:false}));
action('ancients-accept-physical',()=>sendAncients('REVIEW_SECTION_RANGED_PHYSICAL_LAB',{accept:true}));
action('ancients-dispute-physical',()=>sendAncients('REVIEW_SECTION_RANGED_PHYSICAL_LAB',{accept:false}));
action('ancients-roll-leader',()=>sendAncients('ROLL_SECTION_LEADER_CASUALTY_LAB'));
action('ancients-declare-leader-physical',()=>{
  const n=cached?.diceLab?.leaderDiceCount;
  if(!cached?.diceLab?.canRollLeader||![1,2].includes(n))throw Error('LEADER_PHYSICAL_NOT_AVAILABLE');
  const faces=Array.from({length:n},(_,i)=>el('ancients-leader-die-'+(i+1)).value);
  if(faces.some(x=>!Object.hasOwn(ancientsDieFaces,x)))throw Error('INVALID_LEADER_PHYSICAL_DECLARATION');
  return sendAncients('DECLARE_SECTION_LEADER_PHYSICAL_LAB',{faces});
});
action('ancients-accept-leader-physical',()=>sendAncients('REVIEW_SECTION_LEADER_PHYSICAL_LAB',{accept:true}));
action('ancients-dispute-leader-physical',()=>sendAncients('REVIEW_SECTION_LEADER_PHYSICAL_LAB',{accept:false}));
action('ancients-retry-leader-physical',()=>sendAncients('RETRY_SECTION_LEADER_PHYSICAL_LAB'));
action('ancients-evade-rampage',()=>{
  const o=cached?.diceLab?.rampage?.evasion?.options.find(o=>JSON.stringify(o)===el('ancients-rampage-evasion').value);
  if(!o)throw Error('LEADER_EVASION_NOT_AVAILABLE');
  return sendAncients('EVADE_SECTION_RAMPAGE_LEADER_LAB',{path:o.path,exit:o.exit});
});
action('ancients-choose-rampage-target',()=>sendAncients('CHOOSE_SECTION_RAMPAGE_TARGET_LAB',{unitId:el('ancients-rampage-choice').value}));
action('ancients-declare-rampage',()=>{
  const p=cached?.diceLab?.rampagePhysical;
  return sendAncients('DECLARE_SECTION_RAMPAGE_PHYSICAL_LAB',{unitId:p?.primaryFaces||p?.blocker?p.unitId:el('ancients-rampage-choice').value,faces:Array.from({length:p?.count??2},(_,i)=>el('ancients-rampage-die-'+(i+1)).value)});
});
action('ancients-accept-rampage',()=>sendAncients('REVIEW_SECTION_RAMPAGE_PHYSICAL_LAB',{accept:true}));
action('ancients-reject-rampage',()=>sendAncients('REVIEW_SECTION_RAMPAGE_PHYSICAL_LAB',{accept:false}));
action('ancients-retry-rampage',()=>sendAncients('RETRY_SECTION_RAMPAGE_PHYSICAL_LAB'));
action('ancients-roll-rampage',()=>{
  if(!cached?.diceLab?.rampage?.canRoll)throw Error('ELEPHANT_RAMPAGE_NOT_AVAILABLE');
  return sendAncients('ROLL_SECTION_ELEPHANT_RAMPAGE_LAB',{unitId:el('ancients-rampage-choice').value});
});
action('ancients-confirm-retreat',()=>{
  const candidate=cached?.diceLab?.retreat?.options.find(o=>JSON.stringify(o.path)===el('ancients-retreat-choice').value);
  if(!cached?.diceLab?.canRetreat||!candidate)throw Error('RETREAT_NOT_AVAILABLE');
  return sendAncients('RETREAT_SECTION_UNIT_LAB',{path:candidate.path});
});
action('ancients-confirm-morale',()=>{
  const value=el('ancients-morale-choice').value;
  if(!cached?.diceLab?.canChooseMorale||value==='')throw Error('MORALE_CHOICE_NOT_AVAILABLE');
  return sendAncients('CHOOSE_SECTION_MORALE_LAB',{ignored:Number(value)});
});
action('ancients-evade-leader',()=>{
  const candidate=cached?.diceLab?.leaderEvasionOptions?.find(o=>JSON.stringify(o)===el('ancients-evasion-choice').value);
  if(!cached?.diceLab?.canEvadeLeader||!candidate)throw Error('LEADER_EVASION_NOT_AVAILABLE');
  return sendAncients('EVADE_SECTION_LEADER_LAB',{path:candidate.path,exit:candidate.exit});
});
action('ancients-finalize-ranged',()=>sendAncients('FINALIZE_SECTION_RANGED_LAB'));
action('ancients-archive-ranged',()=>sendAncients('ARCHIVE_SECTION_RANGED_LAB'));
action('ancients-retry-physical',()=>sendAncients('RETRY_SECTION_PHYSICAL_LAB'));
action('ancients-confirm-unit-evade',()=>{
  if(!cached?.diceLab?.canChooseUnitEvade)throw Error('UNIT_EVADE_NOT_AVAILABLE');
  const value=el('ancients-unit-evade-choice').value;
  const path=[[],...(cached.combatLab?.plan?.evadeOptions??[])].find(p=>JSON.stringify(p)===value);
  if(!path)throw Error('INVALID_UNIT_EVADE_PATH');
  return sendAncients('CHOOSE_SECTION_UNIT_EVADE_LAB',{path});
});
action('ancients-accept-battle-back',()=>sendAncients(cached?.diceLab?.firstStrikePending?'ACCEPT_SECTION_FIRST_STRIKE_LAB':'ACCEPT_SECTION_BATTLE_BACK_LAB'));
action('ancients-decline-battle-back',()=>sendAncients(cached?.diceLab?.firstStrikePending?'DECLINE_SECTION_FIRST_STRIKE_LAB':'DECLINE_SECTION_BATTLE_BACK_LAB'));
action('ancients-confirm-momentum',()=>{
  if(!cached?.diceLab?.canChooseMomentum)throw Error('MOMENTUM_NOT_AVAILABLE');
  const path=[[],...(cached.diceLab.momentumOptions??[]).map(o=>o.path)].find(p=>JSON.stringify(p)===el('ancients-momentum-choice').value);
  if(!path)throw Error('INVALID_MOMENTUM_PATH');
  return sendAncients('CHOOSE_SECTION_MOMENTUM_LAB',{path});
});
action('ancients-decline-bonus-close',()=>sendAncients('DECLINE_SECTION_BONUS_CLOSE_LAB'));
action('ancients-end',()=>sendAncients('END_EXPERIMENTAL_TURN'));
action('deck-play',()=>sendDeck('play_synthetic_card',{cardRef:el('deck-card').value}));
el('deck-units').addEventListener('change',()=>{
  const id=el('deck-units').value;
  const available=Array.isArray(cached?.board) &&
    cached.board.some(unit=>unit?.id===id && unit.side===cached.you);
  el('deck-unit-add').disabled =
    !deckActions(cached).includes('assign_synthetic_orders') ||
    !available || selectedOrderUnits.has(id);
});
action('deck-unit-add',async()=>{
  const id=el('deck-units').value;
  if (!deckActions(cached).includes('assign_synthetic_orders') ||
      !cached?.board?.some(unit=>unit?.id===id && unit.side===cached.you))
    throw Error('UNIDAD_NO_DISPONIBLE');
  selectedOrderUnits.add(id);
  renderDeck();
  return false; // local selection only, no server command was applied
});
action('deck-unit-clear',async()=>{
  selectedOrderUnits.clear();
  renderDeck();
  return false;
});
action('deck-orders',()=>sendDeck('assign_synthetic_orders',{
  unitIds: [...selectedOrderUnits]
}));
action('deck-undo',()=>sendDeck('undo_synthetic_orders'));
action('deck-move',()=>sendDeck('move_synthetic_unit',{
  unitId: el('deck-move-unit').value,
  path: parseSyntheticMovementPath(el('deck-move-path').value)
}));
action('deck-movement',()=>sendDeck('finish_synthetic_movement'));
action('deck-ask-defense',()=>sendDeck('ask_synthetic_defense',{targetUnit:el('deck-target').value}));
action('deck-stand',()=>sendDeck('answer_synthetic_defense',{choice:'STAND'}));
action('deck-evade',()=>sendDeck('answer_synthetic_defense',{choice:'EVADE'}));
action('deck-combat',()=>sendDeck('finish_synthetic_combat'));
action('deck-draw',()=>sendDeck('acknowledge_synthetic_draw'));
movementBoard = createMovementBoard({
  svg: el('movement-board'),
  status: el('movement-status'),
  undoButton: el('board-undo'),
  cancelButton: el('board-cancel'),
  confirmButton: el('board-confirm'),
  attackButton: el('board-ask-defense'),
  onRequestDefense: async (unitId,idempotencyKey) => {
    const confirmed=await sendDeck('ask_synthetic_defense',
      {targetUnit:unitId},idempotencyKey);
    if (confirmed) message('Solicitud de defensa sintética registrada');
    return confirmed;
  },
  onConfirm: async (fields, idempotencyKey) => {
    const confirmed=await sendDeck('move_synthetic_unit', fields, idempotencyKey);
    if (confirmed) message('Movimiento sintético confirmado por el servidor');
    return confirmed;
  },
  onError: error => message(describeCommandError(error))
});
renderDeck();
await session();
