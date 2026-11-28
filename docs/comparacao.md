# Comparação de modelos locais

A comparação é exploratória. Foram usadas quatro falas sintéticas em inglês e três em japonês, com referências em português, no Ryzen 5 5500U deste projeto. As mesmas falas foram enviadas aos três modelos. Os tempos incluem inicialização; TranslateGemma foi executado uma vez por fala, Qwen em grupos e NLLB com o modelo carregado para cada idioma. Eles não são um teste estatístico de fidelidade nem representam todas as páginas.

| Modelo | Inglês | Japonês | Observação |
| --- | ---: | ---: | --- |
| Qwen 2.5 3B Q4 | 13,4 s | 11,4 s | Traduziu com contexto, mas produziu “eu fracasso” para uma fala no passado. |
| NLLB 600M Q4 | 15,7 s | 10,4 s | No japonês, omitiu “matemática” em uma das falas. Algumas formas soaram portuguesas de Portugal. |
| TranslateGemma 4B Q4 | 26,3 s | 18,7 s | Preservou o assunto de todas as frases desta amostra; algumas expressões ficaram formais. |

TranslateGemma é o padrão para o motor instalado. Qwen permanece como opção para quem prefere processar falas em grupos com contexto; NLLB está disponível como opção e como alternativa quando os outros não retornam texto válido. A escolha depende de testes com suas páginas e revisão humana.

Execute `uv run python comparar_modelos.py` na pasta `motor` após baixar os três modelos para reproduzir a comparação. Os resultados são gravados em `comparacao-resultados.json`.
