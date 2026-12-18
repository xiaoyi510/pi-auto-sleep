#!/usr/bin/env python3
"""Offline real Pi smoke test, private HOME and PTY. Never send a model prompt."""
import fcntl, os, pathlib, pty, re, select, shutil, signal, struct, subprocess, sys, tempfile, termios, time

root = pathlib.Path(__file__).resolve().parents[1]
pi = shutil.which('pi')
ansi = re.compile(rb'\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\))')

def expect(text, timeout=9, title=None):
    end = time.monotonic() + timeout
    data = b''
    while time.monotonic() < end:
        if select.select([fd], [], [], 0.1)[0]:
            try:
                chunk = os.read(fd, 65536)
            except OSError:
                break
            if not chunk:
                break
            data += chunk
            if text.encode() in ansi.sub(b'', data):
                if title:
                    titles = re.findall(rb'\x1b\]0;([^\x07]*)\x07', data)
                    assert any(title.encode() == item for item in titles), (title, titles)
                return
    for line in subprocess.check_output(['ps','-axo','pid=,ppid=,pgid=,tpgid=,stat=,comm='],text=True).splitlines():
        if str(pid) in line.split()[:2]: print(line,flush=True)
    if '--auto' in sys.argv and snap.exists():
        print('last report',status(),flush=True)
    raise AssertionError((text, re.sub(rb' +', b' ', ansi.sub(b'', data))[-2300:].decode(errors='replace')))

import json

def status():
    rows=json.loads(subprocess.check_output([shutil.which('node'),str(root/'list.mjs'),'--json'],env=env))
    return next(row for row in rows if row['pid']==pid)

def send(data):
    os.write(fd, data.encode())

def rss():
    return int(subprocess.check_output(['ps','-p',str(pid),'-o','rss='])) // 1024

