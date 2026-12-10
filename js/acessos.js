// Central de Acessos (como a do GCS; servidor: RECONST/SCRIPTS/acessos.js e acessos_catalogo.js).
// Árvore módulo → tela; cada cargo do Organizador Hierárquico (CEO, Diretor…, Trabalhador) tem as suas telas e,
// por colaborador, guardam-se só os ajustes (a mais / a menos). Só a administração (CEO e Diretor Programador) abre a central.
//
// No resto do front: pode('chave') diz se quem tem a sessão tem a tela. As chaves vêm do servidor no login,
// na renovação do token e no /validar-token (acesso.acessos). Sem elas (servidor antigo), o menu usa as regras antigas.

let conjuntoAcessos = null
let conjuntoAcessosOrigem = null

const centralAcessosAtiva = () => Array.isArray(acesso?.acessos)

function pode(chave) {
    const lista = acesso?.acessos
    if (!Array.isArray(lista)) return false
    if (conjuntoAcessosOrigem !== lista) {
        conjuntoAcessos = new Set(lista)
        conjuntoAcessosOrigem = lista
    }
    return conjuntoAcessos.has(chave)
}

const ehAdministracaoAcessos = () => ['CEO', 'Diretor Programador'].includes(acesso?.funcao)

async function apiAcessos(rota, corpo = {}) {
    const resposta = await fetchAutenticado(`${api}/acessos/${rota}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${acesso.token}` },
        body: JSON.stringify(corpo)
    })
    if (!resposta) throw new Error('Sessão encerrada.')
    const retorno = await resposta.json().catch(() => ({}))
    if (!resposta.ok) throw new Error(retorno.mensagem || (resposta.status === 404 ? 'Atualize o servidor para usar a Central de Acessos.' : `Falha (${resposta.status}).`))
    return retorno
}

// A administração mudou os acessos desta pessoa (websocket "acessos_alterados").
async function recarregarMeusAcessos() {
    try {
        const { acessos } = await apiAcessos('meus')
        aplicarMeusAcessos(acessos)
    } catch (erro) {
        console.warn('[ACESSOS]', erro.message)
    }
}

function aplicarMeusAcessos(lista) {
    if (!Array.isArray(lista)) return
    const antes = JSON.stringify([...(acesso?.acessos || [])].sort())
    acesso = { ...(acesso || {}), acessos: lista }
    const guardado = JSON.parse(localStorage.getItem('acesso') || 'null')
    if (guardado) localStorage.setItem('acesso', JSON.stringify({ ...guardado, acessos: lista }))
    if (antes !== JSON.stringify([...lista].sort()) && document.querySelector('.botoesMenu'))
        criarMenus('inicial')
}

// ---------------------------------------------------------------- central

const estadoAcessos = {
    aba: 'perfis',
    catalogo: [],
    itens: new Map(),       // chave -> { chave, nome, tipo, pai, filhos: [chaves], caminho, descricao }
    perfis: [],             // cargos: [{ funcao, tipo, itens, usuarios }]
    usuarios: [],           // [{ id, usuario, nome, funcao, bloqueado, adicionados, removidos }]
    busca: '',
    buscaArvore: '',
    selecionado: null,      // id do colaborador ou função aberta no editor
    marcados: new Set(),
    abertos: new Set(),
    alterado: false
}
const escAc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const nomeFuncaoAc = f => f || 'Sem cargo'
// Níveis da hierarquia (delegacao.funcoes.tipo), do topo para a base.
const NIVEIS_AC = [['ceo', 'CEO'], ['diretor', 'Direção'], ['coordenador', 'Coordenação'], ['encarregado', 'Encarregados'], ['trabalhador', 'Trabalhadores'], ['', 'Sem cargo']]
const nivelAc = tipo => { const i = NIVEIS_AC.findIndex(([t]) => t === (tipo || '')); return i < 0 ? NIVEIS_AC.length : i }
const tipoCargoAc = funcao => estadoAcessos.perfis.find(p => p.funcao === funcao)?.tipo || ''
const ordemCargosAc = (a, b) => nivelAc(a.tipo) - nivelAc(b.tipo) || ordemAc(nomeFuncaoAc(a.funcao), nomeFuncaoAc(b.funcao))
// Lista agrupada por nível, com um título por grupo.
function agruparPorNivelAc(lista, tipoDe, desenhar) {
    return NIVEIS_AC.map(([tipo, rotulo]) => {
        const doNivel = lista.filter(x => (tipoDe(x) || '') === tipo)
        return doNivel.length ? `<div class="ac-grupo">${rotulo}</div>${doNivel.map(desenhar).join('')}` : ''
    }).join('')
}
const normalizarAc = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const ordemAc = (a, b) => String(a).localeCompare(String(b), 'pt-PT', { sensitivity: 'base', numeric: true })

