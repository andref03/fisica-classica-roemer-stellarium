import csv, json, math, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone

BASE='http://127.0.0.1:8090'
UTC=timezone.utc

def post(path, fields):
    req=urllib.request.Request(BASE+path, data=urllib.parse.urlencode(fields).encode(), method='POST')
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.read().decode()

def get(path):
    with urllib.request.urlopen(BASE+path, timeout=10) as r:
        return json.loads(r.read().decode())

def set_property(enabled):
    post('/api/stelproperty/set', {'id':'SolarSystem.flagLightTravelTime','value':'true' if enabled else 'false'})

def set_jd(jd):
    post('/api/main/time', {'time':f'{jd:.9f}','timerate':'0'})

def to_jd(dt):
    return dt.timestamp()/86400.0 + 2440587.5

def separation(a,b):
    ra1,dec1=math.radians(a['ra']),math.radians(a['dec'])
    ra2,dec2=math.radians(b['ra']),math.radians(b['dec'])
    c=math.sin(dec1)*math.sin(dec2)+math.cos(dec1)*math.cos(dec2)*math.cos(ra1-ra2)
    return math.degrees(math.acos(max(-1.0,min(1.0,c))))

epochs=['2025-06-26','2025-07-24','2025-08-21','2025-09-18','2025-10-16','2025-11-13','2025-12-11','2026-01-08','2026-02-05','2026-03-05','2026-04-02','2026-04-21']
output={'off':{},'on':{}}

for mode,enabled in [('off',False),('on',True)]:
    set_property(enabled)
    for ep in epochs:
        center=datetime.strptime(ep,'%Y-%m-%d').replace(tzinfo=UTC)
        start=center-timedelta(days=3)
        end=center+timedelta(days=3)
        vals=[]
        dt=start
        while dt <= end:
            set_jd(to_jd(dt))
            io=get('/api/objects/info?name=Io&format=json')
            ju=get('/api/objects/info?name=Jupiter&format=json')
            sep=separation(io,ju)
            vals.append({'utc':dt.isoformat(timespec='seconds').replace('+00:00','Z'),'sep_deg':sep,'D_UA':float(ju['distance']),'jupiter_diam_deg':float(ju.get('size-dd',0.0)),'io_vmag':float(io['vmag'])})
            dt += timedelta(minutes=30)
        minima=[]
        for i in range(1,len(vals)-1):
            if vals[i]['sep_deg'] < vals[i-1]['sep_deg'] and vals[i]['sep_deg'] <= vals[i+1]['sep_deg']:
                # Refine within ±30 min by 1-minute samples
                best=dict(vals[i])
                base=datetime.fromisoformat(vals[i]['utc'].replace('Z','+00:00'))
                for minute in range(-30,31):
                    t=base+timedelta(minutes=minute)
                    set_jd(to_jd(t)); io=get('/api/objects/info?name=Io&format=json'); ju=get('/api/objects/info?name=Jupiter&format=json')
                    sep=separation(io,ju)
                    if sep < best['sep_deg']:
                        best={'utc':t.isoformat(timespec='seconds').replace('+00:00','Z'),'sep_deg':sep,'D_UA':float(ju['distance']),'jupiter_diam_deg':float(ju.get('size-dd',0.0)),'io_vmag':float(io['vmag'])}
                minima.append(best)
        minima.sort(key=lambda x:x['sep_deg'])
        output[mode][ep]=minima[:2]

csv_path=r'C:\Users\andre\OneDrive\Desktop\vscode-projects\fisica-classica\dados_roemer_stellarium.csv'
with open(csv_path,'w',newline='',encoding='utf-8') as f:
    w=csv.writer(f)
    w.writerow(['id','epoca','tipo_evento','t_sem','t_com','D_UA','versao','criterio','evidencia','descartado','justificativa'])
    n=0
    for ep in epochs:
        off=output['off'][ep]; on=output['on'][ep]
        for rank in range(max(len(off),len(on))):
            if rank>=len(off) or rank>=len(on):
                continue
            a,b=off[rank],on[rank]
            sep_min=min(a['sep_deg'],b['sep_deg'])
            diam=max(a['jupiter_diam_deg'],b['jupiter_diam_deg'])
            tipo='ocultacao' if sep_min <= diam/2.0 else 'conjuncao_aparente'
            n+=1
            evid=f"MCP Stellarium; minima aparente Io-Jupiter; sep_off={a['sep_deg']:.6f} deg; sep_on={b['sep_deg']:.6f} deg; Jupiter diam={diam:.6f} deg"
            criterio='Primeiro mínimo local da separação angular centro-a-centro, identificado em janela de ±3 dias e refinado em passos de 1 minuto.'
            w.writerow([f'S{n:02d}',ep,tipo,a['utc'],b['utc'],round((a['D_UA']+b['D_UA'])/2.0,12),'Stellarium 26.3',criterio,evid,'',''])

with open(r'C:\Users\andre\OneDrive\Desktop\vscode-projects\fisica-classica\.tools\coleta_stellarium.json','w',encoding='utf-8') as f:
    json.dump(output,f,ensure_ascii=False,indent=2)

print(json.dumps(output,ensure_ascii=False,indent=2))
print('CSV',csv_path)
