import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root=path.resolve(process.cwd(),'..');
const baseScript=fs.readFileSync(path.join(process.cwd(),'scan_roemer.ssc'),'utf8');
const allEpochs=['2025-06-26','2025-07-24','2025-08-21','2025-09-18','2025-10-16','2025-11-13','2025-12-11','2026-01-08','2026-02-05','2026-03-05','2026-04-02','2026-04-21'];
const epochs=process.env.ROEMER_EPOCHS?process.env.ROEMER_EPOCHS.split(','):allEpochs;
const runId=Date.now().toString(36);
const transport=new StdioClientTransport({command:'node',args:['node_modules/stellarium-mcp/build/index.js'],cwd:process.cwd(),env:{...process.env,STELLARIUM_HOST:'localhost',STELLARIUM_PORT:'8090'}});
const client=new Client({name:'roemer-data-export',version:'1.0.0'});
await client.connect(transport);
async function call(name,args={}){
  const r=await client.callTool({name,arguments:args});
  if(r.isError) throw new Error(`${name}: ${r.content?.map(x=>x.text).join('\n')}`);
  return r.content?.map(x=>x.text).join('\n')||'';
}
try {
  const status=JSON.parse(await call('get_status'));
  const version=execFileSync('powershell.exe',['-NoProfile','-Command',`(Get-Item -LiteralPath 'C:\\Program Files\\Stellarium\\stellarium.exe').VersionInfo.ProductVersion`],{encoding:'utf8'}).trim();
  const events=[];
  for(const ep of epochs){
    const code=baseScript.replace('__EPOCH__',ep).replaceAll('__RUNID__',runId);
    await call('run_script',{code});
    const savedOutput=path.join(process.env.APPDATA,'Stellarium',`roemer_${runId}_${ep}.txt`);
    const marker=`ROEMER_MCP_JSON=${ep}=`;
    let out='',idx=-1;
    for(let wait=0;wait<60;wait++){
      await new Promise(r=>setTimeout(r,1000));
      if(!fs.existsSync(savedOutput)) continue;
      out=fs.readFileSync(savedOutput,'utf8'); idx=out.lastIndexOf(marker);
      if(idx>=0) break;
    }
    if(idx<0) throw new Error(`Sem saída para ${ep}; confira o motor de scripts do Stellarium.`);
    const raw=JSON.parse(out.slice(idx+marker.length).split(/\r?\n/)[0]);
    const off=raw.off[ep]||[], on=raw.on[ep]||[];
    for(let i=0;i<Math.min(off.length,on.length);i++){
      const a=off[i],b=on[i],D=(a.D+b.D)/2,occult=Math.min(a.sep,b.sep)<=Math.max(a.jsize,b.jsize)/2;
      events.push({id:`M${String(events.length+1).padStart(2,'0')}`,epoca:ep,t_sem:new Date(a.ms).toISOString(),t_com:new Date(b.ms).toISOString(),D_UA:D,D_km:(a.Dkm+b.Dkm)/2,tipo_evento:occult?(a.ioD>a.D?'ocultacao':'transito'):'conjuncao_aparente',separacao_sem_graus:a.sep,separacao_com_graus:b.sep,distancia_Io_sem_UA:a.ioD,distancia_Jupiter_sem_UA:a.D,criterio:'Mínimo local da separação angular aparente Io-Júpiter em janela de ±3 dias; amostragem inicial de 60 min e refinamento de 2 min; pareamento por ordem cronológica na mesma janela.'});
    }
    process.stderr.write(`${ep}: ${events.filter(e=>e.epoca===ep).length} pares\n`);
  }
  const data={status,versao:version,epocas:epochs,eventos:events,nota:'O mínimo angular identifica passagem aparente, mas a classificação de eclipse exige modelar a sombra joviana. Registros sem classificação geométrica de sombra não são chamados de eclipses.'};
  fs.writeFileSync(path.join(root,'dados_roemer_stellarium_mcp.json'),JSON.stringify(data,null,2),'utf8');
  const header=['id','epoca','tipo_evento','t_sem','t_com','D_UA','versao','criterio','evidencia','descartado','justificativa'];
  const esc=x=>'"'+String(x??'').replaceAll('"','""')+'"';
  const rows=events.map(e=>[e.id,e.epoca,e.tipo_evento,e.t_sem,e.t_com,e.D_UA,version,e.criterio,`MCP Stellarium ${version}; separações ${e.separacao_sem_graus}°/${e.separacao_com_graus}°; distância ${e.D_km} km`,'',''].map(esc).join(','));
  fs.writeFileSync(path.join(root,'dados_roemer_stellarium.csv'),[header.join(','),...rows].join('\n')+'\n','utf8');
  console.log(JSON.stringify({versao:version,local:status.location,n:events.length,por_epoca:events.reduce((m,e)=>(m[e.epoca]=(m[e.epoca]||0)+1,m),{}),eventos:events},null,2));
} finally { await client.close(); }
