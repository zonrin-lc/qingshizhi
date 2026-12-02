/**
 * 三国心愿投票页(2026-12-01 用户拍板;同日二拍:每人最多三票、票型只留进度条)。
 *
 * 三国尚未开卷,选择页右列不再挂朝代预告页,而是挂「心愿投票」:
 * 玩家从预设候选人里点选最希望先出剧本的人物,也可在「其他」里自由提名。
 *
 * 交互口径(拍板):
 * - 多选,每人最多 3 份候选人心愿,点卡切换选中,可反复改;「其他」是非必填的
 *   自由提名,不占三份额度(2026-12-01 三拍),需点「记下心愿」提交(提名文本
 *   只留本机,榜单计入「其他」票);
 * - 心愿落两处:本机 localStorage(qingshi.vote.v1,界面态) +
 *   服务端「三国剧本心愿榜」(leaderboard.submitVote,score=位掩码编码,
 *   calc_type=latest,改投即覆盖,开发者拉榜统计;编码口径见 leaderboard.ts
 *   VOTE_MASK_MARKER 上方注释);容器外(普通浏览器)上报自动 no-op;
 * - 投过票的玩家可见当前票型(loadVoteTally 拉公开榜全量分页聚合,
 *   每行只落人名 + 进度条,自己的心愿行高亮);未投只见「投递后可见」;
 * - 卡面只落人物名+副题引文,不展示剧本次级标题;
 * - 文案固定「每人限记三份心愿,可随时改投」。
 *
 * 视觉对齐朝代预告页(teaser):题头(大字+年代+英文+金线)/定位句/卡片网格,
 * 样式见 styles/vote.css。
 */
import { el, lbl, btn, toast, meter, clear } from './kit';
import { sfx } from '../game/sfx';
import { submitVote, loadVoteTally, VOTE_CODE_OTHER, VOTE_MASK_MARKER, type VoteTally } from '../game/leaderboard';

interface Candidate {
  /** 人物名 */
  name: string;
  /** 四字剧名(「××之局」;2026-12-01 拍板不在卡面展示,仅留数据备开卷用) */
  title: string;
  /** 副题引文(含书名号,直接展示) */
  quote: string;
}

/** 预设候选人(2026-12-01 用户给定,顺序即展示顺序) */
const CANDIDATES: Candidate[] = [
  { name: '诸葛亮', title: '出师之局', quote: '「鞠躬尽瘁,死而后已」' },
  { name: '关羽', title: '威震之局', quote: '「威震华夏,兵败麦城」' },
  { name: '赵云', title: '长坂之局', quote: '「一身是胆,两扶幼主」' },
  { name: '周瑜', title: '赤壁之局', quote: '「羽扇纶巾,既生瑜何生亮」' },
  { name: '姜维', title: '继志之局', quote: '「吾计不成,乃天命也」' },
  { name: '司马懿', title: '隐忍之局', quote: '「鹰视狼顾,十年磨一剑」' },
  { name: '郭嘉', title: '遗计之局', quote: '「天生郭奉孝,早逝遗辽东」' },
  { name: '荀彧', title: '王佐之局', quote: '「王佐之才,空盒之悲」' },
  { name: '贾诩', title: '乱武之局', quote: '「毒士自保,算无遗策」' },
  { name: '吕布', title: '辕门之局', quote: '「人中吕布,马中赤兔」' },
  { name: '张角', title: '苍天之局', quote: '「苍天已死,黄天当立」' },
  { name: '蔡琰', title: '归汉之局', quote: '「胡笳十八拍,悲愤两行诗」' },
  { name: '甄宓', title: '洛水之局', quote: '「翩若惊鸿,婉若游龙」' },
];

/** 「其他」提名的 pick 取值(与候选人名不可撞车) */
const OTHER_PICK = '其他';

/** 每人最多心愿份数(2026-12-01 二拍) */
const MAX_PICKS = 3;

const LS_KEY = 'qingshi.vote.v1';

/**
 * 心愿集→榜单位掩码:第 i 位(0 起)= 第 i+1 个候选,第 13 位 = 其他,
 * 再或上 VOTE_MASK_MARKER 与旧版单选编码区分。空集返回 0(不上报)。
 */
function voteMaskOf(picks: string[]): number {
  let mask = 0;
  for (const p of picks) {
    if (p === OTHER_PICK) { mask |= 1 << 13; continue; }
    const i = CANDIDATES.findIndex((c) => c.name === p);
    if (i >= 0) mask |= 1 << i;
  }
  return mask === 0 ? 0 : (mask | VOTE_MASK_MARKER);
}

