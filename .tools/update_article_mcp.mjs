import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve(process.cwd(),'..');
const articlePath=path.join(root,'artigo_roemer.tex');
const cp1252=new Map([[0x20ac,0x80],[0x201a,0x82],[0x0192,0x83],[0x201e,0x84],[0x2026,0x85],[0x2020,0x86],[0x2021,0x87],[0x02c6,0x88],[0x2030,0x89],[0x0160,0x8a],[0x2039,0x8b],[0x0152,0x8c],[0x017d,0x8e],[0x2018,0x91],[0x2019,0x92],[0x201c,0x93],[0x201d,0x94],[0x2022,0x95],[0x2013,0x96],[0x2014,0x97],[0x02dc,0x98],[0x2122,0x99],[0x0161,0x9a],[0x203a,0x9b],[0x0153,0x9c],[0x017e,0x9e],[0x0178,0x9f]]);
function repairToken(token){
  if(!/[Ãâ]/.test(token))return token;
  const bytes=[];
  for(const c of token){const n=c.codePointAt(0);if(n<=255)bytes.push(n);else if(cp1252.has(n))bytes.push(cp1252.get(n));else return token;}
  try{return new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(bytes));}catch{return token;}
}
function repair(s){return s.replace(/[^\s{}$\\]*[Ãâ][^\s{}$\\]*/g,repairToken);}
function replaceBetween(s,start,end,value){const a=s.indexOf(start),b=s.indexOf(end,a+start.length);if(a<0||b<0)throw new Error(`Section boundary missing: ${start} / ${end}`);return s.slice(0,a)+value+'\n\n'+s.slice(b);}
let tex=repair(fs.readFileSync(articlePath,'utf8'));
let sawLongtable=false;
tex=tex.split(/\r?\n/).filter(line=>{if(line.trim()==='\\usepackage{longtable}'){if(sawLongtable)return false;sawLongtable=true;}return true;}).join('\n');
if(!sawLongtable)tex=tex.replace('\\usepackage{tikz}','\\usepackage{tikz}\n\\usepackage{longtable}');
tex=replaceBetween(tex,'\\title{','\\author{',String.raw`\title{Reconstrução computacional do método de Rømer com Io e o Stellarium\\[4pt]\large A computational reconstruction of Rømer's method using Io and Stellarium}`);
tex=tex.replace(/\\date\{[^}]*\}/,'\\date{13 de dezembro de 2026}');
tex=tex.replaceAll('[DATA]','13 de dezembro de 2026');
tex=replaceBetween(tex,'\\begin{abstract}','\\section*{Abstract}',String.raw`\begin{abstract}
Este trabalho reconstrói computacionalmente o argumento de Rømer sobre a propagação finita da luz usando passagens aparentes de Io diante e atrás do disco de Júpiter no Stellarium 26.3.0, controlado pelo protocolo MCP local. Foram examinadas 12 épocas entre junho de 2025 e abril de 2026. Uma varredura automatizada localizou mínimos da separação angular, comparou os horários com a correção de tempo-luz desligada e ligada e registrou distância e instante em UTC. Dos 88 registros candidatos, 68 pares passaram os critérios geométricos e temporais; os demais foram mantidos no CSV com justificativa de descarte. O ajuste linear completo forneceu $\hat c_{\mathrm{sim}}=294\,052\pm115\,605~\mathrm{km/s}$, com erro relativo de 1,91\% em relação ao valor de referência. A dispersão e a incerteza elevada limitam a precisão. Como o Stellarium gera os horários com um modelo que já inclui a propagação da luz, esse resultado verifica internamente o simulador e não constitui uma determinação observacional independente de $c$.

\textbf{Palavras-chave:} Rømer; Io; Stellarium; MCP; tempo de propagação da luz; regressão linear.
\end{abstract}`);
tex=replaceBetween(tex,'\\section*{Abstract}','\\section{Introdu',String.raw`\section*{Abstract}
This work computationally reconstructs Rømer's argument for finite light propagation using apparent transits and occultations of Io by Jupiter in Stellarium 26.3.0, controlled through the local MCP interface. Twelve epochs between June 2025 and April 2026 were examined. An automated scan located minima in angular separation, compared event times with the light-time correction disabled and enabled, and recorded UTC timestamps and distance. Of 88 candidate records, 68 pairs passed the geometric and temporal criteria; every rejected record remains in the CSV with a reason. The full linear fit yielded $\hat c_{\mathrm{sim}}=294,052\pm115,605~\mathrm{km/s}$, a relative error of 1.91\% against the reference value. The scatter and large uncertainty limit the precision. Since Stellarium generates the timestamps with a model that already includes light propagation, this result is an internal simulator check rather than an independent observational determination of $c$.

\textbf{Keywords:} Rømer; Io; Stellarium; MCP; light-travel time; linear regression.`);
tex=replaceBetween(tex,'\\subsection{Stellarium','\\subsection{Modelo',String.raw`\subsection{Stellarium e protocolo de coleta}
O Stellarium 26.3.0 foi controlado por um servidor MCP local conectado à API Remote Control na porta 8090 \cite{StellariumGuide}. O estado lido pelo MCP identificou o observador como Montes Claros (latitude $-16.7350^\circ$, longitude $-43.8617^\circ$, altitude 686 m). Para cada uma das 12 épocas propostas na atividade, o script interno examinou uma janela de seis dias, de três dias antes a três dias depois da data central. A propriedade \texttt{SolarSystem.flagLightTravelTime} foi alternada para desligada e ligada.

Em cada configuração, o script variou a data simulada e consultou pelo motor do Stellarium as posições aparentes de Io e Júpiter. A separação angular centro a centro foi amostrada inicialmente em passos de 60 min; cada mínimo local foi refinado em passos de 2 min. O instante registrado é o mínimo da separação, e não o primeiro contato visual nem o início de um eclipse na sombra joviana. A distância Terra--Júpiter foi obtida do campo \texttt{distance} de Júpiter e expressa em UA; a distância usada no ajuste é a média das duas configurações.

Os mínimos foram pareados com o mínimo temporalmente mais próximo na outra configuração, sem reutilizar um registro e dentro de uma janela de $\pm120$ min. Um par foi aceito quando a separação ficou dentro do raio angular aparente de Júpiter nos dois modos, a geometria relativa frente/atrás foi consistente e o horário com tempo-luz foi posterior. Esses critérios identificam trânsitos e ocultações geométricas, não imersões/emersões na sombra de Júpiter. Todos os candidatos descartados, inclusive os sem par, permanecem no arquivo \texttt{dados\_roemer\_stellarium.csv} com uma razão explícita.

Os horários são ISO 8601 em UTC. O CSV e o JSON guardam os registros e os dados brutos exportados pelo script do Stellarium. O procedimento foi acionado por \texttt{run\_roemer\_mcp.mjs}; \texttt{process\_roemer\_mcp.mjs} faz o pareamento e a auditoria.`);
tex=replaceBetween(tex,'\\subsection{Modelo','\\subsection{Incertezas',String.raw`\subsection{Modelo e análise computacional}
Para cada par aceito, calculou-se
\begin{equation}
\delta_i=t_{\mathrm{com},i}-t_{\mathrm{sem},i},\qquad
D_i[\mathrm{km}]=D_i[\mathrm{UA}]\times149\,597\,870.7.
\label{eq:delta}
\end{equation}
O ajuste por mínimos quadrados ordinários foi
\begin{equation}
\delta_i=a+bD_i+\varepsilon_i,
\qquad \hat c_{\mathrm{sim}}=\frac{1}{\hat b}.
\label{eq:ajuste}
\end{equation}
O intercepto foi estimado livremente. O valor de referência de $c$ não foi usado no ajuste. Os conjuntos de comparação foram definidos antes da análise: três eventos, um em cada época inicial, intermediária e final; 12 eventos, o primeiro aceito de cada época; 24 eventos, os dois primeiros aceitos de cada época; e a amostra completa, com todos os pares aceitos. O script \texttt{analyze\_roemer\_mcp.mjs} calcula inclinação, intercepto, resíduos, incerteza da inclinação e incerteza propagada de $c$.`);
tex=replaceBetween(tex,'\\subsection{Incertezas','\\section{Resultados',String.raw`\subsection{Incertezas e repetibilidade}
A resolução temporal do procedimento automatizado é de 2 min, definida pelo passo usado no refinamento local. Não foi feita repetição manual de seis eventos; portanto, não há uma estimativa independente de incerteza visual. A incerteza de $\hat b$ reportada é o erro-padrão OLS calculado a partir da dispersão dos resíduos, e
\begin{equation}
\sigma_c\simeq\frac{\sigma_b}{\hat b^2},\qquad
e_{\%}=100\frac{|\hat c_{\mathrm{sim}}-c_{\mathrm{ref}}|}{c_{\mathrm{ref}}},\quad
c_{\mathrm{ref}}=299\,792.458~\mathrm{km/s}.
\label{eq:incerteza}
\end{equation}
Essa incerteza não incorpora os erros de modelo, o agrupamento de eventos da mesma época ou a incerteza do pareamento. O erro relativo e a incerteza estatística medem aspectos diferentes.`);
tex=replaceBetween(tex,'\\section{Resultados','\\subsection{Compara',String.raw`\section{Resultados e discussão}
\subsection{Dados coletados e ajuste completo}
O processo MCP produziu 88 registros candidatos. Após manter pares temporais consistentes que correspondem a passagens pelo disco aparente de Júpiter, restaram 68 eventos: 31 trânsitos e 37 ocultações, distribuídos nas 12 épocas. Vinte registros foram descartados e continuam auditáveis no CSV. Na amostra aceita, as distâncias variam de 4,232 a 6,160 UA e os atrasos pareados variam de 120 a 7\,080 s.

O ajuste de toda a amostra resultou em $\hat a=466.72~\mathrm{s}$ e $\hat b=(3.401\pm1.337)\times10^{-6}~\mathrm{s/km}$. Logo, $\hat c_{\mathrm{sim}}=294\,052\pm115\,605~\mathrm{km/s}$. O erro relativo em relação a $c_{\mathrm{ref}}$ é 1,91\%, mas a incerteza propagada é aproximadamente 39\% do valor estimado. A proximidade do valor de referência não deve ser interpretada sem considerar essa incerteza e a origem simulada dos dados.

Há também um alerta de consistência física: para 4,232--6,160 UA, o tempo de propagação calculado com $c_{\mathrm{ref}}$ fica entre aproximadamente 2\,112 e 3\,074 s, enquanto os atrasos pareados aceitos vão de 120 a 7\,080 s. A tolerância de pareamento adotada não eliminou toda associação ambígua. Assim, os pares que passaram os filtros geométricos não devem ser tomados como validação evento a evento; o ajuste OLS é um diagnóstico da saída do simulador e a estimativa de $c$ não é confiável como resultado experimental.

\begin{table}[ht]
\centering\small
\caption{Resultados dos ajustes em amostras definidas pela distribuição temporal. $\sigma_b$ e $\sigma_c$ são erros-padrão propagados.}
\label{tab:resultados}
\begin{tabular}{lrrrrrrr}\toprule
Amostra & $N$ & $\hat a$ (s) & $\hat b$ (s/km) & $\sigma_b$ (s/km) & $\hat c$ (km/s) & $\sigma_c$ (km/s) & Erro (\%)\\\midrule
3 eventos & 3 & $-2200.23$ & $6.226\times10^{-6}$ & $1.180\times10^{-6}$ & 160625 & 30447 & 46.42\\
12 eventos & 12 & $-644.45$ & $4.594\times10^{-6}$ & $1.401\times10^{-6}$ & 217666 & 66380 & 27.39\\
24 eventos & 24 & $-555.02$ & $4.699\times10^{-6}$ & $2.209\times10^{-6}$ & 212791 & 100007 & 29.02\\
Completa & 68 & $466.72$ & $3.401\times10^{-6}$ & $1.337\times10^{-6}$ & 294052 & 115605 & 1.91\\\bottomrule
\end{tabular}
\end{table}

\input{resultados_roemer/graficos.tex}

Os gráficos mostram a associação aproximadamente linear entre atraso e distância, mas também uma dispersão ampla e resíduos grandes. A regressão completa tem menor erro relativo que as amostras menores, enquanto a incerteza continua elevada. Os eventos não são independentes em sentido estrito: vários compartilham a mesma janela de época e os mesmos modelos orbitais. `);
tex=replaceBetween(tex,'\\subsection{Compara','\\subsection{Resíduo',String.raw`\subsection{Comparação entre amostras}
A estimativa muda de $160\,625~\mathrm{km/s}$ com três eventos para $217\,666~\mathrm{km/s}$ com 12 e $212\,791~\mathrm{km/s}$ com 24. A amostra completa produz $294\,052~\mathrm{km/s}$, mas com incerteza de $115\,605~\mathrm{km/s}$. A sequência não converge monotonicamente: os dados ilustram a sensibilidade a cobertura temporal, seleção de eventos e resíduos, e não demonstram que uma amostra maior sempre forneça um valor mais exato. As amostras de 3, 12 e 24 foram escolhidas por época, sem usar o erro em relação ao valor de referência para selecionar registros.

Os arquivos \texttt{resultados\_roemer/resumo\_regressoes.csv}, \texttt{dados\_roemer\_stellarium.csv} e \texttt{dados\_roemer\_stellarium\_mcp.json} permitem reproduzir os cálculos e rastrear os descartes.`);
tex=replaceBetween(tex,'\\subsection{Limita','\\subsection{Observa',String.raw`\subsection{Limitações}
O critério automatizado identifica o mínimo de separação aparente, e não um contato visual marcado manualmente; assim, a incerteza não equivale à repetibilidade de uma observação humana. A busca pela separação angular não detecta imersões ou emersões na sombra de Júpiter, que exigiriam a geometria tridimensional da sombra. A classificação aqui limita-se a trânsito e ocultação do disco.

Também há pareamentos descartados e resíduos altos, indicando que a mera ordem cronológica dos mínimos não basta para associar todos os registros entre os modos. A propagação de incerteza OLS não inclui erros sistemáticos, correlações entre eventos próximos nem a incerteza dos modelos orbitais. Por fim, o próprio Stellarium calcula as posições com a opção de tempo-luz: recuperar $c$ a partir dessa saída é uma verificação interna do algoritmo, não uma medida independente. Essa limitação é estrutural e não é resolvida aumentando o número de eventos.`);
tex=replaceBetween(tex,'\\section{Conclus','\\section*{Declara',String.raw`\section{Conclusões}
O Stellarium, controlado pelo MCP local, permitiu registrar 68 pares aceitos de trânsitos e ocultações de Io em 12 épocas, mantendo no CSV os candidatos descartados e suas justificativas. O ajuste completo forneceu $\hat c_{\mathrm{sim}}=294\,052\pm115\,605~\mathrm{km/s}$ e erro relativo de 1,91\%. As amostras de 3, 12 e 24 eventos produziram valores diferentes, mostrando sensibilidade ao número e à distribuição dos registros.

O resultado não é uma determinação independente da velocidade da luz: os horários comparados são gerados pelo modelo de propagação do próprio Stellarium. Além disso, o intervalo dos atrasos observados excede muito a faixa esperada pelo valor de referência, o que impede tratar o ajuste como medida confiável. O procedimento permanece útil para reconstruir computacionalmente o raciocínio de Rømer e examinar rastreabilidade e limitações. Uma experiência independente exigiria horários observados, relógios e efemérides não derivados da mesma simulação.`);
tex=replaceBetween(tex,'\\section*{Declara','\\begin{thebibliography}',String.raw`\section*{Declaração de autoria e auxílio}
Os dados foram coletados automaticamente pelo Stellarium 26.3.0 por meio do MCP local e os cálculos foram reproduzidos com os scripts listados no apêndice. A redação e a organização deste artigo receberam auxílio de inteligência artificial, que deve ser declarado conforme as orientações da disciplina. A análise não transforma a simulação em observação independente.`);
const guideStart=tex.indexOf('\\bibitem{StellariumGuide}');
const guideEnd=tex.indexOf('\\bibitem{Goldstein1973}',guideStart);
tex=tex.slice(0,guideStart)+String.raw`\bibitem{StellariumGuide} STELLARIUM. \emph{Stellarium User Guide}, versão 26.3, 2026. Seções sobre \emph{Simulate light speed}, Remote Control e scripting. Disponível em: https://stellarium.org/guide/. Acesso em: 13 dez. 2026.
`+tex.slice(guideEnd);
tex=replaceBetween(tex,'\\appendix','\\end{document}',String.raw`\appendix
\section{Arquivos e reprodução}
O arquivo \texttt{dados\_roemer\_stellarium.csv} contém os registros aceitos e descartados, com horários UTC, tipo geométrico, distâncias, critérios e justificativas. \texttt{dados\_roemer\_stellarium\_mcp.json} conserva também os mínimos brutos obtidos nas duas configurações. A tabela completa dos 68 pares usados está na Tabela~\ref{tab:dados}.

Com Stellarium aberto e o plug-in Remote Control ativo na porta 8090, execute a partir da pasta \texttt{.tools}: \texttt{node run\_roemer\_mcp.mjs}, \texttt{node process\_roemer\_mcp.mjs} e \texttt{node analyze\_roemer\_mcp.mjs}. O primeiro comando aciona a varredura via MCP; os demais pareiam e analisam os dados. O critério completo de filtragem está no CSV e no processador.

\clearpage
\input{resultados_roemer/dados_validos.tex}

\section{Declaração sobre o alcance dos resultados}
Os horários analisados não foram lidos visualmente pelo aluno: foram obtidos pelo motor de scripts do Stellarium a partir de mínimos angulares. O artigo chama esses registros de reconstrução computacional. Uma entrega observacional completa ainda requer conferência visual das passagens, capturas de tela e, para estudar eclipses na sombra joviana, um critério geométrico próprio. O CSV mantém os dados brutos para que essa conferência possa ser feita.`);
tex=repair(tex).replaceAll('exigiría','exigiria');
for(const f of ['graficos.tex','dados_validos.tex']){
  const p=path.join(root,'resultados_roemer',f);
  if(fs.existsSync(p))fs.writeFileSync(p,repair(fs.readFileSync(p,'utf8')),'utf8');
}
fs.writeFileSync(articlePath,tex,'utf8');
console.log(JSON.stringify({output:articlePath,remainingMojibake:(tex.match(/[Ãâ]/g)||[]).length,sections:(tex.match(/\\section\{/g)||[]).length}));
