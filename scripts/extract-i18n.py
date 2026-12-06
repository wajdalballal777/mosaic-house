import re,glob,json,html
keys={}
for f in glob.glob('public/**/*.html',recursive=True):
    s=open(f).read()
    for m in re.finditer(r'<(\w+)([^>]*?)data-i18n(-html)?="([^"]+)"([^>]*)>(.*?)</\1>',s,re.S):
        k=m.group(4); txt=m.group(6).strip()
        if not m.group(3): txt=re.sub(r'<[^>]+>','',txt)
        keys.setdefault(k,html.unescape(re.sub(r'\s+',' ',txt)))
    for m in re.finditer(r'data-i18n-attr="([^"]+)"',s):
        for pair in m.group(1).split(','):
            a,k=[x.strip() for x in pair.split(':')]
            keys.setdefault(k,'')
json.dump(keys,open('/tmp/static_keys.json','w'),ensure_ascii=False,indent=1)
print(len(keys))
