import fs from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const transport = new StdioClientTransport({
  command: 'node', args: ['node_modules/stellarium-mcp/build/index.js'], cwd: process.cwd(),
  env: { ...process.env, STELLARIUM_HOST: 'localhost', STELLARIUM_PORT: '8090' }
});
const client = new Client({ name: 'roemer-activity-collector', version: '1.0.0' });
await client.connect(transport);
async function call(name, args = {}) {
  const r = await client.callTool({ name, arguments: args });
  if (r.isError) throw new Error(`${name}: ${r.content?.map(x => x.text).join('\n')}`);
  return JSON.parse(r.content[0].text);
}
function sep(a,b) {
  const d = (a.ra-b.ra)*Math.PI/180;
  const dec1=a.dec*Math.PI/180, dec2=b.dec*Math.PI/180;
  return Math.acos(Math.max(-1,Math.min(1,Math.sin(dec1)*Math.sin(dec2)+Math.cos(dec1)*Math.cos(dec2)*Math.cos(d))))*180/Math.PI;
}
function iso(ms) { return new Date(ms).toISOString().replace('.000Z','Z'); }
const epochs=['2025-06-26','2025-07-24','2025-08-21','2025-09-18','2025-10-16','2025-11-13','2025-12-11','2026-01-08','2026-02-05','2026-03-05','2026-04-02','2026-04-21'];
const step=10*60*1000;
async function at(ms) {
  await call('set_time',{utc:iso(ms),timerate:0});
  const [io,j]=await Promise.all([call('get_object_info',{name:'Io'}),call('get_object_info',{name:'Jupiter'})]);
  return {ms, sep:sep(io,j), D:j.distance, Dkm:j['distance-km'], ioD:io.distance, jsize:j['size-dd']};
}
async function scan(enabled) {
  await call('set_property',{id:'SolarSystem.flagLightTravelTime',value:String(enabled)});
  const byEpoch={};
  for (const ep of epochs) {
    const center=Date.parse(`${ep}T00:00:00Z`), start=center-3*86400000, end=center+3*86400000;
    const vals=[];
    for (let t=start;t<=end;t+=step) vals.push(await at(t));
    const minima=[];
    for (let i=1;i<vals.length-1;i++) if(vals[i].sep<vals[i-1].sep && vals[i].sep<=vals[i+1].sep) {
      let best=vals[i];
      for(let t=best.ms-step;t<=best.ms+step;t+=60000){const x=await at(t);if(x.sep<best.sep)best=x;}
      minima.push(best);
    }
    minima.sort((a,b)=>a.ms-b.ms);
    byEpoch[ep]=minima;
    process.stderr.write(`${enabled?'ON':'OFF'} ${ep}: ${minima.length} minima\n`);
  }
  return byEpoch;
}
try {
  const status=await call('get_status');
  const off=await scan(false);
  const on=await scan(true);
  const events=[];
  let n=0;
  for(const ep of epochs){
    const a=off[ep], b=on[ep];
    const count=Math.min(a.length,b.length);
    for(let i=0;i<count;i++){
      const x=a[i],y=b[i], D=(x.D+y.D)/2;
      const back=x.ioD>x.D;
      const occultation=Math.min(x.sep,y.sep)<=Math.max(x.jsize,y.jsize)/2;
      n++;
      events.push({id:`M${String(n).padStart(2,'0')}`,epoca:ep,t_sem:iso(x.ms),t_com:iso(y.ms),D_UA:D,D_km:(x.Dkm+y.Dkm)/2,tipo_evento:occultation?(back?'ocultacao':'transito'):'conjuncao_aparente',criterio:'Mínimo local da separação angular aparente entre Io e Júpiter; varredura de 10 min e refinamento de 1 min em torno de cada mínimo; mesma ordem temporal na janela para ambos os modos.',sep_sem_deg:x.sep,sep_com_deg:y.sep,distancia_Io_sem_UA:x.ioD,distancia_Jupiter_sem_UA:x.D});
    }
  }
  fs.writeFileSync('../dados_roemer_stellarium_mcp.json',JSON.stringify({status,epochs,events,off,on},null,2),'utf8');
  const header=['id','epoca','tipo_evento','t_sem','t_com','D_UA','versao','criterio','evidencia','descartado','justificativa'];
  const esc=v=>'"'+String(v??'').replaceAll('"','""')+'"';
  const rows=events.map(e=>[e.id,e.epoca,e.tipo_evento,e.t_sem,e.t_com,e.D_UA,'26.3',e.criterio,`MCP Stellarium; sep sem=${e.sep_sem_deg}; sep com=${e.sep_com_deg}; D=${e.D_km} km`,'',''].map(esc).join(','));
  fs.writeFileSync('../dados_roemer_stellarium.csv',[header.join(','),...rows].join('\n')+'\n','utf8');
  process.stdout.write(JSON.stringify({status,events},null,2));
} finally { await client.close(); }
