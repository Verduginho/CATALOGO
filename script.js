const API_BASE = '/api';
const AUTH_TOKEN_KEY = 'catalogo_auth_token';
const IMAGE_WIDTH = 640;
const IMAGE_HEIGHT = 480;
const PRODUCTS_PER_PAGE = 4;
const CATEGORY = {
  CAKES: 'cakes',
  ACCESSORIES: 'accessories'
};

const CATEGORY_LABELS = {
  [CATEGORY.CAKES]: 'Tortas',
  [CATEGORY.ACCESSORIES]: 'Velas y toppers'
};

const state = {
  products: [],
  editingId: null,
  adminCrudInitialized: false,
  catalogView: {
    [CATEGORY.CAKES]: { page: 0, showAll: false },
    [CATEGORY.ACCESSORIES]: { page: 0, showAll: false }
  }
};

const elements = {
  cakesGrid: document.getElementById('cakesGrid'),
  accessoriesGrid: document.getElementById('accessoriesGrid'),
  cakesCount: document.getElementById('cakesCount'),
  accessoriesCount: document.getElementById('accessoriesCount'),
  emptyCakesMessage: document.getElementById('emptyCakesMessage'),
  emptyAccessoriesMessage: document.getElementById('emptyAccessoriesMessage'),
  cakesPrev: document.getElementById('cakesPrev'),
  cakesNext: document.getElementById('cakesNext'),
  accessoriesPrev: document.getElementById('accessoriesPrev'),
  accessoriesNext: document.getElementById('accessoriesNext'),
  cakesToggleAll: document.getElementById('cakesToggleAll'),
  accessoriesToggleAll: document.getElementById('accessoriesToggleAll'),
  exportPdfButton: document.getElementById('exportPdfButton'),
  catalogCardTemplate: document.getElementById('catalogCardTemplate'),

  loginSection: document.getElementById('loginSection'),
  adminSection: document.getElementById('adminSection'),
  loginForm: document.getElementById('loginForm'),
  loginUser: document.getElementById('loginUser'),
  loginPassword: document.getElementById('loginPassword'),
  loginError: document.getElementById('loginError'),
  logoutButton: document.getElementById('logoutButton'),

  adminList: document.getElementById('adminList'),
  cakeForm: document.getElementById('cakeForm'),
  cakeId: document.getElementById('cakeId'),
  cakeCategory: document.getElementById('cakeCategory'),
  cakeName: document.getElementById('cakeName'),
  cakeDescription: document.getElementById('cakeDescription'),
  cakePrice: document.getElementById('cakePrice'),
  cakeImage: document.getElementById('cakeImage'),
  cakeImageData: document.getElementById('cakeImageData'),
  imagePreview: document.getElementById('imagePreview'),
  submitButton: document.getElementById('submitButton'),
  cancelEditButton: document.getElementById('cancelEditButton'),
  emptyAdminMessage: document.getElementById('emptyAdminMessage'),
  adminItemTemplate: document.getElementById('adminItemTemplate')
};

init();

async function init() {
  const isCatalogPage = Boolean(elements.cakesGrid && elements.accessoriesGrid && elements.catalogCardTemplate);
  const isAdminPage = Boolean(elements.loginForm && elements.adminSection && elements.loginSection);

  if (isCatalogPage) {
    bindCatalogControls();
    await loadCatalogProducts();
    renderCatalogPage();
    elements.exportPdfButton?.addEventListener('click', exportCatalogPdf);
  }

  if (isAdminPage) {
    await setupAdminLogin();
  }
}

function authHeaders() {
  const token = localStorage.getItem(AUTH_TOKEN_KEY);
  return token ? { 'x-auth-token': token } : {};
}

async function apiFetch(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Error en la solicitud');
  }
  return data;
}

async function loadCatalogProducts() {
  const data = await apiFetch('/catalog', { method: 'GET' });
  state.products = normalizeProducts(data.products || []);
}

function normalizeProducts(items) {
  return items
    .filter((item) => item?.id && item?.name)
    .map((item) => ({
      ...item,
      category: item.category === CATEGORY.ACCESSORIES ? CATEGORY.ACCESSORIES : CATEGORY.CAKES,
      price: Number(item.price) || 0,
      image: item.image || ''
    }));
}

