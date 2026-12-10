let objetivosDados = []
let objetivosConsulta = 0

// Revisão 26/11/2026: CEO, Diretor Programador e Diretor Operacional veem tudo e definem as metas;
// os coordenadores veem só os distritos da sua zona (o servidor filtra); encarregados e trabalhadores não acedem.
// A mesma regra está em SCRIPTS/delegacao-seguranca.js (objetivosGlobal / objetivosRegional).
const objetivosGestao = () => /^(CEO|Diretor Programador|Diretor Operativo|Diretor Operacional)$/i.test(String(acesso?.funcao || '').trim())
const podeVerObjetivos = () => objetivosGestao() || /^Coordenador/i.test(String(acesso?.funcao || '').trim())
const objetivoVazio = c => !objetivoNumero(c.objetivo_valor) && !objetivoNumero(c.objetivo_obras)

function objetivoNumero(valor) {
    const numero = Number(valor)
    return Number.isFinite(numero) ? numero : 0
}

function objetivoPercentual(realizado, meta) {
    return objetivoNumero(meta) > 0 ? objetivoNumero(realizado) / objetivoNumero(meta) * 100 : 0
}

function objetivoPorcentagem(valor) {
    return `${objetivoNumero(valor).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
}

function objetivoTempo(valor) {
    return valor === null || valor === undefined || !Number.isFinite(Number(valor))
        ? '<span title="O servidor ainda não informou o cálculo por período">—</span>'
        : objetivoPorcentagem(valor)
}

async function telaObjetivos() {
    // Com a Central de Acessos manda a chave objetivos.ver (js/acessos.js); sem ela, a regra antiga.
    if (centralAcessosAtiva() ? !pode('objetivos.ver') : !podeVerObjetivos()) return popup({ mensagem: 'Os objetivos só estão disponíveis para a administração, diretores e coordenadores.' })
    const consulta = ++objetivosConsulta
    titulo.textContent = 'Objetivos'
    const tabela = await modTab({ base: 'vw_objetivos', pag: 'objetivosDistritos', body: 'objetivosDistritos',
        criarLinha: 'criarLinhaObjetivosDistrito', detalhes: true, ocultarPesquisa: true, atualizacaoManual: true,
        colunas: { 'Distrito': {}, 'Objetivo': {}, 'Realizado': {}, '% Realizado': {},
            'Objetivo obras': {}, 'Realizado obras': {}, '% Realizado obras': {}, '% Por realizar vs tempo': {} } })
    tela.innerHTML = `<section class="objetivos-painel">
        <header class="objetivos-controles"><div><h2>Objetivos por distrito</h2><p>${objetivosGestao() ? 'Metas e resultados de cada cidade.' : 'Metas e resultados das cidades da sua zona.'} <span class="objetivos-sem-meta"></span></p></div>
        <label>Distrito<select class="objetivos-filtro"><option value="">Todos os distritos</option></select></label>
        <label class="objetivos-so-vazios"><input type="checkbox" class="objetivos-filtro-vazios"> Só sem objetivo</label>
        ${objetivosGestao() ? '<button type="button" class="objetivos-importar" onclick="importarObjetivos()">Importar folha de objetivos</button>' : ''}
        </header>
        <div class="objetivos-grupos" aria-live="polite">${tabela}</div></section>`
    const painel = tela.querySelector('.objetivos-painel')
    painel.querySelector('.objetivos-filtro').addEventListener('change', () => renderObjetivos(painel))
    painel.querySelector('.objetivos-filtro-vazios').addEventListener('change', () => renderObjetivos(painel))
    painel.addEventListener('click', event => {
        const botao = event.target.closest('[data-objetivo]')
        if (!botao || !objetivosGestao()) return
        const cidade = objetivosDados.find(c => String(c.id) === botao.dataset.cidade)
        if (cidade) gerenciarObjetivo(objetivoNumero(cidade[`objetivo_${botao.dataset.objetivo}`]), cidade.nome, cidade.id, botao.dataset.objetivo)
    })
    try {
        const cidades = new Map()
        let pagina = 1, paginas = 1
        do {
            const resposta = await pesquisarDB({ base: 'vw_objetivos', limite: 100, pagina,
                ordenar: { path: 'distrito', direcao: 'asc' } })
            if (!resposta || !Array.isArray(resposta.resultados)) throw new Error('Resposta inválida de objetivos.')
            if (consulta !== objetivosConsulta || !painel.isConnected) return
            for (const cidade of resposta.resultados) cidades.set(cidade.id, cidade)
            paginas = resposta.paginas || 1
            pagina++
        } while (pagina <= paginas)
        objetivosDados = [...cidades.values()]
        const distritos = [...new Set(objetivosDados.map(c => c.distrito || 'Sem distrito'))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
        painel.querySelector('.objetivos-filtro').innerHTML += distritos.map(d => `<option value="${escaparAtributo(d)}">${escaparAtributo(d)}</option>`).join('')
        await renderObjetivos(painel)
    } catch (erro) {
        if (consulta === objetivosConsulta && painel.isConnected)
            painel.querySelector('.objetivos-grupos').textContent = 'Não foi possível carregar os objetivos. Abra novamente este ecrã para tentar.'
        console.error(erro)
    }
}

async function renderObjetivos(painel) {
    const filtro = painel.querySelector('.objetivos-filtro').value
    const soVazios = painel.querySelector('.objetivos-filtro-vazios')?.checked
    const grupos = new Map()
    const semMeta = objetivosDados.filter(objetivoVazio)
    const distritosSemMeta = new Set(objetivosDados.map(c => c.distrito || 'Sem distrito'))
    for (const c of objetivosDados) if (!objetivoVazio(c)) distritosSemMeta.delete(c.distrito || 'Sem distrito')
    const aviso = painel.querySelector('.objetivos-sem-meta')
    if (aviso) aviso.textContent = semMeta.length
        ? `${semMeta.length} de ${objetivosDados.length} cidades e ${distritosSemMeta.size} distritos ainda sem objetivo.` : ''
    for (const cidade of objetivosDados) {
        const distrito = cidade.distrito || 'Sem distrito'
        if (filtro && distrito !== filtro) continue
        if (soVazios && !objetivoVazio(cidade)) continue
        if (!grupos.has(distrito)) grupos.set(distrito, [])
        grupos.get(distrito).push(cidade)
    }
    const cabecalho = local => `<th>${local}</th><th>Objetivo</th><th>Realizado</th><th>% Realizado</th><th>Objetivo obras</th><th>Realizado obras</th><th>% Realizado obras</th><th>% Por realizar vs tempo</th>`
    const corpo = painel.querySelector('#objetivosDistritos')
    const estadoDetalhes = new Map([...corpo.children].filter(linha => linha.detalhesTabela)
        .map(linha => [linha.dataset.id, !linha.detalhesTabela.hidden]))
    const recortes = [...painel.querySelectorAll('.objetivos-recorte')].map(el => el.scrollLeft)
    const rolagem = [...new Set([tela, ...painel.querySelectorAll('.div-tabela')])]
        .map(el => ({ el, top: el.scrollTop, left: el.scrollLeft }))
    const fragmento = document.createDocumentFragment()
    for (const [distrito, cidades] of [...grupos].sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))) {
        const linha = await criarElementoLinha({ id: distrito, distrito, cidades }, 'criarLinhaObjetivosDistrito', 'vw_objetivos', 0, true, estadoDetalhes)
        adicionarLinhaTabela(fragmento, linha)
    }
    corpo.replaceChildren(fragmento)
    if (!grupos.size) corpo.innerHTML = '<tr><td colspan="9">Nenhum objetivo encontrado.</td></tr>'
    atualizarBotaoTodosDetalhes(corpo)
    painel.querySelectorAll('.objetivos-recorte').forEach((el, i) => { el.scrollLeft = recortes[i] || 0 })
    for (const { el, top, left } of rolagem) { el.scrollTop = top; el.scrollLeft = left }
}

async function atualizarDadosObjetivos() {
    const painel = tela.querySelector('.objetivos-painel')
    if (!painel) return
    const consulta = objetivosConsulta
    const cidades = new Map()
    let pagina = 1, paginas = 1
    do {
        const resposta = await pesquisarDB({ base: 'vw_objetivos', limite: 100, pagina,
            ordenar: { path: 'distrito', direcao: 'asc' } })
        if (!resposta || !Array.isArray(resposta.resultados)) throw new Error('A meta foi guardada, mas não foi possível atualizar os dados.')
        if (consulta !== objetivosConsulta || !painel.isConnected) return
        for (const cidade of resposta.resultados) cidades.set(cidade.id, cidade)
        paginas = resposta.paginas || 1
        pagina++
    } while (pagina <= paginas)
    objetivosDados = [...cidades.values()]
    await renderObjetivos(painel)
}

function criarLinhaObjetivosDistrito({ distrito, cidades }) {
        cidades.sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'))
        const dados = cidades[0]
        const soma = chave => cidades.reduce((total, c) => total + objetivoNumero(c[chave]), 0)
        const meta = dados.total_objetivo_valor ?? soma('objetivo_valor')
        const obras = dados.total_objetivo_obras ?? soma('objetivo_obras')
        const realizado = dados.realizado_geral_valor_distrito ?? soma('realizado_geral_valor_cidade')
        const realizadas = dados.realizado_geral_obras_distrito ?? soma('realizado_geral_obras_cidade')
        const vazias = cidades.filter(objetivoVazio).length
        const totais = [escaparAtributo(distrito) + (vazias ? ` <small class="objetivo-alerta" title="Cidades sem objetivo">${vazias} sem objetivo</small>` : ''), dinheiro(meta), dinheiro(realizado), objetivoPorcentagem(objetivoPercentual(realizado, meta)), objetivoNumero(obras), objetivoNumero(realizadas), objetivoPorcentagem(objetivoPercentual(realizadas, obras)), objetivoTempo(dados.por_realizar_vs_tempo_distrito)]
    return {
        linha: `<tr>${totais.map((v, i) => `<td class="objetivo-total ${i === 0 ? 'objetivo-distrito-nome' : ''}">${v}</td>`).join('')}</tr>`,
        detalhes: `<section class="objetivos-distrito"><h3>Cidades de ${escaparAtributo(distrito)} <small>${cidades.length} cidades${vazias ? ` · ${vazias} sem objetivo` : ''}</small></h3>
        <div class="objetivos-recorte"><table class="tabela objetivos-tabela"><thead><tr><th>Cidade</th><th>Objetivo</th><th>Realizado</th><th>% Realizado</th><th>Objetivo obras</th><th>Realizado obras</th><th>% Realizado obras</th><th>% Por realizar vs tempo</th></tr></thead>
        <tbody>${cidades.map(c => `<tr class="${objetivoVazio(c) ? 'objetivo-sem-meta' : ''}">
                <td class="objetivo-cidade">${escaparAtributo(c.nome || '')}${objetivoVazio(c) ? ' <small class="objetivo-alerta">sem objetivo</small>' : ''}</td>
                <td>${botaoObjetivo(c, 'valor', dinheiro(c.objetivo_valor || 0))}</td>
                <td>${dinheiro(c.realizado_geral_valor_cidade || 0)}</td>
                <td>${objetivoPorcentagem(objetivoPercentual(c.realizado_geral_valor_cidade, c.objetivo_valor))}</td>
                <td>${botaoObjetivo(c, 'obras', objetivoNumero(c.objetivo_obras))}</td>
                <td>${objetivoNumero(c.realizado_geral_obras_cidade)}</td>
                <td>${objetivoPorcentagem(objetivoPercentual(c.realizado_geral_obras_cidade, c.objetivo_obras))}</td>
                <td>${objetivoTempo(c.por_realizar_vs_tempo_cidade)}</td></tr>`).join(' ')}</tbody></table></div></section>`
    }
}

function botaoObjetivo(cidade, tipo, valor) {
    if (!objetivosGestao()) return valor
    return `<button type="button" class="objetivo-editar" data-cidade="${escaparAtributo(cidade.id)}" data-objetivo="${tipo}" title="Editar meta de ${escaparAtributo(cidade.nome || '')}">${valor}</button>`
}

function gerenciarObjetivo(valorAtual = 0, cidade, id, objetivo) {

    const titulo = objetivo == 'valor'
        ? 'Deseja alterar o valor objetivo?'
        : 'Deseja alterar a quantidade de obras?'

    popup({
        imagem: 'imagens/objetivo.png',
        mensagem: `
            <div style="${vertical}; text-align: left; gap: 5px;">
                <span>[<b>${escaparAtributo(cidade)}</b>] <br>${titulo}</span>
                <div style="${horizontal}; gap: 5px;">
                    ${objetivo == 'valor' ? '<span>€</span>' : ''}
                    <input id="objetivo" type="number" min="0" step="${objetivo === 'obras' ? '1' : '0.01'}" value="${valorAtual}">
                </div>
            </div>
        `,
        botoes: [
            {
                texto: 'Guardar',
                funcao: `alterarObjetivo(${escaparAtributo(JSON.stringify(id))}, '${objetivo}')`,
                img: 'concluido'
            }
        ]
    })


}


async function alterarObjetivo(id, objetivo) {


    overlayAguarde()

    const valorObjetivo = Number(document.getElementById('objetivo')?.value || 0)
    if (!Number.isFinite(valorObjetivo) || valorObjetivo < 0 || (objetivo === 'obras' && !Number.isInteger(valorObjetivo))) {
        removerOverlay()
        return popup({ mensagem: 'Informe uma meta válida, positiva ou zero. A quantidade de obras deve ser inteira.' })
    }

    try {
        await enviar(`cidades/${id}/objetivo_${objetivo}`, valorObjetivo)
        removerTodosPopups()
        await atualizarDadosObjetivos()
    } catch (erro) {
        popup({ mensagem: escaparAtributo(erro.message || 'Não foi possível guardar a meta.') })
    } finally { removerOverlay() }


}

// ---------------------------------------------------------------------------------------------
// Importação da folha de objetivos (Excel .xlsx ou CSV) — revisão 26/11/2026: há distritos e
// cidades sem os objetivos da folha. Colunas reconhecidas pelo cabeçalho: Distrito, Cidade (ou
// Concelho/Município), Objetivo/Meta/Valor (€) e Objetivo obras. Mostra as diferenças antes de guardar.
// ---------------------------------------------------------------------------------------------
let objetivosImportacao = []

const textoNormalizado = t => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

function numeroFolha(valor) {
    if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null
    let t = String(valor ?? '').replace(/[€\s ]/g, '')
    if (!t || t === '-') return null
    // 1.650.000,00 (pt) · 1,650,000.00 (en) · 1650000
    if (/,\d{1,2}$/.test(t) || /^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.')
    else t = t.replace(/,/g, '')
    const n = Number(t)
    return Number.isFinite(n) ? n : null
}

function linhasCSV(texto) {
    const primeira = texto.split(/\r?\n/)[0] || ''
    const sep = (primeira.match(/;/g) || []).length >= (primeira.match(/,/g) || []).length ? ';' : ','
    const linhas = [[]]
    let campo = '', aspas = false
    for (let i = 0; i < texto.length; i++) {
        const ch = texto[i]
        if (aspas) {
            if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++ }
            else if (ch === '"') aspas = false
            else campo += ch
        } else if (ch === '"') aspas = true
        else if (ch === sep) { linhas.at(-1).push(campo); campo = '' }
        else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && texto[i + 1] === '\n') i++
            linhas.at(-1).push(campo); campo = ''; linhas.push([])
        } else campo += ch
    }
    linhas.at(-1).push(campo)
    return linhas
}

async function linhasXLSX(ficheiro) {
    if (typeof JSZip === 'undefined') throw new Error('Não foi possível ler ficheiros Excel neste aparelho. Exporte a folha como CSV.')
    const zip = await JSZip.loadAsync(ficheiro)
    const xml = async caminho => zip.file(caminho) ? new DOMParser().parseFromString(await zip.file(caminho).async('string'), 'application/xml') : null
    const partilhadas = [...((await xml('xl/sharedStrings.xml'))?.getElementsByTagName('si') || [])]
        .map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join(''))
    // Primeira folha do livro (pela ordem do workbook).
    const livro = await xml('xl/workbook.xml')
    const relacoes = await xml('xl/_rels/workbook.xml.rels')
    const rid = livro?.getElementsByTagName('sheet')[0]?.getAttribute('r:id')
    const alvo = [...(relacoes?.getElementsByTagName('Relationship') || [])].find(r => r.getAttribute('Id') === rid)?.getAttribute('Target')
    const caminho = alvo ? 'xl/' + alvo.replace(/^\/?xl\//, '').replace(/^\//, '') : 'xl/worksheets/sheet1.xml'
    const folha = await xml(caminho) || await xml('xl/worksheets/sheet1.xml')
    if (!folha) throw new Error('A folha do Excel está vazia ou num formato não suportado.')
    const coluna = ref => [...ref.replace(/\d+/g, '')].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1
    return [...folha.getElementsByTagName('row')].map(row => {
        const linha = []
        for (const c of row.getElementsByTagName('c')) {
            const tipo = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent
            linha[coluna(c.getAttribute('r') || 'A')] = tipo === 's' ? partilhadas[Number(v)]
                : tipo === 'inlineStr' ? [...c.getElementsByTagName('t')].map(t => t.textContent).join('')
                : tipo === 'str' || tipo === 'b' ? v : v != null && v !== '' ? Number(v) : ''
        }
        return Array.from(linha, x => x ?? '')
    })
}

function importarObjetivos() {
    if (!objetivosGestao()) return popup({ mensagem: 'Só o CEO e os diretores podem importar objetivos.' })
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    input.onchange = () => input.files[0] && prepararImportacaoObjetivos(input.files[0])
    input.click()
}

async function prepararImportacaoObjetivos(ficheiro) {
    overlayAguarde()
    try {
        const linhas = /\.csv$/i.test(ficheiro.name) || ficheiro.type === 'text/csv'
            ? linhasCSV(await ficheiro.text()) : await linhasXLSX(ficheiro)
        const iCab = linhas.findIndex(l => l.some(c => /distrito/.test(textoNormalizado(c))) && l.some(c => /cidade|concelho|municipio|localidade/.test(textoNormalizado(c))))
        if (iCab < 0) throw new Error('Não encontrei o cabeçalho: a folha precisa de colunas "Distrito" e "Cidade" (ou "Concelho").')
        const cab = linhas[iCab].map(textoNormalizado)
        const cDistrito = cab.findIndex(c => /distrito/.test(c))
        const cCidade = cab.findIndex(c => /cidade|concelho|municipio|localidade/.test(c))
        // Folhas com o total do distrito à esquerda e as cidades à direita: usa as colunas depois da cidade.
        const col = teste => { const i = cab.findIndex((c, j) => j > cCidade && teste(c)); return i >= 0 ? i : cab.findIndex(teste) }
        const cObras = col(c => /obra/.test(c) && !/realizad|%/.test(c))
        const cValor = col(c => /objetivo|objectivo|meta|valor|fatura|€/.test(c) && !/obra|realizad|%/.test(c))
        const cabecalho = linha => textoNormalizado(linha[cCidade]) === cab[cCidade]
        if (cValor < 0 && cObras < 0) throw new Error('Não encontrei as colunas do objetivo (valor em € e/ou número de obras).')

        const porChave = new Map(), porNome = new Map()
        for (const c of objetivosDados) {
            porChave.set(textoNormalizado(c.distrito) + '|' + textoNormalizado(c.nome), c)
            const n = textoNormalizado(c.nome)
            porNome.set(n, porNome.has(n) ? null : c)
        }
        const alteracoes = [], semCidade = []
        let distritoAtual = ''
        for (const linha of linhas.slice(iCab + 1)) {
            if (!linha.some(c => String(c).trim()) || cabecalho(linha)) continue
            if (String(linha[cDistrito] ?? '').trim()) distritoAtual = String(linha[cDistrito]).replace(/s+/g, ' ').trim()
            const nome = String(linha[cCidade] ?? '').trim()
            if (!nome || /^total/i.test(nome)) continue
            const cidade = porChave.get(textoNormalizado(distritoAtual) + '|' + textoNormalizado(nome)) || porNome.get(textoNormalizado(nome))
            if (!cidade) { semCidade.push(`${nome}${distritoAtual ? ` (${distritoAtual})` : ''}`); continue }
            const valor = cValor >= 0 ? numeroFolha(linha[cValor]) : null
            const obras = cObras >= 0 ? numeroFolha(linha[cObras]) : null
            const mudar = {}
            if (valor != null && valor >= 0 && valor !== objetivoNumero(cidade.objetivo_valor)) mudar.valor = Math.round(valor * 100) / 100
            if (obras != null && obras >= 0 && Math.round(obras) !== objetivoNumero(cidade.objetivo_obras)) mudar.obras = Math.round(obras)
            if (Object.keys(mudar).length) alteracoes.push({ cidade, ...mudar })
        }
        objetivosImportacao = alteracoes
        const linhasTabela = alteracoes.map(a => `<tr><td>${escaparAtributo(a.cidade.distrito || '')}</td><td>${escaparAtributo(a.cidade.nome || '')}</td>
            <td>${dinheiro(a.cidade.objetivo_valor || 0)}</td><td>${a.valor != null ? `<b>${dinheiro(a.valor)}</b>` : '—'}</td>
            <td>${objetivoNumero(a.cidade.objetivo_obras)}</td><td>${a.obras != null ? `<b>${a.obras}</b>` : '—'}</td></tr>`).join('')
        popup({
            titulo: 'Importar objetivos',
            elemento: `<div class="objetivos-importacao">
                <p><b>${alteracoes.length}</b> cidades com objetivos novos ou diferentes${semCidade.length ? ` · <b>${semCidade.length}</b> linhas sem cidade correspondente no sistema` : ''}.</p>
                ${alteracoes.length ? `<div class="objetivos-importacao-tabela"><table class="tabela"><thead><tr><th>Distrito</th><th>Cidade</th><th>Objetivo atual</th><th>Novo</th><th>Obras atuais</th><th>Novo</th></tr></thead><tbody>${linhasTabela}</tbody></table></div>` : '<p>Os objetivos do sistema já correspondem à folha.</p>'}
                ${semCidade.length ? `<details><summary>Linhas não reconhecidas</summary><p>${semCidade.map(escaparAtributo).join(', ')}</p></details>` : ''}
            </div>`,
            botoes: alteracoes.length ? [{ texto: 'Guardar objetivos', img: 'concluido', funcao: 'aplicarImportacaoObjetivos()' }] : []
        })
    } catch (erro) {
        console.error(erro)
        popup({ mensagem: escaparAtributo(erro.message || 'Não foi possível ler a folha.') })
    } finally { removerOverlay() }
}

async function aplicarImportacaoObjetivos() {
    const lista = objetivosImportacao
    if (!lista.length) return
    overlayAguarde()
    let falhas = 0
    try {
        const tarefas = lista.flatMap(a => [
            a.valor != null && (() => enviar(`cidades/${a.cidade.id}/objetivo_valor`, a.valor)),
            a.obras != null && (() => enviar(`cidades/${a.cidade.id}/objetivo_obras`, a.obras))
        ].filter(Boolean))
        // Poucas gravações em paralelo para não sobrecarregar o servidor.
        for (let i = 0; i < tarefas.length; i += 4) {
            const r = await Promise.all(tarefas.slice(i, i + 4).map(t => t()))
            falhas += r.filter(x => !x || x.success === false).length
        }
        objetivosImportacao = []
        removerTodosPopups()
        await atualizarDadosObjetivos()
        popup({ imagem: falhas ? null : 'imagens/concluido.png',
            mensagem: falhas ? `Objetivos importados, mas ${falhas} gravações falharam. Repita a importação para as completar.` : `Objetivos de ${lista.length} cidades guardados.` })
    } finally { removerOverlay() }
}
