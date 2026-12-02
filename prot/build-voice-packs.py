# -*- coding: utf-8 -*-
"""把 h5/voice-src/<剧本>/<章cN|_shared>/*.webm 打成「分章 .pack」语音包。

分章口径(2026-11-30 异步加载改版):
  每本剧本拆成 c0/c1/…/cN + _shared 若干个小 pack:
  - c0(初始章,0.5-0.8 MB)进 H5 包 —— 玩家入局即播,不等网络
  - 其余章 + _shared(抉择/结局/危机/修正)在 CDN,入局后后台静默补齐

pack 二进制格式(浏览器端零依赖解析,与 game/voice.ts parsePack 同口径):
  [4B uint32 LE: 头部长度 N][N B: JSON 头][原始 webm 字节依次拼接]
  JSON 头: {"clips": {"<dir>/<clip>": [offset, length]}}  offset 相对数据区起点
  (单章 pack 里所有 clip 的 dir 都相同,键仍带 dir 前缀,与运行时 clipUrl 口径一致)

产物(h5/release/voice-packs/):
  <scen>.<dir>.<hash8>.pack  —— 内容寻址,CDN 侧 immutable 缓存
  index.json                 —— {"<scen>": {"<dir>": {"file","size","clips"}}},CDN 侧 no-cache
c0 同时复制一份到 h5/src/assets/voicepack/(由 vite 打进 H5 包,不经 CDN)。
"""
import os, json, hashlib, shutil

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "h5")
SRC = os.path.join(ROOT, "voice-src")
OUT = os.path.join(ROOT, "release", "voice-packs")
C0 = os.path.join(ROOT, "src", "assets", "voicepack")

os.makedirs(OUT, exist_ok=True)
os.makedirs(C0, exist_ok=True)

# 清掉上一轮的产物(index 重建,旧 hash 文件不再被引用)
for d in (OUT, C0):
    for n in os.listdir(d):
        if n.endswith(".pack") or n == "index.json":
            os.remove(os.path.join(d, n))

index = {}
for scen in sorted(os.listdir(SRC)):
    sdir = os.path.join(SRC, scen)
    if not os.path.isdir(sdir):
        continue
    entry = {}
    for d in sorted(os.listdir(sdir)):
        ddir = os.path.join(SRC, scen, d)
        if not os.path.isdir(ddir):
            continue
        clips = {}
        for f in sorted(os.listdir(ddir)):
            if f.endswith(".webm"):
                with open(os.path.join(ddir, f), "rb") as fp:
                    clips[f"{d}/{f[:-5]}"] = fp.read()
        if not clips:
            continue

        header_map = {}
        data = bytearray()
        off = 0
        for key in sorted(clips):
            blob = clips[key]
            header_map[key] = [off, len(blob)]
            data += blob
            off += len(blob)
        header = json.dumps({"clips": header_map}, separators=(",", ":")).encode("utf-8")
        pack = len(header).to_bytes(4, "little") + header + bytes(data)

        h = hashlib.sha256(pack).hexdigest()[:8]
        fname = f"{scen}.{d}.{h}.pack"
        with open(os.path.join(OUT, fname), "wb") as fp:
            fp.write(pack)
        entry[d] = {"file": fname, "size": len(pack), "clips": len(header_map)}
        if d == "c0":
            shutil.copy2(os.path.join(OUT, fname), os.path.join(C0, fname))
    if entry:
        index[scen] = entry
        c0kb = entry.get("c0", {}).get("size", 0) // 1024
        rest = sum(v["size"] for k, v in entry.items() if k != "c0") / 1048576
        print(f"{scen:14s} c0={c0kb} KB(进包)  其余 {rest:.1f} MB(CDN 后台下)  {len(entry)} 个 pack")

with open(os.path.join(OUT, "index.json"), "w", encoding="utf-8") as fp:
    json.dump(index, fp, ensure_ascii=False, indent=1)
total = sum(v["size"] for s in index.values() for v in s.values())
c0total = sum(v["size"] for s in index.values() for k, v in s.items() if k == "c0")
print(f"OK {len(index)} 本 × 分章,合计 {total/1048576:.1f} MB;c0 进包合计 {c0total/1048576:.2f} MB -> {OUT}")
