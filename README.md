# ◫ Quadro

**Biblioteca, tradução local e revisão de HQs e mangás para português.**

Aplicativo desktop para Windows 10/11 de 64 bits · Versão 1.4.0 · Em desenvolvimento

![Biblioteca do Quadro](docs/biblioteca.png)

O Quadro organiza capítulos, traduz imagens no computador e oferece um leitor com comparação entre original e tradução. Você pode revisar as falas e a arte, salvar novas versões e reutilizar suas próprias correções nas traduções seguintes.

## Funcionalidades

- Importação de imagens PNG, JPEG, WebP e AVIF e pastas de obras e capítulos, com ordenação natural e ajuste manual da ordem.
- Tradução de inglês, japonês, coreano e chinês para português brasileiro. Escolha o idioma original antes de colocar páginas na fila.
- Fila com progresso por etapa, pausa, recuperação de pendências e tentativa novamente das páginas com erro. Os modelos permanecem carregados durante o lote.
- Leitor com comparação lado a lado, zoom, tela cheia, leitura contínua, sentido de leitura e retorno à última página.
- Editor de falas, caixas e fonte, com pincéis para restauração da arte, limpeza e pintura. Revisões são salvas como uma nova versão.
- Memória local de correções humanas por obra e idioma, editável em Ajustes.
- Contexto curto das duas páginas anteriores do capítulo para TranslateGemma e Qwen, com opção para desligar em Ajustes.
- Alertas para regiões sem OCR, tradução ausente, caracteres CJK restantes, texto igual ao original e tradução que não coube. Páginas sem texto traduzido também são sinalizadas.
- Diagnóstico de componentes, espaço livre, downloads parciais e histórico dos tempos por etapa das últimas 50 páginas.
- Exportação das imagens traduzidas por capítulo.

## Executável local sem instalação

Depois de gerar a pasta de testes, abra:

```text
dist-teste/win-unpacked/Quadro.exe
```

Mantenha os outros arquivos de `win-unpacked` juntos do executável. Essa versão usa o motor e os modelos em `motor`, dentro deste projeto. Copiar apenas o `.exe` para outro computador não é suficiente.

Para gerar novamente após alterar o código:

```powershell
npm run build:test
```

Executáveis e modelos pesados não fazem parte do Git. Este README documenta o código atual; não presume que um instalador dessa versão esteja publicado nas Releases.

## Preparar o projeto depois de clonar

