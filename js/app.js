const categoriesContainer = document.getElementById("categories");
const catScrollHint = document.getElementById("catScrollHint");
const foodGrid = document.getElementById("foodGrid");
const searchInput = document.getElementById("searchInput");
const emptyState = document.getElementById("emptyState");
const menuLoader = document.getElementById("menuLoader");
const toast = document.getElementById("toast");

const brandTitle = document.getElementById("brandTitle");

const itemCategorySelect = document.getElementById("itemCategory");
const adminCategoryPills = document.getElementById("adminCategoryPills");
const bulkMoveBar = document.getElementById("bulkMoveBar");
const bulkMoveCount = document.getElementById("bulkMoveCount");
const bulkMoveTargets = document.getElementById("bulkMoveTargets");
let selectedAdminCatId = null;
let selectedItemIds = new Set();
const adminItemsList = document.getElementById("adminItemsList");
const adminCategoriesList = document.getElementById("adminCategoriesList");

const ADMIN_PIN = "5588";
const CACHE_KEY = "wenak_menu_cache_v1";

function openMenuDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("wenak_ams_idb", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key) {
  try {
    const db = await openMenuDB();
    return await new Promise((resolve) => {
      const tx = db.transaction("kv", "readonly");
      const r = tx.objectStore("kv").get(key);
      r.onsuccess = () => resolve(r.result || null);
      r.onerror = () => resolve(null);
    });
  } catch { return null; }
}

async function idbSet(key, val) {
  try {
    const db = await openMenuDB();
    const tx = db.transaction("kv", "readwrite");
    tx.objectStore("kv").put(val, key);
  } catch {}
}
let selectedCategory = "الوجبات";
let toastTimer;
let cachedCategories = [];
let cachedItems = [];

function getCategoryButtons() {
  return [...document.querySelectorAll(".category")];
}

function getCards() {
  return [...document.querySelectorAll(".food-card")];
}

function filterMenu() {
  const query = searchInput.value.trim().toLowerCase();
  let visibleCount = 0;

  getCards().forEach((card) => {
    const categoryMatch = query !== "" || selectedCategory === "الكل" || card.dataset.category === selectedCategory;
    const nameMatch = card.dataset.name.toLowerCase().includes(query);
    const visible = categoryMatch && nameMatch;
    card.hidden = !visible;
    if (visible) visibleCount++;
  });

  emptyState.textContent = query !== ""
    ? "عذراً، لا توجد أصناف مطابقة لبحثك حالياً"
    : "لا توجد أصناف مضافة في هذا القسم حالياً";
  emptyState.hidden = visibleCount !== 0 || !menuLoader.hidden;
}

function bindCategoryEvents() {
  getCategoryButtons().forEach((button) => {
    button.addEventListener("click", () => {
      getCategoryButtons().forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      selectedCategory = button.dataset.category;
      filterMenu();
    });
  });
}

searchInput.addEventListener("input", filterMenu);
searchInput.addEventListener("focus", () => {
  setTimeout(() => {
    searchInput.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 260);
});

if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", () => {
    if (document.activeElement === searchInput) {
      searchInput.scrollIntoView({ behavior: "smooth", block: "center" });
    }
});
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function renderCategories(categories) {
  categoriesContainer.innerHTML = "";
  const isScrollable = categories.length > 4;
  categoriesContainer.classList.toggle("is-scrollable", isScrollable);
  if (catScrollHint) catScrollHint.hidden = !isScrollable;
  if (!categories.length) return;
  categories.forEach((cat, index) => {
    const btn = document.createElement("button");
    btn.className = `category${index === 0 ? " active" : ""}`;
    btn.dataset.category = cat.name;
    const imgHtml = cat.image_url ? `<img src="${cat.image_url}" alt="" loading="lazy" decoding="async">` : `<div class="cat-img-placeholder skeleton"></div>`;
    btn.innerHTML = `${imgHtml}<span>${cat.name}</span>`;
    categoriesContainer.appendChild(btn);
  });
  selectedCategory = categories[0].name;
  bindCategoryEvents();
}

function renderMenuItems(items) {
  foodGrid.innerHTML = "";
  items.forEach((item) => {
    const categoryName = item.categories?.name || "";
    const article = document.createElement("article");
    article.className = "food-card glass";
    article.dataset.category = categoryName;
    article.dataset.name = item.name;
    const imgHtml = item.image_url
      ? `<img class="food-image" src="${item.image_url}" alt="${item.name}" loading="lazy" decoding="async">`
      : `<div class="food-image skeleton"></div>`;
    article.innerHTML = `
      ${imgHtml}
      <div class="food-info">
        <h3>${item.name}</h3>
        <strong class="price">${Number(item.price)} <small>ريال</small></strong>
        <button type="button" class="add-cart-btn">أضف للسلة +</button>
      </div>
    `;
    article.querySelector(".add-cart-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      addToCart(item, 1);
    });
    article.addEventListener("click", () => openProductModal(item));
    foodGrid.appendChild(article);
  });
}

function getSupabaseHeaders(extra = {}) {
  const cfg = window.SUPABASE_CONFIG;
  return {
    apikey: cfg.anonKey,
    Authorization: `Bearer ${cfg.anonKey}`,
    ...extra
  };
}

