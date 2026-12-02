/**
 * 结局端倪（提示）派生 —— 从剧本数据反推各结局的达成路径。
 *
 * 数据源（与 prot/engine.js 的判定口径一一对应）：
 * - 事件选项的 `to`：对象 {ending, variant} 或条件分支数组 [{if, to}]（resolveTo）；
 * - ENDING_RULES：终局之择（decide 节点）按路线/条件裁定（_matchEndingRule）；
 * - ENDINGS[id].devMin/devMax：印章分流的偏离区间；
 * - 死亡拦截：危机触顶 → E8（戒心≥70 为 zuzhu 族诛，否则 cike），
 *   ILLNESS.death → 病殁变体；
 * - 全局规则：三维 T3 + 偏离≥46 → E14。
 *
 * 条件键的措辞与 engine.check 的词表对齐（flag/anyflag/weijiMax/zgMax/档位 Tn…），
 * flag 一律回溯到「哪个事件的哪个选项埋下的」，不说内部代号。
 */

import engine from '@engine';
import type { ScenarioData } from '../../types/scenario';

/** 结局键：本体 'E6'，变体 'E8:baobing' */
export type EndingKey = string;

interface PathHit {
  /** 章节题签，如「第五章」 */
  chap: string;
  /** 事件标题 */
  ev: string;
  /** 选项文案 */
  opt: string;
  /** 选项硬门槛 */
  req?: Record<string, unknown>;
  /** 条件分支的 if（to 为数组时） */
  branchIf?: Record<string, unknown>;
}

interface LooseTo {
  ending?: string;
  variant?: string;
  decide?: boolean;
}

interface LooseOption {
  t?: string;
  req?: Record<string, unknown>;
  eff?: { flags?: string[] };
  to?: string | LooseTo | { if?: Record<string, unknown>; to?: LooseTo | string }[];
  decide?: boolean;
}

interface LooseEvent {
  id?: string;
  title?: string;
  options?: LooseOption[];
}

interface LooseRule {
  route?: string;
  req?: Record<string, unknown>;
  devMin?: number;
  devMax?: number;
  ending?: string;
  variant?: string;
  pri?: number;
}

/* 档位/全局结局规则/死亡阈值一律取引擎导出面(tierValueFor / GLOBAL_ENDING_RULES /
 * DEATH),本文件不保留任何规则数值副本——引擎调整口径时,端倪提示自动跟随(SPEC 单一实现)。 */

/** 印章通用兜底语：某结局找不到任何路径记录时的方向性提示 */
const SEAL_FALLBACK: Record<string, string> = {
  循史: '循正史而行，少作违逆史书的选择',
  苟活: '放下执念，全身而退',
  稳健: '改写局部，而不倾覆大局',
  逆天: '需改流之势（偏离≥46），行逆天之事',
  败局: '穷途末路，诸般皆空',
};

