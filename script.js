/* =========================
   Config / vibração / som
========================= */
const VIB_DANO     = 120;
const VIB_SANIDADE = 120;
const VIB_MORTE    = 250;

const somDano = new Audio("dano_sofrido.mp3");
somDano.volume = 0.4;

/* =========================
   Estado das barras
========================= */
let vidaAtual     = 100;
let sanidadeAtual = 100;

let timerVida     = null;
let timerSanidade = null;

const holdTimeouts  = {};
const holdIntervals = {};

/* =========================
   DOM refs
========================= */
const vidaBarFill       = document.getElementById("vida-barra");
const sanidadeBarFill   = document.getElementById("sanidade-barra");
const vidaAtualSpan     = document.getElementById("vida-atual");
const sanidadeAtualSpan = document.getElementById("sanidade-atual");
const vidaMaxInput      = document.getElementById("vida-max-input");
const sanidadeMaxInput  = document.getElementById("sanidade-max-input");

const vidaMaisBtn      = document.getElementById("vida-mais");
const vidaMenosBtn     = document.getElementById("vida-menos");
const sanidadeMaisBtn  = document.getElementById("sanidade-mais");
const sanidadeMenosBtn = document.getElementById("sanidade-menos");

const nomeEdit         = document.getElementById("nome-edit");
const itensListEl      = document.getElementById("itens-list");
const inventarioToggle = document.getElementById("inventario-toggle");
const vidaDragEl       = document.getElementById("vida-drag");
const sanidadeDragEl   = document.getElementById("sanidade-drag");

const ATTR_IDS = ["forca", "agilidade", "intelecto", "presenca", "vigor"];

/* =========================
   Utils
========================= */
function toIntSafe(v, fallback = 0) {
  const n = parseInt(v);
  return isNaN(n) ? fallback : n;
}

function tentarVibrar(ms) {
  if ("vibrate" in navigator) {
    try { navigator.vibrate(ms); } catch (_) {}
  }
}

/* =========================
   VISUAL: atualiza fill, valor exibido e classes de estado
========================= */
function atualizarBarraVisual(atual, max, fillEl, spanEl) {
  const safeMax = Math.max(1, toIntSafe(max, 1));
  const pct     = Math.max(0, Math.min(100, (atual / safeMax) * 100));

  fillEl.style.width  = pct + "%";
  spanEl.textContent  = atual;

  const eraZerado = fillEl.classList.contains("zerado");

  fillEl.classList.remove("critico", "zerado");
  spanEl.classList.remove("critico", "zerado");

  if (atual === 0) {
    fillEl.classList.add("zerado");
    spanEl.classList.add("zerado");
    if (!eraZerado) {
      const blocoEl = fillEl.closest(".bloco-barra");
      if (blocoEl) {
        blocoEl.classList.remove("tremendo");
        void blocoEl.offsetWidth;
        blocoEl.classList.add("tremendo");
        blocoEl.addEventListener("animationend", () => blocoEl.classList.remove("tremendo"), { once: true });
      }
    }
  } else if (pct <= 15) {
    fillEl.classList.add("critico");
    spanEl.classList.add("critico");
  }
}

/* =========================
   Agendamento vibração/som (1s debounce)
   FIX: morte detectada quando novo===0 && antes>0
        (cobre arrasto rápido que pula o valor 1)
========================= */
function agendarVida(novo, antes, options = {}) {
  clearTimeout(timerVida);
  if (!options.fromBar && novo >= antes) return;
  timerVida = setTimeout(() => {
    if (novo === 0 && antes > 0) {
      tentarVibrar(VIB_MORTE);
    } else {
      somDano.currentTime = 0;
      somDano.play().catch(() => {});
      tentarVibrar(VIB_DANO);
    }
    timerVida = null;
  }, 1000);
}

function agendarSanidade(novo, antes, options = {}) {
  clearTimeout(timerSanidade);
  if (!options.fromBar && novo >= antes) return;
  timerSanidade = setTimeout(() => {
    tentarVibrar(VIB_SANIDADE);
    timerSanidade = null;
  }, 1000);
}

