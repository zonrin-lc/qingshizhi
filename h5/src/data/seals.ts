/**
 * 印章图(循史/苟活/稳健/逆天/败局 + 归隐/江湖/富家)的图,图鉴页与对局结算共用一份。
 * 原在 ui/gallery.ts 里私有;2026-10-19 结局/详情浮层顶端类型也要换成印章图,
 * 抽到这里避免 game 层反向 import ui 层。
 * 2026-10-26:补齐李斯 E11–E13 用的归隐/江湖/富家三印,避免图鉴回退成循史印。
 */
import sealXunshi from '../assets/gallery/seal-xunshi.png';
import sealGouhuo from '../assets/gallery/seal-gouhuo.png';
import sealWenjian from '../assets/gallery/seal-wenjian.png';
import sealNitian from '../assets/gallery/seal-nitian.png';
import sealBaiju from '../assets/gallery/seal-baiju.png';
import sealGuiyin from '../assets/gallery/seal-guiyin.png';
import sealJianghu from '../assets/gallery/seal-jianghu.png';
import sealFujia from '../assets/gallery/seal-fujia.png';

/** 印章:展示顺序与效果图一致(五印在前,三枚延伸印在后) */
export const SEALS: readonly { name: string; img: string }[] = [
  { name: '循史', img: sealXunshi },
  { name: '苟活', img: sealGouhuo },
  { name: '稳健', img: sealWenjian },
  { name: '逆天', img: sealNitian },
  { name: '败局', img: sealBaiju },
  { name: '归隐', img: sealGuiyin },
  { name: '江湖', img: sealJianghu },
  { name: '富家', img: sealFujia },
];

export const SEAL_IMG: Record<string, string> = Object.fromEntries(SEALS.map((s) => [s.name, s.img]));

/** 印名取图,认不得的印名回退循史印 */
export function sealImg(name: string): string {
  return SEAL_IMG[name] ?? sealXunshi;
}
