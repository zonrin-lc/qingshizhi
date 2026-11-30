/**
 * 朝代分桶缩略图切换(存档页/图鉴页共用,2026-11-25)。
 *
 * 汉七本开卷后剧本到了十二本,一排放不下;缩略图按朝代分桶,
 * 顶部朝代签(秦/汉,随数据自动出现)切桶,一次只显一桶;
 * 切签同时选中该朝第一本(2026-11-28 拍板),调用方整页跟着换。
 *
 * 非当前桶的缩略图不拆 DOM,只加 hidden——计数小字(.stab__cnt)照常落地,
 * 存档/图鉴链路测试按「12 枚页签全在」断言,读屏也能找到全部页签。
 *
 * 一桶放不下整行时横向滑动(2026-11-28 拍板):行内等宽不收缩,溢出靠滚;
 * 可滑提示用两端渐隐(is-scrollable),滚到端点撤对应侧(at-start/at-end),
 * 由行内 scroll/ResizeObserver 维护,秦桶放得下时不会出现渐隐。
 */
import { SCENARIOS, type ScenarioMeta } from '../data/scenarios';
import { coverOf } from '../data/covers';
import { el, lbl } from './kit';

export interface ThumbRef {
  tab: HTMLButtonElement;
  cnt: HTMLElement;
}

export interface DynastyThumbsHandle {
  root: HTMLElement;
  /** 选中剧本变化时调用:is-on 归位,朝代签自动切到该剧本所在桶 */
  mark(key: string): void;
  /** 每枚缩略图的引用(供调用方写计数小字/自查) */
  thumbs: Map<string, ThumbRef>;
}

/** meta.dynasty 缺省视为秦(与选择页 scenOfDynasty 同口径) */
function dynOf(sc: ScenarioMeta): string {
  return sc.dynasty ?? '秦';
}

export function dynastyThumbs(opts: {
  selected: string;
  onPick: (key: string) => void;
}): DynastyThumbsHandle {
  const root = el('div', 'saves__thumbs');

  // 按朝代分桶,保持 SCENARIOS 出场序;未开卷朝代没有剧本,不会出空签
  const buckets = new Map<string, ScenarioMeta[]>();
  for (const sc of SCENARIOS) {
    const dyn = dynOf(sc);
    const list = buckets.get(dyn) ?? [];
    list.push(sc);
    buckets.set(dyn, list);
  }

  const thumbs = new Map<string, ThumbRef>();
  const rows = new Map<string, HTMLElement>();
  const tabs = new Map<string, HTMLButtonElement>();
  let curDyn = '';

  const activate = (dyn: string): void => {
    curDyn = dyn;
    for (const [d, row] of rows) row.hidden = d !== dyn;
    for (const [d, t] of tabs) t.classList.toggle('is-on', d === dyn);
  };

  // 只有一个朝代时不占一行签位
  if (buckets.size > 1) {
    const tabRow = el('div', 'saves__dyntabs');
    for (const dyn of buckets.keys()) {
      const t = el('button', 'saves__dyntab', dyn) as HTMLButtonElement;
      t.type = 'button';
      t.dataset.dyn = dyn;
      t.addEventListener('click', () => {
        // 2026-11-28 拍板:切朝代签不只是换桶——直接选中该朝第一本,
        // 立绘卡/右栏列表跟着切过去(重按当前朝代的签不扰动选中)
        if (dyn === curDyn) return;
        activate(dyn);
        const first = buckets.get(dyn)?.[0];
        if (first) opts.onPick(first.key);
      });
      tabs.set(dyn, t);
      tabRow.append(t);
    }
    root.append(tabRow);
  }

  for (const [dyn, list] of buckets) {
    const row = el('div', 'saves__dynrow');
    row.dataset.dyn = dyn;
    for (const sc of list) {
      // 保留 stab/stab__cnt 类名:存档/图鉴链路测试据此找页签与计数
      const tab = el('button', 'stab') as HTMLButtonElement;
      tab.type = 'button';
      tab.title = sc.name;
      tab.dataset.key = sc.key;
      const img = el('img', 'stab__img') as HTMLImageElement;
      img.src = coverOf(sc.key);
      img.alt = sc.protag;
      img.draggable = false;
      const cnt = lbl('', 'stab__cnt');
      tab.append(img, cnt);
      tab.addEventListener('click', () => opts.onPick(sc.key));
      thumbs.set(sc.key, { tab, cnt });
      row.append(tab);
    }
    rows.set(dyn, row);
    root.append(row);
  }

  // 可滑渐隐:内容宽于行才开 is-scrollable;滚到端点撤对应侧渐隐。
  // 行可能还藏着(display:none 时尺寸为 0),显隐/挂载后由 ResizeObserver 与 rAF 复查。
  const updateFade = (row: HTMLElement): void => {
    const over = row.scrollWidth - row.clientWidth > 1;
    row.classList.toggle('is-scrollable', over);
    row.classList.toggle('at-start', !over || row.scrollLeft <= 1);
    row.classList.toggle('at-end', !over || row.scrollLeft + row.clientWidth >= row.scrollWidth - 1);
  };
  for (const row of rows.values()) {
    row.addEventListener('scroll', () => updateFade(row), { passive: true });
    new ResizeObserver(() => updateFade(row)).observe(row);
    requestAnimationFrame(() => updateFade(row));
  }

  const mark = (key: string): void => {
    const sc = SCENARIOS.find((s) => s.key === key);
    if (sc) {
      const dyn = dynOf(sc);
      if (dyn !== curDyn) activate(dyn);
    }
    for (const [k, t] of thumbs) t.tab.classList.toggle('is-on', k === key);
  };
  mark(opts.selected);

  return { root, mark, thumbs };
}