/* =========================
   Alterar valor — função central
========================= */
function alterarValor(tipo, delta) {
  if (tipo === "vida") {
    const max   = Math.max(1, toIntSafe(vidaMaxInput.value, 100));
    const antes = vidaAtual;
    const novo  = Math.max(0, Math.min(vidaAtual + delta, max));
    if (novo !== antes) agendarVida(novo, antes);
    vidaAtual = novo;
    atualizarBarraVisual(vidaAtual, max, vidaBarFill, vidaAtualSpan);
  } else {
    const max   = Math.max(1, toIntSafe(sanidadeMaxInput.value, 100));
    const antes = sanidadeAtual;
    const novo  = Math.max(0, Math.min(sanidadeAtual + delta, max));
    if (novo !== antes) agendarSanidade(novo, antes);
    sanidadeAtual = novo;
    atualizarBarraVisual(sanidadeAtual, max, sanidadeBarFill, sanidadeAtualSpan);
  }
  salvarEstado();
}

/* =========================
   Hold — dispara imediatamente, repete após 300ms a cada 120ms
   FIX: sem listener de click para evitar double-fire após hold
========================= */
function startHold(id, tipo, delta) {
  stopHold(id);
  holdTimeouts[id] = setTimeout(() => {
    holdIntervals[id] = setInterval(() => alterarValor(tipo, delta), 120);
  }, 300);
}

function stopHold(id) {
  if (holdTimeouts[id])  { clearTimeout(holdTimeouts[id]);   holdTimeouts[id]  = null; }
  if (holdIntervals[id]) { clearInterval(holdIntervals[id]); holdIntervals[id] = null; }
}

function bindButton(el, id, tipo, delta) {
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    alterarValor(tipo, delta);   // primeira ação imediata
    startHold(id, tipo, delta);  // repetição após 300ms
  });
  el.addEventListener("pointerup",     () => stopHold(id));
  el.addEventListener("pointercancel", () => stopHold(id));
  el.addEventListener("pointerleave",  () => stopHold(id));
}

/* =========================
   Drag na barra de progresso (pointer events)
   containerEl = .barra-drag (área expandida de 26px)
   calcValor usa .barra-track interno para mapeamento preciso ao visual
========================= */
function setupBarDrag(containerEl, tipo) {
  const trackEl = containerEl.querySelector(".barra-track");
  let active = false, activeId = null;

  function calcValor(clientX, max) {
    const rect = trackEl.getBoundingClientRect();
    const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
    return Math.round((x / rect.width) * max);
  }

  containerEl.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    active = true; activeId = e.pointerId;
    try { containerEl.setPointerCapture(activeId); } catch (_) {}

    if (tipo === "vida") {
      const max   = Math.max(1, toIntSafe(vidaMaxInput.value, 100));
      const novo  = calcValor(e.clientX, max);
      const antes = vidaAtual;
      if (novo !== antes) agendarVida(novo, antes, { fromBar: true });
      vidaAtual = novo;
      atualizarBarraVisual(vidaAtual, max, vidaBarFill, vidaAtualSpan);
      salvarEstado();
    } else {
      const max   = Math.max(1, toIntSafe(sanidadeMaxInput.value, 100));
      const novo  = calcValor(e.clientX, max);
      const antes = sanidadeAtual;
      if (novo !== antes) agendarSanidade(novo, antes, { fromBar: true });
      sanidadeAtual = novo;
      atualizarBarraVisual(sanidadeAtual, max, sanidadeBarFill, sanidadeAtualSpan);
      salvarEstado();
    }
  });

  containerEl.addEventListener("pointermove", (e) => {
    if (!active || activeId !== e.pointerId) return;
    if (tipo === "vida") {
      const max   = Math.max(1, toIntSafe(vidaMaxInput.value, 100));
      const novo  = calcValor(e.clientX, max);
      const antes = vidaAtual;
      if (novo !== antes) agendarVida(novo, antes, { fromBar: true });
      vidaAtual = novo;
      atualizarBarraVisual(vidaAtual, max, vidaBarFill, vidaAtualSpan);
      salvarEstado();
    } else {
      const max   = Math.max(1, toIntSafe(sanidadeMaxInput.value, 100));
      const novo  = calcValor(e.clientX, max);
      const antes = sanidadeAtual;
      if (novo !== antes) agendarSanidade(novo, antes, { fromBar: true });
      sanidadeAtual = novo;
      atualizarBarraVisual(sanidadeAtual, max, sanidadeBarFill, sanidadeAtualSpan);
      salvarEstado();
    }
  });

  function release(e) {
    if (!active || activeId !== e.pointerId) return;
    try { containerEl.releasePointerCapture(activeId); } catch (_) {}
    active = false; activeId = null;
  }
  containerEl.addEventListener("pointerup",     release);
  containerEl.addEventListener("pointercancel", release);
}

