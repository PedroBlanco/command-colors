/**
 * HTTP transport for experimental identity/invitations/game-store contracts.
 * Browser mode is for loopback testing. This is not ready for Internet deployment.
 */
import {createServer} from 'node:http';
import {createServer as createTlsServer} from 'node:https';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {browserConfig, cookieSession, sessionCookie, allowedBrowserRequest, validBrowserMutation} from './browser-session.mjs';
import {startRevisionStream,startAncientsLabRevisionStream} from './revision-stream.mjs';
import {createAncientsScenarioCatalog} from '../ancients-rules/scenario-catalog.mjs';
import {ANCIENTS_LAB_COMMAND_FIELDS} from '../ancients-rules/section-command-fields.mjs';
import {publicReadError,matchesPublicActor,publicMutationReply} from './public-response-policy.mjs';
import {createPilotLoginBudget} from './pilot-limits.mjs';

const MAX_BODY = 8192;
const MATCH_UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const MAX_REVISION_STREAMS = 16;
// Explicit opt-in; NEVER reuse generic synthetic endpoints for lab commands.

const denied = (code, status = 403) => ({status, body: {code}});
const HTML_FILE = fileURLToPath(new URL('./browser-ui.html',import.meta.url));
const CLIENT_FILE = fileURLToPath(new URL('./browser-ui.mjs',import.meta.url));
const COMMAND_FEEDBACK_FILE = fileURLToPath(new URL('./command-feedback.mjs',import.meta.url));
const DECK_CONTROLS_FILE = fileURLToPath(new URL('./deck-controls.mjs',import.meta.url));
const HEX_SELECTION_FILE = fileURLToPath(new URL('./hex-selection.mjs',import.meta.url));
const MOVEMENT_BOARD_FILE = fileURLToPath(new URL('./movement-board-ui.mjs',import.meta.url));
const PRIVATE_VIEW_SCOPE_FILE = fileURLToPath(new URL('./private-view-scope.mjs',import.meta.url));
const PRIVATE_PROJECTION_FILE = fileURLToPath(new URL('./private-projection.mjs',import.meta.url));
const REVISION_REFRESH_FILE = fileURLToPath(new URL('./revision-refresh.mjs',import.meta.url));
const HEX_GRID_FILE = fileURLToPath(new URL('../hex-grid/hex.mjs',import.meta.url));
// Exact same-origin allowlist: never serve arbitrary repository paths.
const BROWSER_ASSETS = new Map([
  ['/browser-ui.mjs', CLIENT_FILE],
  ['/command-feedback.mjs', COMMAND_FEEDBACK_FILE],
  ['/deck-controls.mjs', DECK_CONTROLS_FILE],
  ['/hex-selection.mjs', HEX_SELECTION_FILE],
  ['/movement-board-ui.mjs', MOVEMENT_BOARD_FILE],
  ['/private-view-scope.mjs', PRIVATE_VIEW_SCOPE_FILE],
  ['/private-projection.mjs', PRIVATE_PROJECTION_FILE],
  ['/revision-refresh.mjs', REVISION_REFRESH_FILE],
  ['/hex-grid/hex.mjs', HEX_GRID_FILE]
]);

async function jsonRequest(req) {
  if (!(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) {
    throw Object.assign(new Error('JSON_REQUIRED'), {httpStatus: 415});
  }
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('BODY_TOO_LARGE'), {httpStatus: 413});
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch { throw Object.assign(new Error('INVALID_JSON'), {httpStatus: 400}); }
}

function bearer(req) {
  const authorization = req.headers.authorization;
  if (typeof authorization !== 'string' || !/^Bearer [A-Za-z0-9_-]{20,256}$/.test(authorization)) return null;
  return authorization.slice(7);
}

function reply(res, status, body, extraHeaders = {}) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
    ...extraHeaders
  });
  res.end(JSON.stringify(body));
}