interface VoteState {
  /** 当前心愿:候选人名 / OTHER_PICK,最多 MAX_PICKS 份;空数组 = 未投 */
  picks: string[];
  /** 「其他」提名的文本 */
  other: string;
}

/** 读心愿;坏数据回退为未投。兼容旧版单选格式 { pick: string }(2026-12-01 二拍前) */
function loadVote(): VoteState {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { picks: [], other: '' };
    const v = JSON.parse(raw) as { picks?: unknown; pick?: unknown; other?: unknown };
    let picks: string[] = [];
    if (Array.isArray(v.picks)) {
      picks = v.picks.filter((p): p is string => typeof p === 'string' && p !== '');
    } else if (typeof v.pick === 'string' && v.pick) {
      picks = [v.pick]; // 旧格式迁移
    }
    // 只认当前候选人/其他,去重;候选人封顶 MAX_PICKS,「其他」不占份额(2026-12-01 三拍)
    picks = [...new Set(picks)]
      .filter((p) => p === OTHER_PICK || CANDIDATES.some((c) => c.name === p));
    picks = [...picks.filter((p) => p !== OTHER_PICK).slice(0, MAX_PICKS),
      ...picks.filter((p) => p === OTHER_PICK)];
    return { picks, other: typeof v.other === 'string' ? v.other : '' };
  } catch {
    return { picks: [], other: '' };
  }
}

/** 写心愿(带时间戳,备查) */
function saveVote(state: VoteState): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({ ...state, ts: Date.now() }));
  } catch {
    /* 隐私模式等场景写不进就静默,界面态仍照常 */
  }
}

