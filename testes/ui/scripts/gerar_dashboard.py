#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Gera um dashboard HTML unico e autocontido (sem CDN, sem internet) a partir
dos JSONs brutos por spec do cypress-mochawesome-reporter (cypress/reports/
mochawesome/.jsons). Nao depende do merge automatico do reporter -- le os
arquivos brutos diretamente, entao funciona mesmo que a suite tenha sido
interrompida no meio ou rodada spec a spec.

Escrito em Python (stdlib apenas), conforme o prompt-fonte (dashboard.md):
comparacao com a execucao anterior (badge, sempre exibido -- sem grafico de
tendencia, removido do padrao), filtro por status/feature/busca-livre
combinados (AND) com o filtro de sistema, vinculo opcional com PR via API
publica do GitHub e botao "Atual / Ultima PR" (alterna a pagina inteira para
o resultado em que a PR anterior terminou -- ver obter_visao_ultima_pr).

Uso:
  python scripts/gerar_dashboard.py                  -> versao completa, com
    screenshots de falha embutidos em base64 (uso local/debug)
  python scripts/gerar_dashboard.py --sem-screenshots -> versao enxuta, sem
    evidencias embutidas -- e essa a pensada para subir ao repositorio via
    commit manual (ver .gitignore: so este arquivo e liberado dentro de
    cypress/reports/, o resto continua ignorado). Rodar antes do "git add"
    para nao acumular espaco no historico com base64 de imagem.
  ... --ultima-pr-ate "AAAA-MM-DD HH:MM" -> fixa a visao "Ultima PR" na
    execucao dos relatorios brutos ate esse horario (quando o resultado a
    comparar nunca foi commitado); vale ate a proxima PR ser mesclada.
  ... --ultima-pr-git -> descarta essa fixacao e volta a regra do git.