async function loadFromSupabase() {
  const cfg = window.SUPABASE_CONFIG;
  if (!cfg || !cfg.url || !cfg.anonKey || cfg.url === "YOUR_SUPABASE_URL" || cfg.anonKey === "YOUR_SUPABASE_ANON_KEY") {
    return false;
  }

  try {
    const headers = getSupabaseHeaders();
    // المرحلة 1: جلب النصوص والأسعار بسرعة البرق (~5 KB) بدون الصور
    const [catFastRes, itemsFastRes] = await Promise.all([
      fetch(`${cfg.url}/rest/v1/categories?select=id,name,sort_order&order=sort_order.asc,id.asc`, { headers }),
      fetch(`${cfg.url}/rest/v1/menu_items?select=id,name,price,category_id,sort_order,categories(name)&is_available=eq.true&order=sort_order.asc,id.asc`, { headers })
    ]);

    if (catFastRes.ok && itemsFastRes.ok) {
      const [fastCats, fastItems] = await Promise.all([catFastRes.json(), itemsFastRes.json()]);
      const oldCatImgMap = new Map(cachedCategories.map((c) => [c.id, c.image_url]));
      const oldItemImgMap = new Map(cachedItems.map((i) => [i.id, i.image_url]));

      const isFirstLoad = !cachedCategories.length;
      cachedCategories = fastCats.map((c) => ({ ...c, image_url: oldCatImgMap.get(c.id) || "" }));
      cachedItems = fastItems.map((i) => ({ ...i, image_url: oldItemImgMap.get(i.id) || "" }));

      if (isFirstLoad) {
        renderCategories(cachedCategories);
        renderMenuItems(cachedItems);
        filterMenu();
      }
    }

    // المرحلة 2: جلب الصور فقط للأقسام أو الأصناف الجديدة التي ليس لها صورة في الكاش
    const missingCatImgs = cachedCategories.some((c) => !c.image_url);
    if (missingCatImgs) {
      const catImgRes = await fetch(`${cfg.url}/rest/v1/categories?select=id,image_url`, { headers });
      if (catImgRes.ok) {
        const catImgs = await catImgRes.json();
        const catImgMap = new Map(catImgs.map((c) => [c.id, c.image_url]));
        cachedCategories = cachedCategories.map((c) => ({ ...c, image_url: catImgMap.get(c.id) || c.image_url }));
        renderCategories(cachedCategories);
      }
    }

    // جلب صور الأصناف الناقصة فقط (القسم الظاهر حالياً بالتوازي أولاً، ثم الباقي)
    const activeIds = cachedItems.filter((i) => !i.image_url && (i.categories?.name || "") === selectedCategory).map((i) => i.id);
    const otherIds = cachedItems.filter((i) => !i.image_url && (i.categories?.name || "") !== selectedCategory).map((i) => i.id);

    async function fetchAndApplyItemImage(id) {
      try {
        const r = await fetch(`${cfg.url}/rest/v1/menu_items?id=eq.${id}&select=image_url`, { headers });
        if (!r.ok) return;
        const rows = await r.json();
        const imgUrl = rows?.[0]?.image_url;
        if (!imgUrl) return;
        const targetItem = cachedItems.find((i) => i.id === id);
        if (targetItem) targetItem.image_url = imgUrl;
        const card = foodGrid.querySelector(`.food-card[data-name="${CSS.escape(targetItem?.name || "")}"]`);
        if (card) {
          const placeholder = card.querySelector(".food-image");
          if (placeholder && placeholder.tagName !== "IMG") {
            const img = document.createElement("img");
            img.className = "food-image";
            img.src = imgUrl;
            img.alt = targetItem?.name || "";
            img.loading = "lazy";
            img.decoding = "async";
            placeholder.replaceWith(img);
          } else if (placeholder && placeholder.tagName === "IMG") {
            placeholder.src = imgUrl;
          }
        }
      } catch {}
    }

    await Promise.all(activeIds.map(fetchAndApplyItemImage));
    await Promise.all(otherIds.map(fetchAndApplyItemImage));

    renderAdminData();
    filterMenu();
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ categories: cachedCategories, items: cachedItems }));
    } catch {}
    idbSet(CACHE_KEY, { categories: cachedCategories, items: cachedItems });
    return true;
  } catch (err) {
    console.error(err);
    if (!cachedCategories.length) showToast("تعذر تحميل المنيو من قاعدة البيانات");
    return false;
  }
}

function updateBulkMoveBar() {
  const count = selectedItemIds.size;
  if (!count) {
    bulkMoveBar.hidden = true;
    return;
  }
  bulkMoveBar.hidden = false;
  bulkMoveCount.textContent = `نقل (${count}) إلى قسم:`;
  bulkMoveTargets.innerHTML = cachedCategories
    .filter((c) => c.id !== selectedAdminCatId)
    .map((c) => `<button type="button" class="admin-cat-pill" onclick="moveSelectedToCategory(${c.id})">${c.name}</button>`)
    .join("");
}

window.toggleSelectItem = (id, checked) => {
  if (checked) selectedItemIds.add(id);
  else selectedItemIds.delete(id);
  updateBulkMoveBar();
};

window.moveSelectedToCategory = async (targetCatId) => {
  if (!selectedItemIds.size) return;
  const ids = Array.from(selectedItemIds).join(",");
  const cfg = window.SUPABASE_CONFIG;
  const res = await fetch(`${cfg.url}/rest/v1/menu_items?id=in.(${ids})`, {
    method: "PATCH",
    headers: getSupabaseHeaders({ "Content-Type": "application/json", Prefer: "return=minimal" }),
    body: JSON.stringify({ category_id: targetCatId })
  });
  if (res.ok) {
    const movedCount = selectedItemIds.size;
    selectedItemIds.clear();
    updateBulkMoveBar();
    showToast(`تم نقل ${movedCount} صنف بنجاح ✓`);
    await loadFromSupabase();
  } else {
    showToast("تعذر نقل الأصناف");
  }
};

function renderAdminItemsList() {
  const catItems = cachedItems.filter((item) => item.category_id === selectedAdminCatId);
  adminItemsList.innerHTML = catItems
    .map(
      (item, idx) => `
      <div class="admin-row">
        <div class="admin-row-info">
          <input type="checkbox" class="admin-item-check" ${selectedItemIds.has(item.id) ? "checked" : ""} onchange="toggleSelectItem(${item.id}, this.checked)">
          <img src="${item.image_url}" alt="">
          <span>${item.name} — ${Number(item.price)} ريال</span>
        </div>
        <div class="admin-actions">
          <button type="button" class="admin-move-btn" onclick="moveItem(${item.id}, -1)" ${idx === 0 ? "disabled" : ""} title="تقديم">▲</button>
          <button type="button" class="admin-move-btn" onclick="moveItem(${item.id}, 1)" ${idx === catItems.length - 1 ? "disabled" : ""} title="تأخير">▼</button>
          <button type="button" class="admin-edit-btn" onclick="editItem(${item.id})">تعديل</button>
          <button type="button" class="admin-del" onclick="deleteItem(${item.id})">حذف</button>
        </div>
      </div>`
    )
    .join("");
}