function indexarCatalogoAcessos(nos, pai = null, caminho = []) {
    for (const no of nos) {
        estadoAcessos.itens.set(no.chave, {
            chave: no.chave, nome: no.nome, tipo: no.tipo, descricao: no.descricao || '', pai,
            filhos: (no.filhos || []).map(f => f.chave), caminho: [...caminho, no.nome]
        })
        if (no.filhos?.length) indexarCatalogoAcessos(no.filhos, no.chave, [...caminho, no.nome])
    }
}

// Confirmação com promessa (o popup do app só chama funções globais pelos botões).
let resolverConfirmacaoAc = null
function confirmarAcessos(mensagem, textoConfirmar = 'Confirmar') {
    return new Promise(resolve => {
        resolverConfirmacaoAc?.(false)
        resolverConfirmacaoAc = resolve
        popup({
            titulo: 'Central de Acessos', mensagem, removerAnteriores: true,
            botoes: [{ texto: textoConfirmar, img: 'concluido', fechar: true, funcao: 'responderConfirmacaoAcessos(true)' }]
        })
        // Fechado pelo × : conta como "não".
        const observador = new MutationObserver(() => {
            if (!document.querySelector('.popup')) { observador.disconnect(); responderConfirmacaoAcessos(false) }
        })
        observador.observe(document.body, { childList: true })
    })
}
function responderConfirmacaoAcessos(resposta) {
    const r = resolverConfirmacaoAc
    resolverConfirmacaoAc = null
    r?.(resposta)
}

async function telaCentralAcessos() {
    if (!ehAdministracaoAcessos()) return popup({ mensagem: 'Só a administração (CEO e Diretor Programador) abre a Central de Acessos.' })
    overlayAguarde()
    try {
        const [{ catalogo, perfis }, { usuarios }] = await Promise.all([apiAcessos('catalogo'), apiAcessos('usuarios')])
        estadoAcessos.catalogo = catalogo
        estadoAcessos.itens = new Map()
        indexarCatalogoAcessos(catalogo)
        estadoAcessos.perfis = perfis.sort(ordemCargosAc)
        estadoAcessos.usuarios = usuarios.sort((a, b) => a.bloqueado - b.bloqueado || ordemAc(a.nome, b.nome))
        estadoAcessos.selecionado = null
        estadoAcessos.alterado = false
    } catch (erro) {
        removerOverlay()
        return popup({ mensagem: escAc(erro.message) })
    }
    removerOverlay()
    titulo.textContent = 'Central de Acessos'
    desenharCentralAcessos()
}

