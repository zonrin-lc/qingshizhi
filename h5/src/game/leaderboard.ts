/**
 * TapTap 排行榜桥(2026-11-24 接入):图鉴收集榜。
 *
 * 榜单 = 服务端经 MCP 创建并发布(图鉴收集榜,always/numeric/desc/best),
 * 客户端只干两件事:上报分数(submitScores)、打开容器榜页(openLeaderboard)。
 *
 * 分数口径:全剧本「成就 + 词条 + 结局」图鉴解锁数合计
 * (数据源同图鉴页,即 collection.ts 的跨局收藏;结局按达成种数,不乘次数)。
 * 服务端 calc_type=best(只留历史最高),所以本地掉档/清缓存后恢复上报
 * 也不会把榜上的高分拉低。
 *
 * 运行环境:同 tapcloud —— 容器注入全局 tap,本模块先特性探测
 * getLeaderboardManager;普通浏览器全部降级 no-op,UI 侧也不渲染入口。
 *
 * 上报策略(对齐 tapcloud 的频控思路):
 * - 本地 meta(qingshi.rank.v1 = { score, at })记「已报到的分数与时刻」,
 *   分数没涨不报;失败不动 meta,下轮自动重试(连输 5 次本轮放弃,
 *   下次图鉴变动重新计数)。
 * - 收藏任何一路写成功(collection.write)都会广播,本模块监听后
 *   debounce 1.5s 合并上报;两次上报最小间隔 20s,窗口内排到窗口边再报。
 * - pagehide 尽力补一次末班车(不等回调)。
 * - 回调形态是 callback.{onSuccess,onFailure}(与云存档的 success/fail 不同),
 *   容器偶发不回:15s 超时兜底。
 *
 * 测试挂钩:__QS_RANK_DEBOUNCE_MS__ / __QS_RANK_MIN_INTERVAL__ 覆写两个时长;
 * __QS_RANK__ = { score, report, open, meta } 供测试驱动与诊断。
 */
import { SCENARIOS } from '../data/scenarios';
import { loadCollection, onCollectionChanged } from './collection';

/** 服务端榜单客户端 ID(MCP 创建;数据库 ID 22458 仅后台用) */
const LEADERBOARD_ID = 'rrhq8gbav0t40ee4a8';
/** 上报元数据键 */
const META_KEY = 'qingshi.rank.v1';
/** 收藏连写(结局 + 成就一串)合并成一次上报 */
const DEBOUNCE_MS = 1500;
/** 两次上报的最小间隔(平台侧对排行榜同样有频控) */
const MIN_INTERVAL_MS = 20_000;
/** 连续失败重试上限:达到后本轮放弃,下次图鉴变动重新计数 */
const MAX_RETRY = 5;

interface RankMeta {
  /** 已报上去的分数 */
  score: number;
  /** 上一次成功上报的时刻(频控窗口用) */
  at: number;
}

function readMeta(): RankMeta {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (raw) {
      const o = JSON.parse(raw) as Partial<RankMeta>;
      return { score: o.score ?? 0, at: o.at ?? 0 };
    }
  } catch { /* 隐私模式等:当没报过 */ }
  return { score: 0, at: 0 };
}

function writeMeta(m: RankMeta): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(m));
  } catch { /* 元数据写不进不阻断上报 */ }
}

/* ---------------- 分数 ---------------- */

/** 图鉴收集分数:全剧本 成就 + 词条 + 结局(种数) 合计;图鉴页入口也显示这个数 */
export function collectionScore(): number {
  let n = 0;
  for (const s of SCENARIOS) {
    const c = loadCollection(s.key);
    if (!c) continue;
    n += c.gloss.length + c.ach.length + Object.keys(c.endings).length;
  }
  return n;
}

/* ---------------- 环境探测与回调 Promise 化 ---------------- */

function leaderboardMgr(): TapLeaderboardManager | null {
  const t = typeof window !== 'undefined' ? window.tap : undefined;
  if (!t || typeof t.getLeaderboardManager !== 'function') return null;
  try {
    return t.getLeaderboardManager();
  } catch {
    return null;
  }
}

/** 排行榜能力是否可用(容器外/旧容器为 false,UI 据此隐藏入口) */
export function leaderboardAvailable(): boolean {
  return leaderboardMgr() !== null;
}

/**
 * 回调风格包 Promise:排行榜的回调形态是 callback.{onSuccess,onFailure},
 * 与云存档的 success/fail 不同,tapcloud 的 call() 包不了,这里单写一份。
 * 容器偶发不回调(弱网/抖动):15s 超时兜底,迟到的回调不再受理。
 */
function callRank(
  register: (cb: { onSuccess: () => void; onFailure: (code: number, msg: string) => void }) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(Object.assign(new Error('tap 排行榜 api 无响应'), { timeout: true })),
      15000,
    );
    register({
      onSuccess: () => {
        window.clearTimeout(timer);
        resolve();
      },
      onFailure: (code, msg) => {
        window.clearTimeout(timer);
        reject(new Error(`(${code}) ${msg}`));
      },
    });
  });
}

