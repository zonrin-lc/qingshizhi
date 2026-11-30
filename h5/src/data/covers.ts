/**
 * 剧本封面统一入口(2026-11-25):存档页/图鉴页/选择页三处原来各抄一份
 * COVERS 表,汉七本开卷后表里没有的 key 全是裂图。
 *
 * 秦五本 + 汉七本都有带水墨底的专用封面(assets/cover/,2026-11-28 汉七本补齐);
 * 再之后开卷的剧本先用大立绘(assets/portrait/,与剧本同 key)顶上——立绘卡/缩略图都是
 * object-fit:cover,头肩取景,效果可看。专用封面补齐后往 COVERS 里加一行即可。
 */
import coverLisi from '../assets/cover/lisi.webp';
import coverJingke from '../assets/cover/jingke.webp';
import coverHanxin from '../assets/cover/hanxin.webp';
import coverXiangyu from '../assets/cover/xiangyu.webp';
import coverChensheng from '../assets/cover/chensheng.webp';
import coverLiuche from '../assets/cover/liuche.webp';
import coverHuoqubing from '../assets/cover/huoqubing.webp';
import coverLiguang from '../assets/cover/liguang.webp';
import coverWangmang from '../assets/cover/wangmang.webp';
import coverWangzhaojun from '../assets/cover/wangzhaojun.webp';
import coverHuatuo from '../assets/cover/huatuo.webp';
import coverDongfangshuo from '../assets/cover/dongfangshuo.webp';

const COVERS: Record<string, string> = {
  lisi: coverLisi,
  jingke: coverJingke,
  hanxin: coverHanxin,
  xiangyu: coverXiangyu,
  chensheng: coverChensheng,
  liuche: coverLiuche,
  huoqubing: coverHuoqubing,
  liguang: coverLiguang,
  wangmang: coverWangmang,
  wangzhaojun: coverWangzhaojun,
  huatuo: coverHuatuo,
  dongfangshuo: coverDongfangshuo,
};

// eager glob:只把 URL 字符串打进包,图仍按 <img> 实际用到才下载
const PORTRAITS = import.meta.glob<{ default: string }>('../assets/portrait/*.webp', { eager: true });

/** 剧本封面 URL:专用封面优先,缺省回退同 key 大立绘;都没有返回 '' */
export function coverOf(key: string): string {
  return COVERS[key] ?? PORTRAITS[`../assets/portrait/${key}.webp`]?.default ?? '';
}