function bindCatalogControls() {
  elements.cakesPrev?.addEventListener('click', () => changeCatalogPage(CATEGORY.CAKES, -1));
  elements.cakesNext?.addEventListener('click', () => changeCatalogPage(CATEGORY.CAKES, 1));
  elements.accessoriesPrev?.addEventListener('click', () => changeCatalogPage(CATEGORY.ACCESSORIES, -1));
  elements.accessoriesNext?.addEventListener('click', () => changeCatalogPage(CATEGORY.ACCESSORIES, 1));

  elements.cakesToggleAll?.addEventListener('click', () => toggleShowAll(CATEGORY.CAKES));
  elements.accessoriesToggleAll?.addEventListener('click', () => toggleShowAll(CATEGORY.ACCESSORIES));
}

function changeCatalogPage(category, delta) {
  const items = state.products.filter((p) => p.category === category);
  const maxPage = Math.max(0, Math.ceil(items.length / PRODUCTS_PER_PAGE) - 1);
  const view = state.catalogView[category];
  view.page = Math.min(maxPage, Math.max(0, view.page + delta));
  renderCatalogPage();
}

function toggleShowAll(category) {
  const view = state.catalogView[category];
  view.showAll = !view.showAll;
  view.page = 0;
  renderCatalogPage();
}

async function setupAdminLogin() {
  const hasToken = Boolean(localStorage.getItem(AUTH_TOKEN_KEY));
  toggleAdminAccess(hasToken);

  elements.loginForm.addEventListener('submit', onLoginSubmit);
  elements.logoutButton.addEventListener('click', onLogout);

  if (hasToken) {
    try {
      await loadAdminProducts();
      enableAdminCrud();
    } catch {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      toggleAdminAccess(false);
    }
  }
}

async function onLoginSubmit(event) {
  event.preventDefault();

  const username = elements.loginUser.value.trim();
  const password = elements.loginPassword.value;

  try {
    const data = await apiFetch('/login', {
      method: 'POST',
      body: JSON.stringify({ username, password })
    });
    localStorage.setItem(AUTH_TOKEN_KEY, data.token);
    elements.loginError.hidden = true;
    toggleAdminAccess(true);
    await loadAdminProducts();
    enableAdminCrud();
  } catch {
    elements.loginError.hidden = false;
  }
}

async function onLogout() {
  try {
    await apiFetch('/logout', {
      method: 'POST',
      headers: authHeaders()
    });
  } catch {
    // noop
  }

  localStorage.removeItem(AUTH_TOKEN_KEY);
  state.editingId = null;
  toggleAdminAccess(false);
  elements.loginForm.reset();
}

function toggleAdminAccess(isLogged) {
  elements.loginSection.hidden = isLogged;
  elements.adminSection.hidden = !isLogged;
}

function enableAdminCrud() {
  renderAdminPage();

  if (state.adminCrudInitialized) return;

  elements.cakeForm.addEventListener('submit', onSubmit);
  elements.cancelEditButton.addEventListener('click', resetForm);
  elements.cakeImage.addEventListener('change', onImageChange);
  state.adminCrudInitialized = true;
}

async function loadAdminProducts() {
  const data = await apiFetch('/admin/products', {
    method: 'GET',
    headers: authHeaders()
  });
  state.products = normalizeProducts(data.products || []);
}

function renderCatalogPage() {
  const cakes = state.products.filter((p) => p.category === CATEGORY.CAKES);
  const accessories = state.products.filter((p) => p.category === CATEGORY.ACCESSORIES);

  renderCategoryBlock(CATEGORY.CAKES, cakes, {
    grid: elements.cakesGrid,
    count: elements.cakesCount,
    emptyMessage: elements.emptyCakesMessage,
    prevButton: elements.cakesPrev,
    nextButton: elements.cakesNext,
    toggleButton: elements.cakesToggleAll
  });

  renderCategoryBlock(CATEGORY.ACCESSORIES, accessories, {
    grid: elements.accessoriesGrid,
    count: elements.accessoriesCount,
    emptyMessage: elements.emptyAccessoriesMessage,
    prevButton: elements.accessoriesPrev,
    nextButton: elements.accessoriesNext,
    toggleButton: elements.accessoriesToggleAll
  });
}

