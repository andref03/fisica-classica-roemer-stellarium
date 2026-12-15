# Reconstrução de Rømer com Io e Stellarium

## Coleta por HTTP, sem MCP

O coletor recomendado nesta branch é `coletar_roemer_http.py`. Ele controla o Stellarium diretamente pela API HTTP local do plugin **Remote Control**: define a data simulada, confirma o horário pela API de estado, consulta Io e Júpiter e grava os mínimos encontrados. O código de coleta usa apenas a biblioteca padrão do Python.

### Preparação

1. Abra o Stellarium e habilite o plugin **Remote Control** em `Configurações > Plugins`; configure-o para iniciar com o programa e use a porta `8090`.
2. Confira que `http://127.0.0.1:8090/api/main/status` responde enquanto o Stellarium está aberto.
3. Na raiz do projeto, execute:

```powershell
python coletar_roemer_http.py --stellarium-version 26.3.0 --seed-json dados_roemer_http_sementes.json --coarse-minutes 240 --refine-minutes 2 --force
```

Para acelerar uma nova coleta usando apenas os horários aproximados do arquivo bruto anterior como centros de busca, use `dados_roemer_http_sementes.json` como centros iniciais com os argumentos acima. Cada mínimo final ainda é localizado novamente por consultas HTTP ao Stellarium; os horários aproximados servem só para delimitar a busca local. Sem `--seed-json`, o coletor faz a varredura completa.

O coletor examina as 12 épocas configuradas no código, com uma janela de ±3 dias em cada uma. A coleta pode levar alguns minutos, pois o programa espera a API confirmar cada instante antes de consultar as posições. Os resultados ficam em arquivos separados dos dados existentes:

- `dados_roemer_http.csv`: registros pareados, aceitos e descartados, compatíveis com `analise_roemer.py`;
- `dados_roemer_http.json`: mínimos brutos dos dois modos, metadados do observador e critérios usados.

Se os arquivos de saída já existirem, o programa para para evitar substituí-los por acidente. Para substituí-los explicitamente, passe `--force`. Também é possível mudar as épocas e a resolução da busca; veja `python coletar_roemer_http.py --help`.

O coletor preserva o estado inicial de tempo-luz, horário e taxa de simulação e tenta restaurá-lo ao terminar. Se uma coleta for interrompida pelo usuário, confira o estado do Stellarium antes de iniciar outra.

### Analise

O analisador JavaScript usa apenas modulos nativos do Node.js. Execute-o a partir da pasta `.tools` para gerar o resumo das regressoes, a tabela LaTeX e os graficos usados no artigo:

```powershell
Push-Location .tools
node analyze_roemer_http.mjs
Pop-Location
```

O script atualiza `resumo_regressoes.csv`, `graficos.tex` e `dados_validos.tex` na raiz e em `resultados_roemer`. Os ajustes cobrem amostras de 3, 12, 24 e todos os eventos aceitos.

## Método e limites

O horário registrado é o mínimo da separação angular aparente entre Io e Júpiter. O classificador chama de trânsito ou ocultação quando o mínimo está dentro do disco aparente de Júpiter e usa as distâncias relativas para determinar se Io está à frente ou atrás. Esse procedimento não localiza imersões ou emersões na sombra joviana; portanto, esses registros não devem ser descritos como eclipses de Io.

O emparelhamento entre modos procura o mínimo temporalmente mais próximo dentro da tolerância configurada e conserva no CSV os pares recusados com a justificativa. A tolerância de pareamento não prova que dois mínimos sejam o mesmo evento: confira visualmente os casos usados antes de interpretar o ajuste.

Os horários produzidos pelo Stellarium vêm de um modelo que já calcula a propagação da luz. A regressão é uma reconstrução computacional e uma verificação interna do simulador, não uma medição observacional independente de `c`. Se os atrasos não forem coerentes ou a incerteza continuar grande, não substitua os resultados publicados por uma estimativa aparentemente melhor obtida por seleção de dados.

## Materiais da atividade

Além do artigo, dos dados e do código com instruções de execução, a atividade pede evidências visuais e um vídeo de 7–12 minutos. As capturas devem mostrar eventos correspondentes com tempo-luz desligado e ligado; no vídeo, apresente a coleta, o CSV, a análise, os gráficos e as limitações da simulação. Inclua o link público ou não listado do vídeo na entrega.

## Arquivos principais

- `artigo_roemer.tex`: manuscrito atual;
- `coletar_roemer_http.py`: nova coleta pelo Remote Control HTTP, sem MCP;
- `analise_roemer.py`: regressões e gráficos a partir do CSV;
- `dados_roemer_http.csv`, `dados_roemer_http.json` e `dados_roemer_http_sementes.json`: pares, registros brutos e centros da coleta HTTP atual;
- `.tools/analyze_roemer_http.mjs`: gera as regressoes e arquivos LaTeX a partir dos dados HTTP.

## Documentação do Stellarium

- [Guia do Stellarium 26.3: Remote Control](https://stellarium.org/guide/)
- [Referência da API HTTP do Remote Control](https://stellarium.org/doc/23.0/remoteControlApi.html)

## Compilação do artigo

Compile `artigo_roemer.tex` na raiz do projeto com uma distribuição LaTeX que inclua TikZ e `longtable`, por exemplo `pdflatex artigo_roemer.tex`.