/* =========================
   Items — helpers de texto e cursor
========================= */
const ITEM_CHAR_LIMIT   = 50;
const NOME_CHAR_LIMIT   = 60;
const ITENS_FIXED_COUNT = 6;

function placeCaretAtEnd(el) {
  el.focus();
  if (typeof window.getSelection !== "undefined" && typeof document.createRange !== "undefined") {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }
}

function insertTextAtCursor(text) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  range.deleteContents();
  const node = document.createTextNode(text);
  range.insertNode(node);
  range.setStartAfter(node);
  range.collapse(true);
  sel.removeAllRanges();
  sel.addRange(range);
}

function sanitizeTextForItem(raw) {
  if (!raw) return "";
  return raw.toString()
    .replace(/\r?\n/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, ITEM_CHAR_LIMIT);
}

/* FIX: listeners extraídos — attachItemListeners() é chamada
   em TODOS os divs (inclusive placeholders do HTML),
   corrigindo o bug onde os placeholders ficavam sem eventos. */
function attachItemListeners(div) {
  div.addEventListener("keydown", (e) => {
    if (e.key === "Enter") e.preventDefault();
  });

  div.addEventListener("paste", (e) => {
    e.preventDefault();
    const paste    = (e.clipboardData || window.clipboardData).getData("text") || "";
    const clean    = sanitizeTextForItem(paste);
    const current  = div.innerText || "";
    const toInsert = clean.slice(0, Math.max(0, ITEM_CHAR_LIMIT - current.length));
    if (toInsert.length > 0) insertTextAtCursor(toInsert);
    setTimeout(() => {
      const final = sanitizeTextForItem(div.innerText);
      if (final !== div.innerText) { div.innerText = final; placeCaretAtEnd(div); }
      salvarEstadoDebounced();
    }, 0);
  });

  div.addEventListener("input", () => {
    const clean = sanitizeTextForItem(div.innerText);
    if (clean !== div.innerText) { div.innerText = clean; placeCaretAtEnd(div); }
    salvarEstadoDebounced();
  });

  div.addEventListener("blur", salvarEstado);
}

function popularItens(arr) {
  let lis = Array.from(itensListEl.querySelectorAll("li"));

  while (lis.length > ITENS_FIXED_COUNT) { itensListEl.removeChild(lis.pop()); }
  while (lis.length < ITENS_FIXED_COUNT) {
    const li  = document.createElement("li");
    const bul = document.createElement("span");
    bul.className = "bullet-losango";
    bul.setAttribute("aria-hidden", "true");
    const div = document.createElement("div");
    div.className = "item-text";
    div.contentEditable = "true";
    div.spellcheck = false;
    li.appendChild(bul);
    li.appendChild(div);
    itensListEl.appendChild(li);
    lis.push(li);
  }

  for (let i = 0; i < ITENS_FIXED_COUNT; i++) {
    const texto = sanitizeTextForItem(arr[i] ?? "");
    let div = lis[i].querySelector(".item-text");
    if (!div) {
      div = document.createElement("div");
      div.className = "item-text";
      div.contentEditable = "true";
      lis[i].appendChild(div);
    }
    attachItemListeners(div); // garante listeners em placeholders pré-existentes do HTML
    if (div.innerText !== texto) div.innerText = texto;
  }
}

/* =========================
   Inventário — toggle colapso/expansão
========================= */
function toggleInventario() {
  const isExpanded = inventarioToggle.getAttribute("aria-expanded") === "true";
  const nowExpanded = !isExpanded;
  inventarioToggle.setAttribute("aria-expanded", String(nowExpanded));
  inventarioToggle.classList.toggle("collapsed", !nowExpanded);
  itensListEl.classList.toggle("collapsed",      !nowExpanded);
  salvarEstadoDebounced();
}