Saida: cypress/reports/mochawesome/dashboard.html
"""

import base64
import hashlib
import json
import math
import re
import subprocess
import sys
import unicodedata
from datetime import datetime
from pathlib import Path

REPORT_DIR = Path('cypress') / 'reports' / 'mochawesome'
JSON_DIR = REPORT_DIR / '.jsons'
SCREENSHOTS_DIR = Path('cypress') / 'screenshots'
OUT_PATH = REPORT_DIR / 'dashboard.html'
CONFIG_PATH = Path('dashboard.config.json')

# Rastreabilidade: exibida no rodape do HTML e gravada no snapshot embutido --
# incrementar a cada mudanca relevante no gerador.
VERSAO_SCRIPT = '1.5.0'

# Branches onde uma PR "termina" ao ser mesclada. O commit mais recente do
# dashboard.html que ja esta em alguma delas e a "ultima PR"; commits que so
# existem na branch de trabalho sao da PR em andamento e sao pulados. Decidido
# so pelo git (nunca pela API do GitHub, que tem cota de 60 req/h por IP).
BRANCHES_BASE = ('origin/test', 'origin/master')

# Cards da visao "Ultima PR" usam indices a partir daqui para nao colidir com
# os da visao atual (feature-{i}/body-{i}).
INDICE_VISAO_ANTES = 1000

# Tolerancia ao comparar o horario dos relatorios brutos com o "gerado_em" do
# snapshot (gravado com precisao de segundos) ao reconstruir a visao anterior.
TOLERANCIA_GERADO_EM_S = 2

# Parametrizacao por projeto (titulo/branding do cabecalho). O script sempre
# funciona mesmo sem dashboard.config.json ou com JSON corrompido -- cai
# neste padrao em vez de quebrar a geracao.
CONFIG_PADRAO = {
    'titulo': 'Dashboard de Automacao - SIGLA',
    'projeto': 'SME SIGLA ALVO',
}


def carregar_config():
    try:
        dado = json.loads(CONFIG_PATH.read_text(encoding='utf-8'))
    except (OSError, json.JSONDecodeError):
        return dict(CONFIG_PADRAO)
    config = dict(CONFIG_PADRAO)
    if isinstance(dado, dict):
        config.update(dado)
    return config

COR_PASSOU = '#2E7D32'
COR_FALHOU = '#C62828'
# Valor canonico da paleta (DarkGoldenrod) -- ver "Padrao de design a seguir"
# no prompt-fonte: nunca reusar verde/vermelho para pendente.
COR_PENDENTE = '#B8860B'
COR_TAG = {'ui': '#274D9B', 'api': '#8B5E3C', 'outros': '#555'}
ROTULO_TIPO = {'ui': 'UI', 'api': 'API', 'outros': 'OUTROS'}
BADGE_ESTADO = {
    'passed': {'texto': 'Passou', 'cor': COR_PASSOU},
    'failed': {'texto': 'Falhou', 'cor': COR_FALHOU},
    'pending': {'texto': 'Pendente', 'cor': COR_PENDENTE},
}

PADRAO_SNAPSHOT = re.compile(
    r'<script type="application/json" id="dashboard-snapshot">(.*?)</script>', re.S
)
_ESCAPES = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}


def escape_html(s):
    return re.sub(r'[&<>"\']', lambda m: _ESCAPES[m.group(0)], str(s))


# Normaliza para a busca por texto livre: minusculo e sem diacriticos --
# digitar "designacao" deve achar "Designação" (nome legivel ou caminho do
# spec), sem o usuario precisar acertar o acento certo.
def normalizar_busca(texto):
    sem_acento = unicodedata.normalize('NFKD', texto or '')
    sem_acento = ''.join(c for c in sem_acento if not unicodedata.combining(c))
    return sem_acento.lower()


# Duracao vem em ms no proprio JSON bruto do reporter (campo "duration" de
# cada teste) -- nao precisa medir na mao, so formatar.
def formatar_duracao(duracao_ms):
    total_seg = round((duracao_ms or 0) / 1000)
    if total_seg < 60:
        return f'{total_seg}s'
    minutos, segundos = divmod(total_seg, 60)
    return f'{minutos}m {segundos}s'


TAMANHO_MAX_ERRO = 300


def truncar_erro(mensagem):
    if not mensagem:
        return None
    mensagem = str(mensagem).strip()
    if len(mensagem) > TAMANHO_MAX_ERRO:
        mensagem = mensagem[:TAMANHO_MAX_ERRO] + '...'
    return mensagem


def tipo_suite(spec_file):
    normalizado = (spec_file or '').replace('\\', '/')
    if '/e2e/api/' in normalizado:
        return 'api'
    if '/e2e/ui/' in normalizado:
        return 'ui'
    return 'outros'


def caminho_especifico_relativo(spec_file):
    normalizado = (spec_file or '').replace('\\', '/')
    return re.sub(r'^.*/e2e/', '', normalizado)


# Le cada JSON bruto UMA vez (cache em memoria) -- o mesmo resultado alimenta
# a visao atual, a reconstrucao da visao "Ultima PR" e a poda de retencao.
# Retorna lista de {'caminho', 'mtime', 'spec_file', 'dado'}.
def ler_relatorios_brutos(arquivos_json):
    relatorios = []
    for caminho in arquivos_json:
        try:
            dado = json.loads(caminho.read_text(encoding='utf-8'))
            mtime = caminho.stat().st_mtime
        except (json.JSONDecodeError, OSError) as e:
            # Arquivo pode estar sendo escrito no exato momento (execucao em
            # andamento) -- pula e segue com os demais em vez de derrubar tudo.
            print(f'Aviso: ignorando {caminho.name} (JSON invalido/incompleto): {e}', file=sys.stderr)
            continue
        resultados = dado.get('results') or []
        # Specs sem nenhum teste registrado (0 suites) gravam "results": [false]
        # em vez de um objeto -- descarta antes de acessar .get().
        primeiro = resultados[0] if resultados and isinstance(resultados[0], dict) else None
        spec_file = primeiro.get('file') if primeiro else None
        if not spec_file:
            continue
        relatorios.append({'caminho': caminho, 'mtime': mtime, 'spec_file': spec_file, 'dado': dado})
    return relatorios


# Um mesmo spec pode ter sido rodado mais de uma vez (reruns, retomadas);
# mantem so o JSON bruto mais recente por spec. "ate_mtime" limita aos
# relatorios gravados ate aquele instante (reconstrucao da visao anterior).
def coletar_jsons_mais_recentes_por_spec(relatorios, ate_mtime=None, exigir_spec_no_disco=True):
    return [r['dado'] for r in selecionar_mais_recentes_por_spec(relatorios, ate_mtime, exigir_spec_no_disco)]


def selecionar_mais_recentes_por_spec(relatorios, ate_mtime=None, exigir_spec_no_disco=True):
    mais_recente_por_spec = {}
    for r in relatorios:
        if ate_mtime is not None and r['mtime'] > ate_mtime:
            continue
        # Spec renomeado ou excluido: o JSON antigo continua em .jsons/ e
        # viraria um card de uma feature que nao existe mais (duplicado, no
        # caso de renomeacao). O caminho gravado pelo reporter e relativo a
        # raiz do projeto Cypress, de onde o script roda. Na reconstrucao da
        # visao anterior esse filtro NAO se aplica (vale o disco de entao).
        if exigir_spec_no_disco and not Path(r['spec_file'].replace('\\', '/')).exists():
            continue
        existente = mais_recente_por_spec.get(r['spec_file'])
        if existente is None or r['mtime'] > existente['mtime']:
            mais_recente_por_spec[r['spec_file']] = r
    return list(mais_recente_por_spec.values())


# Hash barato (nome + horario de modificacao, sem ler conteudo) usado para
# detectar regeneracao redundante -- ver decidir_bases_comparacao().
def calcular_hash_relatorios(arquivos_json):
    partes = sorted(f'{p.name}:{int(p.stat().st_mtime * 1000)}' for p in arquivos_json)
    return hashlib.sha256('|'.join(partes).encode('utf-8')).hexdigest()


# Mantem so os N relatorios brutos mais recentes POR SPEC em .jsons/ (retencao
# padrao: 3) -- sem isso a pasta cresce sem limite a cada execucao (cada
# rerun de uma feature grava um JSON novo, os antigos nunca eram removidos).
# Isso NAO alimenta a comparacao "anterior vs atual" do dashboard (essa usa o
# snapshot embutido no dashboard.html anterior, ver extrair_snapshot_anterior)
# -- e so uma trilha curta dos relatorios brutos por spec, para inspecao
# manual quando preciso. Roda DEPOIS do dashboard ser escrito com sucesso,
# para nunca apagar dado antes de confirmar que a geracao deu certo.
RETENCAO_JSONS_POR_SPEC = 3


def podar_jsons_antigos(relatorios, manter=RETENCAO_JSONS_POR_SPEC):
    por_spec = {}
    for r in relatorios:
        por_spec.setdefault(r['spec_file'], []).append(r)

    removidos = 0
    for spec_file, itens in por_spec.items():
        itens.sort(key=lambda r: r['mtime'], reverse=True)
        for antigo in (r['caminho'] for r in itens[manter:]):
            try:
                antigo.unlink()
                removidos += 1
            except OSError as e:
                print(f'Aviso: nao foi possivel remover {antigo.name}: {e}', file=sys.stderr)

    if removidos:
        print(f'Retencao: removidos {removidos} relatorio(s) bruto(s) antigo(s) '
              f'(mantendo os {manter} mais recentes por spec).')


def extrair_snapshot_de_html(conteudo):
    m = PADRAO_SNAPSHOT.search(conteudo or '')
    if not m:
        return None
    try:
        dado = json.loads(m.group(1))
    except json.JSONDecodeError:
        return None
    return dado if isinstance(dado, dict) else None


def extrair_snapshot_anterior(caminho_saida):
    if not caminho_saida.exists():
        return None
    try:
        conteudo = caminho_saida.read_text(encoding='utf-8')
    except OSError:
        return None
    return extrair_snapshot_de_html(conteudo)


def ler_screenshot_base64(caminho_relativo):
    absoluto = SCREENSHOTS_DIR / caminho_relativo
    try:
        dados = absoluto.read_bytes()
        return f'data:image/png;base64,{base64.b64encode(dados).decode("ascii")}'
    except OSError as e:
        # Screenshot pode ter sido limpo/sobrescrito entre a execucao e a
        # geracao do dashboard -- nao e motivo para falhar a geracao inteira.
        print(f'Aviso: screenshot nao encontrado ({absoluto}): {e}', file=sys.stderr)
        return None


def extrair_screenshots(teste, sem_screenshots):
    contexto_raw = teste.get('context')
    if not contexto_raw:
        return []
    try:
        contexto = json.loads(contexto_raw)
    except json.JSONDecodeError:
        return []
    entrada = next((c for c in contexto if c.get('title') == 'cypress-mochawesome-reporter-screenshots'), None)
    if not entrada or not isinstance(entrada.get('value'), list):
        return []
    resultado = []
    for par in entrada['value']:
        if not par or not par[0]:
            continue
        caminho_relativo = str(par[0]).lstrip('\\/').replace('\\', '/')
        nome = Path(caminho_relativo).name
        if sem_screenshots:
            # Saida versionada: NAO embute base64 (evita inflar o historico
            # do Git) -- so guarda nome/caminho para listar no HTML.
            resultado.append({'nome': nome, 'caminho': caminho_relativo, 'src': None})
        else:
            src = ler_screenshot_base64(caminho_relativo)
            if src:
                resultado.append({'nome': nome, 'caminho': caminho_relativo, 'src': src})
    return resultado


# Agrega os JSONs brutos em uma lista de features (agrupadas por tipo de
# suite + nome legivel da Feature), cada uma com seus cenarios e evidencias.
def montar_features(jsons_brutos, sem_screenshots):
    features = []
    for dado in jsons_brutos:
        resultados = dado.get('results') or []
        if not resultados:
            continue
        resultado = resultados[0]
        tipo = tipo_suite(resultado.get('file', ''))
        caminho = caminho_especifico_relativo(resultado.get('file', ''))

        for suite in resultado.get('suites') or []:
            cenarios = []
            for t in suite.get('tests') or []:
                estado = t.get('state') or ('pending' if t.get('pending') else 'failed')
                screenshots = extrair_screenshots(t, sem_screenshots) if estado == 'failed' else []
                erro_msg = truncar_erro((t.get('err') or {}).get('message')) if estado == 'failed' else None
                cenarios.append({
                    'titulo': t.get('title'),
                    'estado': estado,
                    'screenshots': screenshots,
                    'duracao_ms': t.get('duration') or 0,
                    'erro_msg': erro_msg,
                })
            if not cenarios:
                continue

            passou = sum(1 for c in cenarios if c['estado'] == 'passed')
            falhou = sum(1 for c in cenarios if c['estado'] == 'failed')
            pendente = sum(1 for c in cenarios if c['estado'] == 'pending')
            duracao_ms = sum(c['duracao_ms'] for c in cenarios)

            features.append({
                'tipo': tipo,
                'nome': suite.get('title') or resultado.get('file'),
                'caminho': caminho,
                'cenarios': cenarios,
                'passou': passou,
                'falhou': falhou,
                'pendente': pendente,
                'duracao_ms': duracao_ms,
            })

    # Segue a mesma convencao observada no dashboard anterior: cards
    # agrupados por tipo de suite em ordem alfabetica (api antes de ui),
    # mantendo a ordem original dentro de cada grupo.
    features.sort(key=lambda f: f['tipo'])
    return features


def somar_totais(features):
    return {
        'passou': sum(f['passou'] for f in features),
        'falhou': sum(f['falhou'] for f in features),
        'pendente': sum(f['pendente'] for f in features),
    }


# Pendente CONTA no denominador do % de sucesso (dilui o percentual) mas
# NUNCA soma como "passou" -- padrao documentado no prompt-fonte. Cenario
# pendente nao e falha, mas tambem nao foi verificado, entao nao pode inflar
# o percentual como se tivesse passado.
def pct_sucesso(passou, falhou, pendente=0):
    total = passou + falhou + pendente
    return round((passou / total) * 100) if total else 0


def chave_feature(f):
    return f"{f['tipo']}|{f['caminho']}|{f['nome']}"


def stats(p, f, pend):
    return {'passou': p, 'falhou': f, 'pendente': pend, 'pct': pct_sucesso(p, f, pend)}


# Entrada de uma feature no snapshot. Alem das contagens (usadas pelo badge
# de comparacao), grava o nome legivel e a lista de cenarios
# [titulo, estado, duracao_ms, erro] -- e dela que a visao "Ultima PR" e
# remontada quando este dashboard.html for lido de volta do historico do git.
def resumo_feature(f):
    entrada = stats(f['passou'], f['falhou'], f['pendente'])
    entrada['nome'] = f['nome']
    entrada['cenarios'] = [
        [c['titulo'], c['estado'], c['duracao_ms'], c['erro_msg']] for c in f['cenarios']
    ]
    return entrada


def construir_snapshot_atual(features, totais_gerais, por_tipo_totais):
    snapshot = {
        'geral': stats(totais_gerais['passou'], totais_gerais['falhou'], totais_gerais['pendente']),
        'por_tipo': {
            t: stats(v['passou'], v['falhou'], v['pendente']) for t, v in por_tipo_totais.items()
        },
        'por_feature': {},
    }
    for f in features:
        snapshot['por_feature'][chave_feature(f)] = resumo_feature(f)
    return snapshot


# Base de comparacao guarda SO as contagens de cada feature -- nunca a lista
# de cenarios, senao o snapshot aninharia a execucao anterior inteira e o
# HTML dobraria de tamanho a cada geracao.
def so_contagens(visao):
    if not visao:
        return None
    campos = ('passou', 'falhou', 'pendente', 'pct')
    return {
        'geral': visao.get('geral'),
        'por_tipo': visao.get('por_tipo') or {},
        'por_feature': {
            k: {c: v[c] for c in campos if c in v} for k, v in (visao.get('por_feature') or {}).items()
        },
    }


# Trava contra regeneracao redundante: rodar o script de novo sem ter havido
# execucao de teste nova nao pode "consumir" silenciosamente a comparacao
# real ainda nao vista/commitada. Se o hash dos relatorios brutos nao mudou
# desde a ultima geracao, reaproveita a mesma base de comparacao de antes.
def decidir_base_comparacao(snapshot_antigo, hash_novo):
    if snapshot_antigo is None:
        return None
    if snapshot_antigo.get('hash_relatorios') == hash_novo:
        return so_contagens(snapshot_antigo.get('anterior'))
    return so_contagens(snapshot_antigo.get('atual'))


def donut_svg(passou, falhou, pendente, rotulo):
    cx = cy = 60.0
    r = 50.0
    largura_traco = 16
    circunferencia = 2 * math.pi * r
    total = passou + falhou + pendente
    pct = pct_sucesso(passou, falhou, pendente)

    if total == 0:
        return (
            f'<div class="donut-wrap"><svg width="120" height="120" viewBox="0 0 120 120" class="donut">'
            f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="none" stroke="#2a2a2a" stroke-width="{largura_traco}" />'
            f'<text x="{cx:.1f}" y="{cy:.1f}" class="donut-label" text-anchor="middle" dominant-baseline="central">{pct}%</text>'
            f'</svg><span>{rotulo}</span></div>'
        )

    # Tres fatias (passou/falhou/pendente) -- pendente dilui o % mas ganha
    # cor propria (ambar), nunca soma como falha.
    comp_passou = (passou / total) * circunferencia
    comp_falhou = (falhou / total) * circunferencia
    comp_pendente = (pendente / total) * circunferencia
    return (
        f'<div class="donut-wrap"><svg width="120" height="120" viewBox="0 0 120 120" class="donut">'
        f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="none" stroke="#2a2a2a" stroke-width="{largura_traco}" />'
        f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="none" stroke="{COR_PASSOU}" stroke-width="{largura_traco}" '
        f'stroke-dasharray="{comp_passou:.2f} {circunferencia:.2f}" stroke-dashoffset="-0.00" transform="rotate(-90 {cx:.1f} {cy:.1f})" />'
        f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="none" stroke="{COR_FALHOU}" stroke-width="{largura_traco}" '
        f'stroke-dasharray="{comp_falhou:.2f} {circunferencia:.2f}" stroke-dashoffset="-{comp_passou:.2f}" transform="rotate(-90 {cx:.1f} {cy:.1f})" />'
        f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="none" stroke="{COR_PENDENTE}" stroke-width="{largura_traco}" '
        f'stroke-dasharray="{comp_pendente:.2f} {circunferencia:.2f}" stroke-dashoffset="-{(comp_passou + comp_falhou):.2f}" transform="rotate(-90 {cx:.1f} {cy:.1f})" />'
        f'<text x="{cx:.1f}" y="{cy:.1f}" class="donut-label" text-anchor="middle" dominant-baseline="central">{pct}%</text>'
        f'</svg><span>{rotulo}</span></div>'
    )


# Badge global (linha de filtros): sempre visivel quando ha base de
# comparacao, incluindo o caso "sem mudanca" (cinza) -- unico mecanismo de
# comparacao historica do padrao atual (sem grafico de tendencia).
def badge_comparacao_geral(pct_atual, pct_anterior, total_atual, total_anterior):
    delta = pct_atual - pct_anterior
    if delta > 0:
        seta, cor = '▲', COR_PASSOU
    elif delta < 0:
        seta, cor = '▼', COR_FALHOU
    else:
        seta, cor = '=', '#999'
    titulo = f'Execucao anterior: {pct_anterior}% ({total_anterior} cenarios) -> atual: {pct_atual}% ({total_atual} cenarios)'
    return (
        f'<span class="comparacao" title="{escape_html(titulo)}" '
        f'style="color:{cor};border-color:{cor}">{seta} {abs(round(delta))}%</span>'
    )


# Badge por feature: mais discreto, e some (nao mostra "=") quando a feature
# e nova ou a diferenca e insignificante (arredonda para 0 ponto percentual).
def badge_comparacao_feature(pct_atual, pct_anterior):
    if pct_anterior is None:
        return ''
    delta = pct_atual - pct_anterior
    if round(delta) == 0:
        return ''
    seta, cor = ('▲', COR_PASSOU) if delta > 0 else ('▼', COR_FALHOU)
    titulo = f'Execucao anterior: {pct_anterior}% -> atual: {pct_atual}%'
    return (
        f' <span class="comparacao comparacao-feature" title="{escape_html(titulo)}" '
        f'style="color:{cor};border-color:{cor}">{seta} {abs(round(delta))}%</span>'
    )


def obter_remote_origin():
    try:
        r = subprocess.run(['git', 'remote', 'get-url', 'origin'], capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return None
    return r.stdout.strip() if r.returncode == 0 else None


def obter_branch_atual():
    try:
        r = subprocess.run(['git', 'branch', '--show-current'], capture_output=True, text=True, timeout=5)
    except (OSError, subprocess.SubprocessError):
        return None
    branch = r.stdout.strip()
    return branch if r.returncode == 0 and branch else None


def parse_owner_repo(url):
    if not url:
        return None
    m = re.search(r'github\.com[:/]+([^/]+)/([^/.]+?)(?:\.git)?/?$', url)
    return (m.group(1), m.group(2)) if m else None


# Vinculo com PR (opcional, GitHub apenas): API REST publica sem
# autenticacao -- so funciona sem token se o repositorio for publico
# (confirmado em prefeiturasp/SME-SIGLA-ALVO-Frontend: GET /repos/... -> 200
# sem header de auth). Qualquer falha (sem internet, sem PR pra branch, repo
# privado) deixa essa secao do dashboard simplesmente ausente.
def chamar_api_github(url):
    import urllib.request

    req = urllib.request.Request(
        url, headers={'Accept': 'application/vnd.github+json', 'User-Agent': 'dashboard-sigla-script'}
    )
    with urllib.request.urlopen(req, timeout=6) as resp:
        return json.loads(resp.read().decode('utf-8'))


def obter_info_pr():
    import urllib.error

    owner_repo = parse_owner_repo(obter_remote_origin())
    branch = obter_branch_atual()
    if not owner_repo or not branch:
        return None
    owner, repo = owner_repo
    chamar = chamar_api_github

    try:
        dados = chamar(f'https://api.github.com/repos/{owner}/{repo}/pulls?head={owner}:{branch}&state=all')
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
        return None
    if not dados:
        return None
    pr = dados[0]

    decisao_revisao = None
    try:
        reviews = chamar(pr['url'] + '/reviews')
        if reviews:
            decisao_revisao = reviews[-1].get('state')
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError, KeyError):
        pass

    return {
        'numero': pr.get('number'),
        'titulo': pr.get('title') or '',
        'estado': 'draft' if pr.get('draft') else pr.get('state'),
        'decisao_revisao': decisao_revisao,
        'url': pr.get('html_url') or '',
        'owner': owner,
        'repo': repo,
        'branch': branch,
    }


def pr_badge_html(pr):
    if not pr:
        return ''
    detalhe = pr['estado'] + (f' - {pr["decisao_revisao"]}' if pr['decisao_revisao'] else '')
    texto = f'#{pr["numero"]} {pr["titulo"]} - {detalhe}'
    return (
        f'<div class="pr-container" id="pr-container" data-owner="{escape_html(pr["owner"])}" '
        f'data-repo="{escape_html(pr["repo"])}" data-branch="{escape_html(pr["branch"])}">'
        f'<a class="pr-info" id="pr-info" href="{escape_html(pr["url"])}" target="_blank" rel="noopener">{escape_html(texto)}</a>'
        f'<button class="pr-refresh" onclick="atualizarPR(true)" title="Atualizar status do PR">&#8635;</button>'
        f'</div>'
    )


def executar_git(*args, timeout=15):
    try:
        r = subprocess.run(['git', *args], capture_output=True, timeout=timeout)
    except (OSError, subprocess.SubprocessError):
        return None
    if r.returncode != 0:
        return None
    return r.stdout.decode('utf-8', errors='replace')


# "Ultima PR" = commit mais recente do dashboard.html que ja esta mesclado em
# alguma branch base (BRANCHES_BASE). Commits que so existem na branch de
# trabalho sao da PR em andamento e sao pulados -- por isso regenerar o
# dashboard quantas vezes for nao muda a visao anterior, e quando a PR atual
# for mesclada ela vira a "ultima PR" sozinha (depois de um git fetch).
def encontrar_commit_ultima_pr():
    caminho = OUT_PATH.as_posix()
    log = executar_git('log', '--format=%H %h', '--', caminho)
    if not log:
        return None
    bases = [b for b in BRANCHES_BASE if executar_git('rev-parse', '--verify', '--quiet', b) is not None]
    if not bases:
        return None
    for linha in log.splitlines():
        partes = linha.split()
        if len(partes) != 2:
            continue
        sha, sha_curto = partes
        for base in bases:
            if executar_git('merge-base', '--is-ancestor', sha, base) is not None:
                return sha, sha_curto
    return None


# Numero da PR que introduziu o commit -- so para o tooltip do botao. O
# commit aparece em toda PR que o contem depois, entao a de MENOR numero e a
# que o introduziu. Cacheado no snapshot (prs_por_commit) para nao gastar a
# cota da API publica a cada geracao; falha da API so tira o numero do
# tooltip (cai para "commit <sha curto>"), nunca derruba a geracao.
def obter_pr_do_commit(sha, cache):
    import urllib.error

    if sha in cache:
        return cache[sha]
    owner_repo = parse_owner_repo(obter_remote_origin())
    if not owner_repo:
        return None
    owner, repo = owner_repo
    try:
        prs = chamar_api_github(f'https://api.github.com/repos/{owner}/{repo}/commits/{sha}/pulls')
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
        return None
    if not isinstance(prs, list) or not prs:
        return None
    pr = min(prs, key=lambda p: p.get('number') or 0)
    info = {'number': pr.get('number'), 'title': pr.get('title') or '', 'url': pr.get('html_url') or ''}
    cache[sha] = info
    return info


# Snapshots gravados antes da v1.5.0 so tem contagens por feature (sem a
# lista de cenarios). Nesse caso remonta os cenarios a partir dos relatorios
# brutos locais -- o mais recente de cada spec ATE o gerado_em daquele
# snapshot, sem o filtro de spec existente no disco de hoje -- e so aceita se
# total e falhas de CADA feature baterem com o que foi gravado. Se nao
# baterem (relatorios ja podados/ausentes), devolve None: a visao mostra so os
# totais gravados no commit, sem arriscar uma lista de cenarios errada.
def reconstruir_cenarios(relatorios, por_feature_gravado, gerado_em):
    try:
        limite = datetime.fromisoformat(gerado_em).timestamp() + TOLERANCIA_GERADO_EM_S
    except (TypeError, ValueError):
        return None
    jsons = coletar_jsons_mais_recentes_por_spec(relatorios, ate_mtime=limite, exigir_spec_no_disco=False)
    por_chave = {chave_feature(f): f for f in montar_features(jsons, sem_screenshots=True)}
    reconstruido = {}
    for chave, gravado in por_feature_gravado.items():
        f = por_chave.get(chave)
        if f is None:
            return None
        total_gravado = gravado.get('passou', 0) + gravado.get('falhou', 0) + gravado.get('pendente', 0)
        total = f['passou'] + f['falhou'] + f['pendente']
        if total != total_gravado or f['falhou'] != gravado.get('falhou', 0):
            return None
        reconstruido[chave] = resumo_feature(f)
    return reconstruido


# Monta os dados da visao "Ultima PR" a partir do snapshot embutido no
# dashboard.html daquele commit (git show). Qualquer falha -> None (o botao
# simplesmente nao aparece). Quando foi preciso reconstruir (snapshot antigo),
# o resultado fica guardado no snapshot novo (ultima_pr_reconstruida) para
# continuar disponivel mesmo depois que a retencao podar os relatorios brutos.
#
# Excecao deliberada a regra "so pelo git": quando o resultado que o time quer
# comparar nunca foi commitado (ex.: a execucao com dezenas de falhas logo
# depois que uma PR de desenvolvimento quebrou a suite, antes da PR de
# correcao), a visao pode ser FIXADA numa execucao dos relatorios brutos com
# --ultima-pr-ate "AAAA-MM-DD HH:MM" (relatorio mais recente de cada spec ate
# esse horario). A fixacao fica gravada no snapshot (ultima_pr_fixada) e vale
# enquanto a "ultima PR" do git for a mesma de quando foi fixada -- quando a
# PR atual for mesclada, a regra do git volta sozinha. --ultima-pr-git
# descarta a fixacao manualmente.
#
# So entram relatorios da MESMA execucao: a sequencia continua de relatorios
# (sem pausa maior que PAUSA_MAX_EXECUCAO_S entre um spec e o seguinte) que
# termina no horario informado. Sem isso, um JSON antigo de um spec que nao
# rodou naquela execucao (ou que nem existe mais) entraria como se tivesse.
PAUSA_MAX_EXECUCAO_S = 60 * 60


def fixar_visao_por_relatorios(relatorios, ate, sha_base):
    limite = ate.timestamp()
    ate_limite = sorted((r for r in relatorios if r['mtime'] <= limite), key=lambda r: r['mtime'], reverse=True)
    if not ate_limite:
        return None
    inicio = ate_limite[0]['mtime']
    for r in ate_limite[1:]:
        if inicio - r['mtime'] > PAUSA_MAX_EXECUCAO_S:
            break
        inicio = r['mtime']
    da_execucao = [r for r in ate_limite if r['mtime'] >= inicio]
    selecionados = selecionar_mais_recentes_por_spec(da_execucao, exigir_spec_no_disco=False)
    features = montar_features([r['dado'] for r in selecionados], sem_screenshots=True)
    if not features:
        return None
    ultimo = datetime.fromtimestamp(max(r['mtime'] for r in selecionados)).astimezone()
    return {
        'ate': ate.astimezone().isoformat(timespec='seconds'),
        'gerado_em': ultimo.isoformat(timespec='seconds'),
        'sha_base': sha_base,
        'por_feature': {chave_feature(f): resumo_feature(f) for f in features},
    }


def obter_visao_ultima_pr(relatorios, snapshot_antigo, cache_prs, fixar_ate=None, descartar_fixacao=False):
    commit = encontrar_commit_ultima_pr()
    sha_base = commit[0] if commit else None

    fixada = None
    if fixar_ate is not None:
        fixada = fixar_visao_por_relatorios(relatorios, fixar_ate, sha_base)
        if fixada is None:
            print(f'Aviso: nenhum relatorio bruto ate {fixar_ate:%d/%m/%Y %H:%M} -- visao "Ultima PR" '
                  f'segue a regra do git.', file=sys.stderr)
    elif not descartar_fixacao:
        anterior = (snapshot_antigo or {}).get('ultima_pr_fixada')
        if isinstance(anterior, dict) and anterior.get('por_feature') and anterior.get('sha_base') == sha_base:
            fixada = anterior
    if fixada:
        return {
            'sha': None,
            'sha_curto': None,
            'gerado_em': fixada['gerado_em'],
            'pr': None,
            'features': features_de_snapshot(fixada['por_feature']),
            'reconstruida': None,
            'fixada': fixada,
        }

    if not commit:
        return None
    sha, sha_curto = commit

    reconstruida = None
    cache = (snapshot_antigo or {}).get('ultima_pr_reconstruida')
    if isinstance(cache, dict) and cache.get('sha') == sha and cache.get('por_feature'):
        por_feature, gerado_em, reconstruida = cache['por_feature'], cache.get('gerado_em'), cache
    else:
        conteudo = executar_git('show', f'{sha}:./{OUT_PATH.as_posix()}', timeout=30)
        snapshot = extrair_snapshot_de_html(conteudo)
        visao = (snapshot or {}).get('atual') or {}
        por_feature = visao.get('por_feature') or {}
        gerado_em = (snapshot or {}).get('gerado_em')
        if not por_feature:
            return None
        if not all(isinstance(v.get('cenarios'), list) for v in por_feature.values()):
            com_cenarios = reconstruir_cenarios(relatorios, por_feature, gerado_em)
            if com_cenarios is None:
                # Os totais commitados continuam sendo o dado real da PR: a
                # visao aparece so com eles (cards "so_totais"), sem titulos.
                print(f'Aviso: visao "Ultima PR" (commit {sha_curto}) so com os totais por feature -- snapshot '
                      f'antigo sem cenarios e relatorios brutos locais nao batem com as contagens gravadas.',
                      file=sys.stderr)
            else:
                por_feature = com_cenarios
                reconstruida = {'sha': sha, 'gerado_em': gerado_em, 'por_feature': por_feature}

    return {
        'sha': sha,
        'sha_curto': sha_curto,
        'gerado_em': gerado_em,
        'pr': obter_pr_do_commit(sha, cache_prs),
        'features': features_de_snapshot(por_feature),
        'reconstruida': reconstruida,
        'fixada': None,
    }


# Converte as entradas do snapshot de volta no mesmo formato de feature que
# renderizar_card() consome. Contagens recalculadas a partir dos cenarios
# (mesma regra da visao atual), sem reaproveitar o pct gravado.
def features_de_snapshot(por_feature):
    features = []
    for chave, v in por_feature.items():
        tipo, caminho, nome = (chave.split('|', 2) + ['', ''])[:3]
        base = {'tipo': tipo, 'nome': v.get('nome') or nome, 'caminho': caminho}
        # Entrada so com totais (sem 'cenarios'): execucao fixada a partir da
        # "anterior" do snapshot, que guarda apenas contagens -- ver
        # so_contagens(). O card mostra os totais e avisa que nao ha detalhe.
        if not isinstance(v.get('cenarios'), list):
            if not any(isinstance(v.get(c), int) for c in ('passou', 'falhou', 'pendente')):
                continue
            features.append({**base, 'cenarios': [], 'so_totais': True, 'duracao_ms': 0,
                             'passou': v.get('passou') or 0, 'falhou': v.get('falhou') or 0,
                             'pendente': v.get('pendente') or 0})
            continue
        cenarios = [
            {'titulo': c[0], 'estado': c[1], 'duracao_ms': c[2] or 0, 'erro_msg': c[3], 'screenshots': []}
            for c in v['cenarios'] if isinstance(c, list) and len(c) >= 4
        ]
        if not cenarios:
            continue
        features.append({
            **base,
            'cenarios': cenarios,
            'passou': sum(1 for c in cenarios if c['estado'] == 'passed'),
            'falhou': sum(1 for c in cenarios if c['estado'] == 'failed'),
            'pendente': sum(1 for c in cenarios if c['estado'] == 'pending'),
            'duracao_ms': sum(c['duracao_ms'] for c in cenarios),
        })
    features.sort(key=lambda f: f['tipo'])
    return features


def renderizar_card(f, indice, sem_screenshots, anterior_por_feature, visao_antes=False):
    executados = f['passou'] + f['falhou']
    total_cenarios = executados + f['pendente']
    pct = pct_sucesso(f['passou'], f['falhou'], f['pendente'])
    # Regra de 3 estados: vermelho se ha qualquer falha (mesmo que a maioria
    # passe); ambar quando nao e 100% mas tambem nao ha falha (so pendentes
    # de permeio); verde só quando 100% dos cenarios passaram.
    if f['falhou'] > 0:
        cor_barra = COR_FALHOU
    elif f['pendente'] > 0:
        cor_barra = COR_PENDENTE
    else:
        cor_barra = COR_PASSOU
    tipo_label = ROTULO_TIPO.get(f['tipo'], f['tipo'].upper())

    def renderizar_item_cenario(c):
        badge = BADGE_ESTADO.get(c['estado'], BADGE_ESTADO['pending'])
        erro_html = (
            f'<div class="erro-msg">{escape_html(c["erro_msg"])}</div>' if c.get('erro_msg') else ''
        )
        return (
            f'<li data-estado="{c["estado"]}"><div class="cenario-linha">'
            f'<span class="badge" style="background:{badge["cor"]}">{badge["texto"]}</span>'
            f'{escape_html(c["titulo"])}</div>{erro_html}</li>'
        )

    itens_lista = '\n'.join(renderizar_item_cenario(c) for c in f['cenarios'])
    aviso_so_totais = (
        '<p class="sem-evidencia">Detalhe por cenario nao guardado para esta execucao -- so os totais da feature.</p>'
        if f.get('so_totais') else ''
    )

    todas_evidencias = [ev for c in f['cenarios'] for ev in c['screenshots']]
    if todas_evidencias and not sem_screenshots:
        evidencias_html = '<div class="evidencias">' + ''.join(
            f'<figure><img src="{ev["src"]}"><figcaption>{escape_html(ev["nome"])}</figcaption></figure>'
            for ev in todas_evidencias
        ) + '</div>'
    elif todas_evidencias and sem_screenshots:
        itens = ''.join(f'<li>{escape_html(ev["nome"])}</li>' for ev in todas_evidencias)
        evidencias_html = (
            f'<ul class="lista-evidencias">{itens}</ul>'
            f'<p class="sem-evidencia">Evidencias nao embutidas nesta versao (versionada no Git). '
            f'Conferir em cypress/screenshots/{escape_html(f["caminho"])} apos rodar a suite localmente.</p>'
        )
    else:
        evidencias_html = '<p class="sem-evidencia">Sem evidencia de falha para a execucao mais recente.</p>'
    # Visao "Ultima PR": sem evidencias -- os screenshots locais sao da
    # execucao atual, nao da que a PR anterior registrou.
    secao_evidencias = '' if visao_antes else f'''
        <h4>Evidencias</h4>
        {evidencias_html}'''

    pct_anterior = (anterior_por_feature or {}).get(chave_feature(f), {}).get('pct')
    badge_feature = badge_comparacao_feature(pct, pct_anterior)

    pendente_txt = ''
    if f['pendente']:
        plural = 's' if f['pendente'] > 1 else ''
        pendente_txt = f' (+{f["pendente"]} pendente{plural})'

    busca_nome = escape_html(normalizar_busca(f'{f["nome"]} {f["caminho"]}'))

    return f'''    <article class="card" id="feature-{indice}" data-indice="{indice}" data-passou="{1 if f['passou'] else 0}" data-falhou="{1 if f['falhou'] else 0}" data-pendente="{1 if f['pendente'] else 0}" data-feature="{escape_html(f['caminho'])}" data-busca-nome="{busca_nome}">
      <header class="card-header" onclick="toggle({indice})">
        <div>
          <span class="tag tag-{f['tipo']}">{tipo_label}</span>
          <strong>{escape_html(f['nome'])}</strong>
          <span class="spec-path">{escape_html(f['caminho'])}</span>
        </div>
        <div class="card-resumo">
          <span>{f['passou']}/{total_cenarios} cenarios{pendente_txt}</span>
          <span class="duracao">{formatar_duracao(f['duracao_ms'])}</span>
          <div class="barra-fundo"><div class="barra-preenchida" style="width:{pct}%;background:{cor_barra}"></div></div>
          <span class="pct">{pct}%{badge_feature}</span>
        </div>
      </header>
      <div class="card-body" id="body-{indice}">
        <ul class="lista-cenarios">{itens_lista}</ul>{aviso_so_totais}{secao_evidencias}
      </div>
    </article>'''


ESTILO = '''
:root{color-scheme:dark light}
*{box-sizing:border-box}
body{font-family:system-ui,Segoe UI,Arial,sans-serif;margin:0;background:#121212;color:#e8e8e8}
header.topo{padding:24px 32px;border-bottom:1px solid #2a2a2a;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:16px}
h1{margin:0;font-size:22px}
.gerado-em{display:block;color:#999;font-size:13px;margin-top:4px}
.resumo{display:flex;gap:32px;padding:24px 32px;flex-wrap:wrap;align-items:center}
.resumo-cards{display:flex;gap:16px;flex-wrap:wrap}
.stat{background:#1c1c1c;border:1px solid #2a2a2a;border-radius:10px;padding:16px 20px;min-width:140px}
.stat .valor{font-size:26px;font-weight:700}
.stat .rotulo{color:#999;font-size:13px}
.stat-clicavel{cursor:pointer;transition:border-color .15s,transform .15s}
.stat-clicavel:hover{border-color:#555;transform:translateY(-1px)}
.stat-clicavel.ativo{border-color:#274D9B;box-shadow:0 0 0 1px #274D9B inset}
.donuts{display:flex;gap:24px;align-items:center}
.donut-wrap{text-align:center}
.donut-wrap span{display:block;font-size:13px;color:#999;margin-top:4px}
.donut-label{fill:#e8e8e8;font-size:20px;font-weight:700}
main{padding:0 32px 48px}
.card{background:#1a1a1a;border:1px solid #2a2a2a;border-radius:10px;margin-bottom:12px;overflow:hidden}
.card-header{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;cursor:pointer;flex-wrap:wrap;gap:12px}
.card-header:hover{background:#222}
.tag{font-size:11px;font-weight:700;padding:2px 8px;border-radius:20px;margin-right:8px}
.tag-ui{background:#274D9B;color:#fff}
.tag-api{background:#8B5E3C;color:#fff}
.tag-outros{background:#555;color:#fff}
.spec-path{color:#777;font-size:12px;margin-left:10px}
.card-resumo{display:flex;align-items:center;gap:10px;font-size:13px;color:#ccc}
.barra-fundo{width:120px;height:8px;background:#2a2a2a;border-radius:4px;overflow:hidden}
.barra-preenchida{height:100%}
.pct{font-weight:700;min-width:38px;text-align:right}
.card-body{display:none;padding:0 18px 18px;border-top:1px solid #2a2a2a}
.card-body.aberto{display:block}
.lista-cenarios{list-style:none;padding:0;margin:14px 0}
.lista-cenarios li{padding:6px 8px;font-size:14px;border-radius:6px}
.lista-cenarios li.destaque{background:rgba(39,77,155,.18);outline:1px solid #274D9B}
.cenario-linha{display:flex;align-items:center;gap:10px}
.badge{font-size:11px;font-weight:700;color:#fff;padding:2px 8px;border-radius:20px;min-width:56px;text-align:center}
.erro-msg{margin:6px 0 2px 66px;padding:6px 10px;font-family:Consolas,Menlo,monospace;font-size:12px;color:#f0a8a8;background:rgba(198,40,40,.12);border-left:3px solid #C62828;border-radius:2px;white-space:pre-wrap;word-break:break-word}
.duracao{color:#999;font-size:12px;min-width:44px}
.evidencias{display:flex;gap:12px;flex-wrap:wrap;margin-top:8px}
.evidencias figure{margin:0;width:220px}
.evidencias img{width:100%;border-radius:6px;border:1px solid #2a2a2a;cursor:zoom-in}
.evidencias figcaption{font-size:11px;color:#888;margin-top:4px;word-break:break-word}
.lista-evidencias{margin:6px 0 0;padding-left:18px;font-size:12px;color:#ccc}
.sem-evidencia{color:#666;font-size:12px;font-style:italic}
.filtros{padding:0 32px 16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.filtros button{background:#1c1c1c;border:1px solid #2a2a2a;color:#ccc;padding:8px 16px;border-radius:20px;cursor:pointer;font-size:13px}
.filtros button.ativo{background:#274D9B;border-color:#274D9B;color:#fff}
.filtros select{background:#1c1c1c;border:1px solid #2a2a2a;color:#ccc;padding:8px 14px;border-radius:20px;cursor:pointer;font-size:13px;font-family:inherit;max-width:280px}
.filtros select.ativo{border-color:#274D9B;color:#fff}
.busca-wrap{position:relative}
.busca-wrap::before{content:'🔍';position:absolute;left:10px;top:50%;transform:translateY(-50%);font-size:12px;opacity:.7;pointer-events:none}
.busca-wrap input{background:#1c1c1c;border:1px solid #2a2a2a;color:#ccc;padding:8px 14px 8px 32px;border-radius:20px;font-size:13px;width:220px;font-family:inherit}
.busca-wrap input.ativo{border-color:#274D9B;color:#fff}
.comparacao{font-size:13px;font-weight:700;padding:8px 16px;border-radius:20px;border:1px solid;background:transparent;margin-left:auto}
.comparacao-feature{font-size:11px;padding:1px 8px;margin-left:8px;border-radius:20px;border:1px solid;vertical-align:middle}
.aviso-vazio{color:#777;font-size:14px;padding:24px 0;text-align:center;font-style:italic}
.visao[hidden]{display:none}
body.modo-antes .comparacao{visibility:hidden}
.pr-container{display:flex;align-items:center;gap:6px}
.pr-info{background:#1c1c1c;border:1px solid #2a2a2a;padding:6px 14px;border-radius:20px;font-size:13px;color:#ccc;text-decoration:none;max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pr-info:hover{background:#222}
.pr-refresh{width:30px;height:30px;border-radius:50%;border:1px solid #2a2a2a;background:#1c1c1c;color:#ccc;cursor:pointer;font-size:15px;line-height:1;padding:0}
.pr-refresh:hover{background:#222}
.rodape{padding:20px 32px 32px;color:#666;font-size:11px}
@media (prefers-color-scheme: light){
  body{background:#f5f5f5;color:#222}
  header.topo,.stat,.card,.filtros button,.filtros select,.busca-wrap input,.pr-info,.pr-refresh{background:#fff;border-color:#ddd}
  .card-header:hover{background:#f0f0f0}
  .donut-label{fill:#222}
}
'''

JS = '''
var filtroSistema = 'todos';
var filtroStatus = null;
var filtroFeature = null;
var filtroBusca = '';
function toggle(i){
  document.getElementById('body-' + i).classList.toggle('aberto');
}
function normalizarBusca(t){
  return (t || '').normalize('NFD').replace(new RegExp('[\\u0300-\\u036f]', 'g'), '').toLowerCase();
}
function aplicarFiltros(){
  var algumVisivel = false;
  // So a visao exibida (Atual ou Ultima PR) conta -- os filtros ativos valem
  // nas duas, e o aviso de "nenhum resultado" considera so a visivel.
  document.querySelectorAll('main .visao:not([hidden]) .card').forEach(function(card){
    var tag = card.querySelector('.tag').textContent;
    var mostraSistema = filtroSistema === 'todos' || tag === filtroSistema;
    var mostraStatus = !filtroStatus || card.dataset[filtroStatus] === '1';
    var mostraFeature = !filtroFeature || card.dataset.feature === filtroFeature;
    var mostraBusca = !filtroBusca || card.dataset.buscaNome.indexOf(filtroBusca) !== -1;
    var mostra = mostraSistema && mostraStatus && mostraFeature && mostraBusca;
    card.style.display = mostra ? '' : 'none';
    if (mostra) algumVisivel = true;
    if (mostra && (filtroStatus || filtroFeature || filtroBusca)) {
      document.getElementById('body-' + card.dataset.indice).classList.add('aberto');
    }
    var estadoAlvo = filtroStatus === 'passou' ? 'passed' : (filtroStatus === 'falhou' ? 'failed' : (filtroStatus === 'pendente' ? 'pending' : null));
    card.querySelectorAll('.lista-cenarios li').forEach(function(li){
      li.classList.toggle('destaque', Boolean(estadoAlvo) && li.dataset.estado === estadoAlvo);
    });
  });
  var aviso = document.getElementById('aviso-vazio');
  if (aviso) aviso.hidden = algumVisivel;
}
function filtrar(sistema){
  filtroSistema = sistema;
  document.querySelectorAll('.filtros button[data-filtro]').forEach(function(b){
    b.classList.toggle('ativo', b.dataset.filtro === sistema);
  });
  aplicarFiltros();
}
function filtrarStatus(status){
  filtroStatus = (filtroStatus === status) ? null : status;
  document.querySelectorAll('.stat-clicavel').forEach(function(s){
    s.classList.toggle('ativo', s.dataset.status === filtroStatus);
  });
  aplicarFiltros();
}
function filtrarFeature(valor){
  filtroFeature = (valor === 'todos') ? null : valor;
  var select = document.getElementById('filtro-feature');
  if (select) select.classList.toggle('ativo', Boolean(filtroFeature));
  aplicarFiltros();
}
function buscarFeature(valor){
  filtroBusca = normalizarBusca(valor);
  var input = document.getElementById('busca-feature');
  if (input) input.classList.toggle('ativo', Boolean(filtroBusca));
  aplicarFiltros();
}
// Botao "Atual / Ultima PR": as duas visoes ja vem prontas no HTML; aqui so
// alterna o atributo hidden, a classe modo-antes do body (esconde os badges
// de comparacao, que so fazem sentido na visao atual) e o rotulo do botao,
// que sempre mostra a visao que esta na tela.
function alternarVisao(){
  var btn = document.getElementById('btn-visao');
  if (!btn) return;
  var antes = !document.body.classList.contains('modo-antes');
  document.body.classList.toggle('modo-antes', antes);
  document.querySelectorAll('.visao').forEach(function(v){
    v.hidden = (v.dataset.visao === 'antes') !== antes;
  });
  btn.classList.toggle('ativo', antes);
  btn.textContent = antes ? btn.dataset.rotuloAntes : btn.dataset.rotuloAtual;
  aplicarFiltros();
}
// Throttle do auto-refresh (ver window.addEventListener('load', ...) abaixo):
// a API publica do GitHub sem autenticacao tem cota de 60 requisicoes/hora
// POR IP -- reabrir a pagina varias vezes em sequencia (comum ao acompanhar
// uma execucao) nao pode bater na API a cada reload, ou a cota estoura e o
// badge inteiro some (ver obter_info_pr no lado Python: qualquer falha,
// incluindo 403 de rate limit, deixa a secao ausente). O clique manual no
// botao (forcado=true) ignora o throttle -- e uma acao explicita do usuario.
var CHAVE_THROTTLE_PR = 'sigla-dashboard-pr-check';
var INTERVALO_THROTTLE_PR_MS = 120000;
function atualizarPR(forcado){
  var c = document.getElementById('pr-container');
  if (!c) return;
  if (!forcado) {
    try {
      var ultimo = Number(localStorage.getItem(CHAVE_THROTTLE_PR) || 0);
      if (Date.now() - ultimo < INTERVALO_THROTTLE_PR_MS) return;
    } catch (e) { /* localStorage indisponivel -- segue sem throttle */ }
  }
  var owner = c.dataset.owner, repo = c.dataset.repo, branch = c.dataset.branch;
  fetch('https://api.github.com/repos/' + owner + '/' + repo + '/pulls?head=' + owner + ':' + branch + '&state=all', {
    headers: { Accept: 'application/vnd.github+json' }
  })
    .then(function(r){ return r.json(); })
    .then(function(dados){
      try { localStorage.setItem(CHAVE_THROTTLE_PR, String(Date.now())); } catch (e) { /* ignorado */ }
      if (!dados || !dados.length) return;
      var pr = dados[0];
      var estado = pr.draft ? 'draft' : pr.state;
      var info = document.getElementById('pr-info');
      info.textContent = '#' + pr.number + ' ' + pr.title + ' - ' + estado;
      info.href = pr.html_url;
    })
    .catch(function(){ /* falha silenciosa: mantem o badge anterior */ });
}
// O badge e escrito estatico no HTML no momento da geracao (Python) -- sem
// isso, toda vez que a pagina e reaberta ela volta a mostrar o estado
// congelado daquela geracao, mesmo que alguem ja tenha clicado em atualizar
// numa sessao anterior (nada e persistido, e so JS em memoria). Chama a
// mesma atualizacao ao vivo automaticamente no carregamento (respeitando o
// throttle acima), sem tirar o botao -- ele continua util para forcar uma
// reconferida imediata.
if (document.getElementById('pr-container')) {
  window.addEventListener('load', function(){ atualizarPR(false); });
}
'''

# Marca de proveniencia impressa no console do navegador (F12) ao abrir a
# pagina -- nao aparece na tela pra quem so olha o dashboard, mas fica
# visivel pra quem abre o DevTools ou inspeciona a pagina. ID fixo (sem
# nome/e-mail pessoal), o mesmo em todos os dashboards gerados a partir da
# implementacao original (dash_prinia e os demais projetos que a usam como
# referencia) -- serve pra provar que vieram da mesma origem, nunca mudar
# entre projetos/geracoes.
ID_PROVENIENCIA = '86d24a45-0b0a-4f6f-9e16-d8ab545d7dbe'


def js_assinatura(titulo):
    titulo_js = json.dumps(titulo)
    return f'''
(function(){{
  var linha1 = '[ QA ] ' + {titulo_js};
  var traco = '\\u2500'.repeat(Math.max(linha1.length, 24));
  console.log(
    '%c' + linha1 + '\\n' + traco + '\\n%cAssinatura de origem: {ID_PROVENIENCIA}',
    'font-weight:600;color:inherit',
    'font-size:11px;color:#888'
  );
}})();
'''


def agrupar_por_tipo(features):
    por_tipo = {}
    for f in features:
        por_tipo.setdefault(f['tipo'], []).append(f)
    ordem = [t for t in ('ui', 'api', 'outros') if t in por_tipo]
    return por_tipo, ordem


# Resumo (donuts + cards de stat) de uma visao. Totais sempre somados a partir
# dos cards da propria visao -- inclusive na "Ultima PR", em vez de
# reaproveitar o pct gravado (versoes antigas usavam outra regra).
def renderizar_resumo(features):
    totais = somar_totais(features)
    passou, falhou, pendente = totais['passou'], totais['falhou'], totais['pendente']
    pct_geral = pct_sucesso(passou, falhou, pendente)
    executados = passou + falhou
    duracao_total_ms = sum(f['duracao_ms'] for f in features)
    por_tipo, ordem = agrupar_por_tipo(features)

    donuts_html = donut_svg(passou, falhou, pendente, 'Geral') + '\n    ' + '\n    '.join(
        donut_svg(
            sum(x['passou'] for x in por_tipo[t]),
            sum(x['falhou'] for x in por_tipo[t]),
            sum(x['pendente'] for x in por_tipo[t]),
            ROTULO_TIPO[t],
        )
        for t in ordem
    )

    pendente_stat = (
        f'<div class="stat stat-clicavel stat-pendente" data-status="pendente" onclick="filtrarStatus(\'pendente\')">'
        f'<div class="valor">{pendente}</div><div class="rotulo">Pendentes</div></div>'
    ) if pendente else ''
    stats_html = f'''
    <div class="stat"><div class="valor">{pct_geral}%</div><div class="rotulo">Sucesso geral</div></div>
    <div class="stat"><div class="valor">{executados}</div><div class="rotulo">Cenarios executados</div></div>
    <div class="stat stat-clicavel" data-status="passou" onclick="filtrarStatus('passou')"><div class="valor">{passou}</div><div class="rotulo">Passaram</div></div>
    <div class="stat stat-clicavel" data-status="falhou" onclick="filtrarStatus('falhou')"><div class="valor">{falhou}</div><div class="rotulo">Falharam</div></div>
    <div class="stat"><div class="valor">{formatar_duracao(duracao_total_ms)}</div><div class="rotulo">Tempo total</div></div>
    {pendente_stat}'''

    return f'''<section class="resumo">
  <div class="donuts">
    {donuts_html}
  </div>
  <div class="resumo-cards">{stats_html}
  </div>
</section>'''


def botao_visao_html(visao_ultima_pr):
    if not visao_ultima_pr:
        return ''
    pr = visao_ultima_pr.get('pr')
    try:
        quando = datetime.fromisoformat(visao_ultima_pr['gerado_em']).strftime('%d/%m/%Y %H:%M')
    except (TypeError, ValueError):
        quando = '?'
    if visao_ultima_pr.get('fixada'):
        origem = ('so totais por feature' if visao_ultima_pr['fixada'].get('so_totais')
                  else 'fixada a partir dos relatorios brutos')
        titulo = (f'Alterna entre o resultado atual e o da ultima PR '
                  f'(execucao local de {quando}, {origem})')
    else:
        origem = f'PR #{pr["number"]}' if pr and pr.get('number') else f'PR do commit {visao_ultima_pr["sha_curto"]}'
        titulo = (f'Alterna entre o resultado atual e o resultado em que a ultima PR terminou '
                  f'({origem}, dashboard gerado em {quando})')
    return (
        f'<button id="btn-visao" data-rotulo-atual="↻ Atual" data-rotulo-antes="↻ Última PR" '
        f'title="{escape_html(titulo)}" onclick="alternarVisao()">↻ Atual</button>'
    )


def renderizar_html(features, sem_screenshots, snapshot_novo, pr, config, visao_ultima_pr=None):
    por_tipo, ordem_donuts = agrupar_por_tipo(features)
    geral = snapshot_novo['atual']['geral']
    pct_geral = geral['pct']
    total_atual = geral['passou'] + geral['falhou'] + geral['pendente']

    agora = datetime.now()
    data_formatada = agora.strftime('%d/%m/%Y %H:%M')
    contagem_por_tipo = ' / '.join(f'{len(por_tipo[t])} {ROTULO_TIPO[t]}' for t in ordem_donuts)

    # Badge de comparacao com a execucao anterior: sempre exibido quando ha
    # base de comparacao (sem grafico de tendencia -- removido do padrao).
    anterior = snapshot_novo.get('anterior')
    badge_geral_html = ''
    if anterior:
        anterior_geral = anterior['geral']
        total_anterior = (
            anterior_geral['passou'] + anterior_geral['falhou'] + anterior_geral.get('pendente', 0)
        )
        badge_geral_html = badge_comparacao_geral(
            pct_geral, anterior_geral['pct'], total_atual, total_anterior
        )

    # Option value = caminho do spec (data-feature do card): estavel entre a
    # visao atual e a "Ultima PR", ao contrario do indice do card.
    opcoes_feature = ''.join(
        f'<option value="{escape_html(f["caminho"])}">{escape_html(ROTULO_TIPO.get(f["tipo"], f["tipo"].upper()))} — {escape_html(f["nome"])}</option>'
        for f in features
    )
    select_feature_html = (
        f'<select id="filtro-feature" onchange="filtrarFeature(this.value)">'
        f'<option value="todos">Todas as features</option>{opcoes_feature}</select>'
    )
    busca_html = (
        '<div class="busca-wrap"><input type="search" id="busca-feature" '
        'placeholder="Buscar feature..." oninput="buscarFeature(this.value)"></div>'
    )

    filtros_html = (
        f'<button data-filtro="todos" class="ativo" onclick="filtrar(\'todos\')">Todas ({len(features)})</button>'
        + ''.join(
            f'<button data-filtro="{ROTULO_TIPO[t]}" onclick="filtrar(\'{ROTULO_TIPO[t]}\')">{ROTULO_TIPO[t]} ({len(por_tipo[t])})</button>'
            for t in ordem_donuts
        )
        + select_feature_html
        + busca_html
        + botao_visao_html(visao_ultima_pr)
        + badge_geral_html
    )

    anterior_por_feature = anterior.get('por_feature') if anterior else None
    cards_html = '\n\n'.join(
        renderizar_card(f, i, sem_screenshots, anterior_por_feature) for i, f in enumerate(features)
    )
    resumo_html = f'<div class="visao" data-visao="atual">\n{renderizar_resumo(features)}\n</div>'
    cards_visoes_html = f'<div class="visao" data-visao="atual">\n\n{cards_html}\n\n</div>'

    if visao_ultima_pr:
        features_antes = visao_ultima_pr['features']
        cards_antes = '\n\n'.join(
            renderizar_card(f, INDICE_VISAO_ANTES + i, True, None, visao_antes=True)
            for i, f in enumerate(features_antes)
        )
        resumo_html += f'\n<div class="visao" data-visao="antes" hidden>\n{renderizar_resumo(features_antes)}\n</div>'
        cards_visoes_html += f'\n\n<div class="visao" data-visao="antes" hidden>\n\n{cards_antes}\n\n</div>'

    pr_html = pr_badge_html(pr)
    # "</" escapado: titulo de cenario, mensagem de erro ou titulo de PR com
    # essa sequencia fecharia a tag <script> antes da hora.
    snapshot_json = json.dumps(snapshot_novo, ensure_ascii=True).replace('</', '<\\/')
    sufixo_versao = ' - versao sem screenshots' if sem_screenshots else ''
    titulo = config['titulo']

    return f'''<!doctype html>
<html lang="pt-br">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape_html(titulo)}</title>
<style>{ESTILO}</style>
</head>
<body>
<header class="topo">
  <div>
    <h1>{escape_html(titulo)}</h1>
    <span class="gerado-em">Gerado em {data_formatada} - {len(features)} features ({contagem_por_tipo}){sufixo_versao}</span>
  </div>
  {pr_html}
</header>

{resumo_html}

<div class="filtros">
  {filtros_html}
</div>

<main>

{cards_visoes_html}

<p id="aviso-vazio" class="aviso-vazio" hidden>Nenhuma feature encontrada para os filtros atuais.</p>

</main>

<div class="rodape">gerar_dashboard.py v{VERSAO_SCRIPT} — geracao sempre local, nunca roda no CI.</div>

<script>{JS}
{js_assinatura(titulo)}</script>
<script type="application/json" id="dashboard-snapshot">{snapshot_json}</script>
</body>
</html>'''


def gerar(sem_screenshots=False, fixar_ate=None, descartar_fixacao=False):
    if not JSON_DIR.exists():
        print(f'Aviso: pasta {JSON_DIR} nao existe -- rode a suite com cypress run antes.', file=sys.stderr)
        return

    arquivos_json = sorted(p for p in JSON_DIR.iterdir() if p.suffix == '.json')
    if not arquivos_json:
        print(f'Aviso: nenhum JSON bruto valido encontrado em {JSON_DIR} -- dashboard nao gerado.')
        return

    hash_novo = calcular_hash_relatorios(arquivos_json)
    snapshot_antigo = extrair_snapshot_anterior(OUT_PATH)  # le o HTML antigo ANTES de sobrescrever

    relatorios = ler_relatorios_brutos(arquivos_json)
    jsons_brutos = coletar_jsons_mais_recentes_por_spec(relatorios)
    features = montar_features(jsons_brutos, sem_screenshots)
    totais_gerais = somar_totais(features)

    por_tipo_totais = {}
    for f in features:
        acc = por_tipo_totais.setdefault(f['tipo'], {'passou': 0, 'falhou': 0, 'pendente': 0})
        acc['passou'] += f['passou']
        acc['falhou'] += f['falhou']
        acc['pendente'] += f['pendente']

    atual = construir_snapshot_atual(features, totais_gerais, por_tipo_totais)
    anterior = decidir_base_comparacao(snapshot_antigo, hash_novo)

    cache_prs = dict((snapshot_antigo or {}).get('prs_por_commit') or {})
    visao_ultima_pr = obter_visao_ultima_pr(relatorios, snapshot_antigo, cache_prs, fixar_ate, descartar_fixacao)

    snapshot_novo = {
        'gerado_em': agora_iso(),
        'hash_relatorios': hash_novo,
        'versao_script': VERSAO_SCRIPT,
        'atual': atual,
        'anterior': anterior,
        'prs_por_commit': cache_prs,
    }
    if visao_ultima_pr and visao_ultima_pr.get('reconstruida'):
        snapshot_novo['ultima_pr_reconstruida'] = visao_ultima_pr['reconstruida']
    if visao_ultima_pr and visao_ultima_pr.get('fixada'):
        snapshot_novo['ultima_pr_fixada'] = visao_ultima_pr['fixada']

    pr = obter_info_pr()
    config = carregar_config()

    html = renderizar_html(features, sem_screenshots, snapshot_novo, pr, config, visao_ultima_pr)
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(html, encoding='utf-8')
    sufixo = ' (sem screenshots)' if sem_screenshots else ''
    print(f'Dashboard gerado: {OUT_PATH.resolve()}{sufixo}')
    if visao_ultima_pr and visao_ultima_pr.get('fixada'):
        tot = somar_totais(visao_ultima_pr['features'])
        print(f'Visao "Ultima PR": FIXADA na execucao local ate {visao_ultima_pr["gerado_em"]} '
              f'({tot["passou"]} passaram, {tot["falhou"]} falharam, {tot["pendente"]} pendentes)')
    elif visao_ultima_pr:
        print(f'Visao "Ultima PR": commit {visao_ultima_pr["sha_curto"]}'
              + (f' (PR #{visao_ultima_pr["pr"]["number"]})' if visao_ultima_pr.get('pr') else ''))

    podar_jsons_antigos(relatorios)


def agora_iso():
    return datetime.now().astimezone().isoformat(timespec='seconds')


if __name__ == '__main__':
    import argparse

    parser = argparse.ArgumentParser(description='Gera o dashboard HTML local da automacao.')
    parser.add_argument('--sem-screenshots', action='store_true',
                        help='versao enxuta, sem evidencias em base64 (a que vai para o commit)')
    parser.add_argument('--ultima-pr-ate', metavar='"AAAA-MM-DD HH:MM"',
                        help='fixa a visao "Ultima PR" na execucao dos relatorios brutos ate esse horario')
    parser.add_argument('--ultima-pr-git', action='store_true',
                        help='descarta a fixacao e volta a decidir a "Ultima PR" pelo git')
    args = parser.parse_args()

    fixar_ate = None
    if args.ultima_pr_ate:
        try:
            fixar_ate = datetime.fromisoformat(args.ultima_pr_ate.strip())
        except ValueError:
            parser.error(f'horario invalido em --ultima-pr-ate: {args.ultima_pr_ate!r} (use "AAAA-MM-DD HH:MM")')
    gerar(sem_screenshots=args.sem_screenshots, fixar_ate=fixar_ate, descartar_fixacao=args.ultima_pr_git)
