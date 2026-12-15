import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.cwd(), '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'dados_roemer_http.json'), 'utf8'));
const records = data.paired_records;
const rows = records
  .filter(row => row.descartado === 'nao')
  .map(row => ({
    ...row,
    epoch: row.epoca,
    event_type: row.tipo_evento,
    x: Number(row.D_UA) * 149597870.7,
    y: Number(row.delta_s),
  }));
const epochs = [...new Set(rows.map(row => row.epoch))].sort();

function firstPer(epochList) {
  return epochList.map(epoch => rows.find(row => row.epoch === epoch)).filter(Boolean);
}

function fit(sample) {
  const n = sample.length;
  const meanX = sample.reduce((sum, row) => sum + row.x, 0) / n;
  const meanY = sample.reduce((sum, row) => sum + row.y, 0) / n;
  const sxx = sample.reduce((sum, row) => sum + (row.x - meanX) ** 2, 0);
  const sxy = sample.reduce((sum, row) => sum + (row.x - meanX) * (row.y - meanY), 0);
  const b = sxy / sxx;
  const a = meanY - b * meanX;
  const residuals = sample.map(row => row.y - (a + b * row.x));
  const sigmaY = Math.sqrt(residuals.reduce((sum, value) => sum + value ** 2, 0) / (n - 2));
  const sigmaB = sigmaY / Math.sqrt(sxx);
  const c = 1 / b;
  return {
    n, a_s: a, b_s_km: b, sigma_b_s_km: sigmaB,
    c_km_s: c, sigma_c_km_s: sigmaB / (b * b),
    relative_error_percent: 100 * Math.abs(c - 299792.458) / 299792.458,
    residuals,
  };
}

const sample3 = firstPer([epochs[0], epochs[Math.floor((epochs.length - 1) / 2)], epochs.at(-1)]);
const sample12 = firstPer(epochs);
const sample24 = epochs.flatMap(epoch => rows.filter(row => row.epoch === epoch).slice(0, 2));
const samples = [
  ['3_eventos', sample3], ['12_eventos', sample12],
  ['24_eventos', sample24], ['completa', rows],
];
const results = samples.filter(([, sample]) => sample.length > 2)
  .map(([name, sample]) => ({ name, ...fit(sample) }));

const out = path.join(root, 'resultados_roemer');
fs.mkdirSync(out, { recursive: true });
const columns = ['amostra', 'N', 'a_s', 'b_s_km', 'sigma_b_s_km', 'c_km_s', 'sigma_c_km_s', 'erro_relativo_percentual'];
const csvEscape = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
const summaryCsv = [columns.join(','), ...results.map(row => [
  row.name, row.n, row.a_s, row.b_s_km, row.sigma_b_s_km,
  row.c_km_s, row.sigma_c_km_s, row.relative_error_percent,
].map(csvEscape).join(','))].join('\n') + '\n';
fs.writeFileSync(path.join(out, 'resumo_regressoes.csv'), summaryCsv, 'utf8');
fs.writeFileSync(path.join(root, 'resumo_regressoes.csv'), summaryCsv, 'utf8');