inventarioToggle.addEventListener("click", toggleInventario);
inventarioToggle.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleInventario(); }
});

/* =========================
   Abas — sistema multi-personagem
========================= */
let abas     = [];
let abaAtiva = 0;

const abasContainer    = document.getElementById("abas-container");
let presets            = [];
const presetsContainer = document.getElementById("presets-container");

function criarAbaVazia(nome) {
  return {
    nomeAba:          nome,
    vidaAtual:        100,
    vidaMax:          100,
    sanidadeAtual:    100,
    sanidadeMax:      100,
    nome:             "",
    atributos:        { forca: 0, agilidade: 0, intelecto: 0, presenca: 0, vigor: 0 },
    itens:            ["", "", "", "", "", ""],
    inventarioAberto: true
  };
}

function snapAbaAtual() {
  const aba = abas[abaAtiva];
  if (!aba) return;
  aba.vidaAtual     = vidaAtual;
  aba.vidaMax       = toIntSafe(vidaMaxInput.value, 100);
  aba.sanidadeAtual = sanidadeAtual;
  aba.sanidadeMax   = toIntSafe(sanidadeMaxInput.value, 100);
  aba.nome = (nomeEdit.innerText || "").replace(/\r?\n|\r/g, "").trim().slice(0, NOME_CHAR_LIMIT);
  const atributos = {};
  ATTR_IDS.forEach(id => {
    const el = document.getElementById("attr-" + id);
    atributos[id] = toIntSafe(el?.value, 0);
  });
  aba.atributos = atributos;
  aba.itens = Array.from(itensListEl.querySelectorAll(".item-text"))
    .map(d => sanitizeTextForItem(d.innerText))
    .slice(0, ITENS_FIXED_COUNT);
  while (aba.itens.length < ITENS_FIXED_COUNT) aba.itens.push("");
  aba.inventarioAberto = inventarioToggle.getAttribute("aria-expanded") === "true";
}

function carregarAba(aba) {
  vidaAtual     = Number(aba.vidaAtual     ?? 100);
  sanidadeAtual = Number(aba.sanidadeAtual ?? 100);
  vidaMaxInput.value     = Number(aba.vidaMax     ?? 100);
  sanidadeMaxInput.value = Number(aba.sanidadeMax ?? 100);
  nomeEdit.innerText = (aba.nome ?? "").replace(/\r?\n|\r/g, "").trim().slice(0, NOME_CHAR_LIMIT);
  const atributos = aba.atributos ?? {};
  ATTR_IDS.forEach(id => {
    const el = document.getElementById("attr-" + id);
    if (el) el.value = Math.min(99, Math.max(0, toIntSafe(atributos[id], 0)));
  });
  let itensSanitizados = (aba.itens || [])
    .map(i => sanitizeTextForItem(i))
    .slice(0, ITENS_FIXED_COUNT);
  while (itensSanitizados.length < ITENS_FIXED_COUNT) itensSanitizados.push("");
  popularItens(itensSanitizados);
  atualizarBarraVisual(vidaAtual, vidaMaxInput.value, vidaBarFill, vidaAtualSpan);
  atualizarBarraVisual(sanidadeAtual, sanidadeMaxInput.value, sanidadeBarFill, sanidadeAtualSpan);
  const invAberto = aba.inventarioAberto !== false;
  inventarioToggle.setAttribute("aria-expanded", String(invAberto));
  inventarioToggle.classList.toggle("collapsed", !invAberto);
  itensListEl.classList.toggle("collapsed",      !invAberto);
}

