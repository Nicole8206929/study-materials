#!/usr/bin/env python3
"""Fail if a public shelf contains original books or points at their files."""
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit, unquote

ROOT = Path(__file__).resolve().parents[1]
ALLOWED_KEYS = {'id','title','author','cat','catName','desc','pages','size','year','format','bytes','tags','searchTitles','preview','subcat','ownerAccess','cats','subcats'}
FORBIDDEN = {'.pdf','.epub','.mobi','.zip','.rar','.7z','.tar','.gz'}


def check_owner_access(book_id, access):
    assert set(access)=={'provider','view','download'}, 'Invalid owner access'
    if access['provider'] == 'owner-service':
        assert book_id == 'upload-737626449', 'Unknown private service book'
        for intent in ['view', 'download']:
            assert access[intent] == f'owner-original.html?book=gtm-20261207&intent={intent}', 'Invalid private service entry'
        return
    assert access['provider']=='github-private', 'Invalid owner access provider'
    for key in ['view','download']:
        check_owner_url(access[key])


def check_owner_url(value):
    assert isinstance(value, str) and '\\' not in value, 'Invalid owner link'
    url = urlsplit(value)
    assert url.scheme == 'https' and url.netloc == 'github.com' and not url.query and not url.fragment, 'Unprotected owner link'
    assert re.match(r'^/Nicole8206929/study-materials-originals/(?:blob/|raw/|releases/(?:tag|download)/)', url.path), 'Owner link must stay in the private repository'
    assert not any(p in {'.', '..'} or any(ord(c) < 32 for c in p) for p in unquote(url.path).split('/')), 'Unsafe owner path'


def check_study_editions():
    data = json.loads((ROOT / 'study-editions.json').read_text(encoding='utf-8'))
    assert set(data) == {'version', 'books'} and data['version'] == 1 and isinstance(data['books'], dict), 'Invalid study-edition catalogue'
    required = {'title', 'scope', 'sample', 'preview'}
    optional = {'pdf', 'original', 'combined', 'answers', 'source'}
    for book_id, editions in data['books'].items():
        assert re.fullmatch(r'[A-Za-z0-9_-]+', book_id) and isinstance(editions, list) and editions, 'Invalid study-edition book ID or entries'
        for edition in editions:
            assert required <= set(edition) <= required | optional, 'Invalid study-edition fields'
            assert 'pdf' in edition or ('answers' in edition and 'combined' not in edition) or 'source' in edition, 'Missing study-edition PDF, answers or source'
            assert all(isinstance(edition[key], str) and edition[key].strip() for key in ('title', 'scope')), 'Missing study-edition title or scope'
            assert isinstance(edition['sample'], bool), 'Missing study-edition sample flag'
            for key in set(edition) - {'title', 'scope', 'sample'}:
                check_owner_url(edition[key])


def check_shelf_curation():
    path = ROOT / 'shelf-curation.json'
    if not path.exists():
        return
    data = json.loads(path.read_text(encoding='utf-8'))
    assert set(data) == {'version', 'excluded'} and data['version'] == 1, 'Invalid shelf curation version'
    exclusions = data['excluded']
    assert isinstance(exclusions, dict), 'Invalid shelf exclusions'
    for book_id, entry in exclusions.items():
        assert re.fullmatch(r'[A-Za-z0-9_-]+', book_id), 'Invalid archived shelf ID'
        assert isinstance(entry, dict) and set(entry) <= {'replacement', 'location', 'view'}, 'Invalid shelf entry'
        if 'replacement' in entry:
            assert isinstance(entry['replacement'], str) and re.fullmatch(r'[A-Za-z0-9_-]+', entry['replacement']), 'Invalid replacement ID'
            assert entry['replacement'] not in exclusions, 'Replacement card is archived'
        if 'location' in entry:
            assert 'replacement' in entry and isinstance(entry['location'], str) and entry['location'].strip(), 'Invalid replacement location'
        if 'view' in entry:
            assert 'replacement' in entry and 'location' in entry, 'Missing replacement location for shortcut'
            check_owner_url(entry['view'])

def check_upload_receipts():
    fields={'version','batch','stage','message','updatedAt','cat','cats','subcats','bookIds','sourceCount','failurePhase'}
    for path in (ROOT/'upload-status').glob('*.json'):
        value=json.loads(path.read_text(encoding='utf-8'))
        assert isinstance(value,dict) and set(value)<=fields, 'Unexpected public upload receipt field'
        assert value.get('batch')==path.stem, 'Mismatched upload receipt'
        assert not re.search(r'(?i)\b[0-9a-f]{64}\b',json.dumps(value)), 'Private digest in public receipt'