export function buildEndingHints(data: ScenarioData): Map<EndingKey, string[]> {
  const names = data.ATTR_NAMES as Record<string, string>;
  const amax: Record<string, number> = {};
  for (const a of data.ATTRS ?? []) amax[a.k] = a.max ?? 100;

  /** 档位数值:引擎 tierValueFor 单一实现(卡池口径含在引擎内) */
  const tierVal = (k: string, n: number): number => engine.tierValueFor(data, k, n);

  /* ---------- 扫全部事件：flag 埋点 + 结局路径 ---------- */
  const chapters = (data.CHAPTERS ?? []) as unknown as { title?: string; events?: LooseEvent[] }[];
  const flagSetters = new Map<string, { chap: string; ev: string; opt: string }>();
  const paths = new Map<EndingKey, PathHit[]>();
  const addPath = (key: EndingKey, hit: PathHit): void => {
    const arr = paths.get(key) ?? [];
    arr.push(hit);
    paths.set(key, arr);
  };
  const walkTo = (
    to: LooseOption['to'],
    hit: Omit<PathHit, 'branchIf'>,
    branchIf?: Record<string, unknown>,
  ): void => {
    if (to == null || typeof to === 'string') return;
    if (Array.isArray(to)) {
      for (const b of to) walkTo(b.to, hit, b.if);
      return;
    }
    if (to.ending) {
      const key = to.variant ? `${to.ending}:${to.variant}` : to.ending;
      addPath(key, { ...hit, branchIf });
    }
  };
  const scanEvents = (evs: LooseEvent[] | undefined, chap: string): void => {
    for (const e of evs ?? []) {
      const evTitle = e.title ?? e.id ?? '某处';
      for (const o of e.options ?? []) {
        for (const f of o.eff?.flags ?? []) {
          if (!flagSetters.has(f)) flagSetters.set(f, { chap, ev: evTitle, opt: o.t ?? '' });
        }
        walkTo(o.to, { chap, ev: evTitle, opt: o.t ?? '', req: o.req });
      }
    }
  };
  chapters.forEach((ch, ci) => {
    const chap = (ch.title ?? `第${ci + 1}章`).split('｜')[0]!.trim();
    scanEvents(ch.events, chap);
  });
  scanEvents((data.RANDOM_EVENTS ?? []) as unknown as LooseEvent[], '际遇');
  const crisis = (data as unknown as Record<string, unknown>).CRISIS_EVENTS as Record<string, LooseEvent> | undefined;
  for (const [k, v] of Object.entries(crisis ?? {})) scanEvents([v], `危机 · ${k}`);

  /* ---------- 条件措辞 ---------- */
  const setterText = (f: string, bare?: boolean): string => {
    const s = flagSetters.get(f);
    if (!s) return '需特定机缘';
    const core = `「${s.ev}」择「${s.opt}」`;
    return bare ? core : `先历${core}`;
  };
  const condPhrases = (cond: Record<string, unknown> | undefined): string[] => {
    const out: string[] = [];
    for (const [k, v] of Object.entries(cond ?? {})) {
      if (k === 'flag') out.push(setterText(String(v)));
      else if (k === 'notflag') out.push(`未曾历${setterText(String(v), true)}`);
      else if (k === 'anyflag') out.push(`先历其一：${(v as string[]).map((f) => setterText(f, true)).join('；或 ')}`);
      else if (k === 'weijiMax') out.push(`危机≤${v}`);
      else if (k === 'weijiMin') out.push(`危机≥${v}`);
      else if (k === 'junxinMax') out.push(`君心≤${v}`);
      else if (k === 'quanshiMax') out.push(`权势≤${v}`);
      else if (k === 'zgMax') out.push(`戒心≤${v}`);
      else if (k === 'caifuMin') out.push(`财富≥${v}`);
      else if (k === 'devMin') out.push(`偏离≥${v}`);
      else if (k === 'devMax') out.push(`偏离≤${v}`);
      else if (k === 'minChapter') out.push(`入局已深（第${Number(v) + 1}章后）`);
      else if (/T$/.test(k) && names[k.slice(0, -1)]) {
        out.push(`${names[k.slice(0, -1)]}≥${tierVal(k.slice(0, -1), Number(v))}`);
      } else if (names[k]) out.push(`${names[k]}≥${v}`);
    }
    return out;
  };
  const condSuffix = (...conds: (Record<string, unknown> | undefined)[]): string => {
    const ph = [...new Set(conds.flatMap((c) => condPhrases(c)))];
    return ph.length ? `（${ph.join(' · ')}）` : '';
  };

  /* ---------- 组装 ---------- */
  const out = new Map<EndingKey, string[]>();
  const push = (key: EndingKey, line: string): void => {
    const arr = out.get(key) ?? [];
    if (!arr.includes(line)) arr.push(line);
    out.set(key, arr);
  };

  // 1) 选项直达路径
  for (const [key, hits] of paths) {
    for (const h of hits.slice(0, 3)) {
      push(key, `于「${h.chap} · ${h.ev}」择「${h.opt}」${condSuffix(h.req, h.branchIf)}`);
    }
  }

  // 2) 终局规则（路线裁定）
  const routes = (data as unknown as Record<string, unknown>).ROUTES as
    | { name: string; need?: Record<string, number>; avoid?: Record<string, number>; caifuPct?: number }[]
    | undefined;
  const routeText = (name: string): string => {
    const r = (routes ?? []).find((x) => x.name === name);
    if (!r) return `「${name}」之路`;
    const parts: string[] = [];
    for (const [k, n] of Object.entries(r.need ?? {})) parts.push(`${names[k] ?? k}≥${tierVal(k, n)}`);
    for (const [k, n] of Object.entries(r.avoid ?? {})) parts.push(`${names[k] ?? k}<${tierVal(k, n)}`);
    if (r.caifuPct != null) parts.push(`财富≥${Math.round((amax.caifu ?? 100) * r.caifuPct / 100)}`);
    return `「${name}」之路${parts.length ? `（${parts.join('，')}）` : ''}`;
  };
  const rules = ((data as unknown as Record<string, unknown>).ENDING_RULES as LooseRule[] | undefined) ?? [];
  for (const r of rules) {
    if (!r.ending) continue;
    const key = r.variant ? `${r.ending}:${r.variant}` : r.ending;
    const parts: string[] = [];
    if (r.route) parts.push(`终局按${routeText(r.route)}裁定`);
    if (r.devMin != null) parts.push(`偏离≥${r.devMin}`);
    if (r.devMax != null) parts.push(`偏离≤${r.devMax}`);
    const cond = condPhrases(r.req);
    const tail = [...parts, ...cond].join(' · ');
    push(key, tail ? `终局之择：${tail}` : '行至终局之择');
  }

  /* 3) 全局 E14(文武双全):定义与规则内置于引擎 GLOBAL_ENDING_RULES,12 本自动继承
   * (单本 json 不重复定义,故这里不能再判 data.ENDINGS.E14——那是死分支,提示曾因此缺失)。 */
  const e14Rule = engine.GLOBAL_ENDING_RULES.find((r) => r.ending === 'E14');
  if (e14Rule) {
    const parts: string[] = [];
    for (const [k, n] of Object.entries(e14Rule.req ?? {})) {
      if (k.endsWith('T') && names[k.slice(0, -1)]) parts.push(`${names[k.slice(0, -1)]}≥${tierVal(k.slice(0, -1), n)}`);
    }
    if (e14Rule.devMin != null) parts.push(`偏离≥${e14Rule.devMin}`);
    push('E14', `终局之择:${parts.join(' · ')}`);
  }

  // 4) 死亡拦截（危机触顶 / 病殁;阈值取引擎 DEATH 常数）
  const ill = (data.ILLNESS ?? {}) as Record<string, unknown>;
  const illDeath = ill.death as { ending?: string; variant?: string } | undefined;
  if (illDeath?.ending) {
    const key = illDeath.variant ? `${illDeath.ending}:${illDeath.variant}` : illDeath.ending;
    push(key, '沉疴不治：染病后未得医治，病殁而终');
  }
  push('E8:zuzhu', `危局败亡：危机触顶，且戒心炽盛（≥${engine.DEATH.ZG_ZUZHU}）`);
  push('E8:cike', '危局败亡：危机触顶而殁');

  // 5) 结局条目上的偏离区间（印章分流口径）
  for (const [id, def] of Object.entries(data.ENDINGS)) {
    const d = def as { devMin?: number; devMax?: number };
    if (d.devMin != null) push(id, `需偏离≥${d.devMin}（改流之势）`);
    if (d.devMax != null) push(id, `需偏离≤${d.devMax}（循史之姿）`);
  }

  // 6) 兜底：没有路径的结局给方向性一句话
  const keys = new Set<string>();
  for (const [id, def] of Object.entries(data.ENDINGS)) {
    keys.add(id);
    for (const vk of Object.keys(def.variants ?? {})) keys.add(`${id}:${vk}`);
  }
  for (const key of keys) {
    if (out.get(key)?.length) continue;
    const base = key.split(':')[0]!;
    const seal = (data.ENDINGS[base] as { seal?: string } | undefined)?.seal ?? '';
    const dir = SEAL_FALLBACK[seal] ?? '散落于歧路之间';
    push(key, key.includes(':') ? `${dir}；乃是「${base}」局的另一种收束` : dir);
  }

  // 封顶 4 行：顺序即优先级（选项路径 → 终局规则 → 死亡拦截 → 偏离注记）
  for (const [key, arr] of out) {
    if (arr.length > 4) out.set(key, arr.slice(0, 4));
  }
  return out;
}