function renderizarAbas() {
  abasContainer.innerHTML = "";
  abas.forEach((aba, i) => {
    const tab = document.createElement("div");
    tab.className = "aba" + (i === abaAtiva ? " aba-ativa" : "");
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", String(i === abaAtiva));

    const nomeSpan = document.createElement("span");
    nomeSpan.className   = "aba-nome";
    nomeSpan.textContent = aba.nomeAba || ("Agente " + (i + 1));

    const fechar = document.createElement("button");
    fechar.className  = "aba-fechar";
    fechar.innerHTML  = "&times;";
    fechar.title      = "Remover personagem";
    fechar.disabled   = abas.length === 1;
    fechar.addEventListener("click", (e) => { e.stopPropagation(); removerAba(i); });

    tab.appendChild(nomeSpan);
    tab.appendChild(fechar);
    tab.addEventListener("click",    ()  => trocarAba(i));
    tab.addEventListener("dblclick", (e) => {
      if (e.target.closest(".aba-fechar")) return;
      iniciarRenomear(tab, nomeSpan, i);
    });
    abasContainer.appendChild(tab);
  });

  const addBtn = document.createElement("button");
  addBtn.className   = "aba-adicionar";
  addBtn.textContent = "+";
  addBtn.title       = "Novo personagem";
  addBtn.addEventListener("click", adicionarAba);
  abasContainer.appendChild(addBtn);
}

function trocarAba(idx) {
  if (idx === abaAtiva) return;
  snapAbaAtual();
  abaAtiva = idx;
  renderizarAbas();
  carregarAba(abas[abaAtiva]);
  salvarTudo();
}

function adicionarAba() {
  snapAbaAtual();
  abas.push(criarAbaVazia("Agente " + (abas.length + 1)));
  abaAtiva = abas.length - 1;
  renderizarAbas();
  carregarAba(abas[abaAtiva]);
  salvarTudo();
  const tabs = abasContainer.querySelectorAll(".aba");
  if (tabs[abaAtiva]) tabs[abaAtiva].scrollIntoView({ inline: "nearest" });
}

function removerAba(idx) {
  if (abas.length === 1) return;
  abas.splice(idx, 1);
  if (abaAtiva >= abas.length) abaAtiva = abas.length - 1;
  else if (abaAtiva > idx)    abaAtiva--;
  renderizarAbas();
  carregarAba(abas[abaAtiva]);
  salvarTudo();
}

function iniciarRenomear(tabEl, nomeEl, idx) {
  if (tabEl.querySelector(".aba-nome-input")) return;
  let confirmado = false;
  const input    = document.createElement("input");
  input.type      = "text";
  input.className = "aba-nome-input";
  input.value     = abas[idx].nomeAba;
  input.maxLength = 30;
  nomeEl.replaceWith(input);
  input.focus();
  input.select();

  function confirmar() {
    if (confirmado) return;
    confirmado = true;
    abas[idx].nomeAba = input.value.trim() || abas[idx].nomeAba;
    salvarTudo();
    renderizarAbas();
  }
  input.addEventListener("blur",    confirmar);
  input.addEventListener("click",   (e) => e.stopPropagation());
  input.addEventListener("dblclick",(e) => e.stopPropagation());
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter")  { e.preventDefault(); input.blur(); }
    if (e.key === "Escape") { input.value = abas[idx].nomeAba; input.blur(); }
  });
}

/* =========================
   Presets — modelos de personagem
========================= */
function criarPresetDaAba() {
  snapAbaAtual();
  const aba = abas[abaAtiva];
  if (!aba) return null;
  const atributos = {};
  ATTR_IDS.forEach(id => { atributos[id] = aba.atributos?.[id] ?? 0; });
  return {
    nomePreset:  aba.nomeAba,
    vidaMax:     aba.vidaMax,
    sanidadeMax: aba.sanidadeMax,
    atributos
  };
}

function salvarComoPreset() {
  const p = criarPresetDaAba();
  if (!p) return;
  presets.push(p);
  renderizarPresets();
  salvarTudo();
}

function aplicarPreset(preset) {
  snapAbaAtual();
  const aba         = criarAbaVazia(preset.nomePreset);
  aba.vidaMax       = preset.vidaMax;
  aba.vidaAtual     = preset.vidaMax;
  aba.sanidadeMax   = preset.sanidadeMax;
  aba.sanidadeAtual = preset.sanidadeMax;
  aba.atributos     = { ...preset.atributos };
  abas.push(aba);
  abaAtiva = abas.length - 1;
  renderizarAbas();
  carregarAba(aba);
  salvarTudo();
  const tabs = abasContainer.querySelectorAll(".aba");
  if (tabs[abaAtiva]) tabs[abaAtiva].scrollIntoView({ inline: "nearest" });
}

function removerPreset(idx) {
  presets.splice(idx, 1);
  renderizarPresets();
  salvarTudo();
}

