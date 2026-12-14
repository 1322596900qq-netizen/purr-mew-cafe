import os, time
from PIL import Image
from selenium import webdriver
from selenium.webdriver.chrome.options import Options

OUT = '/tmp/qa986_out'
os.makedirs(OUT, exist_ok=True)

opts = Options()
opts.add_argument('--headless=new')
opts.add_argument('--no-sandbox')
opts.add_argument('--disable-dev-shm-usage')
opts.add_argument('--use-gl=angle')
opts.add_argument('--use-angle=swiftshader')
opts.add_argument('--enable-unsafe-swiftshader')
opts.add_argument('--window-size=390,844')
opts.set_capability('goog:loggingPrefs', {'browser': 'ALL'})

driver = webdriver.Chrome(options=opts)

def wait_ready(room_id=None, timeout=120):
    t0 = time.time()
    while time.time() - t0 < timeout:
        res = driver.execute_script("""
            const st = window._getHPAStats ? window._getHPAStats() : null;
            const ov = document.getElementById('loading-overlay');
            const hidden = !ov || ov.classList.contains('fade-out') || ov.style.display === 'none';
            const act = document.querySelector('[data-room].active');
            const rid = act ? act.getAttribute('data-room') : '';
            return { st, hidden, rid };
        """)
        if res and res['hidden'] and res['st'] and res['st'].get('walkableCells', 0) > 50:
            if room_id is None or res['rid'] == room_id:
                return res['st']
        time.sleep(0.4)
    raise RuntimeError(f"Timeout waiting for room {room_id}")

try:
    driver.get('file:///tmp/isolated_v90/index_standalone.html')
    st0 = wait_ready('bruno')
    time.sleep(0.5)

    rooms = ['bruno', 'at', 'gpt6', 'apt_living', 'apt_kitchen', 'sooah']
    room_imgs = []
    total_static_issues = 0
    total_diags = 0

    for rid in rooms:
        if rid != 'bruno':
            driver.execute_script(f"document.querySelector('[data-room=\"{rid}\"]').click();")
            time.sleep(0.5)
            st = wait_ready(rid)
            time.sleep(0.6)
        else:
            st = st0

        driver.execute_script("window._clearHpaDiagnostics && window._clearHpaDiagnostics();")
        audit0 = driver.execute_script("return window._auditHpaReachability ? window._auditHpaReachability() : null;")

        p = os.path.join(OUT, f'room_{rid}.png')
        driver.save_screenshot(p)
        room_imgs.append(Image.open(p).convert('RGB'))

        # 10x speed stress test: eat, litter, sleep, play + free HPA wander
        driver.execute_script("window._qaFastSteps = 10; window._qaPauseAutoLife = false;")
        for btn_id in ['btn-pour', 'btn-eat', 'btn-litter', 'btn-sleep', 'btn-play']:
            driver.execute_script(f"const b = document.getElementById('{btn_id}'); if (b) b.click();")
            time.sleep(0.6)
        time.sleep(2.5)
        driver.execute_script("window._qaFastSteps = 1;")

        audit1 = driver.execute_script("return window._auditHpaReachability ? window._auditHpaReachability() : null;")
        diags = audit1.get('diagnostics', []) if audit1 else []
        nopath = [d for d in diags if d.get('type') == 'hpa_no_path']
        tstall = [d for d in diags if d.get('type') == 'task_stall']
        wstall = [d for d in diags if d.get('type') == 'wander_stall']
        total_static_issues += len(audit0['issues'])
        total_diags += len(diags)
        print(
            f"[{rid}] walkable={st['walkableCells']} portals={st['portals']} "
            f"staticIssues={len(audit0['issues'])} "
            f"10x_diags={len(diags)} (noPath={len(nopath)}, taskStall={len(tstall)}, wanderStall={len(wstall)})",
            flush=True
        )
        if audit0['issues']:
            print(f"  staticIssues:", audit0['issues'][:4], flush=True)
        if diags:
            print(f"  diag sample:", diags[:4], flush=True)

    w, h = room_imgs[0].size
    tw, th = w // 2, h // 2
    montage = Image.new('RGB', (tw * 3, th * 2), (32, 25, 38))
    for i, im in enumerate(room_imgs):
        montage.paste(im.resize((tw, th), Image.LANCZOS), ((i % 3) * tw, (i // 3) * th))
    montage.save(os.path.join(OUT, 'qa986_all6_unified_bg.png'))

    logs = driver.get_log('browser')
    severe = [l['message'] for l in logs if l['level'] == 'SEVERE']
    print(f"SUMMARY: total_static_issues={total_static_issues} total_10x_diags={total_diags} SEVERE={len(severe)}", flush=True)
finally:
    driver.quit()
