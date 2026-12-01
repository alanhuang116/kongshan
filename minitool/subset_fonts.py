"""小工具字体子集化：按包内实际用字重做三款字体，把 13.86 MiB 的分片压到几 MiB。

用法（由 minitool/build.mjs 调用）：
    python minitool/subset_fonts.py --dist dist-minitool --css src/app/styles/fonts.css

做三件事：
1. 按 font-family + font-weight 把 fonts.css 里的 woff2 分片合并成一份完整字体；
2. 用「包内用字 + GB2312 一级字 + ASCII」做子集，输出 woff2；
3. 清掉旧分片，并把 dist 里的 @font-face 换成三条指向新文件的规则。

font-family 名与 font-weight 与 fonts.css 保持一致，所以业务 CSS（--serif/--kai/--brush）不用改。
"""
import argparse
import re
import sys
from pathlib import Path

from fontTools.merge import Merger
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

# 只保留真正会被用到的字重：Noto Serif 的 300 全项目没有任何使用点
KEEP = {
    ('Noto Serif SC', '400'): 'noto-serif-sc',
    ('LXGW WenKai', '400'): 'lxgw-wenkai',
    ('Ma Shan Zheng', '400'): 'ma-shan-zheng',
}

FACE_RE = re.compile(r'@font-face\s*\{(?P<body>[^}]*)\}', re.S)


def parse_faces(css_path: Path):
    """返回 [(family, weight, woff2 绝对路径)]，保持 fonts.css 里的顺序。"""
    text = css_path.read_text(encoding='utf-8')
    faces = []
    for m in FACE_RE.finditer(text):
        body = m.group('body')
        fam = re.search(r"font-family:\s*'([^']+)'", body)
        weight = re.search(r'font-weight:\s*(\d+)', body)
        url = re.search(r'url\(([^)]+)\)', body)
        if not (fam and weight and url):
            continue
        href = url.group(1).strip().strip('"\'')
        faces.append((fam.group(1), weight.group(1), (css_path.parent / href).resolve()))
    return faces


def build_corpus(dist: Path) -> set[str]:
    chars: set[str] = set()
    for p in dist.rglob('*'):
        if p.suffix in {'.js', '.html', '.css'} and p.is_file():
            chars.update(p.read_text(encoding='utf-8', errors='ignore'))
    # ASCII 全量 + GB2312 一级字（3755 个常用汉字），覆盖用户输入的名字等
    chars.update(chr(c) for c in range(0x20, 0x7F))
    for hi in range(0xB0, 0xD8):
        for lo in range(0xA1, 0xFF):
            try:
                chars.add(bytes([hi, lo]).decode('gb2312'))
            except UnicodeDecodeError:
                pass
    return chars


def subset_one(name: str, files: list[Path], corpus: set[str], out_path: Path) -> tuple[int, int]:
    fonts = []
    for f in files:
        try:
            fonts.append(TTFont(str(f)))
        except Exception as exc:  # 分片损坏时不要静默跳过，直接报错
            raise SystemExit(f'读取字体分片失败 {f}: {exc}')
    merged = fonts[0] if len(fonts) == 1 else Merger().merge(fonts)

    options = Options()
    options.flavor = 'woff2'
    options.layout_features = ['*']  # 竖向排版（vert/vrt2）与其余特性全部保留
    options.drop_tables += ['DSIG']
    options.desubroutinize = True  # 合并后的 CFF 子程序去重，压得更小
    sub = Subsetter(options=options)
    sub.populate(text=''.join(sorted(corpus)))
    sub.subset(merged)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    merged.save(str(out_path))
    return len(fonts), out_path.stat().st_size


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--dist', required=True)
    ap.add_argument('--css', required=True)
    args = ap.parse_args()

    dist = Path(args.dist).resolve()
    css_path = Path(args.css).resolve()
    if not dist.is_dir():
        raise SystemExit(f'产物目录不存在：{dist}')

    faces = parse_faces(css_path)
    groups: dict[tuple[str, str], list[Path]] = {}
    for fam, weight, path in faces:
        groups.setdefault((fam, weight), []).append(path)

    missing = [k for k in KEEP if k not in groups]
    if missing:
        raise SystemExit(f'fonts.css 里缺少字体：{missing}')

    corpus = build_corpus(dist)
    print(f'语料字符数：{len(corpus)}')

    rules = []
    total = 0
    for key, slug in KEEP.items():
        fam, weight = key
        out = dist / 'assets' / 'fonts' / f'{slug}.woff2'
        n, size = subset_one(slug, groups[key], corpus, out)
        total += size
        print(f'  {fam} w{weight}: {n} 片 → {size / 1024 / 1024:.2f} MiB')
        rules.append(
            "@font-face{font-family:'%s';font-style:normal;font-weight:400;"
            "font-display:block;src:url('./fonts/%s.woff2') format('woff2')}" % (fam, slug)
        )

    # 清掉旧分片（只在 dist 里动，不动源码与 node_modules）
    removed = 0
    for p in (dist / 'assets').glob('*.woff2'):
        p.unlink()
        removed += 1

    style = dist / 'assets' / 'style.css'
    css = style.read_text(encoding='utf-8')
    css = FACE_RE.sub('', css)
    style.write_text(css + '\n' + '\n'.join(rules) + '\n', encoding='utf-8')

    print(f'清理旧分片 {removed} 个；子集合计 {total / 1024 / 1024:.2f} MiB')


if __name__ == '__main__':
    sys.exit(main())
