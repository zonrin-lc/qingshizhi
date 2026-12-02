/**
 * `@engine` 的环境模块声明。
 *
 * Vite alias 把 `@engine` 指向 `../prot/engine.js`(UMD,零 require)。
 * 刻意**不**在 tsconfig.paths 里给 `@engine` 映射:那会让 TS 去推断那份 1600 行 JS
 * (退化成 any 且拖慢检查)。类型全部来自这里。
 *
 * 注意:本文件不能出现顶层 import/export,否则它会变成「模块」而非「全局脚本」,
 * declare module 就会退化成模块增补而失效(types/data.d.ts 同理)。
 */
declare module '@engine' {
  /* 环境模块声明里不能用相对路径的 import 声明(TS2439,会被 skipLibCheck 吞掉并
   * 静默坍缩成 any),改用 import() 类型查询——相对路径以本文件为基准解析。 */
  const engine: import('./scenario').EngineModule;
  export default engine;
}