// The SQLite store can authorize the session and read the private view in the
// same WAL snapshot. Other laboratory adapters retain their actor-based API.
function readAuthorizedState(store, actor, sessionToken) {
  return typeof store.viewForSession === 'function'
    ? store.viewForSession({sessionToken})
    : store.view(actor,{denyExperimentalLab:true});
}
function domainReply(result, successStatus = 200) {
  if (result?.ok) return {status: successStatus, body: result};
  const code = result?.code;
  if (code === 'UNAUTHENTICATED') return denied('UNAUTHENTICATED', 401);
  if (code === 'NOT_FOUND') return denied('NOT_FOUND', 404);
  if (code === 'INVALID_ACCOUNT' || code === 'INVALID_COMMAND') return denied(code, 400);
  if (code === 'INVITATION_NOT_AVAILABLE') return denied(code, 404);
  return denied('REQUEST_REJECTED', 403);
}

/**
 * Browser mode options: {origin:'http://127.0.0.1:8788',insecureLoopback:true} for dev;
 * production transport would require HTTPS and a separate full security review.
 * Legacy bearer mode (browser omitted) is retained only for earlier laboratory tests.
 */
export function createAccessGateway(options) {
  return buildAccessGateway(options);
}

/** An explicit, direct TLS candidate. The listener remains private, not a VPS entrypoint. */
export function createAncientsPilotGateway(options, {cert,key} = {}) {
  if(!cert||!key)throw new TypeError('PILOT_TLS_REQUIRED');
  return buildAccessGateway(options,{cert,key,minVersion:'TLSv1.2'});
}

