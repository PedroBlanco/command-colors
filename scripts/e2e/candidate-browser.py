"""Drive one privately supplied Ancients scenario using only browser controls."""
import argparse
import collections
import json
import re
import socket
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]


def ready(page, name):
    item = page.locator('#' + name)
    return item.is_visible() and item.is_enabled()


def select(page, name, *, last=False):
    item = page.locator('#' + name)
    opts = item.locator('option:not(:disabled)').evaluate_all('xs => xs.map(x => x.value)')
    if opts:
        item.select_option(opts[-1 if last else 0])


def open_details(page, element):
    for detail in reversed(page.locator('#'+element).locator('xpath=ancestor::details').all()):
        if not detail.evaluate('e => e.open'):
            detail.locator(':scope > summary').click()


def cube(col, row):
    x = col - row//2
    return (x,-x-row,row)


def distance(a,b):
    return max(abs(x-y) for x,y in zip(cube(*a),cube(*b)))


def ordered_movement(page, state, rejected):
    board = state['board']
    stationary = set(state['movedUnitIds']) | set(state['unitsLockedByLeader'])
    occupied = {(u['col'],u['row']) for u in board + state['leaders']}
    enemies = [(u['col'],u['row']) for u in board if u['side'] != state['you']]
    if not enemies:
        return False

    def range_to_enemy(cell):
        return min(distance(cell,e) for e in enemies)

    units = [u for u in board if u['id'] in state['orderedUnitIds'] and u['id'] not in stationary]
    for unit in sorted(units,key=lambda u: range_to_enemy((u['col'],u['row']))):
        start = unit['col'],unit['row']
        old = range_to_enemy(start)
        if old <= 1:
            continue
        def hexagon(cell):
            return page.locator(f'#ancients-board g[data-col="{cell[0]}"][data-row="{cell[1]}"]')
        hexagon(start).press('Enter')
        candidates = page.locator('#ancients-board g[data-col][data-row]').evaluate_all(
            'xs => xs.map(x => [Number(x.dataset.col), Number(x.dataset.row)])'
        )
        for target in sorted(map(tuple,candidates),key=lambda p:(range_to_enemy(p),abs(p[0]-6),p)):
            if distance(start,target)!=1 or target in occupied or range_to_enemy(target)>=old or (unit['id'],target) in rejected:
                continue
            hexagon(target).press('Enter')
            if ready(page,'ancients-move'):
                return (unit['id'],target)
            hexagon(start).press('Enter')
    return False


def order_cap(choice, attempts):
    cap = choice.get('maximumOrders',1)
    if choice.get('connected') or choice.get('fallback') or choice.get('family')=='LEADERSHIP':
        cap = min(cap,1)
    # Distinct bounded fallback for a rejected aggregate order.
    return cap if not attempts else (1 if attempts == 1 and cap > 1 else 0)


def history(page, revision):
    panel = page.locator('#ancients-history')
    if not panel.evaluate('e => e.open'):
        panel.locator(':scope > summary').click()
    summary = page.locator('#ancients-history-summary')
    items = page.locator('#ancients-history-items > li')
    latest = summary.inner_text()
    expect(items.first.locator('strong')).to_have_text(re.compile('^#'+str(revision)+' · '))
    if ready(page,'history-older'):
        page.locator('#history-older').click()
        expect(summary).not_to_have_text(latest)
        older = summary.inner_text()
        assert older.endswith(' de '+str(revision)+'.')
        page.locator('#history-latest').click()
        expect(summary).to_have_text(latest)
    return items.all_text_contents()


