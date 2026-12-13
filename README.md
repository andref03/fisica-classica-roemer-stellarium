# Reconstrucao de Roemer com Io e Stellarium

## Coleta reproduzivel

O projeto usa o Stellarium instalado localmente, com o plugin **Remote Control** ativo na porta `8090`, e o servidor MCP configurado em `.vscode/mcp.json`. O local registrado na sessao foi Montes Claros (MG). A coleta percorre 12 janelas entre junho de 2025 e abril de 2026, procura minimos da separacao angular Io-Jupiter e compara os modos com tempo-luz desligado e ligado.

Com o Stellarium aberto, execute no PowerShell, a partir da raiz do projeto:

```powershell
Set-Location .tools
node run_roemer_mcp.mjs
node process_roemer_mcp.mjs
node analyze_roemer_mcp.mjs
```

O primeiro script aciona a varredura interna pelo MCP e salva as saidas brutas no diretorio de dados do Stellarium. O processador pareia os eventos, preserva descartes no CSV e grava o JSON auditavel. O analisador calcula as regressões e gera os graficos e tabelas TeX.

## Arquivos de resultado

- `artigo_roemer.tex`: artigo em LaTeX, com resultados, graficos e a tabela dos 68 pares aceitos.
- `dados_roemer_stellarium.csv`: 88 registros, aceitos e descartados, com timestamps UTC e razoes de descarte.
- `dados_roemer_stellarium_mcp.json`: minimos brutos nos dois modos e metadados do observador e da versao.
- `resultados_roemer/resumo_regressoes.csv`: ajustes para 3, 12, 24 e 68 eventos.
- `resultados_roemer/graficos.tex` e `resultados_roemer/dados_validos.tex`: figuras TikZ e tabela longa usadas pelo artigo.
- `.tools/scan_roemer.ssc`: script executado pelo motor interno do Stellarium via ferramenta MCP.

## Interpretacao e limites

Os horarios marcam minimos de separacao centro a centro, nao contatos visuais nem imersoes/emersoes na sombra joviana. O classificador separa transitos e ocultacoes pela separacao aparente e distancia relativa. O Stellarium ja inclui um modelo de propagacao da luz; portanto, a estimativa recuperada e uma verificacao computacional do modelo, nao uma medida independente de `c`.

Os registros descartados permanecem no CSV para auditoria. A atividade tambem pede capturas de tela e conferencia visual; esses materiais devem ser produzidos antes de uma entrega que exija evidencia visual manual.

## Compilacao LaTeX

Compile `artigo_roemer.tex` a partir da raiz do projeto com uma distribuicao LaTeX que inclua TikZ e longtable, por exemplo `pdflatex artigo_roemer.tex`.
