<div align="center">

# ◫ Quadro

**Sua biblioteca de HQs e mangás, com tradução local para português.**

Organize capítulos, acompanhe traduções em lote e leia suas páginas em uma interface feita para o computador.

![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011-4057c5?style=flat-square)
![Processamento local](https://img.shields.io/badge/processamento-local-43a77c?style=flat-square)
![Status](https://img.shields.io/badge/status-em%20desenvolvimento-f0a646?style=flat-square)

</div>

![Biblioteca do Quadro](docs/biblioteca.png)

## A sua coleção, em ordem

- Importe imagens PNG, JPEG, WebP ou AVIF, ou pastas de obras e capítulos. Os nomes são ordenados naturalmente, como `1`, `2` e `10`, e a ordem pode ser ajustada.
- Escolha o idioma original e coloque capítulos na fila. Durante o lote, o motor e os modelos permanecem carregados para evitar reinicializações a cada página ou fala. A barra mostra a etapa atual, tempo decorrido, estimativa após duas páginas e eventuais erros; os originais são preservados.
- Leia a página traduzida, compare com o original e escolha ajuste à largura ou à tela e o sentido de leitura. O leitor oferece tela cheia, leitura contínua, zoom, cor de fundo e retorno à última página. O tema escuro pode ser ativado na barra lateral.
- Em **Revisar página**, edite as falas, ajuste caixa e fonte e corrija a arte com zoom e pincéis de restauração, limpeza e cor. É possível desfazer a última pincelada. Se o texto ainda não couber, salve para revisão: o original continua visível e a tradução completa fica guardada para depois.
- Revisões são salvas em uma nova versão; traduções antigas precisam ser processadas novamente para gerar os dados usados pelo editor.
- Exporte os resultados por capítulo. Páginas sem texto detectado ou com texto que não coube são sinalizadas para revisão.

O motor também tenta reconhecer texto sobre a arte e em áreas sem balões. A detecção de quadros por espaços e a detecção de balões são heurísticas e podem falhar em páginas complexas.

## Como funciona

O Quadro combina detecção de regiões de texto, OCR, tradução local, reconstrução da área e composição da página. Usa manga-ocr para japonês e PaddleOCR para inglês, coreano e chinês; no Windows, usa Tesseract para inglês quando disponível. O TranslateGemma é o modelo padrão. O Qwen traduz grupos de falas com contexto, e o NLLB também pode ser escolhido ou servir como alternativa quando uma resposta não é válida.

A tradução é automática: letras pequenas, texto vertical, onomatopeias e imagens de baixa resolução podem produzir erros. Confira as páginas no leitor antes de considerar uma tradução revisada. O modelo NLLB incluído na configuração é distribuído para **uso não comercial**.

## Instalação no Windows

Execute `Quadro-Instalador-1.2.1.exe`, escolha a pasta de instalação e abra o Quadro pelo atalho criado. O instalador inclui o aplicativo e um motor Python portátil; **os modelos não estão dentro do instalador**. Na primeira abertura, acesse **Ajustes → Baixar e preparar modelos**. O download exige conexão à internet e vários gigabytes de espaço. Downloads interrompidos podem ser retomados pelo mesmo botão. O programa verifica os componentes do idioma selecionado em Ajustes.

Os dados e modelos são mantidos na pasta de dados do usuário; uma instalação existente que já tenha uma pasta do motor configurada continua usando essa pasta. Em **Ajustes**, é possível selecionar outro motor. Os modelos de tradução padrão são baixados nessa preparação. Depois de concluída, o processamento é local.

Para compilar o aplicativo a partir do código-fonte, no Windows 10/11 de 64 bits com [Node.js](https://nodejs.org/) e [uv](https://docs.astral.sh/uv/getting-started/installation/), execute `.\preparar.ps1`. Para gerar o instalador, após preparar o ambiente, execute `npm run build:installer`. O script baixa e verifica o Python portátil e utiliza as dependências já instaladas em `motor/.venv`.

Para desenvolvimento, use `npm start`. Para executar os testes do motor:

```powershell
cd motor
uv run python -m unittest discover tests
```

O seletor no topo define o idioma original **antes** de enviar páginas à fila. Inglês, japonês, coreano e chinês estão disponíveis. A qualidade varia conforme o idioma e a imagem.

## Tecnologias e créditos

Interface em Electron. Motor adaptado de [M3MONs/manga-translation](https://github.com/M3MONs/manga-translation), distribuído sob MIT. A tradução contextual usa [llama.cpp](https://github.com/ggml-org/llama.cpp) e [Qwen2.5](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF) e [TranslateGemma](https://huggingface.co/google/translategemma-4b-it) com [conversão GGUF](https://huggingface.co/SandLogicTechnologies/translategemma-4b-it-GGUF). A detecção, o OCR e a reconstrução usam modelos de seus respectivos autores; consulte [motor/README.md](motor/README.md) para as fontes. Os projetos [Koharu](https://github.com/mvanhorn/koharu) e [ocrTranslate](https://github.com/PureChocolate/ocrTranslate) inspiraram o tratamento de contexto e ordem de leitura.

Veja a [comparação exploratória dos modelos](docs/comparacao.md).

Os pesos e fontes são baixados separadamente e têm licenças próprias. O NLLB-200 está sob CC BY-NC 4.0. Dados da biblioteca e imagens pessoais permanecem no computador e não fazem parte deste repositório.

## Retomada e diagnóstico

Ao reabrir, o Quadro oferece retomar as páginas pendentes. Uma página interrompida é reiniciada desde o começo; páginas concluídas e versões anteriores são preservadas. Falhas podem ser recolocadas na fila separadamente.

Em Ajustes, consulte os tempos por etapa da última página e a lista de arquivos do motor. O teste de CPU compara Auto, 2, 4 e 6 threads em uma entrada sintética do modelo de limpeza. A recomendação considera apenas resultados com pixels idênticos ao padrão nesse teste, e não garante o mesmo ganho em OCR ou tradução. A escolha só se aplica ao próximo lote; Automático mantém a configuração anterior.

## Avaliação de layouts

`cd motor; .venv\Scripts\python.exe qa_layouts.py` gera páginas sintéticas com textos conhecidos, varia posições, contraste e presença de balões, e executa o pipeline real com TranslateGemma. As imagens e o relatório ficam em `motor/output-layout-qa`. Uma página local `test-upscaled.png`, quando presente, também é avaliada, sem ser incluída no repositório.

Para executar as regressões semânticas com os pesos locais, defina `QUADRO_MODEL_TESTS=1` e execute a suíte. Esses testes são complementares à revisão humana: detecção completa não garante fidelidade de tradução em toda obra.
