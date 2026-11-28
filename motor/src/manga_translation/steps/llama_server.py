"""A private local llama.cpp server that keeps TranslateGemma loaded for a batch."""
import atexit
import json
import logging
import secrets
import socket
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

logger = logging.getLogger(__name__)
_process = None
_base = None
_key = None
_disabled = False
_model = None


def close_server():
    global _process, _base, _model
    if _process is not None and _process.poll() is None:
        _process.terminate()
        try:
            _process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            _process.kill()
            _process.wait()
    _process = None
    _base = None
    _model = None


atexit.register(close_server)


def _request(endpoint, data=None, timeout=1):
    payload = None if data is None else json.dumps(data, ensure_ascii=False).encode('utf-8')
    request = urllib.request.Request(_base + endpoint, data=payload, headers={
        'Authorization': 'Bearer ' + _key, 'Content-Type': 'application/json',
    })
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.load(response)


def _start(executable: Path, model: Path, context_size: int):
    global _process, _base, _key, _model
    _model = model
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    _base = f'http://127.0.0.1:{port}'
    _key = secrets.token_urlsafe(24)
    _process = subprocess.Popen(
        [str(executable), '-m', str(model), '--host', '127.0.0.1', '--port', str(port),
         '--api-key', _key, '--no-webui', '--no-warmup', '-c', str(context_size), '-t', '4', '-ngl', '0', '-np', '1'],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
    )
    deadline = time.monotonic() + 120
    while time.monotonic() < deadline and _process.poll() is None:
        try:
            if _request('/health').get('status') == 'ok':
                return
        except (OSError, urllib.error.URLError, ValueError):
            time.sleep(.2)
    raise RuntimeError('Não foi possível iniciar o modelo local persistente')


def _complete(prompt: str, model: Path, server: Path, context_size: int, params: dict) -> str | None:
    global _disabled
    if _disabled or not server.is_file():
        return None
    try:
        if _process is None or _process.poll() is not None or _model != model:
            close_server()
            _start(server, model, context_size)
        result = _request('/completion', {'prompt': prompt, 'cache_prompt': False, **params}, timeout=300)
        return result.get('content', '').strip() or None
    except (OSError, ValueError, TypeError, AttributeError, RuntimeError, urllib.error.URLError) as error:
        logger.warning('Servidor local indisponível; usando execução normal: %s', error)
        close_server()
        _disabled = True
        return None


def complete_gemma(prompt: str, model: Path, server: Path) -> str | None:
    return _complete(prompt, model, server, 2048, {'n_predict': 256, 'temperature': 0})


def complete_qwen(prompt: str, schema: str, model: Path, server: Path) -> str | None:
    return _complete(prompt, model, server, 4096, {'n_predict': 1024, 'temperature': 0.1,
                                                   'json_schema': json.loads(schema)})
