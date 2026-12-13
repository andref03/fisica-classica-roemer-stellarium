import json, math
import urllib.parse, urllib.request
from datetime import datetime,timedelta,timezone
BASE='http://127.0.0.1:8090'

def post(path,fields):
    req=urllib.request.Request(BASE+path,data=urllib.parse.urlencode(fields).encode(),method='POST')
    with urllib.request.urlopen(req,timeout=10) as r:return r.read().decode()
def get(path):
    with urllib.request.urlopen(BASE+path,timeout=10) as r:return json.loads(r.read().decode())
def jd(dt):return dt.timestamp()/86400+2440587.5
def set_prop(v):post('/api/stelproperty/set',{'id':'SolarSystem.flagLightTravelTime','value':'true' if v else 'false'})
def angular(a,b):
    ra1,dec1=math.radians(a['ra']),math.radians(a['dec']); ra2,dec2=math.radians(b['ra']),math.radians(b['dec'])
    c=math.sin(dec1)*math.sin(dec2)+math.cos(dec1)*math.cos(dec2)*math.cos(ra1-ra2)
    return math.degrees(math.acos(max(-1,min(1,c))))

epochs=['2025-06-26','2025-07-24','2025-08-21','2025-09-18','2025-10-16','2025-11-13','2025-12-11','2026-01-08','2026-02-05','2026-03-05','2026-04-02','2026-04-21']
out={}
for enabled in (False,True):
    set_prop(enabled); found={}
    for ep in epochs:
        center=datetime.strptime(ep,'%Y-%m-%d').replace(tzinfo=timezone.utc)
        start=center-timedelta(days=2); end=center+timedelta(days=2)
        vals=[]
        for i in range(int((end-start).total_seconds()/1800)+1):
            dt=start+timedelta(minutes=30*i); post('/api/main/time',{'time':f'{jd(dt):.9f}','timerate':'0'})
            io=get('/api/objects/info?name=Io&format=json'); ju=get('/api/objects/info?name=Jupiter&format=json')
            sep=angular(io,ju); vals.append((sep,dt,float(ju['distance'])))
        minima=[]
        for i in range(1,len(vals)-1):
            if vals[i][0] < vals[i-1][0] and vals[i][0] <= vals[i+1][0]: minima.append(vals[i])
        found[ep]=sorted(minima,key=lambda x:x[0])[:3]
    out['on' if enabled else 'off']=found
text=json.dumps(out,ensure_ascii=False,default=str,indent=2)
with open(r'C:\Users\andre\OneDrive\Desktop\vscode-projects\fisica-classica\.tools\conjunctions.json','w',encoding='utf-8') as f:f.write(text)
print(text)