function desenharCentralAcessos() {
    const abas = [['perfis', 'Cargos'], ['usuarios', 'Colaboradores'], ['historico', 'Histórico']]
    tela.innerHTML = `
        <section class="acesso ac-pagina">
            <div class="acesso-topo ac-topo">
                <h2>Central de Acessos</h2>
                <details class="ac-ajuda">
                    <summary>Como funciona</summary>
                    <p>Cada cargo tem as suas telas. No colaborador, o que for diferente do cargo dele fica como ajuste:
                        <span class="ac-tag ac-mais">+ a mais</span> <span class="ac-tag ac-menos">− a menos</span>.
                        Mudar um cargo muda todos os que o ocupam (os ajustes de cada um ficam).</p>
                    <p>O cargo de cada pessoa continua a ser definido no cadastro e no Organizador Hierárquico, e é ele (com a região) que decide que pessoas, cidades e registos cada um vê dentro das telas.</p>
                </details>
                <div class="ac-abas" role="group" aria-label="O que ver">${abas.map(([k, t]) =>
                    `<button type="button" class="${estadoAcessos.aba === k ? 'ativo' : ''}" onclick="trocarAbaAcessos('${k}')">${t}</button>`).join('')}</div>
            </div>
            <div class="ac-corpo" data-ac-corpo></div>
        </section>`
    desenharCorpoAcessos()
}

async function trocarAbaAcessos(aba) {
    if (!(await descartarAlteracaoAcessos())) return
    estadoAcessos.aba = aba
    estadoAcessos.selecionado = null
    estadoAcessos.busca = ''
    desenharCentralAcessos()
}

async function descartarAlteracaoAcessos() {
    if (!estadoAcessos.alterado) return true
    const ok = await confirmarAcessos('Descartar as marcações que mudou e não guardou?', 'Descartar')
    if (ok) estadoAcessos.alterado = false
    return ok
}

function desenharCorpoAcessos() {
    const corpo = document.querySelector('[data-ac-corpo]')
    if (!corpo) return
    if (estadoAcessos.aba === 'historico') return desenharHistoricoAcessos(corpo)
    corpo.innerHTML = `
        <div class="ac-lista">
            <input class="ac-input" placeholder="${estadoAcessos.aba === 'usuarios' ? 'Nome, utilizador ou cargo…' : 'Cargo…'}"
                value="${escAc(estadoAcessos.busca)}" oninput="estadoAcessos.busca = this.value; desenharListaAcessos()">
            <div class="ac-itens" data-ac-lista></div>
        </div>
        <div class="ac-editor" data-ac-editor>
            <div class="acesso-vazio">${estadoAcessos.aba === 'usuarios' ? 'Escolha um colaborador na lista.' : 'Escolha um cargo na lista.'}</div>
        </div>`
    desenharListaAcessos()
    if (estadoAcessos.selecionado != null) desenharEditorAcessos()
}

function desenharListaAcessos() {
    const alvo = document.querySelector('[data-ac-lista]')
    if (!alvo) return
    const busca = normalizarAc(estadoAcessos.busca)
    if (estadoAcessos.aba === 'usuarios') {
        const lista = estadoAcessos.usuarios.filter(u => !busca || [u.nome, u.usuario, nomeFuncaoAc(u.funcao)].some(c => normalizarAc(c).includes(busca)))
        alvo.innerHTML = agruparPorNivelAc(lista.slice(0, 300), u => tipoCargoAc(u.funcao), u => {
            const ajustes = (u.adicionados?.length || 0) + (u.removidos?.length || 0)
            return `
            <button type="button" class="ac-item ${estadoAcessos.selecionado === u.id ? 'ativo' : ''} ${u.bloqueado ? 'ac-desligado' : ''}"
                data-id="${escAc(u.id)}" onclick="abrirUsuarioAcessos(this.dataset.id)">
                <span class="ac-item-nome">${escAc(u.nome || u.usuario)}</span>
                <span class="ac-item-detalhe">
                    <span>${escAc(u.usuario)}</span>
                    <span class="ac-tag">${escAc(nomeFuncaoAc(u.funcao))}</span>
                    ${ajustes ? `<span class="ac-tag ac-ajuste" title="Ajustes em relação ao cargo">${ajustes} ajuste${ajustes > 1 ? 's' : ''}</span>` : ''}
                    ${u.bloqueado ? '<span class="ac-tag ac-menos">bloqueado</span>' : ''}
                </span>
            </button>`
        }) + (lista.length > 300 ? `<small class="ac-mais-itens">Mais ${lista.length - 300}: refine a pesquisa.</small>` : '')
            || '<div class="acesso-vazio">Ninguém encontrado.</div>'
        return
    }
    const lista = estadoAcessos.perfis.filter(p => !busca || normalizarAc(nomeFuncaoAc(p.funcao)).includes(busca))
    alvo.innerHTML = agruparPorNivelAc(lista, p => p.tipo, p => `
        <button type="button" class="ac-item ${estadoAcessos.selecionado === p.funcao ? 'ativo' : ''}" data-funcao="${escAc(p.funcao)}"
            onclick="abrirPerfilAcessos(this.dataset.funcao)">
            <span class="ac-item-nome">${escAc(nomeFuncaoAc(p.funcao))}</span>
            <span class="ac-item-detalhe">
                <span class="ac-tag">${p.usuarios ? `${p.usuarios} colaborador(es)` : 'ninguém ainda'}</span>
                <span class="ac-tag">${p.itens.length} tela(s)</span>
            </span>
        </button>`) || '<div class="acesso-vazio">Nenhum cargo.</div>'
}