function renderAdminData() {
  if (!cachedCategories.length) return;
  if (!selectedAdminCatId || !cachedCategories.some((c) => c.id === selectedAdminCatId)) {
    selectedAdminCatId = cachedCategories[0].id;
  }
  itemCategorySelect.value = String(selectedAdminCatId);

  adminCategoryPills.innerHTML = cachedCategories
    .map(
      (c) => `<button type="button" class="admin-cat-pill ${c.id === selectedAdminCatId ? "active" : ""}" data-cat-id="${c.id}">${c.name}</button>`
    )
    .join("");

  adminCategoryPills.querySelectorAll(".admin-cat-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedAdminCatId = Number(btn.dataset.catId);
      selectedItemIds.clear();
      updateBulkMoveBar();
      itemCategorySelect.value = String(selectedAdminCatId);
      adminCategoryPills.querySelectorAll(".admin-cat-pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      renderAdminItemsList();
    });
  });

  adminCategoriesList.innerHTML = cachedCategories
    .map(
      (c, idx) => `
      <div class="admin-row">
        <div class="admin-row-info"><img src="${c.image_url}" alt=""><span>${c.name}</span></div>
        <div class="admin-actions">
          <button type="button" class="admin-move-btn" onclick="moveCategory(${c.id}, -1)" ${idx === 0 ? "disabled" : ""} title="تقديم">▲</button>
          <button type="button" class="admin-move-btn" onclick="moveCategory(${c.id}, 1)" ${idx === cachedCategories.length - 1 ? "disabled" : ""} title="تأخير">▼</button>
          <button type="button" class="admin-edit-btn" onclick="editCategory(${c.id})">تعديل</button>
          <button type="button" class="admin-del" onclick="deleteCategory(${c.id})">حذف</button>
        </div>
      </div>`
    )
    .join("");

  renderAdminItemsList();
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 700;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const ratio = Math.min(maxSide / width, maxSide / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => resolve(reader.result);
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function resolveImage(urlInput, fileInput) {
  if (fileInput.files && fileInput.files[0]) {
    return await fileToDataUrl(fileInput.files[0]);
  }
  return urlInput.value.trim();
}

function renderAdminData() {}

async function loadFromLocalCache() {
  try {
    let parsed = await idbGet(CACHE_KEY);
    if (!parsed) {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) parsed = JSON.parse(raw);
    }
    if (parsed && Array.isArray(parsed.categories) && Array.isArray(parsed.items) && parsed.categories.length) {
      cachedCategories = parsed.categories;
      cachedItems = parsed.items;
      renderCategories(cachedCategories);
      renderMenuItems(cachedItems);
      renderAdminData();
      filterMenu();
      return true;
    }
  } catch (e) {
    console.error(e);
  }
  return false;
}

function renderSkeleton() {
  if (!categoriesContainer.children.length) {
    categoriesContainer.innerHTML = Array.from({ length: 4 }, () => `<div class="category skeleton"></div>`).join("");
  }
  if (!foodGrid.children.length) {
    foodGrid.innerHTML = Array.from({ length: 6 }, () => `<div class="food-card glass skeleton skeleton-card"></div>`).join("");
  }
}

async function init() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  const hasCache = await loadFromLocalCache();
  if (!hasCache) renderSkeleton();
  await loadFromSupabase();
  if (typeof menuLoader !== "undefined" && menuLoader) menuLoader.hidden = true;
}

init();

// --- PWA تثبيت التطبيق ---
const installAppBtn = document.getElementById("installAppBtn");
let deferredInstallPrompt = null;
let isAppInstalled = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;

function updatePwaActionsVisibility() {
  if (installAppBtn) {
    installAppBtn.classList.toggle("is-active", isAppInstalled);
    installAppBtn.title = isAppInstalled ? "التطبيق مثبّت ✓" : "تثبيت التطبيق";
  }
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  updatePwaActionsVisibility();

// --- نافذة تفاصيل المنتج والطلب عبر واتساب ---
const productModal = document.getElementById("productModal");
const closeProductModal = document.getElementById("closeProductModal");
const pmImage = document.getElementById("pmImage");
const pmCategory = document.getElementById("pmCategory");
const pmName = document.getElementById("pmName");
const pmDesc = document.getElementById("pmDesc");
const pmPrice = document.getElementById("pmPrice");
const pmQty = document.getElementById("pmQty");
const pmQtyMinus = document.getElementById("pmQtyMinus");
const pmQtyPlus = document.getElementById("pmQtyPlus");
const pmWhatsappBtn = document.getElementById("pmWhatsappBtn");

let storeWhatsapp = "967770326828";
let currentProduct = null;
let currentQty = 1;

async function loadStoreWhatsapp() {
  try {
    const cfg = window.SUPABASE_CONFIG;
    const res = await fetch(`${cfg.url}/rest/v1/store_settings?id=eq.1&select=whatsapp_number`, {
      headers: getSupabaseHeaders()
    });
    if (!res.ok) return;
    const rows = await res.json();
    if (rows?.[0]?.whatsapp_number) {
      storeWhatsapp = rows[0].whatsapp_number.replace(/\D/g, "");
    }
  } catch {}
}
loadStoreWhatsapp();

function generateAutoDescription(item) {
  const name = (item.name || "").trim();
  const cat = (item.categories?.name || "").trim();
  if (cat.includes("عصائر") || name.includes("عصير") || name.includes("توت") || name.includes("ليمون") || name.includes("مانجو")) {
    return `${name} طازج محضّر يومياً من أجود الفواكه الطبيعية بمذاق منعش وجودة عالية.`;
  }
  if (cat.includes("شاورما") || name.includes("شاورما") || name.includes("شورما")) {
    return `${name} متبّل على طريقتنا الخاصة ومشوي بعناية ليصلك ساخناً بطعم أصيل لا يُقاوم.`;
  }
  if (cat.includes("بروست") || name.includes("بروست") || name.includes("تشكن") || name.includes("اصابع")) {
    return `${name} مقرمش وذهبي متبّل بخلطتنا السرية ومحضّر طازجاً ليرضي ذوقك.`;
  }
  if (cat.includes("برجر") || name.includes("برجر") || name.includes("فطائر") || name.includes("فلافل") || name.includes("طعمية")) {
    return `${name} محضّر طازجاً بمكونات مختارة وخبز شهي ليمنحك وجبة متكاملة ولذيذة.`;
  }
  return `${name} محضّر بعناية فائقة وبأجود المكونات الطازجة ليصلك بمذاق مطعم وينك امس الأصيل.`;
}

function updateWhatsappHref() {
  if (!currentProduct || !pmWhatsappBtn) return;
  const unitPrice = Number(currentProduct.price);
  const total = unitPrice * currentQty;
  const msg = `السلام عليكم، أرغب بطلب:\n• الصنف: ${currentProduct.name}\n• الكمية: ${currentQty}\n• السعر: ${total} ريال`;
  pmWhatsappBtn.href = `https://wa.me/${storeWhatsapp}?text=${encodeURIComponent(msg)}`;
}

function openProductModal(item) {
  if (!productModal) return;
  currentProduct = item;
  currentQty = 1;
  pmImage.src = item.image_url || "images/log.png";
  pmImage.alt = item.name;
  pmCategory.textContent = item.categories?.name || "منيو وينك امس";
  pmName.textContent = item.name;
  pmDesc.textContent = generateAutoDescription(item);
  pmPrice.textContent = `${Number(item.price)} ريال`;
  pmQty.textContent = "1";
  updateWhatsappHref();
  productModal.hidden = false;
}

if (closeProductModal) {
  closeProductModal.addEventListener("click", () => { productModal.hidden = true; });
}
if (productModal) {
  productModal.addEventListener("click", (e) => {
    if (e.target === productModal) productModal.hidden = true;
  });
}
if (pmQtyMinus) {
  pmQtyMinus.addEventListener("click", () => {
    if (currentQty > 1) {
      currentQty--;
      pmQty.textContent = String(currentQty);
      pmPrice.textContent = `${Number(currentProduct.price) * currentQty} ريال`;
      updateWhatsappHref();
    }
  });
}
if (pmQtyPlus) {
  pmQtyPlus.addEventListener("click", () => {
    currentQty++;
    pmQty.textContent = String(currentQty);
    pmPrice.textContent = `${Number(currentProduct.price) * currentQty} ريال`;
    updateWhatsappHref();
  });
}

// --- سلة الطلبات الجانبية والدفع عبر واتساب ---
const CART_KEY = "wenak_cart_v1";
const cartBtn = document.getElementById("cartBtn");
const cartBadge = document.getElementById("cartBadge");
const cartBackdrop = document.getElementById("cartBackdrop");
const cartDrawer = document.getElementById("cartDrawer");
const closeCartBtn = document.getElementById("closeCartBtn");
const cartItemsList = document.getElementById("cartItemsList");
const cartTotalEl = document.getElementById("cartTotal");
const cartCheckoutBtn = document.getElementById("cartCheckoutBtn");

let cart = [];
try {
  cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
} catch { cart = []; }

function saveCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
}

