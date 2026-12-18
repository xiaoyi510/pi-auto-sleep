#!/usr/bin/env python3
"""Exercise Rex's real window labels with a private server, no UI and offline Pi."""
import json, os, pathlib, shlex, shutil, subprocess, tempfile, time

root = pathlib.Path(__file__).resolve().parents[1]
rex = pathlib.Path(shutil.which('rex'))
pi = shutil.which('pi')

def wait_for(fn):
    until=time.monotonic()+12
    while time.monotonic()<until:
        value=fn()
        if value: return value
        time.sleep(0.15)
    raise AssertionError('timeout in '+str(fn))

with tempfile.TemporaryDirectory(prefix='slp-') as tmp:
    home=pathlib.Path(tmp).resolve()
    private=home/'Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex'
    private.parent.mkdir(parents=True)
    private.symlink_to(rex)
    agent=home/'.pi/agent'
    (agent/'extensions').mkdir(parents=True)
    (agent/'extensions/pi-auto-sleep').symlink_to(root)
    session=home/'fixture.jsonl'
    shutil.copyfile(root/'test/session.jsonl',session)
    env=dict(HOME=str(home),PATH=os.environ['PATH'],TERM='xterm-256color',LANG='en_US.UTF-8',PI_OFFLINE='1',PI_CODING_AGENT_DIR=str(agent),SHELL='/bin/bash')
    env['REX_RUNTIME_DIR']=str(home)
    socket=(home/'server.sock').as_uri().replace('file:','unix:',1)
    def call(*args):
        return subprocess.check_output([rex,'-S',socket,'--autostart=false',*args],text=True,env=env,timeout=4)
    server=subprocess.Popen([rex,'server','run','--listen',socket,'--state-dir',str(home/'state'),'--config',str(home/'init.lua')],env=env,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        wait_for(lambda:(home/'server.sock').exists())
        assert json.loads(call('whoami','--json'))['pid']==server.pid
        # A shell allows a second, manual launch with a new PID in the same pane.
        sid=call('new','--cwd','/','--shell=none','sleep-test','--','/bin/zsh','-f','-i').strip()
        launch=shlex.join([pi,'--offline','--no-mcp','--no-approve','--no-context-files','--session',str(session)])+'\r'
        def window():return json.loads(call('session','inspect',sid,'--json'))['windows'][0]
        w=window(); original=w['label']; bid=w['focused_block_id']
        def block(*args):return call('block',args[0],'-s',sid,'-b',bid,*args[1:])
        def capture():return block('capture','--trim')
        def shell_ready():
            fg=json.loads(block('call','process')).get('foreground') or {}
            return fg.get('name')=='zsh' and capture().rstrip().endswith('%')
        wait_for(shell_ready)
        block('send',launch)
        wait_for(lambda:'SLEEP_RESPONSE_OK' in capture())
        time.sleep(0.7)
        block('send','/name 休眠测试\r')
        wait_for(lambda:'休眠测试' in block('call','title'))
        block('send','/sleep\r')
        wait_for(lambda:'已进入休眠' in capture())
        marker=home/'.local/state/pi-auto-sleep'/(bid[6:]+'.json')
        wait_for(lambda:window()['label']=='💤 Pi 已进入休眠 · 休眠测试')
        saved=marker.read_bytes()
        original_pid=json.loads(saved)['pid']
        block('send','\r')
        wait_for(lambda:'SLEEP_RESPONSE_OK' in capture() and '已进入休眠' not in capture())
        assert window()['label']==original,window()['label']
        assert '💤' not in session.read_text()
        assert not marker.exists()
        print('PASS restored',original,flush=True)
        # Reproduce the marker left behind by a legacy waiter that exited early.
        marker.write_bytes(saved)
        call('window','rename','-s',sid,w['window_id'],json.loads(saved)['label'])
        assert window()['label']==json.loads(saved)['label']
        block('send','/quit\r')
        wait_for(shell_ready)
        block('send',launch)
        def relaunched():
            fg=json.loads(block('call','process')).get('foreground') or {}
            return fg.get('argv0')=='pi' and fg['pid']!=original_pid and 'SLEEP_RESPONSE_OK' in capture()
        wait_for(relaunched)
        wait_for(lambda: window()['label']==original and not marker.exists())
        assert '💤' not in session.read_text()
        print('PASS manual restart in same pane clears stale label')
        block('send','/quit\r')
        wait_for(shell_ready)
        # A direct-launch pane closes on failure, so verify that both the pane
        # and the original PID survive a real focus-in sequence.
        direct=home/'direct.jsonl'
        shutil.copyfile(root/'test/session.jsonl',direct)
        sid=call('new','--cwd','/','--shell=none','direct-test','--',pi,'--offline','--no-mcp','--no-approve','--no-context-files','--session',str(direct)).strip()
        original=window()['label']
        bid=window()['focused_block_id']
        wait_for(lambda:'SLEEP_RESPONSE_OK' in capture())
        time.sleep(0.7)
        original_pid=json.loads(block('call','process'))['foreground']['pid']
        block('send','/sleep\r')
        wait_for(lambda: window()['label'].startswith('💤 Pi 已进入休眠 · '))
        block('send','\x1b[I')
        wait_for(lambda:'SLEEP_RESPONSE_OK' in capture() and '已进入休眠' not in capture())
        assert window()['focused_block_id']==bid and window()['label']==original
        fg=json.loads(block('call','process'))['foreground']
        assert fg['pid']==original_pid and fg['argv0']=='pi'
        print('PASS direct Rex pane, focus, history, PID and label')
    finally:
        server.terminate()
        server.wait(timeout=12)