function iniciarRenomearPreset(chipEl, nomeEl, idx) {
  if (chipEl.querySelector(".aba-nome-input")) return;
  let confirmado = false;
  const input    = document.createElement("input");
  input.type      = "text";
  input.className = "aba-nome-input";
  input.value     = presets[idx].nomePreset;
  input.maxLength = 30;
  nomeEl.replaceWith(input);
  input.focus();
  input.select();

  function confirmar() {
    if (confirmado) return;
    confirmado = true;
    presets[idx].nomePreset = input.value.trim() || presets[idx].nomePreset;
    salvarTudo();
    renderizarPresets();
  }
  input.addEventListener("blur",    confirmar);
  input.addEventListener("click",   (e) => e.stopPropagation());
  input.addEventListener("dblclick",(e) => e.stopPropagation());
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter")  { e.preventDefault(); input.blur(); }
    if (e.key === "Escape") { input.value = presets[idx].nomePreset; input.blur(); }
  });
}

function renderizarPresets() {
  presetsContainer.innerHTML = "";

  presets.forEach((preset, i) => {
    const chip = document.createElement("div");
    chip.className = "preset-chip";

    const nomeSpan       = document.createElement("span");
    nomeSpan.className   = "preset-chip-nome";
    nomeSpan.textContent = preset.nomePreset;

    const del       = document.createElement("button");
    del.className   = "preset-chip-del";
    del.innerHTML   = "&times;";
    del.title       = "Remover preset";
    del.addEventListener("click", (e) => { e.stopPropagation(); removerPreset(i); });

    chip.appendChild(nomeSpan);
    chip.appendChild(del);
    chip.addEventListener("click",    ()  => aplicarPreset(preset));
    chip.addEventListener("dblclick", (e) => {
      if (e.target.closest(".preset-chip-del")) return;
      iniciarRenomearPreset(chip, nomeSpan, i);
    });
    presetsContainer.appendChild(chip);
  });

  const salvarBtn       = document.createElement("button");
  salvarBtn.className   = "btn-salvar-preset";
  salvarBtn.textContent = "+ preset";
  salvarBtn.title       = "Salvar configurações da aba ativa (máx vida/sanidade + atributos) como preset";
  salvarBtn.addEventListener("click", salvarComoPreset);
  presetsContainer.appendChild(salvarBtn);
}

/* =========================
   Persistência
========================= */
let salvarTimeout = null;

function salvarEstadoDebounced() {
  if (salvarTimeout) clearTimeout(salvarTimeout);
  salvarTimeout = setTimeout(salvarTudo, 300);
}

function salvarEstado() { salvarTudo(); }

function salvarTudo() {
  snapAbaAtual();
  localStorage.setItem("painelRPG_v3", JSON.stringify({ abaAtiva, abas, presets }));
}

function carregarTudo() {
  const salvo = localStorage.getItem("painelRPG_v3");
  if (!salvo) {
    const legado = localStorage.getItem("painelRPG_v2");
    if (legado) {
      try {
        const e   = JSON.parse(legado);
        const aba = criarAbaVazia("Agente 1");
        aba.vidaAtual        = Number(e.vidaAtual     ?? 100);
        aba.vidaMax          = Number(e.vidaMax        ?? 100);
        aba.sanidadeAtual    = Number(e.sanidadeAtual  ?? 100);
        aba.sanidadeMax      = Number(e.sanidadeMax    ?? 100);
        aba.nome             = (e.nome ?? "").replace(/\r?\n|\r/g, "").trim().slice(0, NOME_CHAR_LIMIT);
        aba.atributos        = e.atributos ?? {};
        aba.itens            = e.itens || [];
        aba.inventarioAberto = e.inventarioAberto !== false;
        abas = [aba]; abaAtiva = 0; presets = [];
        renderizarAbas(); renderizarPresets(); carregarAba(abas[0]);
        salvarTudo();
        return;
      } catch (_) {}
    }
    abas = [criarAbaVazia("Agente 1")]; abaAtiva = 0; presets = [];
    renderizarAbas(); renderizarPresets(); carregarAba(abas[0]);
    return;
  }
  try {
    const data = JSON.parse(salvo);
    abas = (data.abas || [criarAbaVazia("Agente 1")])
      .map(a => Object.assign(criarAbaVazia(""), a));
    abaAtiva = Math.max(0, Math.min(data.abaAtiva ?? 0, abas.length - 1));
    presets  = data.presets || [];
    renderizarAbas();
    renderizarPresets();
    carregarAba(abas[abaAtiva]);
  } catch (err) {
    console.error("Erro ao carregar estado:", err);
    abas = [criarAbaVazia("Agente 1")]; abaAtiva = 0; presets = [];
    renderizarAbas(); renderizarPresets(); carregarAba(abas[0]);
  }
}