def pick_action(pages, states, rejected, order_attempts):
    for side,page in pages.items():
        s=states[side]
        if ready(page,'ancients-accept-dice-mode'):
            return side,'ancients-accept-dice-mode',None
        for button, option, last in (
            ('ancients-roll-leader',None,False),
            ('ancients-evade-rampage','ancients-rampage-evasion',False),
            ('ancients-choose-rampage-target','ancients-rampage-choice',False),
            ('ancients-roll-rampage','ancients-rampage-choice',False),
            ('ancients-elephant-red-ignore',None,False),
            ('ancients-confirm-morale','ancients-morale-choice',True),
            ('ancients-confirm-retreat','ancients-retreat-choice',False),
            ('ancients-evade-leader','ancients-evasion-choice',False),
            ('ancients-confirm-unit-evade','ancients-unit-evade-choice',False),
            ('ancients-accept-battle-back',None,False),
            ('ancients-decline-battle-back',None,False),
            ('ancients-confirm-momentum','ancients-momentum-choice',False),
            ('ancients-decline-bonus-close',None,False),
            ('ancients-roll-digital',None,False),
            ('ancients-finalize-ranged',None,False),
        ):
            if ready(page,button):
                if option:
                    select(page,option,last=last)
                return side,button,None
        if s['turn'] != side:
            continue
        if ready(page,'ancients-play'):
            opts = page.locator('#ancients-card option:not(:disabled)').evaluate_all(
                'xs => xs.filter(x=>x.value).map(x=>[x.value,x.textContent])')
            for val,_ in sorted(opts,key=lambda x: not bool(re.search(r'^Orden',x[1]))):
                page.locator('#ancients-card').select_option(val)
                if ready(page,'ancients-play'):
                    return side,'ancients-play',None
        if s['phase']=='ASSIGN_ORDERS':
            if ready(page,'ancients-rally-suggest'):
                page.locator('#ancients-rally-suggest').click()
            elif not s.get('selectionCard',{}).get('rallyOptions'):
                opts=page.locator('#ancients-units option:not(:disabled)').evaluate_all('xs=>xs.map(x=>x.value)')
                choice=s.get('selectionCard') or {}
                board=s['board']
                opponents=[(u['col'],u['row']) for u in board if u['side']!=side]
                ranked=sorted((u for u in board if u['id'] in opts),
                    key=lambda u:min((distance((u['col'],u['row']),q) for q in opponents),default=0))
                cap=order_cap(choice,order_attempts)
                if opts and page.locator('#ancients-units').is_enabled():
                    page.locator('#ancients-units').select_option([u['id'] for u in ranked[:cap]])
            if ready(page,'ancients-order'):
                return side,'ancients-order',None
        if ready(page,'ancients-finish-movement'):
            move=ordered_movement(page,s,rejected)
            return side,('ancients-move' if move else 'ancients-finish-movement'),move
        if ready(page,'ancients-prepare-ranged'):
            choices=s.get('combatLab',{}).get('candidates',[])
            if choices:
                best=max(range(len(choices)),key=lambda i: choices[i]['diceCount'])
                page.locator('#ancients-ranged-choice').select_option(str(best))
            return side,'ancients-prepare-ranged',None
        if ready(page,'ancients-end'):
            return side,'ancients-end',None
    return None


def start_server(directory, database, port):
    return subprocess.Popen(
        ['node',str(ROOT/'scripts/browser-lab.mjs'),'--candidate','--scenarios',directory,
         '--db',database,'--port',str(port)],text=True,stdout=subprocess.PIPE)


def await_server(server):
    passwords={}
    for line in server.stdout:
        if m:=re.match(r'Cuenta de prueba (alice|bob): ([^ ]+)$',line.strip()):
            passwords[m[1]]=m[2]
        if line.startswith('Laboratorio del navegador:'):
            return passwords
    raise AssertionError('candidate server did not start')


def maintenance(*args):
    return json.loads(subprocess.run(
        ['node',str(ROOT/'scripts/sqlite-maintenance.mjs'),*args],check=True,
        text=True,capture_output=True).stdout)


def assert_final(pages, revision, winner):
    for side,page in pages.items():
        expect(page.locator('#ancients-final-title')).to_contain_text(
            re.compile('victoria' if side==winner else 'derrota',re.I),timeout=18000)
    public = history(pages['A'],revision)
    assert public == history(pages['B'],revision)
    return public