function openCartDrawer() {
  if (!cartDrawer || !cartBackdrop) return;
  cartBackdrop.hidden = false;
  cartDrawer.classList.add("open");
}

function closeCartDrawer() {
  if (!cartDrawer || !cartBackdrop) return;
  cartDrawer.classList.remove("open");
  cartBackdrop.hidden = true;
}

if (cartBtn) cartBtn.addEventListener("click", openCartDrawer);
if (closeCartBtn) closeCartBtn.addEventListener("click", closeCartDrawer);
if (cartBackdrop) cartBackdrop.addEventListener("click", closeCartDrawer);

function addToCart(item, qty = 1) {
  const existing = cart.find((c) => c.id === item.id);
  if (existing) existing.qty += qty;
  else cart.push({ id: item.id, name: item.name, price: Number(item.price), image_url: item.image_url || "", qty });
  saveCart();
  renderCart();
  showToast(`تمت إضافة ${item.name} للسلة ✓`);
  openCartDrawer();
}

window.updateCartQty = (id, delta) => {
  const idx = cart.findIndex((c) => c.id === id);
  if (idx < 0) return;
  cart[idx].qty += delta;
  if (cart[idx].qty <= 0) cart.splice(idx, 1);
  saveCart();
  renderCart();
};

function renderCart() {
  const totalCount = cart.reduce((s, c) => s + c.qty, 0);
  const totalPrice = cart.reduce((s, c) => s + c.price * c.qty, 0);

  if (cartBadge) {
    cartBadge.textContent = String(totalCount);
    cartBadge.hidden = totalCount === 0;
  }
  if (cartTotalEl) cartTotalEl.textContent = `${totalPrice} ريال`;

  if (!cartItemsList) return;
  if (!cart.length) {
    cartItemsList.innerHTML = `<div class="cart-empty">سلة الطلبات فارغة حالياً</div>`;
    if (cartCheckoutBtn) {
      cartCheckoutBtn.href = "#";
      cartCheckoutBtn.onclick = (e) => { e.preventDefault(); showToast("أضف أصنافاً للسلة أولاً"); };
    }
    return;
  }

  cartItemsList.innerHTML = cart
    .map((c) => `
      <div class="cart-item">
        <img src="${c.image_url || "images/log.png"}" alt="">
        <div class="cart-item-info">
          <strong>${c.name}</strong>
          <span>${c.price * c.qty} ريال</span>
        </div>
        <div class="cart-item-qty">
          <button type="button" onclick="updateCartQty(${c.id}, -1)">−</button>
          <span>${c.qty}</span>
          <button type="button" onclick="updateCartQty(${c.id}, 1)">+</button>
        </div>
      </div>
    `)
    .join("");

  if (cartCheckoutBtn) {
    cartCheckoutBtn.onclick = null;
    const lines = cart.map((c) => `• ${c.name} × ${c.qty} = ${c.price * c.qty} ريال`).join("\n");
    const msg = `السلام عليكم، أرغب بطلب:\n${lines}\n\nالإجمالي: ${totalPrice} ريال`;
    cartCheckoutBtn.href = `https://wa.me/${storeWhatsapp}?text=${encodeURIComponent(msg)}`;
  }
}

renderCart();
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  isAppInstalled = true;
  updatePwaActionsVisibility();

// --- نافذة تفاصيل المنتج والطلب عبر واتساب ---
const productModal = document.getElementById("productModal");
const closeProductModal = document.getElementById("closeProductModal");
const pmImage = document.getElementById("pmImage");
const pmCategory = document.getElementById("pmCategory");
const pmName = document.getElementById("pmName");
const pmDesc = document.getElementById("pmDesc");
const pmPrice = document.getElementById("pmPrice");
const pmQty = document.getElementById("pmQty");
const pmQtyMinus = document.getElementById("pmQtyMinus");
const pmQtyPlus = document.getElementById("pmQtyPlus");
const pmWhatsappBtn = document.getElementById("pmWhatsappBtn");

