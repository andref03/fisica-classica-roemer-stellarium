import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root=path.resolve(process.cwd(),'..');
const userDir=path.join(process.env.APPDATA,'Stellarium');
const epochs=['2025-06-26','2025-07-24','2025-08-21','2025-09-18','2025-10-16','2025-11-13','2025-12-11','2026-01-08','2026-02-05','2026-03-05','2026-04-02','2026-04-21'];
const files=fs.readdirSync(userDir).map(name=>({name,mtime:fs.statSync(path.join(userDir,name)).mtimeMs}));
const runs=new Map();
for(const f of files){const m=f.name.match(/^roemer_([a-z0-9]+)_(202[56]-\d\d-\d\d)\.txt$/);if(m){const a=runs.get(m[1])||[];a.push(f);runs.set(m[1],a);}}
const candidates=[...runs.entries()].filter(([,a])=>epochs.every(ep=>a.some(f=>f.name.endsWith(`_${ep}.txt`))));
if(!candidates.length)throw new Error('No complete set of per-epoch MCP output files found. Run run_roemer_mcp.mjs first.');
candidates.sort((a,b)=>Math.max(...b[1].map(f=>f.mtime))-Math.max(...a[1].map(f=>f.mtime)));
const [runId,runFiles]=candidates[0],rawEpochs={},events=[];
for(const ep of epochs){
  const f=runFiles.find(x=>x.name.endsWith(`_${ep}.txt`));
  const text=fs.readFileSync(path.join(userDir,f.name),'utf8'),marker=`ROEMER_MCP_JSON=${ep}=`,i=text.lastIndexOf(marker);
  if(i<0)throw new Error(`Missing output marker in ${f.name}`);
  const raw=JSON.parse(text.slice(i+marker.length).split(/\r?\n/)[0]); rawEpochs[ep]=raw;
  const off=raw.off[ep]||[],on=raw.on[ep]||[],used=new Set();
  for(const a of off){
    let best=-1,bestAbs=Infinity;
    for(let j=0;j<on.length;j++)if(!used.has(j)){
      const d=(on[j].ms-a.ms)/60000,ad=Math.abs(d);
      if(ad<=120&&ad<bestAbs){best=j;bestAbs=ad;}
    }
    const b=best<0?null:on[best];if(b)used.add(best);
    const delta=b?(b.ms-a.ms)/1000:null,D=b?(a.D+b.D)/2:a.D;
    const inside=!!b&&a.sep<=a.jsize/2&&b.sep<=b.jsize/2;
    const sideA=a.ioD>a.D?'behind':'foreground',sideB=b?(b.ioD>b.D?'behind':'foreground'):'';
    let reason='';
    if(!b)reason='No enabled minimum within +/-120 min; pair is not auditable.';
    else if(delta<=0)reason='Enabled mode is not later; incompatible pairing retained as discarded.';
    else if(delta>7200)reason='Time difference exceeds 120 min; pairing is unsafe.';
    else if(!inside)reason='Minimum separation is outside Jupiter apparent radius in at least one mode.';
    else if(sideA!==sideB)reason='Foreground/background geometry differs between modes.';
    const valid=!reason;
    events.push({id:`R${String(events.length+1).padStart(3,'0')}`,epoch:ep,t_sem:new Date(a.ms).toISOString(),t_com:b?new Date(b.ms).toISOString():'',delta_s:delta,D_UA:D,D_km:b?(a.Dkm+b.Dkm)/2:a.Dkm,event_type:inside?(sideA==='behind'?'occultation':'transit'):'external_approach',sep_off_deg:a.sep,sep_on_deg:b?.sep??null,discarded:valid?'no':'yes',reason,criterion:'Local Io-Jupiter apparent-separation minimum; 60-min grid plus 2-min local refinement; nearest unused paired minimum within +/-120 min.'});
  }
  for(let j=0;j<on.length;j++)if(!used.has(j))events.push({id:`R${String(events.length+1).padStart(3,'0')}`,epoch:ep,t_sem:'',t_com:new Date(on[j].ms).toISOString(),delta_s:null,D_UA:on[j].D,D_km:on[j].Dkm,event_type:'unpaired',sep_off_deg:null,sep_on_deg:on[j].sep,discarded:'yes',reason:'Enabled minimum without a disabled counterpart within +/-120 min.',criterion:'Local Io-Jupiter apparent-separation minimum.'});
}
const version=execFileSync('powershell.exe',['-NoProfile','-Command',`(Get-Item -LiteralPath 'C:\\Program Files\\Stellarium\\stellarium.exe').VersionInfo.ProductVersion`],{encoding:'utf8'}).trim();
const valid=events.filter(e=>e.discarded==='no');
const result={run_id:runId,version,location:{name:'Montes Claros',latitude:-16.735000610351562,longitude:-43.861671447753906,altitude_m:686},epochs,valid_count:valid.length,events,raw:rawEpochs,method_note:'This geometric scan identifies transits and occultations; it does not identify eclipses in Jupiter shadow. The light-travel correction is Stellarium output, not an independent measurement of c.'};
fs.writeFileSync(path.join(root,'dados_roemer_stellarium_mcp.json'),JSON.stringify(result,null,2),'utf8');
const header=['id','epoca','tipo_evento','t_sem','t_com','delta_s','D_UA','versao','criterio','evidencia','descartado','justificativa'];
const esc=x=>'"'+String(x??'').replaceAll('"','""')+'"';
const rows=events.map(e=>[e.id,e.epoch,e.event_type,e.t_sem,e.t_com,e.delta_s,e.D_UA,version,e.criterion,`MCP Stellarium ${version}; angular separations ${e.sep_off_deg}/${e.sep_on_deg} deg; distance ${e.D_km} km`,e.discarded==='yes'?'sim':'nao',e.reason].map(esc).join(','));
fs.writeFileSync(path.join(root,'dados_roemer_stellarium.csv'),[header.join(','),...rows].join('\n')+'\n','utf8');
console.log(JSON.stringify({runId,version,total:events.length,valid:valid.length,perEpoch:epochs.map(ep=>({epoch:ep,valid:valid.filter(e=>e.epoch===ep).length})),deltaRange:[Math.min(...valid.map(e=>e.delta_s)),Math.max(...valid.map(e=>e.delta_s))],distanceRange:[Math.min(...valid.map(e=>e.D_UA)),Math.max(...valid.map(e=>e.D_UA))]},null,2));