function renderCategoryBlock(category, items, refs) {
  const view = state.catalogView[category];
  const totalPages = Math.max(1, Math.ceil(items.length / PRODUCTS_PER_PAGE));
  view.page = Math.min(view.page, totalPages - 1);

  const visibleItems = view.showAll
    ? items
    : items.slice(view.page * PRODUCTS_PER_PAGE, (view.page + 1) * PRODUCTS_PER_PAGE);

  refs.grid.innerHTML = '';
  visibleItems.forEach((item) => refs.grid.appendChild(createCatalogCard(item)));

  refs.count.textContent = `${items.length} producto(s)`;
  refs.emptyMessage.hidden = items.length !== 0;

  const shouldShowPager = items.length > PRODUCTS_PER_PAGE && !view.showAll;
  refs.prevButton.hidden = !shouldShowPager;
  refs.nextButton.hidden = !shouldShowPager;
  refs.prevButton.disabled = view.page === 0;
  refs.nextButton.disabled = view.page >= totalPages - 1;

  const shouldShowToggle = items.length > PRODUCTS_PER_PAGE;
  refs.toggleButton.hidden = !shouldShowToggle;
  refs.toggleButton.textContent = view.showAll ? 'Mostrar menos' : 'Mostrar todo';
}

function createCatalogCard(item) {
  const node = elements.catalogCardTemplate.content.firstElementChild.cloneNode(true);
  node.querySelector('.cake-image').src = item.image || '';
  node.querySelector('.cake-name').textContent = item.name;
  node.querySelector('.cake-price').textContent = formatCurrency(item.price);
  node.querySelector('.category-chip').textContent = CATEGORY_LABELS[item.category];
  node.querySelector('.cake-description').textContent = item.description || 'Sin descripción.';
  return node;
}

function renderAdminPage() {
  elements.adminList.innerHTML = '';

  state.products.forEach((item) => {
    const node = elements.adminItemTemplate.content.firstElementChild.cloneNode(true);
    node.querySelector('.admin-thumb').src = item.image || '';
    node.querySelector('.admin-name').textContent = item.name;
    node.querySelector('.admin-meta').textContent = `${CATEGORY_LABELS[item.category]} · ${formatCurrency(item.price)} · ${item.description || 'Sin descripción'}`;

    node.querySelector('.edit-btn').addEventListener('click', () => beginEdit(item.id));
    node.querySelector('.delete-btn').addEventListener('click', () => removeProduct(item.id));

    elements.adminList.appendChild(node);
  });

  elements.emptyAdminMessage.hidden = state.products.length !== 0;
}

async function onImageChange(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    alert('Selecciona un archivo de imagen válido.');
    elements.cakeImage.value = '';
    return;
  }

  try {
    const resizedDataUrl = await resizeImageToBox(file, IMAGE_WIDTH, IMAGE_HEIGHT);
    elements.cakeImageData.value = resizedDataUrl;
    setImagePreview(resizedDataUrl);
  } catch {
    alert('No se pudo procesar la imagen seleccionada.');
    elements.cakeImage.value = '';
  }
}

async function onSubmit(event) {
  event.preventDefault();

  const category = elements.cakeCategory.value === CATEGORY.ACCESSORIES ? CATEGORY.ACCESSORIES : CATEGORY.CAKES;
  const name = elements.cakeName.value.trim();
  const description = elements.cakeDescription.value.trim();
  const price = Number(elements.cakePrice.value);
  const image = elements.cakeImageData.value || '';

  if (!name || Number.isNaN(price) || price < 0) {
    alert('Completa un nombre válido y un precio mayor o igual a cero.');
    return;
  }

  const payload = { category, name, description, price, image };

  try {
    if (state.editingId) {
      await apiFetch(`/admin/products/${state.editingId}`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify(payload)
      });
    } else {
      await apiFetch('/admin/products', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload)
      });
    }

    await loadAdminProducts();
    resetForm();
    renderAdminPage();
  } catch (error) {
    alert(error.message || 'No se pudo guardar el producto.');
  }
}

function beginEdit(id) {
  const item = state.products.find((record) => record.id === id);
  if (!item) return;

  state.editingId = id;
  elements.cakeId.value = id;
  elements.cakeCategory.value = item.category;
  elements.cakeName.value = item.name;
  elements.cakeDescription.value = item.description;
  elements.cakePrice.value = item.price;
  elements.cakeImageData.value = item.image || '';

  setImagePreview(item.image || '');
  elements.submitButton.textContent = 'Guardar cambios';
  elements.cancelEditButton.hidden = false;
  elements.cakeName.focus();
}