let storeWhatsapp = "967770326828";
let currentProduct = null;
let currentQty = 1;

async function loadStoreWhatsapp() {
  try {
    const cfg = window.SUPABASE_CONFIG;
    const res = await fetch(`${cfg.url}/rest/v1/store_settings?id=eq.1&select=whatsapp_number`, {
      headers: getSupabaseHeaders()
    });
    if (!res.ok) return;
    const rows = await res.json();
    if (rows?.[0]?.whatsapp_number) {
      storeWhatsapp = rows[0].whatsapp_number.replace(/\D/g, "");
    }
  } catch {}
}
loadStoreWhatsapp();

function generateAutoDescription(item) {
  const name = (item.name || "").trim();
  const cat = (item.categories?.name || "").trim();
  if (cat.includes("عصائر") || name.includes("عصير") || name.includes("توت") || name.includes("ليمون") || name.includes("مانجو")) {
    return `${name} طازج محضّر يومياً من أجود الفواكه الطبيعية بمذاق منعش وجودة عالية.`;
  }
  if (cat.includes("شاورما") || name.includes("شاورما") || name.includes("شورما")) {
    return `${name} متبّل على طريقتنا الخاصة ومشوي بعناية ليصلك ساخناً بطعم أصيل لا يُقاوم.`;
  }
  if (cat.includes("بروست") || name.includes("بروست") || name.includes("تشكن") || name.includes("اصابع")) {
    return `${name} مقرمش وذهبي متبّل بخلطتنا السرية ومحضّر طازجاً ليرضي ذوقك.`;
  }
  if (cat.includes("برجر") || name.includes("برجر") || name.includes("فطائر") || name.includes("فلافل") || name.includes("طعمية")) {
    return `${name} محضّر طازجاً بمكونات مختارة وخبز شهي ليمنحك وجبة متكاملة ولذيذة.`;
  }
  return `${name} محضّر بعناية فائقة وبأجود المكونات الطازجة ليصلك بمذاق مطعم وينك امس الأصيل.`;
}

function updateWhatsappHref() {
  if (!currentProduct || !pmWhatsappBtn) return;
  const unitPrice = Number(currentProduct.price);
  const total = unitPrice * currentQty;
  const msg = `السلام عليكم، أرغب بطلب:\n• الصنف: ${currentProduct.name}\n• الكمية: ${currentQty}\n• السعر: ${total} ريال`;
  pmWhatsappBtn.href = `https://wa.me/${storeWhatsapp}?text=${encodeURIComponent(msg)}`;
}

function openProductModal(item) {
  if (!productModal) return;
  currentProduct = item;
  currentQty = 1;
  pmImage.src = item.image_url || "images/log.png";
  pmImage.alt = item.name;
  pmCategory.textContent = item.categories?.name || "منيو وينك امس";
  pmName.textContent = item.name;
  pmDesc.textContent = generateAutoDescription(item);
  pmPrice.textContent = `${Number(item.price)} ريال`;
  pmQty.textContent = "1";
  updateWhatsappHref();
  productModal.hidden = false;
}

if (closeProductModal) {
  closeProductModal.addEventListener("click", () => { productModal.hidden = true; });
}
if (productModal) {
  productModal.addEventListener("click", (e) => {
    if (e.target === productModal) productModal.hidden = true;
  });
}
if (pmQtyMinus) {
  pmQtyMinus.addEventListener("click", () => {
    if (currentQty > 1) {
      currentQty--;
      pmQty.textContent = String(currentQty);
      pmPrice.textContent = `${Number(currentProduct.price) * currentQty} ريال`;
      updateWhatsappHref();
    }
  });
}
if (pmQtyPlus) {
  pmQtyPlus.addEventListener("click", () => {
    currentQty++;
    pmQty.textContent = String(currentQty);
    pmPrice.textContent = `${Number(currentProduct.price) * currentQty} ريال`;
    updateWhatsappHref();
  });
}

// --- سلة الطلبات الجانبية والدفع عبر واتساب ---
const CART_KEY = "wenak_cart_v1";
const cartBtn = document.getElementById("cartBtn");
const cartBadge = document.getElementById("cartBadge");
const cartBackdrop = document.getElementById("cartBackdrop");
const cartDrawer = document.getElementById("cartDrawer");
const closeCartBtn = document.getElementById("closeCartBtn");
const cartItemsList = document.getElementById("cartItemsList");
const cartTotalEl = document.getElementById("cartTotal");
const cartCheckoutBtn = document.getElementById("cartCheckoutBtn");

let cart = [];
try {
  cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
} catch { cart = []; }

function saveCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
}

function openCartDrawer() {
  if (!cartDrawer || !cartBackdrop) return;
  cartBackdrop.hidden = false;
  cartDrawer.classList.add("open");
}

function closeCartDrawer() {
  if (!cartDrawer || !cartBackdrop) return;
  cartDrawer.classList.remove("open");
  cartBackdrop.hidden = true;
}

if (cartBtn) cartBtn.addEventListener("click", openCartDrawer);
if (closeCartBtn) closeCartBtn.addEventListener("click", closeCartDrawer);
if (cartBackdrop) cartBackdrop.addEventListener("click", closeCartDrawer);

function addToCart(item, qty = 1) {
  const existing = cart.find((c) => c.id === item.id);
  if (existing) existing.qty += qty;
  else cart.push({ id: item.id, name: item.name, price: Number(item.price), image_url: item.image_url || "", qty });
  saveCart();
  renderCart();
  showToast(`تمت إضافة ${item.name} للسلة ✓`);
  openCartDrawer();
}

window.updateCartQty = (id, delta) => {
  const idx = cart.findIndex((c) => c.id === id);
  if (idx < 0) return;
  cart[idx].qty += delta;
  if (cart[idx].qty <= 0) cart.splice(idx, 1);
  saveCart();
  renderCart();
};

