/**
 * 配音(分章异步加载,2026-11-30 二次改版)。
 *
 * 第一版:1542 条 webm(158 MB)全部打进 H5 包,包体 206 MB。
 * 第二版:整卷 pack 放 CDN 入局时下载 —— 但 ECS 带宽只有 ~230 KB/s,
 *   开局要等 45-90 秒,体验很差。
 * 现在(第三版):每本剧本拆成分章 pack(prot/build-voice-packs.py 生成):
 *   - c0(初始章,0.5-0.8 MB)由 vite 打进 H5 包 —— 入局即播,不等网络
 *   - 其余章 + _shared(抉择/结局/危机/修正)放 CDN,入局后后台
 *     静默逐包补齐;还没下到的切片 hasVoice 返回 false,自然跳过不念
 *   - 换剧本 abort 后台下载并 revoke 旧 URL;设置里关朗读会立刻
 *     abort 后台下载(不浪费带宽),重开时自动续下
 *
 * pack 二进制格式(零依赖解析):
 *   [4B uint32 LE: 头部长度 N][N B JSON 头][原始 webm 字节依次拼接]
 *   JSON 头: {"clips": {"<dir>/<clip>": [offset, length]}}  offset 相对数据区起点
 *   解析后每条切片建 Blob → objectURL,换剧本时统一 revoke(防内存泄漏)。
 *
 * 切片命名与剧本节点的对应(与打包口径一致,查不到就是没这条配音):
 *   intro                → chapter.intro 全部段合并一条
 *   <事件id>             → event.segs 全部段合并一条(主线事件 + 章末事件 cj-*)
 *   choice_<ACT-id>      → 抉择卡 segs 合并一条
 *   choice_<ACT-id>_o<N> → 抉择卡第 N 个选项的结算
 *   ending_<E>[_<变体>]  → 结局「太史公曰」(变体结局单独一条)
 *   crisis_<C-id>        → 危机事件 segs 合并一条
 *   crisis_<C-id>_o<N>   → 危机事件第 N 个选项的结算
 *   corr_<N>             → CORRECTIONS[N] 历史修正 segs 合并一条
 * (主线事件的选项结算、随机事件 R-* 不配音 —— 2026-10-17 用户拍板)
 *
 * 目录口径:pack 内 clips 键是 "<章cN|_shared>/<clip>";跨章共享的
 * (choice_/ending_/crisis_/corr_) 在 _shared,clipUrl 先查本章、查不到回落 _shared。
 *
 * 四条现实约束,决定了下面的写法:
 *
 * 1. **缓冲窗口只有几百毫秒。** 点完选项到下一句播出来,中间没有留给你下载的时间。
 *    所以整章 pack 提前下好,播放期间零网络往返。
 *
 * 2. **串行播放,不能并发。** 播完再拉下一条(现在就是下一句的 objectURL,本地)。
 *
 * 3. **语音要盖住 BGM。** 靠基准音量差保证:配音 0.8 / BGM 0.6,各播各的,不做压低联动。
 *
 * 4. **页面不可见不念。** visibilitychange 隐藏时暂停当前这句、队列挂起
 *    (隐藏期间绝不开始下一句),回前台从断点续播 —— 与 BGM 同策略,见 audio.ts。
 */

/** CDN 根(index.json 与各 .pack 的公共前缀) */
const CDN_BASE = 'https://api.silu.ink/qingshizhi/voice';

interface PackIndexEntry { file: string; size: number; clips: number }
/** index.json: 剧本 → 目录(c0/c1…/_shared) → 包信息 */
type PackIndex = Record<string, Record<string, PackIndexEntry>>;

