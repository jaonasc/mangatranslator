"""Conservative review hints, not a semantic accuracy score."""
import re

def review_reasons(original: str, translation: str) -> list[str]:
    reasons = []
    if not original.strip():
        reasons.append('Texto não reconhecido')
    elif not translation.strip():
        reasons.append('Tradução ausente')
    elif re.search(r'[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]', translation):
        reasons.append('Texto original permaneceu na tradução')
    elif original.strip().casefold() == translation.strip().casefold():
        reasons.append('Tradução igual ao original; conferir nomes e termos')
    return reasons
