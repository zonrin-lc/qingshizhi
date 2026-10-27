'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { findChrome, cdp, freePort, sleep } = require('./tests/lib/harness.cjs');
const W = Number(process.argv[2] || 1920);
const H = Number(process.argv[3] || 1080);
const DPR = Number(process.argv[4] || 2);
const OUT = process.argv[5] || '_menu-clean.png';
async function waitCdp(port, tries = 80) {
  for (let i = 0; i < tries; i += 1) {
    try { const r = await fetch(`http://127.0.0.1:${port}/json/version`); if (r.ok) return (await r.json()).webSocketDebuggerUrl; } catch {}
    await sleep(250);
  }
  throw new Error('cdp 未就绪');
}
(async () => {
  const cdpPort = await freePort();
  const profile = path.join(os.tmpdir(), `qs-shot-${cdpPort}`);
  const chrome = spawn(findChrome(), ['--headless=new', `--remote-debugging-port=${cdpPort}`, '--disable-gpu', '--no-first-run', '--autoplay-policy=no-user-gesture-required', `--user-data-dir=${profile}`, `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
  let client = null;
  try {
    client = cdp(await waitCdp(cdpPort));
    const { targetId } = await client.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true });
    await client.send('Page.enable', {}, sessionId);
    await client.send('Runtime.enable', {}, sessionId);
    await client.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: false }, sessionId);
    await client.send('Page.navigate', { url: 'http://localhost:5173/' }, sessionId);
    // 轮询到主菜单标题出现(最多 30s),出现后多等 1.5s 让视频/字体就位
    let ready = false;
    for (let i = 0; i < 120; i += 1) {
      ready = await client.send('Runtime.evaluate', { expression: `!!document.querySelector('.menu__title')`, returnByValue: true }, sessionId).then(r => r.result.value);
      if (ready) break;
      await sleep(250);
    }
    if (!ready) throw new Error('主菜单未渲染');
    await sleep(1500);
    const ev = async (expression) => {
      const r = await client.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
      return r.result.value;
    };
    const info = await ev(`(() => {
      const q = s => document.querySelector(s);
      ['.menu__entry', '.menu__subnav', '.menu__resume', '.menu__confirm'].forEach(s =>
        document.querySelectorAll(s).forEach(n => { n.style.display = 'none'; }));
      return JSON.stringify({
        entryHidden: getComputedStyle(q('.menu__entry')).display === 'none',
        title: !!q('.menu__title'), seal: !!q('.menu__seal'), dpr: devicePixelRatio,
      });
    })()`);
    console.log('状态:', info); console.log('开始截图...');
    const shot = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, sessionId);
    fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
    console.log(`已存 ${OUT} ${(fs.statSync(OUT).size/1048576).toFixed(2)}MB @ ${W}x${H} dpr${DPR}`);
    process.exit(0);
  } finally {
    if (client) client.close();
    chrome.kill();
  }
})();
