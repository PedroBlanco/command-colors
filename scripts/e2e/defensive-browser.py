import json
import os
import re
import secrets
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

here = Path(__file__).resolve().parent
maintenance = here.parent/'sqlite-maintenance.mjs'
password = secrets.token_urlsafe(27)


def run(file, port=0):
    p=subprocess.Popen(
        ['node', str(here/'defensive-server.mjs'), file, str(port)],
        env={**os.environ, 'CCW_FIXTURE_PASSWORD': password},
        stdout=subprocess.PIPE, text=True,
    )
    try:
        return p,json.loads(p.stdout.readline())
    except Exception:
        p.terminate()
        p.wait(timeout=10)
        raise

def open_match(page,match):
    if not page.locator('#match-details').evaluate('(e)=>e.open'):
        page.locator('#match-details > summary').click()
    page.locator('#match-id').fill(match)
    page.locator('#refresh').click()
    expect(page.locator('#ancients-controls')).to_be_visible(timeout=14000)

with tempfile.TemporaryDirectory() as d,sync_playwright() as pw:
    db=d+'/match.sqlite'
    p,info=run(db)
    try:
        origin,match=info['origin'],info['matchId']
        browser=pw.chromium.launch(executable_path=sys.argv[1] if len(sys.argv)>1 else None, headless=True)
        A=browser.new_context(viewport={'width':1366,'height':768}).new_page()
        B=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,device_scale_factor=2).new_page()
        for page,who in [(A,'alice'),(B,'bob')]:
            page.goto(origin)
            page.locator('#handle').fill(who)
            page.locator('#password').fill(password)
            page.locator('#login-form button').click()
            expect(page.locator('#current')).to_have_text('Conectado: '+who)
            open_match(page,match)
        assert 'Primer golpe' not in A.locator('#ancients-hand').inner_text()
        assert 'Primer golpe' in B.locator('#ancients-hand').inner_text()
        for page in [A,B]:
            expect(page.locator('#connection')).to_have_text('Avisos de partida conectados')
        A.locator('#ancients-card').select_option('fixture_card_0')
        A.locator('#ancients-play').click()
        A.locator('#ancients-units').select_option(['unitA'])
        A.locator('#ancients-order').click()
        A.locator('#ancients-finish-movement').click()
        A.locator('#ancients-prepare-ranged').click()
        expect(A.locator('#ancients-accept-battle-back')).to_be_disabled()
        expect(B.locator('#connection')).to_have_text('Avisos de partida conectados',timeout=20000)
        expect(B.locator('#ancients-accept-battle-back')).to_be_enabled(timeout=20000)
        expect(A.locator('#ancients-accept-battle-back')).to_be_disabled()
        expect(B.locator('#ancients-accept-battle-back')).to_have_text('Jugar Primer golpe')
        backup=d+'/backup.sqlite'
        restored=d+'/restored.sqlite'
        subprocess.run(['node',str(maintenance),'backup',db,backup],check=True,capture_output=True,text=True)
        p.terminate();p.wait(timeout=10)
        for page in [A,B]:
            expect(page.locator('#connection')).to_contain_text('Reconectando')
        subprocess.run(['node',str(maintenance),'restore',backup,restored],check=True,capture_output=True,text=True)
        p,_=run(restored,urlparse(origin).port)
        for page in [A,B]:
            expect(page.locator('#connection')).to_have_text('Avisos de partida conectados',timeout=20000)
        assert 'Primer golpe' not in A.locator('#ancients-hand').inner_text()
        assert 'Primer golpe' in B.locator('#ancients-hand').inner_text()
        expect(B.locator('#ancients-accept-battle-back')).to_be_enabled()
        B.locator('#ancients-accept-battle-back').click()
        expect(B.locator('#ancients-declare-physical')).to_be_enabled()
        for i in range(1,8):
            die=B.locator('#ancients-physical-die-'+str(i))
            if die.is_visible() and die.is_enabled(): die.select_option('LIGHT')
        B.locator('#ancients-declare-physical').click()
        expect(A.locator('#ancients-accept-physical')).to_be_enabled(timeout=18000)
        A.locator('#ancients-accept-physical').click()
        for page in [A,B]:
            expect(page.locator('#ancients-final')).to_be_visible(timeout=18000)
        expect(A.locator('#ancients-final-title')).to_contain_text(re.compile('derrota',re.I))
        expect(B.locator('#ancients-final-title')).to_contain_text(re.compile('victoria',re.I))
        browser.close()
        print('PASS: complete synthetic match, two Chromium sessions, First Strike, automatic reconnection after verified SQLite restore without reload, privacy and agreed victory.')
    finally:
        p.terminate();p.wait(timeout=10)
