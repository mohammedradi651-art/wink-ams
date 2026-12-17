const categoriesContainer = document.getElementById("categories");
const foodGrid = document.getElementById("foodGrid");
const searchInput = document.getElementById("searchInput");
const emptyState = document.getElementById("emptyState");
const menuLoader = document.getElementById("menuLoader");
const toast = document.getElementById("toast");

const brandTitle = document.getElementById("brandTitle");
const pinModal = document.getElementById("pinModal");
const closePinModal = document.getElementById("closePinModal");
const pinForm = document.getElementById("pinForm");
const pinInput = document.getElementById("pinInput");

const adminModal = document.getElementById("adminModal");
const closeAdminModal = document.getElementById("closeAdminModal");
const itemCategorySelect = document.getElementById("itemCategory");
const addItemForm = document.getElementById("addItemForm");
const addCategoryForm = document.getElementById("addCategoryForm");
const adminItemsList = document.getElementById("adminItemsList");
const adminCategoriesList = document.getElementById("adminCategoriesList");

const ADMIN_PIN = "5588";
const CACHE_KEY = "wenak_menu_cache_v1";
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

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function renderCategories(categories) {
  categoriesContainer.innerHTML = "";
  if (!categories.length) return;
  categories.forEach((cat, index) => {
    const btn = document.createElement("button");
    btn.className = `category${index === 0 ? " active" : ""}`;
    btn.dataset.category = cat.name;
    btn.innerHTML = `<img src="${cat.image_url}" alt=""><span>${cat.name}</span>`;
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
    article.innerHTML = `
      <img class="food-image" src="${item.image_url}" alt="${item.name}">
      <div class="food-info"><h3>${item.name}</h3><strong class="price">${Number(item.price)} <small>ريال</small></strong></div>
    `;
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
    const [catRes, itemsRes] = await Promise.all([
      fetch(`${cfg.url}/rest/v1/categories?select=*&order=sort_order.asc,id.asc`, { headers }),
      fetch(`${cfg.url}/rest/v1/menu_items?select=*,categories(name)&is_available=eq.true&order=sort_order.asc,id.asc`, { headers })
    ]);

    if (!catRes.ok || !itemsRes.ok) throw new Error("Supabase fetch failed");

    [cachedCategories, cachedItems] = await Promise.all([catRes.json(), itemsRes.json()]);
    localStorage.setItem(CACHE_KEY, JSON.stringify({ categories: cachedCategories, items: cachedItems }));
    renderCategories(cachedCategories);
    renderMenuItems(cachedItems);
    renderAdminData();
    filterMenu();
    return true;
  } catch (err) {
    console.error(err);
    if (!cachedCategories.length) showToast("تعذر تحميل المنيو من قاعدة البيانات");
    return false;
  }
}

function renderAdminData() {
  itemCategorySelect.innerHTML = cachedCategories
    .map((c) => `<option value="${c.id}">${c.name}</option>`)
    .join("");

  adminCategoriesList.innerHTML = cachedCategories
    .map(
      (c) => `
      <div class="admin-row">
        <div class="admin-row-info"><img src="${c.image_url}" alt=""><span>${c.name}</span></div>
        <button type="button" class="admin-del" onclick="deleteCategory(${c.id})">حذف</button>
      </div>`
    )
    .join("");

  adminItemsList.innerHTML = cachedItems
    .map(
      (item) => `
      <div class="admin-row">
        <div class="admin-row-info"><img src="${item.image_url}" alt=""><span>${item.name} — ${Number(item.price)} ريال</span></div>
        <button type="button" class="admin-del" onclick="deleteItem(${item.id})">حذف</button>
      </div>`
    )
    .join("");
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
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

brandTitle.addEventListener("click", () => {
  pinInput.value = "";
  pinModal.hidden = false;
  setTimeout(() => pinInput.focus(), 50);
});

closePinModal.addEventListener("click", () => {
  pinModal.hidden = true;
});

closeAdminModal.addEventListener("click", () => {
  adminModal.hidden = true;
});

pinForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (pinInput.value.trim() === ADMIN_PIN) {
    pinModal.hidden = true;
    renderAdminData();
    adminModal.hidden = false;
  } else {
    showToast("الرمز السري غير صحيح");
    pinInput.select();
  }
});

document.querySelectorAll(".admin-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".admin-tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".admin-panel").forEach((p) => (p.hidden = true));
    tab.classList.add("active");
    document.getElementById(tab.dataset.tab).hidden = false;
  });
});

addCategoryForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("catName").value.trim();
  const image_url = await resolveImage(document.getElementById("catImageUrl"), document.getElementById("catImageFile"));
  if (!name || !image_url) return showToast("أدخل اسم القسم وصورته");

  const cfg = window.SUPABASE_CONFIG;
  const res = await fetch(`${cfg.url}/rest/v1/categories`, {
    method: "POST",
    headers: getSupabaseHeaders({ "Content-Type": "application/json", Prefer: "return=minimal" }),
    body: JSON.stringify({ name, image_url, sort_order: cachedCategories.length + 1 })
  });

  if (res.ok) {
    addCategoryForm.reset();
    showToast("تمت إضافة القسم بنجاح");
    await loadFromSupabase();
  } else {
    showToast("تعذر إضافة القسم (تأكد من سياسات Supabase)");
  }
});

addItemForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const category_id = Number(itemCategorySelect.value);
  const name = document.getElementById("itemName").value.trim();
  const price = Number(document.getElementById("itemPrice").value);
  const image_url = await resolveImage(document.getElementById("itemImageUrl"), document.getElementById("itemImageFile"));
  if (!category_id || !name || !image_url) return showToast("أكمل بيانات الصنف والصورة");

  const cfg = window.SUPABASE_CONFIG;
  const res = await fetch(`${cfg.url}/rest/v1/menu_items`, {
    method: "POST",
    headers: getSupabaseHeaders({ "Content-Type": "application/json", Prefer: "return=minimal" }),
    body: JSON.stringify({ name, price, image_url, category_id, is_available: true, sort_order: cachedItems.length + 1 })
  });

  if (res.ok) {
    addItemForm.reset();
    showToast("تمت إضافة الصنف بنجاح");
    await loadFromSupabase();
  } else {
    showToast("تعذر إضافة الصنف (تأكد من سياسات Supabase)");
  }
});

window.deleteCategory = async (id) => {
  const cfg = window.SUPABASE_CONFIG;
  const res = await fetch(`${cfg.url}/rest/v1/categories?id=eq.${id}`, {
    method: "DELETE",
    headers: getSupabaseHeaders()
  });
  if (res.ok) {
    showToast("تم حذف القسم");
    await loadFromSupabase();
  } else {
    showToast("تعذر حذف القسم");
  }
};

window.deleteItem = async (id) => {
  const cfg = window.SUPABASE_CONFIG;
  const res = await fetch(`${cfg.url}/rest/v1/menu_items?id=eq.${id}`, {
    method: "DELETE",
    headers: getSupabaseHeaders()
  });
  if (res.ok) {
    showToast("تم حذف الصنف");
    await loadFromSupabase();
  } else {
    showToast("تعذر حذف الصنف");
  }
};

function loadFromLocalCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.categories) && Array.isArray(parsed.items)) {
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

async function init() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  const hasCache = loadFromLocalCache();
  if (!hasCache) menuLoader.hidden = false;
  await loadFromSupabase();
  menuLoader.hidden = true;
}

init();