function buildAccessGateway({identity, invitations, getStore, browser = null,
  revisionPollMs = 1000, ancientsBrowserLab = false, ancientsScenarioCatalog = createAncientsScenarioCatalog()} = {}, pilotTls = null) {
  if (!identity || !invitations || typeof getStore !== 'function') throw new TypeError('Servicios requeridos');
  if (!Number.isSafeInteger(revisionPollMs) || revisionPollMs < 20) throw new TypeError('INVALID_POLL_INTERVAL');
  const config = browser === null ? null : browserConfig(browser);
  if(typeof ancientsBrowserLab!=='boolean'||
     (ancientsBrowserLab&&!config?.insecureLoopback))
    throw new TypeError('ANCIENTS_LAB_LOOPBACK_ONLY');
  if(pilotTls&&(ancientsBrowserLab||!config||config.insecureLoopback||
     new URL(config.origin).hostname!=='127.0.0.1'))
    throw new TypeError('PILOT_DIRECT_LOOPBACK_TLS_ONLY');
  const ancientsEnabled=ancientsBrowserLab||!!pilotTls;
  if(ancientsEnabled&&(typeof ancientsScenarioCatalog?.list!=='function'||typeof ancientsScenarioCatalog?.setup!=='function'))
    throw new TypeError('INVALID_ANCIENTS_SCENARIO_CATALOG');
  const pilotScenarios=pilotTls
    ?ancientsScenarioCatalog.list().filter(s=>s.provenance?.kind==='OFFICIAL')
    :null;
  if(pilotTls&&!pilotScenarios.length)throw new TypeError('PILOT_OFFICIAL_CATALOG_REQUIRED');
  const pilotIds=new Set(pilotScenarios?.map(s=>s.id));
  let revisionStreams = 0;
  const reserveLogin=pilotTls?createPilotLoginBudget():null;
  const handler=async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const route = url.pathname;
      if(pilotTls&&(!req.socket?.encrypted||req.socket.remoteAddress!=='127.0.0.1'))
        return reply(res,403,{code:'PILOT_DIRECT_LOOPBACK_TLS_ONLY'});
      if (config && !allowedBrowserRequest(req, config)) return reply(res, 403, {code:'LOOPBACK_ONLY'});
      if (config && ['POST','PUT','PATCH','DELETE'].includes(req.method) && !validBrowserMutation(req, config)) {
        return reply(res, 403, {code:'ORIGIN_REJECTED'});
      }
      let before=null;
      if(url.search){
        const history=ancientsEnabled&&/^\/api\/matches\/[0-9a-fA-F-]{36}\/ancients-lab\/history$/.test(route);
        if(req.method!=='GET'||(!history&&route!=='/api/matches'))
          return reply(res,400,{code:'QUERY_NOT_SUPPORTED'});
        before=url.searchParams.get('before');
        if(url.searchParams.size!==1||!before||(history?!/^[1-9]\d*$/.test(before)||!Number.isSafeInteger(Number(before)):!MATCH_UUID.test(before)))
          return reply(res,400,{code:'QUERY_NOT_SUPPORTED'});
      }
      if (config && req.method === 'GET' && (route === '/' || BROWSER_ASSETS.has(route))) {
        const html = route === '/';
        res.writeHead(200, {
          'content-type': html ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8',
          'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
          'referrer-policy':'no-referrer','x-frame-options':'DENY',
          'content-security-policy':"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
        });
        res.end(await readFile(html ? HTML_FILE : BROWSER_ASSETS.get(route)));
        return;
      }
      if (req.method === 'GET' && route === '/health') return reply(res, 200, {ok: true});
      if (req.method === 'POST' && route === '/api/session') {
        const releaseLogin=reserveLogin?.();
        if(reserveLogin&&!releaseLogin)
          return reply(res,429,{code:'PILOT_LOGIN_BUSY'},{'retry-after':'5','connection':'close'});
        let result;
        try {
          const body = await jsonRequest(req);
          result = await identity.logIn({handle: body.handle, password: body.password});
        } finally {releaseLogin?.();}
        if (!result?.ok) return reply(res, 401, {code: 'INVALID_CREDENTIALS'});
        if (config) {
          const existing = cookieSession(req.headers.cookie,config);
          if (existing) identity.logOut(existing);
          return reply(res, 200, {ok: true, expiresAt: result.expiresAt}, {
            'set-cookie': sessionCookie(result.token,config)
          });
        }
        return reply(res, 200, {token: result.token, expiresAt: result.expiresAt});
      }
      const token = config ? cookieSession(req.headers.cookie, config) : bearer(req);
      const current = token && identity.resolveSession(token);
      if (!current) return reply(res, 401, {code: 'UNAUTHENTICATED'});
      if (config && req.method === 'GET' && route === '/api/session') {
        return reply(res, 200, {authenticated: true, handle: current.handle});
      }
      if (req.method === 'DELETE' && route === '/api/session') {
        identity.logOut(token);
        return reply(res, 200, {ok: true}, config ? {'set-cookie':sessionCookie(null,config,{clear:true})} : {});
      }
      if (req.method === 'GET' && route === '/api/matches') {
        if(typeof invitations.listMatches!=='function')return reply(res,404,{code:'NOT_FOUND'});
        const result=invitations.listMatches({sessionToken:token,before});
        if(!result?.ok)return reply(res,...Object.values(domainReply(result)));
        // Do not forward arbitrary fields from an adapter into the account listing.
        const {handle,more,matches,nextCursor}=result;
        if(handle!==current.handle||typeof more!=='boolean'||!Array.isArray(matches)||matches.length>100||
          matches.some(m=>!m||typeof m.matchId!=='string'||!MATCH_UUID.test(m.matchId)||
            !['A','B'].includes(m.side)||!['READY','INVITING'].includes(m.status)||
            !(m.opponent===null||typeof m.opponent==='string'))||
          new Set(matches.map(m=>m.matchId)).size!==matches.length||
          (more?(matches.length!==100||nextCursor!==matches.at(-1)?.matchId):nextCursor!==undefined))
          return reply(res,503,{code:'SERVICE_UNAVAILABLE'});
        return reply(res,200,{ok:true,handle,more,...(more?{nextCursor}:{}),
          matches:matches.map(({matchId,side,opponent,status})=>({matchId,side,opponent,status}))});
      }
      if (req.method === 'POST' && route === '/api/matches') {
        const result = invitations.createMatch({sessionToken: token});
        return reply(res, ...Object.values(domainReply(result, 201)));
      }
      if (req.method === 'POST' && route === '/api/invitations/accept') {
        const body = await jsonRequest(req);
        const result = invitations.acceptInvitation({sessionToken: token, invitationToken: body.invitationToken});
        return reply(res, ...Object.values(domainReply(result)));
      }
      if (req.method === 'POST' && route === '/api/invitations/reject') {
        const body = await jsonRequest(req);
        const result = invitations.rejectInvitation({sessionToken: token, invitationToken: body.invitationToken});
        return reply(res, ...Object.values(domainReply(result)));
      }
      const matchRoute = /^\/api\/matches\/([0-9a-fA-F-]{36})(?:\/(invitations|commands|events|updates|deck\/initialize|ancients-lab(?:\/(?:initialize|commands|updates|history))?))?$/.exec(route);
      if (!matchRoute) return reply(res, 404, {code: 'NOT_FOUND'});
      const [, matchId, resource] = matchRoute;
      if(pilotTls&&['commands','events','deck/initialize'].includes(resource))
        return reply(res,404,{code:'NOT_FOUND'});
      const lobby = invitations.getMatch({sessionToken: token, matchId});
      if (!lobby?.ok) return reply(res, ...Object.values(domainReply(lobby)));
      const actor = lobby.players.find(p => p.handle === current.handle)?.side;
      if (!actor || !['A', 'B'].includes(actor)) return reply(res, 404, {code: 'NOT_FOUND'});

      if (req.method === 'GET' && !resource) {
        if (lobby.status !== 'READY') return reply(res, 200, {matchId, status: lobby.status, players: lobby.players});
        const store = await getStore(matchId);
        // Refuse the private section lab inside the store's WAL snapshot,
        // before ever constructing its private projection.
        const state = readAuthorizedState(store, actor, token);
        const readError = publicReadError(state);
        if (readError) return reply(res, readError.status, {code:readError.code});
        if (!matchesPublicActor(state,matchId,actor)) return reply(res, 503, {code: 'SERVICE_UNAVAILABLE'});
        return reply(res, 200, {matchId, status: lobby.status, players: lobby.players, state,
          ...(ancientsEnabled&&actor==='A'&&state.revision===0&&!state.phase?{ancientsScenarios:pilotScenarios??ancientsScenarioCatalog.list()}: {})});
      }
      if (req.method === 'POST' && resource === 'invitations') {
        const body = await jsonRequest(req);
        const result = invitations.issueInvitation({sessionToken: token, matchId, targetHandle: body.targetHandle});
        return reply(res, ...Object.values(domainReply(result, 201)));
      }
      if (req.method === 'GET' && resource === 'updates' && config) {
        // Guard the initial SSE handshake. revision-stream.mjs also rechecks
        // every tick, so activation after subscription closes the stream.
        if (lobby.status === 'READY') {
          const store = await getStore(matchId);
          const state = readAuthorizedState(store, actor, token);
          const readError = publicReadError(state);
          if (readError) return reply(res, readError.status, {code:readError.code});
          if (!matchesPublicActor(state,matchId,actor))
            return reply(res, 503, {code:'SERVICE_UNAVAILABLE'});
        }
        // A client may close while the authenticated store lookup is pending.
        if(res.destroyed||res.writableEnded)return;
        if (revisionStreams >= MAX_REVISION_STREAMS) return reply(res, 429, {code: 'TOO_MANY_STREAMS'});
        revisionStreams++;
        res.once('close', () => {revisionStreams--;});
        startRevisionStream({res, token, matchId, identity, invitations, getStore, intervalMs: revisionPollMs});
        return;
      }
      if (req.method === 'POST' && resource === 'deck/initialize') {
        // No caller-controlled card list or scenario parameters: laboratory
        // setup uses server-owned opaque fixtures only.
        const body = await jsonRequest(req);
        if (Object.keys(body).length !== 0) return reply(res, 400, {code: 'INVALID_SETUP'});
        if (lobby.status !== 'READY') return reply(res, 409, {code: 'MATCH_NOT_READY'});
        const store = await getStore(matchId);
        if (typeof store.initializeCommandDeckForSession !== 'function' &&
            typeof store.initializeCommandDeck !== 'function')
          return reply(res, 404, {code: 'NOT_FOUND'});
        const result = typeof store.initializeCommandDeckForSession === 'function'
          ? await store.initializeCommandDeckForSession({sessionToken:token})
          : await store.initializeCommandDeck(actor);
        return reply(res,...publicMutationReply(result,matchId,actor));
      }
      if (lobby.status !== 'READY') return reply(res, 409, {code: 'MATCH_NOT_READY'});
      if (ancientsEnabled && resource?.startsWith('ancients-lab')) {
        const store=await getStore(matchId);
        // Every read and write rechecks live membership via the SQLite store.
        const pilotViewAllowed=view=>!pilotTls||pilotIds.has(view?.scenario?.id);
        if (req.method==='GET' && (resource==='ancients-lab'||resource==='ancients-lab/history')) {
          const historyOnly=resource==='ancients-lab/history';
          if(historyOnly&&!before)return reply(res,400,{code:'INVALID_HISTORY_CURSOR'});
          if(typeof store.viewExperimentalSectionHistory!=='function')
            return reply(res,404,{code:'NOT_FOUND'});
          const result=store.viewExperimentalSectionHistory({sessionToken:token,...(historyOnly?{before:Number(before)}:{})});
          if(result.status!==200)
            return reply(res,result.status,{code:result.code});
          if(result.view?.matchId!==matchId||result.view.status!=='LAB_ONLY'||result.view.you!==actor)
            return reply(res,503,{code:'SERVICE_UNAVAILABLE'});
          if(!pilotViewAllowed(result.view))return reply(res,404,{code:'NOT_FOUND'});
          if(historyOnly)return reply(res,200,{matchId,publicHistory:result.view.publicHistory});
          return reply(res,200,{matchId,status:lobby.status,
            players:lobby.players,state:result.view});
        }
        if (req.method==='GET' && resource==='ancients-lab/updates') {
          if(typeof store.viewExperimentalSectionHistory!=='function')
            return reply(res,404,{code:'NOT_FOUND'});
          const result=store.viewExperimentalSectionHistory({sessionToken:token});
          if(result.status!==200)
            return reply(res,result.status,{code:result.code});
          if(result.view?.matchId!==matchId||
             result.view.status!=='LAB_ONLY'||result.view.you!==actor)
            return reply(res,503,{code:'SERVICE_UNAVAILABLE'});
          if(!pilotViewAllowed(result.view))return reply(res,404,{code:'NOT_FOUND'});
          if(res.destroyed||res.writableEnded)return;
          if(revisionStreams>=MAX_REVISION_STREAMS)
            return reply(res,429,{code:'TOO_MANY_STREAMS'});
          revisionStreams++;
          res.once('close',()=>{revisionStreams--;});
          startAncientsLabRevisionStream({
            res,token,matchId,identity,invitations,getStore,
            intervalMs:revisionPollMs
          });
          return;
        }
        if (req.method==='POST' && resource==='ancients-lab/initialize') {
          const body=await jsonRequest(req);
          if(Object.keys(body).length!==0&&!(Object.keys(body).length===1&&Object.hasOwn(body,'scenarioId')&&typeof body.scenarioId==='string'))return reply(res,400,{code:'INVALID_SETUP'});
          if(pilotTls&&!pilotIds.has(body.scenarioId))
            return reply(res,400,{code:'PILOT_EXPLICIT_SCENARIO_REQUIRED'});
          const trustedSetup=ancientsScenarioCatalog.setup(body.scenarioId);
          if(!trustedSetup)return reply(res,400,{code:'UNKNOWN_SECTION_SCENARIO'});
          if(typeof store.initializeExperimentalSectionHistory!=='function')
            return reply(res,404,{code:'NOT_FOUND'});
          const result=store.initializeExperimentalSectionHistory({
            sessionToken:token,trustedSetup
          });
          return reply(res,result.status,{code:result.code});
        }
        if(req.method==='POST' && resource==='ancients-lab/commands'){
          if(pilotTls){
            if(typeof store.viewExperimentalSectionHistory!=='function')
              return reply(res,404,{code:'NOT_FOUND'});
            const allowed=store.viewExperimentalSectionHistory({sessionToken:token});
            if(allowed.status!==200)return reply(res,allowed.status,{code:allowed.code});
            if(allowed.view?.matchId!==matchId||allowed.view.you!==actor||
               !pilotViewAllowed(allowed.view))
              return reply(res,404,{code:'NOT_FOUND'});
          }
          const body=await jsonRequest(req);
          if(pilotTls&&body.type==='ARCHIVE_SECTION_RANGED_LAB')
            return reply(res,404,{code:'NOT_FOUND'});
          const fields=typeof body.type==='string'&&Object.hasOwn(ANCIENTS_LAB_COMMAND_FIELDS,body.type)
            ? ANCIENTS_LAB_COMMAND_FIELDS[body.type]:null;
          if(!fields)return reply(res,400,{code:'INVALID_SECTION_LAB_COMMAND'});
          const expected=['type','expectedRevision','idempotencyKey',...fields];
          if(Object.keys(body).length!==expected.length||
             !expected.every(k=>Object.hasOwn(body,k)))
            return reply(res,400,{code:'INVALID_SECTION_LAB_COMMAND'});
          if(typeof store.dispatchExperimentalSectionHistory!=='function')
            return reply(res,404,{code:'NOT_FOUND'});
          const result=store.dispatchExperimentalSectionHistory({
            sessionToken:token,...Object.fromEntries(expected.map(k=>[k,body[k]]))
          });
          // The authenticated player can fetch their current projection via
          // GET; avoid serializing raw private state on failed writes.
          return reply(res,result.status,{code:result.code,
            ...(result.revision!==undefined?{revision:result.revision}:{})});
        }
      }
      if (req.method === 'GET' && resource === 'events') {
        const store = await getStore(matchId);
        const state = readAuthorizedState(store, actor, token);
        const readError = publicReadError(state);
        if (readError) return reply(res, readError.status, {code:readError.code});
        if (!matchesPublicActor(state,matchId,actor)) return reply(res, 503, {code:'SERVICE_UNAVAILABLE'});
        // Recheck the lab mode inside the event read's own SQLite snapshot:
        // another writer can activate the lab after store.view(actor).
        const events = typeof store.publicEventsForSession === 'function'
          ? store.publicEventsForSession({sessionToken:token})
          : store.publicEvents(actor,{denyExperimentalLab:true});
        const eventError = publicReadError(events);
        if (eventError) return reply(res, eventError.status, {code:eventError.code});
        // Never serialize an unexpected internal event result as a public
        // array. Other errors must fail closed, not become response data.
        if (events != null && !Array.isArray(events))
          return reply(res, 503, {code:'SERVICE_UNAVAILABLE'});
        return reply(res, 200, {events: events ?? []});
      }
      if (req.method === 'POST' && resource === 'commands') {
        const body = await jsonRequest(req);
        const store = await getStore(matchId);
        const state = readAuthorizedState(store, actor, token);
        const readError = publicReadError(state);
        if (readError) return reply(res, readError.status, {code:readError.code});
        if (!matchesPublicActor(state,matchId,actor)) return reply(res, 503, {code:'SERVICE_UNAVAILABLE'});
        const command = {type:body.type,
          expectedRevision:body.expectedRevision, idempotencyKey:body.idempotencyKey,
          cardRef:body.cardRef, unitIds:body.unitIds,
          unitId:body.unitId, path:body.path,
          targetUnit:body.targetUnit, choice:body.choice};
        // SQLite checks session and membership again under its writer lock.
        const result = typeof store.dispatchForSession === 'function'
          ? await store.dispatchForSession({sessionToken:token,...command})
          : await store.dispatch({actor,...command});
        return reply(res,...publicMutationReply(result,matchId,actor));
      }
      return reply(res, 404, {code: 'NOT_FOUND'});
    } catch (error) {
      // A stream or asset may already have sent headers. Never attempt a
      // second JSON response or retain a broken connection.
      if(res.headersSent){res.destroy();return;}
      if (Number.isInteger(error.httpStatus)) return reply(res, error.httpStatus, {code: error.message});
      return reply(res, 503, {code: 'SERVICE_UNAVAILABLE'});
    }
  };
  if(!pilotTls)return createServer(handler);
  return createTlsServer({...pilotTls,headersTimeout:8000,requestTimeout:12000,
    connectionsCheckingInterval:1000,keepAliveTimeout:5000},handler);
}
