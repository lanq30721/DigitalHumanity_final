"""By default stage Pages in dist/mobile. --mini output.zip needs Node and sharp."""
import argparse
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
site = root / 'site'
dest = root / 'dist'
extensions = {'.m4a','.svg','.jpg','.webp','.json','.html','.css','.js','.ttf','.woff2','.txt','.png','.woff','.otf','.geojson'}
# 和 oracle.js 保持一致，只发布当前动效会请求的图层。
oracle_art = {'astral','water','polaris','crest','gold','blue','twins'}


def mini_text(text):
    # Only strip outbound anchors, never the hash routes or text in source tables.
    text = re.sub(r'<p class="(?:item )?src"[^>]*>.*?</p>', '', text)
    text = re.sub(r'<dt>出处</dt><dd><a [^>]+>.*?</a></dd>', '', text)
    text = re.sub(r'\$\{e\.url \|\| \(e\.sources && e\.sources\.length\).*?</footer>.*? : \'\'\}', '', text)
    text = re.sub(r'<a [^>]*target="_blank"[^>]*>(?:资料来源|Commons 文件页|官网详情)</a>', '', text)
    text = re.sub(r'<a [^>]*target="_blank"[^>]*>(.*?)</a>', r'\1', text, flags=re.S)
    text = text.replace('各占卜点位的官网与资料来源链接见地图卡片。','')
    if 'target="_blank"' in text:
        raise ValueError("检查小工具外链")
    return text


def mini_tracks():
    # 手机短版里标了 "mini": false 的（首页那首）只给手机网页，小工具首页仍用合成的风铃
    tracks = json.loads((site/'data/music.json').read_text())['tracks']
    return [t for t in tracks if t.get('mobile') and t.get('mini',True)]


def stage_site(stage, mini):
    licenses = {}
    mini_audio = {t['file'] for t in mini_tracks()}
    for f in sorted(site.rglob('*')):
        rel = f.relative_to(site)
        if not f.is_file() or any(k.startswith('.') for k in rel.parts):
            continue
        if rel.parts[:2] == ('assets','fortune'):
            continue
        # 完整配乐 67 MB 放不进 10 MB 的小红书包：小工具只带 assets/audio/lite 里的手机短版，网页端全部发布
        if mini and rel.parts[:2] == ('assets','audio') and rel.as_posix() not in mini_audio:
            continue
        if rel.parent == Path('assets/oracle') and rel.stem not in oracle_art:
            continue
        if f.suffix not in extensions:
            raise ValueError(f'检查发布文件类型 {rel}')
        # 小工具沿用系统楷体，避免地图专用字库超出 10 MB；网页版保留文楷。
        if mini and rel.as_posix() in ('fonts/map-wenkai.woff2', 'fonts/map-wenkai-OFL.txt'):
            continue
        if mini and f.suffix == '.txt':
            licenses[rel.as_posix()] = f.read_text()
            continue
        if f.name == ('UnifrakturMaguntia.ttf' if mini else 'UnifrakturMaguntia.woff'):
            continue
        # mini.css 只给小红书小工具：顶部安全区、胶囊、Home 指示条。网页端不发布它。
        if rel.as_posix() == 'css/mini.css' and not mini:
            continue
        target = stage / rel
        target.parent.mkdir(parents=True,exist_ok=True)
        if mini and f.suffix in ('.js','.html','.css'):
            text = mini_text(f.read_text())
            if rel.as_posix() == 'css/fortune.css':
                text = re.sub(r'@font-face\s*\{[^}]*map-wenkai\.woff2[^}]*\}', '', text)
                text = text.replace('"Map WenKai"', '"Kaiti SC", KaiTi')
            text = text.replace('UnifrakturMaguntia.ttf) format("truetype")','UnifrakturMaguntia.woff) format("woff")')
            if rel.as_posix() == 'index.html':
                if '</head>' not in text:
                    raise ValueError('index.html 缺少 </head>')
                text = text.replace('</head>','<link rel="stylesheet" href="css/mini.css?v=5">\n</head>',1)
            target.write_text(text)
        else:
            shutil.copyfile(f,target)
    if mini:
        music = json.loads((site/'data/music.json').read_text())
        music['tracks'] = mini_tracks()
        (stage/'data/music.json').write_text(json.dumps(music,ensure_ascii=False))
        (stage/'licenses.json').write_text(json.dumps(licenses,ensure_ascii=False))
        subprocess.run([os.getenv('NODE','node'), str(root/'tools/mini_images.cjs'), str(stage)],check=True)


def build(output):
    dest.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=dest) as tmp:
        stage = Path(tmp)
        stage_site(stage, bool(output))
        files = [f for f in stage.rglob('*') if f.is_file()]
        size = sum(f.stat().st_size for f in files)
        print(f'静态文件共 {size:,} bytes')
        if output:
            if size >= 10_000_000:
                raise SystemExit('超过 10 MB 小工具预算')
            output.parent.mkdir(parents=True,exist_ok=True)
            with ZipFile(output,'w',ZIP_DEFLATED,compresslevel=9) as z:
                for f in sorted(files):
                    z.write(f, f.relative_to(stage).as_posix())
            return
        # Keep original resolution and external citations on Pages.
        target = dest / 'mobile'
        if target.exists():
            if not (target/'.site-build').exists():
                raise SystemExit('dist/mobile 已有其他内容，停止覆盖')
            shutil.rmtree(target)
        (stage/'.site-build').touch()
        stage.rename(target)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--mini',type=Path,metavar='ZIP')
    build(parser.parse_args().mini)
