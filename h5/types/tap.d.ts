/**
 * TapTap H5/小游戏容器的全局 `tap` 对象类型(按需声明,不是完整覆盖)。
 *
 * 依据:小游戏开发者文档
 * - 登录管理  tap.login / tap.checkSession
 *   https://developer.taptap.cn/minigameapidoc/dev/tutorial/open-capabilities/login-management/
 * - 云存档    CloudSaveManager(createArchive/updateArchive/getArchiveList/getArchiveData/deleteArchive)
 *   https://developer.taptap.cn/minigameapidoc/dev/api/open-api/cloudsave/
 * - 本地文件  FileSystemManager(writeFile/readFile),路径根 tap.env.USER_DATA_PATH
 *
 * `tap` 只在 TapTap 客户端/小游戏容器里注入;普通浏览器为 undefined,
 * 业务侧一律先过 tapcloud.isTapEnv() 再碰它。
 */

/** 回调风格公共形态:官方同时支持 Promise 风格,但包一层回调对两版都成立 */
interface TapCallbackOpts<T> {
  success?: (res: T) => void;
  fail?: (err: { errMsg?: string; errno?: number; code?: number }) => void;
  complete?: () => void;
}

interface TapLoginRes { code: string }

interface TapArchiveMetaData {
  /** 60 字节内,不允许空,不允许汉字 */
  name: string;
  /** 500 字节内,不允许空 */
  summary: string;
  /** 1000 字节内,允许空 */
  extra?: string;
  /** 秒级,不允许负值 */
  playtime?: number;
}

interface TapArchiveDetail {
  uuid: string;
  fileId: string;
  name: string;
  summary: string;
  extra: string;
  playtime: number;
  saveSize: number;
  coverSize: number;
  /** 秒级 */
  createdTime: number;
  /** 秒级 */
  modifiedTime: number;
}

interface TapCloudSaveManager {
  createArchive(opts: TapCallbackOpts<{ uuid: string; fileId: string }> & {
    archiveMetaData: TapArchiveMetaData;
    archiveFilePath: string;
    archiveCoverPath?: string;
  }): void;
  updateArchive(opts: TapCallbackOpts<{ uuid: string; fileId: string }> & {
    archiveUUID: string;
    archiveMetaData: TapArchiveMetaData;
    archiveFilePath: string;
    archiveCoverPath?: string;
  }): void;
  getArchiveList(opts?: TapCallbackOpts<{ saves: TapArchiveDetail[] }>): void;
  getArchiveData(opts: TapCallbackOpts<{ filePath: string }> & {
    archiveUUID: string;
    archiveFileId: string;
    targetFilePath?: string;
  }): void;
}

interface TapFileSystemManager {
  writeFile(opts: TapCallbackOpts<Record<string, never>> & {
    filePath: string;
    data: string;
    encoding?: string;
  }): void;
  readFile(opts: TapCallbackOpts<{ data: string }> & {
    filePath: string;
    encoding?: string;
  }): void;
}

/**
 * 激励视频广告(2026-10-25 接入,game/ads.ts 使用)。
 * 容器特性(对齐 wx 风格):createRewardedVideoAd 按 adUnitId 单例,创建后自动拉素材;
 * 素材未就绪时 show() 会 reject;看完关闭后容器自动拉下一份。
 * 广告位用平台固定横屏激励位 1054323(勿自建,自建位恒报 err 1003)。
 */
interface TapRewardedVideoAd {
  load(): Promise<void> | void;
  show(): Promise<void> | void;
  onLoad(cb: () => void): void;
  onClose(cb: (res: { isEnded: boolean }) => void): void;
  onError(cb: (err: { errCode?: number; errMsg?: string }) => void): void;
}

/**
 * 排行榜(2026-11-24 接入,game/leaderboard.ts 使用)。
 * 服务端榜单经 MCP 创建并发布;客户端 submitScores 上报、openLeaderboard 打开容器榜页。
 * 注意回调形态是 callback.{onSuccess,onFailure},与云存档的 success/fail 不同。
 */