function renderCart() {
  const totalCount = cart.reduce((s, c) => s + c.qty, 0);
  const totalPrice = cart.reduce((s, c) => s + c.price * c.qty, 0);

  if (cartBadge) {
    cartBadge.textContent = String(totalCount);
    cartBadge.hidden = totalCount === 0;
  }
  if (cartTotalEl) cartTotalEl.textContent = `${totalPrice} ريال`;

  if (!cartItemsList) return;
  if (!cart.length) {
    cartItemsList.innerHTML = `<div class="cart-empty">سلة الطلبات فارغة حالياً</div>`;
    if (cartCheckoutBtn) {
      cartCheckoutBtn.href = "#";
      cartCheckoutBtn.onclick = (e) => { e.preventDefault(); showToast("أضف أصنافاً للسلة أولاً"); };
    }
    return;
  }

  cartItemsList.innerHTML = cart
    .map((c) => `
      <div class="cart-item">
        <img src="${c.image_url || "images/log.png"}" alt="">
        <div class="cart-item-info">
          <strong>${c.name}</strong>
          <span>${c.price * c.qty} ريال</span>
        </div>
        <div class="cart-item-qty">
          <button type="button" onclick="updateCartQty(${c.id}, -1)">−</button>
          <span>${c.qty}</span>
          <button type="button" onclick="updateCartQty(${c.id}, 1)">+</button>
        </div>
      </div>
    `)
    .join("");

  if (cartCheckoutBtn) {
    cartCheckoutBtn.onclick = null;
    const lines = cart.map((c) => `• ${c.name} × ${c.qty} = ${c.price * c.qty} ريال`).join("\n");
    const msg = `السلام عليكم، أرغب بطلب:\n${lines}\n\nالإجمالي: ${totalPrice} ريال`;
    cartCheckoutBtn.href = `https://wa.me/${storeWhatsapp}?text=${encodeURIComponent(msg)}`;
  }
}

renderCart();
  showToast("تم تثبيت التطبيق بنجاح ✓");
});

if (installAppBtn) {
  installAppBtn.addEventListener("click", async () => {
    if (isAppInstalled) return showToast("التطبيق مثبّت بالفعل ✓");
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      if (outcome === "accepted") {
        deferredInstallPrompt = null;
        isAppInstalled = true;
      }
      updatePwaActionsVisibility();

// --- نافذة تفاصيل المنتج والطلب عبر واتساب ---
const productModal = document.getElementById("productModal");
const closeProductModal = document.getElementById("closeProductModal");
const pmImage = document.getElementById("pmImage");
const pmCategory = document.getElementById("pmCategory");
const pmName = document.getElementById("pmName");
const pmDesc = document.getElementById("pmDesc");
const pmPrice = document.getElementById("pmPrice");
const pmQty = document.getElementById("pmQty");
const pmQtyMinus = document.getElementById("pmQtyMinus");
const pmQtyPlus = document.getElementById("pmQtyPlus");
const pmWhatsappBtn = document.getElementById("pmWhatsappBtn");

let storeWhatsapp = "967770326828";
let currentProduct = null;
let currentQty = 1;

async function loadStoreWhatsapp() {
  try {
    const cfg = window.SUPABASE_CONFIG;
    const res = await fetch(`${cfg.url}/rest/v1/store_settings?id=eq.1&select=whatsapp_number`, {
      headers: getSupabaseHeaders()
    });
    if (!res.ok) return;
    const rows = await res.json();
    if (rows?.[0]?.whatsapp_number) {
      storeWhatsapp = rows[0].whatsapp_number.replace(/\D/g, "");
    }
  } catch {}
}
loadStoreWhatsapp();

function generateAutoDescription(item) {
  const name = (item.name || "").trim();
  const cat = (item.categories?.name || "").trim();
  if (cat.includes("عصائر") || name.includes("عصير") || name.includes("توت") || name.includes("ليمون") || name.includes("مانجو")) {
    return `${name} طازج محضّر يومياً من أجود الفواكه الطبيعية بمذاق منعش وجودة عالية.`;
  }
  if (cat.includes("شاورما") || name.includes("شاورما") || name.includes("شورما")) {
    return `${name} متبّل على طريقتنا الخاصة ومشوي بعناية ليصلك ساخناً بطعم أصيل لا يُقاوم.`;
  }
  if (cat.includes("بروست") || name.includes("بروست") || name.includes("تشكن") || name.includes("اصابع")) {
    return `${name} مقرمش وذهبي متبّل بخلطتنا السرية ومحضّر طازجاً ليرضي ذوقك.`;
  }
  if (cat.includes("برجر") || name.includes("برجر") || name.includes("فطائر") || name.includes("فلافل") || name.includes("طعمية")) {
    return `${name} محضّر طازجاً بمكونات مختارة وخبز شهي ليمنحك وجبة متكاملة ولذيذة.`;
  }
  return `${name} محضّر بعناية فائقة وبأجود المكونات الطازجة ليصلك بمذاق مطعم وينك امس الأصيل.`;
}

function updateWhatsappHref() {
  if (!currentProduct || !pmWhatsappBtn) return;
  const unitPrice = Number(currentProduct.price);
  const total = unitPrice * currentQty;
  const msg = `السلام عليكم، أرغب بطلب:\n• الصنف: ${currentProduct.name}\n• الكمية: ${currentQty}\n• السعر: ${total} ريال`;
  pmWhatsappBtn.href = `https://wa.me/${storeWhatsapp}?text=${encodeURIComponent(msg)}`;
}

function openProductModal(item) {
  if (!productModal) return;
  currentProduct = item;
  currentQty = 1;
  pmImage.src = item.image_url || "images/log.png";
  pmImage.alt = item.name;
  pmCategory.textContent = item.categories?.name || "منيو وينك امس";
  pmName.textContent = item.name;
  pmDesc.textContent = generateAutoDescription(item);
  pmPrice.textContent = `${Number(item.price)} ريال`;
  pmQty.textContent = "1";
  updateWhatsappHref();
  productModal.hidden = false;
}

if (closeProductModal) {
  closeProductModal.addEventListener("click", () => { productModal.hidden = true; });
}
if (productModal) {
  productModal.addEventListener("click", (e) => {
    if (e.target === productModal) productModal.hidden = true;
  });
}
if (pmQtyMinus) {
  pmQtyMinus.addEventListener("click", () => {
    if (currentQty > 1) {
      currentQty--;
      pmQty.textContent = String(currentQty);
      pmPrice.textContent = `${Number(currentProduct.price) * currentQty} ريال`;
      updateWhatsappHref();
    }
  });
}
if (pmQtyPlus) {
  pmQtyPlus.addEventListener("click", () => {
    currentQty++;
    pmQty.textContent = String(currentQty);
    pmPrice.textContent = `${Number(currentProduct.price) * currentQty} ريال`;
    updateWhatsappHref();
  });
}

// --- سلة الطلبات الجانبية والدفع عبر واتساب ---
const CART_KEY = "wenak_cart_v1";
const cartBtn = document.getElementById("cartBtn");
const cartBadge = document.getElementById("cartBadge");
const cartBackdrop = document.getElementById("cartBackdrop");
const cartDrawer = document.getElementById("cartDrawer");
const closeCartBtn = document.getElementById("closeCartBtn");
const cartItemsList = document.getElementById("cartItemsList");
const cartTotalEl = document.getElementById("cartTotal");
const cartCheckoutBtn = document.getElementById("cartCheckoutBtn");

let cart = [];
try {
  cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
} catch { cart = []; }

function saveCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
}

function openCartDrawer() {
  if (!cartDrawer || !cartBackdrop) return;
  cartBackdrop.hidden = false;
  cartDrawer.classList.add("open");
}

function closeCartDrawer() {
  if (!cartDrawer || !cartBackdrop) return;
  cartDrawer.classList.remove("open");
  cartBackdrop.hidden = true;
}

if (cartBtn) cartBtn.addEventListener("click", openCartDrawer);
if (closeCartBtn) closeCartBtn.addEventListener("click", closeCartDrawer);
if (cartBackdrop) cartBackdrop.addEventListener("click", closeCartDrawer);

function addToCart(item, qty = 1) {
  const existing = cart.find((c) => c.id === item.id);
  if (existing) existing.qty += qty;
  else cart.push({ id: item.id, name: item.name, price: Number(item.price), image_url: item.image_url || "", qty });
  saveCart();
  renderCart();
  showToast(`تمت إضافة ${item.name} للسلة ✓`);
  openCartDrawer();
}

window.updateCartQty = (id, delta) => {
  const idx = cart.findIndex((c) => c.id === id);
  if (idx < 0) return;
  cart[idx].qty += delta;
  if (cart[idx].qty <= 0) cart.splice(idx, 1);
  saveCart();
  renderCart();
};

function renderCart() {
  const totalCount = cart.reduce((s, c) => s + c.qty, 0);
  const totalPrice = cart.reduce((s, c) => s + c.price * c.qty, 0);

  if (cartBadge) {
    cartBadge.textContent = String(totalCount);
    cartBadge.hidden = totalCount === 0;
  }
  if (cartTotalEl) cartTotalEl.textContent = `${totalPrice} ريال`;

  if (!cartItemsList) return;
  if (!cart.length) {
    cartItemsList.innerHTML = `<div class="cart-empty">سلة الطلبات فارغة حالياً</div>`;
    if (cartCheckoutBtn) {
      cartCheckoutBtn.href = "#";
      cartCheckoutBtn.onclick = (e) => { e.preventDefault(); showToast("أضف أصنافاً للسلة أولاً"); };
    }
    return;
  }

  cartItemsList.innerHTML = cart
    .map((c) => `
      <div class="cart-item">
        <img src="${c.image_url || "images/log.png"}" alt="">
        <div class="cart-item-info">
          <strong>${c.name}</strong>
          <span>${c.price * c.qty} ريال</span>
        </div>
        <div class="cart-item-qty">
          <button type="button" onclick="updateCartQty(${c.id}, -1)">−</button>
          <span>${c.qty}</span>
          <button type="button" onclick="updateCartQty(${c.id}, 1)">+</button>
        </div>
      </div>
    `)
    .join("");

  if (cartCheckoutBtn) {
    cartCheckoutBtn.onclick = null;
    const lines = cart.map((c) => `• ${c.name} × ${c.qty} = ${c.price * c.qty} ريال`).join("\n");
    const msg = `السلام عليكم، أرغب بطلب:\n${lines}\n\nالإجمالي: ${totalPrice} ريال`;
    cartCheckoutBtn.href = `https://wa.me/${storeWhatsapp}?text=${encodeURIComponent(msg)}`;
  }
}

renderCart();
    } else {
      const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
      showToast(isIos ? "للتثبيت: اضغط مشاركة ← إضافة للشاشة الرئيسية" : "للتثبيت: من قائمة المتصفح اختر تثبيت التطبيق");
    }
  });
}

