#!/usr/bin/env python3
"""把 assets/audio/voice 里的 revoice_<scen>_<dir>_<clip>.ogg 转成
h5/voice-src/<scen>/<dir>/<clip>.webm 覆盖旧文件。
格式与既有配音一致:opus 48k mono, 32kb/s, 前置 0.12s 静音防削首字。
"""
import os, subprocess, sys
import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
SRC = "assets/audio/voice"
DST = "h5/voice-src"
PAD_S = 0.12

def main():
    files = sorted(f for f in os.listdir(SRC) if f.startswith("revoice_") and f.endswith(".ogg"))
    ok = fail = 0
    for f in files:
        stem = f[len("revoice_"):-4]
        parts = stem.split("_")
        scen, d = parts[0], parts[1]
        clip = "_".join(parts[2:])
        out_dir = os.path.join(DST, scen, d)
        os.makedirs(out_dir, exist_ok=True)
        out = os.path.join(out_dir, clip + ".webm")
        r = subprocess.run(
            [FF, "-v", "error", "-y",
             "-f", "lavfi", "-t", "%.4f" % PAD_S, "-i", "anullsrc=r=48000:cl=mono",
             "-i", os.path.join(SRC, f),
             "-filter_complex", "[0:a][1:a]concat=n=2:v=0:a=1",
             "-c:a", "libopus", "-b:a", "32k", out],
            capture_output=True)
        if r.returncode != 0:
            print("FAIL", f, r.stderr.decode(errors="replace")[:200])
            fail += 1
        else:
            ok += 1
    print("[revoice-convert] ok=%d fail=%d total=%d" % (ok, fail, len(files)))
    sys.exit(1 if fail else 0)

if __name__ == "__main__":
    main()
