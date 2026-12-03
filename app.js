(() => {
  "use strict";

  const STORAGE_PRODUCTS_KEY = "catalogo_productos_v1";
  const STORAGE_CART_KEY = "catalogo_carrito_v1";
  const STORAGE_PRICE_MODE_KEY = "catalogo_modo_precio_v1";
  const STORAGE_ADMIN_SESSION_KEY = "catalogo_admin_auth_v1";
  const ADMIN_PASSWORD_HASH = "3243b74924f4a5665fae22adf8e058c17025414452399fece393bb20d20ab3aa";
  const FALLBACK_IMAGE = "img/placeholder.svg";

  const state = {
    productos: [],
    carrito: {}, // { [productId]: cantidad }
    vistaActual: "cliente",
    adminAuthenticated: sessionStorage.getItem(STORAGE_ADMIN_SESSION_KEY) === "1",
    modoPrecio: "minorista", // "minorista" | "mayorista"
    filtroCliente: "todos", // "todos" | "ofertas" | "stock"
    busquedaCliente: "",
    filtroAdmin: "todos", // "todos" | "activos" | "eliminados"
    busquedaAdmin: ""
  };

  // ==================== UTILIDADES ====================
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => document.querySelectorAll(selector);

  function formatMoney(value) {
    const number = Number(value) || 0;
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      maximumFractionDigits: 0
    }).format(number);
  }

  function escapeHtml(text) {
    return String(text ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function hasOffer(producto) {
    return (
      producto.precio_oferta !== null &&
      producto.precio_oferta !== undefined &&
      producto.precio_oferta !== "" &&
      Number(producto.precio_oferta) > 0
    );
  }

  function hasUsageMode(producto) {
    return typeof producto.modo_uso === "string" && producto.modo_uso.trim().length > 0;
  }

  function isLogicallyDeleted(producto) {
    return String(producto.eliminado).toLowerCase() === "si";
  }

  function getEffectiveUnitPrice(producto, mode = state.modoPrecio) {
    if (mode === "mayorista") {
      return Number(producto.precio_mayorista) || 0;
    }
    if (hasOffer(producto)) {
      return Number(producto.precio_oferta);
    }
    return Number(producto.precio_unidad) || 0;
  }

  function normalizeProduct(raw, fallbackId) {
    const offerVal =
      raw.precio_oferta === null || raw.precio_oferta === undefined || raw.precio_oferta === ""
        ? null
        : Number(raw.precio_oferta);

    return {
      id: Number(raw.id) || fallbackId,
      nombre: String(raw.nombre || "").trim(),
      descripcion: String(raw.descripcion || "").trim(),
      precio_unidad: Math.max(0, Number(raw.precio_unidad) || 0),
      precio_mayorista: Math.max(0, Number(raw.precio_mayorista) || 0),
      stock: Math.max(0, parseInt(raw.stock, 10) || 0),
      imagen: String(raw.imagen || FALLBACK_IMAGE).trim() || FALLBACK_IMAGE,
      eliminado: String(raw.eliminado).toLowerCase() === "si" ? "si" : "no",
      precio_oferta: offerVal !== null && !Number.isNaN(offerVal) && offerVal > 0 ? offerVal : null,
      modo_uso: typeof raw.modo_uso === "string" ? raw.modo_uso.trim() : ""
    };
  }

  function sha256(str) {
    const bytes = new TextEncoder().encode(str);
    const K = new Uint32Array([
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ]);
    const H = new Uint32Array([
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ]);
    const bitLen = bytes.length * 8;
    const padLen = ((bytes.length + 8) >> 6) + 1;
    const blocks = new Uint32Array(padLen * 16);

    for (let i = 0; i < bytes.length; i++) {
      blocks[i >> 2] |= bytes[i] << (24 - (i & 3) * 8);
    }
    blocks[bytes.length >> 2] |= 0x80 << (24 - (bytes.length & 3) * 8);
    blocks[blocks.length - 2] = Math.floor(bitLen / 0x100000000);
    blocks[blocks.length - 1] = bitLen >>> 0;

    const W = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));

    for (let i = 0; i < blocks.length; i += 16) {
      for (let t = 0; t < 16; t++) W[t] = blocks[i + t];
      for (let t = 16; t < 64; t++) {
        const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
        const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let t = 0; t < 64; t++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;
        h = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0;
      H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0;
      H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0;
      H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0;
      H[7] = (H[7] + h) >>> 0;
    }

    return Array.from(H, (v) => v.toString(16).padStart(8, "0")).join("");
  }

  let toastTimer = null;
  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.add("hidden");
    }, 2600);
  }

  // ==================== PERSISTENCIA ====================
  function saveProductsToLocal() {
    localStorage.setItem(STORAGE_PRODUCTS_KEY, JSON.stringify(state.productos));
  }

  function saveCartToLocal() {
    localStorage.setItem(STORAGE_CART_KEY, JSON.stringify(state.carrito));
  }

  function savePriceModeToLocal() {
    localStorage.setItem(STORAGE_PRICE_MODE_KEY, state.modoPrecio);
  }

  async function fetchProductsFromJson() {
    const response = await fetch("./productos.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = await response.json();
    if (!Array.isArray(data)) {
      throw new Error("El archivo productos.json debe contener un arreglo.");
    }
    return data.map((item, idx) => normalizeProduct(item, idx + 1));
  }

  async function initData() {
    const savedMode = localStorage.getItem(STORAGE_PRICE_MODE_KEY);
    if (savedMode === "minorista" || savedMode === "mayorista") {
      state.modoPrecio = savedMode;
    }

    try {
      const savedCart = JSON.parse(localStorage.getItem(STORAGE_CART_KEY) || "{}");
      if (savedCart && typeof savedCart === "object") {
        state.carrito = savedCart;
      }
    } catch {
      state.carrito = {};
    }

    const savedProducts = localStorage.getItem(STORAGE_PRODUCTS_KEY);
    if (savedProducts) {
      try {
        const parsed = JSON.parse(savedProducts);
        if (Array.isArray(parsed)) {
          state.productos = parsed.map((item, idx) => normalizeProduct(item, idx + 1));
          syncCartWithInventory();
          renderAll();
          return;
        }
      } catch {
        localStorage.removeItem(STORAGE_PRODUCTS_KEY);
      }
    }

    try {
      state.productos = await fetchProductsFromJson();
      saveProductsToLocal();
      $("#cliente-alerta-archivo").classList.add("hidden");
    } catch (error) {
      const alerta = $("#cliente-alerta-archivo");
      alerta.innerHTML =
        "No se pudo leer <code>productos.json</code> automáticamente (esto ocurre si abrís el HTML directo con doble clic <code>file://</code>). Podés iniciar un servidor local o subirlo a GitHub Pages.";
      alerta.classList.remove("hidden");
    }

    syncCartWithInventory();
    renderAll();
  }

  function syncCartWithInventory() {
    let changed = false;
    for (const [idStr, qty] of Object.entries(state.carrito)) {
      const prod = state.productos.find((p) => p.id === Number(idStr));
      if (!prod || isLogicallyDeleted(prod) || prod.stock <= 0) {
        delete state.carrito[idStr];
        changed = true;
      } else if (qty > prod.stock) {
        state.carrito[idStr] = prod.stock;
        changed = true;
      }
    }
    if (changed) saveCartToLocal();
  }

  // ==================== CARRITO / SELECCIÓN ====================
  function addToCart(productId, delta = 1) {
    const prod = state.productos.find((p) => p.id === productId);
    if (!prod || isLogicallyDeleted(prod)) return;

    const current = state.carrito[productId] || 0;
    const next = current + delta;

    if (next <= 0) {
      delete state.carrito[productId];
    } else if (next > prod.stock) {
      state.carrito[productId] = prod.stock;
      showToast(`Stock máximo alcanzado para ${prod.nombre} (${prod.stock} u.)`);
    } else {
      state.carrito[productId] = next;
    }

    saveCartToLocal();
    renderCliente();
    renderCarrito();
  }

  function removeFromCart(productId) {
    delete state.carrito[productId];
    saveCartToLocal();
    renderCliente();
    renderCarrito();
  }

  function clearCart() {
    state.carrito = {};
    saveCartToLocal();
    renderCliente();
    renderCarrito();
    showToast("Selección vaciada");
  }

  function getCartSummary() {
    const items = [];
    let totalUnits = 0;
    let totalListPrice = 0;
    let finalPrice = 0;

    for (const [idStr, qty] of Object.entries(state.carrito)) {
      const prod = state.productos.find((p) => p.id === Number(idStr));
      if (!prod || isLogicallyDeleted(prod) || qty <= 0) continue;

      const appliedUnit = getEffectiveUnitPrice(prod, state.modoPrecio);
      const listUnit = Number(prod.precio_unidad) || 0;
      const lineTotal = appliedUnit * qty;
      const lineList = listUnit * qty;

      items.push({
        producto: prod,
        cantidad: qty,
        precioAplicado: appliedUnit,
        subtotal: lineTotal
      });

      totalUnits += qty;
      totalListPrice += lineList;
      finalPrice += lineTotal;
    }

    const savings = Math.max(0, totalListPrice - finalPrice);

    return { items, totalUnits, totalListPrice, savings, finalPrice };
  }

  // ==================== RENDERIZADO ====================
  function renderAll() {
    renderPriceModeButtons();
    renderCliente();
    renderAdmin();
    renderCarrito();
  }

  function renderPriceModeButtons() {
    $$("[data-price-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.priceMode === state.modoPrecio);
    });
  }

  function renderCliente() {
    const grid = $("#grid-productos");
    const emptyEl = $("#cliente-vacio");
    const query = state.busquedaCliente.trim().toLowerCase();

    const visibles = state.productos.filter((p) => {
      if (isLogicallyDeleted(p)) return false;
      if (state.filtroCliente === "ofertas" && !hasOffer(p)) return false;
      if (state.filtroCliente === "stock" && p.stock <= 0) return false;
      if (query) {
        const match =
          p.nombre.toLowerCase().includes(query) ||
          p.descripcion.toLowerCase().includes(query);
        if (!match) return false;
      }
      return true;
    });

    if (visibles.length === 0) {
      grid.innerHTML = "";
      emptyEl.classList.remove("hidden");
      return;
    }

    emptyEl.classList.add("hidden");
    grid.innerHTML = visibles.map(buildProductCardHtml).join("");
  }

  function buildProductCardHtml(p) {
    const qtyInCart = state.carrito[p.id] || 0;
    const isWholesale = state.modoPrecio === "mayorista";
    const offerActive = hasOffer(p);
    const effectivePrice = getEffectiveUnitPrice(p, state.modoPrecio);

    let priceBlockHtml = "";
    if (isWholesale) {
      priceBlockHtml = `
        <div class="price-main-row">
          <span class="price-current">${formatMoney(effectivePrice)}</span>
          <span class="price-alt">Mayorista</span>
        </div>
        <span class="price-alt">Por unidad: ${formatMoney(p.precio_unidad)}${
        offerActive ? ` · Oferta: ${formatMoney(p.precio_oferta)}` : ""
      }</span>
      `;
    } else if (offerActive) {
      priceBlockHtml = `
        <div class="price-main-row">
          <span class="price-current is-offer">${formatMoney(effectivePrice)}</span>
          <span class="price-strike">${formatMoney(p.precio_unidad)}</span>
        </div>
        <span class="price-alt">Mayorista: ${formatMoney(p.precio_mayorista)}</span>
      `;
    } else {
      priceBlockHtml = `
        <div class="price-main-row">
          <span class="price-current">${formatMoney(effectivePrice)}</span>
          <span class="price-alt">c/u</span>
        </div>
        <span class="price-alt">Mayorista: ${formatMoney(p.precio_mayorista)}</span>
      `;
    }

    const stockClass = p.stock === 0 ? "stock-zero" : p.stock <= 5 ? "stock-low" : "stock-ok";
    const stockText = p.stock === 0 ? "Sin stock" : `Stock: ${p.stock} u.`;

    const badges = [];
    if (offerActive) badges.push('<span class="tag tag-offer">Oferta</span>');
    if (p.stock === 0) badges.push('<span class="tag tag-out">Agotado</span>');
    if (hasUsageMode(p)) badges.push('<span class="tag tag-usage">Modo de uso</span>');

    const actionHtml =
      p.stock <= 0
        ? `<button class="btn btn-secondary btn-full" type="button" disabled>Sin stock</button>`
        : qtyInCart > 0
        ? `
          <div class="qty-stepper">
            <button type="button" data-action="dec" data-id="${p.id}" aria-label="Quitar uno">-</button>
            <span>${qtyInCart} en selección</span>
            <button type="button" data-action="inc" data-id="${p.id}" ${
            qtyInCart >= p.stock ? "disabled" : ""
          } aria-label="Agregar uno">+</button>
          </div>
        `
        : `<button class="btn btn-primary btn-full" type="button" data-action="add" data-id="${p.id}">+ Seleccionar</button>`;

    return `
      <article class="product-card" data-product-id="${p.id}">
        <div class="card-media" data-action="detail" data-id="${p.id}">
          <img
            src="${escapeHtml(p.imagen)}"
            alt="${escapeHtml(p.nombre)}"
            onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}';"
          >
          <div class="card-badges">${badges.join("")}</div>
        </div>
        <div class="card-body">
          <h3 class="card-title" data-action="detail" data-id="${p.id}">${escapeHtml(p.nombre)}</h3>
          <p class="card-desc">${escapeHtml(p.descripcion)}</p>

          <div class="card-pricing">
            ${priceBlockHtml}
          </div>

          <div class="card-meta-row">
            <span class="${stockClass}">${stockText}</span>
            <button class="link-btn" type="button" data-action="detail" data-id="${p.id}">
              ${hasUsageMode(p) ? "Detalle y modo de uso" : "Ver detalle"}
            </button>
          </div>

          <div class="card-actions">
            ${actionHtml}
          </div>
        </div>
      </article>
    `;
  }

  function renderCarrito() {
    const summary = getCartSummary();

    $("#header-cart-count").textContent = String(summary.totalUnits);
    $("#header-cart-total").textContent = formatMoney(summary.finalPrice);

    const floating = $("#floating-summary");
    if (state.vistaActual === "cliente" && summary.totalUnits > 0) {
      floating.classList.remove("hidden");
      $("#floating-count").textContent =
        summary.totalUnits === 1 ? "1 producto" : `${summary.totalUnits} productos`;
      $("#floating-mode-label").textContent =
        state.modoPrecio === "mayorista" ? "Mayorista" : "Minorista";
      $("#floating-total").textContent = formatMoney(summary.finalPrice);
    } else {
      floating.classList.add("hidden");
    }

    const listaEl = $("#carrito-lista");
    const footerEl = $("#carrito-footer");

    if (summary.items.length === 0) {
      listaEl.innerHTML = `
        <div class="empty-state">
          <p>Todavía no seleccionaste productos.</p>
          <p class="hint">Elegí productos del catálogo para calcular el precio final.</p>
        </div>
      `;
      footerEl.classList.add("hidden");
      return;
    }

    footerEl.classList.remove("hidden");
    listaEl.innerHTML = summary.items
      .map(({ producto, cantidad, precioAplicado, subtotal }) => {
        const atMax = cantidad >= producto.stock;
        return `
          <div class="cart-item">
            <img
              src="${escapeHtml(producto.imagen)}"
              alt="${escapeHtml(producto.nombre)}"
              onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}';"
            >
            <div>
              <h4 class="cart-item-title">${escapeHtml(producto.nombre)}</h4>
              <span class="cart-item-unit">${formatMoney(precioAplicado)} c/u · Stock: ${producto.stock}</span>
              <div class="cart-item-controls">
                <button class="mini-btn" type="button" data-cart-action="dec" data-id="${producto.id}">-</button>
                <strong>${cantidad}</strong>
                <button class="mini-btn" type="button" data-cart-action="inc" data-id="${producto.id}" ${
          atMax ? "disabled" : ""
        }>+</button>
              </div>
            </div>
            <div class="cart-item-right">
              <span class="cart-item-subtotal">${formatMoney(subtotal)}</span>
              <button class="remove-link" type="button" data-cart-action="remove" data-id="${producto.id}">
                Quitar
              </button>
            </div>
          </div>
        `;
      })
      .join("");

    $("#resumen-unidades").textContent = String(summary.totalUnits);
    $("#resumen-lista").textContent = formatMoney(summary.totalListPrice);

    const savingsRow = $("#row-ahorro");
    if (summary.savings > 0) {
      savingsRow.classList.remove("hidden");
      $("#resumen-ahorro").textContent = `-${formatMoney(summary.savings)}`;
    } else {
      savingsRow.classList.add("hidden");
    }

    $("#resumen-final").textContent = formatMoney(summary.finalPrice);
  }

  function renderAdmin() {
    if (!state.adminAuthenticated) {
      $("#admin-stats").innerHTML = "";
      $("#admin-tbody").innerHTML = "";
      return;
    }

    const total = state.productos.length;
    const activos = state.productos.filter((p) => !isLogicallyDeleted(p)).length;
    const eliminados = total - activos;
    const enOferta = state.productos.filter((p) => !isLogicallyDeleted(p) && hasOffer(p)).length;

    $("#admin-stats").innerHTML = `
      <div class="stat-card">
        <span class="stat-label">Total en JSON</span>
        <span class="stat-value">${total}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Activos ("no")</span>
        <span class="stat-value">${activos}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Eliminados lógicos ("si")</span>
        <span class="stat-value">${eliminados}</span>
      </div>
      <div class="stat-card">
        <span class="stat-label">Activos en oferta</span>
        <span class="stat-value">${enOferta}</span>
      </div>
    `;

    const query = state.busquedaAdmin.trim().toLowerCase();
    const filtrados = state.productos.filter((p) => {
      const deleted = isLogicallyDeleted(p);
      if (state.filtroAdmin === "activos" && deleted) return false;
      if (state.filtroAdmin === "eliminados" && !deleted) return false;
      if (query) {
        const match =
          p.nombre.toLowerCase().includes(query) ||
          p.descripcion.toLowerCase().includes(query);
        if (!match) return false;
      }
      return true;
    });

    const tbody = $("#admin-tbody");
    const emptyEl = $("#admin-vacio");

    if (filtrados.length === 0) {
      tbody.innerHTML = "";
      emptyEl.classList.remove("hidden");
      return;
    }

    emptyEl.classList.add("hidden");
    tbody.innerHTML = filtrados
      .map((p) => {
        const deleted = isLogicallyDeleted(p);
        return `
          <tr class="${deleted ? "row-deleted" : ""}">
            <td>
              <div class="admin-prod-cell">
                <img
                  class="admin-thumb"
                  src="${escapeHtml(p.imagen)}"
                  alt="${escapeHtml(p.nombre)}"
                  onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}';"
                >
                <div>
                  <span class="admin-prod-name">${escapeHtml(p.nombre)}</span>
                  <span class="admin-prod-desc">${escapeHtml(p.descripcion)}</span>
                </div>
              </div>
            </td>
            <td>${formatMoney(p.precio_unidad)}</td>
            <td>${formatMoney(p.precio_mayorista)}</td>
            <td>${hasOffer(p) ? `<strong>${formatMoney(p.precio_oferta)}</strong>` : "—"}</td>
            <td>${p.stock} u.</td>
            <td>
              ${
                deleted
                  ? '<span class="tag tag-deleted">Eliminado ("si")</span>'
                  : '<span class="tag tag-active">Activo ("no")</span>'
              }
            </td>
            <td>
              <div class="table-actions">
                <button class="btn btn-secondary btn-sm" type="button" data-admin-action="edit" data-id="${p.id}">
                  Editar
                </button>
                ${
                  deleted
                    ? `<button class="btn btn-primary btn-sm" type="button" data-admin-action="restore" data-id="${p.id}">Restaurar</button>`
                    : `<button class="btn btn-danger-outline btn-sm" type="button" data-admin-action="delete" data-id="${p.id}">Eliminar</button>`
                }
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  // ==================== MODALES & DRAWER ====================
  function openCartDrawer() {
    $("#drawer-backdrop").classList.remove("hidden");
    $("#carrito-drawer").classList.remove("hidden");
  }

  function closeCartDrawer() {
    $("#drawer-backdrop").classList.add("hidden");
    $("#carrito-drawer").classList.add("hidden");
  }

  function openDetailModal(productId) {
    const p = state.productos.find((item) => item.id === productId);
    if (!p) return;

    const img = $("#detalle-img");
    img.src = p.imagen || FALLBACK_IMAGE;
    img.alt = p.nombre;
    img.onerror = () => {
      img.onerror = null;
      img.src = FALLBACK_IMAGE;
    };

    const badges = [];
    if (hasOffer(p)) badges.push('<span class="tag tag-offer">En oferta</span>');
    if (p.stock === 0) badges.push('<span class="tag tag-out">Sin stock</span>');
    $("#detalle-badges").innerHTML = badges.join("");

    $("#detalle-nombre").textContent = p.nombre;
    $("#detalle-descripcion").textContent = p.descripcion;
    $("#detalle-precio-unidad").textContent = formatMoney(p.precio_unidad);
    $("#detalle-precio-mayorista").textContent = formatMoney(p.precio_mayorista);

    const offerWrap = $("#detalle-oferta-wrap");
    if (hasOffer(p)) {
      offerWrap.classList.remove("hidden");
      $("#detalle-precio-oferta").textContent = formatMoney(p.precio_oferta);
    } else {
      offerWrap.classList.add("hidden");
    }

    const stockEl = $("#detalle-stock");
    stockEl.textContent = p.stock > 0 ? `Stock disponible: ${p.stock} unidades` : "Producto sin stock";
    stockEl.className = `detail-stock ${p.stock > 0 ? "stock-ok" : "stock-zero"}`;

    const usageBox = $("#detalle-modo-uso-box");
    if (hasUsageMode(p)) {
      usageBox.classList.remove("hidden");
      $("#detalle-modo-uso").textContent = p.modo_uso;
    } else {
      usageBox.classList.add("hidden");
    }

    const qty = state.carrito[p.id] || 0;
    const actionWrap = $("#detalle-accion");
    if (p.stock <= 0) {
      actionWrap.innerHTML =
        '<button class="btn btn-secondary btn-full" type="button" disabled>Sin stock</button>';
    } else if (qty > 0) {
      actionWrap.innerHTML = `
        <div class="qty-stepper">
          <button type="button" data-detail-cart="dec" data-id="${p.id}">-</button>
          <span>${qty} seleccionado(s)</span>
          <button type="button" data-detail-cart="inc" data-id="${p.id}" ${
        qty >= p.stock ? "disabled" : ""
      }>+</button>
        </div>
      `;
    } else {
      actionWrap.innerHTML = `<button class="btn btn-primary btn-full" type="button" data-detail-cart="add" data-id="${p.id}">+ Agregar a mi selección</button>`;
    }

    $("#modal-detalle").classList.remove("hidden");
  }

  function closeDetailModal() {
    $("#modal-detalle").classList.add("hidden");
  }

  function openProductFormModal(productId = null) {
    if (!state.adminAuthenticated) return;
    const isEdit = productId !== null;
    const prod = isEdit ? state.productos.find((p) => p.id === productId) : null;

    $("#form-modal-titulo").textContent = isEdit ? "Editar producto" : "Agregar nuevo producto";
    $("#campo-id").value = prod ? String(prod.id) : "";
    $("#campo-nombre").value = prod ? prod.nombre : "";
    $("#campo-descripcion").value = prod ? prod.descripcion : "";
    $("#campo-precio-unidad").value = prod ? prod.precio_unidad : "";
    $("#campo-precio-mayorista").value = prod ? prod.precio_mayorista : "";
    $("#campo-stock").value = prod ? prod.stock : "";
    $("#campo-eliminado").value = prod ? prod.eliminado : "no";
    $("#campo-imagen").value = prod ? prod.imagen : FALLBACK_IMAGE;
    $("#campo-precio-oferta").value = prod && hasOffer(prod) ? prod.precio_oferta : "";
    $("#campo-modo-uso").value = prod ? prod.modo_uso : "";
    $("#campo-imagen-file").value = "";

    updateImagePreview(prod ? prod.imagen : FALLBACK_IMAGE);
    $("#modal-producto").classList.remove("hidden");
  }

  function closeProductFormModal() {
    $("#modal-producto").classList.add("hidden");
  }

  function updateImagePreview(src) {
    const preview = $("#preview-imagen");
    preview.src = src || FALLBACK_IMAGE;
    preview.onerror = () => {
      preview.onerror = null;
      preview.src = FALLBACK_IMAGE;
    };
  }

  // ==================== ACCESO Y VISTAS ADMIN ====================
  function isAdminUrlRequested() {
    const hashMatch = window.location.hash.toLowerCase() === "#admin";
    const queryMatch = new URLSearchParams(window.location.search).has("admin");
    return hashMatch || queryMatch;
  }

  function clearAdminUrlFlag() {
    const url = new URL(window.location.href);
    let changed = false;
    if (url.hash.toLowerCase() === "#admin") {
      url.hash = "";
      changed = true;
    }
    if (url.searchParams.has("admin")) {
      url.searchParams.delete("admin");
      changed = true;
    }
    if (changed) {
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  }

  function setView(view) {
    if (view === "admin" && !state.adminAuthenticated) {
      openAdminLoginModal();
      return;
    }

    state.vistaActual = view;
    $("#vista-cliente").classList.toggle("hidden", view !== "cliente");
    $("#vista-admin").classList.toggle("hidden", view !== "admin");
    if (view === "admin") {
      renderAdmin();
    }
    renderCarrito();
  }

  function openAdminLoginModal() {
    if (state.adminAuthenticated) {
      setView("admin");
      return;
    }
    const input = $("#campo-admin-password");
    const err = $("#admin-login-error");
    input.value = "";
    err.textContent = "";
    err.classList.add("hidden");
    $("#modal-admin-login").classList.remove("hidden");
    requestAnimationFrame(() => input.focus());
  }

  function closeAdminLoginModal() {
    $("#modal-admin-login").classList.add("hidden");
    $("#campo-admin-password").value = "";
    $("#admin-login-error").classList.add("hidden");
  }

  function requestAdminAccess() {
    if (state.adminAuthenticated) {
      setView("admin");
    } else {
      openAdminLoginModal();
    }
  }

  function handleAdminLoginSubmit(event) {
    event.preventDefault();
    const input = $("#campo-admin-password");
    const err = $("#admin-login-error");

    if (sha256(input.value) === ADMIN_PASSWORD_HASH) {
      state.adminAuthenticated = true;
      sessionStorage.setItem(STORAGE_ADMIN_SESSION_KEY, "1");
      closeAdminLoginModal();
      setView("admin");
      showToast("Acceso concedido");
      return;
    }

    err.textContent = "Contraseña incorrecta";
    err.classList.remove("hidden");
    input.focus();
    input.select();
  }

  function logoutAdmin() {
    state.adminAuthenticated = false;
    sessionStorage.removeItem(STORAGE_ADMIN_SESSION_KEY);
    closeProductFormModal();
    $("#admin-stats").innerHTML = "";
    $("#admin-tbody").innerHTML = "";
    clearAdminUrlFlag();
    setView("cliente");
    showToast("Sesión de administrador cerrada");
  }

  // ==================== ACCIONES ADMIN ====================
  function saveProductFromForm(event) {
    event.preventDefault();
    if (!state.adminAuthenticated) return;

    const idVal = $("#campo-id").value.trim();
    const isEdit = idVal !== "";

    const rawOffer = $("#campo-precio-oferta").value.trim();
    const parsedProduct = normalizeProduct(
      {
        id: isEdit ? Number(idVal) : getNextId(),
        nombre: $("#campo-nombre").value,
        descripcion: $("#campo-descripcion").value,
        precio_unidad: $("#campo-precio-unidad").value,
        precio_mayorista: $("#campo-precio-mayorista").value,
        stock: $("#campo-stock").value,
        imagen: $("#campo-imagen").value,
        eliminado: $("#campo-eliminado").value,
        precio_oferta: rawOffer === "" ? null : Number(rawOffer),
        modo_uso: $("#campo-modo-uso").value
      },
      getNextId()
    );

    if (!parsedProduct.nombre || !parsedProduct.descripcion) {
      showToast("Completá el nombre y la descripción del producto");
      return;
    }

    if (isEdit) {
      const idx = state.productos.findIndex((p) => p.id === parsedProduct.id);
      if (idx !== -1) {
        state.productos[idx] = parsedProduct;
        showToast("Producto actualizado correctamente");
      }
    } else {
      state.productos.push(parsedProduct);
      showToast("Producto agregado al catálogo");
    }

    saveProductsToLocal();
    syncCartWithInventory();
    closeProductFormModal();
    renderAll();
  }

  function getNextId() {
    if (state.productos.length === 0) return 1;
    return Math.max(...state.productos.map((p) => Number(p.id) || 0)) + 1;
  }

  function toggleLogicalDelete(productId, deletedFlag) {
    if (!state.adminAuthenticated) return;
    const prod = state.productos.find((p) => p.id === productId);
    if (!prod) return;

    prod.eliminado = deletedFlag;
    saveProductsToLocal();
    syncCartWithInventory();
    renderAll();

    showToast(
      deletedFlag === "si"
        ? `"${prod.nombre}" marcado como eliminado lógico`
        : `"${prod.nombre}" restaurado en el catálogo`
    );
  }

  function exportProductsJson() {
    if (!state.adminAuthenticated) return;
    const jsonString = JSON.stringify(state.productos, null, 2);
    const blob = new Blob([jsonString], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "productos.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("Archivo productos.json descargado");
  }

  function importProductsJson(file) {
    if (!state.adminAuthenticated || !file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed)) {
          throw new Error("Formato inválido");
        }
        state.productos = parsed.map((item, idx) => normalizeProduct(item, idx + 1));
        saveProductsToLocal();
        syncCartWithInventory();
        $("#cliente-alerta-archivo").classList.add("hidden");
        renderAll();
        showToast("productos.json importado con éxito");
      } catch {
        showToast("El archivo seleccionado no es un JSON válido de productos");
      }
    };
    reader.readAsText(file);
  }

  async function resetToOriginalJson() {
    if (!state.adminAuthenticated) return;
    try {
      const fresh = await fetchProductsFromJson();
      localStorage.removeItem(STORAGE_PRODUCTS_KEY);
      state.productos = fresh;
      saveProductsToLocal();
      syncCartWithInventory();
      renderAll();
      showToast("Catálogo restaurado desde productos.json");
    } catch {
      showToast("No se pudo recargar productos.json desde el servidor");
    }
  }

  async function copyOrderSummary() {
    const summary = getCartSummary();
    if (summary.items.length === 0) return;

    const modeLabel = state.modoPrecio === "mayorista" ? "Mayorista" : "Minorista";
    const lines = [
      `Pedido — Almacén Botánico (${modeLabel})`,
      "----------------------------------------",
      ...summary.items.map(
        ({ producto, cantidad, precioAplicado, subtotal }) =>
          `• ${cantidad}x ${producto.nombre} (${formatMoney(precioAplicado)} c/u) = ${formatMoney(subtotal)}`
      ),
      "----------------------------------------",
      `Unidades totales: ${summary.totalUnits}`,
      ...(summary.savings > 0 ? [`Ahorro aplicado: -${formatMoney(summary.savings)}`] : []),
      `PRECIO FINAL: ${formatMoney(summary.finalPrice)}`
    ];

    const text = lines.join("\n");
    try {
      await navigator.clipboard.writeText(text);
      showToast("Resumen del pedido copiado al portapapeles");
    } catch {
      prompt("Copiá el resumen de tu pedido:", text);
    }
  }

  // ==================== EVENTOS ====================
  function bindEvents() {
    // Acceso oculto a Administrador: 5 clics rápidos en el logo
    let brandTapCount = 0;
    let brandTapTimer = null;
    $("#brand-trigger").addEventListener("click", () => {
      brandTapCount += 1;
      clearTimeout(brandTapTimer);
      if (brandTapCount >= 5) {
        brandTapCount = 0;
        requestAdminAccess();
        return;
      }
      brandTapTimer = setTimeout(() => {
        brandTapCount = 0;
      }, 2000);
    });

    // Atajo oculto (Alt + Shift + A) y hash #admin
    document.addEventListener("keydown", (e) => {
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        requestAdminAccess();
      }
    });

    window.addEventListener("hashchange", () => {
      if (isAdminUrlRequested()) {
        requestAdminAccess();
      }
    });

    // Modal login administrador
    $("#form-admin-login").addEventListener("submit", handleAdminLoginSubmit);
    $("#btn-cerrar-admin-login").addEventListener("click", closeAdminLoginModal);
    $("#btn-cancelar-admin-login").addEventListener("click", closeAdminLoginModal);
    $("#modal-admin-login").addEventListener("click", (e) => {
      if (e.target === $("#modal-admin-login")) closeAdminLoginModal();
    });
    $("#campo-admin-password").addEventListener("input", () => {
      $("#admin-login-error").classList.add("hidden");
    });

    $("#btn-volver-catalogo").addEventListener("click", () => {
      clearAdminUrlFlag();
      setView("cliente");
    });
    $("#btn-cerrar-sesion-admin").addEventListener("click", logoutAdmin);

    // Cambio de lista de precios (Minorista / Mayorista)
    $$("[data-price-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.modoPrecio = btn.dataset.priceMode;
        savePriceModeToLocal();
        renderPriceModeButtons();
        renderCliente();
        renderCarrito();
      });
    });

    // Búsqueda y filtros en Vista Cliente
    $("#cliente-buscar").addEventListener("input", (e) => {
      state.busquedaCliente = e.target.value;
      renderCliente();
    });

    $$("[data-filter]").forEach((pill) => {
      pill.addEventListener("click", () => {
        state.filtroCliente = pill.dataset.filter;
        $$("[data-filter]").forEach((p) => p.classList.toggle("active", p === pill));
        renderCliente();
      });
    });

    // Delegación en Grid de Productos
    $("#grid-productos").addEventListener("click", (e) => {
      const target = e.target.closest("[data-action]");
      if (!target) return;
      const id = Number(target.dataset.id);
      const action = target.dataset.action;

      if (action === "add" || action === "inc") addToCart(id, 1);
      else if (action === "dec") addToCart(id, -1);
      else if (action === "detail") openDetailModal(id);
    });

    // Carrito / Drawer
    $("#btn-abrir-carrito").addEventListener("click", openCartDrawer);
    $("#btn-ver-resumen-flotante").addEventListener("click", openCartDrawer);
    $("#btn-cerrar-carrito").addEventListener("click", closeCartDrawer);
    $("#drawer-backdrop").addEventListener("click", closeCartDrawer);
    $("#btn-vaciar-carrito").addEventListener("click", clearCart);
    $("#btn-copiar-pedido").addEventListener("click", copyOrderSummary);

    $("#carrito-lista").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cart-action]");
      if (!btn) return;
      const id = Number(btn.dataset.id);
      const action = btn.dataset.cartAction;
      if (action === "inc") addToCart(id, 1);
      else if (action === "dec") addToCart(id, -1);
      else if (action === "remove") removeFromCart(id);
    });

    // Modal Detalle
    $("#btn-cerrar-detalle").addEventListener("click", closeDetailModal);
    $("#modal-detalle").addEventListener("click", (e) => {
      if (e.target === $("#modal-detalle")) {
        closeDetailModal();
        return;
      }
      const btn = e.target.closest("[data-detail-cart]");
      if (!btn) return;
      const id = Number(btn.dataset.id);
      const action = btn.dataset.detailCart;
      if (action === "add" || action === "inc") addToCart(id, 1);
      else if (action === "dec") addToCart(id, -1);
      openDetailModal(id);
    });

    // Vista Administrador
    $("#admin-buscar").addEventListener("input", (e) => {
      state.busquedaAdmin = e.target.value;
      renderAdmin();
    });

    $$("[data-admin-filter]").forEach((pill) => {
      pill.addEventListener("click", () => {
        state.filtroAdmin = pill.dataset.adminFilter;
        $$("[data-admin-filter]").forEach((p) => p.classList.toggle("active", p === pill));
        renderAdmin();
      });
    });

    $("#btn-nuevo-producto").addEventListener("click", () => openProductFormModal(null));
    $("#btn-exportar-json").addEventListener("click", exportProductsJson);
    $("#btn-reset-json").addEventListener("click", resetToOriginalJson);
    $("#input-importar-json").addEventListener("change", (e) => {
      importProductsJson(e.target.files[0]);
      e.target.value = "";
    });

    $("#admin-tbody").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-admin-action]");
      if (!btn) return;
      const id = Number(btn.dataset.id);
      const action = btn.dataset.adminAction;
      if (action === "edit") openProductFormModal(id);
      else if (action === "delete") toggleLogicalDelete(id, "si");
      else if (action === "restore") toggleLogicalDelete(id, "no");
    });

    // Modal Formulario Admin
    $("#btn-cerrar-form").addEventListener("click", closeProductFormModal);
    $("#btn-cancelar-form").addEventListener("click", closeProductFormModal);
    $("#modal-producto").addEventListener("click", (e) => {
      if (e.target === $("#modal-producto")) closeProductFormModal();
    });
    $("#form-producto").addEventListener("submit", saveProductFromForm);

    $("#campo-imagen").addEventListener("input", (e) => {
      updateImagePreview(e.target.value.trim());
    });

    $("#campo-imagen-file").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result);
        $("#campo-imagen").value = dataUrl;
        updateImagePreview(dataUrl);
      };
      reader.readAsDataURL(file);
    });

    // Cerrar modales/drawer con Escape
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      closeDetailModal();
      closeProductFormModal();
      closeAdminLoginModal();
      closeCartDrawer();
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    bindEvents();
    initData();
    if (isAdminUrlRequested()) {
      requestAdminAccess();
    }
  });
})();