/** 渲染三国心愿投票面板 */
export function renderSanguoVote(): HTMLElement {
  const root = el('div', 'vote');
  const state = loadVote();

  // ① 题头:朝代大字 + 年代/英文 + 金线(对齐 teaser)
  const head = el('div', 'vote__head');
  head.append(el('span', 'vote__glyph', '三国'));
  const meta = el('div', 'vote__meta');
  meta.append(
    lbl('220 — 280 · 六十年', 'vote__era'),
    lbl('T H R E E   K I N G D O M S', 'vote__en'),
  );
  head.append(meta, el('i', 'vote__hline'));
  root.append(head);

  // ② 定位句
  const lede = el('p', 'vote__lede');
  lede.append(
    document.createTextNode('汉室既倾,'),
    el('b', 'vote__hi', '三分天下'),
    document.createTextNode('——此卷考据中,你心愿谁先开卷?'),
  );
  root.append(lede);
  root.append(lbl(`每人限记${MAX_PICKS === 3 ? '三' : MAX_PICKS}份心愿,可随时改投`, 'vote__note'));

  /** 心愿变动后的统一收尾:存档 + 上报(空集不上报)+ 重绘选中态 + 强制刷票型 */
  const commit = (): void => {
    saveVote(state);
    const mask = voteMaskOf(state.picks);
    if (mask) submitVote(mask);
    apply();
    refreshTally(true);
  };

  /** 切换一份心愿;候选人满 3 份且是新增 → 提示并不动。
   *  「其他」是非必填的附加提名(2026-12-01 三拍),不占三份心愿额度、不受上限拦截 */
  const togglePick = (key: string): void => {
    const i = state.picks.indexOf(key);
    if (i >= 0) {
      state.picks.splice(i, 1);
    } else {
      const candCount = state.picks.filter((p) => p !== OTHER_PICK).length;
      if (key !== OTHER_PICK && candCount >= MAX_PICKS) {
        toast(root, `每人限记三份心愿,先点掉一份再换(「其他」提名不占份额)`, true);
        return;
      }
      state.picks.push(key);
    }
    commit();
  };

  // ③ 候选卡网格 + 「其他」提名卡
  const grid = el('div', 'vote__grid');
  const cardEls = new Map<string, HTMLElement>();
  const apply = (): void => {
    for (const [key, card] of cardEls) {
      card.classList.toggle('is-pick', state.picks.includes(key));
    }
  };

  for (const c of CANDIDATES) {
    const card = el('div', 'vote__card');
    card.setAttribute('role', 'button');
    card.tabIndex = 0;
    const fire = (): void => {
      sfx.play('click');
      togglePick(c.name);
    };
    card.addEventListener('click', fire);
    // 键盘可达:Enter / Space
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fire(); }
    });
    const body = el('div', 'vote__cbody');
    body.append(
      lbl(c.name, 'vote__cname'),
      lbl(c.quote, 'vote__cquote'),
    );
    card.append(body);
    cardEls.set(c.name, card);
    grid.append(card);
  }

  // 「其他」提名卡:点卡面切换「其他」票(点输入框不触发),输入框 + 提交在网格下方的提交行
  const otherCard = el('div', 'vote__card vote__card--other');
  const obody = el('div', 'vote__cbody');
  const otherInput = el('input', 'vote__oinput') as HTMLInputElement;
  otherInput.type = 'text';
  otherInput.maxLength = 12;
  otherInput.placeholder = '提名其他人物…';
  otherInput.value = state.other;
  obody.append(lbl('其他', 'vote__cname'), otherInput);
  otherCard.append(obody);
  otherCard.setAttribute('role', 'button');
  otherCard.tabIndex = 0;
  otherCard.addEventListener('click', (e) => {
    if (e.target === otherInput) return;
    sfx.play('click');
    togglePick(OTHER_PICK);
  });
  otherCard.addEventListener('keydown', (e) => {
    if (e.target === otherInput) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePick(OTHER_PICK); }
  });
  cardEls.set(OTHER_PICK, otherCard);
  grid.append(otherCard);
  root.append(grid);

  // ④ 「其他」提交行
  const orow = el('div', 'vote__orow');
  const submitOther = (): void => {
    const text = otherInput.value.trim();
    if (!text) {
      toast(root, '先写下想提名的人物', true);
      return;
    }
    state.other = text;
    // 「其他」不占三份心愿额度:满员也能提名
    if (!state.picks.includes(OTHER_PICK)) state.picks.push(OTHER_PICK);
    commit();
    toast(root, `心愿已记:「${text}」`, true);
  };
  orow.append(
    btn('记下心愿', { onClick: submitOther, variant: 'primary', cls: 'vote__obtn' }),
    lbl('自由提名不计入三份心愿,与预设票同权', 'vote__ohint'),
  );
  otherInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submitOther(); }
    e.stopPropagation();
  });
  root.append(orow);

  // ⑤ 心愿榜票型(投过票的玩家可见;容器外/拉取失败静默降级;编码→名字映射,99=其他)
  const resultBox = el('div', 'vote__result');
  root.append(resultBox);

  const codeNameOf = (code: number): string =>
    code === VOTE_CODE_OTHER ? '其他' : (CANDIDATES[code - 1]?.name ?? `#${code}`);

  /** 渲染票型;tally=undefined 表示拉取中,null 表示不可用 */
  const renderTally = (tally: VoteTally | null | undefined): void => {
    if (!resultBox.isConnected) return;
    clear(resultBox);
    if (state.picks.length === 0) {
      resultBox.append(lbl('投递心愿后可见当前票型', 'vote__rhint'));
      return;
    }
    if (tally === undefined) {
      resultBox.append(lbl('票型统计中…', 'vote__rhint'));
      return;
    }
    if (!tally || tally.total === 0) {
      resultBox.append(lbl(tally ? '还没有玩家投递心愿,你是第一个' : '票型统计暂不可用', 'vote__rhint'));
      return;
    }
    const rhead = el('div', 'vote__rhead');
    rhead.append(
      lbl('心 愿 榜 · 当 前 票 型', 'vote__rtitle'),
      lbl(`已有 ${tally.total} 位玩家投递心愿`, 'vote__rtotal'),
    );
    resultBox.append(rhead);
    const rows = el('div', 'vote__rrows');
    const sorted = [...tally.counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    for (const [code, n] of sorted) {
      const pct = Math.round((n / tally.total) * 100);
      // 每行只落人名 + 进度条(2026-12-01 二拍:不展示票数/占比文本)
      const row = el('div', 'vote__rrow' + (state.picks.includes(codeNameOf(code)) ? ' is-pick' : ''));
      row.append(lbl(codeNameOf(code), 'vote__rname'), meter(pct));
      rows.append(row);
    }
    resultBox.append(rows);
  };

  /** 拉票型并重绘;force 用于投票后立即刷新(跳过 30s 缓存) */
  const refreshTally = (force = false): void => {
    renderTally(undefined);
    void loadVoteTally(force).then(renderTally);
  };

  // ⑥ 底注(对齐 teaser 底注)
  const foot = el('div', 'vote__foot');
  const hint = el('span', 'vote__fhint');
  hint.append(el('i', 'vote__fdot'), document.createTextNode('此卷尚未开卷,可先回「秦」/「汉」入局'));
  foot.append(hint, lbl('转动罗盘可查看其它朝代', 'vote__fnote'));
  root.append(foot);

  apply();
  // 补报:本机有心愿但上次上报失败/非容器环境投的票,进页时对一遍再报
  {
    const mask = voteMaskOf(state.picks);
    if (mask) submitVote(mask);
  }
  refreshTally();
  return root;
}
