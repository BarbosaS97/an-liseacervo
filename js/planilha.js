// Leitura da planilha "Gestão do Acervo Atual - Lista de Processos"
(function () {
  const COLUNAS = {
    numero: 'Número do Processo', unidade: 'Unidade', classe: 'Classe', grupo_assunto: 'Grupo do Assunto',
    assunto: 'Assunto', temas: 'Temas', cargo: 'Cargo', magistrado: 'Magistrado',
    data_distribuicao: 'Última Distribuição', data_julgamento: 'Data do Primeiro Julgamento',
    tipo_julgamento: 'Tipo do Primeiro Julgamento', mov_julgamento: 'Movimentação do Primeiro Julgamento',
    ultima_mov: 'Última Movimentação', data_ultima_mov: 'Data Última Movimentação',
    dias_sem_mov: 'Dias sem Movimentação', ultima_tarefa: 'Última Tarefa', data_tarefa: 'Data da Última Tarefa',
    dias_tarefa: 'Dias na Tarefa', processo_origem: 'Número do Processo de Origem', prioridade: 'Prioridade',
    etiquetas: 'Etiquetas do processo', polo_ativo: 'Polo Ativo (principal)',
    nascimento_ativo: 'Data de Nascimento do Polo Ativo (principal)', uf_ativo: 'UF do Polo Ativo (principal)',
    advogado_ativo: 'Advogado do Polo Ativo (principal)', polo_passivo: 'Polo Passivo (principal)',
    advogado_passivo: 'Advogado do Polo Passivo (principal)', juizo_digital: 'Juízo 100% Digital',
    valor_causa: 'Valor Causa', ordem_conclusao: 'Ordem Cronológica de Conclusão', metas: 'Metas Pendentes',
    sigiloso: 'Sigilo /Segredo Justiça', unidade_anterior: 'Nome da Unidade Judiciária Anterior'
  };
  // usadas só durante a leitura, para decidir o que pode ser gravado
  const APOIO = { doc_ativo: 'CPF/CNPJ do Polo Ativo (principal)', doc_passivo: 'CPF/CNPJ do Polo Passivo (principal)' };
  const DATAS = ['data_distribuicao', 'data_julgamento', 'data_ultima_mov', 'data_tarefa', 'nascimento_ativo'];
  const ORGAO = /procuradoria|advocacia|defensoria|minist[eé]rio p[uú]blico/i;
  const INTEIROS = ['dias_sem_mov', 'dias_tarefa', 'ordem_conclusao'];
  const BOOLEANOS = ['prioridade', 'juizo_digital', 'sigiloso'];
  const COR_COMPLEMENTAR = 'CE6300';

  const limpar = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const vazio = s => s === '' || /^registro nulo( \(-3\))?$/i.test(s);

  function paraData(v) {
    if (typeof v === 'number') return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
    const s = limpar(v);
    let m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    m = s.match(/^\d{4}-\d{2}-\d{2}/);
    return m ? m[0] : null;
  }

  function ler(buffer, nomeArquivo) {
    const wb = XLSX.read(buffer, { type: 'array', cellStyles: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const linhas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true, range: refReal(ws) });

    const iCab = linhas.findIndex(l => l && l.some(c => limpar(c) === COLUNAS.numero));
    if (iCab < 0) throw new Error('Não encontrei o cabeçalho "Número do Processo". É a planilha "Lista de Processos" do acervo?');
    const cab = linhas[iCab].map(limpar);
    const idx = {};
    const faltando = [];
    for (const [campo, titulo] of Object.entries({ ...COLUNAS, ...APOIO })) {
      idx[campo] = cab.indexOf(titulo);
      if (idx[campo] < 0) faltando.push(titulo);
    }
    if (faltando.length) throw new Error('Colunas ausentes na planilha: ' + faltando.join('; '));

    let unidade = '';
    for (const l of linhas.slice(0, iCab)) {
      if (l && /^unidade:?$/i.test(limpar(l[0]))) unidade = limpar(l[1]);
    }

    const processos = [];
    const docs = [];
    const vistos = new Set();
    let extracao = '';
    for (let r = iCab + 1; r < linhas.length; r++) {
      const l = linhas[r];
      if (!l) continue;
      const numero = limpar(l[idx.numero]);
      if (!numero || vistos.has(numero)) continue;
      vistos.add(numero);
      const p = {};
      for (const campo of Object.keys(COLUNAS)) {
        // datas: usa o número gravado na célula, sem conversão de fuso
        const cel = DATAS.includes(campo) ? ws[XLSX.utils.encode_cell({ r, c: idx[campo] })] : null;
        const bruto = DATAS.includes(campo) ? (cel ? cel.v : null) : l[idx[campo]];
        const texto = limpar(bruto);
        if (BOOLEANOS.includes(campo)) p[campo] = /^sim$/i.test(texto);
        else if (vazio(texto)) p[campo] = null;
        else if (DATAS.includes(campo)) p[campo] = paraData(bruto);
        else if (INTEIROS.includes(campo)) p[campo] = Number.isFinite(+texto) ? Math.round(+texto) : null;
        else if (campo === 'valor_causa') p[campo] = Number.isFinite(+bruto) ? Math.round(+bruto * 100) / 100 : null;
        else p[campo] = texto;
      }
      // linhas pintadas de laranja = "Pendentes Complementares" (fora do critério DataJud)
      const celula = ws[XLSX.utils.encode_cell({ r, c: idx.numero })];
      const cor = celula && celula.s && celula.s.fgColor && celula.s.fgColor.rgb;
      p.complementar = String(cor || '').toUpperCase().endsWith(COR_COMPLEMENTAR);
      // data da extração = data da última movimentação + dias sem movimentação
      if (p.data_ultima_mov && p.dias_sem_mov != null) {
        const d = new Date(Date.parse(p.data_ultima_mov) + p.dias_sem_mov * 86400000).toISOString().slice(0, 10);
        if (d > extracao) extracao = d;
      }
      processos.push(p);
      docs.push({ ativo: limpar(l[idx.doc_ativo]), passivo: limpar(l[idx.doc_passivo]) });
    }
    if (!processos.length) throw new Error('A planilha não tem processos.');
    const data = extracao || new Date().toISOString().slice(0, 10);
    let sigilosos = 0;
    // levantados antes de anonimizar: um processo pode citar pessoa ou sigiloso de outro
    const numerosSigilosos = new Set(processos.filter(p => p.sigiloso).map(p => p.numero));
    const pessoas = new Set();
    processos.forEach((p, i) => {
      const lista = [docs[i].ativo.includes('/') ? null : p.polo_ativo, docs[i].passivo.includes('/') ? null : p.polo_passivo,
        ...[p.advogado_ativo, p.advogado_passivo].filter(n => n && !ORGAO.test(n))];
      for (const n of lista) if (n && !/^(uni[aã]o|instituto|diretor|presidente|delegado|superintendente|coordenador|secret[aá]rio|chefe|funda[cç][aã]o|ag[eê]ncia|conselho|caixa|banco|fazenda)/i.test(n)) pessoas.add(semAcento(n));
    });
    processos.forEach((p, i) => anonimizar(p, docs[i], data, p.sigiloso ? ++sigilosos : 0));
    limparCitacoes(processos, pessoas, numerosSigilosos);
    return {
      info: {
        unidade: unidade || processos[0].unidade || 'Não informada',
        nome_arquivo: nomeArquivo,
        data_extracao: data,
        total: processos.length,
        complementares: processos.filter(p => p.complementar).length
      },
      processos
    };
  }

  // O sistema é aberto: nada que identifique pessoa física vai para o banco
  function anonimizar(p, doc, dataRef, nSigiloso) {
    const nomes = [p.polo_ativo, p.polo_passivo, p.advogado_ativo, p.advogado_passivo];
    if (p.nascimento_ativo) {
      let a = +dataRef.slice(0, 4) - +p.nascimento_ativo.slice(0, 4);
      if (dataRef.slice(5) < p.nascimento_ativo.slice(5)) a--;
      p.faixa_idade = a > 110 ? '110+' : a >= 80 ? '80-110' : a >= 60 ? '60-79' : null;
    } else p.faixa_idade = null;
    delete p.nascimento_ativo;
    const entidade = (nome, d) => !nome ? null : d.includes('/') ? nome.replace(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g, '').trim() : 'Pessoa física ou sem CNPJ';
    p.polo_ativo = entidade(p.polo_ativo, doc.ativo);
    p.polo_passivo = entidade(p.polo_passivo, doc.passivo);
    for (const c of ['advogado_ativo', 'advogado_passivo']) p[c] = p[c] && (ORGAO.test(p[c]) ? p[c] : 'Advocacia particular');
    if (p.etiquetas) {
      // descarta etiquetas com CPF ou com o nome de alguém do próprio processo
      const pares = nomes.filter(Boolean).map(n => semAcento(n).split(' ')).filter(t => t.length > 1).map(t => t[0] + ' ' + t[1]);
      p.etiquetas = p.etiquetas.split(',').map(s => s.trim()).filter(t => t && !/\d{3}\.\d{3}\.\d{3}|\b\d{11}\b/.test(t) && !pares.some(n => semAcento(t).includes(n))).join(', ') || null;
    }
    if (nSigiloso) {
      p.numero = 'SIGILOSO ' + String(nSigiloso).padStart(4, '0');
      p.etiquetas = p.processo_origem = p.faixa_idade = p.polo_ativo = p.polo_passivo = p.advogado_ativo = p.advogado_passivo = null;
    }
  }
  function limparCitacoes(processos, pessoas, sigilosos) {
    const trechos = new Set();
    for (const n of pessoas) {
      const t = n.split(/\s+/);
      if (t.length > 1) trechos.add(t.slice(0, 3).join(' '));
    }
    const citaPessoa = texto => {
      const t = semAcento(texto).split(/[^A-Z]+/).filter(Boolean);
      return t.some((_, i) => trechos.has(t.slice(i, i + 2).join(' ')) && i + 2 <= t.length || trechos.has(t.slice(i, i + 3).join(' ')) && i + 3 <= t.length);
    };
    const citaSigiloso = texto => (texto.match(/\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}/g) || []).some(n => sigilosos.has(n)) ||
      [...sigilosos].some(n => texto.includes(n.slice(0, 15).replace(/^0+/, '')));
    for (const p of processos) {
      if (p.processo_origem && sigilosos.has(p.processo_origem)) p.processo_origem = null;
      if (p.etiquetas) p.etiquetas = p.etiquetas.split(', ').filter(t => (/^\*DR/i.test(t) || !citaPessoa(t)) && !(/\d{4,7}-\d{2}\.\d{4}/.test(t) && citaSigiloso(t))).join(', ') || null;
      for (const c of ['polo_ativo', 'polo_passivo']) if (p[c] && pessoas.has(semAcento(p[c]))) p[c] = 'Pessoa física ou sem CNPJ';
    }
  }
  const semAcento = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

  // Alguns sistemas gravam a dimensão errada na planilha: recalcula pelo conteúdo
  function refReal(ws) {
    let maxR = 0, maxC = 0;
    for (const k of Object.keys(ws)) {
      if (k[0] === '!') continue;
      const c = XLSX.utils.decode_cell(k);
      if (c.r > maxR) maxR = c.r;
      if (c.c > maxC) maxC = c.c;
    }
    return XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxR, c: maxC } });
  }

  window.Planilha = { ler };
})();