updatePwaActionsVisibility();

// --- نافذة تفاصيل المنتج والطلب عبر واتساب ---
const productModal = document.getElementById("productModal");
const closeProductModal = document.getElementById("closeProductModal");
const pmImage = document.getElementById("pmImage");
const pmCategory = document.getElementById("pmCategory");
const pmName = document.getElementById("pmName");
const pmDesc = document.getElementById("pmDesc");
const pmPrice = document.getElementById("pmPrice");
const pmQty = document.getElementById("pmQty");
const pmQtyMinus = document.getElementById("pmQtyMinus");
const pmQtyPlus = document.getElementById("pmQtyPlus");
const pmWhatsappBtn = document.getElementById("pmWhatsappBtn");

let storeWhatsapp = "967770326828";
let currentProduct = null;
let currentQty = 1;

async function loadStoreWhatsapp() {
  try {
    const cfg = window.SUPABASE_CONFIG;
    const res = await fetch(`${cfg.url}/rest/v1/store_settings?id=eq.1&select=whatsapp_number`, {
      headers: getSupabaseHeaders()
    });
    if (!res.ok) return;
    const rows = await res.json();
    if (rows?.[0]?.whatsapp_number) {
      storeWhatsapp = rows[0].whatsapp_number.replace(/\D/g, "");
    }
  } catch {}
}
loadStoreWhatsapp();

function generateAutoDescription(item) {
  const name = (item.name || "").trim();
  const cat = (item.categories?.name || "").trim();
  if (cat.includes("عصائر") || name.includes("عصير") || name.includes("توت") || name.includes("ليمون") || name.includes("مانجو")) {
    return `${name} طازج محضّر يومياً من أجود الفواكه الطبيعية بمذاق منعش وجودة عالية.`;
  }
  if (cat.includes("شاورما") || name.includes("شاورما") || name.includes("شورما")) {
    return `${name} متبّل على طريقتنا الخاصة ومشوي بعناية ليصلك ساخناً بطعم أصيل لا يُقاوم.`;
  }
  if (cat.includes("بروست") || name.includes("بروست") || name.includes("تشكن") || name.includes("اصابع")) {
    return `${name} مقرمش وذهبي متبّل بخلطتنا السرية ومحضّر طازجاً ليرضي ذوقك.`;
  }
  if (cat.includes("برجر") || name.includes("برجر") || name.includes("فطائر") || name.includes("فلافل") || name.includes("طعمية")) {
    return `${name} محضّر طازجاً بمكونات مختارة وخبز شهي ليمنحك وجبة متكاملة ولذيذة.`;
  }
  return `${name} محضّر بعناية فائقة وبأجود المكونات الطازجة ليصلك بمذاق مطعم وينك امس الأصيل.`;
}

