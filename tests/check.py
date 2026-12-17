import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as w:
 b=w.chromium.launch(channel="msedge")
 p=b.new_page(viewport={"width":1360,"height":860},device_scale_factor=.75)
 p.set_default_timeout(5000)
 errs=[]
 p.on("pageerror",lambda e:errs.append(str(e)))
 url=sys.argv[1] if len(sys.argv)>1 else Path('docs/index.html').resolve().as_uri()
 p.goto(url)
 p.wait_for_selector('article')
 if len(sys.argv)>2:
  p.screenshot(path='../ops/lane.png',full_page=True)
  p.set_viewport_size({'width':390,'height':844})
  p.screenshot(path='../ops/lanephone.png',full_page=True)
 p.click('#edit')
 p.select_option('#amount','2')
 p.fill('[aria-label="Interval 1"]','1:61')
 p.click('#settings button')
 assert p.inner_text('#err')
 for i,sec in [(1,5),(2,7)]:
  p.fill('[aria-label="Interval %d"]'%i,str(sec))
  p.fill('[aria-label="Reps %d"]'%i,'2')
 p.select_option('#lead','3')
 p.click('#settings button')
 p.click('#save')
 p.fill('#name','Laps')
 p.click('#nameForm button')
 p.click('#dialog .close')
 p.reload()
 assert p.locator('article').count()==2
 p.click('#library');p.click('.item button:first-child')
 # deterministic animation-frame sampling with a virtual monotonic clock
 p.evaluate("""()=>{window.t=0;performance.now=()=>window.t;window.requestAnimationFrame=f=>{window.nextFrame=f;return 1};$('start').click()}""")
 def step(ms):
  return p.evaluate("ms=>{window.t=ms;nextFrame();return [...document.querySelectorAll('.digits')].map(x=>x.innerText)}",ms)
 assert step(10)==['3','3']
 assert step(3000)==['GO','GO']
 assert step(4400)==['0:04','0:06']
 p.evaluate("$('start').click()")
 p.evaluate("window.t+=10000;$('start').click()")
 assert step(18000)==['GO','0:02']
 assert step(20000)==['0:03','GO']
 assert step(23000)==['✓','0:04']
 assert step(27000)==['✓','✓']
 assert p.inner_text('#title')=='Set complete'
 assert p.evaluate("mode")=='done'
 p=b.new_page()
 p.goto(url.split('#')[0]+'#set=0_11-599-99_12-30-20_13-45-12_14-80-8')
 p.wait_for_selector('article')
 assert p.locator('article').count()==4
 for width in [320,390,721,930,1280]:
  p.set_viewport_size({'width':width,'height':810})
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
  print(width,p.evaluate("[...document.querySelectorAll('article *')].filter(x=>x.scrollWidth>x.clientWidth+2 && x.clientWidth && !x.closest('svg')).map(x=>x.className).slice(0,5)"))
 p.evaluate('setDeck(true)')
 for width,height in [(320,568),(390,844),(844,390),(1024,768),(1366,768)]:
  p.set_viewport_size({'width':width,'height':height})
  assert p.evaluate("document.querySelector('#lanes').getBoundingClientRect().bottom<document.querySelector('#start').getBoundingClientRect().top")
  assert p.evaluate("Array.from(document.querySelectorAll('article')).every(x=>x.querySelector('.label').getBoundingClientRect().right < x.querySelector('.reading').getBoundingClientRect().left || x.querySelector('.label').getBoundingClientRect().bottom<=x.querySelector('.reading').getBoundingClientRect().top+1)"),width
  if width==844 and len(sys.argv)>2:p.screenshot(path='../ops/deck.png')
 p.click('#full')
 assert not p.evaluate("document.body.classList.contains('deck')")
 p.click('#start')
 p.wait_for_timeout(450)
 t=p.evaluate('elapsed()')
 p.reload()
 assert p.evaluate('mode')=='running'
 assert p.evaluate('elapsed()')>=t
 assert p.evaluate('sound')==False
 p.click('#start')
 assert p.locator('article.go').count()==0
 frozen=p.evaluate('elapsed()')
 for width in [390,1280]:
  p.set_viewport_size(dict(width=width,height=820))
  p.reload()
  assert p.evaluate('mode')=='paused' and p.evaluate('elapsed()')==frozen
  if len(sys.argv)>2:
   p.screenshot(path=f'../ops/restored{width}.png')
 p.click('#start')
 assert p.evaluate('elapsed()')>=frozen
 if url.startswith('https://') or url.startswith('http://localhost'):
  p.evaluate('navigator.serviceWorker.ready.then(()=>true)')
  p.wait_for_function('navigator.serviceWorker.controller !== null')
  p.context.set_offline(True)
  p.reload()
  p.wait_for_selector('article')
  assert p.locator('article').count()==4
  assert p.evaluate('mode')=='running' and p.evaluate('elapsed()')>=frozen
  print("Offline reload passed")
 p.evaluate("()=>{const s=JSON.parse(sessionStorage[recoveryKey]);s.at-=100000000;sessionStorage[recoveryKey]=JSON.stringify(s)}")
 p.reload()
 assert p.evaluate("mode")=="done"
 p.reload()
 assert p.evaluate("mode")=="ready"
 assert not errs,errs
 print('Clock, pause, input, local sets, link, responsive checks passed')
 b.close()
