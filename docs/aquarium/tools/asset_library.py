"""水槽探検の素材索引。Python 3.12+。Git の内容と明示した制作フォルダだけを読む。"""
import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import hashlib
from html import escape
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[3]
DOC = 'docs/aquarium/'
SRC = 'src/aquarium/'
MEDIA = set('.glb .gltf .blend .blend1 .obj .mtl .fbx .stl .ply .dae .vrm .npz .bin .webp .png .jpg .jpeg .tga .svg .psd .hdr .exr .ktx2 .tiff .tif .wav .flac .mp3 .ogg .m4a .aiff .mid .midi .opus .aac .zip .7z'.split())
MASTER = '原本'
GAME = 'ゲーム・比較用'
OTHER = '工程・試作'
CODE = '制作コード'
NOTE = '資料・記録'
CRAB = 'カニ'
LIFE = '生き物'
WATER = '水草・植物'
HOME = '家具・生活用品'
GEAR = '電子機器・家電'
TOOLS = '設備・工作部品'
NATURE = '自然物・配置スキャン'
SOUNDS = {'music': 'BGM', 'ambience': '環境音', 'sfx': '効果音'}
UNKNOWN = '未確認'


def digest(data):
    return hashlib.sha256(data).hexdigest()


def checksum(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def reject_link(part):
    if part.is_symlink() or part.is_junction() or getattr(part.lstat() if part.exists() else None, 'st_file_attributes', 0) & 1024:
        raise ValueError(f'リンク・再解析ポイント {part}')


def checked(p):
    p = Path(os.path.abspath(p))
    for part in (p, *p.parents):
        reject_link(part)
    return p


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def tracked(revision):
    # Read the exact Git bytes, even on an autocrlf checkout. No directory walk in public mode.
    tree = git('ls-tree', '-rz', revision, '--', 'src', 'public', 'docs/aquarium', 'householdAssets.mjs')
    items = {}
    for line in tree.decode().split('\0'):
        if not line:
            continue
        head, name = line.split('\t', 1)
        mode, kind, oid = head.split()
        if kind == 'blob' and mode.startswith('100') and selected(name):
            items[name] = oid
    return items


def selected(name):
    p = Path(name)
    if name.startswith(DOC):
        doc = name[len(DOC):]
        return (doc.startswith(('creature-model-method/making/', 'audio/', 'nachatto/'))
                or doc.startswith(('tools/bake_', 'tools/pack_scans.', 'tools/check_audio.', 'tools/check_kit_plants.'))
                or p.suffix in {'.py', '.glb', '.blend', '.gltf', '.stl', '.fbx', '.wav', '.npz'}
                or doc in {'model-ledger.md', 'prop-scans/scan_specs.json', 'quality.md', 'workshop.md', 'machines.md'}
                or re.fullmatch(r'crab-(review|lab|motion|rig-series|tubuca|giant)\.md', doc)
                or re.fullmatch(r'(nature-scans|prop-scans|household|creature-fish1216|creature-roster|creature-model-method|creature-batch|redbee|kit-plants|fish-swim)/report.md', doc))
    return (p.suffix.lower() in MEDIA
            or name.startswith(('public/creature-kit/', 'src/vendor/creature-kit/', SRC+'crabLab/', SRC+'home/', SRC+'scan/', SRC+'audio/'))
            or name in ('householdAssets.mjs', SRC+'fieldMedia.json')
            or name.startswith(SRC) and re.search(
                r'^(Study|Kit|Machine|Household|Apartment|AmphibiousMotion|CreatureMotion|Aqua(Audio|Plant|Decor|CrabBody|Cray|Tank|FieldProps|Equip|AirView|WormView|FlexView|Creature|BottomFish)|Aquarium(Build|StandBuild)|ScanMesh|CrabBody|HabitatPlants|FieldMaterials|fieldInventory)|(?:Model|Rig|Mesh)\.ts$', p.name))


def blobs(items):
    with subprocess.Popen(['git', 'cat-file', '--batch'], cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc:
        try:
            for name, oid in items.items():
                proc.stdin.write((oid+'\n').encode())
                proc.stdin.flush()
                header = proc.stdout.readline().split()
                if len(header) != 3 or header[1] != b'blob':
                    raise ValueError(name)
                data = proc.stdout.read(int(header[2]))
                if proc.stdout.read(1) != b'\n':
                    raise ValueError(name)
                yield name, data
        finally:
            proc.stdin.close()


def classify(name, group, catalog):
    p = Path(name)
    ext, stem = p.suffix.lower(), p.stem
    key = stem.split('-small-')[0]
    if key in catalog and ('/audio/' in name or '-small-' in stem or '-water-' in stem):
        return SOUNDS[catalog[key][2]]
    if group == CRAB:
        return CRAB
    if re.search('room-(monitor|game-console|refrigerator|remote-control|electric|washing|vacuum)|elec-|/(KBF|KBT|RGC|RGR|RV|FF|FR2|MON|WTO|TV|AC|PC)\\.bin', name):
        return GEAR
    if re.search(r'room-|/home/|freegame3d/|^household|/Apartment|/Household|Study(Fabric|Household|Interior|Objects|Modern)|food-fruit|/(OSV|CBW)\.bin|bake_household', name):
        return HOME
    if re.search(r'plants/|Plant|Foliage|kit-plants', name):
        return WATER
    if re.search(r'/scan/|polyhaven/|objects-kit/|[sS]can[s.]|StudyNature|/prop-scans|/nature-scans', name):
        return NATURE
    if re.search(r'Machine|Equip|Tank|AirView|FlexView|StandBuild|Study(Care|Maintenance|Parts)|machines.md|workshop.md', name):
        return TOOLS
    if re.search(r'crab|tubuca|sawagani|akategani|nachatto|/fiddler', name, re.I):
        return CRAB
    if re.search(r'creature|amphibious|fish|shrimp|newt|cray|frog|worm|Study(Land|Life|SmallWater|Insect|Shore|Habitat)|amphibian|redbee', name, re.I):
        return LIFE
    if '/audio/' in name or 'Audio' in stem or 'check_audio' in name:
        return '音響共通'
    return group or '制作共通'


def stage(name, local):
    p = Path(name)
    ext = p.suffix.lower()
    if ext in {'.ts', '.py', '.js', '.mjs', '.cjs', '.sh', '.ps1', '.glsl'}:
        return CODE
    if ext in {'.md', '.txt', '.csv', '.html', '.css'} or local and ext == '.json' and '/bake/' not in name:
        return NOTE
    if '/bake/' in name or '/survey/' in name or ext in {'.npz', '.blend', '.blend1'} or '/game/' in name:
        return OTHER
    if local and not ('原本素材' in name or '/CC0/' in name or ext in {'.glb', '.wav', '.stl', '.zip'}):
        return OTHER
    if local or '/making/refs/' in name or re.search(r'(-kit\.glb|/plants/.*\.glb|/ffish/newt\.glb)$', name):
        return MASTER
    return GAME


def model_info(name, data, row, issues):
    if not name.lower().endswith(('.glb', '.gltf')):
        return
    try:
        if name.lower().endswith('.glb'):
            if data[:4] != b'glTF' or int.from_bytes(data[8:12], 'little') != len(data):
                raise ValueError('GLB header')
            data = data[20:20+int.from_bytes(data[12:16], 'little')]
        obj = json.loads(data)
        extras = obj.get('asset', {}).get('extras', {})
        if isinstance(extras, dict):
            row['embedded'] = {k: extras[k] for k in ('author','license','source','title') if isinstance(extras.get(k), str)}
        row['model'] = {k: len(obj.get(k, [])) for k in ('meshes', 'images', 'skins', 'animations')}
        row['links'] = [unquote(x['uri']) for x in obj.get('buffers', [])+obj.get('images', [])
                        if 'uri' in x and not x['uri'].startswith('data:')]
    except (ValueError, KeyError, TypeError) as e:
        issues.append(f'{name} 形式要確認 {e}')


def local_files(config):
    for alias, spec in config['sources'].items():
        if not re.fullmatch(r'[\w.-]+', alias) or alias in {'.', '..', 'main'}:
            raise ValueError(alias)
        folder = checked(spec['path'])
        single = folder.is_file()
        if not single and not folder.is_dir():
            raise FileNotFoundError(folder)
        for path in ([folder] if single else sorted(folder.rglob('*'))):
            reject_link(path)
            if path.is_dir():
                if path.name.lower() in {'.git', 'node_modules', '.venv', 'venv', 'profile', 'dist', 'cache', 'build'}:
                    raise ValueError(f'専用の素材フォルダを指定 {path}')
                continue
            if not path.is_file() or path.name.startswith('.env') or path.suffix.lower() in {'.pem', '.key', '.p12', '.db', '.sqlite'}:
                raise ValueError(path)
            if path.suffix.lower() == '.log':
                continue
            yield alias+'/'+(path.name if single else path.relative_to(folder).as_posix()), path, spec


def inspect(rev, config, store=None, previous=None):
    rows, meta, issues = [], {}, []
    objects = tracked(rev)
    def record(name, data, spec=None):
        local = spec is not None
        sha = digest(data)
        row = dict(path=name, bytes=len(data), sha256=sha, stage=stage(name, local))
        if local:
            row.update({k: v for k, v in spec.get('defaults', {}).items() if k in FIELDS})
        if name.endswith(('.md', '.py', '.txt', '.ts', '.json', '.js', '.mjs')) and len(data) < 16_000_000:
            meta[name] = data.decode('utf-8-sig', errors='replace')
        model_info(name, data, row, issues)
        if store:
            write_once(blob_path(store, sha), data, sha)
        rows.append(row)
    for name, data in blobs(objects):
        record('main/'+name, data)
    if previous:
        prior = read_snapshot(store, previous)
        if prior['sources'].keys() & config['sources'].keys():
            raise ValueError('登録済みの識別子。別版には別の名前を指定')
        for r in prior['files']:
            if r['path'].startswith('main/'):
                continue
            data = checked(blob_path(store, r['sha256'])).read_bytes()
            if digest(data) != r['sha256']:
                raise ValueError('既存の保管物に不一致 '+r['path'])
            record(r['path'], data, prior['sources'][r['path'].split('/')[0]])
    for name, file, spec in local_files(config):
        stat = file.stat()
        record(name, file.read_bytes(), spec)
        if stat.st_mtime_ns != file.stat().st_mtime_ns or stat.st_size != file.stat().st_size:
            raise ValueError(f'読取中に変更 {file}')
    if previous:
        config = dict(sources=prior['sources'] | config['sources'], details=prior.get('details', {}) | config.get('details', {}))
    main_hashes = {r['sha256'] for r in rows if r['path'].startswith('main/')}
    for r in rows:
        r['main'] = r['sha256'] in main_hashes
    annotate(rows, config, meta, issues)
    return dict(revision=rev, date=datetime.now(timezone.utc).isoformat(timespec='seconds'),
                sources=config['sources'], details=config.get('details', {}), files=rows, issues=issues)


FIELDS = set('name category stage family source author url license terms commercial modify redistribute ai use recipe status ledger'.split())


def annotate(rows, config, meta, issues):
    paths = {r['path']: r for r in rows}
    doc, src = 'main/'+DOC, 'main/'+SRC
    def read(name):
        return json.loads(meta[name])
    def expect(name, sha=None):
        if name not in paths:
            issues.append('参照先なし '+name)
        elif sha and paths[name]['sha256'] != sha:
            issues.append('記録と不一致 '+name)
    catalog = read(src+'audio/catalog.json')
    releases = read(src+'audio/releases.json')
    local = bool(config['sources'])
    ledger = meta[doc+'model-ledger.md']
    field_media = json.loads(meta.get(src+'fieldMedia.json', '{}'))
    kits = read(src+'home/kits.json')
    definitions = meta[src+'StudyKits.ts']
    plants = dict(re.findall(r"id:\s*'(\w+)'.*?label:\s*'([^']+)'", meta[src+'KitPlantDefs.ts']))
    furniture = {key:(id_, label, group) for id_, label, group, key in re.findall(
        r"^\s*\['(\w+)','([^']+)','([^']+)',.*?,'([A-Z][\w]+)'", definitions, re.M)}
    acquisition = dict(re.findall(r'species=(\w+)&v1.*?\((https://huggingface[^)]+\.glb)\)', meta[doc+'crab-lab.md']))
    for key, filename, marker in [('redhand','crab-rig-series','0422cebe'), ('redhand-S2','crab-review','dddb9180'),
                                   ('frogF','crab-motion','dfc2d317'), ('frogM','crab-motion','f5220307')]:
        url = re.search(r'https://huggingface[^)\s]*?/'+marker+r'\w+\.glb', meta[doc+filename+'.md'])
        if url:
            acquisition[key] = url[0]
    acquisition['S3'] = acquisition.get('redhand', UNKNOWN)
    url = re.search(r'https://huggingface[^)\s]*?/24c23663\w+\.glb', ledger)
    if url:
        acquisition['soldier1'] = url[0]
    if local:
        for label, sha, tail in re.findall(r'^\| ([^|]+?) \| .*?glbs/.*?\x60([0-9a-f]{16})…([0-9a-f]+)', meta[doc+'creature-batch/report.md'], re.M):
            if not any(r['sha256'].startswith(sha) and r['sha256'].endswith(tail) for r in rows):
                issues.append('原本未照合 '+label+' '+sha)
    pieces = {key: kit for kit, k in kits.items() for key in k['pieces']}
    pieces.update(OSV='room-open-shelf-kit', CBW='room-cupboard-kit')
    for key in pieces:
        expect(src+('' if key in ('OSV', 'CBW') else 'home/')+key+'.bin')
    for kit, k in kits.items():
        if k.get('glb', True):
            expect(src+f'home/{kit}/{kit}.glb', k['sha256'])
        elif local and not any(r['sha256'] == k['sha256'] for r in rows):
            issues.append('未照合 '+kit)
    for sha, name in re.findall(r'^(\w{64}) +(\S+)', meta[doc+'creature-roster/report.md'], re.M):
        expect('main/public/creature-kit/fish/'+name, sha)
    if local:
        for name, text in meta.items():
            if name.endswith('/sha256.txt'):
                for sha, rel in re.findall(r'^([a-f0-9]{64})\s+(?:\d+\s+)?(.+)$', text, re.M):
                    expect(name.rsplit('/', 1)[0]+'/'+rel.strip(), sha)
        for file in ['measured_source.py', 'ranina.py', 'fiddler_source.py']:
            text = meta[doc+'creature-model-method/making/scripts/crabs/'+file]
            for sha in re.findall(r"'([a-f0-9]{64})'", text):
                if not any(r['sha256'] == sha for r in rows):
                    issues.append('制作入力未照合 '+file+' '+sha[:12])
    refs = defaultdict(list)
    for name, text in meta.items():
        if name.startswith('main/src/') and name.endswith(('.ts', '.js')):
            for link in re.findall(r"""['"](\.[^'"?\s]+\.(?:glb|bin|webp|jpg|png|json))(?:\?url)?['"]""", text):
                target = os.path.normpath(Path(name).parent/link).replace('\\', '/')
                if '*' in link:
                    if not any(Path(p).match(target) for p in paths):
                        issues.append(f'{name} → {link}')
                    continue
                if target in paths:
                    refs[target].append(name[5:])
                elif link.endswith(('.bin', '.glb', '.png', '.jpg', '.webp')):
                    issues.append(f'{name} → {link}')
    scans = defaultdict(list)
    pebble_file = src+'scan/pebbleScans.ts'
    pebbles = json.loads(meta[pebble_file].split('ScanRecord[] = ', 1)[1].split(';')[0])
    paths[pebble_file].update(stage=GAME, inputs=[])
    for label, specs in [('propScans', [(x['id'], x['src']) for x in read(doc+'prop-scans/scan_specs.json')]),
                         ('natureScans', re.findall(r"^ +\('(\w+)', '(\w+)'", meta[doc+'tools/bake_scans.py'], re.M))]:
        packed = read(src+'scan/'+label+'.json')
        for key, raw in specs:
            raw = raw if '/' in raw else 'polyhaven/'+raw
            pebble = re.fullmatch(r'pebble(\d+)', key)
            output = 'pebbleScans' if pebble else label
            scans[raw].append(output+'#'+key)
            if pebble:
                paths[pebble_file]['inputs'].append(raw)
            missing = int(pebble[1]) >= len(pebbles) if pebble else key not in packed
            if missing:
                issues.append('未収録 '+label+'#'+key)
            if local and not any('/'+raw+'/' in f or f.endswith('/'+raw) for f in paths):
                issues.append('スキャン元未登録 '+raw)
        paths[src+'scan/'+label+'.json']['inputs'] = [raw for raw, keys in scans.items() if any(k.startswith(label+'#') for k in keys)]
    wav = {Path(n).stem: n for n in paths if n.lower().endswith('.wav')}
    for key, clips in releases.items():
        for clip in clips:
            file = 'main/public/'+clip['file'].removeprefix('./')
            expect(file, clip['sha256'])
            if file not in paths:
                continue
            row = paths[file]
            sources = ['main/public/'+s.removeprefix('./') for s in clip.get('sources', [])]
            for source in sources:
                expect(source)
            raw = re.sub(r'-[a-f0-9]{12}$', '', Path(file).stem)
            if not sources and local:
                if raw in wav:
                    sources.append(wav[raw])
                else:
                    issues.append('WAV対応要確認 '+raw)
            row.update(name=catalog[key][1], category=SOUNDS[catalog[key][2]], use=clip.get('role', key),
                       status='承認済み' if clip['approved'] else '暫定' if clip.get('provisional') else '候補',
                       inputs=sources, family=raw, license=clip.get('license', UNKNOWN))
    for r in rows:
        n = r['path']
        path = Path(n)
        stem = path.stem
        spec = config['sources'].get(n.split('/')[0], {})
        if n.startswith('main/public/field-media/') and stem in field_media:
            item = field_media[stem]
            r.update(name='フィールド素材 '+stem[:10], category='取り込み素材', stage='ゲーム用',
                     family=stem, use='フィールドエディター', status='正式公開', license=item['terms'])
        cat = r.setdefault('category', classify(n, spec.get('group'), catalog))
        if n.endswith(('.glb', '.gltf')):
            for link in r.pop('links', []):
                expect(os.path.normpath(path.parent/link).replace('\\', '/'))
        if refs[n]:
            r.setdefault('use', ', '.join(refs[n]))
        if 'イシガキカエルウオ' in n or 'ishigakikaeruuo' in n:
            r.update(category=LIFE, family='ishigakikaeruuo', ledger=DOC+'creature-fish1216/report.md')
            if '/photos/' in n:
                r.update(stage=NOTE, use='実写との照合のみ', ai='実写資料')
                credits = meta.get(n.split('/')[0]+'/photos/credits.md', '')
                photo = stem.removeprefix('orig_')
                for line in credits.splitlines():
                    cells = [x.strip() for x in line.split('|')]
                    if len(cells) >= 7 and cells[2] == photo:
                        r.update(source='iNaturalist', url='https://www.inaturalist.org/photos/'+photo,
                                 author=cells[4], license=cells[3], terms='写真別に確認。形・テクスチャには未使用')
                if stem == 'EcsenYaeyamJasonMarks':
                    r.update(source='Wikimedia Commons', author='Jason Marks', license='CC BY-SA 3.0',
                             url='https://commons.wikimedia.org/wiki/File:'+path.name)
            elif path.suffix in {'.png', '.glb'}:
                r.update(ai='生成資料画像を使用', recipe='making/scripts/fishgen/build.py')
        if '/crabLab/specimens/' in n or '/crabLab/ranina/' in n:
            r.update(author='ffish.asia / floraZia.com', source='Objaverse', license='CC BY 4.0（取得版）',
                     terms='作者、出典、ライセンス、変更点を表示', ledger=DOC+'crab-lab.md')
        if cat in SOUNDS.values():
            key = stem.split('-small-')[0]
            if key in catalog:
                r.setdefault('name', catalog[key][1])
                r.setdefault('use', key)
            r.setdefault('family', stem)
            r.update(ledger=DOC+'audio/README.md', ai='生成音源', source='Stable Audio 3',
                     recipe='audio/finish_*.py・releases.json（版、seed、切出し、加工元）')
            r.setdefault('license', 'https://stability.ai/community-license-agreement')
            r.setdefault('terms', '商用化・別作品での条件は音響台帳で再確認')
        elif kit := (pieces.get(stem) if path.suffix == '.bin' else stem if stem.endswith('-kit') else None):
            r.update(family=kit, recipe='tools/bake_household.py → householdAssets.mjs',
                     outputs=[p+'.bin' for p, k in pieces.items() if k == kit])
            if stem in furniture:
                ident, label, group = furniture[stem]
                r.update(name=label, use='home:'+ident, category=GEAR if group in ('家電', 'PC・電子機器') else HOME)
            if path.suffix == '.glb':
                r.update(stage=MASTER, source='Free Game 3D Assets', url='https://3d.freegameui.net/',
                         license='CC0 1.0', ai='配布元に生成素材あり・個別未確認', terms='販売先の申告条件を確認')
        elif any('/'+provider+'/' in n for provider in ('polyhaven', 'objects-kit', 'freegame3d')):
            provider, asset = n.split('/')[1:3]
            key = provider+'/'+asset
            r.update(family=key, recipe='tools/bake_scans.py → tools/pack_scans.mjs',
                     outputs=scans.get(key, scans.get(n.split('/', 1)[1], [])))
            if path.suffix.lower() in MEDIA | {'.gltf'}:
                r.update(source=provider, license='CC0 1.0',
                         url={'polyhaven':'https://polyhaven.com/a/'+asset, 'objects-kit':'https://cda-social.github.io/aquarium/objects/'+asset,
                              'freegame3d':'https://3d.freegameui.net/'}[provider])
                if provider == 'freegame3d':
                    r['ai'] = '配布元に生成素材あり・個別未確認'
        elif cat == CRAB:
            family = next((x for x in ['soldier','fiddler','swimmer','mitten','redhand','sponge','shore','box','rock','giant','mosaic','sawagani','ranina','akategani']
                           if x in n.lower().split('/')[:-1] or stem.lower().split('-')[0] == x), None)
            family = {'frogF':'ranina','frogM':'ranina','Tubuca':'fiddler','S3':'redhand','soldier1':'soldier','animated':'sawagani'}.get(stem, family)
            if family:
                r['family'] = family
                r.setdefault('recipe', 'creature-model-method/making/README.md・crab-rig-series.md')
                line = next((s for s in ledger.splitlines() if chr(96)+family+chr(96) in s and s.startswith('|')), '')
                if line and family != 'redhand':
                    r.setdefault('name', line.split('|')[1].split(chr(96))[0].strip())
            if path.name == 'rock.stl':
                r.update(status='参照限定', redistribute='保留', terms='個別の条件未確定。形態照合のみ',
                         source='NPS', url='https://www.nps.gov/cabr/learn/nature/biomodel-library.htm', stage=NOTE)
            if '/CC0/' in n and path.suffix in {'.glb', '.zip'}:
                text = meta[n.rsplit('/', 1)[0]+'/README.md']
                match = re.search(re.escape(path.name)+r'\]\((https://[^)]+)\).*?([0-9a-f]{64})', text)
                if match:
                    expect(n, match[2])
                    r.update(author='ffish.asia / floraZia.com', license='CC0 1.0', url=match[1], source='Sketchfab')
            if path.suffix == '.glb' and stem in {'fiddler','box','shore','mitten','redhand','redhand-S2','S3','soldier1','sponge','swimmer','frogF','frogM'}:
                r.update(author='ffish.asia / floraZia.com', license='CC BY 4.0（取得版）', source='Objaverse', url=acquisition.get(stem, UNKNOWN),
                         commercial='条件付き', modify='条件付き', redistribute='条件付き',
                         terms='作者・取得先・ライセンス・変更点を表示。別版との混同禁止')
                if stem == 'redhand-S2':
                    r.update(status='保留', ledger=DOC+'crab-review.md')
        elif '/creature-kit/' in n:
            r['family'] = re.sub(r'_(lo|head|cover)$', '', stem)
            if r['family'] in ('ishigakikaeruuo', 'takahaya'):
                r.update(recipe='making/scripts/fishgen/build.py')
                r.setdefault('ai', '生成画像の使用範囲は制作記録参照')
            elif '/ffish/newt.glb' in n:
                r.update(name='アカハライモリ', ledger=DOC+'creature-batch/report.md', license='CC0 1.0', author='ffish.asia / floraZia.com', url='https://sketchfab.com/3d-models/162a62976ebd4b7180db6723564b72ab')
            elif '/specimen/' in n:
                r.update(ledger=DOC+'creature-batch/report.md', author='ffish.asia / floraZia.com',
                         source='Objaverse', recipe='creature-batch/specimen.py', terms='取得版と改変表記を確認', license='CC BY 4.0（取得版）')
            elif re.search('/(fish|shrimp|squid|tenaga|plants)/', n):
                if stem in plants:
                    r.update(name=plants[stem], use='KitPlantDefs.ts', ledger=DOC+'kit-plants/report.md')
                r.update(source='なちゃっと水族館', license='CC0 1.0', url='https://cda-social.github.io/aquarium/')
        embedded = r.get('embedded', {})
        if embedded.get('license', '').startswith('CC-BY-4.0'):
            r.update(license='CC BY 4.0（取得版）', terms='作者、出典、ライセンス、変更点を表示')
        for attr, field in [('source','url'),('author','author'),('title','name')]:
            if embedded.get(attr):
                r.setdefault(field, embedded[attr])
        r.update({k: v for k, v in config.get('details', {}).get(n, {}).items() if k in FIELDS})
        if r.get('license') == 'CC0 1.0':
            for k in ('commercial', 'modify', 'redistribute'):
                r.setdefault(k, '可')
        if r.get('license') == 'CC BY 4.0（取得版）':
            for k in ('commercial', 'modify', 'redistribute'):
                r.setdefault(k, '条件付き')
        r.setdefault('ledger', DOC+'model-ledger.md')
        r.setdefault('status', '台帳参照' if n.startswith('main/') else '未審査')
        r.setdefault('name', path.name)
        for key in FIELDS:
            r.setdefault(key, UNKNOWN)
    issues[:] = sorted(set(issues))


def blob_path(root, sha):
    if not re.fullmatch('[a-f0-9]{64}', sha):
        raise ValueError('SHA-256')
    return root/'objects'/sha[:2]/sha


def write_once(path, data, sha):
    checked(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        with path.open('xb') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
    if checksum(path) != sha:
        raise ValueError(f'照合失敗・上書き禁止 {path}')


def encoded(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':')).encode()


def unique(report):
    return {r['sha256']: r for r in reversed(report['files'])}


def snapshot(root, report):
    data = encoded(report)
    key = digest(data)
    write_once(root/'snapshots'/(key+'.json'), data, key)
    return key


def read_snapshot(root, key):
    if not re.fullmatch('[a-f0-9]{64}', key):
        raise ValueError('索引ID')
    data = checked(root/'snapshots'/(key+'.json')).read_bytes()
    if digest(data) != key:
        raise ValueError('索引破損 '+key)
    return json.loads(data)


def verify(root, report):
    bad = set()
    for sha in unique(report):
        path = checked(blob_path(root, sha))
        if not path.is_file() or checksum(path) != sha:
            bad.add(sha)
    return bad


def replicate(root, target, report, verified=None):
    # Verify both sides. Publish the copy of the manifest last.
    if verified is None:
        verified = set()
    added = size = 0
    for sha in unique(report):
        if sha in verified:
            continue
        data = checked(blob_path(root, sha)).read_bytes()
        if digest(data) != sha:
            raise ValueError('保管データ不一致 '+sha)
        path = blob_path(target, sha)
        if not path.exists():
            added += 1
            size += len(data)
        write_once(path, data, sha)
        verified.add(sha)
    print('差分', added, '件', size, 'B / 照合累計', len(verified), '件', flush=True)
    return snapshot(target, report)


def restore(root, report, dest, prefix):
    matches = [r for r in report['files'] if not prefix or r['path'] == prefix or r['path'].startswith(prefix+'/')]
    if not matches:
        raise ValueError('復元対象なし')
    checked(dest).mkdir(parents=True, exist_ok=False)
    for row in matches:
        path = checked(dest/row['path'])
        if not path.is_relative_to(dest) or '..' in Path(row['path']).parts or path.exists():
            raise ValueError(path)
        sha = row['sha256']
        data = checked(blob_path(root, sha)).read_bytes()
        if digest(data) != sha:
            raise ValueError(sha)
        write_once(path, data, sha)


def summary(report):
    rows = report['files']
    sizes, counts = Counter(), Counter()
    for r in unique(report).values():
        sizes[r['category']] += r['bytes']
        counts[r['category']] += 1
    print('ファイル', len(rows), sum(r['bytes'] for r in rows), '内容別', counts.total(), sizes.total())
    for k, v in sizes.most_common():
        print(k, counts[k], v)
    print('要確認', len(report['issues']), *report['issues'][:8], sep='\n')


def page(report, private=False, state='', bad=(), missing=()):
    files = report['files']
    copies = Counter(r['sha256'] for r in files)
    first = unique(report)
    rows = []
    for r in files:
        sha = r['sha256']
        # A positive allowlist keeps source paths, prompts, local config and notes out of the mobile view.
        row = {k: r[k] for k in ('name','category','stage','bytes','status','family','model','license','ai','main') if k in r and r[k] != UNKNOWN}
        row.update(id=sha[:16], copies=copies[sha], file=Path(r['path']).name, first=r is first[sha])
        if private:
            row['protection'] = '保管破損' if sha in bad else '控え不足' if sha in missing else state
            row['risk'] = sha in bad or sha in missing or not state.startswith('別ディスク')
        else:
            row['path'] = r['path'][5:]
        rows.append(row)
    data = dict(rows=rows, private=private, date=report['date'][:10], revision=report['revision'][:10],
                issues=len(report['issues']))
    payload = encoded(data).decode().replace('<', r'\u003c')
    if not private:
        return payload.encode()
    template = (ROOT/'asset-library.html').read_text('utf8')
    template = re.sub(r'<script type="module"[^>]*></script>', '', template)
    csp = """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">"""
    # Some mobile file previews disable JavaScript. Leave the essential totals readable.
    totals = Counter()
    risk = Counter()
    for row in rows:
        if row['first']:
            totals[row['category']] += row['bytes']
            if row['risk']:
                risk[row['category']] += 1
    lines = ''.join(f'<li>{escape(cat)}　{size/1e6:.2f} MB　別媒体未確認 {risk[cat]} 件</li>'
                    for cat, size in totals.most_common())
    plain = f'<noscript>非公開　{data["date"]}　{totals.total()/1e9:.3f} GB<ul>{lines}</ul></noscript>'
    template = re.sub(r'<nav>.*?</nav>', '', template, flags=re.S)
    template = template.replace("document.querySelector('header nav').remove();", '')
    return template.replace('<!--offline-->', csp).replace('<main>', '<main>'+plain).replace('/*DATA*/null', payload).encode()


def outside(path):
    p = checked(path)
    common = Path(git('rev-parse', '--path-format=absolute', '--git-common-dir').decode().strip()).parent
    if p == common/'原本素材_backup_local'/'vault':
        git('check-ignore', '--no-index', '原本素材_backup_local/vault/objects/index')
        return p
    if any(p.is_relative_to(d) or d.is_relative_to(p) for d in [ROOT, common]) or '試し' in p.parts:
        raise ValueError('公開ツリー・試しから独立した専用の場所を指定')
    return p


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('command', choices=('web','plan','save','verify','restore','backup'))
    cli.add_argument('--config', type=Path)
    cli.add_argument('--vault', type=Path)
    cli.add_argument('--backup', type=Path)
    cli.add_argument('--snapshot')
    cli.add_argument('--dest', type=Path)
    cli.add_argument('--prefix', default='')
    args = cli.parse_args()
    if args.command == 'web':
        rev = git('rev-parse', 'HEAD').decode().strip()
        report = inspect(rev, {'sources':{}})
        sys.stdout.buffer.write(page(report))
        return
    if args.command in ('plan','save'):
        if not args.config:
            cli.error('--config')
        config = json.loads(checked(args.config).read_text('utf-8-sig'))
        rev = git('rev-parse', 'refs/remotes/origin/main').decode().strip()
        if args.command == 'plan':
            summary(inspect(rev, config))
            return
    if not args.vault:
        cli.error('--vault')
    # A standalone restore must work even after loss of the Git checkout.
    if args.command == 'restore':
        if not args.dest or not args.snapshot or args.backup:
            cli.error('restore --vault 保管先 --snapshot 索引ID --dest 新規フォルダ')
        root, dest = checked(args.vault), checked(args.dest)
        if dest.is_relative_to(root):
            cli.error('保管先には復元できません')
        restore(root, read_snapshot(root, args.snapshot), dest, args.prefix)
        return
    root = outside(args.vault)
    target = outside(args.backup) if args.backup else None
    if target and (root.is_relative_to(target) or target.is_relative_to(root)):
        cli.error('保管先とバックアップ先の重複')
    if args.command == 'backup' and not target:
        cli.error('--backup')
    all_versions = args.command == 'backup' and not args.snapshot
    if all_versions:
        # Include earlier versions and concurrent registrations. Never prune the target.
        keys = sorted(p.stem for p in checked(root/'snapshots').glob('*.json'))
        if not keys:
            cli.error('保管索引なし')
        verified = set()
        newest = None
        for version in keys:
            current = read_snapshot(root, version)
            if replicate(root, target, current, verified) != version:
                raise ValueError('控えの索引不一致 '+version)
            read_snapshot(target, version)
            if newest is None or current['date'] > newest:
                newest, key, report = current['date'], version, current
        print('照合済み索引', len(keys), '件 / 最新', key)
    elif args.command == 'save':
        for spec in config['sources'].values():
            folder = checked(spec['path'])
            if any(d and (d.is_relative_to(folder) or folder.is_relative_to(d)) for d in (root, target)):
                cli.error('入力と保管場所の重複')
        report = inspect(rev, config, root, args.snapshot)
        key = snapshot(root, report)
        print('索引', key, flush=True)
    else:
        key = args.snapshot
        if not key:
            cli.error('--snapshot')
        report = read_snapshot(root, key)
    summary(report)
    bad, missing = set(), set()
    if args.command == 'verify':
        bad = verify(root, report)
        if target:
            read_snapshot(target, key)
            missing = verify(target, report)
    elif target and not all_versions:
        if replicate(root, target, report) != key:
            raise ValueError('控えの索引不一致')
    state = '保管のみ'
    if target:
        state = '控え照合・物理媒体未確認'
        if os.name == 'nt' and re.fullmatch('[A-Za-z]:', root.drive) and re.fullmatch('[A-Za-z]:', target.drive):
            def disk(d):
                return subprocess.check_output(['powershell.exe','-NoProfile','-Command',
                    f'(Get-Partition -DriveLetter {d.drive[0]} -ErrorAction Stop).DiskNumber'], text=True).strip()
            try:
                a, b = disk(root), disk(target)
                if a.isdecimal() and b.isdecimal():
                    state = '同一ディスク' if a == b else '別ディスク照合済み'
            except subprocess.CalledProcessError:
                pass
    print(state, '破損', len(bad), '控え不足', len(missing))
    data = page(report, True, state, bad, missing)
    out = root/'reports'/(datetime.now().strftime('%Y%m%d-%H%M%S')+'-'+key[:10]+'.html')
    write_once(out, data, digest(data))
    print(out)
    if bad or missing:
        raise SystemExit('要復旧 '+', '.join(sorted(bad | missing)))


if __name__ == '__main__':
    main()
