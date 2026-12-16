/** End-to-end executable launcher test; only synthetic data and a loopback listener. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {mkdtemp, rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const launcher = join(root, 'scripts', 'browser-lab.mjs');
const maintenance = join(root, 'scripts', 'sqlite-maintenance.mjs');
function maintain(...args){
  return spawnSync(process.execPath,[maintenance,...args],{cwd:root,windowsHide:true,encoding:'utf8',timeout:15000});
}
function maintained(...args){
  const result=maintain(...args);
  assert.equal(result.status,0,result.stderr);
  return JSON.parse(result.stdout);
}
const headers = origin => ({'origin': origin, 'x-ccw-request': '1', 'content-type': 'application/json'});
// Isolate synthetic tests from private scenario paths and RC1 mode.
function launcherEnv(port){
  const env={...process.env,CCW_LAB_PORT:String(port)};
  for(const key of ['CCW_ANCIENTS_BROWSER_LAB','CCW_ANCIENTS_SCENARIO_DIR','CCW_ANCIENTS_EXPECT_BASE_15'])delete env[key];
  return env;
}

async function unusedPort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function startLab(file, port, {cli=false}={}) {
  const origin = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, cli?[launcher,'--db',file,'--port',String(port),'--ancients']:[launcher,file], {
    cwd: root, env: launcherEnv(cli?1:port),
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
  });
  let stdout = '', settled = false;
  try {
    await new Promise((done, fail) => {
      const timer = setTimeout(() => fail(new Error('LAB_START_TIMEOUT')), 15000);
      const ready = () => {
        if (settled || !stdout.includes(`Laboratorio del navegador: ${origin}`)) return;
        settled = true;
        clearTimeout(timer);
        done();
      };
      child.stdout.on('data', data => { stdout += data.toString('utf8'); ready(); });
      child.once('error', error => {clearTimeout(timer); fail(error);});
      child.once('exit', code => {
        if (!settled) {clearTimeout(timer);fail(new Error(`LAB_EXIT_${code}`));}
      });
    });
    const passwords = {};
    for (const match of stdout.matchAll(/Cuenta de prueba (alice|bob): ([A-Za-z0-9_-]+)/g)) {
      passwords[match[1]] = match[2];
    }
    return {child, origin, passwords};
  } catch (error) {
    child.kill();
    throw error;
  }
}

async function stopLab(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('LAB_STOP_TIMEOUT')), 10000);
    child.once('exit', () => {clearTimeout(timeout);resolve();});
    child.kill('SIGTERM');
  });
}

async function request(origin, method, path, {cookie, body} = {}) {
  const response = await fetch(origin + path, {
    method, headers: {
      ...(cookie ? {cookie} : {}),
      ...(method === 'GET' ? {} : headers(origin))
    },
    ...(body === undefined ? {} : {body: JSON.stringify(body)})
  });
  return {status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')};
}

async function login(origin, handle, password) {
  const result = await request(origin, 'POST', '/api/session', {body: {handle, password}});
  assert.equal(result.status, 200);
  assert.equal('token' in result.body, false);
  assert.match(result.cookie ?? '', /HttpOnly/);
  return result.cookie.split(';')[0];
}

test('launcher real: primera ejecución, dos jugadores, cierre y reinicio sin perder partida', {timeout: 45000}, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccw-launcher-e2e-'));
  const file = join(dir, 'synthetic.sqlite');
  let first, second;
  try {
    first = await startLab(file, await unusedPort(),{cli:true});
    assert.equal(Object.keys(first.passwords).length, 2);
    assert.notEqual(first.passwords.alice, first.passwords.bob);
    assert.equal((await fetch(first.origin + '/')).status, 200);
    assert.equal((await fetch(first.origin + '/browser-ui.mjs')).status, 200);
    const a = await login(first.origin, 'alice', first.passwords.alice);
    let b = await login(first.origin, 'bob', first.passwords.bob);
    const created = await request(first.origin, 'POST', '/api/matches', {cookie: a});
    assert.equal(created.status, 201);
    const id = created.body.matchId;
    assert.equal((await request(first.origin, 'GET', `/api/matches/${id}`, {cookie: b})).status, 404);
    const invitation = await request(first.origin, 'POST', `/api/matches/${id}/invitations`, {
      cookie: a, body: {targetHandle: 'bob'}
    });
    assert.equal(invitation.status, 201);
    assert.equal((await request(first.origin, 'POST', '/api/invitations/accept', {
      cookie: b, body: {invitationToken: invitation.body.token}
    })).status, 200);
    const cmd = await request(first.origin, 'POST', `/api/matches/${id}/commands`, {
      cookie: a, body: {type: 'pass_demo_turn', expectedRevision: 0, idempotencyKey: 'launcher_recover_001'}
    });
    assert.equal(cmd.status, 200);
    const preflight=spawnSync(process.execPath,[launcher,'--check','--db',file,'--ancients'],
      {cwd:root,env:launcherEnv(new URL(first.origin).port),windowsHide:true,encoding:'utf8',timeout:8000});
    assert.equal(preflight.status,0,preflight.stderr);
    const report=JSON.parse(preflight.stdout);
    assert.deepEqual(report.database,{file,exists:true,schema:'current'});
    assert.equal(report.wouldProvisionTestAccounts,false);assert.equal(report.listenerStarted,false);
    // Local account operations work through a second process while the
    // launcher is running. Recovery must not destroy the match or hands.
    assert.deepEqual(maintained('account-list',file),{operation:'account-list',handles:['alice','bob']});
    const carol=maintained('account-create',file,'carol');
    assert.match(carol.password,/^[A-Za-z0-9_-]{32}$/);
    const duplicate=maintain('account-create',file,'carol');
    assert.notEqual(duplicate.status,0);assert.match(duplicate.stderr,/ACCOUNT_ALREADY_EXISTS/);
    assert.equal(duplicate.stdout,'');
    const c=await login(first.origin,'carol',carol.password);
    assert.equal((await request(first.origin,'GET',`/api/matches/${id}`,{cookie:c})).status,404);
    assert.deepEqual(maintained('account-revoke',file,'carol'),{operation:'account-revoke',handle:'carol',revokedSessions:1});
    assert.equal((await request(first.origin,'GET','/api/session',{cookie:c})).status,401);
    const changed=maintained('account-reset',file,'bob');
    assert.equal(changed.revokedSessions,1);assert.notEqual(changed.password,first.passwords.bob);
    assert.equal((await request(first.origin,'GET',`/api/matches/${id}`,{cookie:b})).status,401);
    assert.equal((await request(first.origin,'POST','/api/session',{body:{handle:'bob',password:first.passwords.bob}})).status,401);
    b=await login(first.origin,'bob',changed.password);
    const recovered=await request(first.origin,'GET',`/api/matches/${id}`,{cookie:b});
    assert.equal(recovered.status,200);assert.equal(recovered.body.state.you,'B');
    assert.equal(recovered.body.state.revision,1);
    assert.deepEqual(recovered.body.state.yourHand,['PRIVATE_B_1','PRIVATE_B_2','PRIVATE_B_3']);
    assert.equal((await request(first.origin,'GET',`/api/matches/${id}`,{cookie:a})).status,200);
    // On POSIX a real signal invokes the launcher's graceful shutdown handler.
    // Windows child.kill() terminates the child instead of delivering SIGTERM,
    // so its existing persistence/reopen coverage remains, without claiming
    // that it verifies the signal handler.
    if(process.platform!=='win32'){
      const controller=new AbortController();
      try{
        const stream=await fetch(first.origin+`/api/matches/${id}/updates`,{
          headers:{cookie:a},signal:controller.signal
        });
        assert.equal(stream.status,200);
        assert.match(stream.headers.get('content-type'),/text\/event-stream/);
        const reader=stream.body.getReader();
        assert.equal((await reader.read()).done,false);
        await stopLab(first.child);
        assert.equal(first.child.exitCode,0);
        assert.equal(first.child.signalCode,null);
        // Keep the stream open until the child has actually exited.
      }finally{controller.abort();}
    }else await stopLab(first.child);
    first = null;
    second = await startLab(file, await unusedPort());
    assert.deepEqual(second.passwords, {}); // credentials shown only during initial provisioning
    const restored = await request(second.origin, 'GET', `/api/matches/${id}`, {cookie: b});
    assert.equal(restored.status, 200);
    assert.equal(restored.body.state.revision, 1);
    assert.equal(restored.body.state.turn, 'B');
    assert.deepEqual(restored.body.state.yourHand, ['PRIVATE_B_1','PRIVATE_B_2','PRIVATE_B_3']);
    assert.equal(JSON.stringify(restored.body).includes('PRIVATE_A_'), false);
    const events = await request(second.origin, 'GET', `/api/matches/${id}/events`, {cookie: a});
    assert.equal(events.status, 200);
    assert.equal(events.body.events.length, 1);
  } finally {
    if (first?.child) await stopLab(first.child);
    if (second?.child) await stopLab(second.child);
    await rm(dir, {recursive: true, force: true});
  }
});

test('launcher: puerto ocupado no crea una base sin credenciales recuperables', {timeout: 10000}, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccw-launcher-port-'));
  const file = join(dir, 'should-not-exist.sqlite');
  const blocker = createServer();
  blocker.listen(0, '127.0.0.1');
  await once(blocker, 'listening');
  const port = blocker.address().port;
  try {
    const result = spawnSync(process.execPath, [launcher, file], {
      cwd: root, env: launcherEnv(port),
      windowsHide: true, encoding: 'utf8', timeout: 8000
    });
    assert.notEqual(result.status, 0);
    assert.equal(existsSync(file), false);
    assert.equal(result.stdout.includes('Cuenta de prueba'), false);
  } finally {
    await new Promise(resolve => blocker.close(resolve));
    await rm(dir, {recursive: true, force: true});
  }
});

test('launcher: el modo RC1 rechaza un lote básico ausente o incompleto antes de SQLite', {timeout: 20000}, async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ccw-launcher-base15-'));
  const file=join(dir,'must-not-exist.sqlite');
  try{
    for(const [scenarioDir,error] of [['',/INVALID_SCENARIO_DIRECTORY|SCENARIO_BASE_15_DIRECTORY_REQUIRED/],[dir,/SCENARIO_BASE_15_MISMATCH/]]){
      const env={...launcherEnv(await unusedPort()),
        CCW_ANCIENTS_BROWSER_LAB:'1',CCW_ANCIENTS_EXPECT_BASE_15:'1'};
      delete env.CCW_ANCIENTS_SCENARIO_DIR;
      if(scenarioDir)env.CCW_ANCIENTS_SCENARIO_DIR=scenarioDir;
      const result=spawnSync(process.execPath,[launcher,file],{
        cwd:root,env,windowsHide:true,encoding:'utf8',timeout:8000
      });
      assert.equal(result.error,undefined);
      assert.notEqual(result.status,0);
      assert.match(result.stderr,error);
      assert.equal(existsSync(file),false);
      assert.equal(result.stdout.includes('Cuenta de prueba'),false);
    }
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('launcher CLI: help and read-only preflight use explicit options without provisioning', {timeout:20000}, async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ccw-launcher-cli-'));
  const file=join(dir,'no-create.sqlite'),env=launcherEnv(1);
  const run=(...args)=>spawnSync(process.execPath,[launcher,...args],
    {cwd:root,env,windowsHide:true,encoding:'utf8',timeout:8000});
  try{
    const help=run('--help');assert.equal(help.status,0,help.stderr);assert.match(help.stdout,/--candidate/);
    const port=await unusedPort(),scenarioDir=join(root,'scenarios','examples');
    const result=run('--check','--scenarios',scenarioDir,'--db',file,'--port',String(port));
    assert.equal(result.status,0,result.stderr);
    const report=JSON.parse(result.stdout);
    assert.equal(report.mode,'ancients');assert.equal(report.origin,`http://127.0.0.1:${port}`);
    assert.deepEqual(report.database,{file,exists:false,schema:'new'});
    assert.ok(report.scenarioCount>0);assert.equal(report.listenerStarted,false);assert.equal(report.wouldProvisionTestAccounts,true);
    assert.equal(result.stdout.includes('Cuenta de prueba'),false);assert.equal(existsSync(file),false);
    for(const args of [
      ['--candidate','--check','--scenarios',scenarioDir],
      ['--candidate','--check'],
      ['--ancients','--candidate'],
      ['--check','--db'],['--check','--unknown'],
      ['--check','--db',file,'--db',file]
    ]){
      const invalid=run('--port',String(port),...args);
      assert.notEqual(invalid.status,0,invalid.stderr);assert.equal(invalid.stdout,'');
      assert.equal(existsSync(file),false);
    }
    const blocked=run('--candidate','--scenarios',scenarioDir,'--db',file,'--port',String(port));
    assert.notEqual(blocked.status,0);assert.match(blocked.stderr,/SCENARIO_BASE_15_MISMATCH/);
    assert.equal(existsSync(file),false);
  }finally{await rm(dir,{recursive:true,force:true});}
});
