// Servidor a reiniciar: o túnel da Cloudflare responde 502/503/504/52x com uma página HTML (o pedido não chegou
// ao servidor), por isso é seguro repetir. Repete durante até 45 s, com um aviso discreto, em vez de falhar logo.
// Sem rede no aparelho (navigator.onLine falso) também espera. Respostas JSON do próprio servidor nunca se repetem.
const ESPERA_SERVIDOR_MS = 45000
let pedidosEmEspera = 0
function avisoReligar(mostrar) {
    let aviso = document.getElementById('aviso-religar')
    if (!mostrar) return pedidosEmEspera ? undefined : aviso?.remove()
    if (aviso) return
    aviso = document.createElement('div')
    aviso.id = 'aviso-religar'
    aviso.setAttribute('role', 'status')
    aviso.textContent = 'A ligar ao servidor…'
    aviso.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:99999;padding:6px 14px;border-radius:16px;background:#526877;color:#fff;font-size:13px;box-shadow:0 2px 8px #0003;pointer-events:none'
    document.body?.appendChild(aviso)
}
const servidorIndisponivel = resposta => [502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 527, 530].includes(resposta.status)
    && !/json/i.test(resposta.headers.get('content-type') || '')
async function fetchComEspera(url, opcoes = {}) {
    const inicio = Date.now()
    let tentativa = 0, avisoTimer = null, emEspera = false
    try {
        while (true) {
            let resposta = null, erro = null
            try { resposta = await fetch(url, opcoes) } catch (e) { erro = e }
            const repetir = erro ? erro.name !== 'AbortError' && navigator.onLine === false : servidorIndisponivel(resposta)
            if (!repetir || Date.now() - inicio >= ESPERA_SERVIDOR_MS || opcoes.signal?.aborted) {
                if (erro) throw erro
                return resposta
            }
            if (!emEspera) { emEspera = true; pedidosEmEspera++ }
            avisoTimer ??= setTimeout(() => avisoReligar(true), 1500)
            const espera = Math.min(5000, 500 * 2 ** tentativa++) + Math.random() * 500
            await new Promise(r => setTimeout(r, Math.min(espera, Math.max(0, ESPERA_SERVIDOR_MS - (Date.now() - inicio)))))
        }
    } finally {
        clearTimeout(avisoTimer)
        if (emEspera) pedidosEmEspera--
        avisoReligar(false)
    }
}

async function fetchAutenticado(url, opcoes = {}) {
    let resposta = await fetchComEspera(url, opcoes)

    // Token de acesso vencido: renova (sessao.js) e repete o pedido uma vez com o token novo.
    if (resposta.status === 401) {
        const enviado = /^Bearer (\S+)$/.exec(new Headers(opcoes.headers).get('Authorization') || '')?.[1] || null
        const renovacao = await renovarSessao({ tokenRecusado: enviado })
        if (renovacao === 'ok') {
            const headers = new Headers(opcoes.headers)
            headers.set('Authorization', `Bearer ${acesso.token}`)
            resposta = await fetchComEspera(url, { ...opcoes, headers })
        } else if (renovacao === 'falhou') return resposta // sem rede/servidor: não derruba a sessão
    }

    // 403 também é "sem permissão para esta ação": só encerra a sessão se o acesso foi bloqueado.
    if (resposta.status !== 401 && resposta.status !== 403)
        return resposta

    let dadosErro = {}

    try {
        dadosErro = await resposta.clone().json()
    } catch {
        dadosErro.erro = await resposta.clone().text()
    }

    if (resposta.status === 403 && dadosErro.erro !== 'Acesso bloqueado')
        return resposta

    await encerrarAcesso(
        dadosErro.erro ||
        dadosErro.mensagem ||
        'Sua sessão foi encerrada'
    )

    return null
}

async function recuperarDado(base, chave) {

    if (chave === undefined || chave === null)
        return null

    const { token } = JSON.parse(localStorage.getItem('acesso')) || {}

    const resposta = await fetchAutenticado(`${api}/recuperar-dado`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ base, chave })
    })

    if (!resposta)
        return null

    if (!resposta.ok) {
        // O servidor responde {"mensagem"} ou {"erro"}: mostra só o texto, não o JSON.
        const erro = await resposta.text()
        let texto = erro
        try { const dados = JSON.parse(erro); texto = dados.mensagem || dados.erro || erro } catch { }
        throw new Error(texto || 'Erro na requisição')
    }

    return await resposta.json()
}

async function pesquisarDB(params) {

    const { token } = JSON.parse(localStorage.getItem('acesso')) || {}

    const resposta = await fetchAutenticado(`${api}/pesquisar-db`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(params)
    })

    if (!resposta.ok) {
        const erro = await resposta.text()
        throw new Error(erro || 'Erro ao pesquisar')
    }

    if (!resposta)
        return null

    return await resposta.json()
}

// Filtros da tela + só os registos marcados. O servidor lê os filtros como { campo: regra }: um {modo, regras}
// no topo era ignorado e o Excel saía com todos os registos.
function filtrosComSelecao(filtros = {}, ids = []) {
    const selecao = { modo: 'OR', regras: [...ids].map(id => ({ op: '=', value: String(id) })) }
    return { ...filtros, id: filtros.id ? [filtros.id, selecao] : selecao }
}

