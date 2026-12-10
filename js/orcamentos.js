const dt = data => {
    if (!data) return '-'

    const [ano, mes, dia] = data.split('-')

    return `${dia}/${mes}/${ano}`
}

const tiposDocs = [
    'em_analise',
    'orcamento_enviado',
    'orcamento_aceite',
    'orcamento_adjudicado',
    'orcamento_recusado'
]

const statusOrcamento = {
    '': '',
    'Em Análise': 'em_analise',
    // Automático (revisão 06/12/2026): ao marcar uma versão como enviada; volta a Em Análise ao criar uma versão nova.
    'Orçamento Enviado': 'orcamento_enviado',
    'Orçamento Aceite': 'orcamento_aceite',
    'Orçamento Adjudicado': 'orcamento_adjudicado',
    'Orçamento Recusado': 'orcamento_recusado'
}

async function orcamentos() {
    try {
        overlayAguarde()

        document.querySelector('[name="titulo"]').textContent = 'Orçamentos'

        const tabela = await modTab({
            base: 'vw_dados_orcamentos',
            pag: 'orcamentos',
            detalhes: true,
            filtros: {},
            body: 'bodyOrcamentos',
            criarLinha: 'criarLinhaOrcamento',
            colunas: {
                'Ambientes': {},
                'Orcamento': {},
                'Status': { chave: 'status', tipoPesquisa: 'select' },
                'Número': { chave: 'contrato' },
                'Cliente': { chave: 'nome_cliente' },
                'Distrito': { chave: 'distrito' },
                'Cidade': { chave: 'cidade' },
                'Data de Contato': { chave: 'data_contato', tipoPesquisa: 'data' },
                'Data de Visita': { chave: 'data_visita', tipoPesquisa: 'data' }
            }
        })

        tela.innerHTML = tabela

        await paginacao()

        removerOverlay()
    } catch (err) {
        console.log(err)
        popup({ mensagem: 'Falha ao abrir o ecrã de Orçamentos: Fale com o suporte.' })
    }
}

async function criarLinhaOrcamento(orcamento) {
    const {
        contrato,
        id: idOrcamento,
        status,
        data_contato,
        data_visita,
        nome_cliente,
        cidade,
        distrito,
        documentos,
        em_obra,
        finalizado = 'N'
    } = orcamento || {}
    // Em obra: o orçamento já avançou; o status fica bloqueado na própria lista.
    const emObra = em_obra === true || em_obra === 'true'

    const info = infoDocumentosOrcamento(orcamento)
    // Documentos de cada estado: cartões de anexo (como no GCS), vários por estado, com envio e remoção.
    const tdsAnexos = tiposDocs
        .map(doc => {
            const idInput = `${doc}_${idOrcamento}`
            const cartoes = anexosDocumentoOrcamento(documentos, doc)
                .map(([idAnexo, anexo]) => criarAnexoVisual({ nome: anexo.nome || anexo.link, link: anexo.link,
                    funcao: `removerDocumentoOrcamento('${doc}', '${idOrcamento}', '${escaparAtributo(idAnexo)}')` }))
                .join('')
            return `
                <td>
                    <div class="orcamento-doc-celula">
                        ${info[doc] || ''}
                        ${cartoes ? `<div class="orcamento-doc-anexos">${cartoes}</div>` : ''}
                        <input id="${idInput}" type="file" multiple style="display:none"
                            onchange="importarDocumentoOrcamento('${doc}', '${idOrcamento}')">
                        <label for="${idInput}" class="orcamento-doc-enviar" title="Anexar documento">
                            <img src="imagens/upload.svg" alt="">Anexar
                        </label>
                    </div>
                </td>
            `
        })
        .join('')

    const tds = `

        <td>
            <img src="imagens/ambientes.svg" class="icone-tabela" alt="Ambientes e zonas" title="Ambientes e zonas" onclick="abrirEdicaoOrcamento('${idOrcamento}', 'execucoes')">
        </td>

        <td>
            <img src="imagens/orcamento.svg" class="icone-tabela" alt="Ver orçamento" title="Ver orçamento" onclick="orcamentoFinal('${idOrcamento}')">
        </td>
        <td>
            <select
                class="orcamento-status ${statusOrcamento?.[status] || ''}"
                data-orcamento="${idOrcamento}" data-status="${escaparAtributo(status || '')}" data-finalizado="${finalizado}"
                ${emObra ? 'disabled title="Em obra: o status já não pode ser alterado."' : ''}
                onchange="alterarStatusOrcamento('${idOrcamento}', this.value, this.dataset.finalizado, this)">

                ${Object.keys(statusOrcamento)
            .map(s => `<option ${s == status ? 'selected' : ''}>${s}</option>`)
            .join('')}
            </select>
        </td>

        <td>
            <span class="tag-orcamento">${contrato}</span>
        </td>

        <td>${nome_cliente || ''}</td>
        <td>${distrito || ''}</td>
        <td>${cidade || ''}</td>
        <td>${dt(data_contato)}</td>
        <td>${dt(data_visita)}</td>



    `

    return {
        linha: `<tr>${tds}</tr>`,
        detalhes: `<section class="orcamento-documentos-detalhes">
            <h3>Documentos do orçamento</h3>
            <div class="orcamento-documentos-recorte"><table class="tabela">
                <thead><tr>
                    <th><span class="em_analise">Em Análise</span></th>
                    <th><span class="orcamento_enviado">Orçamento Enviado</span></th>
                    <th><span class="orcamento_aceite">Orçamento Aceite</span></th>
                    <th><span class="orcamento_adjudicado">Orçamento Adjudicado</span></th>
                    <th><span class="orcamento_recusado">Orçamento Recusado</span></th>
                </tr></thead>
                <tbody><tr>${tdsAnexos}</tr></tbody>
            </table></div>
        </section>`
    }
}

// documentos[estado]: antes um só anexo ({ link, nome }); agora um mapa { idAnexo: anexo }. Os dois formatos são lidos.
function anexosDocumentoOrcamento(documentos, doc) {
    const valor = jsonOrcamento(documentos)?.[doc]
    if (!valor || typeof valor !== 'object') return []
    if (valor.link) return [['anexo', valor]]
    return Object.entries(valor).filter(([, anexo]) => anexo?.link)
}

async function importarDocumentoOrcamento(doc, idOrcamento) {
    const input = document.getElementById(`${doc}_${idOrcamento}`)
    if (!input?.files?.length) return
    overlayAguarde()
    try {
        const enviados = await importarAnexos({ input })
        input.value = ''
        if (!enviados?.length || enviados.some(a => !a?.link))
            return popup({ mensagem: 'Falha no envio do documento: tente novamente.' })
        const orcamento = await recuperarDado('dados_orcamentos', idOrcamento)
        const mapa = Object.fromEntries(anexosDocumentoOrcamento(orcamento?.documentos, doc))
        for (const anexo of enviados) mapa[crypto.randomUUID()] = { ...anexo, data: Date.now(), usuario: acesso?.usuario }
        const resposta = await enviar(`dados_orcamentos/${idOrcamento}/documentos/${doc}`, mapa)
        if (!resposta || resposta.success === false) return
        await paginacao()
    } catch (err) {
        console.error(err)
        popup({ mensagem: 'Falha ao processar o anexo, tente novamente.' })
    } finally { removerOverlay() }
}

function removerDocumentoOrcamento(doc, idOrcamento, idAnexo) {
    popup({
        mensagem: 'Tem a certeza de que deseja remover este documento?',
        botoes: [{ texto: 'Remover', img: 'concluido', funcao: `confirmarRemoverDocumentoOrcamento('${doc}', '${idOrcamento}', '${escaparAtributo(idAnexo)}', this)` }]
    })
}

async function confirmarRemoverDocumentoOrcamento(doc, idOrcamento, idAnexo, botao) {
    overlayAguarde()
    try {
        const orcamento = await recuperarDado('dados_orcamentos', idOrcamento)
        const mapa = Object.fromEntries(anexosDocumentoOrcamento(orcamento?.documentos, doc).filter(([id]) => id !== idAnexo))
        const resposta = await enviar(`dados_orcamentos/${idOrcamento}/documentos/${doc}`, mapa)
        if (!resposta || resposta.success === false) return
        const janela = botao?.closest('.popup')
        if (janela) removerPopup(janela.id)
        await paginacao()
    } catch (err) {
        console.error(err)
        popup({ mensagem: 'Não foi possível remover o documento.' })
    } finally { removerOverlay() }
}

// O status só muda no ecrã depois de o servidor confirmar. Aceite/Adjudicado pedem a versão; Recusado pede o motivo.
async function alterarStatusOrcamento(idOrcamento, status, statusAtualFinalizado, select = null) {
    const anterior = select?.dataset.status || ''
    if (select) {
        select.value = anterior
        select.className = `orcamento-status ${statusOrcamento[anterior] || ''}`
    }
    if (['Orçamento Aceite', 'Orçamento Adjudicado', 'Orçamento Recusado'].includes(status))
        return popupStatusOrcamento(idOrcamento, status)
    // Enviado escolhido à mão: se a versão em edição ainda é rascunho, pede para a marcar como enviada.
    if (status === 'Orçamento Enviado') return fixarVersaoOrcamento(idOrcamento, true)
    return guardarStatusOrcamento(idOrcamento, { status })
}
async function formularioOrcamento(idOrcamento) {
    try {
        overlayAguarde()

        const orcamento =
            await recuperarDado('dados_orcamentos', idOrcamento) || {}

        const cliente = orcamento?.snapshots?.cliente || 'Selecione'
        const ambientesSelecionados = new Set([
            ...Object.values(orcamento?.campos || {}).map(campo => String(campo.id_ambiente)),
            ...idsAmbientesOrcamento(orcamento)
        ])

        const botoes = [
            {
                texto: 'Guardar',
                img: 'concluido',
                funcao: idOrcamento
                    ? `salvarOrcamento('${idOrcamento}')`
                    : 'salvarOrcamento()'
            }
        ]

        if (idOrcamento) {
            botoes.push({
                texto: 'Eliminar',
                img: 'cancel',
                funcao: `confirmarExcluirOrcamento('${idOrcamento}')`
            })
        }

        controlesCxOpcoes.cliente = {
            retornar: ['nome'],
            base: 'dados_clientes',
            colunas: {
                'Nome': { chave: 'nome' },
                'Morada Fiscal': { chave: 'morada_fiscal' },
                'Distrito': { chave: 'snapshots.cidade.distrito' },
                'Zona': { chave: 'snapshots.cidade.zona' },
                'Cidade': { chave: 'snapshots.cidade.nome' }
            }
        }

        const linhas = [
            {
                texto: 'Cliente',
                elemento: `
                    <span
                        ${orcamento?.cliente ? `id="${orcamento.cliente}"` : ''}
                        name="cliente"
                        class="opcoes"
                        onclick="cxOpcoes('cliente')">

                        ${cliente}
                    </span>
                `
            },
            {
                texto: 'Data de contacto',
                elemento: `
                    <input
                        value="${orcamento?.data_contato || ''}"
                        name="data_contato"
                        type="date">
                `
            },
            {
                texto: 'Data de visita',
                elemento: `
                    <input
                        value="${orcamento?.data_visita || ''}"
                        name="data_visita"
                        type="date">
                `
            },
            {
                elemento: '<h2>Ambientes</h2>'
            }
        ]

        const { resultados } = await pesquisarDB({
            base: 'zonas',
            limite: 999
        })

        const porZonas = {}

        for (const item of resultados) {

            porZonas[item.zona] ??= []

            porZonas[item.zona].push(`
                    <option
                        value="${item.id}"
                        data-ambiente="${item.ambiente}"
                        data-zona="${item.zona}"
                        ${ambientesSelecionados.has(String(item.id))
                    ? 'selected'
                    : ''}>
                        ${item.ambiente}
                    </option>
                `)

        }

        Object.entries(porZonas)
            .sort(([a], [b]) => a.localeCompare(b))
            .forEach(([zona, opcoes]) => {
                linhas.push({
                    texto: zona,
                    elemento: `
                        <select name="ambientes">
                            <option value="">Selecione</option>
                            ${opcoes}
                        </select>
                    `
                })
            })

        popup({
            linhas,
            botoes,
            titulo: idOrcamento
                ? 'Editar orçamento'
                : 'Criar orçamento'
        })

    } catch (err) {
        console.error(err)
        popup({
            mensagem: 'Falha ao editar o orçamento: Fale com o suporte.'
        })
    }
}