function resetForm() {
  state.editingId = null;
  elements.cakeForm.reset();
  elements.cakeId.value = '';
  elements.cakeCategory.value = CATEGORY.CAKES;
  elements.cakeImageData.value = '';
  setImagePreview('');
  elements.submitButton.textContent = 'Crear producto';
  elements.cancelEditButton.hidden = true;
}

async function removeProduct(id) {
  const confirmed = confirm('¿Seguro que deseas eliminar este producto?');
  if (!confirmed) return;

  try {
    await apiFetch(`/admin/products/${id}`, {
      method: 'DELETE',
      headers: authHeaders()
    });

    await loadAdminProducts();
    if (state.editingId === id) resetForm();
    renderAdminPage();
  } catch (error) {
    alert(error.message || 'No se pudo eliminar el producto.');
  }
}

function setImagePreview(imageData) {
  if (!imageData) {
    elements.imagePreview.hidden = true;
    elements.imagePreview.removeAttribute('src');
    return;
  }

  elements.imagePreview.src = imageData;
  elements.imagePreview.hidden = false;
}

function resizeImageToBox(file, width, height) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas no disponible'));
          return;
        }

        const sourceRatio = img.width / img.height;
        const targetRatio = width / height;

        let sx = 0;
        let sy = 0;
        let sw = img.width;
        let sh = img.height;

        if (sourceRatio > targetRatio) {
          sw = img.height * targetRatio;
          sx = (img.width - sw) / 2;
        } else if (sourceRatio < targetRatio) {
          sh = img.width / targetRatio;
          sy = (img.height - sh) / 2;
        }

        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('No se pudo cargar la imagen'));
      img.src = String(reader.result);
    };

    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.readAsDataURL(file);
  });
}

async function exportCatalogPdf() {
  try {
    await loadCatalogProducts();
  } catch {
    alert('No se pudo cargar el catálogo para exportar.');
    return;
  }

  const jspdfNs = window.jspdf;
  if (!jspdfNs?.jsPDF) {
    alert('No se pudo cargar la librería de PDF. Intenta nuevamente.');
    return;
  }

  const { jsPDF } = jspdfNs;
  const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });

  const products = [...state.products].sort((a, b) => {
    if (a.category === b.category) return a.name.localeCompare(b.name, 'es');
    return a.category.localeCompare(b.category, 'es');
  });

  if (!products.length) {
    alert('No hay productos para exportar.');
    return;
  }

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const imageWidth = 36;
  const imageHeight = 27;
  const lineHeight = 5;
  const contentWidth = pageWidth - margin * 2;
  const textX = margin + imageWidth + 6;
  const textWidth = contentWidth - imageWidth - 6;
  const itemHeight = 40;

  let y = margin;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Catálogo de productos', margin, y);
  y += 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Generado: ${new Date().toLocaleString('es-PE')}`, margin, y);
  y += 8;

  for (const item of products) {
    if (y + itemHeight > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }

    doc.setDrawColor(220, 195, 135);
    doc.roundedRect(margin, y - 2, contentWidth, itemHeight - 2, 2, 2);

    try {
      if (item.image?.startsWith('data:image')) {
        const format = item.image.includes('image/png') ? 'PNG' : 'JPEG';
        doc.addImage(item.image, format, margin + 1, y, imageWidth, imageHeight);
      }
    } catch {
      // noop
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(item.name, textX, y + 5, { maxWidth: textWidth });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Categoría: ${CATEGORY_LABELS[item.category]}`, textX, y + 11);
    doc.text(`Precio: ${formatCurrency(item.price)}`, textX, y + 16);

    const description = `Detalle: ${item.description || 'Sin descripción.'}`;
    const wrapped = doc.splitTextToSize(description, textWidth);
    doc.text(wrapped, textX, y + 21, { lineHeightFactor: 1.2 });

    y += itemHeight + lineHeight;
  }

  doc.save('catalogo-productos.pdf');
}

function formatCurrency(value) {
  return new Intl.NumberFormat('es-PE', {
    style: 'currency',
    currency: 'PEN',
    maximumFractionDigits: 0
  }).format(value);
}