/** c0(初始章)进包:vite 把 h5/src/assets/voicepack/*.pack 摊到 dist/assets 并加 hash */
const C0_URLS = import.meta.glob('../assets/voicepack/*.pack', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** 已加载的语音包:键是 "<dir>/<clip>",值是 objectURL;后台下载会往里 merge */
let currentPack: { scen: string; urls: Map<string, string> } | null = null;
/** index.json 的一次性缓存(no-cache 语义在 CDN 头里,客户端只取一次) */
let indexCache: Promise<PackIndex> | null = null;
/** 进行中的 c0 加载(防并发;正常流程串行,这是防御) */
let inflight: { scen: string; p: Promise<boolean> } | null = null;
/** 后台补齐任务:换剧本/关朗读时 abort;完成后置 null */
let bg: { ctrl: AbortController; scen: string } | null = null;
/** 后台是否已补齐(同剧本再入局时据此决定要不要重开后台) */
let bgDone = false;

function fetchIndex(): Promise<PackIndex> {
  if (!indexCache) {
    indexCache = fetch(`${CDN_BASE}/index.json`)
      .then((r) => (r.ok ? (r.json() as Promise<PackIndex>) : ({} as PackIndex)))
      .catch(() => ({} as PackIndex));
  }
  return indexCache;
}

/** 找某剧本 c0 的打包 URL(文件名是 <scen>.c0.<hash8>.pack) */
function bundledC0Url(scen: string): string | null {
  for (const [key, url] of Object.entries(C0_URLS)) {
    if (key.split('/').pop()!.startsWith(`${scen}.c0.`)) return url;
  }
  return null;
}

async function readAll(resp: Response): Promise<ArrayBuffer> {
  const reader = resp.body!.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
  }
  const out = new Uint8Array(loaded);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out.buffer as ArrayBuffer;
}

/** 解析 pack 并 merge 进已有 map(后台逐包补齐时不能覆盖已加载的章) */
function parseInto(buf: ArrayBuffer, urls: Map<string, string>): void {
  const hlen = new DataView(buf).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hlen))) as {
    clips: Record<string, [number, number]>;
  };
  const base = 4 + hlen;
  for (const [key, [off, len]] of Object.entries(header.clips)) {
    urls.set(key, URL.createObjectURL(
      new Blob([buf.slice(base + off, base + off + len)], { type: 'audio/webm' }),
    ));
  }
}

/** 收掉后台任务( abort 在途请求 );换剧本/关朗读时调 */
function abortBg(): void {
  if (!bg) return;
  bg.ctrl.abort();
  bg = null;
}

/** 换剧本前收掉旧包:后台任务先掐,再统一 revoke */
function unloadPack(): void {
  abortBg();
  bgDone = false;
  if (!currentPack) return;
  for (const u of currentPack.urls.values()) URL.revokeObjectURL(u);
  currentPack = null;
}

/**
 * 后台逐包补齐:_shared 优先(抉择/危机跨章随时可能用),再按章序 c1..cN。
 * 每个迭代点都检查 abort 标记、朗读开关和「当前包没被人换掉」,
 * 任何一个不满足就悄悄退出 —— 没下到的切片自然没配音,不报错。
 */
async function bgFill(scen: string, ctrl: AbortController): Promise<boolean> {
  try {
    const idx = await fetchIndex();
    const dirs = idx[scen];
    if (!dirs) return false;
    const order = Object.keys(dirs)
      .filter((d) => d !== 'c0')
      .sort((a, b) => (a === '_shared' ? -1 : b === '_shared' ? 1 : a.localeCompare(b)));
    for (const d of order) {
      if (ctrl.signal.aborted || !voice.enabled || currentPack?.scen !== scen) return false;
      const meta = dirs[d];
      if (!meta) continue;
      const resp = await fetch(`${CDN_BASE}/${meta.file}`, { signal: ctrl.signal });
      if (!resp.ok || !resp.body) continue; // 单包失败跳过,不影响后面的章
      const buf = await readAll(resp);
      if (ctrl.signal.aborted || currentPack?.scen !== scen) return false;
      parseInto(buf, currentPack!.urls);
    }
    return true;
  } catch {
    return false; // abort / 网络异常:静默降级
  }
}

/** 启动后台补齐(同剧本重复调用安全:已有任务就不重开) */
function startBg(scen: string): void {
  if (bg && bg.scen === scen) return;
  abortBg();
  const ctrl = new AbortController();
  bg = { ctrl, scen };
  void bgFill(scen, ctrl).then((ok) => {
    if (bg?.ctrl === ctrl) bg = null;
    if (ok && currentPack?.scen === scen) bgDone = true;
  });
}

/**
 * 保证某剧本的配音已可播:c0 从包内资源秒级加载,其余章后台补齐。
 * 设置里关了「剧情朗读」时直接跳过(不下载);c0 加载失败返回 false
 * (打包缺失,属构建问题),调用方继续无配音入局,不静默吞也不阻塞。
 */
