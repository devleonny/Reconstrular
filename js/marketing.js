// Marketing: ligar o Instagram e a página do Facebook da empresa, criar as publicações (angariar clientes, angariar
// parceiros e feed), publicar já ou agendar (o servidor publica sozinho à hora marcada), histórico e avaliação do desempenho.
const Marketing = (() => {
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
    const estado = { conta: null, publicacoes: [], editando: null, tipo: null, foto: null, ultimaGerada: '', filtros: { tipo: '', rede: '', estado: '' }, periodo: 90 }
    const ESTADOS = { rascunho: 'Rascunho', agendada: 'Agendada', a_publicar: 'A publicar…', publicada: 'Publicada', erro: 'Erro ao publicar' }
    const TIPOS = {
        angariar_cliente: { nome: 'Angariar clientes', novo: 'Nova publicação para clientes' },
        vaga_parceiro: { nome: 'Angariar parceiros', novo: 'Nova vaga de parceiro' },
        feed: { nome: 'Feed', novo: 'Nova publicação para o feed' }
    }
    const REDES = { instagram: 'Instagram', facebook: 'Facebook' }
    const METRICAS = [['views', 'Visualizações'], ['reach', 'Alcance'], ['likes', 'Gostos'], ['comments', 'Comentários'], ['saved', 'Guardados'], ['shares', 'Partilhas']]
    const IG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".6" fill="currentColor"/></svg>'
    const FB = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14 8.5V6.8c0-.8.2-1.3 1.4-1.3H17V2.3C16.7 2.2 15.6 2 14.4 2 11.8 2 10 3.6 10 6.5v2H7.3v3.6H10V22h4v-9.9h2.8l.4-3.6Z"/></svg>'
    const ICONE = { instagram: IG, facebook: FB }

    async function pedir(caminho, metodo = 'GET', corpo) {
        const resposta = await fetchAutenticado(`${api}/marketing${caminho}`, {
            method: metodo,
            headers: { Authorization: `Bearer ${acesso.token}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
            ...(corpo ? { body: JSON.stringify(corpo) } : {})
        })
        if (!resposta) throw new Error('Sessão encerrada.')
        const dados = await resposta.json().catch(() => ({}))
        if (!resposta.ok) throw new Error(dados?.mensagem || (resposta.status === 404 ? 'O Marketing ainda não está disponível no servidor.' : `Falha (${resposta.status}).`))
        return dados
    }
    const falha = erro => { removerOverlay(); popup({ titulo: 'Marketing', mensagem: esc(erro.message) }) }
    const data = v => v ? new Date(v).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
    const numero = v => Number(v || 0).toLocaleString('pt-PT')
    const percentagem = v => `${(v * 100).toLocaleString('pt-PT', { maximumFractionDigits: 1 })} %`
    const titulo = p => (p.tipo === 'vaga_parceiro' ? p.dados?.especialidade : p.dados?.titulo) || (p.tipo === 'feed' ? String(p.legenda || '').split('\n')[0].slice(0, 60) : '') || 'Sem título'
    const contaLigada = () => estado.conta?.conta || null
    const redeLigada = rede => !!contaLigada()?.[rede]

    async function carregar() {
        const [conta, publicacoes] = await Promise.all([pedir('/instagram/conta'), pedir('/publicacoes')])
        estado.conta = conta
        estado.publicacoes = publicacoes
    }

    // ---------- Histórico (tela principal) ----------
    async function tela() {
        try {
            overlayAguarde()
            document.querySelector('[name="titulo"]').textContent = 'Marketing · Histórico'
            await carregar()
            tela_render()
        } catch (erro) { falha(erro) } finally { removerOverlay() }
    }

    function cartaoConta() {
        const { configurado } = estado.conta || {}
        const c = contaLigada()
        if (!configurado) return `
            <section class="mkt-conta mkt-conta-aviso">
                <div class="mkt-conta-icone">${IG}</div>
                <div><b>Ligação à Meta ainda não configurada no servidor</b>
                <p>Falta indicar no servidor o ID e a chave secreta da app da Meta (Meta for Developers). Fale com o suporte.</p></div>
            </section>`
        const linha = rede => {
            const r = c?.[rede]
            const nome = rede === 'instagram' ? r && `@${r.username}` : r?.nome
            return `<div class="mkt-rede ${r ? 'mkt-rede-ok' : ''}">
                ${r?.foto ? `<img class="mkt-avatar" src="${esc(r.foto)}" alt="">` : `<span class="mkt-rede-icone mkt-${rede}">${ICONE[rede]}</span>`}
                <div><b>${REDES[rede]}</b><small>${r ? esc(nome) : 'Não ligado'}</small></div>
            </div>`
        }
        return `
            <section class="mkt-conta">
                <div class="mkt-redes">${linha('instagram')}${linha('facebook')}</div>
                <div class="mkt-conta-texto">
                    ${c ? `<p>Ligadas${c.ligado_por ? ` por ${esc(c.ligado_por)}` : ''} em ${esc(data(c.ligado_em))}.
                        ${!c.instagram || !c.facebook ? ' Para acrescentar a rede que falta, carregue em <b>Ligar de novo</b> e escolha-a na Meta.' : ''}</p>`
                    : '<p>Clique em <b>Ligar contas</b>, entre com a conta da Meta da empresa e escolha o Instagram e a página do Facebook. Depois disso as publicações saem daqui diretamente.</p>'}
                </div>
                <button type="button" class="mkt-botao-ig" onclick="Marketing.ligar()">${IG}<span>${c ? 'Ligar de novo' : 'Ligar contas'}</span></button>
                ${c ? '<button type="button" class="mkt-botao-sec" onclick="Marketing.desligar()">Desligar</button>' : ''}
            </section>`
    }

    function blocoMetricas(rede, r) {
        const m = r?.metricas || {}
        const lista = METRICAS.filter(([k]) => m[k] !== undefined).slice(0, 3)
        return `<div class="mkt-metricas">
            <span class="mkt-metricas-rede mkt-${rede}" title="${REDES[rede]}">${ICONE[rede]}</span>
            ${lista.map(([k, n]) => `<span><b>${numero(m[k])}</b><small>${n}</small></span>`).join('')
            || '<small class="mkt-cinza">As métricas aparecem algumas horas depois de publicar.</small>'}
        </div>`
    }

    function cartaoPublicacao(p) {
        const parcial = !!(p.instagram || p.facebook)
        const ligacoes = ['instagram', 'facebook'].filter(r => p[r]?.permalink)
            .map(r => `<a class="mkt-botao-sec" href="${esc(p[r].permalink)}" target="_blank" rel="noopener">Ver no ${REDES[r]}</a>`).join('')
        let acoes = ''
        if (p.estado === 'publicada') acoes = `${ligacoes}<button type="button" class="mkt-botao-sec" onclick="Marketing.metricas('${p.id}')">Atualizar métricas</button>`
        else if (p.estado === 'agendada') acoes = `<button type="button" class="mkt-botao-sec" onclick="Marketing.editar('${p.id}')">Editar</button>
            <button type="button" class="mkt-botao-sec" onclick="Marketing.desagendar('${p.id}')">Cancelar agendamento</button>`
        else if (p.estado === 'erro' && parcial) acoes = `${ligacoes}<button type="button" class="mkt-botao" onclick="Marketing.tentarDeNovo('${p.id}')">Tentar de novo</button>`
        else if (p.estado !== 'a_publicar') acoes = `<button type="button" class="mkt-botao-sec" onclick="Marketing.editar('${p.id}')">Editar</button>
            <button type="button" class="mkt-botao-sec mkt-perigo" onclick="Marketing.eliminar('${p.id}')">Eliminar</button>`
        const quando = p.estado === 'agendada' ? `<small class="mkt-agendada-em">Sai em ${esc(data(p.agendado_para))}</small>`
            : `<small class="mkt-cinza">${p.publicado_em ? `Publicada em ${esc(data(p.publicado_em))}` : `Criada em ${esc(data(p.criado_em))}`}${p.publicado_por || p.criado_por ? ` · ${esc(p.publicado_por || p.criado_por)}` : ''}</small>`
        return `
            <article class="mkt-pub">
                ${p.imagem ? `<img src="${esc(p.imagem)}" alt="" loading="lazy" onclick="Marketing.editar('${p.id}')">` : '<div class="mkt-pub-sem"></div>'}
                <div class="mkt-pub-corpo">
                    <div class="mkt-pub-topo"><b>${esc(titulo(p))}</b><span class="mkt-etiqueta mkt-${esc(p.estado)}">${esc(ESTADOS[p.estado] || p.estado)}</span></div>
                    <div class="mkt-pub-info">
                        <span class="mkt-etiqueta mkt-tipo">${esc(TIPOS[p.tipo]?.nome || p.tipo)}</span>
                        ${(p.redes || []).map(r => `<span class="mkt-chip-rede mkt-${r} ${p[r] ? 'mkt-feito' : ''}" title="${REDES[r]}${p[r] ? ' · publicada' : ''}">${ICONE[r]}</span>`).join('')}
                    </div>
                    ${p.dados?.zona ? `<small class="mkt-cinza">${esc(p.dados.zona)}</small>` : ''}
                    ${p.estado === 'erro' && p.erro ? `<small class="mkt-erro">${esc(p.erro)}</small>` : ''}
                    ${quando}
                    ${['instagram', 'facebook'].filter(r => p[r]).map(r => blocoMetricas(r, p[r])).join('')}
                    <div class="mkt-pub-acoes">${acoes}</div>
                </div>
            </article>`
    }

    function tela_render() {
        const { tipo, rede, estado: est } = estado.filtros
        const pubs = estado.publicacoes.filter(p => (!tipo || p.tipo === tipo) && (!rede || p.redes?.includes(rede)) && (!est || p.estado === est))
        const agendadas = estado.publicacoes.filter(p => p.estado === 'agendada').length
        const opcoes = (lista, atual, todos) => `<option value="">${todos}</option>` + Object.entries(lista).map(([k, v]) => `<option value="${k}" ${k === atual ? 'selected' : ''}>${esc(v.nome || v)}</option>`).join('')
        document.querySelector('.tela').innerHTML = `
            <div class="mkt">
                ${cartaoConta()}
                <div class="mkt-barra">
                    ${Object.entries(TIPOS).map(([k, t]) => `<button type="button" class="mkt-botao" onclick="Marketing.nova('${k}')">+ ${esc(t.nome)}</button>`).join('')}
                    <button type="button" class="mkt-botao-sec" onclick="Marketing.avaliacao()">Avaliação</button>
                </div>
                <div class="mkt-barra mkt-filtros" onchange="Marketing.filtrar(this)">
                    <select name="tipo" aria-label="Tipo">${opcoes(TIPOS, tipo, 'Todos os tipos')}</select>
                    <select name="rede" aria-label="Rede">${opcoes(REDES, rede, 'Todas as redes')}</select>
                    <select name="estado" aria-label="Estado">${opcoes(ESTADOS, est, 'Todos os estados')}</select>
                    <span class="mkt-cinza">${pubs.length} de ${estado.publicacoes.length} publicações${agendadas ? ` · ${agendadas} agendada${agendadas > 1 ? 's' : ''}` : ''}</span>
                    ${estado.publicacoes.some(p => p.instagram || p.facebook) ? '<button type="button" class="mkt-botao-sec mkt-direita" onclick="Marketing.metricas()">Atualizar métricas</button>' : ''}
                </div>
                ${pubs.length ? `<div class="mkt-lista">${pubs.map(cartaoPublicacao).join('')}</div>`
                : `<p class="mkt-vazio">${estado.publicacoes.length ? 'Nenhuma publicação com estes filtros.' : 'Ainda não há publicações. Crie a primeira com os botões acima.'}</p>`}
            </div>`
    }

    function filtrar(barra) {
        for (const s of barra.querySelectorAll('select')) estado.filtros[s.name] = s.value
        tela_render()
    }

    // ---------- Ligar / desligar contas ----------
    let janelaLigacao = null, vigia = null
    async function ligar() {
        // A janela abre já no clique (os navegadores bloqueiam janelas abertas depois de um pedido ao servidor).
        janelaLigacao = window.open('', 'instagram-ligacao', 'width=520,height=720')
        try {
            const { url } = await pedir('/instagram/ligar')
            if (janelaLigacao && !janelaLigacao.closed) janelaLigacao.location.href = url
            else window.location.href = url
            clearInterval(vigia)
            vigia = setInterval(() => { if (!janelaLigacao || janelaLigacao.closed) { clearInterval(vigia); tela() } }, 1000)
        } catch (erro) { janelaLigacao?.close(); falha(erro) }
    }
    window.addEventListener('message', evento => {
        if (evento.data?.tipo !== 'instagram-ligacao') return
        clearInterval(vigia)
        if (document.querySelector('.mkt')) tela()
        if (evento.data.ok) balaoNotificacao({ imagem: 'imagens/concluido.png', usuario: 'Marketing', status: 'Contas ligadas com sucesso', tempo: 6 })
    })

    function desligar() {
        popup({
            titulo: 'Desligar Instagram e Facebook',
            mensagem: 'O Reconstrular deixa de poder publicar e de ler as métricas destas contas, e as publicações agendadas vão falhar. As publicações já feitas continuam nas redes.',
            botoes: [{ texto: 'Desligar', img: 'cancel', funcao: 'Marketing.confirmarDesligar()', fechar: true }]
        })
    }
    async function confirmarDesligar() {
        try { await pedir('/instagram/conta', 'DELETE'); await tela() } catch (erro) { falha(erro) }
    }

    // ---------- Editor ----------
    const hashtag = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]/g, '').toLowerCase()
    const listaLinhas = v => String(v || '').split('\n').map(l => l.replace(/^[-•*\s]+/, '').trim()).filter(Boolean)

    function legendaPadrao(tipo, d) {
        if (tipo === 'feed') return '\n\n#reconstrular #obras #remodelacao #portugal'
        if (tipo === 'angariar_cliente') {
            const servicos = listaLinhas(d.servicos)
            return [
                `🏠 ${d.titulo || ''}`,
                d.zona ? `📍 ${d.zona}` : '',
                d.descricao ? `\n${d.descricao}` : '',
                servicos.length ? `\n${servicos.map(s => `✅ ${s}`).join('\n')}` : '',
                `\n⭐ ${d.destaque || 'Orçamento gratuito'}`,
                `📩 Peça o seu orçamento: ${d.contacto || 'envie-nos mensagem'}`,
                `\n#reconstrular #obras #remodelacao #orcamento #casa #portugal${hashtag(d.titulo) ? ` #${hashtag(d.titulo).slice(0, 30)}` : ''}`
            ].filter(Boolean).join('\n')
        }
        const requisitos = listaLinhas(d.requisitos)
        const tag = hashtag(d.especialidade)
        return [
            `🔨 Procuramos parceiros: ${d.especialidade || ''}`,
            d.zona ? `📍 ${d.zona}` : '',
            d.descricao ? `\n${d.descricao}` : '',
            requisitos.length ? `\n${requisitos.map(r => `✅ ${r}`).join('\n')}` : '',
            `\n📩 Candidate-se: ${d.contacto || 'envie-nos mensagem'}`,
            `\n#reconstrular #obras #remodelacao #parceiros #trabalho #portugal${tag ? ` #${tag}` : ''}`
        ].filter(Boolean).join('\n')
    }

    function nova(tipo = 'vaga_parceiro') { editor(TIPOS[tipo] ? tipo : 'vaga_parceiro', null) }
    function editar(id) {
        const p = estado.publicacoes.find(x => x.id === id)
        if (!p) return
        const link = p.instagram?.permalink || p.facebook?.permalink
        if (p.instagram || p.facebook || p.estado === 'publicada' || p.estado === 'a_publicar') { if (link) window.open(link, '_blank', 'noopener'); return }
        editor(p.tipo, p)
    }

    // Hora local do aparelho no formato do <input type="datetime-local">.
    const paraInput = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16) }

    async function editor(tipo, p) {
        try {
            if (!estado.conta) { overlayAguarde(); await carregar() }
        } catch (erro) { return falha(erro) } finally { removerOverlay() }
        if (tipo === 'vaga_parceiro' && typeof especialidades !== 'undefined' && !especialidades) {
            try { especialidades = (await pesquisarDB({ base: 'especialidades' }))?.resultados || [] } catch { especialidades = [] }
        }
        estado.tipo = tipo
        estado.editando = p ? { ...p } : null
        estado.foto = null
        const d = p?.dados || {}
        const legendaManual = tipo === 'feed' || (p && p.legenda && p.legenda !== legendaPadrao(tipo, d))
        const redesPadrao = ['instagram', 'facebook'].filter(redeLigada)
        const redes = p?.redes || (redesPadrao.length ? redesPadrao : ['instagram'])
        estado.ultimaGerada = p ? JSON.stringify({ tipo, dados: d, legenda: p.legenda, redes: p.redes }) : ''
        document.querySelector('[name="titulo"]').textContent = `Marketing · ${TIPOS[tipo].nome}`
        const campo = (rotulo, html, ajuda = '') => `<label class="mkt-campo"><span>${rotulo}</span>${html}${ajuda ? `<small>${ajuda}</small>` : ''}</label>`
        const nomes = [...new Set((typeof especialidades !== 'undefined' && especialidades || []).map(e => e.nome).filter(Boolean))].sort((a, b) => a.localeCompare(b))

        let campos = ''
        if (tipo === 'vaga_parceiro') campos = `
            ${campo('Especialidade *', `<input name="especialidade" list="mkt-especialidades" maxlength="60" value="${esc(d.especialidade)}" placeholder="Ex.: Canalizador" required>
                <datalist id="mkt-especialidades">${nomes.map(n => `<option value="${esc(n)}">`).join('')}</datalist>`)}
            ${campo('Zona', `<input name="zona" maxlength="80" value="${esc(d.zona)}" placeholder="Ex.: Setúbal e Lisboa">`)}
            ${campo('Descrição', `<textarea name="descricao" rows="2" maxlength="260" placeholder="Uma frase sobre o trabalho">${esc(d.descricao)}</textarea>`)}
            ${campo('Requisitos', `<textarea name="requisitos" rows="4" maxlength="600" placeholder="Um por linha (até 5 aparecem na imagem)">${esc(d.requisitos)}</textarea>`)}
            ${campo('Contacto para candidatura', `<input name="contacto" maxlength="80" value="${esc(d.contacto)}" placeholder="Telefone, e-mail ou 'Envie-nos mensagem'">`)}`
        else if (tipo === 'angariar_cliente') campos = `
            ${campo('Título *', `<input name="titulo" maxlength="60" value="${esc(d.titulo)}" placeholder="Ex.: Remodelação de casas de banho" required>`)}
            ${campo('Destaque', `<input name="destaque" maxlength="30" value="${esc(d.destaque)}" placeholder="Orçamento gratuito">`, 'Aparece na etiqueta laranja da imagem.')}
            ${campo('Zona', `<input name="zona" maxlength="80" value="${esc(d.zona)}" placeholder="Ex.: Setúbal e Lisboa">`)}
            ${campo('Descrição', `<textarea name="descricao" rows="2" maxlength="260" placeholder="Uma frase para o cliente">${esc(d.descricao)}</textarea>`)}
            ${campo('Serviços', `<textarea name="servicos" rows="4" maxlength="600" placeholder="Um por linha (até 5 aparecem na imagem)">${esc(d.servicos)}</textarea>`)}
            ${campo('Contacto', `<input name="contacto" maxlength="80" value="${esc(d.contacto)}" placeholder="Telefone, e-mail ou 'Envie-nos mensagem'">`)}`
        else campos = `
            ${campo('Foto *', `<input type="file" name="foto" accept="image/*" onchange="Marketing.escolherFoto(this)">`, 'JPEG, PNG ou HEIC do telemóvel. Fotos muito altas ou muito largas são recortadas ao centro para o formato aceite pelo Instagram.')}
            ${campo('Título interno', `<input name="titulo" maxlength="80" value="${esc(d.titulo)}" placeholder="Ex.: Obra concluída em Almada">`, 'Só aparece no histórico do Reconstrular.')}`

        const agendada = p?.estado === 'agendada'
        const daquiAUmaHora = new Date(Date.now() + 60 * 60 * 1000)
        document.querySelector('.tela').innerHTML = `
            <div class="mkt mkt-editor">
                <button type="button" class="mkt-voltar" onclick="Marketing.tela()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg><span>Voltar ao histórico</span></button>
                <div class="mkt-editor-grade">
                    <form class="mkt-form" oninput="Marketing.alterado(this)" onsubmit="event.preventDefault()">
                        ${campos}
                        ${campo(`Legenda${tipo === 'feed' ? ' *' : ''}`, `<textarea name="legenda" rows="9" maxlength="2200" data-manual="${legendaManual ? 1 : 0}">${esc(p?.legenda ?? legendaPadrao(tipo, d))}</textarea>`,
                            tipo === 'feed' ? 'Até 2200 caracteres e 30 hashtags.' : 'Preenchida automaticamente; pode editar à vontade.')}
                    </form>
                    <div class="mkt-previa">
                        <div class="mkt-previa-imagem">${p?.imagem ? `<img src="${esc(p.imagem)}" alt="Pré-visualização" ${tipo === 'feed' ? 'class="mkt-contida"' : ''}>`
                            : `<p>${tipo === 'feed' ? 'Escolha a foto para a ver aqui.' : 'Carregue em <b>Gerar pré-visualização</b> para ver a imagem que vai ser publicada.'}</p>`}</div>
                        ${tipo !== 'feed' ? '<button type="button" class="mkt-botao-sec" onclick="Marketing.gerar()">Gerar pré-visualização</button>' : ''}
                        <fieldset class="mkt-grupo">
                            <legend>Publicar em</legend>
                            ${['instagram', 'facebook'].map(r => `<label class="mkt-opcao ${redeLigada(r) ? '' : 'mkt-desligada'}">
                                <input type="checkbox" name="rede" value="${r}" ${redes.includes(r) ? 'checked' : ''}>
                                <span class="mkt-chip-rede mkt-${r}">${ICONE[r]}</span>
                                <span>${REDES[r]}${redeLigada(r) ? ` <small class="mkt-cinza">${esc(r === 'instagram' ? `@${contaLigada().instagram.username}` : contaLigada().facebook.nome)}</small>` : ' <small class="mkt-erro">não ligado</small>'}</span>
                            </label>`).join('')}
                        </fieldset>
                        <fieldset class="mkt-grupo" onchange="Marketing.quando(this)">
                            <legend>Quando</legend>
                            <label class="mkt-opcao"><input type="radio" name="quando" value="agora" ${agendada ? '' : 'checked'}><span>Publicar agora</span></label>
                            <label class="mkt-opcao"><input type="radio" name="quando" value="agendar" ${agendada ? 'checked' : ''}><span>Agendar</span></label>
                            <input type="datetime-local" name="data" class="mkt-data" value="${paraInput(agendada ? p.agendado_para : daquiAUmaHora)}" min="${paraInput(new Date())}" ${agendada ? '' : 'hidden'}>
                            <small class="mkt-cinza mkt-ajuda-agenda" ${agendada ? '' : 'hidden'}>O servidor publica sozinho a essa hora, mesmo com o Reconstrular fechado.</small>
                        </fieldset>
                        <button type="button" class="mkt-botao mkt-publicar" onclick="Marketing.publicar()">${agendada ? 'Guardar agendamento' : 'Publicar agora'}</button>
                        <button type="button" class="mkt-botao-sec" onclick="Marketing.guardarRascunho()">Guardar rascunho</button>
                    </div>
                </div>
            </div>`
    }

    function quando(grupo) {
        const agendar = grupo.querySelector('[name="quando"]:checked')?.value === 'agendar'
        grupo.querySelector('.mkt-data').hidden = !agendar
        grupo.querySelector('.mkt-ajuda-agenda').hidden = !agendar
        document.querySelector('.mkt-publicar').textContent = agendar ? (estado.editando?.estado === 'agendada' ? 'Guardar agendamento' : 'Agendar') : 'Publicar agora'
    }

    // A foto é recortada (entre 4:5 e 1,91:1, o que o Instagram aceita), reduzida e convertida em JPEG aqui no aparelho.
    async function escolherFoto(input) {
        const ficheiro = input.files?.[0]
        if (!ficheiro) return
        try {
            overlayAguarde()
            const url = URL.createObjectURL(ficheiro)
            const img = await new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('Não foi possível abrir esta imagem. Experimente uma foto JPEG ou PNG.')); i.src = url })
            let sw = img.naturalWidth, sh = img.naturalHeight, sx = 0, sy = 0
            if (sw / sh < 0.8) { const h = Math.round(sw / 0.8); sy = Math.round((sh - h) / 2); sh = h }
            else if (sw / sh > 1.91) { const w = Math.round(sh * 1.91); sx = Math.round((sw - w) / 2); sw = w }
            const escala = Math.min(1, 1440 / sw)
            const canvas = document.createElement('canvas')
            canvas.width = Math.round(sw * escala)
            canvas.height = Math.round(sh * escala)
            const ctx = canvas.getContext('2d')
            ctx.fillStyle = '#fff'
            ctx.fillRect(0, 0, canvas.width, canvas.height)
            ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
            URL.revokeObjectURL(url)
            estado.foto = canvas.toDataURL('image/jpeg', 0.88)
            document.querySelector('.mkt-previa-imagem').innerHTML = `<img src="${estado.foto}" alt="Pré-visualização" class="mkt-contida">`
        } catch (erro) { input.value = ''; falha(erro) } finally { removerOverlay() }
    }

    function lerForm() {
        const f = document.querySelector('.mkt-form')
        const v = n => f.querySelector(`[name="${n}"]`)?.value.trim() || ''
        const campos = { vaga_parceiro: ['especialidade', 'zona', 'descricao', 'requisitos', 'contacto'], angariar_cliente: ['titulo', 'destaque', 'zona', 'descricao', 'servicos', 'contacto'], feed: ['titulo'] }[estado.tipo]
        const redes = [...document.querySelectorAll('.mkt-previa [name="rede"]:checked')].map(i => i.value)
        return { tipo: estado.tipo, dados: Object.fromEntries(campos.map(c => [c, v(c)])), legenda: v('legenda'), redes }
    }

    // A legenda acompanha os campos até a pessoa a editar à mão.
    function alterado(form) {
        const legenda = form.querySelector('[name="legenda"]')
        if (document.activeElement === legenda) { legenda.dataset.manual = '1'; return }
        if (legenda.dataset.manual !== '1') legenda.value = legendaPadrao(estado.tipo, lerForm().dados)
    }

    async function guardar() {
        const corpo = lerForm()
        if (estado.tipo === 'vaga_parceiro' && !corpo.dados.especialidade) throw new Error('Indique a especialidade da vaga.')
        if (estado.tipo === 'angariar_cliente' && !corpo.dados.titulo) throw new Error('Indique o título da publicação.')
        if (estado.tipo === 'feed' && !estado.foto && !estado.editando?.imagem) throw new Error('Escolha a foto da publicação.')
        if (estado.tipo === 'feed' && !corpo.legenda.replace(/#\S+/g, '').trim()) throw new Error('Escreva a legenda da publicação.')
        if (!corpo.redes.length) throw new Error('Escolha pelo menos uma rede (Instagram ou Facebook).')
        const chave = JSON.stringify(corpo)
        if (estado.editando && !estado.foto && chave === estado.ultimaGerada) return estado.editando
        const p = await pedir('/publicacoes', 'POST', { ...corpo, id: estado.editando?.id, ...(estado.foto ? { foto: estado.foto } : {}) })
        estado.editando = p
        estado.foto = null
        estado.ultimaGerada = chave
        const imagem = document.querySelector('.mkt-previa-imagem')
        if (imagem) imagem.innerHTML = `<img src="${esc(p.imagem)}" alt="Pré-visualização" ${estado.tipo === 'feed' ? 'class="mkt-contida"' : ''}>`
        return p
    }

    async function gerar() {
        try { overlayAguarde(); await guardar() } catch (erro) { falha(erro) } finally { removerOverlay() }
    }

    async function guardarRascunho() {
        try {
            overlayAguarde()
            await guardar()
            balaoNotificacao({ imagem: 'imagens/concluido.png', usuario: 'Marketing', status: 'Publicação guardada', tempo: 4 })
        } catch (erro) { falha(erro) } finally { removerOverlay() }
    }

    async function publicar() {
        const agendar = document.querySelector('.mkt-previa [name="quando"]:checked')?.value === 'agendar'
        const valorData = document.querySelector('.mkt-previa [name="data"]')?.value
        const redes = [...document.querySelectorAll('.mkt-previa [name="rede"]:checked')].map(i => i.value)
        const desligadas = redes.filter(r => !redeLigada(r))
        if (desligadas.length) return falha(new Error(`${desligadas.map(r => REDES[r]).join(' e ')} não está ligado. Ligue as contas no histórico do Marketing ou desmarque essa rede.`))
        let quandoIso = null
        if (agendar) {
            const d = valorData ? new Date(valorData) : null
            if (!d || isNaN(d)) return falha(new Error('Indique a data e a hora do agendamento.'))
            if (d < new Date(Date.now() + 2 * 60 * 1000)) return falha(new Error('Escolha uma hora pelo menos 2 minutos à frente, ou publique agora.'))
            quandoIso = d.toISOString()
        }
        try {
            overlayAguarde()
            const p = await guardar()
            removerOverlay()
            const onde = redes.map(r => `<b>${REDES[r]}</b>`).join(' e ')
            popup({
                titulo: agendar ? 'Agendar publicação' : 'Publicar agora',
                elemento: `<div class="mkt-confirmar"><img src="${esc(p.imagem)}" alt=""><p>${agendar
                    ? `Publicar no ${onde} em <b>${esc(data(quandoIso))}</b>? Até lá pode editar ou cancelar o agendamento.`
                    : `Publicar já no ${onde}? Depois de publicada já não pode ser alterada aqui.`}</p></div>`,
                botoes: [{ texto: agendar ? 'Agendar' : 'Publicar agora', img: 'concluido', funcao: `Marketing.confirmarPublicar('${p.id}'${quandoIso ? `, '${quandoIso}'` : ''})`, fechar: true }]
            })
        } catch (erro) { falha(erro) }
    }

    async function confirmarPublicar(id, quandoIso) {
        try {
            overlayAguarde()
            const p = await pedir(`/publicacoes/${id}/publicar`, 'POST', quandoIso ? { quando: quandoIso } : {})
            balaoNotificacao({
                imagem: 'imagens/concluido.png', usuario: 'Marketing', tempo: 6,
                status: p.estado === 'agendada' ? `Agendada para ${data(p.agendado_para)}` : 'Publicada com sucesso'
            })
            await tela()
        } catch (erro) { await tela(); falha(erro) } finally { removerOverlay() }
    }

    function tentarDeNovo(id) {
        const p = estado.publicacoes.find(x => x.id === id)
        const falta = (p?.redes || []).filter(r => !p[r]).map(r => REDES[r]).join(' e ')
        popup({
            titulo: 'Tentar de novo',
            mensagem: `Enviar agora para ${esc(falta || 'as redes em falta')}? As redes onde já saiu não recebem outra vez.`,
            botoes: [{ texto: 'Enviar', img: 'concluido', funcao: `Marketing.confirmarPublicar('${id}')`, fechar: true }]
        })
    }

    async function desagendar(id) {
        try { overlayAguarde(); await pedir(`/publicacoes/${id}/desagendar`, 'POST', {}); await tela() } catch (erro) { falha(erro) } finally { removerOverlay() }
    }

    function eliminar(id) {
        popup({
            titulo: 'Eliminar publicação',
            mensagem: 'Eliminar esta publicação? Esta ação não pode ser desfeita.',
            botoes: [{ texto: 'Eliminar', img: 'cancel', funcao: `Marketing.confirmarEliminar('${id}')`, fechar: true }]
        })
    }
    async function confirmarEliminar(id) {
        try { await pedir(`/publicacoes/${id}`, 'DELETE'); await tela() } catch (erro) { falha(erro) }
    }

    async function metricas(id) {
        try {
            overlayAguarde()
            estado.publicacoes = await pedir('/publicacoes/metricas', 'POST', id ? { id } : {})
            document.querySelector('.mkt-avaliacao') ? avaliacao_render() : tela_render()
        } catch (erro) { falha(erro) } finally { removerOverlay() }
    }

    // ---------- Avaliação do desempenho ----------
    const interacoes = m => ['likes', 'comments', 'shares', 'saved'].reduce((s, k) => s + Number(m?.[k] || 0), 0)
    const alcance = m => Number(m?.reach || m?.views || 0)

    async function avaliacao() {
        try {
            overlayAguarde()
            document.querySelector('[name="titulo"]').textContent = 'Marketing · Avaliação'
            await carregar()
            avaliacao_render()
        } catch (erro) { falha(erro) } finally { removerOverlay() }
    }

    function periodo(select) { estado.periodo = Number(select.value); avaliacao_render() }

    function avaliacao_render() {
        const limite = estado.periodo ? Date.now() - estado.periodo * 864e5 : 0
        const pubs = estado.publicacoes.filter(p => (p.instagram || p.facebook) && new Date(p.publicado_em).getTime() >= limite)
        // Uma linha por publicação em cada rede: é a unidade que se compara.
        const envios = pubs.flatMap(p => ['instagram', 'facebook'].filter(r => p[r]).map(r => ({ p, rede: r, alc: alcance(p[r].metricas), int: interacoes(p[r].metricas) })))
        const soma = (lista, k) => lista.reduce((s, e) => s + e[k], 0)
        const taxa = lista => soma(lista, 'alc') ? soma(lista, 'int') / soma(lista, 'alc') : null
        const linhaGrupo = (nome, lista, extra = '') => `<tr>
            <th scope="row">${extra}${esc(nome)}</th>
            <td>${numero(new Set(lista.map(e => e.p.id)).size)}</td>
            <td>${numero(soma(lista, 'alc'))}</td>
            <td>${numero(soma(lista, 'int'))}</td>
            <td>${lista.length ? numero(Math.round(soma(lista, 'int') / lista.length)) : '—'}</td>
            <td>${taxa(lista) === null ? '—' : percentagem(taxa(lista))}</td>
        </tr>`
        const cabecalho = primeiro => `<thead><tr><th scope="col">${primeiro}</th><th scope="col">Publicações</th><th scope="col">Alcance</th><th scope="col">Interações</th><th scope="col">Interações por envio</th><th scope="col">Taxa de interação</th></tr></thead>`
        const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
        const melhores = [...envios].sort((a, b) => b.int - a.int || b.alc - a.alc).slice(0, 10)
        const t = taxa(envios)

        document.querySelector('.tela').innerHTML = `
            <div class="mkt mkt-avaliacao">
                <div class="mkt-barra">
                    <button type="button" class="mkt-voltar" onclick="Marketing.tela()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg><span>Voltar ao histórico</span></button>
                    <select class="mkt-direita" aria-label="Período" onchange="Marketing.periodo(this)">
                        ${[[30, 'Últimos 30 dias'], [90, 'Últimos 90 dias'], [365, 'Últimos 12 meses'], [0, 'Desde sempre']].map(([v, n]) => `<option value="${v}" ${v === estado.periodo ? 'selected' : ''}>${n}</option>`).join('')}
                    </select>
                    <button type="button" class="mkt-botao-sec" onclick="Marketing.metricas()">Atualizar métricas</button>
                </div>
                <div class="mkt-indicadores">
                    <div class="mkt-indicador"><small>Publicações</small><b>${numero(pubs.length)}</b><span>${numero(envios.length)} envios para as redes</span></div>
                    <div class="mkt-indicador"><small>Alcance</small><b>${numero(soma(envios, 'alc'))}</b><span>pessoas que viram</span></div>
                    <div class="mkt-indicador"><small>Interações</small><b>${numero(soma(envios, 'int'))}</b><span>gostos, comentários, partilhas e guardados</span></div>
                    <div class="mkt-indicador"><small>Taxa de interação</small><b>${t === null ? '—' : percentagem(t)}</b><span>interações ÷ alcance</span></div>
                </div>
                ${!envios.length ? '<p class="mkt-vazio">Ainda não há publicações nas redes neste período.</p>' : `
                <section class="mkt-quadro">
                    <h3>Por tipo de publicação</h3>
                    <div class="mkt-tabela"><table>${cabecalho('Tipo')}<tbody>
                        ${Object.entries(TIPOS).map(([k, v]) => linhaGrupo(v.nome, envios.filter(e => e.p.tipo === k))).join('')}
                    </tbody></table></div>
                </section>
                <section class="mkt-quadro">
                    <h3>Por rede</h3>
                    <div class="mkt-tabela"><table>${cabecalho('Rede')}<tbody>
                        ${Object.entries(REDES).map(([k, v]) => linhaGrupo(v, envios.filter(e => e.rede === k), `<span class="mkt-chip-rede mkt-${k}">${ICONE[k]}</span> `)).join('')}
                    </tbody></table></div>
                </section>
                <section class="mkt-quadro">
                    <h3>Melhores publicações</h3>
                    <div class="mkt-tabela"><table>
                        <thead><tr><th scope="col">Publicação</th><th scope="col">Rede</th><th scope="col">Publicada</th><th scope="col">Alcance</th><th scope="col">Interações</th><th scope="col">Taxa</th><th scope="col"></th></tr></thead>
                        <tbody>${melhores.map(e => `<tr>
                            <th scope="row"><div class="mkt-tabela-pub">${e.p.imagem ? `<img src="${esc(e.p.imagem)}" alt="" loading="lazy">` : ''}<div><b>${esc(titulo(e.p))}</b><small class="mkt-cinza">${esc(TIPOS[e.p.tipo]?.nome || e.p.tipo)}</small></div></div></th>
                            <td><span class="mkt-chip-rede mkt-${e.rede}" title="${REDES[e.rede]}">${ICONE[e.rede]}</span></td>
                            <td>${esc(data(e.p.publicado_em))}</td>
                            <td>${numero(e.alc)}</td>
                            <td>${numero(e.int)}</td>
                            <td>${e.alc ? percentagem(e.int / e.alc) : '—'}</td>
                            <td>${e.p[e.rede].permalink ? `<a href="${esc(e.p[e.rede].permalink)}" target="_blank" rel="noopener">Abrir</a>` : ''}</td>
                        </tr>`).join('')}</tbody>
                    </table></div>
                </section>
                <section class="mkt-quadro">
                    <h3>Dia da semana em que foram publicadas</h3>
                    <p class="mkt-cinza">Ajuda a escolher o melhor dia para agendar. Poucas publicações num dia tornam a média pouco fiável.</p>
                    <div class="mkt-tabela"><table>${cabecalho('Dia')}<tbody>
                        ${[1, 2, 3, 4, 5, 6, 0].map(d => [d, envios.filter(e => new Date(e.p.publicado_em).getDay() === d)]).filter(([, l]) => l.length).map(([d, l]) => linhaGrupo(DIAS[d], l)).join('')}
                    </tbody></table></div>
                </section>`}
                <small class="mkt-cinza">As métricas são lidas da Meta a cada 6 horas (publicações dos últimos 90 dias). Uma publicação feita no Instagram e no Facebook conta como dois envios.</small>
            </div>`
    }

    return {
        tela, filtrar, ligar, desligar, confirmarDesligar, nova, editar, alterado, quando, escolherFoto, gerar, guardarRascunho,
        publicar, confirmarPublicar, tentarDeNovo, desagendar, eliminar, confirmarEliminar, metricas, avaliacao, periodo
    }
})()

function telaMarketing() { return Marketing.tela() }
function novaVagaParceiro() { return Marketing.nova('vaga_parceiro') }
function novaPublicacaoCliente() { return Marketing.nova('angariar_cliente') }
function novaPublicacaoFeed() { return Marketing.nova('feed') }
function avaliacaoMarketing() { return Marketing.avaliacao() }
