/**
 * 激励视频广告:点位配置 + 驱动封装(2026-10-25 接入)。
 *
 * 移植自《奈何桥考绩录》js/core/ads.js 的成熟驱动(同作者,只读参考):
 * 单例池防重 wiring、75s 看门狗(show 后无回调按失败收场)、tap.onHide/onShow
 * 退后台冻结看门狗计时、load 未就绪时主动 load 并轮询 onLoad 最多 8s、
 * 结果三分 reward/early/noshow、?admock=1 本机 3 秒假广告。
 * 与原版的两处差异:
 * - 本项目没有自建服务器:去掉 logAdEvent fetch 上报,失败信息保留
 *   console.warn + getLastAdError 透出(供真机诊断);
 * - 音频挂起走本项目的 bgm(audio.ts 的 suspend/resume,广告自带声音,播出期间 BGM 让路)。
 *
 * 广告位(2026-10-25 产品拍板):所有点位共用 TapTap 平台固定横屏激励位 1054323
 * (游戏强制横屏,竖屏位 1054324 不用;不要自建广告位,自建位在小游戏容器里
 * 恒报 err 1003 / adnCode 200001「无子代码位」)。
 *
 * 容器特性(TapTap 小游戏文档):createRewardedVideoAd 按 adUnitId 单例,创建后自动
 * 拉取素材;素材未就绪时 show() 会 reject;看完关闭后容器自动拉下一份。
 * 因此:启动即预创建(preloadAds),用 onLoad 跟踪就绪态;点击时未就绪则 load()
 * 并等 onLoad(最多 8s),就绪后才 show。
 *
 * 调试:本机 URL 加 ?admock=1 用 3 秒假广告跑通完整流程(仅 localhost/127.0.0.1
 * 生效,生产不可触发)。容器外(无 tap)adPointEnabled 恒 false,所有广告入口隐藏,
 * 现有行为逐位不变。
 */
import { bgm } from './audio';

/** 广告点位:续命 / 追加回溯 / 险招重掷 / 应急之财 / 提前开卷 */
export type AdPoint = 'revive' | 'bt' | 'reroll' | 'caifu' | 'unlock';

/** 仅本文件使用(外部经 adPointEnabled/showRewardedAd 访问) */
const AD_UNITS: Record<AdPoint, string> = {
  revive: '1054323',
  bt: '1054323',
  reroll: '1054323',
  caifu: '1054323',
  unlock: '1054323',
};

/** 广告总开关:false = 所有广告入口隐藏(致死直接结局,无续命弹框,行为同接入前) */
const ADS_ENABLED = true;

