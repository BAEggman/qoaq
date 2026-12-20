// 전용 페이지를 이 작업 공간 안에서만 열어 보는 시험 (file:// · 바깥 주소는 모두 막음 · 라이브 사이트는 건드리지 않음)
// 쓰기: node tools/pagetest.js [html 경로] [스크린샷 폴더]
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const path = require('path'), fs = require('fs');
const HTML = path.resolve(process.argv[2] || '불의타_인출훈련.html');
const SHOT = process.argv[3] || '/tmp/pagetest';
fs.mkdirSync(SHOT, { recursive: true });
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-background-networking', '--disable-sync', '--disable-component-update', '--no-first-run', '--disable-default-apps', '--disable-extensions', '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=<-loopback>'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errs = [], blocked = new Set();
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/net::ERR|Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
  await page.route(/^https?:\/\//, r => { blocked.add(new URL(r.request().url()).host); r.abort(); });
  await page.goto('file://' + HTML);
  const out = {};
  out.home = await page.evaluate(() => ({
    title: document.title, h1: document.querySelector('h1').textContent,
    examDate: document.querySelector('#examDate').textContent, dday: document.querySelector('#ddayN').textContent,
    pool: document.querySelector('#poolInfo').textContent, daily: document.querySelector('#dnVal').value,
    deck: deck.length, key: KEY, exam: EXAM.toISOString(), revDisabled: document.querySelector('#revToggle').disabled,
  }));
  await page.screenshot({ path: SHOT + '/1_home.png', fullPage: true });
  // ── 기본값(셀프 체크)으로 한 세션을 끝까지
  await page.click('#startBtn');
  const seen = [];
  for (let i = 0; i < 200; i++) {
    if (await page.evaluate(() => document.querySelector('#session').classList.contains('hide'))) break;
    const q = await page.textContent('#qText');
    await page.click('#confSeg button >> nth=1');
    await page.click('#revealBtn');
    const r = await page.evaluate(() => ({ a: document.querySelector('#aText').textContent, src: document.querySelector('#srcText').textContent, id: cur.card.id, same: document.querySelector('#aText').textContent === cur.card.a, logic: document.querySelector('#explLogic').textContent === cur.card.exp.logic }));
    if (i === 0) { await page.screenshot({ path: SHOT + '/2_answer.png', fullPage: true }); }
    seen.push({ id: r.id, src: r.src, ok: r.same && r.logic && q.length > 0 });
    await page.click(`#scoreSeg button[data-score="${i % 3 === 0 ? 'wrong' : 'good'}"]`).catch(async () => { const ks = await page.evaluate(() => [...document.querySelectorAll('#scoreSeg button')].map(b => b.getAttribute('data-score'))); throw new Error('채점 단추: ' + ks); });
  }
  out.session = { n: seen.length, allOk: seen.every(x => x.ok), srcs: [...new Set(seen.map(x => x.src.split('·')[1].trim()))], first: seen.slice(0, 3).map(x => x.id) };
  out.summaryShown = await page.evaluate(() => !document.querySelector('#summary').classList.contains('hide'));
  await page.screenshot({ path: SHOT + '/3_summary.png', fullPage: true });
  out.storage = await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('hanui_bulyita_v1') || 'null'); return { keys: Object.keys(localStorage), cards: m ? Object.keys(m.cards).length : 0, newSeen: m ? m.newSeen : null }; });
  await page.click('#homeBtn');
  out.homeAfter = await page.evaluate(() => ({ pool: document.querySelector('#poolInfo').textContent, due: document.querySelector('#dueN').textContent, seen: document.querySelector('#stSeen').textContent }));
  // 약점 화면
  await page.click('#weakBtn').catch(() => {});
  out.weakShown = await page.evaluate(() => !document.querySelector('#weakness').classList.contains('hide'));
  await page.evaluate(() => goHome());
  // ── 모든 카드를 두 방식으로 그려 보기
  out.sweep = await page.evaluate(() => {
    const bad = []; let n = 0, pieces = 0;
    for (const c of deck) {
      try {
        queue = [{ card: c, rev: false }]; qi = 0; opts.recall = 'self'; showCard(); chosenConf = 2; reveal();
        const A = document.querySelector('#aText').textContent, Q = document.querySelector('#qText').textContent;
        if (A !== c.a || Q !== c.q) bad.push([c.id, 'self 표시가 카드와 다름']);
        if (document.querySelector('#explLogic').textContent !== c.exp.logic) bad.push([c.id, 'logic']);
        if ((c.exp.trap || '') !== (document.querySelector('#explTrap').classList.contains('hide') ? '' : document.querySelector('#explTrapText').textContent)) bad.push([c.id, 'trap']);
        const pills = document.querySelector('#explChain').classList.contains('hide') ? 0 : document.querySelectorAll('#explChain .node').length;
        if (pills !== ((c.exp.chain || []).length)) bad.push([c.id, 'chain ' + pills]);
        opts.recall = 'progressive'; showCard(); chosenConf = 2; reveal();
        const bl = [...document.querySelectorAll('#aText .blank')];
        const want = c.a.slice(0, c.a.indexOf(' — ')).split(/\s*[,·;]\s*/).map(x => x.trim()).filter(Boolean);
        if (bl.length !== want.length) bad.push([c.id, '조각 수 ' + bl.length + '≠' + want.length]);
        if (bl.some(b => /[^▢]/.test(b.textContent))) bad.push([c.id, '가려지지 않은 조각']);
        if (document.querySelector('#aText').textContent.includes(want[0]) && !/^▢+$/.test(want[0])) bad.push([c.id, '답이 미리 보임']);
        const ew = document.querySelector('#explainWrap');
        if (!ew.classList.contains('hide')) bad.push([c.id, '조각이 가려진 동안 풀이가 보임']);
        if (document.querySelector('#aFullBtn').classList.contains('hide')) bad.push([c.id, '전체 보기 단추가 없음']);
        bl.forEach(b => b.click());
        if (document.querySelector('#aText').textContent !== c.a) bad.push([c.id, '다 연 뒤 전체 답이 아님']);
        if (ew.classList.contains('hide') || document.querySelector('#explLogic').textContent !== c.exp.logic) bad.push([c.id, '다 연 뒤 풀이가 안 보임']);
        showCard(); chosenConf = 2; reveal(); document.querySelector('#aFullBtn').click();
        if (document.querySelector('#aText').textContent !== c.a || ew.classList.contains('hide')) bad.push([c.id, '전체 보기 단추 뒤 답 · 풀이가 안 보임']);
        pieces += bl.length; n++;
      } catch (e) { bad.push([c.id, 'ERR ' + e.message]); }
    }
    opts.recall = 'self'; goHome();
    return { n, pieces, bad: bad.slice(0, 20), badN: bad.length };
  });
  // 단계 공개 화면 한 장
  await page.click('#recallSeg button[data-recall="progressive"]');
  await page.evaluate(() => { const c = deck.find(x => x.id === 'BU-C1463') || deck[0]; $('#start').classList.add('hide'); $('#session').classList.remove('hide'); queue = [{ card: c, rev: false }]; qi = 0; opts.recall = 'progressive'; showCard(); });
  await page.click('#confSeg button >> nth=1'); await page.click('#revealBtn');
  await page.screenshot({ path: SHOT + '/4_progressive_masked.png', fullPage: true });
  await page.click('#aText .blank >> nth=0');
  await page.screenshot({ path: SHOT + '/5_progressive_one.png', fullPage: true });
  await page.click('#aText .blank >> nth=1');
  await page.screenshot({ path: SHOT + '/6_progressive_all.png', fullPage: true });
  out.importHidden = await page.evaluate(() => getComputedStyle(document.querySelector('#importBtn')).display === 'none');
  out.errs = errs; out.blockedHosts = [...blocked];
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})().catch(e => { console.error('시험 실패:', e); process.exit(1); });