const itensDoPerfilAcessos = funcao => new Set(estadoAcessos.perfis.find(p => p.funcao === funcao)?.itens || [])
const usuarioAbertoAc = () => estadoAcessos.usuarios.find(x => x.id === estadoAcessos.selecionado)

// Igual ao servidor: uma função só vale com a tela de cima.
function efetivarAcessos(conjunto) {
    const ok = new Set()
    for (const chave of conjunto) {
        const item = estadoAcessos.itens.get(chave)
        if (!item || item.tipo === 'modulo') continue
        let pai = item.pai, valido = true
        while (pai) {
            const p = estadoAcessos.itens.get(pai)
            if (p.tipo !== 'modulo' && !conjunto.has(pai)) { valido = false; break }
            pai = p.pai
        }
        if (valido) ok.add(chave)
    }
    return ok
}

function efetivoUsuarioAcessos(u) {
    const conjunto = itensDoPerfilAcessos(u.funcao)
    ;(u.adicionados || []).forEach(c => conjunto.add(c))
    ;(u.removidos || []).forEach(c => conjunto.delete(c))
    return efetivarAcessos(conjunto)
}

async function abrirUsuarioAcessos(id) {
    if (estadoAcessos.selecionado === id) return
    if (!(await descartarAlteracaoAcessos())) return
    const u = estadoAcessos.usuarios.find(x => x.id === id)
    if (!u) return
    estadoAcessos.selecionado = id
    estadoAcessos.marcados = efetivoUsuarioAcessos(u)
    estadoAcessos.alterado = false
    desenharListaAcessos()
    desenharEditorAcessos()
}

async function abrirPerfilAcessos(funcao) {
    if (estadoAcessos.selecionado === funcao) return
    if (!(await descartarAlteracaoAcessos())) return
    const p = estadoAcessos.perfis.find(x => x.funcao === funcao)
    if (!p) return
    estadoAcessos.selecionado = funcao
    estadoAcessos.marcados = new Set(p.itens)
    estadoAcessos.alterado = false
    desenharListaAcessos()
    desenharEditorAcessos()
}

function resumoUsuarioAcessos() {
    const u = usuarioAbertoAc()
    if (!u) return ''
    const base = itensDoPerfilAcessos(u.funcao)
    const mais = [...estadoAcessos.marcados].filter(c => !base.has(c)).length
    const menos = [...base].filter(c => !estadoAcessos.marcados.has(c)).length
    return mais || menos
        ? `Segue o cargo <b>${escAc(nomeFuncaoAc(u.funcao))}</b> com ajustes:${mais ? ` <span class="ac-tag ac-mais">+${mais} a mais</span>` : ''}${menos ? ` <span class="ac-tag ac-menos">−${menos} a menos</span>` : ''}
           <button type="button" class="ac-link" onclick="voltarAoPerfilAcessos()">Voltar ao cargo</button>`
        : `Igual ao cargo <b>${escAc(nomeFuncaoAc(u.funcao))}</b>, sem ajustes.`
}

