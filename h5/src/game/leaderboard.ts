/**
 * TapTap 排行榜桥(2026-11-24 接入):图鉴收集榜 + 三国心愿榜(2026-12-01 增)。
 *
 * 榜单 = 服务端经 MCP 创建并发布(图鉴收集榜 always/numeric/desc/best;
 * 心愿榜 always/numeric/desc/latest),
 * 客户端只干两件事:上报分数(submitScores)、打开容器榜页(openLeaderboard,
 * 仅图鉴收集榜用;心愿榜不在游戏里开榜页,纯当投票箱)。
 * 心愿投票:submitVote(code),编码口径见 VOTE_CODE_OTHER 上方注释。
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
 * 泛型 T = onSuccess 的载荷类型(submitScores/openLeaderboard 的回调是 unknown,load 系有具体结构)。
 */
function callRank<T = unknown>(
  register: (cb: { onSuccess: (res?: T) => void; onFailure: (code: number, msg: string) => void }) => void,
): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(Object.assign(new Error('tap 排行榜 api 无响应'), { timeout: true })),
      15000,
    );
    register({
      onSuccess: (res?: T) => {
        window.clearTimeout(timer);
        resolve(res);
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

/* ---------------- 三国心愿投票上报(2026-12-01) ---------------- */

/** 三国心愿榜客户端 ID(MCP 创建并发布;数据库 ID 24643 仅后台用) */
const VOTE_LEADERBOARD_ID = 'wupolht26e06ev8tyz';
/** 心愿上报元数据键:记「已报上去的候选编码」 */
const VOTE_META_KEY = 'qingshi.vote.rank.v1';

/**
 * 候选编码口径(2026-12-01 二拍:每人最多 3 票,单条成绩改存位掩码):
 * - 新格式:score = VOTE_MASK_MARKER | 位掩码;第 i 位(0 起)= 第 i+1 个预设候选
 *   (顺序同 sanguo-vote.ts 的 CANDIDATES),第 13 位 = 「其他」自由提名;
 * - 旧格式(二拍前的单选票,无标记位):score 直接是编码,1-13 = 预设,99 = 其他;
 * 「其他」的自由文本只留本机(qingshi.vote.v1),榜单只记编码。
 * 服务端 calc_type=latest:改投即覆盖,天然契合「每人限记三份、可随时改投」。
 */
export const VOTE_CODE_OTHER = 99;
/** 位掩码标记位:带它的 score 按掩码解码,不带的按旧版单选编码解码 */
export const VOTE_MASK_MARKER = 1 << 20;
/** 掩码里「其他」票的位 */
const VOTE_MASK_OTHER_BIT = 1 << 13;

function readVoteMeta(): number {
  try {
    const v = Number(localStorage.getItem(VOTE_META_KEY));
    return Number.isFinite(v) ? v : 0;
  } catch { return 0; }
}

/**
 * 心愿投票上报(尽力而为,不阻塞 UI):
 * 同码已报过就不再打扰平台;失败不动元数据,
 * 下次进入投票页时渲染方会带票来对一遍,自然补报。容器外 no-op。
 */
export function submitVote(code: number): void {
  if (!Number.isInteger(code) || code <= 0) return;
  if (!leaderboardAvailable()) return;
  if (readVoteMeta() === code) return;
  const mgr = leaderboardMgr();
  if (!mgr) return;
  void callRank((cb) => mgr.submitScores({
    scores: [{ leaderboardId: VOTE_LEADERBOARD_ID, score: code }],
    callback: cb,
  })).then(() => {
    try { localStorage.setItem(VOTE_META_KEY, String(code)); } catch { /* 元数据写不进无碍 */ }
  }).catch((e) => {
    console.warn('[青史志] 心愿投票上报失败(下次进投票页补报):', e instanceof Error ? e.message : e);
  });
}

/* ---------------- 心愿榜票型拉取(2026-12-01) ---------------- */

/** 票型:总票数 + 各候选编码票数 */
export interface VoteTally {
  total: number;
  counts: Map<number, number>;
}

/** 单页 200 条,最多翻 10 页(2000 票封顶,超出部分不计,防接口被拖垮) */
const VOTE_TALLY_PAGE_CAP = 10;
/** 票型缓存 TTL:投票后强制刷新,平时 30s 内复用 */
const VOTE_TALLY_TTL_MS = 30_000;
let voteTallyCache: { tally: VoteTally; at: number } | null = null;

/**
 * 拉取心愿榜票型(公开榜全量分页聚合)。
 * 容器外/旧容器无 loadLeaderboardScores/拉取失败 → null,调用方静默降级。
 * force=true 跳过缓存(投票后立即刷新票型)。
 */
export async function loadVoteTally(force = false): Promise<VoteTally | null> {
  const mgr = leaderboardMgr();
  if (!mgr || typeof mgr.loadLeaderboardScores !== 'function') return null;
  if (!force && voteTallyCache && Date.now() - voteTallyCache.at < VOTE_TALLY_TTL_MS) {
    return voteTallyCache.tally;
  }
  const load = mgr.loadLeaderboardScores.bind(mgr);
  const counts = new Map<number, number>();
  let total = 0;
  let token: string | undefined;
  try {
    for (let page = 0; page < VOTE_TALLY_PAGE_CAP; page += 1) {
      const res = await callRank<TapLeaderboardScoresRes>((cb) => load({
        leaderboardId: VOTE_LEADERBOARD_ID,
        continuationToken: token,
        maxSize: 200,
        collection: 'public',
        callback: cb,
      }));
      for (const s of res?.scores ?? []) {
        const raw = Math.trunc(s.score);
        if (!Number.isInteger(raw) || raw <= 0) continue;
        if (raw & VOTE_MASK_MARKER) {
          // 新格式:位掩码,每位一票;空掩码(心愿全撤了)整票不计
          const mask = raw & ~VOTE_MASK_MARKER;
          if (mask === 0) continue;
          total += 1;
          for (let i = 0; i < 13; i += 1) {
            if (mask & (1 << i)) counts.set(i + 1, (counts.get(i + 1) ?? 0) + 1);
          }
          if (mask & VOTE_MASK_OTHER_BIT) counts.set(VOTE_CODE_OTHER, (counts.get(VOTE_CODE_OTHER) ?? 0) + 1);
        } else {
          // 旧格式:单选编码 1-13 / 99
          counts.set(raw, (counts.get(raw) ?? 0) + 1);
          total += 1;
        }
      }
      if (!res?.isTruncated || !res.nextContinuationToken) break;
      token = res.nextContinuationToken;
    }
  } catch (e) {
    console.warn('[青史志] 心愿榜票型拉取失败:', e instanceof Error ? e.message : e);
    return null;
  }
  const tally: VoteTally = { total, counts };
  voteTallyCache = { tally, at: Date.now() };
  return tally;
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
    vote: submitVote,
    voteMeta: readVoteMeta,
    tally: loadVoteTally,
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