Requisitos: Windows 10/11 de 64 bits, [Node.js](https://nodejs.org/), [uv](https://docs.astral.sh/uv/getting-started/installation/), conexão para baixar dependências e modelos e vários gigabytes livres. Os componentes nativos do motor exigem o Microsoft Visual C++ Redistributable x64.

Na pasta do projeto:

```powershell
.\preparar.ps1
```

O script prepara o ambiente Python, baixa os modelos configurados e o llama.cpp, instala as dependências do aplicativo e gera a versão em `dist/win-unpacked`. Para desenvolver a interface:

```powershell
npm start
```

Para reconstruir somente o ambiente Python:

```powershell
cd motor
uv sync --locked
```

Uma `.venv` copiada de outro Windows pode apontar para um Python que não existe mais. Reconstrua o ambiente em vez de considerá-lo portátil.

## Modelos e processamento

O fluxo é **detecção → OCR → tradução → limpeza → composição → salvamento**.

| Etapa | Componentes |
| --- | --- |
| Detecção | comic-text-detector ONNX |
| OCR japonês | manga-ocr ONNX |
| OCR inglês, coreano e chinês | PaddleOCR ONNX; inglês pode usar Tesseract quando disponível |
| Tradução padrão | TranslateGemma 4B, GGUF Q4_K_M |
| Tradução de grupos de falas | Qwen2.5 3B Instruct, GGUF Q4_K_M |
| Alternativa de tradução | NLLB-200 distilled 600M ONNX |
| Limpeza | LaMa ONNX |
| Fontes | Noto Sans e Noto Sans CJK |

Listas de download: `motor/downloads.json`, `motor/gemma-model/downloads.json` e `motor/llm-model/downloads.json`. Em Ajustes, **Baixar e preparar modelos** aproveita arquivos concluídos e permite retomar downloads interrompidos.

A estimativa em Ajustes cobre os pesos ausentes do idioma/modelo selecionado. A preparação atual baixa todos os modelos configurados; a estimativa não inclui todos os idiomas, o runtime ou arquivos temporários. Reserve espaço adicional. Encontrar um arquivo não comprova sua integridade nem garante que o Python inicia.

Depois da preparação, imagens e tradução são processadas localmente. Este pacote usa CPU para ONNX e llama.cpp. Identificar uma GPU no diagnóstico não ativa aceleração automaticamente. A GPU AMD integrada da máquina de desenvolvimento não foi habilitada para inferência.

## Memória de correções humanas

1. Traduza uma página e abra **Revisar página** no leitor.
2. Corrija uma tradução e mantenha **Reutilizar minhas correções nesta obra** marcado ao salvar.
3. Quando o mesmo texto original aparecer novamente na mesma obra e idioma, a correção poderá ser reutilizada antes de chamar o modelo.
4. Em **Ajustes → Memória de correções**, escolha a obra para editar ou apagar entradas.

Somente falas cujo texto você alterou são lembradas. O pareamento é exato após remover espaços nas extremidades. A memória não retreina os pesos, não aprende traduções de frases diferentes e não é compartilhada entre obras ou idiomas. Uma fala idêntica ainda pode ter outro sentido em outro contexto.

Páginas antigas sem registro do idioma original precisam ser processadas novamente antes de guardar correções. Se a memória não puder ser escrita, a revisão continua sendo salva e recebe uma mensagem sobre o problema.

## Contexto entre páginas

Em **Ajustes → Contexto entre páginas**, a opção **Usar falas das duas páginas anteriores** vem ativada para TranslateGemma e Qwen. Ela é salva pelo botão **Salvar opção de contexto** ou **Salvar ajustes**, e passa a valer para as próximas páginas colocadas na fila. NLLB não utiliza essa referência.

Antes de processar uma página, o Quadro lê os metadados das duas páginas imediatamente anteriores na ordem atual do capítulo. Só aproveita páginas concluídas ou revisadas, do mesmo idioma, com ordem de leitura registrada. Regiões vazias, com alertas ou texto que não coube são ignoradas. As falas anteriores são passadas como pares de original/tradução, limitados a 8 pares e 1600 bytes de JSON UTF-8. O motor aplica novamente o limite ao montar o prompt.

Não há um resumo global da história: mudar de obra ou capítulo não carrega referências de outra sequência. Reabrir o aplicativo reconstrói o contexto dos arquivos salvos. Traduções antigas sem idioma e ordem registrados só podem contribuir depois de processadas novamente. As correções humanas exatas continuam tendo prioridade sobre a IA.

O prompt orienta o modelo a usar a referência para pronomes, gênero gramatical e tom, preservando ambiguidades e sem presumir que o personagem que fala continua sendo o mesmo. Somente as falas atuais devem aparecer na saída. Qwen precisa manter o número de traduções da página atual. Respostas que copiam claramente o bloco anterior ou se expandem demais são rejeitadas e tentadas novamente sem histórico. Essas verificações são heurísticas; não impedem toda informação inventada nem garantem uma melhora em qualquer página.

Na fila e no diagnóstico, **referência enviada** mostra quantas falas anteriores foram fornecidas ao modelo, não quantas ajudaram a tradução. Uma resposta rejeitada pode ter sido refeita sem contexto. Como o prompt fica maior, essa opção também pode aumentar o tempo de processamento. Desligue-a e reprocesse para comparar.

## Seus dados

A biblioteca, as traduções e `corrections.json` ficam na pasta de dados do usuário do aplicativo. A biblioteca referencia as imagens originais; movê-las ou apagá-las pode impedir sua abertura. As traduções e revisões são salvas separadamente dos originais.

O repositório não inclui biblioteca pessoal, imagens importadas, modelos baixados ou executáveis. Mantenha uma cópia dos seus dados antes de formatar ou trocar de computador.

## Testes

Testes rápidos do aplicativo:

```powershell
npm test
```

Suíte do motor:

```powershell
cd motor
.venv\Scripts\python.exe -m unittest discover tests
```

Testes opcionais com o TranslateGemma real, exigindo os pesos locais:

```powershell
cd motor
$env:QUADRO_MODEL_TESTS = "1"
.venv\Scripts\python.exe -m unittest discover -s tests -p test_translation_fidelity.py
```

Avaliação de layouts com o pipeline real:

```powershell
cd motor
.venv\Scripts\python.exe qa_layouts.py
```

Os casos sintéticos incluem inglês, japonês, coreano, chinês, texto vertical e layouts complexos. Resultados ficam em `motor/output-layout-qa`. Consulte `detection_complete`, `empty_ocr` e `review_flags`: terminar uma execução não significa encontrar ou traduzir corretamente todas as falas.

Depois de gerar os casos e preparar os modelos, `npm run test:ui` verifica fila real, revisão, reutilização de correções, edição/exclusão da memória e persistência em um perfil temporário. `node test-legacy-review.cjs` exige também a saída do caso `01-staggered` e verifica páginas antigas no executável de testes.

`npm run test:context` cria um capítulo temporário com duas páginas e verifica o uso de contexto na segunda, a tradução do texto atual e a persistência da opção desligada após reabrir o aplicativo. Em `motor`, `.venv\Scripts\python.exe qa_cross_page.py` executa testes curtos com Gemma e Qwen reais para conferir gênero, comandos e cópia indevida da referência. O relatório fica em `motor/output-cross-page-qa/report.json`. Esses casos não substituem uma avaliação humana mais ampla.

Na validação da versão 1.3.0, a suíte Python executou 210 testes, com dois testes de modelo ignorados na execução padrão; ambos passaram separadamente com os pesos reais. Os casos sintéticos de coreano (2 falas), frases chinesas (2), japonês vertical (2) e layout complexo em inglês (5) tiveram detecção completa. **Palavras chinesas muito curtas também foram testadas e não foram detectadas naquele caso.**

Na versão 1.4.0, a suíte Python executou 220 testes, com os dois testes opcionais de modelo ignorados na execução padrão. Gemma e Qwen passaram em testes reais curtos de pronomes/comandos com referência anterior. O teste de duas páginas pela interface verificou que somente a segunda recebeu contexto e que a opção desligada permaneceu salva após reiniciar. Isso comprova esses cenários específicos, não uma garantia geral de consistência ou fidelidade.

## Limitações

A detecção de quadros, a ordem de leitura e os balões têm heurísticas. Letras pequenas, efeitos sonoros, arte complexa e imagens ruins podem gerar erros. Alertas não certificam qualidade semântica e não identificam todo texto que o detector deixou de encontrar. Revise as páginas antes de considerá-las prontas.

O histórico registra tempos reais por etapa; não é um benchmark controlado. TranslateGemma evita inferências repetidas para falas idênticas na mesma página, e correções humanas podem evitar novas inferências. Não há promessa de um ganho fixo de velocidade.

## Estrutura e distribuição

| Arquivo/pasta | Responsabilidade |
| --- | --- |
| `main.js`, `preload.js` | Electron, arquivos, fila e comunicação com o motor |
| `renderer.js`, `review.js`, `style.css` | Biblioteca, leitor, ajustes e editor |
| `correction-store.js` | Persistência das correções |
| `chapter-context.js` | Seleção limitada das falas anteriores do mesmo capítulo |
| `engine-diagnostics.js` | Arquivos do motor e espaço livre |
| `motor/src/manga_translation` | Pipeline Python e worker persistente |
| `motor/tests` | Testes do motor |
| `motor/qa_layouts.py` | Avaliação de layouts e idiomas |

`npm run build` gera o aplicativo em uma pasta. `npm run build:test` usa uma pasta própria de testes. `npm run build:installer` prepara o motor Python portátil e gera o instalador; os modelos são baixados separadamente. A geração do instalador exige o ambiente já preparado.

## Créditos e licenças

Motor adaptado de [M3MONs/manga-translation](https://github.com/M3MONs/manga-translation), sob MIT. Tradução local com [llama.cpp](https://github.com/ggml-org/llama.cpp), [Qwen2.5](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF) e [TranslateGemma](https://huggingface.co/google/translategemma-4b-it), com [conversão GGUF](https://huggingface.co/SandLogicTechnologies/translategemma-4b-it-GGUF). [Koharu](https://github.com/mvanhorn/koharu) e [ocrTranslate](https://github.com/PureChocolate/ocrTranslate) inspiraram aspectos de contexto e ordem de leitura.

Modelos, fontes e dependências têm licenças próprias. **O NLLB-200 configurado usa CC BY-NC 4.0, com restrição a uso não comercial.** Consulte [motor/README.md](motor/README.md) e a [comparação exploratória dos modelos](docs/comparacao.md).