def inspect(page, match):
    return page.evaluate(
        "id => fetch('/api/matches/'+id+'/ancients-lab', {cache:'no-store'}).then(r => {if(!r.ok)throw Error('state '+r.status); return r.json()}).then(x=>x.state)",
        match)


def verify_nonmember(browser, origin, database, match):
    credentials=maintenance('account-create',database,'observer')
    context=browser.new_context()
    try:
        page=context.new_page()
        page.goto(origin)
        page.locator('#handle').fill('observer')
        page.locator('#password').fill(credentials['password'])
        page.locator('#login-form button').click()
        expect(page.locator('#current')).to_have_text('Conectado: observer')
        open_details(page,'refresh')
        page.locator('#match-id').fill(match)
        with page.expect_response(lambda r:r.url.endswith('/api/matches/'+match)) as read:
            page.locator('#refresh').click()
        assert read.value.status in (403,404), 'nonparticipant read did not fail closed'
        expect(page.locator('#ancients-controls')).not_to_be_visible()
        assert not page.locator('#ancients-hand button').count()
    finally:
        context.close()


def main(args):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
        db, backup, restored=(tmp+'/'+name+'.sqlite' for name in ('candidate','backup','restored'))
        origin=f'http://127.0.0.1:{port}'
        server=start_server(args.directory,db,port)
        try:
            passwords=await_server(server)
            assert len(passwords)==2,'fresh fixture did not create its two accounts'
            browser=pw.chromium.launch(executable_path=args.chromium,headless=True)
            pages={
                'A':browser.new_context(viewport={'width':1366,'height':768}).new_page(),
                'B':browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,device_scale_factor=2).new_page(),
            }
            for (side,page),who in zip(pages.items(),('alice','bob')):
                page.goto(f'http://127.0.0.1:{port}')
                page.locator('#handle').fill(who)
                page.locator('#password').fill(passwords[who])
                page.locator('#login-form button').click()
                expect(page.locator('#current')).to_have_text('Conectado: '+who)
            a,b=pages.values()
            open_details(a,'create')
            a.locator('#create').click()
            open_details(a,'invite')
            a.locator('#invitee').fill('bob')
            a.locator('#invite').click()
            expect(a.locator('#invite-token')).not_to_have_text('—')
            open_details(b,'accept')
            b.locator('#received').fill(a.locator('#invite-token').inner_text())
            b.locator('#accept').click()
            open_details(a,'ancients-start')
            expect(a.locator('#ancients-start')).to_be_enabled(timeout=18000)
            a.locator('#ancients-scenario').select_option(args.scenario)
            a.locator('#ancients-start').click()
            for page in pages.values():
                expect(page.locator('#ancients-controls')).to_be_visible(timeout=18000)
            match=a.locator('#match-id').input_value()
            stats=collections.Counter()
            rejected=set()
            order_attempts=0
            for _ in range(args.limit):
                states={side:inspect(page,match) for side,page in pages.items()}
                s=states['A']
                assert s['revision']==states['B']['revision']
                if args.opening and stats['ancients-end']>=2 and stats['ancients-finalize-ranged']>=1:
                    print('OPENING',s['revision'],json.dumps(stats),flush=True)
                    return
                if s.get('diceLab',{}).get('victory',{}).get('winner'):
                    winner=s['diceLab']['victory']['winner']
                    print('FINISHED',s['revision'],winner,flush=True)
                    public=assert_final(pages,s['revision'],winner)
                    if args.restore:
                        maintenance('backup',db,backup)
                        server.terminate()
                        server.wait(timeout=10)
                        for page in pages.values():
                            expect(page.locator('#connection')).to_contain_text('Reconectando')
                        maintenance('restore',backup,restored)
                        server=start_server(args.directory,restored,port)
                        assert not await_server(server),'restored fixture unexpectedly reprovisioned accounts'
                        for page in pages.values():
                            expect(page.locator('#connection')).to_have_text(
                                'Avisos de partida conectados',timeout=20000)
                        for side,page in pages.items():
                            recovered=inspect(page,match)
                            assert recovered==states[side], 'restored projection differs'
                        assert assert_final(pages,s['revision'],winner)==public
                        verify_nonmember(browser,origin,restored,match)
                        print('RESTORED',s['revision'],flush=True)
                    print('COMPLETE',s['revision'],json.dumps(stats),flush=True)
                    return
                mine={c['instanceId'] for c in s['yourHand']}
                theirs={c['instanceId'] for c in states['B']['yourHand']}
                assert not mine & theirs
                for role,own,other in [('A',mine,theirs),('B',theirs,mine)]:
                    ids=set(pages[role].locator('#ancients-hand button').evaluate_all('xs => xs.map(x=>x.value)'))
                    assert ids==own and not ids & other, 'rendered cards differ from private projection'
                if s['diceModeAgreement']['mode']!='DIGITAL' and not stats['ancients-propose-dice-mode']:
                    side,button,move='A','ancients-propose-dice-mode',None
                else:
                    action=pick_action(pages,states,rejected,order_attempts)
                    if not action:
                        for side,view in states.items():
                            dice=view.get('diceLab',{})
                            allowed=[k for k,v in dice.items() if k.startswith('can') and v]
                            pending=[k for k,v in dice.items() if ('Pending' in k or k=='blocker') and v]
                            print(side,view['phaseActions'],view['combatActions'],allowed,pending,dice.get('blocker'), flush=True)
                        raise AssertionError(f'No policy action for revision {s["revision"]}: {s["phase"]}/{s["cardInPlay"]}')
                    side,button,move=action
                page=pages[side]
                with page.expect_response(lambda r:r.url.endswith('/ancients-lab/commands') and r.request.method=='POST') as command:
                    page.locator('#'+button).click()
                result=command.value
                if not result.ok:
                    if move and result.status in (409,422):
                        rejected.add(move)
                        continue
                    choice=states[side].get('selectionCard') or {}
                    if (button=='ancients-order' and result.status==409 and
                        result.json().get('code')=='ORDERS_NOT_ELIGIBLE' and
                        not choice.get('allRequired') and not choice.get('rallyOptions')):
                        submitted=len(result.request.post_data_json.get('unitIds',[]))
                        if submitted and order_attempts<2:
                            for p in pages.values():
                                assert p.locator('#state').evaluate('e=>JSON.parse(e.textContent).revision')==s['revision']
                            order_attempts=1 if submitted>1 else 2
                            stats['order-fallback']+=1
                            print('ORDER_FALLBACK',s['revision'],choice.get('family'),submitted,flush=True)
                            continue
                    raise AssertionError(f'{button} rejected at revision {s["revision"]}: {result.status} {result.json().get("code")}')
                revision=result.json()['revision']
                assert revision==s['revision']+1, 'accepted command did not advance one revision'
                for p in pages.values():
                    p.wait_for_function(
                        "n => JSON.parse(document.querySelector('#state').textContent).revision === n",
                        arg=revision,timeout=18000)
                stats[button]+=1
                rejected.clear()
                order_attempts=0
                if revision%20==0:
                    print('PROGRESS',revision,s['diceLab'].get('victory',{}).get('banners'),json.dumps(stats),flush=True)
            raise AssertionError(f'Action limit reached; no winner: {dict(stats)}')
        finally:
            server.terminate()
            server.wait(timeout=10)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory')
    parser.add_argument('scenario')
    parser.add_argument('--chromium')
    parser.add_argument('--limit',type=int,default=800)
    parser.add_argument('--opening',action='store_true',help='stop after two turns and at least one resolved combat')
    parser.add_argument('--restore',action='store_true',help='restore a completed game into a different SQLite file')
    options=parser.parse_args()
    if options.restore and options.opening:
        parser.error('--restore requires a complete game')
    main(options)
