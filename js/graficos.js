// Componentes visuais (sem bibliotecas)
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => n == null ? '–' : n.toLocaleString('pt-BR');
  const pct = (n, t) => t ? (100 * n / t).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%' : '–';

  const ICONES = {
    painel: 'M3 3h8v10H3zM13 3h8v6h-8zM13 11h8v10h-8zM3 15h8v6H3z',
    prioridade: 'M5 21V4h11l-1 4h4l-2 7H7v6z',
    plano: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M8 15l3 3 5-5',
    gargalos: 'M4 4h16l-6 8v7l-4 2v-9z',
    listas: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',
    metas: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8zM12 12h.01',
    gabinetes: 'M12 3a4 4 0 100 8 4 4 0 000-8zM4 21c0-4 4-7 8-7s8 3 8 7',
    blocos: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
    partes: 'M4 21V8l8-5 8 5v13M9 21v-7h6v7',
    qualidade: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
    evolucao: 'M3 20h18M4 16l5-6 4 3 7-8M15 5h5v5',
    processos: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7',
    importar: 'M12 16V4M7 9l5-5 5 5M4 17v4h16v-4'
  };
  const icone = n => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONES[n] || ''}"/></svg>`;

  // colunas verticais (uma série)
  function colunas(itens) {
    const topo = Math.max(1, ...itens.map(i => i.valor));
    return `<div class="colunas">${itens.map(i => `<button class="col" data-lista="${i.lista}" data-tip="${esc(i.dica || i.rotulo)}: ${num(i.valor)}">
      <span class="area">${i.valor === topo ? `<em>${num(i.valor)}</em>` : ''}<i style="height:${i.valor ? Math.max(1.5, 100 * i.valor / topo) : 0}%"></i></span><span class="x">${esc(i.rotulo)}</span></button>`).join('')}</div>`;
  }

  // intensidade (1 a 6) das células do mapa de calor
  const nivel = (v, max) => v ? Math.max(1, Math.ceil(6 * Math.sqrt(v / max))) : 0;

  // tooltip único para todos os elementos com data-tip
  function ativarDicas() {
    const dica = document.createElement('div');
    dica.id = 'dica';
    dica.hidden = true;
    document.body.appendChild(dica);
    const mostrar = (alvo, x, y) => {
      // dentro de um <dialog> aberto o tooltip precisa estar no próprio dialog
      (alvo.closest('dialog') || document.body).appendChild(dica);
      dica.textContent = alvo.dataset.tip;
      dica.hidden = false;
      dica.style.left = Math.max(8, Math.min(x + 12, window.innerWidth - dica.offsetWidth - 8)) + 'px';
      dica.style.top = Math.max(8, y - dica.offsetHeight - 10) + 'px';
    };
    document.addEventListener('pointermove', e => {
      const a = e.target.closest && e.target.closest('[data-tip]');
      if (a) mostrar(a, e.clientX, e.clientY); else dica.hidden = true;
    });
    document.addEventListener('focusin', e => {
      if (e.target.dataset && e.target.dataset.tip) { const r = e.target.getBoundingClientRect(); mostrar(e.target, r.left, r.top); }
    });
    ['focusout', 'click', 'scroll'].forEach(t => document.addEventListener(t, () => { dica.hidden = true; }, true));
  }

  window.G = { esc, num, pct, icone, colunas, nivel, ativarDicas };
})();