function desenharEditorAcessos() {
    const alvo = document.querySelector('[data-ac-editor]')
    if (!alvo) return
    const ehUsuario = estadoAcessos.aba === 'usuarios'
    let cabecalho
    if (ehUsuario) {
        const u = usuarioAbertoAc()
        cabecalho = `
            <div class="ac-editor-topo">
                <div class="ac-editor-titulo">${escAc(u?.nome || u?.usuario)}</div>
                <small>${escAc(u?.usuario)} · ${escAc(nomeFuncaoAc(u?.funcao))}${u?.bloqueado ? ' · acesso bloqueado' : ''}</small>
            </div>
            <div class="ac-resumo">${resumoUsuarioAcessos()}</div>`
    } else {
        const p = estadoAcessos.perfis.find(x => x.funcao === estadoAcessos.selecionado)
        cabecalho = `
            <div class="ac-editor-topo">
                <div class="ac-editor-titulo">${escAc(nomeFuncaoAc(p?.funcao))}</div>
                <small>${p?.atualizado_por && p.atualizado_por !== 'padrão' ? `Alterado por ${escAc(p.atualizado_por)} em ${new Date(p.atualizado_em).toLocaleString('pt-PT')}` : 'Ainda com as marcações de origem (as do menu antigo).'}</small>
            </div>
            <div class="ac-resumo">${p?.usuarios ? `${p.usuarios} colaborador(es) com este cargo recebem a mudança ao guardar.` : 'Ninguém ocupa este cargo ainda: quem o receber no Organizador Hierárquico fica com estas telas.'}</div>`
    }
    alvo.innerHTML = `
        <div class="ac-editor-cabeca">
            ${cabecalho}
            <button type="button" class="ac-guardar" onclick="guardarEditorAcessos()">Guardar</button>
        </div>
        <div class="ac-arvore-topo">
            <input class="ac-input" placeholder="Procurar tela…" value="${escAc(estadoAcessos.buscaArvore)}"
                oninput="estadoAcessos.buscaArvore = this.value; desenharArvoreAcessos()">
            <button type="button" class="ac-link" onclick="expandirArvoreAcessos(true)">Abrir tudo</button>
            <button type="button" class="ac-link" onclick="expandirArvoreAcessos(false)">Fechar tudo</button>
            <button type="button" class="ac-link" onclick="marcarTudoAcessos(true)">Marcar tudo</button>
            <button type="button" class="ac-link" onclick="marcarTudoAcessos(false)">Desmarcar tudo</button>
        </div>
        <div class="ac-arvore" data-ac-arvore></div>`
    desenharArvoreAcessos()
}

function voltarAoPerfilAcessos() {
    estadoAcessos.marcados = itensDoPerfilAcessos(usuarioAbertoAc()?.funcao)
    estadoAcessos.alterado = true
    desenharEditorAcessos()
}

// ---------- árvore

const descendentesAcessos = chave => {
    const saida = []
    for (const f of estadoAcessos.itens.get(chave)?.filhos || []) saida.push(f, ...descendentesAcessos(f))
    return saida
}
const permissoesSobAcessos = chave => descendentesAcessos(chave).filter(c => estadoAcessos.itens.get(c).tipo !== 'modulo')

function situacaoNoAcessos(chave) {
    const item = estadoAcessos.itens.get(chave)
    const abaixo = permissoesSobAcessos(chave)
    if (item.tipo === 'modulo') {
        const n = abaixo.filter(c => estadoAcessos.marcados.has(c)).length
        return { marcado: n > 0 && n === abaixo.length, parcial: n > 0 && n < abaixo.length }
    }
    const marcado = estadoAcessos.marcados.has(chave)
    return { marcado, parcial: marcado && abaixo.some(c => !estadoAcessos.marcados.has(c)) }
}