interface TapLeaderboardManager {
  submitScores(opts: {
    scores: Array<{ leaderboardId: string; score: number }>;
    callback?: {
      onSuccess?: (res?: unknown) => void;
      onFailure?: (code: number, msg: string) => void;
    };
  }): void;
  openLeaderboard(opts: {
    leaderboardId: string;
    /** 公开榜固定 'public' */
    collection?: string;
    callback?: {
      onSuccess?: () => void;
      onFailure?: (code: number, msg: string) => void;
    };
  }): void;
  /** 分页拉取榜单数据(2026-12-01 心愿榜票型用;旧容器可能没有,用前特性探测) */
  loadLeaderboardScores?(opts: {
    leaderboardId: string;
    /** 上一页 response 的 nextContinuationToken;首页传空或不传 */
    continuationToken?: string;
    /** 每页条数,1-200,默认 200 */
    maxSize?: number;
    /** 榜单类型:'public' / 'friends'(好友需隐私授权) */
    collection?: string;
    /** 周期标识;永久榜传空或不传 */
    periodToken?: string;
    callback?: {
      onSuccess?: (res: TapLeaderboardScoresRes) => void;
      onFailure?: (code: number, msg: string) => void;
    };
  }): void;
}

/** loadLeaderboardScores 的 onSuccess 返回(只取业务用到的字段) */
interface TapLeaderboardScoresRes {
  scores?: Array<{ score: number }>;
  /** 是否还有下一页 */
  isTruncated?: boolean;
  /** 下一页 token */
  nextContinuationToken?: string;
}

/**
 * 分享(2026-11-25 接入,game/share.ts 使用)。
 * 模版经 MCP 创建并审核通过;客户端 showShareboard 拉起分享面板,
 * onShareMessage 监听分享结果。setShareboardHidden 只影响容器用户菜单
 * 里的分享面板,不影响 API 拉起的面板。
 * 接收 sceneParam:getEnterOptionsSync 冷/热启动通用(≥1.7.0)。
 */
interface TapShareboardOpts {
  /** 服务端模版代码(template_code) */
  templateId: string;
  /** 自定义场景参数(可选;接收方经生命周期接口拿回) */
  sceneParam?: string;
  success?: (res?: unknown) => void;
  fail?: (err: { errMsg?: string }) => void;
}

interface TapShareMessageOpts {
  /** 分享成功;channel 为分享渠道(可能缺省) */
  success?: (res: { channel?: string }) => void;
  fail?: (err: { errMsg?: string }) => void;
}

interface TapEnterOptions {
  query?: { sceneParam?: string } & Record<string, unknown>;
}

interface TapGlobal {
  /** 拉起分享面板(模版需已审核通过) */
  showShareboard?(opts: TapShareboardOpts): void;
  /** 容器用户菜单里分享面板的显隐(false=显示);不影响 API 拉起 */
  setShareboardHidden?(opts: { hidden: boolean; success?: () => void; fail?: (err: { errMsg?: string }) => void }): void;
  /** 监听分享结果(全局挂一次;offShareMessage 取消) */
  onShareMessage?(opts: TapShareMessageOpts): void;
  offShareMessage?(): void;
  /** 启动参数(冷/热启动通用,≥1.7.0):经分享卡片进入时 query.sceneParam 有值 */
  getEnterOptionsSync?(): TapEnterOptions;
  env: { USER_DATA_PATH: string };
  login(opts?: TapCallbackOpts<TapLoginRes>): void;
  getCloudSaveManager(): TapCloudSaveManager;
  getFileSystemManager(): TapFileSystemManager;
  /** 排行榜(可选:容器外/旧容器为 undefined,业务侧特性探测后再调) */
  getLeaderboardManager?(): TapLeaderboardManager;
  /** 激励视频(可选:容器外为 undefined,业务侧特性探测后再调) */
  createRewardedVideoAd?(opts: { adUnitId: string }): TapRewardedVideoAd;
  /** 退后台/回前台(广告看门狗冻结计时用) */
  onHide?(cb: () => void): void;
  onShow?(cb: () => void): void;
  /**
   * 退出当前小游戏/结束 H5 容器进程。
   *
   * 2026-10-21 复核:TapTap 小游戏/H5 的 API 全表(文档站 634 条路由全核对过)
   * **没有**「退出/关页」接口 —— base/app/life-cycle 只有 onShow/onHide/
   * getLaunchOptionsSync。所以这几个名字都是「容器将来可能补」的探测位
   * (按 wx / 各类小程序命名习惯),声明为可选,业务侧必须特性探测后再调。
   * 探测名单见 game/tapcloud.ts 的 EXIT_API_NAMES。
   */
  exitMiniProgram?(opts?: TapCallbackOpts<Record<string, never>>): void;
  exitApplication?(opts?: TapCallbackOpts<Record<string, never>>): void;
  exit?(opts?: TapCallbackOpts<Record<string, never>>): void;
}

interface Window {
  tap?: TapGlobal;
}
