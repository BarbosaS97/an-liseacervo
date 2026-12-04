(function () {
  const A = window.Analise;
  const G = window.G;
  const $ = s => document.querySelector(s);
  const { esc, num, pct } = G;
  const moeda = n => n == null ? '–' : n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const dataBR = d => d ? d.split('-').reverse().join('/') : '–';

  const sb = window.supabase.createClient(window.CONFIG.url, window.CONFIG.chave);
  const estado = {
    importacoes: [], atual: null, todos: [], vistos: [], aba: 'painel',
    filtros: { unidade: '', magistrado: '', fase: '', grupo_assunto: '', classe: '', situacao: '', prioridade: '', complementar: '', busca: '' },
    cache: new Map(), comparar: '', semanas: 12, servidores: 5
  };
  let cliques = []; // listas abertas ao clicar nos indicadores
  const registrar = (titulo, itens) => cliques.push({ titulo, itens }) - 1;

  /* ---------- acesso ao banco ---------- */
  function checar(r) { if (r.error) throw new Error(traduzir(r.error.message)); return r.data; }
  function traduzir(m) {
    if (/could not find the table|does not exist|schema cache/i.test(m)) return 'O banco ainda não foi preparado. Rode os scripts da pasta sql no Supabase.';
    if (/failed to fetch/i.test(m)) return 'Sem conexão com o Supabase.';
    return m;
  }

  async function carregarProcessos(imp, aoAndar) {
    if (estado.cache.has(imp.id)) return estado.cache.get(imp.id);
    const lista = [];
    let ultimo = 0;
    for (;;) {
      const pagina = checar(await sb.from('processos').select('*').eq('importacao_id', imp.id).gt('id', ultimo).order('id').limit(1000));
      if (!pagina.length) break;
      lista.push(...pagina);
      ultimo = pagina[pagina.length - 1].id;
      aoAndar && aoAndar(lista.length, imp.total);
    }
    A.preparar(lista);
    estado.cache.set(imp.id, lista);
    return lista;
  }

  async function atualizarImportacoes() {
    estado.importacoes = checar(await sb.from('importacoes').select('*').eq('status', 'concluida')
      .order('data_extracao', { ascending: false }).order('criado_em', { ascending: false }));
    $('#sel-importacao').innerHTML = estado.importacoes.map(i =>
      `<option value="${i.id}">${esc(i.unidade)} — ${dataBR(i.data_extracao)}</option>`).join('') || '<option>Nenhuma planilha</option>';
  }

  async function abrirImportacao(id) {
    const imp = estado.importacoes.find(i => i.id === id) || estado.importacoes[0];
    estado.atual = imp || null;
    estado.todos = [];
    estado.comparar = '';
    if (imp) {
      $('#sel-importacao').value = imp.id;
      carregando('Carregando processos…');
      estado.todos = await carregarProcessos(imp, (n, t) => carregando(`Carregando processos… ${num(n)} de ${num(t)}`));
    }
    for (const k in estado.filtros) estado.filtros[k] = '';
    montarFiltros();
    desenhar();
  }

  /* ---------- filtros ---------- */
  const FILTROS = [
    ['unidade', 'Unidade'], ['magistrado', 'Magistrado'], ['fase', 'Fase'], ['grupo_assunto', 'Grupo de assunto'],
    ['classe', 'Classe'], ['situacao_nome', 'Situação', 'situacao']
  ];
  function montarFiltros() {
    const opc = (v, t) => `<option value="${esc(v)}">${esc(t)}</option>`;
    $('#filtros').innerHTML = FILTROS.map(([campo, rotulo, chave]) => {
      const vals = [...new Set(estado.todos.map(p => p[campo]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
      return `<select data-f="${chave || campo}" aria-label="${rotulo}">${opc('', rotulo + ': todos')}${vals.map(v => opc(v, v)).join('')}</select>`;
    }).join('') +
      `<select data-f="prioridade" aria-label="Prioridade">${opc('', 'Prioridade: todos')}${opc('s', 'Prioritários')}${opc('n', 'Sem prioridade')}</select>
       <select data-f="complementar" aria-label="Critério DataJud">${opc('', 'Pendentes + complementares')}${opc('n', 'Só critério DataJud')}${opc('s', 'Só complementares')}</select>
       <input type="search" data-f="busca" placeholder="Buscar número, entidade, assunto, etiqueta…" aria-label="Buscar">
       <button type="button" id="limpar" class="sec">Limpar</button>`;
    aplicarFiltros();
  }
  function aplicarFiltros() {
    const f = estado.filtros;
    const q = f.busca.trim().toLowerCase();
    estado.vistos = estado.todos.filter(p =>
      (!f.unidade || p.unidade === f.unidade) && (!f.magistrado || p.magistrado === f.magistrado) &&
      (!f.fase || p.fase === f.fase) && (!f.grupo_assunto || p.grupo_assunto === f.grupo_assunto) &&
      (!f.classe || p.classe === f.classe) && (!f.situacao || p.situacao_nome === f.situacao) &&
      (!f.prioridade || p.prioridade === (f.prioridade === 's')) &&
      (!f.complementar || p.complementar === (f.complementar === 's')) &&
      (!q || [p.numero, p.polo_ativo, p.polo_passivo, p.advogado_ativo, p.etiquetas, p.assunto, p.ultima_tarefa, p.processo_origem]
        .some(v => v && v.toLowerCase().includes(q))));
  }

  /* ---------- componentes ---------- */
  function kpi(rotulo, itens, extra, tom) {
    const prop = extra == null && estado.vistos.length ? 100 * itens.length / estado.vistos.length : null;
    return `<button class="kpi ${tom || ''}" data-lista="${registrar(rotulo, itens)}"><span>${esc(rotulo)}</span><strong>${num(itens.length)}</strong><small>${esc(extra ?? pct(itens.length, estado.vistos.length) + ' do filtro')}</small>${prop == null ? '' : `<i class="prop"><i style="width:${prop}%"></i></i>`}</button>`;
  }
  function barras(titulo, grupos, max = 12, nota) {
    const topo = Math.max(1, ...grupos.slice(0, max).map(g => g.itens.length));
    const total = estado.vistos.length;
    return `<section class="cartao"><h3>${esc(titulo)}</h3>${nota ? `<p class="nota">${esc(nota)}</p>` : ''}<div class="barras">${grupos.slice(0, max).map(g =>
      `<button class="barra" data-lista="${registrar(titulo + ': ' + g.chave, g.itens)}" data-tip="${esc(g.chave)}: ${num(g.itens.length)} (${pct(g.itens.length, total)})">
        <span class="rot">${esc(g.chave)}</span><span class="trilho"><i style="width:${100 * g.itens.length / topo}%"></i></span><b>${num(g.itens.length)}</b></button>`).join('') || '<p class="nota">Sem dados.</p>'}</div>
      ${grupos.length > max ? `<p class="nota">Mostrando ${max} de ${num(grupos.length)}.</p>` : ''}</section>`;
  }
  function tabela(cab, linhas) {
    return `<div class="rolagem"><table><thead><tr>${cab.map((c, i) => `<th class="${i ? 'n' : ''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${linhas.join('') || `<tr><td colspan="${cab.length}">Sem dados.</td></tr>`}</tbody></table></div>`;
  }
  const celula = (titulo, itens) => itens.length ? `<td class="n"><button class="link" data-lista="${registrar(titulo, itens)}">${num(itens.length)}</button></td>` : '<td class="n zero">0</td>';

  // grupos nas linhas, colunas calculadas por filtro
  function cruzada(titulo, rotulo, grupos, colunas, max = 30, nota) {
    return `<section class="cartao largo"><h3>${esc(titulo)}</h3>${nota ? `<p class="nota">${esc(nota)}</p>` : ''}${tabela([rotulo, 'Total', ...colunas.map(c => c[0])], grupos.slice(0, max).map(g =>
      `<tr><td>${esc(g.chave)}</td>${celula(g.chave, g.itens)}${colunas.map(([nome, f]) => celula(`${g.chave} · ${nome}`, g.itens.filter(f))).join('')}</tr>`))}
      ${grupos.length > max ? `<p class="nota">Mostrando ${max} de ${num(grupos.length)}.</p>` : ''}</section>`;
  }
  // linhas = grupos, colunas = faixas de dias
  function calor(titulo, rotulo, grupos, nota, campo, detalhar) {
    const faixas = A.FAIXAS.map(f => f[0]);
    const matriz = grupos.map(g => faixas.map(f => g.itens.filter(p => p[campo] === f)));
    const max = Math.max(1, ...matriz.flat().map(c => c.length));
    return `<section class="cartao largo"><h3>${titulo}</h3><p class="nota">${esc(nota)}</p>
      <div class="rolagem"><table class="calor"><thead><tr><th>${esc(rotulo)}</th><th class="n">Total</th>${detalhar ? '<th class="n">Mediana (dias)</th><th class="n">Mais antigo</th>' : ''}${faixas.map(f => `<th class="c">${f} dias</th>`).join('')}</tr></thead><tbody>${grupos.map((g, i) => {
        const dias = g.itens.map(p => p.dias_tarefa);
        return `<tr><td>${esc(g.chave)}</td>${celula(g.chave, g.itens)}${detalhar ? `<td class="n">${num(A.mediana(dias))}</td><td class="n">${num(A.maximo(dias))}</td>` : ''}${matriz[i].map((c, j) => c.length
          ? `<td class="c"><button class="h h${G.nivel(c.length, max)}" data-lista="${registrar(`${g.chave} · ${faixas[j]} dias`, c)}" data-tip="${esc(g.chave)} · ${faixas[j]} dias: ${num(c.length)}">${num(c.length)}</button></td>`
          : '<td class="c"><span class="h h0">·</span></td>').join('')}</tr>`;
      }).join('') || '<tr><td colspan="9">Sem dados.</td></tr>'}</tbody></table></div></section>`;
  }

  function porAno(l) {
    const atual = +estado.atual.data_extracao.slice(0, 4);
    const corte = atual - 14;
    const itens = [{ rotulo: 'ant.', dica: 'Distribuídos antes de ' + corte, itens: l.filter(p => p.data_distribuicao && +p.ano_dist < corte) }];
    for (let a = corte; a <= atual; a++) itens.push({ rotulo: String(a).slice(2), dica: 'Distribuídos em ' + a, itens: l.filter(p => p.ano_dist === String(a)) });
    return G.colunas(itens.map(i => ({ ...i, valor: i.itens.length, lista: registrar(i.dica, i.itens) })));
  }

  // cartões que explicam, cada um, por que aquele grupo merece acompanhamento
  function destaques(l) {
    const lista = id => { const d = A.LISTAS.find(x => x.id === id); return l.filter(d.filtro).sort(d.ordem); };
    const origens = A.agrupar(l.filter(p => p.processo_origem), 'processo_origem').slice(0, 4);
    const blocos = origens.flatMap(g => g.itens);
    return [
      ['Sobrestados a retomar', lista('providenciar'),
        'Estão em sobrestamento, mas a tarefa indica que o prazo acabou ou que há petição esperando análise.',
        'Tarefa “Prazo decorrido” ou “Avaliar petição”'],
      ['Prioritários sem andamento', lista('priopar'),
        'Têm direito a tramitação prioritária e estão há muito tempo sem movimentação, dependendo de ato da vara.',
        'Prioridade marcada, na fila da vara, mais de 100 dias sem movimentação'],
      ['Parados na vara', lista('parados'),
        'O próximo passo é interno e o processo não se move há mais de 100 dias.',
        'Na fila da vara, mais de 100 dias sem movimentação'],
      ['Meta 1 ao alcance da vara', lista('meta1'),
        'A Meta 1 do CNJ trata de julgar ao menos o volume distribuído no ano. Estes pendentes estão em filas internas.',
        'Meta 1 pendente e na fila da vara'],
      ['Possíveis idosos sem prioridade', l.filter(p => !p.prioridade && p.faixa_idade),
        'A idade do autor sugere direito à prioridade que não está marcada. Vale conferir o cadastro, inclusive óbito ou data errada.',
        'Autor principal com 60 anos ou mais e prioridade “Não”'],
      ['Mesma origem', blocos,
        `Vêm de apenas ${origens.length} processos de origem (${pct(blocos.length, l.length)} do filtro). Podem admitir modelos e despachos em lote.`,
        'Os maiores grupos por processo de origem']
    ].filter(c => c[1].length).map(([titulo, itens, porque, criterio]) =>
      `<button class="destaque" data-lista="${registrar(titulo, itens)}"><span class="titulo">${esc(titulo)}</span><span class="qtd"><b>${num(itens.length)}</b> processos</span><span class="porque">${esc(porque)}</span><span class="criterio"><em>Critério:</em> ${esc(criterio)}</span><span class="ver">Ver lista ›</span></button>`).join('');
  }

  const ordenarFaixas = grupos => [...A.FAIXAS.map(f => f[0]), 'Sem dado'].map(k => grupos.find(g => g.chave === k)).filter(Boolean);

  /* ---------- telas ---------- */
  const TELAS = {
    painel(l) {
      const t = f => l.filter(f);
      return `<div class="kpis">
          ${kpi('Acervo total', l, 'processos no filtro atual')}
          ${kpi('Parados +100 dias na vara', t(p => p.na_vara && p.dias_sem_mov > 100), null, 'alerta')}
          ${kpi('Sobrestado pede providência', t(p => p.situacao === 'providenciar'), null, 'alerta')}
          ${kpi('Minutar / assinar', t(p => p.situacao === 'minuta'))}
          ${kpi('Conclusos para sentença', t(p => p.ordem_conclusao != null))}
          ${kpi('Meta 1 pendente', t(p => p.lista_metas.includes('1')))}
        </div><div class="grade">
          <section class="cartao largo"><h3>Pontos para acompanhar</h3><p class="nota">Cada cartão mostra um grupo de processos, o motivo de estar aqui e o critério usado. Um processo pode aparecer em mais de um.</p><div class="destaques">${destaques(l) || '<p class="nota">Nada a destacar neste filtro.</p>'}</div></section>
          ${calor('Tempo sem movimentação por situação', 'Situação', A.agrupar(l, 'situacao_nome'), 'Quanto mais escuro, mais processos. Clique em uma célula para ver a lista.', 'faixa_mov')}
          <section class="cartao largo"><h3>Acervo pendente por ano da última distribuição</h3><p class="nota">É o estoque que continua pendente, não o total distribuído em cada ano.</p>${porAno(l)}</section>
          ${barras('Fase', A.agrupar(l, 'fase'))}
          ${barras('Magistrado', A.agrupar(l, 'magistrado'))}
          ${barras('Classe', A.agrupar(l, 'classe'), 10)}
          ${barras('Assunto', A.agrupar(l, 'assunto'), 10)}
          ${barras('Grupo de assunto', A.agrupar(l, 'grupo_assunto'), 8)}
          ${barras('Unidade', A.agrupar(l, 'unidade'))}
        </div>`;
    },
    prioridade(l) {
      const fila = A.filaPrioritaria(l);
      const max = A.CRITERIOS.reduce((s, c) => s + c.pts, A.PTS_PARADO);
      const todos = registrar('Fila prioritária (ordem de pontuação)', fila.map(x => x.p));
      return `<div class="grade"><section class="cartao largo"><h3>Como a ordem é calculada</h3>
          <p class="nota">Só entram processos que dependem da vara. É uma sugestão de ordem de trabalho; não substitui as prioridades legais nem a ordem cronológica de conclusão.</p>
          <div class="fichas">${A.CRITERIOS.map(c => `<span class="ficha">${esc(c.nome)} <b>+${c.pts}</b></span>`).join('')}<span class="ficha">Tempo sem movimentação <b>até +${A.PTS_PARADO}</b> (2 anos)</span></div></section>
        <section class="cartao largo"><div class="cab"><h3>Primeiros ${num(Math.min(100, fila.length))} de ${num(fila.length)}</h3><button type="button" data-lista="${todos}">Abrir fila completa e exportar</button></div>
        ${tabela(['#', 'Processo', 'Pontos', 'Por que está aqui', 'Tarefa', 'Magistrado', 'Assunto'], fila.slice(0, 100).map((x, i) =>
          `<tr><td>${i + 1}</td><td class="mono">${esc(x.p.numero)}</td><td class="n"><span class="pontos" data-tip="${x.pontos} de ${max} possíveis"><b>${x.pontos}</b><i><i style="width:${100 * x.pontos / max}%"></i></i></span></td><td><div class="fichas">${x.motivos.map(m => `<span class="ficha">${esc(m)}</span>`).join('')}</div></td><td>${esc(x.p.ultima_tarefa || '–')}</td><td>${esc(x.p.magistrado || '–')}</td><td>${esc(x.p.assunto || '–')}</td></tr>`))}</section></div>`;
    },
    plano(l) {
      const dias = estado.semanas * 5;
      const dec = n => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
      const uniao = new Set();
      const linhas = A.FILAS_PLANO.map(id => A.LISTAS.find(d => d.id === id)).map(d => {
        const itens = l.filter(d.filtro).sort(d.ordem);
        itens.forEach(p => uniao.add(p));
        return `<tr><td>${esc(d.titulo)}</td>${celula(d.titulo, itens)}<td class="n">${num(Math.ceil(itens.length / estado.semanas))}</td><td class="n">${dec(itens.length / dias)}</td><td class="n">${dec(itens.length / dias / estado.servidores)}</td></tr>`;
      });
      return `<div class="grade"><section class="cartao largo"><h3>Quanto é preciso produzir para zerar as filas</h3>
          <div class="controles"><label>Prazo desejado<select id="plano-semanas">${[4, 8, 12, 26, 52].map(s => `<option value="${s}" ${s === estado.semanas ? 'selected' : ''}>${s} semanas</option>`).join('')}</select></label>
          <label>Servidores dedicados<input type="number" id="plano-servidores" min="1" max="100" value="${estado.servidores}"></label></div></section>
        <div class="kpis largo">${kpi('Processos distintos nas filas abaixo', [...uniao], 'sem contar repetidos')}
          <div class="kpi estatico"><span>Meta diária da equipe</span><strong>${num(Math.ceil(uniao.size / dias))}</strong><small>processos por dia útil</small></div>
          <div class="kpi estatico"><span>Por servidor</span><strong>${dec(uniao.size / dias / estado.servidores)}</strong><small>processos por dia útil</small></div></div>
        <section class="cartao largo">${tabela(['Fila', 'Processos', 'Por semana', 'Por dia útil', 'Por servidor/dia'], linhas)}
          <p class="nota">As filas se sobrepõem, por isso a soma das linhas pode superar o total distinto. Considera 5 dias úteis por semana, sem descontar feriados nem incluir processos que ainda vão entrar.</p></section></div>`;
    },
    gargalos(l) {
      const naVara = l.filter(p => p.na_vara);
      const bloco = (titulo, itens) => calor(`${titulo} <em>${num(itens.length)}</em>`, 'Tarefa', A.agrupar(itens, 'ultima_tarefa'), 'Faixas de dias na tarefa.', 'faixa_tarefa', true);
      const peso = A.agrupar(naVara, 'ultima_tarefa').map(g => ({ ...g, dias: A.soma(g.itens, 'dias_tarefa') })).sort((a, b) => b.dias - a.dias).slice(0, 10);
      const topo = Math.max(1, ...peso.map(g => g.dias)), total = A.soma(naVara, 'dias_tarefa');
      return `<div class="grade"><section class="cartao largo"><h3>Maiores gargalos internos</h3><p class="nota">Ordenados por dias acumulados (soma dos dias na tarefa), que combina volume e demora.</p>
        <div class="barras">${peso.map(g => `<button class="barra" data-lista="${registrar(g.chave, g.itens)}" data-tip="${num(g.itens.length)} processos, ${num(g.dias)} dias acumulados (${pct(g.dias, total)})"><span class="rot">${esc(g.chave)}</span><span class="trilho"><i style="width:${100 * g.dias / topo}%"></i></span><b>${num(g.dias)}</b></button>`).join('')}</div></section>
        ${bloco('Filas que dependem da vara', naVara)}${bloco('Aguardando terceiros, prazo ou suspensão', l.filter(p => !p.na_vara))}</div>`;
    },
    listas(l) {
      return `<div class="grade acoes">${A.LISTAS.map(d => {
        const itens = l.filter(d.filtro).sort(d.ordem);
        return `<button class="cartao acao" data-lista="${registrar(d.titulo, itens)}"><strong>${num(itens.length)}</strong><h3>${esc(d.titulo)}</h3><p class="nota">${esc(d.desc)}</p></button>`;
      }).join('')}</div>`;
    },
    metas(l) {
      const com = l.filter(p => p.lista_metas.length);
      if (!com.length) return vazio('Nenhum processo com meta pendente neste filtro.');
      const nomes = [...new Set(com.flatMap(p => p.lista_metas))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
      const cols = nomes.map(m => ['Meta ' + m, p => p.lista_metas.includes(m)]);
      return `<div class="kpis">${nomes.map(m => kpi('Meta ' + m, com.filter(p => p.lista_metas.includes(m)))).join('')}</div><div class="grade">
        ${cruzada('Metas por magistrado', 'Magistrado', A.agrupar(com, 'magistrado'), cols)}
        ${cruzada('Onde os processos de meta estão travados', 'Situação', A.agrupar(com, 'situacao_nome'), cols)}
        ${cruzada('Metas por tarefa', 'Tarefa', A.agrupar(com, 'ultima_tarefa'), cols)}
        ${cruzada('Metas por ano de distribuição', 'Ano', A.agrupar(com, 'ano_dist').sort((a, b) => b.chave.localeCompare(a.chave)), cols, 50)}
      </div>`;
    },
    gabinetes(l) {
      const g = A.agrupar(l, p => p.magistrado ? `${p.magistrado} (${p.cargo || 'cargo não informado'})` : null);
      return `<div class="grade">
        ${cruzada('Resumo por magistrado', 'Magistrado', g, [
          ['Na vara', p => p.na_vara], ['Minutar / assinar', p => p.situacao === 'minuta'], ['Conclusos sentença', p => p.ordem_conclusao != null],
          ['Parados +100 na vara', p => p.na_vara && p.dias_sem_mov > 100], ['Meta 1', p => p.lista_metas.includes('1')], ['Prioritários', p => p.prioridade]])}
        ${cruzada('Minutas e assinaturas por tempo na tarefa', 'Tarefa', A.agrupar(l.filter(p => p.situacao === 'minuta'), 'ultima_tarefa'),
          A.FAIXAS.map(([f]) => [f + ' dias', p => p.faixa_tarefa === f]))}
        ${cruzada('Assuntos por magistrado', 'Assunto', A.agrupar(l, 'assunto'),
          A.agrupar(l, 'magistrado').slice(0, 3).map(m => [m.chave, p => (p.magistrado || 'Não informado') === m.chave]), 20)}
      </div>`;
    },
    blocos(l) {
      const cols = [['Na vara', p => p.na_vara], ['Sobrestados', p => /sobrestado|providenciar/.test(p.situacao)], ['Parados +100 na vara', p => p.na_vara && p.dias_sem_mov > 100]];
      const comOrigem = A.agrupar(l.filter(p => p.processo_origem), 'processo_origem').filter(g => g.itens.length > 1);
      const comEtiqueta = A.agrupar(l.filter(p => p.lista_etiquetas.length), 'lista_etiquetas');
      const lotes = A.agrupar(l.filter(p => p.na_vara && p.assunto), p => `${p.assunto} — ${p.ultima_tarefa}`).filter(g => g.itens.length >= 20);
      return `<div class="kpis">${kpi('Processos que cabem em lotes', lotes.flatMap(g => g.itens), lotes.length + ' grupos com 20 ou mais iguais')}${kpi('Maior lote', lotes[0] ? lotes[0].itens : [], lotes[0] ? 'mesmo assunto e tarefa' : 'nenhum')}</div><div class="grade">
        ${cruzada('Processos com a mesma origem', 'Processo de origem', comOrigem, cols, 25, 'Candidatos a despacho em lote.')}
        ${cruzada('Etiquetas', 'Etiqueta', comEtiqueta, cols, 40)}
        ${cruzada('Mesmo assunto e mesma tarefa na fila da vara', 'Assunto — tarefa', lotes, [cols[2]], 20, 'Só grupos com 20 ou mais, na fila da vara.')}
      </div>`;
    },
    partes(l) {
      const nomeados = campo => A.agrupar(l.filter(p => p[campo] && !/^(pessoa física|advocacia particular)/i.test(p[campo])), campo);
      const maiores = l.filter(p => p.valor_causa > 0).sort((a, b) => b.valor_causa - a.valor_causa).slice(0, 20);
      const total = A.soma(l, 'valor_causa');
      return `<div class="grade">
        ${barras('Autores (nomes só de entidades)', nomeados('polo_ativo'), 15)}
        ${barras('Réus (nomes só de entidades)', nomeados('polo_passivo'), 15)}
        ${barras('Advogados do polo ativo', nomeados('advogado_ativo'), 15)}
        ${barras('Representação do polo passivo', nomeados('advogado_passivo'), 15)}
        ${barras('UF do autor principal', A.agrupar(l, 'uf_ativo'), 27)}
        <section class="cartao largo"><h3>20 maiores valores de causa</h3><p class="nota">Total do filtro: ${moeda(total)}. Estes 20 somam ${pct(A.soma(maiores, 'valor_causa'), total)}.</p>
        ${tabela(['Processo', 'Valor', 'Autor', 'Assunto'], maiores.map(p => `<tr><td>${esc(p.numero)}</td><td class="n">${moeda(p.valor_causa)}</td><td>${esc(p.polo_ativo)}</td><td>${esc(p.assunto)}</td></tr>`))}</section>
      </div>`;
    },
    qualidade(l) {
      return `<div class="grade acoes">${A.QUALIDADE.map(q => {
        const itens = l.filter(q.filtro);
        return `<button class="cartao acao" data-lista="${registrar(q.titulo, itens)}"><strong>${num(itens.length)}</strong><h3>${esc(q.titulo)}</h3><p class="nota">${pct(itens.length, l.length)} do filtro</p></button>`;
      }).join('')}</div>`;
    },
    processos(l) {
      return `<section class="cartao largo">${tabelaProcessos(l, 200)}
        <p class="nota">${num(l.length)} processos no filtro${l.length > 200 ? ' (200 na tela; a exportação leva todos)' : ''}.
        <button class="link" data-lista="${registrar('Processos filtrados', l)}">Abrir e exportar</button></p></section>`;
    },
    evolucao() {
      const outras = estado.importacoes.filter(i => i.id !== estado.atual.id && i.unidade === estado.atual.unidade);
      if (!outras.length) return vazio('Envie uma segunda planilha da mesma unidade, de outra data, para comparar.');
      const anterior = estado.cache.get(estado.comparar);
      const seletor = `<label class="linha">Comparar a planilha aberta com: <select id="sel-comparar"><option value="">escolha…</option>${outras.map(i =>
        `<option value="${i.id}" ${i.id === estado.comparar ? 'selected' : ''}>${dataBR(i.data_extracao)} — ${esc(i.nome_arquivo)}</option>`).join('')}</select></label>`;
      if (!anterior) return seletor;
      const imp = outras.find(i => i.id === estado.comparar);
      // a planilha de data mais antiga é sempre a base
      const baseEhOutra = imp.data_extracao <= estado.atual.data_extracao;
      const antes = baseEhOutra ? anterior : estado.todos;
      const depois = baseEhOutra ? estado.todos : anterior;
      // sigilosos não têm número gravado, então ficam fora do cruzamento
      const rastreavel = p => !p.sigiloso;
      const mapa = new Map(antes.filter(rastreavel).map(p => [p.numero, p]));
      const numeros = new Set(depois.filter(rastreavel).map(p => p.numero));
      const entraram = depois.filter(p => rastreavel(p) && !mapa.has(p.numero));
      const sairam = antes.filter(p => rastreavel(p) && !numeros.has(p.numero));
      const comuns = depois.filter(p => rastreavel(p) && mapa.has(p.numero));
      const mudaram = comuns.filter(p => mapa.get(p.numero).ultima_tarefa !== p.ultima_tarefa);
      const iguais = comuns.filter(p => mapa.get(p.numero).ultima_tarefa === p.ultima_tarefa);
      const semMov = comuns.filter(p => mapa.get(p.numero).data_ultima_mov === p.data_ultima_mov);
      const medidas = [['Acervo', () => true], ['Dependem da vara', p => p.na_vara], ['Parados +100 na vara', p => p.na_vara && p.dias_sem_mov > 100],
        ['Sobrestado pede providência', p => p.situacao === 'providenciar'], ['Minutar / assinar', p => p.situacao === 'minuta'],
        ['Conclusos para sentença', p => p.ordem_conclusao != null], ['Meta 1 pendente', p => p.lista_metas.includes('1')]];
      const [d1, d2] = [imp.data_extracao, estado.atual.data_extracao].sort();
      return `${seletor}<p class="nota">Comparação do acervo inteiro (os filtros não se aplicam; sigilosos só entram nos indicadores), de ${dataBR(d1)} a ${dataBR(d2)}.</p>
        <div class="kpis">${kpi('Entraram', entraram, 'novos no acervo')}${kpi('Saíram', sairam, 'baixados ou redistribuídos')}${kpi('Mudaram de tarefa', mudaram, 'entre os que permaneceram')}${kpi('Mesma tarefa', iguais, 'nas duas planilhas')}${kpi('Sem nova movimentação', semMov, 'no período', 'alerta')}</div>
        <section class="cartao largo"><h3>Variação por tarefa</h3><p class="nota">As 20 maiores mudanças de volume no período.</p>${tabela(['Tarefa', dataBR(d1), dataBR(d2), 'Variação'], [...new Set([...antes, ...depois].map(p => p.ultima_tarefa))].map(t => {
          const a = antes.filter(p => p.ultima_tarefa === t), b = depois.filter(p => p.ultima_tarefa === t);
          return { t: t || 'Não informada', a, b, v: b.length - a.length };
        }).filter(x => x.v).sort((x, y) => Math.abs(y.v) - Math.abs(x.v)).slice(0, 20).map(x =>
          `<tr><td>${esc(x.t)}</td>${celula(`${x.t} em ${dataBR(d1)}`, x.a)}${celula(`${x.t} em ${dataBR(d2)}`, x.b)}<td class="n">${x.v > 0 ? '▲ +' : '▼ '}${num(x.v)}</td></tr>`))}</section>
        <section class="cartao largo"><h3>Indicadores</h3>${tabela(['Indicador', dataBR(d1), dataBR(d2), 'Variação'], medidas.map(([nome, f]) => {
          const a = antes.filter(f), b = depois.filter(f), v = b.length - a.length;
          return `<tr><td>${nome}</td>${celula(`${nome} em ${dataBR(d1)}`, a)}${celula(`${nome} em ${dataBR(d2)}`, b)}<td class="n">${v > 0 ? '+' : ''}${num(v)}</td></tr>`;
        }))}</section>`;
    },
    importar() {
      return `<div class="grade"><section class="cartao largo"><h3>Enviar planilha</h3>
          <p class="nota">Arquivo .xlsx “Gestão do Acervo Atual – Lista de Processos”. Sistema aberto: não são gravados CPF, datas de nascimento, nomes de pessoas físicas nem números de processos sigilosos.</p>
          <label id="solta" class="solta">Arraste o arquivo aqui ou clique para escolher<input type="file" id="arquivo" accept=".xlsx" hidden></label>
          <div id="previa"></div></section>
        <section class="cartao largo"><h3>Planilhas gravadas</h3>${tabela(['Unidade', 'Extração', 'Arquivo', 'Processos', 'Complementares', ''], estado.importacoes.map(i =>
          `<tr><td>${esc(i.unidade)}</td><td class="n">${dataBR(i.data_extracao)}</td><td>${esc(i.nome_arquivo)}</td><td class="n">${num(i.total)}</td><td class="n">${num(i.complementares)}</td><td class="n"><button class="link perigo" data-excluir="${i.id}">Excluir</button></td></tr>`))}</section></div>`;
    }
  };

  const vazio = m => `<section class="cartao largo"><p class="nota">${esc(m)}</p></section>`;
  const carregando = m => { $('#conteudo').innerHTML = `<p class="carregando">${esc(m)}</p>`; };
  const avisar = e => { console.error(e); alert(e.message || e); };

  const PAGINAS = {
    painel: ['Painel', 'Diagnóstico do acervo e prioridades'], prioridade: ['Fila prioritária', 'O que movimentar primeiro'],
    plano: ['Plano de trabalho', 'Ritmo necessário para vencer as filas'], gargalos: ['Gargalos', 'Onde os processos se acumulam'],
    listas: ['Listas de ação', 'Listas prontas para distribuir à equipe'], metas: ['Metas CNJ', 'Pendências por meta'],
    gabinetes: ['Gabinetes', 'Visão por magistrado'], blocos: ['Demandas em bloco', 'Processos que podem ser tratados juntos'],
    partes: ['Partes e valores', 'Litigantes e valores de causa'], evolucao: ['Evolução', 'Comparação entre duas planilhas'],
    qualidade: ['Qualidade dos dados', 'Cadastros a conferir'], processos: ['Processos', 'Consulta ao acervo filtrado'],
    importar: ['Importar', 'Envio e gestão das planilhas']
  };

  // o cabeçalho segue o alinhamento da coluna
  function alinhar(raiz) {
    raiz.querySelectorAll('table').forEach(t => {
      const linha = t.querySelector('tbody tr');
      if (!linha) return;
      t.querySelectorAll('thead th').forEach((th, i) => { th.className = linha.children[i] ? linha.children[i].className.replace(/mono|zero/g, '') : ''; });
    });
  }

  function desenhar() {
    cliques = [];
    const aba = estado.atual ? estado.aba : 'importar';
    document.querySelectorAll('#abas button').forEach(b => b.classList.toggle('ativa', b.dataset.aba === aba));
    [$('#pagina').textContent, $('#subtitulo').textContent] = PAGINAS[aba];
    $('#filtros').hidden = !estado.atual || aba === 'importar' || aba === 'evolucao';
    $('#resumo').textContent = estado.atual
      ? `${estado.atual.unidade} · extração de ${dataBR(estado.atual.data_extracao)} · ${num(estado.vistos.length)} de ${num(estado.todos.length)} processos`
      : 'Nenhuma planilha gravada ainda.';
    $('#conteudo').innerHTML = TELAS[aba](estado.vistos);
    alinhar($('#conteudo'));
  }

  /* ---------- lista detalhada ---------- */
  const COLS = [
    ['Processo', p => p.numero], ['Classe', p => p.classe], ['Assunto', p => p.assunto], ['Magistrado', p => p.magistrado],
    ['Tarefa', p => p.ultima_tarefa], ['Dias na tarefa', p => p.dias_tarefa, 1], ['Dias sem mov.', p => p.dias_sem_mov, 1],
    ['Prioridade', p => p.prioridade ? 'Sim' : 'Não'], ['Autor 60+', p => p.faixa_idade], ['Autor', p => p.polo_ativo], ['Réu', p => p.polo_passivo],
    ['Valor da causa', p => p.valor_causa, 1], ['Metas', p => p.metas], ['Ordem conclusão', p => p.ordem_conclusao, 1]
  ];
  const EXTRAS = [
    ['Unidade', p => p.unidade], ['Distribuição', p => dataBR(p.data_distribuicao)], ['Julgamento', p => dataBR(p.data_julgamento)],
    ['Situação', p => p.situacao_nome], ['Última movimentação', p => p.ultima_mov], ['Processo de origem', p => p.processo_origem],
    ['Advocacia do autor', p => p.advogado_ativo], ['Sigiloso', p => p.sigiloso ? 'Sim' : 'Não'], ['Etiquetas', p => p.etiquetas]
  ];
  function tabelaProcessos(l, max) {
    return tabela(COLS.map(c => c[0]), l.slice(0, max).map(p => `<tr>${COLS.map(([nome, f, n]) => {
      const v = f(p);
      return `<td class="${n ? 'n' : ''}">${esc(nome === 'Valor da causa' ? moeda(v) : v ?? '–')}</td>`;
    }).join('')}</tr>`));
  }
  let aberta = null, visao = [], ordem = null, buscaLista = '';
  function abrirLista(i) {
    aberta = cliques[i];
    ordem = null;
    buscaLista = '';
    $('#lista-busca').value = '';
    pintarLista();
    $('#lista').showModal();
  }
  function pintarLista() {
    const q = buscaLista.trim().toLowerCase();
    visao = q ? aberta.itens.filter(p => COLS.some(([, f]) => String(f(p) ?? '').toLowerCase().includes(q))) : [...aberta.itens];
    if (ordem) {
      const f = COLS[ordem.col][1];
      visao.sort((a, b) => {
        const x = f(a), y = f(b);
        if (x == null || y == null) return (x == null) - (y == null);
        return ordem.dir * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR'));
      });
    }
    $('#lista-titulo').textContent = `${aberta.titulo} (${num(visao.length)})`;
    $('#lista-corpo').innerHTML = tabelaProcessos(visao, 500) + (visao.length > 500 ? '<p class="nota">500 na tela; a exportação leva todos.</p>' : '');
    alinhar($('#lista-corpo'));
    $('#lista-corpo').querySelectorAll('th').forEach((th, i) => {
      th.dataset.col = i;
      th.tabIndex = 0;
      if (ordem && ordem.col === i) th.textContent += ordem.dir > 0 ? ' ▲' : ' ▼';
    });
  }
  function ordenarPor(e) {
    const th = e.target.closest('th[data-col]');
    if (!th || (e.type === 'keydown' && e.key !== 'Enter')) return;
    const col = +th.dataset.col;
    ordem = ordem && ordem.col === col ? { col, dir: -ordem.dir } : { col, dir: COLS[col][2] ? -1 : 1 };
    pintarLista();
  }
  async function copiarNumeros() {
    const botao = $('#copiar');
    try {
      await navigator.clipboard.writeText(visao.filter(p => !p.sigiloso).map(p => p.numero).join('\n'));
      botao.textContent = 'Copiado';
    } catch { botao.textContent = 'Não foi possível copiar'; }
    setTimeout(() => { botao.textContent = 'Copiar números'; }, 2000);
  }
  function exportar() {
    const cols = [...COLS, ...EXTRAS];
    const dados = [cols.map(c => c[0]), ...visao.map(p => cols.map(([, f]) => f(p) ?? ''))];
    const ws = XLSX.utils.aoa_to_sheet(dados);
    ws['!cols'] = cols.map(c => ({ wch: c[2] ? 14 : 28 }));
    ws['!autofilter'] = { ref: ws['!ref'] };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Processos');
    const nome = aberta.titulo.normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/\s+/g, '_').slice(0, 60);
    XLSX.writeFile(wb, `${nome || 'lista'}_${estado.atual.data_extracao}.xlsx`);
  }

  /* ---------- importação ---------- */
  let previa = null, enviando = false;
  async function lerArquivo(arq) {
    const alvo = $('#previa');
    alvo.innerHTML = '<p class="carregando">Lendo a planilha… pode levar alguns segundos.</p>';
    await new Promise(r => setTimeout(r, 50));
    try {
      previa = window.Planilha.ler(new Uint8Array(await arq.arrayBuffer()), arq.name);
      const i = previa.info;
      const repetida = estado.importacoes.some(x => x.unidade === i.unidade && x.data_extracao === i.data_extracao);
      alvo.innerHTML = `<p><b>${esc(i.unidade)}</b> · extração de ${dataBR(i.data_extracao)} · ${num(i.total)} processos (${num(i.complementares)} complementares)</p>
        ${repetida ? '<p class="aviso">Já existe uma planilha desta unidade com a mesma data.</p>' : ''}
        <button type="button" id="gravar">Gravar no banco</button> <span id="progresso"></span>`;
    } catch (e) { previa = null; alvo.innerHTML = `<p class="aviso">${esc(e.message)}</p>`; }
  }
  async function gravar() {
    if (!previa || enviando) return;
    enviando = true;
    $('#gravar').disabled = true;
    const prog = $('#progresso');
    let id = null;
    try {
      const imp = checar(await sb.from('importacoes').insert(previa.info).select().single());
      id = imp.id;
      const l = previa.processos;
      for (let i = 0; i < l.length; i += 500) {
        checar(await sb.from('processos').insert(l.slice(i, i + 500).map(p => ({ ...p, importacao_id: id }))));
        prog.textContent = `Gravando… ${num(Math.min(i + 500, l.length))} de ${num(l.length)}`;
      }
      checar(await sb.from('importacoes').update({ status: 'concluida' }).eq('id', id));
      previa = null;
      await atualizarImportacoes();
      estado.aba = 'painel';
      await abrirImportacao(id);
    } catch (e) {
      if (id) await sb.from('importacoes').delete().eq('id', id);
      prog.textContent = '';
      $('#gravar') && ($('#gravar').disabled = false);
      avisar(e);
    } finally { enviando = false; }
  }
  async function excluir(id) {
    const i = estado.importacoes.find(x => x.id === id);
    if (!confirm(`Excluir a planilha de ${dataBR(i.data_extracao)} (${i.unidade}) e seus ${num(i.total)} processos? Não há como desfazer.`)) return;
    carregando('Excluindo…');
    try {
      checar(await sb.from('importacoes').delete().eq('id', id));
      estado.cache.delete(id);
      await atualizarImportacoes();
      await abrirImportacao(estado.atual && estado.atual.id);
    } catch (e) { avisar(e); desenhar(); }
  }

  async function iniciar() {
    try {
      carregando('Conectando…');
      await atualizarImportacoes();
      await abrirImportacao();
    } catch (e) {
      $('#conteudo').innerHTML = vazio(e.message);
    }
  }

  /* ---------- eventos ---------- */
  $('#sel-importacao').addEventListener('change', e => abrirImportacao(e.target.value).catch(avisar));
  $('#abas').addEventListener('click', e => {
    const b = e.target.closest('[data-aba]');
    if (b && !enviando) { estado.aba = b.dataset.aba; desenhar(); }
  });
  let espera;
  $('#filtros').addEventListener('input', e => {
    const k = e.target.dataset.f;
    if (!k) return;
    estado.filtros[k] = e.target.value;
    clearTimeout(espera);
    espera = setTimeout(() => { aplicarFiltros(); desenhar(); }, k === 'busca' ? 300 : 0);
  });
  $('#filtros').addEventListener('click', e => {
    if (e.target.id !== 'limpar') return;
    for (const k in estado.filtros) estado.filtros[k] = '';
    montarFiltros();
    desenhar();
  });
  $('#conteudo').addEventListener('click', e => {
    const l = e.target.closest('[data-lista]');
    if (l) return abrirLista(+l.dataset.lista);
    const x = e.target.closest('[data-excluir]');
    if (x) return excluir(x.dataset.excluir);
    if (e.target.id === 'gravar') gravar();
  });
  $('#conteudo').addEventListener('change', async e => {
    if (e.target.id === 'arquivo' && e.target.files[0]) lerArquivo(e.target.files[0]);
    if (e.target.id === 'plano-semanas') { estado.semanas = +e.target.value; desenhar(); }
    if (e.target.id === 'plano-servidores') { estado.servidores = Math.min(100, Math.max(1, Math.round(+e.target.value) || 1)); desenhar(); }
    if (e.target.id === 'sel-comparar') {
      estado.comparar = e.target.value;
      const imp = estado.importacoes.find(i => i.id === estado.comparar);
      try {
        if (imp) { carregando('Carregando planilha para comparação…'); await carregarProcessos(imp); }
      } catch (err) { estado.comparar = ''; avisar(err); }
      desenhar();
    }
  });
  ['dragover', 'drop'].forEach(t => document.addEventListener(t, e => {
    e.preventDefault();
    if (t === 'drop' && $('#solta') && e.dataTransfer.files[0]) lerArquivo(e.dataTransfer.files[0]);
  }));
  $('#fechar').addEventListener('click', () => $('#lista').close());
  $('#exportar').addEventListener('click', exportar);
  $('#imprimir').addEventListener('click', () => window.print());
  $('#copiar').addEventListener('click', copiarNumeros);
  $('#lista-busca').addEventListener('input', e => { buscaLista = e.target.value; pintarLista(); });
  $('#lista-corpo').addEventListener('click', ordenarPor);
  $('#lista-corpo').addEventListener('keydown', ordenarPor);
  document.querySelectorAll('#abas button').forEach(b => b.insertAdjacentHTML('afterbegin', G.icone(b.dataset.aba)));
  G.ativarDicas();
  window.addEventListener('beforeunload', e => { if (enviando) e.preventDefault(); });

  iniciar();
})();