/* =========================
   Bindings dos botões
========================= */
bindButton(vidaMaisBtn,      "vida-mais",      "vida",     1);
bindButton(vidaMenosBtn,     "vida-menos",     "vida",    -1);
bindButton(sanidadeMaisBtn,  "sanidade-mais",  "sanidade", 1);
bindButton(sanidadeMenosBtn, "sanidade-menos", "sanidade",-1);

/* FIX: max inputs — atualiza visual enquanto digita (sem forçar snap para 1);
   firma o valor válido apenas no blur. */
vidaMaxInput.addEventListener("input", () => {
  const val = toIntSafe(vidaMaxInput.value, 0);
  if (val < 1) return;
  if (vidaAtual > val) vidaAtual = val;
  atualizarBarraVisual(vidaAtual, val, vidaBarFill, vidaAtualSpan);
  salvarEstadoDebounced();
});
vidaMaxInput.addEventListener("blur", () => {
  const novoMax = Math.max(1, toIntSafe(vidaMaxInput.value, 1));
  vidaMaxInput.value = novoMax;
  if (vidaAtual > novoMax) vidaAtual = novoMax;
  atualizarBarraVisual(vidaAtual, novoMax, vidaBarFill, vidaAtualSpan);
  salvarEstado();
});

sanidadeMaxInput.addEventListener("input", () => {
  const val = toIntSafe(sanidadeMaxInput.value, 0);
  if (val < 1) return;
  if (sanidadeAtual > val) sanidadeAtual = val;
  atualizarBarraVisual(sanidadeAtual, val, sanidadeBarFill, sanidadeAtualSpan);
  salvarEstadoDebounced();
});
sanidadeMaxInput.addEventListener("blur", () => {
  const novoMax = Math.max(1, toIntSafe(sanidadeMaxInput.value, 1));
  sanidadeMaxInput.value = novoMax;
  if (sanidadeAtual > novoMax) sanidadeAtual = novoMax;
  atualizarBarraVisual(sanidadeAtual, novoMax, sanidadeBarFill, sanidadeAtualSpan);
  salvarEstado();
});

/* FIX: nome — bloqueia Enter, limita NOME_CHAR_LIMIT, remove quebras */
nomeEdit.addEventListener("keydown", (e) => {
  if (e.key === "Enter") e.preventDefault();
});
nomeEdit.addEventListener("input", () => {
  let txt = nomeEdit.innerText.replace(/\r?\n|\r/g, "");
  if (txt.length > NOME_CHAR_LIMIT) txt = txt.slice(0, NOME_CHAR_LIMIT);
  if (txt !== nomeEdit.innerText) { nomeEdit.innerText = txt; placeCaretAtEnd(nomeEdit); }
  salvarEstadoDebounced();
});
nomeEdit.addEventListener("blur", salvarEstado);

/* Atributos — valida e salva (máx 99 = 2 dígitos) */
ATTR_IDS.forEach(id => {
  const el = document.getElementById("attr-" + id);
  if (!el) return;
  el.addEventListener("input", () => {
    const val = toIntSafe(el.value, 0);
    if (val > 99) el.value = 99;
    if (val < 0)  el.value = 0;
    salvarEstadoDebounced();
  });
  el.addEventListener("blur", () => {
    el.value = Math.min(99, Math.max(0, toIntSafe(el.value, 0)));
    salvarEstado();
  });
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); el.blur(); }
  });
});

setupBarDrag(vidaDragEl,     "vida");
setupBarDrag(sanidadeDragEl, "sanidade");

/* =========================
   Inicialização
========================= */
carregarTudo();