function updateWhatsappHref() {
  if (!currentProduct || !pmWhatsappBtn) return;
  const unitPrice = Number(currentProduct.price);
  const total = unitPrice * currentQty;
  const msg = `السلام عليكم، أرغب بطلب:\n• الصنف: ${currentProduct.name}\n• الكمية: ${currentQty}\n• السعر: ${total} ريال`;
  pmWhatsappBtn.href = `https://wa.me/${storeWhatsapp}?text=${encodeURIComponent(msg)}`;
}

function openProductModal(item) {
  if (!productModal) return;
  currentProduct = item;
  currentQty = 1;
  pmImage.src = item.image_url || "images/log.png";
  pmImage.alt = item.name;
  pmCategory.textContent = item.categories?.name || "منيو وينك امس";
  pmName.textContent = item.name;
  pmDesc.textContent = generateAutoDescription(item);
  pmPrice.textContent = `${Number(item.price)} ريال`;
  pmQty.textContent = "1";
  updateWhatsappHref();
  productModal.hidden = false;
}

if (closeProductModal) {
  closeProductModal.addEventListener("click", () => { productModal.hidden = true; });
}
if (productModal) {
  productModal.addEventListener("click", (e) => {
    if (e.target === productModal) productModal.hidden = true;
  });
}
if (pmQtyMinus) {
  pmQtyMinus.addEventListener("click", () => {
    if (currentQty > 1) {
      currentQty--;
      pmQty.textContent = String(currentQty);
      pmPrice.textContent = `${Number(currentProduct.price) * currentQty} ريال`;
      updateWhatsappHref();
    }
  });
}
if (pmQtyPlus) {
  pmQtyPlus.addEventListener("click", () => {
    currentQty++;
    pmQty.textContent = String(currentQty);
    pmPrice.textContent = `${Number(currentProduct.price) * currentQty} ريال`;
    updateWhatsappHref();
  });
}

// --- سلة الطلبات الجانبية والدفع عبر واتساب ---
const CART_KEY = "wenak_cart_v1";
const cartBtn = document.getElementById("cartBtn");
const cartBadge = document.getElementById("cartBadge");
const cartBackdrop = document.getElementById("cartBackdrop");
const cartDrawer = document.getElementById("cartDrawer");
const closeCartBtn = document.getElementById("closeCartBtn");
const cartItemsList = document.getElementById("cartItemsList");
const cartTotalEl = document.getElementById("cartTotal");
const cartCheckoutBtn = document.getElementById("cartCheckoutBtn");

let cart = [];
try {
  cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
} catch { cart = []; }

function saveCart() {
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
}

function openCartDrawer() {
  if (!cartDrawer || !cartBackdrop) return;
  cartBackdrop.hidden = false;
  cartDrawer.classList.add("open");
}

function closeCartDrawer() {
  if (!cartDrawer || !cartBackdrop) return;
  cartDrawer.classList.remove("open");
  cartBackdrop.hidden = true;
}

if (cartBtn) cartBtn.addEventListener("click", openCartDrawer);
if (closeCartBtn) closeCartBtn.addEventListener("click", closeCartDrawer);
if (cartBackdrop) cartBackdrop.addEventListener("click", closeCartDrawer);

function addToCart(item, qty = 1) {
  const existing = cart.find((c) => c.id === item.id);
  if (existing) existing.qty += qty;
  else cart.push({ id: item.id, name: item.name, price: Number(item.price), image_url: item.image_url || "", qty });
  saveCart();
  renderCart();
  showToast(`تمت إضافة ${item.name} للسلة ✓`);
  openCartDrawer();
}

window.updateCartQty = (id, delta) => {
  const idx = cart.findIndex((c) => c.id === id);
  if (idx < 0) return;
  cart[idx].qty += delta;
  if (cart[idx].qty <= 0) cart.splice(idx, 1);
  saveCart();
  renderCart();
};

function renderCart() {
  const totalCount = cart.reduce((s, c) => s + c.qty, 0);
  const totalPrice = cart.reduce((s, c) => s + c.price * c.qty, 0);

  if (cartBadge) {
    cartBadge.textContent = String(totalCount);
    cartBadge.hidden = totalCount === 0;
  }
  if (cartTotalEl) cartTotalEl.textContent = `${totalPrice} ريال`;

  if (!cartItemsList) return;
  if (!cart.length) {
    cartItemsList.innerHTML = `<div class="cart-empty">سلة الطلبات فارغة حالياً</div>`;
    if (cartCheckoutBtn) {
      cartCheckoutBtn.href = "#";
      cartCheckoutBtn.onclick = (e) => { e.preventDefault(); showToast("أضف أصنافاً للسلة أولاً"); };
    }
    return;
  }

  cartItemsList.innerHTML = cart
    .map((c) => `
      <div class="cart-item">
        <img src="${c.image_url || "images/log.png"}" alt="">
        <div class="cart-item-info">
          <strong>${c.name}</strong>
          <span>${c.price * c.qty} ريال</span>
        </div>
        <div class="cart-item-qty">
          <button type="button" onclick="updateCartQty(${c.id}, -1)">−</button>
          <span>${c.qty}</span>
          <button type="button" onclick="updateCartQty(${c.id}, 1)">+</button>
        </div>
      </div>
    `)
    .join("");

  if (cartCheckoutBtn) {
    cartCheckoutBtn.onclick = null;
    const lines = cart.map((c) => `• ${c.name} × ${c.qty} = ${c.price * c.qty} ريال`).join("\n");
    const msg = `السلام عليكم، أرغب بطلب:\n${lines}\n\nالإجمالي: ${totalPrice} ريال`;
    cartCheckoutBtn.href = `https://wa.me/${storeWhatsapp}?text=${encodeURIComponent(msg)}`;
  }
}

renderCart();