function alternarAcesso(chave, marcar) {
    const item = estadoAcessos.itens.get(chave)
    const alvo = item.tipo === 'modulo' ? permissoesSobAcessos(chave) : [chave, ...permissoesSobAcessos(chave)]
    if (marcar) {
        alvo.forEach(c => estadoAcessos.marcados.add(c))
        // Marcar uma função marca a tela de cima (sem ela a função não vale).
        let pai = item.pai
        while (pai) {
            if (estadoAcessos.itens.get(pai).tipo !== 'modulo') estadoAcessos.marcados.add(pai)
            pai = estadoAcessos.itens.get(pai).pai
        }
    } else {
        alvo.forEach(c => estadoAcessos.marcados.delete(c))
    }
    estadoAcessos.alterado = true
    desenharArvoreAcessos()
    atualizarResumoAcessos()
}

function atualizarResumoAcessos() {
    if (estadoAcessos.aba !== 'usuarios') return
    const resumo = document.querySelector('[data-ac-editor] .ac-resumo')
    if (resumo) resumo.innerHTML = resumoUsuarioAcessos()
}

function expandirArvoreAcessos(abrir) {
    estadoAcessos.abertos = abrir ? new Set([...estadoAcessos.itens.values()].filter(i => i.filhos.length).map(i => i.chave)) : new Set()
    desenharArvoreAcessos()
}

function marcarTudoAcessos(marcar) {
    estadoAcessos.marcados = marcar ? new Set([...estadoAcessos.itens.values()].filter(i => i.tipo !== 'modulo').map(i => i.chave)) : new Set()
    estadoAcessos.alterado = true
    desenharArvoreAcessos()
    atualizarResumoAcessos()
}

function alternarAbertoAcessos(chave) {
    estadoAcessos.abertos.has(chave) ? estadoAcessos.abertos.delete(chave) : estadoAcessos.abertos.add(chave)
    desenharArvoreAcessos()
}

function desenharArvoreAcessos() {
    const alvo = document.querySelector('[data-ac-arvore]')
    if (!alvo) return
    const busca = normalizarAc(estadoAcessos.buscaArvore)
    const base = estadoAcessos.aba === 'usuarios' ? itensDoPerfilAcessos(usuarioAbertoAc()?.funcao) : null
    // Na pesquisa: mostra quem bate e o caminho até ele, tudo aberto.
    const visiveis = busca
        ? new Set([...estadoAcessos.itens.values()]
            .filter(i => normalizarAc(i.caminho.join(' ')).includes(busca))
            .flatMap(i => { const l = [i.chave]; let p = i.pai; while (p) { l.push(p); p = estadoAcessos.itens.get(p).pai } return [...l, ...descendentesAcessos(i.chave)] }))
        : null

    const no = (chave, nivel) => {
        if (visiveis && !visiveis.has(chave)) return ''
        const item = estadoAcessos.itens.get(chave)
        const { marcado, parcial } = situacaoNoAcessos(chave)
        const temFilhos = item.filhos.length > 0
        const aberto = busca || estadoAcessos.abertos.has(chave)
        let marca = ''
        if (base && item.tipo !== 'modulo') {
            if (marcado && !base.has(chave)) marca = '<span class="ac-tag ac-mais">+ a mais</span>'
            if (!marcado && base.has(chave)) marca = '<span class="ac-tag ac-menos">− a menos</span>'
        }
        const tipo = { modulo: 'Módulo', tela: 'Tela', funcao: 'Função' }[item.tipo]
        const id = `ac_${chave.replace(/[^a-z0-9]/gi, '_')}`
        return `
            <div class="ac-no ac-${item.tipo}" style="--nivel:${nivel}">
                <span class="ac-seta" onclick="alternarAbertoAcessos('${chave}')">${temFilhos ? (aberto ? '▾' : '▸') : ''}</span>
                <input type="checkbox" id="${id}" ${marcado ? 'checked' : ''} data-parcial="${parcial ? 1 : 0}"
                    onchange="alternarAcesso('${chave}', this.checked)">
                <label for="${id}">${escAc(item.nome)}</label>
                <span class="ac-tipo">${tipo}</span>
                ${marca}
                ${item.descricao ? `<small class="ac-descricao">${escAc(item.descricao)}</small>` : ''}
            </div>
            ${temFilhos && aberto ? item.filhos.map(f => no(f, nivel + 1)).join('') : ''}`
    }
    alvo.innerHTML = estadoAcessos.catalogo.map(m => no(m.chave, 0)).join('') || '<div class="acesso-vazio">Nada encontrado.</div>'
    alvo.querySelectorAll('input[data-parcial="1"]').forEach(c => { c.indeterminate = true })
}