/** ?admock=1 假广告仅本机(localhost/127.0.0.1)生效,生产环境不可触发 */
const MOCK = typeof location !== 'undefined'
  && (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
  && new URLSearchParams(location.search).has('admock');

/** 容器是否可用(无 tap 的纯浏览器里,广告点了也播不出来,入口必须整体隐藏) */
function containerAvailable(): boolean {
  const tap = typeof window !== 'undefined' ? window.tap : undefined;
  return !!(tap && typeof tap.createRewardedVideoAd === 'function');
}

/** 点位是否开放:mock 调试期恒开;正式期需总开关开启、已配置广告位 ID 且在容器内 */
export function adPointEnabled(key: AdPoint): boolean {
  if (MOCK) return true;
  return ADS_ENABLED && !!AD_UNITS[key] && containerAvailable();
}

/**
 * 展示激励视频;看完(isEnded)resolve(true),未配置/中途关闭/失败 resolve(false)。
 * 结果细分见 getLastAdOutcome:调用方据此决定「恢复按钮让玩家重试」还是「按放弃处理」。
 */
export function showRewardedAd(key: AdPoint): Promise<boolean> {
  if (MOCK) {
    return new Promise((resolve) => {
      setTimeout(() => { lastOutcome = 'reward'; resolve(true); }, 3000);
    });
  }
  if (!ADS_ENABLED || !AD_UNITS[key]) return Promise.resolve(false);
  return playRealAd(AD_UNITS[key]);
}

/** 最近一次播放结果:reward=看完发奖 / early=播出后中途关闭 / noshow=压根没播出来
 * (拉取失败/超时/展示失败/无响应)。续命等场景据此区分:noshow 不是玩家的选择,
 * 应恢复按钮让 TA 重试;early 才按放弃处理。 */
export type AdOutcome = 'reward' | 'early' | 'noshow';
let lastOutcome: AdOutcome = 'noshow';
export function getLastAdOutcome(): AdOutcome {
  return lastOutcome;
}

let lastErr = ''; // 最近一次失败原因(errCode/超时),失败提示透出便于真机诊断
export function getLastAdError(): string {
  return lastErr;
}

// ---------- 真实广告驱动 ----------

/** 单例槽位:容器按 adUnitId 单例,槽内只注册一次回调(防重 wiring) */
interface AdSlot {
  ad: TapRewardedVideoAd;
  resolve: ((ok: boolean) => void) | null;
  busy: boolean;
  loaded: boolean;
  /** onError 置位:加载等待循环感知失败即退出,不空转满超时 */
  failed: boolean;
  watchdog: ReturnType<typeof setTimeout> | null;
  /** 看门狗剩余毫秒(退后台冻结时用) */
  wdLeft: number;
  wdAt: number;
}

const pool = new Map<string, AdSlot>();

/** 看门狗:show() 成功但容器既不播也不回调时按失败收场。退后台(长时间广告/切出)
 * 暂停计时,回前台重臂至少 15s 等 onClose——修「看广告时间一长,回来后奖励失效」。 */
const WD_BASE = 75000;

function settle(slot: AdSlot, ok: boolean): void {
  if (slot.watchdog) { clearTimeout(slot.watchdog); slot.watchdog = null; }
  const r = slot.resolve;
  slot.resolve = null;
  if (r) r(ok);
}

function armWatchdog(slot: AdSlot, ms: number): void {
  if (slot.watchdog) clearTimeout(slot.watchdog);
  slot.wdLeft = ms;
  slot.wdAt = Date.now();
  slot.watchdog = setTimeout(() => {
    slot.watchdog = null;
    lastErr = '广告无响应';
    console.warn('[ad] show 后无回调,看门狗收场');
    settle(slot, false);
  }, ms);
}

let lifecycleWired = false;
function wireLifecycle(): void {
  if (lifecycleWired) return;
  const tap = typeof window !== 'undefined' ? window.tap : undefined;
  if (!tap) return;
  lifecycleWired = true;
  // 退后台:冻结各槽位看门狗的剩余时间
  tap.onHide?.(() => {
    for (const slot of pool.values()) {
      if (slot.watchdog) {
        clearTimeout(slot.watchdog);
        slot.watchdog = null;
        slot.wdLeft = Math.max(0, slot.wdLeft - (Date.now() - slot.wdAt));
      }
    }
  });
  // 回前台:给至少 15s 等 onClose
  tap.onShow?.(() => {
    for (const slot of pool.values()) {
      if (slot.resolve && !slot.watchdog) armWatchdog(slot, Math.max(slot.wdLeft || 0, 15000));
    }
  });
}

function getAd(unitId: string): AdSlot | null {
  wireLifecycle();
  const tap = typeof window !== 'undefined' ? window.tap : undefined;
  if (!tap || typeof tap.createRewardedVideoAd !== 'function') return null;
  let slot = pool.get(unitId);
  if (!slot) {
    const ad = tap.createRewardedVideoAd({ adUnitId: unitId });
    slot = { ad, resolve: null, busy: false, loaded: false, failed: false, watchdog: null, wdLeft: 0, wdAt: 0 };
    ad.onLoad(() => {
      slot!.loaded = true;
      slot!.failed = false;
      lastErr = '';
    });
    // 完整观看关闭才算有效;关闭后容器自动拉下一份
    ad.onClose((res) => {
      slot!.loaded = false;
      lastOutcome = res && res.isEnded ? 'reward' : 'early';
      settle(slot!, !!(res && res.isEnded));
    });
    ad.onError((e) => {
      slot!.loaded = false;
      slot!.failed = true;
      lastErr = e && e.errCode != null ? `err ${e.errCode}` : '广告加载失败';
      console.warn('[ad]', e && (`${e.errCode} ${e.errMsg || ''}`));
      settle(slot!, false);
    });
    pool.set(unitId, slot);
  }
  return slot;
}

/** 启动即预创建所有已配置广告位,让容器提前拉素材(首次点击不再临时加载) */
export function preloadAds(): void {
  if (!ADS_ENABLED && !MOCK) return; // 总开关关闭时不预拉,避免无谓的平台请求
  const tap = typeof window !== 'undefined' ? window.tap : undefined;
  if (!tap || typeof tap.createRewardedVideoAd !== 'function') return;
  for (const id of new Set(Object.values(AD_UNITS).filter(Boolean))) {
    try {
      getAd(id);
    } catch { /* 容器异常不阻塞启动 */ }
  }
}

async function playRealAd(unitId: string): Promise<boolean> {
  try {
    // 任何异常都按失败处理,绝不向上抛出(否则调用方弹框按钮停在「观碟中…」卡死)
    const slot = getAd(unitId);
    if (!slot) return false;
    if (slot.busy) return false; // 防并发
    slot.busy = true;
    lastOutcome = 'noshow'; // 进入播放流程先归位:之后只有 onClose 会改成 reward/early
    try {
      if (!slot.loaded) {
        // 未就绪:主动 load,然后等 onLoad(最多 8 秒;onError 即失败提前退出)
        slot.failed = false;
        try {
          await Promise.race([
            // load() 自身也可能悬挂(容器异常不回调),兜底 6s
            Promise.resolve(slot.ad.load()),
            new Promise((_, rej) => { setTimeout(() => rej(new Error('load-hang')), 6000); }),
          ]);
        } catch { /* 容器无 load / 已在加载中 / 悬挂,忽略 */ }
        const deadline = Date.now() + 8000;
        while (!slot.loaded && !slot.failed && Date.now() < deadline) {
          await new Promise((r) => { setTimeout(r, 200); });
        }
        if (!slot.loaded && !slot.failed && !lastErr) lastErr = '拉取超时(8s)';
      }
      if (!slot.loaded) return false; // 拉取失败/超时
      return await new Promise<boolean>((resolve) => {
        slot.resolve = (ok) => { bgm.resume(); resolve(ok); }; // 任何收场路径都恢复游戏音频
        bgm.suspend(); // 广告自带声音:播出期间挂起 BGM
        armWatchdog(slot, WD_BASE); // 退后台自动暂停计时,回前台至少再给 15s
        Promise.resolve(slot.ad.show()).catch(() => {
          if (slot.watchdog) { clearTimeout(slot.watchdog); slot.watchdog = null; }
          lastErr = '展示失败';
          settle(slot, false);
        });
      });
    } finally {
      slot.busy = false;
    }
  } catch {
    lastErr = '广告异常';
    return false;
  }
}