with tempfile.TemporaryDirectory(prefix='pi-sleep-') as home:
    agent = pathlib.Path(home) / '.pi/agent'
    (agent / 'extensions').mkdir(parents=True)
    if '--upgrade' in sys.argv:
        private = agent / 'extensions/pi-auto-sleep'
        private.mkdir()
        for item in root.iterdir():
            if item.is_file() and not item.name.startswith('.'):
                shutil.copyfile(item, private / item.name)
    elif '--package' in sys.argv:
        package=pathlib.Path(sys.argv[sys.argv.index('--package')+1]).resolve(strict=True)
        assert json.loads((package/'package.json').read_text())['name']=='pi-auto-sleep'
    else:
        (agent / 'extensions/pi-auto-sleep').symlink_to(root)
    if '--checker' in sys.argv:
        exe='npm/node_modules/recheck-macos-arm64/recheck'
        target=agent/exe
        target.parent.mkdir(parents=True)
        shutil.copy2(pathlib.Path.home()/'.pi/agent'/exe,target)
    if '--guards' in sys.argv or '--checker' in sys.argv:
        (agent / 'extensions/probe.js').symlink_to(root/'test/probe.js')
    if '--ui' in sys.argv:
        for package in ('pi-powerline-footer','pi-polish'):
            (agent / 'extensions' / package).symlink_to(pathlib.Path.home()/'.pi/agent/npm/node_modules'/package)
    if '--regular' in sys.argv:
        shutil.copyfile(root/'test/regular.json', agent/'settings.json')
    session = pathlib.Path(home).resolve() / 'test session.jsonl'
    if '--package' in sys.argv:
        session = agent.resolve() / 'sessions/---/2026-01-01T00-00-00-000Z_019ab154-b265-7142-a63f-8816f190f88c.jsonl'
        session.parent.mkdir(parents=True)
    shutil.copyfile(root/'test/session.jsonl',session)
    env = dict(HOME=str(pathlib.Path(home).resolve()),PATH=os.environ['PATH'],TERM='xterm-256color',LANG='en_US.UTF-8',PI_OFFLINE='1',PI_CODING_AGENT_DIR=str(agent.resolve()))
    if '--package' in sys.argv:
        subprocess.run([pi,'install',str(package)],cwd=home,env=env,check=True,timeout=15)
    pid, fd = pty.fork()
    if pid == 0:
        os.chdir('/')
        fcntl.ioctl(0,termios.TIOCSWINSZ,struct.pack('HHHH',48,156,0,0))
        os.execve(pi,[pi,'--offline','--no-mcp','--no-approve','--no-context-files','--session',str(session)],env)
    try:
        expect('SLEEP_RESPONSE_OK')
        time.sleep(0.6)
        send('/session\r')
        expect('019ab154-b265-7142-a63f-8816f190f88c')
        send('/sleep status\r')
        expect('休眠状态')
        first=status()
        assert first['idleMinutes']==0 and '等待失焦' in first['state'],first
        snap=next((agent/'auto-sleep/live').glob('*.json'))
        stamp=json.loads(snap.read_text())['last']
        send('/sleep list\r')
        expect('PID')
        assert json.loads(snap.read_text())['last']==stamp,'query reset idle time'
        send('/reload\r')
        expect('Reloaded keybindings')
        for _ in range(40):
            if snap.exists(): break
            if select.select([fd],[],[],0.1)[0]: os.read(fd,65536)
        assert snap.exists(),'no automatic snapshot after reload'
        assert json.loads(snap.read_text())['last']==stamp,(stamp,json.loads(snap.read_text()))
        send('/sleep off\r')
        expect('当前会话已常驻')
        send('/sleep 1\r')
        expect('闲置 1 分钟')
        if '--guards' in sys.argv:
            for command,reply in [('start','有子进程'),('hold','后台任务状态未解除')]:
                send('/probe '+command+'\r')
                expect('probe-'+command)
                send('/sleep\r')
                expect(reply)
                end='stop' if command=='start' else 'release'
                send('/probe '+end+'\r')
                expect('probe-'+end)
        if '--checker' in sys.argv:
            send('/probe checker\r')
            expect('probe-checker')
            time.sleep(0.5)
            helper=int(subprocess.check_output(['pgrep','-P',str(pid),'-x','recheck']))
        send('/name 内存排查\r')
        expect('内存排查')
        sleep_title = '💤 Pi 已进入休眠 · 内存排查'
        before = rss()
        if '--upgrade' in sys.argv:
            script = private/'wake.sh'
            assert not script.samefile(root/'wake.sh')
            shutil.copyfile(root/'test/regular.json',script)
            send('/sleep\r')
            expect('唤醒脚本不完整，保留会话')
            assert rss() > 25
            shutil.copyfile(root/'wake.sh',script)
        if '--auto' in sys.argv:
            send('draft')
            time.sleep(0.3)
            send('\x1b[O')
            for _ in range(4):
                time.sleep(16)
                print('draft',status(),flush=True)
            assert rss() > 25, 'lost draft'
            send('\x1b[I\x15')
            time.sleep(0.4)
            send('\x1b[O')
            expect('已进入休眠', 70, title=sleep_title)
        else:
            send('/sleep\r')
            expect('已进入休眠', title=sleep_title)
        sleeping = rss()
        assert sleeping < 20 and sleeping < before / 2
        assert status()['state']=='已休眠',status()
        if '--checker' in sys.argv:
            time.sleep(0.4)
            assert subprocess.call(['ps','-p',str(helper)],stdout=subprocess.DEVNULL)!=0,'orphaned recheck'
        if '--upgrade' in sys.argv:
            # Replace only the private copy while an actual Pi is sleeping. No file
            # descriptor should still point into the old script at this point.
            if sys.platform == 'darwin':
                open_files = subprocess.check_output(['lsof','-nP','-a','-p',str(pid),'-Fn'],text=True)
                assert 'n'+str(script.resolve()) not in open_files, 'waiter still has the script open'
            shutil.copyfile(root/'test/legacy-waiter.sh',script)
        if '--changed' in sys.argv:
            session.unlink()
            send('\r')
            expect('已停止自动恢复')
            assert not session.exists()
            print('PASS missing file, no replacement session')
            sys.exit(0)
        send('\x1b[200~pasted\r\x1b[201~')
        send('\x1b[O')
        time.sleep(0.3)
        assert rss() < 20
        send('\x1b[I')
        expect('SLEEP_RESPONSE_OK', title='内存排查')
        time.sleep(0.6)
        if '--upgrade' in sys.argv:
            shutil.copyfile(root/'wake.sh',script)
            print('PASS wake after in-place script update',flush=True)
        print('pid',pid,'RSS MiB',before,'->',sleeping,'->',rss(),flush=True)
        send('/sleep status\r')
        expect('闲置 1 分钟')
        if '--ui' in sys.argv: time.sleep(0.5)
        send('/sleep\r')
        expect('已进入休眠', title=sleep_title)
        send('\r')
        expect('SLEEP_RESPONSE_OK', title='内存排查')
        assert '💤' not in session.read_text()
        time.sleep(0.6)
        send('/sleep reset\r')
        expect('当前会话已恢复全局设置')
        send('/sleep status\r')
        expect('闲置 30 分钟')
        send('/quit\r')
        expect('To resume this session')
        for _ in range(60):
            child, status = os.waitpid(pid, os.WNOHANG)
            if child:
                pid = None
                assert status == 0, status
                break
            time.sleep(0.1)
        assert pid is None, 'normal quit should exit'
        print('PASS history, settings, focus, Enter, PID, cleanup')
    finally:
        os.close(fd)
        if pid:
            try: os.kill(pid, signal.SIGKILL)
            except ProcessLookupError: pass
            os.waitpid(pid,0)
