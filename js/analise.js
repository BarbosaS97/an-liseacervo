// Classificações e cálculos
(function () {
  const SITUACOES = {
    providenciar: { nome: 'Sobrestado que pede providência', vara: true },
    minuta: { nome: 'Minutar / assinar', vara: true },
    secretaria: { nome: 'Análise e cumprimento (secretaria)', vara: true },
    pagamento: { nome: 'RPV / precatório a preparar', vara: true },
    sobrestado: { nome: 'Sobrestado / suspenso', vara: false },
    instancia: { nome: 'Instância superior / Turma Recursal', vara: false },
    sirea: { nome: 'Remetido ao Sirea', vara: false },
    prazo: { nome: 'Prazo em curso', vara: false },
    contadoria: { nome: 'Contadoria / cálculos', vara: false }
  };

  // A ordem das regras importa
  function situacao(tarefa) {
    const t = (tarefa || '').toLowerCase();
    if (/sobrestad.*(prazo decorrido|avaliar peti)/.test(t)) return 'providenciar';
    if (/sobrestad|suspens/.test(t)) return 'sobrestado';
    if (/aguardando julgamento pela (inst|turma)/.test(t)) return 'instancia';
    if (/\[sirea\] processos remetidos ao sirea$/.test(t)) return 'sirea';
    if (/minutar|assinar|revisar/.test(t)) return 'minuta';
    if (/aguardando prazo(?!.*(analisar|avaliar))/.test(t)) return 'prazo';
    if (/elaborar c[aá]lculo|remetidos? .*contadoria/.test(t)) return 'contadoria';
    if (/(preparar|escolher tipo).*(rpv|precat|requisi)/.test(t)) return 'pagamento';
    return 'secretaria';
  }

  function fase(classe) {
    const c = (classe || '').toUpperCase();
    if (/EMBARGOS/.test(c)) return 'Conhecimento';
    return /CUMPRIMENTO|EXECU|HABILITA/.test(c) ? 'Execução / cumprimento' : 'Conhecimento';
  }

  const FAIXAS = [['0–30', 30], ['31–60', 60], ['61–100', 100], ['101–365', 365], ['+365', Infinity]];
  const faixa = d => d == null ? 'Sem dado' : FAIXAS.find(f => d <= f[1])[0];

  function metasDe(texto) {
    return texto ? (texto.replace(/^metas?/i, '').match(/\d+[A-Z]?/gi) || []) : [];
  }

  function preparar(lista) {
    for (const p of lista) {
      // o sistema de origem às vezes manda data do ano 0003, gerando centenas de milhares de dias
      p.tarefa_invalida = p.dias_tarefa > 36500;
      if (p.tarefa_invalida) p.dias_tarefa = p.data_tarefa = null;
      p.situacao = situacao(p.ultima_tarefa);
      p.situacao_nome = SITUACOES[p.situacao].nome;
      p.na_vara = SITUACOES[p.situacao].vara;
      p.fase = fase(p.classe);
      p.faixa_mov = faixa(p.dias_sem_mov);
      p.faixa_tarefa = faixa(p.dias_tarefa);
      p.lista_metas = metasDe(p.metas);
      p.ano_dist = p.data_distribuicao ? p.data_distribuicao.slice(0, 4) : 'Sem data';
      p.lista_etiquetas = p.etiquetas ? p.etiquetas.split(',').map(s => s.trim()).filter(Boolean) : [];
      p.valor_causa = p.valor_causa == null ? null : +p.valor_causa;
    }
    return lista;
  }

  // agrupa e devolve [{chave, itens}] do maior para o menor
  function agrupar(lista, chave) {
    const m = new Map();
    for (const p of lista) {
      let ks = typeof chave === 'function' ? chave(p) : p[chave];
      if (!Array.isArray(ks)) ks = [ks];
      for (const k of ks) {
        const nome = k == null || k === '' ? 'Não informado' : k;
        let g = m.get(nome);
        if (!g) m.set(nome, g = []);
        g.push(p);
      }
    }
    return [...m].map(([chave, itens]) => ({ chave, itens })).sort((a, b) => b.itens.length - a.itens.length);
  }

  function mediana(nums) {
    const v = nums.filter(n => n != null).sort((a, b) => a - b);
    if (!v.length) return null;
    const i = v.length >> 1;
    return v.length % 2 ? v[i] : Math.round((v[i - 1] + v[i]) / 2);
  }
  const maximo = nums => nums.reduce((m, n) => n != null && (m == null || n > m) ? n : m, null);
  const soma = (l, campo) => l.reduce((s, p) => s + (p[campo] || 0), 0);

  const porDias = campo => (a, b) => (b[campo] ?? -1) - (a[campo] ?? -1);

  const LISTAS = [
    { id: 'providenciar', titulo: 'Sobrestados que pedem providência', desc: 'Tarefa “Prazo decorrido” ou “Avaliar petição”.',
      filtro: p => p.situacao === 'providenciar', ordem: porDias('dias_tarefa') },
    { id: 'sentenca', titulo: 'Conclusos para sentença', desc: 'Com ordem cronológica de conclusão, na sequência da ordem.',
      filtro: p => p.ordem_conclusao != null, ordem: (a, b) => porDias('dias_tarefa')(a, b) || a.ordem_conclusao - b.ordem_conclusao },
    { id: 'parados', titulo: 'Parados há mais de 100 dias na fila da vara', desc: 'Sem movimentação há mais de 100 dias e dependendo de ato interno.',
      filtro: p => p.na_vara && p.dias_sem_mov > 100, ordem: porDias('dias_sem_mov') },
    { id: 'meta1', titulo: 'Meta 1 pendente na fila da vara', desc: 'Do mais antigo na tarefa para o mais novo.',
      filtro: p => p.na_vara && p.lista_metas.includes('1'), ordem: porDias('dias_tarefa') },
    { id: 'prio80', titulo: 'Possível prioridade 80+ não marcada', desc: 'Autor principal com 80 anos ou mais e prioridade “Não”. Conferir óbito e data de nascimento.',
      filtro: p => !p.prioridade && /^(80|110)/.test(p.faixa_idade || ''), ordem: porDias('dias_sem_mov') },
    { id: 'prio60', titulo: 'Possível prioridade 60–79 não marcada', desc: 'Autor principal idoso e prioridade “Não”.',
      filtro: p => !p.prioridade && p.faixa_idade === '60-79', ordem: porDias('dias_sem_mov') },
    { id: 'priopar', titulo: 'Prioritários parados há mais de 100 dias', desc: 'Marcados como prioridade e dependendo da vara.',
      filtro: p => p.prioridade && p.na_vara && p.dias_sem_mov > 100, ordem: porDias('dias_sem_mov') },
    { id: 'sobantigo', titulo: 'Sobrestados há mais de 1 ano', desc: 'Para revisar se o motivo da suspensão permanece.',
      filtro: p => p.situacao === 'sobrestado' && p.dias_tarefa > 365, ordem: porDias('dias_tarefa') },
    { id: 'manifest', titulo: 'Recebidos com manifestação', desc: 'Petições aguardando análise.',
      filtro: p => /com manifesta/i.test(p.ultima_tarefa || ''), ordem: porDias('dias_tarefa') },
    { id: 'valor', titulo: 'Causas acima de R$ 10 milhões', desc: 'Alto impacto; conferir também possíveis erros de cadastro.',
      filtro: p => p.valor_causa > 1e7, ordem: porDias('valor_causa') }
  ];

  const QUALIDADE = [
    { titulo: 'Sem data de distribuição', filtro: p => !p.data_distribuicao },
    { titulo: 'Sem assunto', filtro: p => !p.assunto },
    { titulo: 'Sem magistrado', filtro: p => !p.magistrado },
    { titulo: 'Sem tarefa informada', filtro: p => !p.ultima_tarefa },
    { titulo: 'Data da tarefa inválida', filtro: p => p.tarefa_invalida },
    { titulo: 'Valor da causa zero ou vazio', filtro: p => !p.valor_causa },
    { titulo: 'Autor com mais de 110 anos', filtro: p => p.faixa_idade === '110+' },
    { titulo: 'Movimentação de julgamento sem data de julgamento', filtro: p => p.mov_julgamento && !p.data_julgamento }
  ];

  /* ---------- pontuação da fila prioritária ---------- */
  const idoso80 = p => /^(80|110)/.test(p.faixa_idade || '');
  const CRITERIOS = [
    { nome: 'Meta 2 (processo antigo)', pts: 30, teste: p => p.lista_metas.some(m => m[0] === '2') },
    { nome: 'Meta 1', pts: 20, teste: p => p.lista_metas.includes('1') },
    { nome: 'Autor 80+', pts: 30, teste: idoso80 },
    { nome: 'Prioridade ou 60+', pts: 20, teste: p => !idoso80(p) && (p.prioridade || p.faixa_idade === '60-79') },
    { nome: 'Concluso p/ sentença', pts: 20, teste: p => p.ordem_conclusao != null },
    { nome: 'Sobrestado pede providência', pts: 10, teste: p => p.situacao === 'providenciar' }
  ];
  const PTS_PARADO = 40; // máximo, atingido com 2 anos sem movimentação
  function pontuar(p) {
    const motivos = [];
    let pontos = 0;
    for (const c of CRITERIOS) if (c.teste(p)) { pontos += c.pts; motivos.push(c.nome); }
    pontos += Math.round(Math.min((p.dias_sem_mov || 0) / 730, 1) * PTS_PARADO);
    if (p.dias_sem_mov > 100) motivos.push(p.dias_sem_mov.toLocaleString('pt-BR') + ' dias parado');
    return { p, pontos, motivos };
  }
  const filaPrioritaria = lista => lista.filter(p => p.na_vara).map(pontuar)
    .sort((a, b) => b.pontos - a.pontos || (b.p.dias_sem_mov || 0) - (a.p.dias_sem_mov || 0));

  const FILAS_PLANO = ['providenciar', 'manifest', 'parados', 'meta1', 'sentenca', 'priopar'];

  window.Analise = { CRITERIOS, PTS_PARADO, filaPrioritaria, FILAS_PLANO, SITUACOES, FAIXAS, LISTAS, QUALIDADE, preparar, agrupar, mediana, maximo, soma, situacao, fase };
})();