function confirmarExcluirOrcamento(idOrcamento) {
    popup({
        mensagem: 'Tem a certeza de que deseja eliminar este orçamento?',
        botoes: [
            {
                texto: 'Confirmar',
                img: 'concluido',
                funcao: `excluirOrcamento('${idOrcamento}')`
            }
        ]
    })
}

async function excluirOrcamento(idOrcamento) {
    try {
        overlayAguarde()

        await deletar(`dados_orcamentos/${idOrcamento}`)

        removerTodosPopups()

        popup({ mensagem: 'Eliminação realizada/enviada para aprovação!' })
    } catch (err) {
        popup({ mensagem: 'Falha ao eliminar o orçamento: Fale com o suporte.' })
        console.error(err)
    }
}

async function salvarOrcamento(idExistente) {
    // Orçamento novo: não se pede ao servidor um id que ainda não existe (seria recusado pela proteção por região).
    const idOrcamento = idExistente || crypto.randomUUID()
    try {
        overlayAguarde()

        const cliente = document.querySelector('[name="cliente"]')?.id

        if (!cliente) {
            removerOverlay()
            return popup({ mensagem: 'Campo Cliente obrigatório' })
        }

        const orcamento = idExistente ? await recuperarDado('dados_orcamentos', idExistente) || {} : {}
        const camposAtuais = orcamento.campos || {}

        const selects = [...document.querySelectorAll('[name="ambientes"]')]
            .filter(select => select.value)

        const campos = Object.fromEntries(
            (
                await Promise.all(
                    selects.map(async select => {

                        const id_ambiente = select.value

                        const camposDoAmbiente = Object.values(camposAtuais)
                            .filter(campo => campo.id_ambiente == id_ambiente)
                            .map(campo => [
                                campo.id,
                                {
                                    ...campo,
                                    id_ambiente
                                }
                            ])

                        if (camposDoAmbiente.length)
                            return camposDoAmbiente

                        const { servicos } = await recuperarDado('zonas', id_ambiente) || {}

                        return Promise.all(
                            (servicos || []).map(async idCampo => {
                                const {
                                    id: id_campo,
                                    descricao,
                                    especialidade,
                                    medida,
                                    mao_obra,
                                    ferramentas,
                                    materiais,
                                    snapshots
                                } = await recuperarDado('campos', idCampo) || {}

                                const id = crypto.randomUUID()

                                return [
                                    id,
                                    {
                                        id,
                                        id_ambiente,
                                        id_campo,
                                        descricao,
                                        medida,
                                        ferramentas,
                                        materiais,
                                        mao_obra,
                                        especialidade,
                                        timestamp: Date.now(),
                                        unitario: snapshots?.totais?.total
                                    }
                                ]
                            })
                        )
                    })
                )
            ).flat()
        )

        // A rota genérica bloqueia os campos de gestão da obra e os preserva
        // sob lock no servidor. Não reenviá-los ao editar zonas e serviços.
        const dadosEditaveis = Object.fromEntries(Object.entries(orcamento)
            .filter(([chave]) => !['em_obra', 'colaboradores', 'dt_inicio'].includes(chave)))
        const orcamentoAtualizado = {
            ...dadosEditaveis,
            cliente,
            data_visita: obVal('data_visita'),
            data_contato: obVal('data_contato'),
            // Guardados à parte: um ambiente sem serviços predefinidos não gera linhas em `campos`
            // e, sem isto, não aparecia no formulário de serviços nem voltava selecionado aqui.
            ambientes_ids: selects.map(select => String(select.value)),
            campos
        }

        const respostaSalvamento = await enviar(
            `dados_orcamentos/${idOrcamento}`,
            orcamentoAtualizado
        )
        // Recusado: enviar() já mostrou o motivo do servidor; não o tapar com "Fale com o suporte".
        if (!respostaSalvamento || respostaSalvamento.erro || respostaSalvamento.success === false) return

        removerPopup()

        await execucoes(idOrcamento)
    } catch (err) {
        console.error(err)
        popup({
            mensagem: 'Falha ao guardar o orçamento: Fale com o suporte.'
        })
    } finally {
        removerOverlay()
    }
}

// Ids dos ambientes escolhidos no formulário do orçamento (coluna ambientes_ids, jsonb).
function idsAmbientesOrcamento(orcamento) {
    let ids = orcamento?.ambientes_ids
    if (typeof ids === 'string') try { ids = JSON.parse(ids) } catch { ids = [] }
    return Array.isArray(ids) ? ids.map(String) : []
}

// Ambientes do orçamento que ainda não têm serviços: só existem em ambientes_ids, por isso o nome e a zona vêm das zonas.
async function ambientesSemServicos(idOrcamento, base) {
    const registro = await recuperarDado('dados_orcamentos', idOrcamento).catch(() => null)
    const comServicos = new Set(base.map(item => String(item.id_ambiente)))
    const ids = idsAmbientesOrcamento(registro).filter(id => !comServicos.has(id))
    const zonas = await Promise.all(ids.map(id => recuperarDado('zonas', id).catch(() => null)))
    return zonas.map((zona, i) => zona && { id_ambiente: ids[i], nome_ambiente: zona.ambiente, nome_zona: zona.zona }).filter(Boolean)
}

async function carregarItensExecucoes(idOrcamento) {
    // A view pode omitir os novos campos de margem; recupera-os do registro salvo.
    const [view, registro] = await Promise.all([
        recuperarDado('vw_dados_orcamentos', idOrcamento),
        recuperarDado('dados_orcamentos', idOrcamento).catch(() => null)
    ])
    if (!view || view.campos == null) throw new Error('Não foi possível recuperar os serviços do orçamento.')
    return Object.entries(view.campos).map(([id, item]) => {
        const salvo = registro?.campos?.[item.id || id]
        const resultado = { ...item, id: item.id || id, guardado: salvo || null }
        for (const chave of ['unitario_original','margens_aplicadas','totais_categorias']) {
            if (resultado[chave] == null && salvo?.[chave] != null) resultado[chave] = salvo[chave]
        }
        if (salvo?.margens_aplicadas && Number.isFinite(Number(salvo.unitario)) && salvo.unitario != null) resultado.unitario = Number(salvo.unitario)
        return resultado
    })
}

async function execucoes(idOrcamento) {
    try {
        overlayAguarde()

        const base = await carregarItensExecucoes(idOrcamento)

        const opcoesZonas = [...new Set(base.map(i => i.nome_zona))]
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b))
            .map(zona => `<option value="${escaparAtributo(zona)}">${escaparAtributo(zona)}</option>`)
            .join('')

        const comparacao = comparacaoVersaoOrcamento(await recuperarDado('dados_orcamentos', idOrcamento).catch(() => null))
        controles.execucoes = { idOrcamento, base, comparacao, atualizacaoManual: true, pagina: 1, limite: 25, filtros: {}, ordenar: {path:'timestamp', direcao:'desc'} }
        const colunas = [['Editar',''],['Ambiente','nome_ambiente'],['Descrição do Serviço','descricao'],['Descrição Extra (facultativo)','descricaoExtra'],['Unidade de Medida','medida'],['Quantidade','quantidade'],['Valor Unit','unitario'],['Valor Total','total']]
        const legenda = comparacao ? `<div class="versao-legenda" role="note">Alterações face à <b>V${comparacao.numero}</b>:
                <span class="versao-legenda-removido">linha anterior / removida</span>
                <span class="versao-legenda-novo">linha nova / alterada</span></div>` : ''
        const tabela = `${legenda}<div class="topo-tabela"><div class="execucoes-paginacao"></div>
                <div class="seletor-zona">
                    <select aria-label="Filtrar serviços por zona" onchange="filtrarPorZona(this.value)">
                        <option value="">Todas as zonas</option>
                        ${opcoesZonas}
                    </select>
                </div>
                </div><div class="div-tabela execucoes-recorte"><table class="tabela"><thead><tr>${colunas.map(([nome,chave]) => `<th ${chave ? 'aria-sort="none"' : ''}>${chave ? `<button type="button" class="execucoes-ordenar" data-ordem-local="${chave}" onclick="ordenarExecucoesLocal('${chave}')">${nome}<span></span></button>` : nome}</th>`).join('')}</tr><tr class="tabela-linha-pesquisa">${colunas.map(([nome,chave]) => `<th>${chave ? `<input type="search" aria-label="Filtrar ${nome}" placeholder="Pesquisar…" oninput="filtrarExecucoesLocal('${chave}', this.value)">` : ''}</th>`).join('')}</tr></thead><tbody id="execucoes-local"></tbody></table></div>`

        tela.innerHTML = `
            <div class="execucoes">
                <div class="execucoes-tabela">${tabela}</div>

                <div class="execucoes-resumo" aria-live="polite"></div>
                <div class="execucoes-rodape">
                    <button type="button" onclick="editarDimensoes()">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
                        Adicionar Linha
                    </button>

                    <div id="botaoFinalizacao">
                        <button type="button" onclick="orcamentoFinal('${idOrcamento}')">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H5v18h14V8ZM14 3v5h5M8 12h8M8 16h6"/></svg>
                            Ver Orçamento
                        </button>
                    </div>

                    <button type="button" class="execucoes-editar-orcamento" onclick="editarOrcamentoExecucoes('${idOrcamento}')">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 3 5 5-12 12-6 1 1-6ZM13 6l5 5"/></svg>
                        Editar orçamento
                    </button>

                    <!-- Cada serviço já fica guardado ao confirmar: este botão só fecha o ecrã e volta à lista. -->
                    <button type="button" class="execucoes-guardar" onclick="orcamentos()">
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>
                        Guardar
                    </button>
                </div>
            </div>
        `

        renderExecucoesLocal()
        mostrarVersaoExecucoes(idOrcamento)
        const root = document.querySelector('.execucoes')
        const observador = new MutationObserver(() => {
            if (!root.isConnected) { observador.disconnect(); return }
            if (controles.execucoes?.pendente && !document.querySelector('.popup [name="servico"]')) atualizarExecucoesMemoria()
        })
        observador.observe(document.body, {childList:true})

    } catch (err) {
        console.error(err)
        popup({
            mensagem: 'Falha ao abrir as execuções: Fale com o suporte.'
        })
    } finally {
        removerOverlay()
    }
}