export function ensureVoiceFor(scen: string): Promise<boolean> {
  if (!voice.enabled) return Promise.resolve(false);
  if (currentPack?.scen === scen) {
    // 后台被掐过(关过朗读又打开 / 离开又回来)就续上
    if (!bgDone && !bg) startBg(scen);
    return Promise.resolve(true);
  }
  if (inflight) {
    // 同一本:共享这次加载;不同本:等前一个落地再开始(串行,不抢带宽)
    const next = inflight.p.then(() => (inflight === null ? start(scen) : false));
    if (inflight.scen === scen) return inflight.p;
    inflight = { scen, p: next };
    void next.then(() => { inflight = null; });
    return next;
  }
  const p = start(scen);
  inflight = { scen, p };
  void p.then(() => { inflight = null; });
  return p;
}

/** 加载 c0 并启动后台补齐 */
async function start(scen: string): Promise<boolean> {
  try {
    const url = bundledC0Url(scen);
    if (!url) return false;
    const resp = await fetch(url);
    if (!resp.ok || !resp.body) return false;
    const buf = await resp.arrayBuffer();
    voice.stop();       // 旧包切片可能还在播,先掐再换
    unloadPack();
    const urls = new Map<string, string>();
    parseInto(buf, urls);
    currentPack = { scen, urls };
    startBg(scen);
    return true;
  } catch {
    return false;
  }
}

/** 当前已加载的剧本(没加载为 null);session 用它判断要不要显示朗读图标 */
export function voiceLoadedFor(): string | null {
  return currentPack?.scen ?? null;
}

/** 该章某条切片在不在;查不到本章目录时回落 _shared(跨章共享切片)。
 *  后台还没下到的章返回 null —— 该句自然跳过不念,不报错。 */
function clipUrl(scenario: string, chapter: string, clip: string): string | null {
  if (!currentPack || currentPack.scen !== scenario) return null;
  return currentPack.urls.get(`${chapter}/${clip}`)
    ?? currentPack.urls.get(`_shared/${clip}`)
    ?? null;
}

export function hasVoice(scenario: string, chapter: string, clip: string): boolean {
  return clipUrl(scenario, chapter, clip) !== null;
}

type QueueItem = { url: string; onEnd?: () => void };

export class Voice {
  /** 预取队列(缓冲窗口内攒的活)。串行,不并发。 */
  private queue: QueueItem[] = [];
  private el: HTMLAudioElement | null = null;
  private playing = false;
  /** 配音开关(设置页「剧情朗读」);默认开。 */
  private wanted = true;
  /** 音量由设置项驱动(设置页 0-100 滑杆,默认 1.0);初值是设置加载前的兜底 */
  private volume = 1.0;
  /** 当前这句的收尾回调;stop() 主动调它,好让 pump 的循环能退出。 */
  private settleCurrent: (() => void) | null = null;
  /** 当前句的代际号(2026-10-21 加):陈旧事件不许碰当前句的状态 */
  private playToken = 0;
  /** 是我们因页面不可见而暂停的标记:只有这种情况才在回前台时自动续播 */
  private pausedByHidden = false;
  private visibilityBound = false;

  get available(): boolean {
    return currentPack !== null;
  }

  setEnabled(on: boolean): void {
    this.wanted = on;
    if (!on) {
      this.stop();
      abortBg(); // 关朗读 = 立刻停掉后台下载,不浪费带宽;重开时 ensureVoiceFor 会续
      bgDone = false;
    }
  }

  get enabled(): boolean {
    return this.wanted;
  }

