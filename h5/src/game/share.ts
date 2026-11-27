/**
 * TapTap 分享桥(2026-11-25 接入)。
 *
 * 运行环境:同 tapcloud/leaderboard —— 容器注入全局 tap,本模块特性探测
 * showShareboard;普通浏览器全部降级 no-op,UI 侧不渲染分享入口。
 *
 * 模版(2026-11-25 经 MCP 创建,均已审核通过;文案 ≤ 21 UTF-8 字节的平台限制):
 * - 通用「执笔改写青史」 —— 主菜单次级项「分 享」
 * - 结局「另一种结局」   —— 结局结算弹框「分 享」,sceneParam 带剧本/结局信息
 *
 * 回调口径:
 * - showShareboard 是 success/fail 风格(与云存档同款),且回调只代表
 *   「面板拉起来了」,不代表分享成功;
 * - 分享结果走 tap.onShareMessage(全局只挂一次,成功 toast 由调用方给)。
 *
 * sceneParam 接收:经分享卡片进入时,getEnterOptionsSync().query.sceneParam
 * 有值(冷/热启动通用,≥1.7.0)。解析后只留一句来源提示(2026-11-25 拍板:
 * 不自动跳页 —— 去哪由玩家定,自动进对局太激进),并留 __QS_SHARE__ 诊断。
 *
 * 测试挂钩:__QS_SHARE__ = { general, ending, param, available }。
 */

/** 通用分享模版代码(「执笔改写青史」) */
const TEMPLATE_GENERAL = 'ST1795578990734Q3RF6YXNK';
/** 结局分享模版代码(「另一种结局」) */
const TEMPLATE_ENDING = 'ST17955789909458GZEJGASM';

/** 结局分享带过去的场景参数(接收方拿到的就是这个) */
export interface ShareParam {
  v?: number;
  /** 剧本 key(如 lisi) */
  scen?: string;
  /** 结局键(E1 或 E1:wuyan) */
  ending?: string;
  /** 结局名(展示用) */
  name?: string;
  /** 印(循史/苟活/…) */
  seal?: string;
}

/* ---------------- 环境探测与回调 Promise 化 ---------------- */

function tapShare(): TapGlobal | null {
  const t = typeof window !== 'undefined' ? window.tap : undefined;
  if (!t || typeof t.showShareboard !== 'function') return null;
  return t;
}

/** 分享能力是否可用(容器外/旧容器为 false,UI 据此隐藏入口) */
export function shareAvailable(): boolean {
  return tapShare() !== null;
}

/**
 * 回调风格包 Promise:showShareboard 是 success/fail 风格,
 * 容器偶发不回调(弱网/抖动):15s 超时兜底(对齐 tapcloud 的同名守卫)。
 */
function callShare(opts: TapShareboardOpts): Promise<void> {
  const t = tapShare();
  const show = t?.showShareboard;
  if (!t || !show) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(Object.assign(new Error('tap 分享 api 无响应'), { timeout: true })),
      15000,
    );
    show.call(t, {
      ...opts,
      success: () => {
        window.clearTimeout(timer);
        resolve();
      },
      fail: (err: { errMsg?: string }) => {
        window.clearTimeout(timer);
        reject(new Error(err?.errMsg ?? 'showShareboard failed'));
      },
    });
  });
}

/* ---------------- 拉起分享面板 ---------------- */

/** 通用分享(主菜单「分 享」)。返回面板是否拉起成功 */
export async function shareGeneral(): Promise<boolean> {
  if (!shareAvailable()) return false;
  try {
    await callShare({ templateId: TEMPLATE_GENERAL });
    return true;
  } catch (e) {
    console.warn('[青史志] 拉起分享面板失败:', e instanceof Error ? e.message : e);
    return false;
  }
}

/** 结局分享(结局结算弹框「分 享」):sceneParam 带剧本/结局,接收方可溯源 */
export async function shareEnding(p: { scen: string; ending: string; name: string; seal: string }): Promise<boolean> {
  if (!shareAvailable()) return false;
  try {
    await callShare({
      templateId: TEMPLATE_ENDING,
      sceneParam: JSON.stringify({ v: 1, scen: p.scen, ending: p.ending, name: p.name, seal: p.seal } satisfies ShareParam),
    });
    return true;
  } catch (e) {
    console.warn('[青史志] 拉起分享面板失败:', e instanceof Error ? e.message : e);
    return false;
  }
}

/* ---------------- sceneParam 接收 ---------------- */

let incoming: ShareParam | null = null;

function parseParam(raw: string): ShareParam | null {
  try {
    const o: unknown = JSON.parse(raw);
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    const p = o as Record<string, unknown>;
    const out: ShareParam = {};
    if (typeof p.v === 'number') out.v = p.v;
    if (typeof p.scen === 'string') out.scen = p.scen;
    if (typeof p.ending === 'string') out.ending = p.ending;
    if (typeof p.name === 'string') out.name = p.name;
    if (typeof p.seal === 'string') out.seal = p.seal;
    return out.scen || out.name ? out : null;
  } catch {
    return null;
  }
}

/** 经分享卡片进入时的来源参数(只读不清);没有则为 null */
export function peekShareParam(): ShareParam | null {
  return incoming;
}

/* ---------------- 对外入口 ---------------- */

export interface InitShareOpts {
  /** 分享成功(onShareMessage.success)时的回调,参数为渠道(可能缺省) */
  onShared?: (channel?: string) => void;
}

/**
 * 启动初始化:挂诊断挂钩;容器内再 —— 显式打开容器菜单的分享面板、
 * 挂一次分享结果监听、解析启动参数里的 sceneParam。幂等;
 * 普通浏览器只留 __QS_SHARE__(available=false),其余 no-op。
 */
export function initShare(opts: InitShareOpts = {}): void {
  (window as unknown as Record<string, unknown>).__QS_SHARE__ = {
    general: shareGeneral,
    ending: shareEnding,
    param: peekShareParam,
    available: shareAvailable,
  };
  const t = tapShare();
  if (!t) return;

  // 容器用户菜单里的分享面板:显式对齐为「开」(平台默认开,防御旧容器被关过)
  try {
    t.setShareboardHidden?.({ hidden: false });
  } catch { /* 老容器没有这个接口:跳过 */ }

  // 分享结果监听(全局一次):成功交给调用方(toast);失败/取消是常态,静默
  try {
    t.onShareMessage?.({
      success: (res) => opts.onShared?.(res?.channel),
      fail: () => { /* 取消或失败:静默 */ },
    });
  } catch { /* 老容器:跳过 */ }

  // 经分享卡片进入:解析 sceneParam(冷/热启动通用)
  try {
    const o = t.getEnterOptionsSync?.();
    const sp = o?.query?.sceneParam;
    if (typeof sp === 'string' && sp) incoming = parseParam(sp);
  } catch { /* 老容器没有 getEnterOptionsSync:跳过 */ }
}