async function baixarRelatorioExcel(dados = null) {

    if (!dados)
        return

    const { token } = JSON.parse(localStorage.getItem('acesso')) || {}

    const response = await fetchAutenticado(`${api}/excel`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(dados)
    })

    if (!response)
        return null

    if (!response.ok) {
        const erro = await response.json()
        throw new Error(erro.mensagem || 'Erro ao exportar')
    }

    const blob = await response.blob()
    const url = window.URL.createObjectURL(blob)

    const a = document.createElement('a')
    a.href = url
    const titulo = dados?.titulo || `relatorio-${Date.now()}`
    a.download = /\.xlsx$/i.test(titulo) ? titulo : `${titulo}.xlsx`
    document.body.appendChild(a)
    a.click()

    a.remove()
    window.URL.revokeObjectURL(url)
}

async function contarPorCampo({
    base,
    path,
    filtros = {},
    explode = null
}) {

    const { token } = JSON.parse(localStorage.getItem('acesso')) || {}

    const resposta = await fetchAutenticado(`${api}/contar-por-campo`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
            base,
            path,
            filtros,
            explode
        })
    })

    if (!resposta)
        return null

    if (!resposta.ok) {
        const erro = await resposta.text()
        throw new Error(erro || 'Erro ao contar por campo')
    }

    return await resposta.json()
}

async function deletar(caminho) {

    const { token } = JSON.parse(localStorage.getItem('acesso')) || {}

    const url = `${api}/deletar`

    const objeto = {
        caminho,
        usuario: acesso.usuario
    }

    try {
        const response = await fetchAutenticado(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(objeto)
        })

        if (!response)
            return null

        if (!response.ok) {
            console.error(`Falha ao eliminar: ${response.status} ${response.statusText}`)
            const erroServidor = await response.text()
            console.error(`Resposta do servidor:`, erroServidor)
            throw new Error(`Erro HTTP ${response.status}`)
        }

        const data = await response.json()

        if (data.aguardando_aprovacao)
            return popup({ mensagem: 'Eliminação encaminhada para os níveis responsáveis' })

        if (data.mensagem)
            return popup({ mensagem: data.mensagem })

        return data

    } catch (erro) {
        console.error(`Erro ao tentar eliminar '${caminho}':`, erro.message || erro)
        removerOverlay()
        return null
    }
}

async function enviar(caminho, info) {

    const url = `${api}/salvar`
    const objeto = { caminho, valor: info }
    const { token } = JSON.parse(localStorage.getItem('acesso')) || {}

    try {
        const response = await fetchAutenticado(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(objeto)
        });

        if (!response)
            return null

        let data;
        try {
            data = await response.json();
        } catch (parseError) {
            // Erro ao tentar interpretar como JSON;
            console.error("Resposta não é JSON válido:", parseError);
            return null;
        }

        if (!response.ok) {
            // Se a API respondeu erro (ex: 400, 500): mostra o motivo enviado pelo servidor;
            console.error("Erro HTTP:", response.status, data);
            const motivo = data?.mensagem || data?.erro || data?.message
            popup({ mensagem: motivo ? `Não foi possível guardar: ${motivo}` : `Não foi possível guardar (erro ${response.status}).`, titulo: 'Salvamento recusado' })
            return null;
        }

        return data;
    } catch (erro) {
        console.error("Erro na requisição:", erro);
        return null;
    }
}

function toTimestamp(d, fimDoDia = false) {
    if (d == null || d === '') return null
    if (typeof d === 'number') return d

    const str = String(d).trim()

    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
        const [y, m, dia] = str.split('-').map(Number)
        return fimDoDia
            ? new Date(y, m - 1, dia, 23, 59, 59, 999).getTime()
            : new Date(y, m - 1, dia, 0, 0, 0, 0).getTime()
    }

    if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
        const t = Date.parse(str)
        return isNaN(t) ? null : t
    }

    const br = str.match(
        /^(\d{2})\/(\d{2})\/(\d{4})(?:,\s*(\d{2}):(\d{2})(?::(\d{2}))?)?/
    )

    if (br) {
        const [, dia, mes, ano, h = '00', min = '00', s = '00'] = br
        return new Date(
            Number(ano),
            Number(mes) - 1,
            Number(dia),
            Number(h),
            Number(min),
            Number(s)
        ).getTime()
    }

    const t = Date.parse(str)
    return isNaN(t) ? null : t
}

async function bloquearUsuario(id_usuario, input) {
    try {
        const { token } = JSON.parse(localStorage.getItem('acesso')) || {}
        const status = input.checked

        const resposta = await fetchAutenticado(`${api}/bloquear-usuario`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ id_usuario, status })
        })

        if (!resposta)
            return null

        if (!resposta.ok) {
            const erro = await resposta.json().catch(() => ({}))

            throw new Error(
                erro.erro ||
                erro.mensagem ||
                'Erro na requisição'
            )
        }

        return await resposta.json()
    } catch (err) {
        console.error(err)

        popup({
            mensagem: err.message || 'Falha ao bloquear o utilizador: fale com o suporte.'
        })

        // O inverso;
        input.checked = !input.checked

        return null
    }
}