const full = results.find(row => row.name === 'completa');
const x0 = Math.min(...rows.map(row => row.x));
const x1 = Math.max(...rows.map(row => row.x));
const y0 = Math.min(...rows.map(row => row.y));
const y1 = Math.max(...rows.map(row => row.y));
const px = x => 1 + 10 * (x - x0) / (x1 - x0);
const py = y => 1 + 4.4 * (y - y0) / (y1 - y0);
const points = rows.map(row => `\\fill[black] (${px(row.x).toFixed(3)},${py(row.y).toFixed(3)}) circle (1.1pt);`).join('');
const line = `(${px(x0).toFixed(3)},${py(full.a_s + full.b_s_km * x0).toFixed(3)}) -- (${px(x1).toFixed(3)},${py(full.a_s + full.b_s_km * x1).toFixed(3)})`;
const residualMin = Math.min(...full.residuals);
const residualMax = Math.max(...full.residuals);
const ry = value => 1 + 4.4 * (value - residualMin) / (residualMax - residualMin || 1);
const residualPoints = rows.map((row, index) => `\\fill[black] (${px(row.x).toFixed(3)},${ry(full.residuals[index]).toFixed(3)}) circle (1.1pt);`).join('');
const xTicks = Array.from({ length: 6 }, (_, i) => ({ x: 1 + 2 * i, label: (x0 + (x1 - x0) * i / 5) / 1e6 }));
const yTicks = Array.from({ length: 6 }, (_, i) => ({ y: 1 + 4.4 * i / 5, label: y0 + (y1 - y0) * i / 5 }));
const gridX = xTicks.map(tick => `\\draw[gray!25] (${tick.x},0.7)--(${tick.x},5.5);\\node[below] at (${tick.x},0.65){\\scriptsize ${tick.label.toFixed(1)}};`).join('');
const gridY = yTicks.map(tick => `\\draw[gray!25] (0.8,${tick.y.toFixed(3)})--(11.5,${tick.y.toFixed(3)});\\node[left] at (0.75,${tick.y.toFixed(3)}){\\scriptsize ${tick.label.toFixed(0)}};`).join('');
const zeroY = ry(0);
const graphTex = `% Gerado de dados_roemer_http.json; N=${rows.length}\n`
  + `\\begin{figure}[ht]\n\\centering\\begin{tikzpicture}[x=1cm,y=1cm]\n`
  + `\\draw[->] (0.5,0.7)--(11.7,0.7) node[right]{Distância Terra--Júpiter ($10^6$ km)};\n`
  + `\\draw[->] (0.7,0.5)--(0.7,5.7) node[above]{Atraso $\\delta$ (s)};\n`
  + `${gridX}${gridY}\n\\draw[thick,blue] ${line};${points}\n`
  + `\\node[anchor=west] at (1,5.65){\\scriptsize OLS: $\\hat c_{\\mathrm{sim}}=${full.c_km_s.toFixed(0)}\\,\\mathrm{km/s}$; $N=${rows.length}$};\n`
  + `\\end{tikzpicture}\\caption{Atraso HTTP pareado e ajuste linear; os horários vêm do modelo do Stellarium.}\\label{fig:ajuste}\\end{figure}\n`
  + `\\begin{figure}[ht]\\centering\\begin{tikzpicture}[x=1cm,y=1cm]\n`
  + `\\draw[->] (0.5,0.7)--(11.7,0.7) node[right]{Distância Terra--Júpiter ($10^6$ km)};`
  + `\\draw[->] (0.7,0.5)--(0.7,5.7) node[above]{Resíduo (s)};`
  + `\\draw[gray!25] (0.8,${zeroY.toFixed(3)})--(11.5,${zeroY.toFixed(3)});${residualPoints}\n`
  + `\\node[anchor=west] at (1,5.65){\\scriptsize $r_i=\\delta_i-(\\hat a+\\hat bD_i)$};`
  + `\\end{tikzpicture}\\caption{Resíduos do ajuste completo; a linha marca resíduo zero.}\\label{fig:residuos}\\end{figure}\n`;
fs.writeFileSync(path.join(out, 'graficos.tex'), graphTex, 'utf8');
fs.writeFileSync(path.join(root, 'graficos.tex'), graphTex, 'utf8');

const texRows = rows.map(row => `\\texttt{${row.id}} & ${row.epoch} & ${row.t_sem.replace('T', ' ').replace('Z', '')} & ${row.t_com.replace('T', ' ').replace('Z', '')} & ${Number(row.delta_s).toFixed(0)} & ${Number(row.D_UA).toFixed(5)} & ${row.event_type === 'transito' ? 'T' : 'O'} \\\\`).join('\n');
const dataTex = `\\begin{longtable}{@{}l l l l r r c@{}}\n`
  + `\\caption{Pares aceitos coletados via HTTP. Horários UTC; T = trânsito e O = ocultação.}\\label{tab:dados}\\\\\n`
  + `\\toprule ID & Época & $t_{\\rm sem}$ & $t_{\\rm com}$ & $\\delta$ (s) & $D$ (UA) & Tipo \\\\ \\midrule\\endfirsthead\n`
  + `\\toprule ID & Época & $t_{\\rm sem}$ & $t_{\\rm com}$ & $\\delta$ (s) & $D$ (UA) & Tipo \\\\ \\midrule\\endhead\n`
  + `${texRows}\n\\bottomrule\\end{longtable}\n`;
fs.writeFileSync(path.join(out, 'dados_validos.tex'), dataTex, 'utf8');
fs.writeFileSync(path.join(root, 'dados_validos.tex'), dataTex, 'utf8');

console.log(JSON.stringify({
  candidates: records.length, accepted: rows.length, discarded: records.length - rows.length,
  distance_ua: [Math.min(...rows.map(row => Number(row.D_UA))), Math.max(...rows.map(row => Number(row.D_UA)))],
  delay_seconds: [y0, y1],
  results: results.map(({ residuals, ...row }) => row),
}, null, 2));