function consultarExecucoesLocal(estado) {
    const normalizar = valor => String(valor ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const valor = (item, chave) => chave === 'total' ? (Number(item.unitario) || 0) * (Number(item.quantidade) || 0) : item[chave]
    const numericas = ['quantidade','unitario','total','timestamp']
    return estado.base.filter(item => Object.entries(estado.filtros).every(([chave, termo]) => !termo || (chave === 'nome_zona' ? normalizar(item[chave]) === normalizar(termo) : normalizar(valor(item,chave)).includes(normalizar(termo)))))
        .sort((a,b) => {
            const chave = estado.ordenar.path
            const ordem = numericas.includes(chave) ? (Number(valor(a,chave)) || 0) - (Number(valor(b,chave)) || 0) : String(valor(a,chave) ?? '').localeCompare(String(valor(b,chave) ?? ''), 'pt-BR', {numeric:true})
            return (estado.ordenar.direcao === 'desc' ? -ordem : ordem) || String(a.id).localeCompare(String(b.id))
        })
}

function renderExecucoesLocal() {
    const body = document.getElementById('execucoes-local'), estado = controles.execucoes
    if (!body || !estado) return
    const itens = consultarExecucoesLocal(estado)
    // Itens da versão de origem que já não existem nesta: linhas riscadas a vermelho, só para leitura.
    const atuais = new Set(estado.base.map(item => String(item.id)))
    const removidos = estado.comparacao
        ? consultarExecucoesLocal({ ...estado, base: Object.values(estado.comparacao.itens).filter(item => !atuais.has(String(item.id))) })
        : []
    body.innerHTML = (itens.map(criarLinhaExecucoes).join('') + removidos.map(item => criarLinhaRemovidaExecucoes(item)).join(''))
        || '<tr><td colspan="8" class="execucoes-vazio">Nenhum serviço encontrado.</td></tr>'
    document.querySelector('.execucoes-paginacao').textContent = `${itens.length} itens`
    document.querySelectorAll('[data-ordem-local]').forEach(botao => {
        const ativa = botao.dataset.ordemLocal === estado.ordenar.path
        botao.closest('th').setAttribute('aria-sort', ativa ? estado.ordenar.direcao === 'asc' ? 'ascending' : 'descending' : 'none')
        botao.querySelector('span').textContent = ativa ? estado.ordenar.direcao === 'asc' ? '↑' : '↓' : ''
    })
    const select = document.querySelector('.execucoes .seletor-zona select')
    const zonas = [...new Set(estado.base.map(item => item.nome_zona).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'))
    select.innerHTML = '<option value="">Todas as zonas</option>' + zonas.map(zona=>`<option value="${escaparAtributo(zona)}">${escaparAtributo(zona)}</option>`).join('')
    if (estado.filtros.nome_zona && !zonas.includes(estado.filtros.nome_zona)) { delete estado.filtros.nome_zona; estado.pagina = 1; renderExecucoesLocal(); return }
    select.value = estado.filtros.nome_zona || ''
    atualizarResumoExecucoes()
}

function filtrarExecucoesLocal(chave, valor) { controles.execucoes.filtros[chave] = valor.trim(); controles.execucoes.pagina = 1; renderExecucoesLocal() }
function ordenarExecucoesLocal(chave) { const estado = controles.execucoes; estado.ordenar = {path:chave, direcao:estado.ordenar.path === chave && estado.ordenar.direcao === 'asc' ? 'desc' : 'asc'}; renderExecucoesLocal() }

async function atualizarExecucoesMemoria() {
    const estado = controles.execucoes
    if (!document.getElementById('execucoes-local') || !estado) return
    if (document.querySelector('.popup [name="servico"]')) { estado.pendente = true; return }
    if (estado.sincronizando) { estado.pendente = true; return }
    estado.pendente = false; estado.sincronizando = true
    try {
        const itens = await carregarItensExecucoes(estado.idOrcamento)
        if (controles.execucoes !== estado || !document.getElementById('execucoes-local')) return
        if (document.querySelector('.popup [name="servico"]')) { estado.pendente = true; return }
        estado.base = itens
        renderExecucoesLocal()
    } catch (erro) { console.warn('Falha ao sincronizar ambientes:', erro.message) }
    finally { estado.sincronizando = false; if (estado.pendente && !document.querySelector('.popup [name="servico"]') && controles.execucoes === estado) { estado.pendente = false; atualizarExecucoesMemoria() } }
}

function calcularResumoExecucoes(itens) {
    let original = 0, total = 0, semOriginal = 0
    for (const item of itens) {
        const quantidade = Number(item.quantidade) || 0
        total += (Number(item.unitario) || 0) * quantidade
        let valorOriginal = item.unitario_original
        if (valorOriginal == null && item.totais_categorias) {
            const categorias = Object.keys(categoriasMargemOrcamento).map(tipo => item.totais_categorias[tipo])
            if (categorias.every(c => c && Number.isFinite(Number(c.subtotal)) && Number.isFinite(Number(c.max)))) {
                valorOriginal = categorias.reduce((soma,c) => soma + Number(c.subtotal) * (1 + Number(c.max)/100), 0)
            }
        }
        // Itens anteriores ao controle de margens não têm ajuste registrado.
        if (valorOriginal == null && !item.margens_aplicadas) valorOriginal = item.unitario
        if (quantidade && (valorOriginal == null || valorOriginal === '' || !Number.isFinite(Number(valorOriginal)))) semOriginal++
        else original += (Number(valorOriginal) || 0) * quantidade
    }
    const diferenca = total - original
    return { itens: itens.length, original, total, semOriginal, diferenca, percentual: original ? diferenca / original * 100 : 0 }
}

function atualizarResumoExecucoes() {
    const local = document.querySelector('.execucoes-resumo')
    if (!local) return
    const resumo = calcularResumoExecucoes(controles.execucoes?.base || [])
    const comparavel = resumo.semOriginal === 0
    local.innerHTML = `<div class="execucoes-resumo-titulo">Resumo do orçamento</div><div><small>Total de itens</small><strong>${resumo.itens}</strong></div><div><small>Valor original</small><span>${comparavel ? dinheiro(resumo.original) : '—'}</span></div><div><small>Diferença</small><span>${comparavel ? `${resumo.diferenca > 0 ? '+' : ''}${dinheiro(resumo.diferenca)} (${resumo.percentual > 0 ? '+' : ''}${resumo.percentual.toLocaleString('pt-BR', {maximumFractionDigits:2})}%)` : 'Sem histórico original'}</span></div><div class="execucoes-resumo-total"><small>Total geral</small><strong>${dinheiro(resumo.total)}</strong></div>${!comparavel ? `<small class="execucoes-resumo-aviso">${resumo.semOriginal} item(ns) sem valor original registado para comparar diferenças.</small>` : ''}`
}

async function filtrarPorZona(zona) {

    controles.execucoes.filtros ??= {}
    controles.execucoes.pagina = 1
    controles.execucoes.filtros.nome_zona = zona
    if (!zona)
        delete controles.execucoes.filtros.nome_zona

    renderExecucoesLocal()

}

function criarLinhaExecucoes(dados) {

    const {
        id,
        nome_ambiente,
        descricao,
        unitario,
        quantidade,
        medida,
        descricaoExtra
    } = dados || {}

    const total = (quantidade || 0) * unitario

    // Comparação com a versão de origem: item novo ou alterado fica amarelo; se mudou, a linha anterior
    // aparece logo acima, riscada a vermelho.
    const comparacao = controles.execucoes?.comparacao
    const anterior = comparacao?.itens[String(id)]
    const mudouNumero = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) > 1e-9
    const mudouTexto = (a, b) => String(a ?? '').trim() !== String(b ?? '').trim()
    // Compara os valores guardados (não os da vista, que podem recalcular preços).
    const antigo = comparacao?.campos[String(id)] || anterior, atualGuardado = dados.guardado || dados
    const alterado = anterior && (['id_ambiente', 'id_campo', 'descricaoExtra'].some(c => mudouTexto(antigo?.[c], atualGuardado[c]))
        || ['quantidade', 'unitario'].some(c => mudouNumero(antigo?.[c], atualGuardado[c])))
    const destaque = comparacao && (!anterior || alterado)

    const tds = `
        <td class="orcamento-celula-editar ${comparacao ? 'com-versao' : ''}">
            ${comparacao && !anterior ? '<span class="versao-tag-novo">Novo</span>' : ''}
            <button type="button" class="orcamento-editar-servico" onclick="editarDimensoes('${id}')" title="Editar serviço" aria-label="Editar serviço"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 3 5 5-12 12-6 1 1-6ZM13 6l5 5M3 21l5-1-4-4"/></svg></button>
        </td>

        <td>
            ${nome_ambiente || ''}
        </td>

        <td>${descricao || ''}</td>

        <td>
            <span class="descricao-extra">${descricaoExtra || '...'}</span>
        </td>

        <td>
            <span name="medida">${medida || ''}</span>
        </td>

        <td style="white-space: nowrap;" name="quantidade">${quantidade || 0}</td>
        <td style="white-space: nowrap;" name="unitario">${dinheiro(unitario)}</td>
        <td style="white-space: nowrap;" name="total">${total === 0 ? `<span class="orcamento-total-zerado" title="Valor total zerado">${dinheiro(total)}</span>` : dinheiro(total)}</td>
    `

    return `${alterado ? criarLinhaRemovidaExecucoes(anterior, '') : ''}<tr data-campos="S" id="${id}" ${destaque ? 'class="versao-item-novo"' : ''}>${tds}</tr>`
}

// Linha da versão de origem riscada a vermelho: item removido, ou o estado anterior de um item alterado.
function criarLinhaRemovidaExecucoes(item, rotulo = 'Removido') {
    const quantidade = Number(item.quantidade) || 0, unitario = Number(item.unitario) || 0
    return `<tr class="versao-item-removido" title="${rotulo === 'Removido' ? 'Removido nesta versão' : 'Como estava na versão anterior'}">
        <td>${rotulo ? `<span class="versao-tag-removido">${rotulo}</span>` : ''}</td>
        <td>${item.nome_ambiente || ''}</td>
        <td>${item.descricao || ''}</td>
        <td>${item.descricaoExtra || ''}</td>
        <td>${item.medida || ''}</td>
        <td style="white-space: nowrap;">${quantidade}</td>
        <td style="white-space: nowrap;">${dinheiro(unitario)}</td>
        <td style="white-space: nowrap;">${dinheiro(quantidade * unitario)}</td>
    </tr>`
}

// Versão em edição criada a partir de outra (versoes[n].base): itens dessa versão, por id, para mostrar as diferenças.
function comparacaoVersaoOrcamento(orcamento) {
    const versoes = jsonOrcamento(orcamento?.versoes) || {}
    const atual = Number(orcamento?.versao_atual) || 1
    const numero = Number(versoes[atual]?.base)
    const origem = versoes[numero]
    if (!numero || numero === atual || !origem) return null
    const itens = jsonOrcamento(origem.itens) || jsonOrcamento(origem.campos)
    if (!itens || typeof itens !== 'object') return null
    const porId = lista => Object.fromEntries(Object.entries(lista || {}).map(([id, item]) => [String(item?.id || id), { ...item, id: item?.id || id }]))
    return { numero, itens: porId(itens), campos: porId(jsonOrcamento(origem.campos)) }
}

const categoriasMargemOrcamento = { ferramentas: 'Ferramentas', mao_obra: 'Mão de obra', materiais: 'Materiais' }

function valoresCategoriasOrcamento(campo, margens = {}) {
    const totais = totaisCampo(campo)
    let original = 0, alterado = 0
    const categorias = {}
    for (const tipo of Object.keys(categoriasMargemOrcamento)) {
        const max = Math.max(0, Number(campo[`margem_${tipo}`]) || 0)
        if (!Number.isFinite(max) || !Number.isFinite(totais[`subtotal_${tipo}`])) throw new Error(`Valores inválidos na composição de ${categoriasMargemOrcamento[tipo]}.`)
        const margem = margens[tipo] == null ? max : Number(margens[tipo])
        if (!Number.isFinite(margem) || margem < 0 || margem > max) throw new Error(`Margem de ${categoriasMargemOrcamento[tipo]} fora do limite de ${max}%.`)
        const subtotal = totais[`subtotal_${tipo}`]
        const valor = subtotal * (1 + margem / 100)
        categorias[tipo] = { subtotal, max, margem, total: valor }
        original += subtotal * (1 + max / 100)
        alterado += valor
    }
    return { original, alterado, categorias }
}

function preencherMargensOrcamento(modal, campo, margens = {}) {
    const calculo = valoresCategoriasOrcamento(campo, margens)
    modal._margensOrcamento = { campo }
    for (const [tipo, valores] of Object.entries(calculo.categorias)) {
        const input = modal.querySelector(`[name="margem_orcamento_${tipo}"]`)
        input.max = valores.max
        input.value = valores.margem
        input.disabled = valores.max === 0
        input.title = `Margem máxima da composição: ${valores.max.toLocaleString('pt-BR')}%`
        input.closest('label').querySelector('small').textContent = `Limite: ${valores.max.toLocaleString('pt-BR')}%`
    }
}

function limitarMargemOrcamento(input, idItem, concluir = false) {
    if (input.value === '' && !concluir) return
    const numero = Number(input.value)
    input.value = Math.min(Number(input.max), Math.max(0, Number.isFinite(numero) ? numero : 0))
    calcularDimensoes(idItem)
}

function lerMargensOrcamento(modal) {
    return Object.fromEntries(Object.keys(categoriasMargemOrcamento).map(tipo => [tipo, Number(modal.querySelector(`[name="margem_orcamento_${tipo}"]`).value)]))
}

function atualizarTotaisMargemOrcamento(modal, quantidade) {
    const resumo = modal?.querySelector('.orcamento-comparativo')
    if (!resumo || !modal._margensOrcamento) return
    const calculo = valoresCategoriasOrcamento(modal._margensOrcamento.campo, lerMargensOrcamento(modal))
    for (const [tipo, valores] of Object.entries(calculo.categorias)) {
        const label = modal.querySelector(`[name="margem_orcamento_${tipo}"]`).closest('label')
        let detalhes = label.querySelector('.orcamento-categoria-valores')
        if (!detalhes) {
            detalhes = document.createElement('div')
            detalhes.className = 'orcamento-categoria-valores'
            label.append(detalhes)
        }
        detalhes.innerHTML = `<div><span>Base / unidade</span><b>${dinheiro(valores.subtotal)}</b></div><div><span>Margem / unidade</span><b>${dinheiro(valores.total - valores.subtotal)}</b></div><div><span>Com margem / unidade</span><b>${dinheiro(valores.total)}</b></div><div class="orcamento-categoria-total"><span>Total da categoria</span><strong>${dinheiro(valores.total * quantidade)}</strong></div>`
    }
    const original = calculo.original * quantidade, alterado = calculo.alterado * quantidade
    const diferenca = alterado - original, percentual = original ? diferenca / original * 100 : 0
    resumo.innerHTML = `<div><small>Quantidade total</small><strong>${Number(quantidade).toLocaleString('pt-BR', {maximumFractionDigits:6})}</strong></div><div><small>Valor unitário</small><strong>${dinheiro(calculo.alterado)}</strong></div><div><small>Original</small><del>${dinheiro(original)}</del></div><div><small>Total alterado</small><strong>${dinheiro(alterado)}</strong></div><div><small>Diferença</small><span>${dinheiro(diferenca)} (${percentual.toLocaleString('pt-BR', {maximumFractionDigits:2})}%)</span></div>`
}

// Antes de qualquer edição no ecrã de serviços: versão enviada ou orçamento fixo não se editam aqui.
async function versaoEditavelOrcamento(idOrcamento) {
    overlayAguarde()
    try {
        const orcamento = await recuperarDado('dados_orcamentos', idOrcamento)
        if (!orcamento) throw new Error('Orçamento não encontrado.')
        const viva = listaVersoesOrcamento(orcamento).find(v => v.viva)
        if (orcamentoFixo(orcamento)) {
            popup({ titulo: 'Versão fixa', mensagem: `Este orçamento está <b>${orcamento.em_obra === true ? 'em obra' : 'adjudicado'}</b>: a versão V${viva.numero} não pode ser alterada.` })
            return false
        }
        if (viva.estado === 'enviada') {
            popup({
                titulo: 'Versão já enviada',
                mensagem: `A versão <b>V${viva.numero}</b> já foi enviada ao cliente e não pode ser alterada. Para fazer alterações, crie uma nova versão.`,
                botoes: [{ texto: 'Criar nova versão', img: 'concluido', funcao: `removerTodosPopups(); abrirEdicaoOrcamento('${idOrcamento}', 'execucoes', true)` }]
            })
            return false
        }
        return true
    } catch (erro) {
        popup({ mensagem: escaparAtributo(erro.message || 'Não foi possível verificar a versão do orçamento.') })
        return false
    } finally { removerOverlay() }
}

async function editarOrcamentoExecucoes(idOrcamento) {
    if (await versaoEditavelOrcamento(idOrcamento)) await formularioOrcamento(idOrcamento)
}

async function editarDimensoes(idItem = crypto.randomUUID()) {
    if (controles?.execucoes?.idOrcamento && !(await versaoEditavelOrcamento(controles.execucoes.idOrcamento))) return

    const base = (controles?.execucoes?.base || [])
    const {
        id_campo,
        id_ambiente,
        descricao,
        dimensoes,
        descricaoExtra
    } = base
        .filter(i => i.id == idItem)[0] || {}

    const {
        altura,
        largura,
        comprimento,
        metroLinear,
        unidades
    } = dimensoes || {}

    controlesCxOpcoes.servico = {
        base: 'campos',
        funcaoAdicional: [
            ['incluirServicoNoObjeto', idItem]
        ],
        retornar: ['descricao'],
        colunas: {
            'Especialidade': { chave: 'especialidade' },
            'Desccrição': { chave: 'descricao' }
        }
    }

    // O seletor mostra primeiro os ambientes do orçamento e depois todos os outros, agrupados por zona,
    // para nunca ficar vazio (orçamentos antigos não têm os ambientes guardados).
    let todasZonas = []
    if (controles.execucoes) {
        overlayAguarde()
        try {
            const [extra, zonas] = await Promise.all([
                ambientesSemServicos(controles.execucoes.idOrcamento, base),
                pesquisarDB({ base: 'zonas', limite: 999 }).then(r => r?.resultados || [])
            ])
            todasZonas = zonas.map(z => ({ id_ambiente: String(z.id), nome_ambiente: z.ambiente, nome_zona: z.zona }))
            controles.execucoes.ambientesExtra = [...extra, ...todasZonas]
        }
        catch (erro) { console.warn('Falha ao carregar os ambientes do orçamento:', erro.message) }
        finally { removerOverlay() }
    }

    const opcaoAmbiente = (id, nome) => `<option value="${escaparAtributo(id)}" ${id == id_ambiente ? 'selected' : ''}>${escaparAtributo(nome)}</option>`
    const doOrcamento = new Map(
        [...base, ...(controles.execucoes?.ambientesExtra || []).filter(item => !todasZonas.includes(item))]
            .filter(item => item.id_ambiente)
            .map(item => [String(item.id_ambiente), item.nome_ambiente || item.id_ambiente])
    )
    const porZona = {}
    for (const item of todasZonas) {
        if (doOrcamento.has(item.id_ambiente)) continue
        ;(porZona[item.nome_zona || 'Sem zona'] ??= []).push(item)
    }
    const listaOrcamento = [...doOrcamento.entries()]
        .sort(([, a], [, b]) => String(a).localeCompare(String(b), 'pt-PT'))
        .map(([id, nome]) => opcaoAmbiente(id, nome)).join('')
    const ambientes = (listaOrcamento ? `<optgroup label="Deste orçamento">${listaOrcamento}</optgroup>` : '')
        + Object.entries(porZona).sort(([a], [b]) => a.localeCompare(b, 'pt-PT'))
            .map(([zona, itens]) => `<optgroup label="${escaparAtributo(zona)}">${itens
                .sort((a, b) => String(a.nome_ambiente).localeCompare(String(b.nome_ambiente), 'pt-PT'))
                .map(item => opcaoAmbiente(item.id_ambiente, item.nome_ambiente)).join('')}</optgroup>`).join('')

    const regras = `oninput="calcularDimensoes('${idItem}')"`

    const linhas = [
        {
            texto: 'Serviço',
            elemento: `<span 
                ${id_campo ? `id="${id_campo}"` : ''} 
                name="servico" 
                onclick="cxOpcoes('servico')" 
                class="opcoes">${descricao || 'Selecione'}</span>
                `
        },
        {
            texto: 'Ambiente',
            elemento: `
                <select name="id_ambiente">
                    <option value="">Selecione</option>
                    ${ambientes}
                </select>
            `
        },
        {
            texto: 'Descrição Extra',
            elemento: `<textarea name="descricao_extra" placeholder="Descrição opcional">${descricaoExtra || ''}</textarea>`
        },
        {
            texto: 'Margens por categoria',
            elemento: `<div class="orcamento-margens">${Object.entries(categoriasMargemOrcamento).map(([tipo, nome]) => `<label>${nome}<div class="orcamento-margem-input"><input type="number" min="0" max="0" step="any" inputmode="decimal" name="margem_orcamento_${tipo}" aria-label="Margem de ${nome} em porcentagem" disabled placeholder="0" oninput="limitarMargemOrcamento(this, '${idItem}')" onblur="limitarMargemOrcamento(this, '${idItem}', true)"><span>%</span></div><small>Selecione um serviço</small></label>`).join('')}</div>`
        },
        {
            texto: 'Unidades',
            elemento: `<input ${regras} type="number" name="unidades" value="${unidades || ''}">`
        },
        {
            texto: 'Metro Linear',
            elemento: `<input ${regras} type="number" name="metroLinear" value="${metroLinear || ''}">`
        },
        {
            texto: 'Comprimento',
            elemento: `<input ${regras} type="number" name="comprimento" value="${comprimento || ''}">`
        },
        {
            texto: 'Largura',
            elemento: `<input ${regras} type="number" name="largura" value="${largura || ''}">`
        },
        {
            texto: 'Altura',
            elemento: `<input ${regras} type="number" name="altura" value="${altura || ''}">`
        }
    ]

    const botoes = [
        {
            texto: 'Guardar',
            img: 'concluido',
            funcao: idItem
                ? `salvarDimensoes('${idItem}')`
                : `salvarDimensoes()`
        }
    ]

    if (idItem)
        botoes.push({
            texto: 'Eliminar',
            img: 'cancel',
            funcao: `removerLinhaZona('${idItem}')`
        })

    const idModal = popup({
        titulo: 'Edição do Serviço',
        linhas,
        botoes
    })

    const modal = document.getElementById(idModal)
    const estadoEdicao = controles.execucoes
    const originalEdicao = structuredClone(estadoEdicao.base.find(item => item.id === idItem) || null)
    const observarEdicao = new MutationObserver(() => {
        if (modal.isConnected) return
        observarEdicao.disconnect()
        if (controles.execucoes !== estadoEdicao || modal.dataset.salvo === 'true') return
        estadoEdicao.base = estadoEdicao.base.filter(item => item.id !== idItem)
        if (originalEdicao) estadoEdicao.base.push(originalEdicao)
        renderExecucoesLocal()
    })
    observarEdicao.observe(document.body, {childList:true})
    const comparativo = document.createElement('div')
    comparativo.className = 'orcamento-comparativo'
    comparativo.setAttribute('aria-live', 'polite')
    comparativo.textContent = 'Selecione um serviço para comparar os totais.'
    modal.querySelector('.rodape-padrao').prepend(comparativo)
    calcularDimensoes(idItem)
    if (id_campo) {
        try {
            const campo = await recuperarDado('campos', id_campo)
            if (!modal.isConnected || modal.querySelector('[name="servico"]').id !== String(id_campo)) return
            if (!campo) throw new Error('Composição não encontrada.')
            preencherMargensOrcamento(modal, { ...campo, id: id_campo }, base.find(i => i.id === idItem)?.margens_aplicadas)
            calcularDimensoes(idItem)
        } catch (erro) { if (modal.isConnected) comparativo.textContent = `Não foi possível carregar as margens: ${erro.message}` }
    }

}

async function incluirServicoNoObjeto(idItem) {
    try {
        overlayAguarde()

        const id_campo = obVal('servico')
        // Sem ambiente ainda: as margens e os totais carregam na mesma; o ambiente só é exigido ao guardar.
        const id_ambiente = obVal('id_ambiente')

        const itemAmbiente = controles.execucoes.base.find(item => item.id_ambiente == id_ambiente)
            || (controles.execucoes.ambientesExtra || []).find(item => item.id_ambiente == id_ambiente)

        const painel = [...document.querySelectorAll('.painel-padrao')].at(-1)
        const selectAmbiente = painel?.querySelector('[name="id_ambiente"]')

        const nome_ambiente =
            itemAmbiente?.nome_ambiente ||
            selectAmbiente?.selectedOptions[0]?.textContent.trim()

        const nome_zona = itemAmbiente?.nome_zona

        const campo = await recuperarDado('campos', id_campo)
        if (!campo) throw new Error('Composição não encontrada.')
        const {
            mao_obra,
            ferramentas,
            materiais,
            descricao,
            medida,
            especialidade,
            snapshots
        } = campo
        const modal = painel.closest('.popup')
        const mesmaComposicao = String(modal._margensOrcamento?.campo?.id) === String(id_campo)
        const existente = controles.execucoes.base.find(item => item.id === idItem)
        const margens = mesmaComposicao ? lerMargensOrcamento(modal) : existente?.id_campo === id_campo ? existente.margens_aplicadas : {}
        preencherMargensOrcamento(modal, { ...campo, id: id_campo }, margens)
        const calculoMargens = valoresCategoriasOrcamento(campo, lerMargensOrcamento(modal))

        const indice = controles.execucoes.base
            .findIndex(item => item.id == idItem)

        const item = {
            ...(indice >= 0 ? controles.execucoes.base[indice] : {}),
            id: idItem,
            id_ambiente,
            nome_zona,
            nome_ambiente,
            id_campo,
            mao_obra,
            ferramentas,
            materiais,
            descricao,
            medida,
            especialidade,
            margens_aplicadas: lerMargensOrcamento(modal),
            totais_categorias: calculoMargens.categorias,
            unitario_original: calculoMargens.original,
            unitario: calculoMargens.alterado
        }

        if (indice >= 0)
            controles.execucoes.base[indice] = item
        else
            controles.execucoes.base.push(item)

        calcularDimensoes(idItem)
    } catch (err) {
        console.error(err)
        throw err
    } finally {
        removerOverlay()
    }
}

async function salvarDimensoes(id) {
    const id_ambiente = obVal('id_ambiente')

    if (!id_ambiente)
        return popup({ mensagem: 'Selecione um ambiente' })

    try {
        overlayAguarde()

        await incluirServicoNoObjeto(id)

        const { dimensoesCalculo: dimensoes, quantidade } =
            calcularDimensoes(id)

        const item = controles.execucoes.base.find(item => item.id == id)

        if (!item)
            return

        item.timestamp = Date.now()
        item.descricaoExtra = obVal('descricao_extra')
        item.dimensoes = dimensoes
        item.quantidade = quantidade

        const {
            nome_zona,
            nome_ambiente,
            guardado,
            ...itemParaSalvar
        } = item

        const resposta = await enviar(
            `dados_orcamentos/${controles.execucoes.idOrcamento}/campos/${id}`,
            itemParaSalvar
        )
        if (!resposta || resposta.erro || resposta.success === false) throw new Error('O servidor não confirmou o salvamento do serviço.')

        const modalSalvo = document.querySelector('.popup [name="servico"]')?.closest('.popup')
        if (modalSalvo) modalSalvo.dataset.salvo = 'true'
        renderExecucoesLocal()
        removerTodosPopups()
        await atualizarExecucoesMemoria()
    } catch (erro) {
        popup({ mensagem: escaparAtributo(erro.message || 'Não foi possível guardar o serviço.') })
    } finally {
        removerOverlay()
    }
}

function calcularDimensoes(idItem) {

    const { descricao, medida, unitario } = (controles?.execucoes?.base || [])
        .filter(i => i.id == idItem)[0] || {}

    function inv(el, remover) {
        el.style.backgroundColor = remover
            ? ''
            : '#f7c5c5'

        el.style.border = remover
            ? ''
            : 'solid 1px red'
    }

    const painel = [...document.querySelectorAll('.painel-padrao')].at(-1)

    const dimensoes = [
        'unidades',
        'metroLinear',
        'comprimento',
        'largura',
        'altura'
    ]

    // Verificação de item novo;
    dimensoes.map(dim => {
        const el = painel.querySelector(`[name="${dim}"]`)
        const linha = el.closest('.linha-padrao')

        linha.style.display = descricao
            ? 'flex'
            : 'none'
    })

    const esquema = {
        '': [],
        m2: ['comprimento', 'largura', 'altura'],
        m3: ['comprimento', 'largura', 'altura'],
        ml: ['metroLinear'],
        und: ['unidades']
    }

    const permitidos = esquema[medida] || []

    const valoresDimensoes = Object.fromEntries(
        dimensoes.map(dim => {
            const inp = painel.querySelector(`[name="${dim}"]`)

            return [dim, inp.value.trim() == '' ? null : Number(inp.value)]
        })
    )

    const dimensoesPreenchidas = Object.fromEntries(
        permitidos.map(dim => [dim, valoresDimensoes[dim] !== null])
    )

    for (const dim of dimensoes) {
        const inp = painel.querySelector(`[name="${dim}"]`)
        const liberado = permitidos.includes(dim)

        inp.readOnly = !liberado
        inv(inp, liberado)
    }

    const dimensoesCalculo = Object.fromEntries(
        permitidos.map(dim => [dim, valoresDimensoes[dim]])
    )

    const { quantidade } = calcularQuantidadeTotal(
        dimensoesCalculo,
        unitario
    )

    atualizarTotaisMargemOrcamento(painel.closest('.popup'), quantidade)

    if (medida != 'm2')
        return { dimensoesCalculo, quantidade }

    const quantidadePreenchida = Object.values(dimensoesPreenchidas)
        .filter(Boolean)
        .length

    if (quantidadePreenchida < 2)
        return { dimensoesCalculo, quantidade }

    for (const dim of permitidos) {
        const inp = painel.querySelector(`[name="${dim}"]`)

        if (!dimensoesPreenchidas[dim]) {
            inp.readOnly = true
            inv(inp)
        }
    }

    return {
        dimensoesCalculo,
        quantidade
    }

}

function calcularQuantidadeTotal(dimensoes, totalItem) {
    const valores = Object.values(dimensoes || {})
        .filter(valor => Number.isFinite(valor))

    const quantidade = valores.length
        ? valores.reduce((acumulado, valor) => acumulado * valor, 1)
        : 0

    const total = quantidade * (Number(totalItem) || 0)

    return {
        quantidade,
        total
    }
}

async function removerLinhaZona(idItem) {
    try {
        overlayAguarde()
        const modal = document.querySelector('.popup [name="servico"]')?.closest('.popup')
        const resposta = await deletar(`dados_orcamentos/${controles.execucoes.idOrcamento}/campos/${idItem}`)
        if (!resposta) throw new Error('O servidor não confirmou a eliminação do serviço.')
        if (modal) { modal.dataset.salvo = 'true'; removerPopup(modal.id) }
        await atualizarExecucoesMemoria()
    } catch (erro) {
        popup({mensagem: escaparAtributo(erro.message)})
    } finally {
        removerOverlay()
    }
}

// Versão anterior para comparar no modelo externo (revisão 06/12/2026): a de origem (base) ou, sem ela, a mais
// recente com número menor. Devolve os itens dela por id.
function versaoAnteriorOrcamento(registro, numero) {
    const versoes = jsonOrcamento(registro?.versoes) || {}
    const base = Number(versoes[numero]?.base)
    const anterior = base && base !== numero && versoes[base]?.itens ? base
        : Object.keys(versoes).map(Number).filter(n => n < numero && versoes[n]?.itens).sort((a, b) => b - a)[0]
    if (!anterior) return null
    const itens = jsonOrcamento(versoes[anterior].itens)
    if (!itens || typeof itens !== 'object') return null
    return { numero: anterior, itens: Object.fromEntries(Object.entries(itens).map(([id, item]) => [String(item?.id || id), item])) }
}

// Documento do orçamento (o "modelo externo": ecrã, PDF e anexo do e-mail) de uma versão, com as alterações
// face à versão anterior: linha anterior riscada a vermelho e a nova a amarelo; removidas riscadas no fim.
async function montarDocumentoOrcamento(idOrcamento, versao = null) {
    const [vista, registro] = await Promise.all([
        recuperarDado('vw_dados_orcamentos', idOrcamento),
        recuperarDado('dados_orcamentos', idOrcamento).catch(() => null)
    ])
    const { contrato, data_contato, data_visita, cliente } = vista || {}
    // Versão guardada (enviada ou rascunho antigo): mostra a cópia, nunca os serviços atuais.
    const listaVersoes = listaVersoesOrcamento(registro || vista)
    const viva = listaVersoes.find(v => v.viva)
    const guardada = versao != null ? (jsonOrcamento(registro?.versoes) || {})[versao] : null
    if (versao != null && !guardada?.itens) throw new Error(`A versão V${versao} não foi encontrada.`)
    const campos = guardada ? guardada.itens : vista?.campos
    const versaoMostrada = guardada ? { ...guardada, numero: Number(versao) } : viva
    const anterior = versaoAnteriorOrcamento(registro, versaoMostrada.numero)

    const dadosCliente = await recuperarDado('dados_clientes', cliente) || {}
    const { nome, numero_contribuinte, email, telefone, morada_fiscal, morada_execucao } = dadosCliente

    let totalGeral = 0
    const atuais = Object.entries(campos || {}).map(([id, item]) => ({ ...item, id: String(item?.id || id) }))
    for (const campo of atuais) totalGeral += Number(campo.unitario || 0) * Number(campo.quantidade || 0)

    const dados = {
        'Orçamento': 'TOTAL (s/iva)',
        'Nome': nome || '',
        'Morada Fiscal': morada_fiscal || '',
        'Morada de Execução': morada_execucao || '',
        'Nif': numero_contribuinte || '',
        'E-mail': email || '',
        'Contacto': telefone || '',
        'Data contacto': dt(data_contato),
        'Data de visita': dt(data_visita),
        'Dias Úteis Estimados': ''
    }

    const linhas = Object.entries(dados).map(([titulo, dado], indice) => indice === 0 ? `
        <tr>
            <td colspan="2" style="background-color: #5b707f;">
                <div style="${horizontal}; gap: 1rem;">
                    <span class="tag-orcamento">${contrato}</span>
                    <span class="tag-orcamento tag-versao ${versaoMostrada.estado === 'enviada' ? 'tag-versao-enviada' : 'tag-versao-rascunho'}"
                        title="${versaoMostrada.estado === 'enviada' ? 'Versão enviada ao cliente' : 'Rascunho (ainda não enviado)'}">V${versaoMostrada.numero}</span>
                    <div class="titulo-orcamento"><span>${titulo}</span></div>
                </div>
            </td>
            <td class="total-orcamento">${dado}</td>
        </tr>` : `
        <tr>
            <td style="background-color: #5b707f; color: white;">${titulo}</td>
            <td style="background-color: #DCE6F5;">${dado}</td>
            ${indice === 1 ? `<td rowspan="9" style="background-color: white;"><div class="total-valor">${dinheiro(totalGeral)}</div></td>` : ''}
        </tr>`).join('')

    const colunas = ['Zona', 'Ambiente', 'Especialidade', 'Descrição do Serviço', 'Descrição Extra <br>(facultativo)', 'Unidade de Medida', 'Qtd', 'Preço Final']
        .map(coluna => `<th>${coluna}</th>`).join('')

    const linhaItem = (campo, classe = '') => {
        const { nome_zona, nome_ambiente, especialidade, descricao, descricaoExtra, medida, quantidade } = campo || {}
        const totalLinha = Number(campo?.unitario || 0) * Number(campo?.quantidade || 0)
        return `<tr${classe ? ` class="${classe}"` : ''}>
            <td>${nome_zona || ''}</td>
            <td>${nome_ambiente || ''}</td>
            <td>${especialidade || ''}</td>
            <td>${descricao || ''}</td>
            <td>${descricaoExtra || ''}</td>
            <td>${medida || ''}</td>
            <td>${quantidade || ''}</td>
            <td>${dinheiro(totalLinha)}</td>
        </tr>`
    }
    const mudouTexto = (a, b) => String(a ?? '').trim() !== String(b ?? '').trim()
    const mudouNumero = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) > 1e-9
    const mudou = (antes, agora) => ['nome_zona', 'nome_ambiente', 'especialidade', 'descricao', 'descricaoExtra', 'medida'].some(c => mudouTexto(antes?.[c], agora?.[c]))
        || ['quantidade', 'unitario'].some(c => mudouNumero(antes?.[c], agora?.[c]))
    let alteracoes = 0
    const itens = atuais.map(campo => {
        if (!anterior) return linhaItem(campo)
        const antes = anterior.itens[campo.id]
        if (!antes) { alteracoes++; return linhaItem(campo, 'versao-item-novo') }
        if (!mudou(antes, campo)) return linhaItem(campo)
        alteracoes++
        return linhaItem(antes, 'versao-item-removido') + linhaItem(campo, 'versao-item-novo')
    })
    const idsAtuais = new Set(atuais.map(c => c.id))
    const removidos = anterior ? Object.entries(anterior.itens).filter(([id]) => !idsAtuais.has(id)).map(([, item]) => linhaItem(item, 'versao-item-removido')) : []
    alteracoes += removidos.length
    const totalAnterior = anterior ? Object.values(anterior.itens).reduce((t, i) => t + Number(i?.unitario || 0) * Number(i?.quantidade || 0), 0) : 0
    const legenda = anterior ? `<div class="orcamento-alteracoes-legenda">
        ${alteracoes ? `Alterações face à <b>V${anterior.numero}</b> (${dinheiro(totalAnterior)} → ${dinheiro(totalGeral)}):
            <span class="versao-legenda-removido">como estava / removido</span>
            <span class="versao-legenda-novo">novo / alterado</span>` : `Sem alterações nos serviços face à <b>V${anterior.numero}</b>.`}
    </div>` : ''

    const documento = `<div class="orcamento-documento">
        <table class="tabela-orcamento"><tbody>${linhas}</tbody></table>
        ${legenda}
        <table class="tabela-orcamento-2">
            <thead>${colunas}</thead>
            <tbody>${itens.join('')}${removidos.join('')}</tbody>
        </table>
    </div>`

    return { documento, contrato, versaoMostrada, viva, guardada, anterior, alteracoes, fixo: orcamentoFixo(registro), cliente: dadosCliente, registro }
}

// O que vai para o cliente (PDF e anexo do e-mail) sai sem as marcações de alterações: elas são só para uso interno.
function documentoParaCliente(html) {
    const caixa = document.createElement('template')
    caixa.innerHTML = html
    caixa.content.querySelectorAll('.versao-item-removido, .orcamento-alteracoes-legenda').forEach(el => el.remove())
    caixa.content.querySelectorAll('.versao-item-novo').forEach(el => el.classList.remove('versao-item-novo'))
    caixa.content.querySelector('.orcamento-documento')?.classList.remove('sem-alteracoes')
    return caixa.innerHTML
}

async function orcamentoFinal(idOrcamento, emJanela, versao = null) {
    overlayAguarde()
    try {
        const { documento, versaoMostrada, viva, guardada, anterior, alteracoes, fixo } = await montarDocumentoOrcamento(idOrcamento, versao)
        const enviar = versaoMostrada.estado === 'enviada'
            ? `<button type="button" onclick="enviarVersaoPorEmail('${idOrcamento}', ${versaoMostrada.numero})">Enviar por e-mail</button>` : ''
        const barraVersao = `<div class="orcamento-versao-barra">
            <span>Versão <b>V${versaoMostrada.numero}</b> · ${escaparAtributo(rotuloVersao({ ...versaoMostrada, total: null }).split(' — ')[1] || '')}</span>
            ${anterior && alteracoes ? `<label class="orcamento-alteracoes-opcao"><input type="checkbox" checked
                onchange="this.closest('.tela-orcamento').querySelector('.orcamento-documento').classList.toggle('sem-alteracoes', !this.checked)">
                Mostrar alterações face à V${anterior.numero} <small>(só no ecrã; o PDF vai sem elas)</small></label>` : ''}
            ${!guardada && viva.estado !== 'enviada' && !fixo ? `<button type="button" onclick="fixarVersaoOrcamento('${idOrcamento}')">Marcar como enviada ao cliente</button>` : enviar}
        </div>`

        const elemento = `
            <div class="tela-orcamento">
                <div class="botao-flutuante">
                    <img src="imagens/pdf2.png" onclick="pdfOrcamento('${idOrcamento}', ${versaoMostrada.numero}, this)">
                </div>
                ${barraVersao}
                ${documento}
                <span class="id-orcamento">${idOrcamento}</span>
            </div>`

        if (emJanela) popup({ elemento, titulo: 'Orçamento' })
        else tela.innerHTML = elemento
    } catch (err) {
        console.error(err)
        popup({
            mensagem: versao != null && err?.message ? escaparAtributo(err.message) : 'Falha ao gerar o orçamento: Fale com o suporte.'
        })
    } finally {
        removerOverlay()
    }
}

function copiarEstilos(origem, destino) {
    const origemEls = origem.querySelectorAll('*')
    const destinoEls = destino.querySelectorAll('*')

    origemEls.forEach((elemento, indice) => {
        const estilo = getComputedStyle(elemento)
        const destinoEl = destinoEls[indice]

        for (const propriedade of estilo)
            destinoEl.style[propriedade] =
                estilo.getPropertyValue(propriedade)
    })
}

async function pdfOrcamento(idOrcamento, versao = null, botao = null) {
    try {
        overlayAguarde()

        const { contrato, snapshots } =
            await recuperarDado('dados_orcamentos', idOrcamento) || {}

        const nome = [
            contrato,
            versao ? `V${versao}` : null,
            snapshots?.cliente
        ]
            .filter(Boolean)
            .join('-')

        const html = documentoParaCliente((botao?.closest('.tela-orcamento') || document).querySelector('.orcamento-documento').outerHTML)

        await pdf({
            html,
            estilos: ['orcamentos'],
            nome
        })
    } catch (err) {
        console.error(err)
        popup({ mensagem: 'Falha ao gerar o PDF: Fale com o suporte.' })
    }
}

async function salvarDescricao(idOrcamento, idCampo, idAmbiente) {
    overlayAguarde()

    try {
        const descricaoExtra =
            document.getElementById('descricaoExtra')?.value || ''

        await enviar(
            `dados_orcamentos/${idOrcamento}/campos/${idCampo}/descricaoExtra`,
            descricaoExtra
        )

        await orcamentoFinal(idOrcamento)
        removerPopup()
    } finally {
        removerOverlay()
    }
}

// ---------------------------------------------------------------------------------------------
// Versões do orçamento (revisão 26/11/2026). Uma versão enviada ao cliente fica guardada e não muda;
// para alterar, escolhe-se a versão de origem e é criada a seguinte. O servidor (SCRIPTS/orcamentos-versoes.js)
// guarda as cópias e recusa alterações a versões enviadas.
// ---------------------------------------------------------------------------------------------
const OUTRO_MOTIVO_RECUSA = 'Outro motivo (especificar)'
// A mesma lista está em SCRIPTS/orcamentos-versoes.js (MOTIVOS_RECUSA).
const motivosRecusaOrcamento = {
    'Preço': ['Preço demasiado elevado', 'Encontrou proposta mais barata', 'Fora do orçamento disponível', 'Condições de pagamento não aceites'],
    'Concorrência': ['Optou por outra empresa'],
    'Prazo': ['Prazo de entrega/execução demasiado longo'],
    'Mapa de trabalhos': ['Não corresponde ao pretendido', 'Âmbito incompleto ou desadequado', 'Qualidade/especificações insuficientes'],
    'Decisão do cliente': ['Projeto adiado', 'Projeto cancelado', 'Deixou de precisar do serviço', 'Sem financiamento'],
    'Relação / Comunicação': ['Cliente sem resposta', 'Falta de confiança/referências', 'Insatisfeito com o atendimento'],
    'Outros': [OUTRO_MOTIVO_RECUSA]
}
const dicasRecusaOrcamento = {
    'Encontrou proposta mais barata': 'Indique nas observações o nome do concorrente ou o preço que o cliente aceitaria.',
    'Optou por outra empresa': 'Indique nas observações o nome do concorrente.'
}
let edicaoVersaoOrcamento = null

async function versoesOrcamentoApi(acao, dados = {}) {
    const { token } = JSON.parse(localStorage.getItem('acesso')) || {}
    const resposta = await fetchAutenticado(`${api}/orcamentos-versoes/${acao}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(dados)
    })
    if (!resposta) throw new Error('A sua sessão foi encerrada.')
    const resultado = await resposta.json().catch(() => null)
    if (!resposta.ok || resultado?.success !== true)
        throw new Error(resultado?.mensagem || resultado?.erro || `O servidor não confirmou a operação (HTTP ${resposta.status}).`)
    return resultado
}

const jsonOrcamento = valor => { if (typeof valor !== 'string') return valor; try { return JSON.parse(valor) } catch { return null } }
const dataVersao = ts => ts ? new Date(Number(ts)).toLocaleDateString('pt-PT') : ''

// Todas as versões, incluindo a que está em edição (que ainda pode não estar no histórico).
function listaVersoesOrcamento(orcamento) {
    const versoes = jsonOrcamento(orcamento?.versoes) || {}
    const atual = Number(orcamento?.versao_atual) || 1
    const lista = Object.values(versoes).filter(v => v && Number(v.numero))
        .map(v => ({ ...v, numero: Number(v.numero), viva: Number(v.numero) === atual }))
    if (!lista.some(v => v.viva)) lista.push({ numero: atual, estado: 'rascunho', viva: true })
    return lista.sort((a, b) => a.numero - b.numero)
}
function ultimaVersaoEnviada(lista) {
    const enviadas = lista.filter(v => v.estado === 'enviada')
    return enviadas.sort((a, b) => (Number(a.enviada_em) || 0) - (Number(b.enviada_em) || 0) || a.numero - b.numero).at(-1)?.numero ?? null
}
function rotuloVersao(v) {
    const estado = v.estado === 'enviada' ? `enviada a ${dataVersao(v.enviada_em)}` : v.viva ? 'rascunho em edição' : 'rascunho guardado'
    return `V${v.numero} — ${estado}${v.total != null ? ` · ${dinheiro(v.total)}` : ''}`
}
const orcamentoFixo = o => o?.em_obra === true || o?.status === 'Orçamento Adjudicado'

// Editar (cliente/ambientes), Ambientes e "Editar nova versão" passam por aqui: pergunta sempre a versão.
// Escolher uma enviada cria a seguinte; com novaVersao, cria sempre uma nova (também a partir do rascunho).
async function abrirEdicaoOrcamento(idOrcamento, destino = 'execucoes', novaVersao = false) {
    const continuar = () => destino === 'formulario' ? formularioOrcamento(idOrcamento) : execucoes(idOrcamento)
    overlayAguarde()
    try {
        const orcamento = await recuperarDado('dados_orcamentos', idOrcamento)
        if (!orcamento) throw new Error('Orçamento não encontrado.')
        const lista = listaVersoesOrcamento(orcamento)
        const viva = lista.find(v => v.viva)
        // Adjudicado/em obra: não há versões novas; explica em vez de abrir um ecrã onde guardar seria recusado.
        if (orcamentoFixo(orcamento)) {
            removerOverlay()
            const motivo = orcamento.em_obra === true
                ? 'Este orçamento está <b>em obra</b>'
                : 'Este orçamento está <b>adjudicado</b>'
            return popup({
                titulo: 'Versão fixa',
                mensagem: `${motivo}: a versão V${viva.numero} não pode ser alterada nem dar origem a uma nova versão.${orcamento.em_obra === true && orcamento.status !== 'Orçamento Adjudicado' ? '<br><br>Mudar o status não chega: a obra continua ativa com esta versão.' : ''}`,
                botoes: [{ texto: 'Abrir só para consulta', img: 'concluido', funcao: `removerTodosPopups(); ${destino === 'formulario' ? `formularioOrcamento('${idOrcamento}')` : `execucoes('${idOrcamento}')`}` }]
            })
        }
        const proxima = Math.max(...lista.map(v => v.numero)) + 1
        const padrao = viva.estado !== 'enviada' ? viva.numero : (ultimaVersaoEnviada(lista) ?? viva.numero)
        edicaoVersaoOrcamento = { idOrcamento, destino, viva: viva.numero, rascunho: viva.estado !== 'enviada' && !novaVersao, proxima, novaVersao }
        removerOverlay()
        popup({
            titulo: novaVersao ? 'Nova versão a partir de…' : 'Que versão quer editar?',
            elemento: `<div class="orcamento-versao-escolha">
                <p>As versões enviadas ao cliente ficam guardadas e não se alteram. Ao escolher uma delas, é criada a versão <b>V${proxima}</b>, uma cópia que pode editar.</p>
                <select class="orcamento-versao-select" onchange="notaVersaoEdicao(this)">
                    ${lista.map(v => `<option value="${v.numero}" ${v.numero === padrao ? 'selected' : ''}>${escaparAtributo(rotuloVersao(v))}</option>`).join('')}
                </select>
                <p class="orcamento-versao-nota"></p>
            </div>`,
            botoes: [{ texto: novaVersao ? `Criar V${proxima} e editar` : 'Editar', img: 'concluido', funcao: 'confirmarVersaoEdicao(this)' }]
        })
        notaVersaoEdicao(document.querySelector('.orcamento-versao-select'))
    } catch (erro) {
        console.error(erro)
        popup({ mensagem: escaparAtributo(erro.message || 'Não foi possível abrir o orçamento.') })
    } finally { removerOverlay() }
}

function notaVersaoEdicao(select) {
    const estado = edicaoVersaoOrcamento
    const nota = select?.closest('.orcamento-versao-escolha')?.querySelector('.orcamento-versao-nota')
    if (!estado || !nota) return
    const v = Number(select.value)
    nota.textContent = v === estado.viva && estado.rascunho
        ? `Continua a editar o rascunho V${v} (ainda não enviado ao cliente).`
        : `Será criada a versão V${estado.proxima} a partir da V${v}. A V${v} fica como está.`
}

async function confirmarVersaoEdicao(botao) {
    const estado = edicaoVersaoOrcamento
    const janela = botao?.closest('.popup')
    const v = Number(janela?.querySelector('.orcamento-versao-select')?.value)
    if (!estado || !v) return
    overlayAguarde()
    try {
        if (!(v === estado.viva && estado.rascunho))
            await versoesOrcamentoApi('nova', { id: estado.idOrcamento, base: v, forcar: estado.novaVersao === true })
        if (janela) removerPopup(janela.id)
        edicaoVersaoOrcamento = null
        if (estado.destino === 'formulario') await formularioOrcamento(estado.idOrcamento)
        else await execucoes(estado.idOrcamento)
    } catch (erro) {
        popup({ mensagem: escaparAtributo(erro.message) })
    } finally { removerOverlay() }
}

async function fixarVersaoOrcamento(idOrcamento, pelaLista = false) {
    overlayAguarde()
    try {
        const orcamento = await recuperarDado('dados_orcamentos', idOrcamento)
        const viva = listaVersoesOrcamento(orcamento).find(v => v.viva)
        // Pela lista (status Enviado) com a versão já enviada: só muda o status.
        if (viva.estado === 'enviada' && pelaLista) return guardarStatusOrcamento(idOrcamento, { status: 'Orçamento Enviado' })
        if (viva.estado === 'enviada') return popup({ mensagem: `A versão V${viva.numero} já foi marcada como enviada ao cliente.` })
        popup({
            titulo: 'Enviar ao cliente',
            mensagem: `Marcar a versão <b>V${viva.numero}</b> como enviada ao cliente?<br><br>Depois de enviada, fica guardada e não pode ser alterada. Para mudanças, será criada uma nova versão a partir dela.`,
            botoes: [{ texto: 'Marcar como enviada', img: 'concluido', funcao: `confirmarFixarVersaoOrcamento('${idOrcamento}', this, ${pelaLista})` }]
        })
    } catch (erro) {
        popup({ mensagem: escaparAtributo(erro.message || 'Não foi possível consultar o orçamento.') })
    } finally { removerOverlay() }
}

async function confirmarFixarVersaoOrcamento(idOrcamento, botao, pelaLista = false) {
    overlayAguarde()
    try {
        // Pela lista: o status passa a Enviado mesmo vindo de outro (ex.: Recusado); senão, o servidor só o muda a partir de Em Análise.
        const { versao_atual, status } = pelaLista
            ? await versoesOrcamentoApi('status', { id: idOrcamento, status: 'Orçamento Enviado' })
            : await versoesOrcamentoApi('fixar', { id: idOrcamento })
        const janela = botao?.closest('.popup')
        if (janela) removerPopup(janela.id)
        if (status) atualizarSelectStatusOrcamento(idOrcamento, status)
        if (document.querySelector('.execucoes')) await execucoes(idOrcamento)
        else if (document.querySelector('.tela-orcamento') && !document.querySelector('.popup .tela-orcamento')) await orcamentoFinal(idOrcamento)
        else if (document.getElementById('bodyOrcamentos')) await paginacao()
        sugerirEmailVersaoOrcamento(idOrcamento, versao_atual)
    } catch (erro) {
        popup({ mensagem: escaparAtributo(erro.message) })
    } finally { removerOverlay() }
}

// Depois de marcar como enviada (revisão 06/12/2026): propõe enviar logo essa versão ao cliente pela Central de E-mails.
function sugerirEmailVersaoOrcamento(idOrcamento, versao) {
    popup({
        titulo: 'Versão enviada',
        imagem: 'imagens/concluido.png',
        mensagem: `A versão <b>V${versao}</b> ficou marcada como enviada ao cliente.<br><br>Quer enviá-la agora por e-mail? O PDF desta versão vai em anexo e pode rever a mensagem antes de enviar.`,
        botoes: [{ texto: 'Escrever e-mail', img: 'concluido', fechar: true, funcao: `enviarVersaoPorEmail('${idOrcamento}', ${versao})` }]
    })
}

// Abre a Central de E-mails com o e-mail do cliente, o assunto e o PDF da versão (com as alterações face à anterior).
async function enviarVersaoPorEmail(idOrcamento, versao) {
    if (typeof window.escreverEmail !== 'function') return popup({ mensagem: 'A Central de E-mails não está disponível.' })
    if (typeof centralAcessosAtiva === 'function' && centralAcessosAtiva() && !pode('emails.ver'))
        return popup({ mensagem: 'Não tem acesso à Central de E-mails. Peça à administração na Central de Acessos.' })
    overlayAguarde()
    try {
        const { documento, contrato, cliente, versaoMostrada } = await montarDocumentoOrcamento(idOrcamento, versao)
        const ficheiro = await pdf({ html: documentoParaCliente(documento), estilos: ['orcamentos'], nome: [contrato, `V${versaoMostrada.numero}`, cliente.nome].filter(Boolean).join('-'), devolver: true })
        if (!ficheiro) return
        removerTodosPopups()
        const esc = v => escaparAtributo(v ?? '')
        await window.escreverEmail({
            to: cliente.email ? [cliente.email] : [],
            subject: `Orçamento ${contrato} · versão V${versaoMostrada.numero}`,
            html: `<p>Olá${cliente.nome ? ` ${esc(cliente.nome)}` : ''},</p>
                <p>Segue em anexo o orçamento <b>${esc(contrato)}</b>, versão <b>V${versaoMostrada.numero}</b>.</p>
                <p>Ficamos ao dispor para qualquer esclarecimento.</p>
                <p>Com os melhores cumprimentos,<br>${esc(acesso?.nome_completo || acesso?.nome || '')}<br>Reconstrular</p>`,
            files: [ficheiro]
        })
        if (!cliente.email) popup({ mensagem: 'O cliente não tem e-mail no cadastro: indique o destinatário em <b>Para</b>.' })
    } catch (erro) {
        console.error(erro)
        popup({ mensagem: escaparAtributo(erro.message || 'Não foi possível preparar o e-mail.') })
    } finally { removerOverlay() }
}

// Barra no ecrã de serviços: que versão está a ser editada e se ainda pode mudar.
async function mostrarVersaoExecucoes(idOrcamento) {
    const orcamento = await recuperarDado('dados_orcamentos', idOrcamento).catch(() => null)
    const rodape = document.querySelector('.execucoes .execucoes-rodape')
    if (!orcamento || !rodape) return
    const viva = listaVersoesOrcamento(orcamento).find(v => v.viva)
    const fixo = orcamentoFixo(orcamento)
    const enviada = viva.estado === 'enviada'
    const acao = fixo ? '' : enviada
        ? `<button type="button" onclick="abrirEdicaoOrcamento('${idOrcamento}', 'execucoes', true)">Criar nova versão</button>`
        : `<button type="button" onclick="fixarVersaoOrcamento('${idOrcamento}')">Marcar como enviada ao cliente</button>`
    rodape.querySelector('.execucoes-versao')?.remove()
    rodape.insertAdjacentHTML('afterbegin', `<div class="execucoes-versao ${fixo || enviada ? 'fixa' : ''}">
        <span>Versão <b>V${viva.numero}</b> · ${fixo ? 'adjudicada — os serviços não podem ser alterados' : enviada ? 'enviada ao cliente — só leitura' : 'rascunho em edição'}</span>${acao}</div>`)
}

function atualizarSelectStatusOrcamento(idOrcamento, status) {
    document.querySelectorAll(`select.orcamento-status[data-orcamento="${idOrcamento}"]`).forEach(select => {
        select.value = status
        select.dataset.status = status
        select.className = `orcamento-status ${statusOrcamento[status] || ''}`
    })
}

async function guardarStatusOrcamento(idOrcamento, dados, botao = null) {
    overlayAguarde()
    try {
        const antes = dados.status === 'Em Análise' ? await recuperarDado('dados_orcamentos', idOrcamento).catch(() => null) : null
        const resultado = await versoesOrcamentoApi('status', { id: idOrcamento, ...dados })
        const janela = botao?.closest('.popup')
        if (janela) removerPopup(janela.id)
        atualizarSelectStatusOrcamento(idOrcamento, resultado?.status ?? dados.status)
        await paginacao()
        // Voltar a Em Análise com a versão fixa cria a seguinte no servidor: avisa qual ficou em edição.
        if (antes && resultado?.versao_atual > (Number(antes.versao_atual) || 1))
            popup({ mensagem: `Orçamento reaberto: foi criada a versão <b>V${resultado.versao_atual}</b> para edição. As versões anteriores ficam como estavam.` })
    } catch (erro) {
        popup({ mensagem: escaparAtributo(erro.message) })
    } finally { removerOverlay() }
}

// Aceite: escolher a versão aceite pelo cliente. Adjudicado: usa a versão aceite (ou pede-a). Recusado: motivo.
async function popupStatusOrcamento(idOrcamento, status) {
    overlayAguarde()
    try {
        const orcamento = await recuperarDado('dados_orcamentos', idOrcamento)
        if (!orcamento) throw new Error('Orçamento não encontrado.')
        if (status === 'Orçamento Recusado') return popupRecusaOrcamento(idOrcamento)

        const lista = listaVersoesOrcamento(orcamento)
        const aceite = Number(orcamento.versao_aceite) || null
        const aceiteValida = aceite && lista.some(v => v.numero === aceite && v.estado === 'enviada')
        if (status === 'Orçamento Adjudicado' && aceiteValida && orcamento.status === 'Orçamento Aceite') {
            return popup({
                titulo: 'Orçamento Adjudicado',
                mensagem: `Será adjudicada a versão <b>V${aceite}</b>, aceite pelo cliente.<br><br>É esta versão que gera o Checklist, o Alinhamento e o Cronograma em Obras.`,
                botoes: [{ texto: 'Adjudicar', img: 'concluido', funcao: `guardarStatusOrcamento('${idOrcamento}', { status: 'Orçamento Adjudicado', versao: ${aceite} }, this)` }]
            })
        }
        const opcoes = lista.filter(v => v.estado === 'enviada' || v.viva)
        const padrao = (aceiteValida ? aceite : null) ?? ultimaVersaoEnviada(lista) ?? lista.find(v => v.viva).numero
        const pergunta = status === 'Orçamento Aceite'
            ? 'Que versão foi aceite pelo cliente?'
            : 'Que versão foi adjudicada? É essa versão que gera o Checklist, o Alinhamento e o Cronograma em Obras.'
        popup({
            titulo: status,
            elemento: `<div class="orcamento-versao-escolha">
                <p>${pergunta}</p>
                <select class="orcamento-versao-select">
                    ${opcoes.map(v => `<option value="${v.numero}" ${v.numero === padrao ? 'selected' : ''}>${escaparAtributo(rotuloVersao(v))}${v.estado !== 'enviada' ? ' (fica marcada como enviada)' : ''}</option>`).join('')}
                </select>
            </div>`,
            botoes: [{ texto: 'Confirmar', img: 'concluido', funcao: `confirmarStatusVersaoOrcamento('${idOrcamento}', '${statusOrcamento[status]}', this)` }]
        })
    } catch (erro) {
        popup({ mensagem: escaparAtributo(erro.message || 'Não foi possível consultar o orçamento.') })
    } finally { removerOverlay() }
}

function confirmarStatusVersaoOrcamento(idOrcamento, chaveStatus, botao) {
    const status = Object.keys(statusOrcamento).find(s => statusOrcamento[s] === chaveStatus)
    const versao = Number(botao?.closest('.popup')?.querySelector('.orcamento-versao-select')?.value)
    if (!status || !versao) return
    return guardarStatusOrcamento(idOrcamento, { status, versao }, botao)
}

function popupRecusaOrcamento(idOrcamento) {
    popup({
        titulo: 'Orçamento Recusado',
        elemento: `<div class="orcamento-recusa">
            <label>Motivo da recusa
                <select class="recusa-motivo" onchange="motivoRecusaAlterado(this)">
                    <option value="">Selecione</option>
                    ${Object.entries(motivosRecusaOrcamento).map(([categoria, motivos]) => `<optgroup label="${escaparAtributo(categoria)}">
                        ${motivos.map(m => `<option>${escaparAtributo(m)}</option>`).join('')}</optgroup>`).join('')}
                </select>
            </label>
            <p class="recusa-dica" hidden></p>
            <label class="recusa-outro" hidden>Qual o motivo? (obrigatório)
                <input type="text" maxlength="500">
            </label>
            <label>Observações (facultativo)
                <textarea class="recusa-observacoes" rows="3" maxlength="2000" placeholder="Ex.: nome do concorrente ou preço que o cliente aceitaria"></textarea>
            </label>
            <p class="recusa-erro" role="status"></p>
        </div>`,
        botoes: [{ texto: 'Guardar recusa', img: 'concluido', funcao: `confirmarRecusaOrcamento('${idOrcamento}', this)` }]
    })
}

function motivoRecusaAlterado(select) {
    const caixa = select.closest('.orcamento-recusa')
    const dica = caixa.querySelector('.recusa-dica')
    dica.textContent = dicasRecusaOrcamento[select.value] || ''
    dica.hidden = !dica.textContent
    caixa.querySelector('.recusa-outro').hidden = select.value !== OUTRO_MOTIVO_RECUSA
}

function confirmarRecusaOrcamento(idOrcamento, botao) {
    const caixa = botao?.closest('.popup')?.querySelector('.orcamento-recusa')
    if (!caixa) return
    const motivo = caixa.querySelector('.recusa-motivo').value
    const outro = caixa.querySelector('.recusa-outro input').value.trim()
    const observacoes = caixa.querySelector('.recusa-observacoes').value.trim()
    const erro = caixa.querySelector('.recusa-erro')
    if (!motivo) return erro.textContent = 'Escolha o motivo da recusa.'
    if (motivo === OUTRO_MOTIVO_RECUSA && !outro) return erro.textContent = 'Especifique o outro motivo.'
    erro.textContent = ''
    return guardarStatusOrcamento(idOrcamento, { status: 'Orçamento Recusado', recusa: { motivo, outro, observacoes } }, botao)
}

// Conteúdo de cada coluna dos "Documentos do orçamento" (versões, versão aceite/adjudicada e motivo da recusa).
function infoDocumentosOrcamento(orcamento) {
    const { id, status, recusa: recusaBruta } = orcamento || {}
    const lista = listaVersoesOrcamento(orcamento)
    const ultima = ultimaVersaoEnviada(lista)
    const viva = lista.find(v => v.viva)
    const chip = (v, extra = '') => `<button type="button" class="versao-chip ${v.estado === 'enviada' ? 'versao-enviada' : 'versao-rascunho'} ${v.numero === ultima ? 'versao-ultima' : ''}"
        title="${escaparAtributo(rotuloVersao(v))}" onclick="orcamentoFinal('${id}', true, ${v.viva && v.estado !== 'enviada' ? 'null' : v.numero})">V${v.numero}${extra}</button>`
    // Texto das opções do dropdown (sem "·", que nas listas do sistema parecia um carácter estranho).
    const estadoVersaoTexto = v => v.numero === ultima ? `última enviada${v.enviada_em ? `, ${dataVersao(v.enviada_em)}` : ''}`
        : v.estado === 'enviada' ? `enviada${v.enviada_em ? ` a ${dataVersao(v.enviada_em)}` : ''}` : v.viva ? 'em edição' : 'rascunho'
    const etiqueta = v => v.numero === ultima ? ' · última enviada' : v.estado !== 'enviada' ? (v.viva ? ' · em edição' : ' · rascunho') : ''
    const aceite = lista.find(v => v.numero === Number(orcamento?.versao_aceite))
    const recusa = jsonOrcamento(recusaBruta)
    // Versões num dropdown (revisão 06/12/2026): escolher abre essa versão; a lista volta ao resumo.
    const abrirVersao = v => v.viva && v.estado !== 'enviada' ? 'null' : v.numero
    const seletor = `<select class="versoes-select" aria-label="Versões do orçamento"
            onchange="if (this.value) { orcamentoFinal('${id}', true, this.value === 'viva' ? null : Number(this.value)); this.value = '' }">
            <option value="">${lista.length} ${lista.length > 1 ? 'versões' : 'versão'} — V${viva.numero} (${estadoVersaoTexto(viva)})</option>
            ${lista.map(v => `<option value="${abrirVersao(v) === 'null' ? 'viva' : v.numero}">V${v.numero} (${estadoVersaoTexto(v)})</option>`).join('')}
        </select>`
    const enviada = lista.find(v => v.numero === ultima)
    return {
        orcamento_enviado: enviada ? `<div class="versoes-lista">${chip(enviada, ' · última enviada')}</div>
            <button type="button" class="versao-fixar versao-email" onclick="enviarVersaoPorEmail('${id}', ${enviada.numero})">Enviar V${enviada.numero} por e-mail</button>` : '',
        em_analise: `${seletor}
            ${viva.estado !== 'enviada' && !orcamentoFixo(orcamento) ? `<button type="button" class="versao-fixar" onclick="fixarVersaoOrcamento('${id}')">Marcar V${viva.numero} como enviada</button>` : ''}
            ${!orcamentoFixo(orcamento) ? `<button type="button" class="versao-fixar versao-nova" onclick="abrirEdicaoOrcamento('${id}', 'execucoes', true)">Editar nova versão</button>` : ''}`,
        orcamento_aceite: ['Orçamento Aceite', 'Orçamento Adjudicado'].includes(status) && aceite ? `<div class="versoes-lista">${chip(aceite, ' · aceite')}</div>` : '',
        orcamento_adjudicado: status === 'Orçamento Adjudicado' && aceite ? `<div class="versoes-lista">${chip(aceite, ' · adjudicada')}</div>` : '',
        orcamento_recusado: status === 'Orçamento Recusado' && recusa?.motivo ? `<div class="recusa-resumo">
            <b>${escaparAtributo(recusa.categoria ? `${recusa.categoria}: ` : '')}${escaparAtributo(recusa.motivo === OUTRO_MOTIVO_RECUSA ? recusa.outro || recusa.motivo : recusa.motivo)}</b>
            ${recusa.observacoes ? `<small>${escaparAtributo(recusa.observacoes)}</small>` : ''}</div>` : ''
    }
}