def validate():
    check_upload_receipts()
    check_study_editions()
    check_shelf_curation()
    data = json.loads((ROOT / 'books.json').read_text(encoding='utf-8'))
    assert data['access'] == 'public-preview-only'
    assert 1 <= data['previewLimit'] <= 10
    assert data['books']
    categories = data['categories']
    assert isinstance(categories, list) and categories
    category_names = {}
    for category in categories:
        assert re.fullmatch(r'[a-z][a-z0-9-]*', category['id']) and category['id'] != 'all'
        assert isinstance(category['name'], str) and category['name'].strip()
        assert category['id'] not in category_names, 'Duplicate category ID'
        category_names[category['id']] = category['name']
    assert len(set(category_names.values())) == len(category_names), 'Duplicate category name'
    if data.get('categoryGroups'):
        grouped = [id for group in data['categoryGroups'] for id in group['ids']]
        assert len(grouped) == len(set(grouped)) and set(grouped) == set(category_names), 'Invalid category groups'
    for legacy, target in data.get('categoryAliases', {}).items():
        assert legacy not in category_names and target['cat'] in category_names, 'Invalid category alias'
    ids = set()
    subcategories=data.get('subcategories',[])
    assert len({s['id'] for s in subcategories})==len(subcategories),'Duplicate subcategory'
    for sub in subcategories:
        assert sub['parent'] in category_names and re.fullmatch(r'[a-z][a-z0-9-]*',sub['id']) and sub['name'].strip(), 'Invalid subcategory'
    for legacy, target in data.get('subcategoryAliases', {}).items():
        assert legacy not in {s['id'] for s in subcategories} and target['subcat'] in {s['id'] for s in subcategories}, 'Invalid subcategory alias'
    for b in data['books']:
        assert len(b['tags'])==len(set(b['tags'])), 'Duplicate book tag'
    images = set()
    for book in data['books']:
        assert all(isinstance(book.get(key),str) and book[key].strip()
                   for key in ['id','title','author','cat','catName','desc']), 'Missing required book text; the browser would reject the catalogue'
        assert not set(book)-ALLOWED_KEYS, f"Unexpected public fields: {book['id']}"
        assert book['id'] not in ids
        ids.add(book['id'])
        assert category_names.get(book['cat']) == book['catName'], f"Category mismatch: {book['id']}"
        selected=book.get('cats',[book['cat']])
        assert isinstance(selected,list) and selected and selected[0]==book['cat'] and all(isinstance(c,str) and c in category_names for c in selected), 'Invalid category membership'
        assert len(set(selected))==len(selected), 'Duplicate category membership'
        assert book['format'] in ('PDF','EPUB')
        children=book.get('subcats',[book['subcat']] if book.get('subcat') else [])
        assert isinstance(children,list) and all(isinstance(child,str) and any(s['id']==child and s['parent'] in selected for s in subcategories) for child in children),'Subcategory mismatch'
        assert len(set(children))==len(children),'Duplicate subcategory membership'
        if book.get('subcat'):assert children and children[0]==book['subcat'],'Primary subcategory mismatch'
        if book.get('ownerAccess'):check_owner_access(book['id'], book['ownerAccess'])
        preview = book['preview']
        assert 1 <= len(preview['images']) == preview['pageCount'] <= data['previewLimit']
        source_pages = preview.get('sourcePageCount') or book.get('pages')
        if isinstance(source_pages, int) and source_pages > 0:
            if source_pages == 1:
                assert preview.get('kind') == 'title-card' and preview['pageCount'] == 1, 'Single-page documents require a title card'
            else:
                assert preview['pageCount'] < source_pages, f"Preview contains a complete book: {book['id']}"
        for image in preview['images']:
            assert re.fullmatch(r'previews/[A-Za-z0-9_-]+/page-\d{3}\.webp', image)
            assert image.startswith(f"previews/{book['id']}/")
            path = ROOT / image
            content = path.read_bytes()
            assert content[:4] == b'RIFF' and content[8:12] == b'WEBP'
            images.add(image)
    for path in ROOT.rglob('*'):
        relative = path.relative_to(ROOT)
        if set(relative.parts) & {'.git','node_modules','.venv','__pycache__'}:
            continue
        assert not path.is_symlink(), f'Symlink not permitted: {relative}'
        if path.is_file():
            assert path.suffix.lower() not in FORBIDDEN, f'Original/archive found: {relative}'
            assert path.name != '.env' and not path.name.startswith('.env.'), f'Environment file found: {relative}'
            if path.suffix.lower() == '.webp':
                assert relative.as_posix() in images, f'Unlisted preview: {relative}'
    print(f'PASS: {len(ids)} books; {len(images)} limited previews; no public originals; all owner links allowlisted')


if __name__ == '__main__':
    try:
        validate()
    except Exception as exc:
        print(f'FAIL: {exc}', file=sys.stderr)
        sys.exit(1)