/* ---------------- 上报调度 ---------------- */

let inited = false;
let submitting = false;
let dirtyWhileSubmitting = false;
let submitTimer = 0;
let retryTimer = 0;
let retryCount = 0;

function debounceMs(): number {
  const v = (window as unknown as Record<string, unknown>).__QS_RANK_DEBOUNCE_MS__;
  return typeof v === 'number' && v >= 0 ? v : DEBOUNCE_MS;
}

function minIntervalMs(): number {
  const v = (window as unknown as Record<string, unknown>).__QS_RANK_MIN_INTERVAL__;
  return typeof v === 'number' && v >= 0 ? v : MIN_INTERVAL_MS;
}

/** 收藏变动后的入口:分数涨了就 debounce 合并上报;没涨不打扰平台 */
export function scheduleSubmit(): void {
  if (!leaderboardAvailable()) return;
  if (collectionScore() <= readMeta().score) return;
  retryCount = 0; // 有新变动,失败计数翻篇
  window.clearTimeout(submitTimer);
  submitTimer = window.setTimeout(() => { void submitNow(); }, debounceMs());
}

/**
 * 立即上报一次。返回是否已报上(或无需报)。
 * 分数没涨 / 并发中 / 不在容器里 → 不发请求;频控窗口内排到窗口边再来。
 */
async function submitNow(): Promise<boolean> {
  const mgr = leaderboardMgr();
  if (!mgr) return false;
  if (submitting) {
    dirtyWhileSubmitting = true;
    return false;
  }
  const score = collectionScore();
  const meta = readMeta();
  if (score <= meta.score) return true;
  const wait = minIntervalMs() - (Date.now() - meta.at);
  if (wait > 0) {
    window.clearTimeout(submitTimer);
    submitTimer = window.setTimeout(() => { void submitNow(); }, wait);
    return false;
  }

  submitting = true;
  try {
    await callRank((cb) => mgr.submitScores({
      scores: [{ leaderboardId: LEADERBOARD_ID, score }],
      callback: cb,
    }));
    writeMeta({ score, at: Date.now() });
    retryCount = 0;
    return true;
  } catch (e) {
    // 失败不动 meta:分数仍标着「没报上去」,压一轮重试;连输 MAX_RETRY 次本轮放弃
    console.warn('[青史志] 排行榜上报失败(下轮再试):', e instanceof Error ? e.message : e);
    if (retryCount >= MAX_RETRY) {
      console.warn('[青史志] 排行榜连续上报失败,本轮放弃(下次图鉴变动再试)');
    } else {
      retryCount += 1;
      window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(() => { void submitNow(); }, minIntervalMs());
    }
    return false;
  } finally {
    submitting = false;
    if (dirtyWhileSubmitting) {
      dirtyWhileSubmitting = false;
      scheduleSubmit();
    }
  }
}

/* ---------------- 打开榜页 ---------------- */

/** 打开容器内置排行榜页(图鉴页「收 集 榜」按钮)。失败返回 false,调用方给提示 */
export async function openBoard(): Promise<boolean> {
  const mgr = leaderboardMgr();
  if (!mgr) return false;
  try {
    await callRank((cb) => mgr.openLeaderboard({
      leaderboardId: LEADERBOARD_ID,
      collection: 'public',
      callback: cb,
    }));
    return true;
  } catch (e) {
    console.warn('[青史志] 打开排行榜失败:', e instanceof Error ? e.message : e);
    return false;
  }
}

/* ---------------- 对外入口 ---------------- */

/**
 * 启动初始化:挂诊断挂钩;容器内再注册收藏监听 + 启动补报。
 * 幂等;普通浏览器只留 __QS_RANK__(score 在本地也能算),其余 no-op。
 *
 * 调用时机要在云对账写档之前(main.ts 里紧随 initTapCloud):
 * 对账导入收藏会走 collection.write → emitChanged,监听先挂上才接得住。
 */
export function initLeaderboard(): void {
  if (inited) return;
  inited = true;
  (window as unknown as Record<string, unknown>).__QS_RANK__ = {
    score: collectionScore,
    report: scheduleSubmit,
    open: openBoard,
    meta: readMeta,
  };
  if (!leaderboardAvailable()) return;

  onCollectionChanged(() => scheduleSubmit());
  // 启动补报:历史数据(功能上线前攒下的图鉴)、上轮失败遗留、
  // 以及掉档恢复(meta 没了但图鉴还在)都靠这一笔对上
  scheduleSubmit();
  window.addEventListener('pagehide', () => {
    // 末班车:页面正在销毁,尽力报一次(不等回调,也不走调度)
    const mgr = leaderboardMgr();
    if (!mgr || submitting) return;
    const score = collectionScore();
    const meta = readMeta();
    if (score <= meta.score || Date.now() - meta.at < minIntervalMs()) return;
    try {
      mgr.submitScores({ scores: [{ leaderboardId: LEADERBOARD_ID, score }] });
    } catch { /* 尽力而为,失败由下次启动补报兜底 */ }
  });
}
