import json
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

BASE='http://127.0.0.1:8090'

def post(path, fields):
    data=urllib.parse.urlencode(fields).encode()
    req=urllib.request.Request(BASE+path, data=data, method='POST')
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.read().decode()

def get(path):
    with urllib.request.urlopen(BASE+path, timeout=10) as r:
        return json.loads(r.read().decode())

def set_property(enabled):
    post('/api/stelproperty/set', {'id':'SolarSystem.flagLightTravelTime','value':'true' if enabled else 'false'})

def set_jd(jd):
    post('/api/main/time', {'time':f'{jd:.9f}','timerate':'0'})

def jd(dt):
    return dt.timestamp()/86400 + 2440587.5

# Coleta em 12 épocas, janela de 6 dias, passo de 1 hora.
epochs=['2025-06-26','2025-07-24','2025-08-21','2025-09-18','2025-10-16','2025-11-13','2025-12-11','2026-01-08','2026-02-05','2026-03-05','2026-04-02','2026-04-21']

for enabled in (False, True):
    set_property(enabled)
    events=[]
    print('LIGHT', 'on' if enabled else 'off')
    for ep in epochs:
        center=datetime.strptime(ep,'%Y-%m-%d').replace(tzinfo=timezone.utc)
        start=center-timedelta(days=3)
        end=center+timedelta(days=3)
        prev=None
        for i in range(int((end-start).total_seconds()/3600)+1):
            dt=start+timedelta(hours=i)
            set_jd(jd(dt))
            io=get('/api/objects/info?name=Io&format=json')
            jup=get('/api/objects/info?name=Jupiter&format=json')
            illum=float(io.get('illumination',100))/100
            now=(illum < 0.02)
            if prev is not None and now != prev:
                events.append({'epoca':ep,'utc':dt.isoformat(timespec='seconds'),'illumination':illum,'shadow':now,'D_UA':float(jup['distance'])})
            prev=now
    print(json.dumps(events, ensure_ascii=False, indent=2))