// ---------- guardar

async function guardarEditorAcessos() {
    const itens = [...estadoAcessos.marcados]
    overlayAguarde()
    try {
        if (estadoAcessos.aba === 'usuarios') {
            const id = estadoAcessos.selecionado
            await apiAcessos('usuario/salvar', { colaborador: id, itens })
            const { usuarios } = await apiAcessos('usuarios')
            estadoAcessos.usuarios = usuarios.sort((a, b) => a.bloqueado - b.bloqueado || ordemAc(a.nome, b.nome))
            const u = usuarioAbertoAc()
            if (u) estadoAcessos.marcados = efetivoUsuarioAcessos(u)
        } else {
            const funcao = estadoAcessos.selecionado
            await apiAcessos('perfil/salvar', { funcao, itens })
            const { perfis } = await apiAcessos('catalogo')
            estadoAcessos.perfis = perfis.sort(ordemCargosAc)
            estadoAcessos.marcados = itensDoPerfilAcessos(funcao)
        }
        estadoAcessos.alterado = false
        removerOverlay()
        desenharListaAcessos()
        desenharEditorAcessos()
        popup({ mensagem: 'Acessos guardados. Quem estiver ligado recebe a mudança na hora.', tempo: 3, imagem: 'imagens/concluido.png' })
    } catch (erro) {
        removerOverlay()
        popup({ mensagem: escAc(erro.message) })
    }
}

// ---------- histórico

async function desenharHistoricoAcessos(corpo) {
    corpo.innerHTML = '<div class="acesso-vazio">A carregar…</div>'
    try {
        const { historico } = await apiAcessos('historico')
        const nome = c => estadoAcessos.itens.get(c)?.caminho.join(' › ') || c
        const diferenca = (antes, depois) => {
            const a = new Set([...(antes?.itens || []), ...(antes?.adicionados || [])])
            const d = new Set([...(depois?.itens || []), ...(depois?.adicionados || [])])
            const ra = new Set(antes?.removidos || []), rd = new Set(depois?.removidos || [])
            const linhas = []
            for (const c of d) if (!a.has(c)) linhas.push(`<span class="ac-tag ac-mais">+</span> ${escAc(nome(c))}`)
            for (const c of a) if (!d.has(c)) linhas.push(`<span class="ac-tag ac-menos">−</span> ${escAc(nome(c))}`)
            for (const c of rd) if (!ra.has(c)) linhas.push(`<span class="ac-tag ac-menos">tirado</span> ${escAc(nome(c))}`)
            for (const c of ra) if (!rd.has(c)) linhas.push(`<span class="ac-tag ac-mais">devolvido</span> ${escAc(nome(c))}`)
            return linhas.join('<br>') || 'Sem diferença nas marcações'
        }
        corpo.innerHTML = `
            <div class="ac-historico">
                ${historico.map(h => `
                    <div class="ac-hist-item">
                        <div><b>${escAc(h.alvo_tipo === 'perfil' ? `Cargo ${nomeFuncaoAc(h.alvo)}` : h.alvo_nome || h.alvo)}</b>
                            <small>por ${escAc(h.por)} em ${new Date(h.em).toLocaleString('pt-PT')}</small></div>
                        <div class="ac-hist-dif">${diferenca(h.antes, h.depois)}</div>
                    </div>`).join('') || '<div class="acesso-vazio">Ainda não há mudanças registadas.</div>'}
            </div>`
    } catch (erro) {
        corpo.innerHTML = `<div class="acesso-vazio">${escAc(erro.message)}</div>`
    }
}