  /** 设置项改音量 */
  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.el) this.el.volume = this.volume;
  }

  /**
   * 排队一条配音。会先把后面几条一起预取,避免播到一半才发现没下。
   * 传 follow 数组时按顺序预取(章 intro、事件各段就是这种)。
   */
  enqueue(scenario: string, chapter: string, clip: string, follow: string[] = []): void {
    const url = clipUrl(scenario, chapter, clip);
    if (!url || !this.wanted) return;
    this.queue.push({ url });
    for (const f of follow) {
      const u = clipUrl(scenario, chapter, f);
      if (u) this.queue.push({ url: u });
    }
    void this.pump();
  }

  /** 立刻掐断当前这句,并清空未播的。不该让上一章的语音继续响下去。 */
  stop(): void {
    this.queue.length = 0;
    this.pausedByHidden = false;
    // 顺序要紧(2026-10-21):先结算当前句(done 内部会校验代际),再作废代际。
    // 反过来的话 done() 会因为代际不匹配直接 return,pump 就永远卡在 await 上。
    this.settleCurrent?.();
    this.playToken += 1;
    if (this.el) {
      this.el.pause();
      this.el.removeAttribute('src');
      this.el.load();
    }
    // 关键:pause() 不会触发 ended,只靠事件收尾的话 playOne 的 promise 永远不落定,
    // pump 会一直卡在 await 上、playing 永远是 true,之后所有入队都被无声丢弃。
    // 所以这里要主动把当前这句结算掉,让 pump 的循环看见空队列并退出。
  }

  /**
   * 串行取队列。一条放完再放下一条。
   *
   * 若已在 pump 中,直接返回即可:正在跑的循环每轮都会重查队列,
   * 自然会接手新入队的条目,不需要第二个循环。
   */
  private async pump(): Promise<void> {
    if (this.playing) return;
    this.playing = true;
    try {
      while (this.queue.length) {
        // 页面不可见时挂起队列:隐藏期间不该接着念下一句
        await this.waitVisible();
        if (!this.queue.length) break; // 挂起期间可能已被 stop() 清空
        const item = this.queue.shift()!;
        await this.playOne(item.url);
        // 句子之间留一点停顿,不然连续念像机关枪
        if (this.queue.length) await this.wait(260);
      }
    } finally {
      this.playing = false;
    }
  }

  private async waitVisible(): Promise<void> {
    while (typeof document !== 'undefined' && document.hidden) await this.wait(200);
  }

  private playOne(url: string): Promise<void> {
    return new Promise((resolve) => {
      if (!this.el) {
        const el = document.createElement('audio');
        el.setAttribute('aria-hidden', 'true');
        document.body.append(el);
        this.el = el;
      }
      const el = this.el;
      // 2026-10-21 修:原来每条切片都往同一个 <audio> 挂一对 {once:true} 监听,
      // 正常放完只触发 ended,error 那条会**永久留存**;stop() 里的
      // removeAttribute('src')+load() 按规范还会再抛一次 error —— 于是陈旧回调
      // 一条条累积,每条都会去写共享状态 settleCurrent(那根防「pump 永久卡在
      // await」的救命稻草)。陈旧回调一旦把当前这句的 settleCurrent 置空,
      // stop()/回前台续播就再也结算不了当前句,pump 死等,之后所有朗读被丢弃。
      // 改法:元素上只挂**一对常驻监听**,用「当前句的 token」判断事件归属。
      const token = ++this.playToken;
      const done = () => {
        if (token !== this.playToken) return; // 陈旧事件:不碰当前句的状态
        this.settleCurrent = null;
        resolve();
      };
      // stop() 也要能调它,所以存起来,而不是只挂在事件上
      this.settleCurrent = done;
      this.bindVisibility();
      this.bindClipEvents(el);
      el.src = url;
      el.volume = this.volume;
      el.preload = 'auto';
      void el.play().catch(() => done());
    });
  }

  /** 元素上只挂一次 ended/error 监听(常驻),避免逐条切片累积监听 */
  private bindClipEvents(el: HTMLAudioElement): void {
    if (el.dataset.qsVoiceBound === '1') return;
    el.dataset.qsVoiceBound = '1';
    el.addEventListener('ended', () => this.settleCurrent?.());
    el.addEventListener('error', () => this.settleCurrent?.());
  }

  private wait(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }

  /**
   * 页面不可见(切标签/最小化/关预览面板)时暂停当前这句,回前台续播。
   * 续播条件:settleCurrent 非空(这句还挂着没念完)且没被 stop() 收掉;
   * 续播被拒也不能卡死 pump —— 直接结算这句,让循环往下走。
   */
  private bindVisibility(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.el && !this.el.paused) {
          this.pausedByHidden = true;
          this.el.pause();
        }
        return;
      }
      if (!this.pausedByHidden) return;
      this.pausedByHidden = false;
      if (this.wanted && this.el && this.el.src && this.settleCurrent) {
        void this.el.play().catch(() => this.settleCurrent?.());
      }
    });
  }
}

export const voice = new Voice();
