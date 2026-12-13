# Reconstrução de Roemer com Io e Stellarium

## Coleta reproduzível

O projeto usa o Stellarium instalado localmente, com o plugin **Remote Control** ativo na porta `8090`, e o servidor MCP configurado em `.vscode/mcp.json`. O local registrado na sessão foi Montes Claros (MG). A coleta percorre 12 janelas entre junho de 2025 e abril de 2026, procura mínimos da separação angular Io-Júpiter e compara os modos com tempo-luz desligado e ligado.

Com o Stellarium aberto, execute no PowerShell, a partir da raiz do projeto:

```powershell
Set-Location .tools
node run_roemer_mcp.mjs
node process_roemer_mcp.mjs
node analyze_roemer_mcp.mjs
```

O primeiro script aciona a varredura interna pelo MCP e salva as saidas brutas no diretorio de dados do Stellarium. O processador pareia os eventos, preserva descartes no CSV e grava o JSON auditável. O analisador calcula as regressões e gera os gráficos e tabelas TeX.

## Arquivos de resultado

- `artigo_roemer.tex`: artigo em LaTeX, com resultados, gráficos e a tabela dos 68 pares aceitos.
- `dados_roemer_stellarium.csv`: 88 registros, aceitos e descartados, com timestamps UTC e razões de descarte.
- `dados_roemer_stellarium_mcp.json`: mínimos brutos nos dois modos e metadados do observador e da versão.
- `resultados_roemer/resumo_regressoes.csv`: ajustes para 3, 12, 24 e 68 eventos.
- `resultados_roemer/graficos.tex` e `resultados_roemer/dados_validos.tex`: figuras TikZ e tabela longa usadas pelo artigo.
- `.tools/scan_roemer.ssc`: script executado pelo motor interno do Stellarium via ferramenta MCP.

## Interpretação e limites

Os horários marcam mínimos de separação centro a centro, não contatos visuais nem imersoes/emersoes na sombra joviana. O classificador separa trânsitos e ocultações pela separação aparente e distância relativa. O Stellarium já inclui um modelo de propagação da luz; portanto, a estimativa recuperada e uma verificação computacional do modelo, nao uma medida independente de `c`.

Os registros descartados permanecem no CSV para auditoria. A atividade também pede capturas de tela e conferencia visual; esses materiais devem ser produzidos antes de uma entrega que exija evidência visual manual.

## Compilação LaTeX

Compile `artigo_roemer.tex` a partir da raiz do projeto com uma distribuicao LaTeX que inclua TikZ e longtable, por exemplo `pdflatex artigo_roemer.tex`.
