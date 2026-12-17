"""Private TLS smoke test. Requires OpenSSL, Chromium and the authorized catalog."""
import argparse
import base64
import hashlib
import json
import socket
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT=Path(__file__).resolve().parents[2]


def run(*args, **kwargs):
    return subprocess.run(args,cwd=ROOT,check=True,capture_output=True,**kwargs).stdout


def expand(page, section):
    details=page.locator('#'+section)
    if not details.evaluate('e=>e.open'):
        details.locator(':scope > summary').click()


def main(args):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
        db,key,cert=(tmp+'/'+name for name in ['fixture.sqlite','key.pem','cert.pem'])
        run('openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1',
            '-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1',
            '-keyout',key,'-out',cert)
        pub=run('openssl','x509','-in',cert,'-pubkey','-noout')
        spki=base64.b64encode(hashlib.sha256(run('openssl','pkey','-pubin','-outform','DER',input=pub)).digest()).decode()
        # Explicit test fixture only, outside the pilot launcher.
        run('node','--input-type=module','-e',
            "import {openSqliteComposition as open} from './packages/sqlite-store/sqlite.mjs'; open({file:process.argv[1]}).close()",db)
        accounts={}
        for handle in ['alice','bob','observer']:
            record=json.loads(run('node','scripts/sqlite-maintenance.mjs','account-create',db,handle))
            accounts[handle]=record['password']
        origin=f'https://127.0.0.1:{port}'
        server=subprocess.Popen(
            ['node',str(ROOT/'scripts/ancients-pilot-local.mjs'),db,args.directory,cert,key,str(port)],
            stdout=subprocess.PIPE,text=True)
        try:
            assert server.stdout.readline().strip()=='Piloto local HTTPS: '+origin
            browser=pw.chromium.launch(executable_path=args.chromium,
                args=['--ignore-certificate-errors-spki-list='+spki])
            pages={}
            for handle,(width,mobile) in zip(accounts,[(1366,False),(390,True),(1024,False)]):
                context=browser.new_context(viewport={'width':width,'height':768},has_touch=mobile,is_mobile=mobile)
                page=pages[handle]=context.new_page()
                page.goto(origin)
                page.locator('#handle').fill(handle)
                page.locator('#password').fill(accounts[handle])
                page.locator('#login-form button').click()
                expect(page.locator('#current')).to_have_text('Conectado: '+handle)
                cookies=context.cookies()
                assert len(cookies)==1
                cookie=cookies[0]
                assert (cookie['name'],cookie['secure'],cookie['httpOnly'],cookie['sameSite'],cookie['path'])==(
                    '__Host-ccw_session',True,True,'Strict','/')
            a,b,c=pages.values()
            expand(a,'match-details')
            a.locator('#create').click()
            expand(a,'invite-details')
            a.locator('#invitee').fill('bob')
            a.locator('#invite').click()
            expect(a.locator('#invite-token')).not_to_have_text('—')
            expand(b,'invite-details')
            b.locator('#received').fill(a.locator('#invite-token').inner_text())
            b.locator('#accept').click()
            expect(a.locator('#ancients-details')).to_be_visible(timeout=18000)
            expand(a,'ancients-details')
            expect(a.locator('#ancients-start')).to_be_enabled(timeout=18000)
            opts=a.locator('#ancients-scenario option').evaluate_all('xs=>xs.map(x=>x.value)')
            assert len(opts)==15 and 'demo-v1' not in opts
            a.locator('#ancients-scenario').select_option(args.scenario)
            a.locator('#ancients-start').click()
            for page in [a,b]:
                expect(page.locator('#ancients-controls')).to_be_visible(timeout=18000)
            hands=[set(p.locator('#ancients-hand button').evaluate_all('xs=>xs.map(x=>x.value)')) for p in (a,b)]
            assert all(hands) and not hands[0]&hands[1]
            actor=next(p for p in (a,b) if p.locator('#ancients-play').is_visible())
            cards=actor.locator('#ancients-card option:not(:disabled)').evaluate_all(
                'xs=>xs.filter(x=>x.value).map(x=>x.value)')
            for card in cards:
                actor.locator('#ancients-card').select_option(card)
                if actor.locator('#ancients-play').is_enabled():
                    break
            actor.locator('#ancients-play').click()
            for page in [a,b]:
                expect(page.locator('#state')).to_contain_text('"revision": 1',timeout=18000)
            expand(c,'match-details')
            match=a.locator('#match-id').input_value()
            c.locator('#match-id').fill(match)
            with c.expect_response(lambda r:r.url.endswith('/api/matches/'+match)) as read:
                c.locator('#refresh').click()
            assert read.value.status in (403,404)
            expect(c.locator('#ancients-controls')).not_to_be_visible()
            assert not c.locator('#ancients-hand button').count()
            expand(b,'state-details')
            expect(b.locator('#connection')).to_have_text('Avisos de partida conectados')
            with b.expect_request_finished(lambda r:r.url.endswith('/ancients-lab/updates'),timeout=20000):
                revoked=json.loads(run('node','scripts/sqlite-maintenance.mjs','account-revoke',db,'bob'))
                assert revoked['revokedSessions']==1
            expand(b,'match-details')
            b.locator('#refresh').click()
            expect(b.locator('#current')).to_have_text('Sin sesión')
            expect(b.locator('#ancients-controls')).not_to_be_visible()
            assert not b.locator('#ancients-hand button').count()
            expect(a.locator('#ancients-controls')).to_be_visible()
            # One disposable fixture, ordinary unsuccessful sign-ins, no real accounts.
            results=a.evaluate('''async () => {
                const statuses=[];
                for(let i=0;i<13;i++) {
                    const r=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json','X-CCW-Request':'1'},
                        body:JSON.stringify({handle:'observer',password:'invalid-fixture'})});
                    statuses.push(r.status);
                }
                return statuses;
            }''')
            assert 401 in results and results[-1]==429
            browser.close()
            print('PASS: TLS, invitation, participant privacy, operator revocation and bounded sign-ins.')
        finally:
            server.terminate()
            server.wait(timeout=10)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory')
    parser.add_argument('scenario')
    parser.add_argument('--chromium')
    main(parser.parse_args())
