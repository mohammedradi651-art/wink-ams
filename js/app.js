const categoriesContainer = document.getElementById("categories");
const catScrollHint = document.getElementById("catScrollHint");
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
const adminCategoryPills = document.getElementById("adminCategoryPills");
const bulkMoveBar = document.getElementById("bulkMoveBar");
const bulkMoveCount = document.getElementById("bulkMoveCount");
const bulkMoveTargets = document.getElementById("bulkMoveTargets");
let selectedAdminCatId = null;
let selectedItemIds = new Set();
const addItemForm = document.getElementById("addItemForm");
const addCategoryForm = document.getElementById("addCategoryForm");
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
    if (!pinModal.hidden) {
      pinModal.style.height = `${window.visualViewport.height}px`;
    } else {
      pinModal.style.height = "";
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
      <div class="food-info"><h3>${item.name}</h3><strong class="price">${Number(item.price)} <small>ريال</small></strong></div>
    `;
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

function openAdminPanel() {
  pinInput.blur();
  pinModal.hidden = true;
  pinModal.style.height = "";
  renderAdminData();
  adminModal.hidden = false;
}

// لوحة التحكم متاحة الآن عبر المسار المستقل /admin.html

closePinModal.addEventListener("click", () => {
  pinModal.hidden = true;
  pinModal.style.height = "";
});

pinModal.addEventListener("click", (e) => {
  if (e.target === pinModal) {
    pinModal.hidden = true;
    pinModal.style.height = "";
  }
});

closeAdminModal.addEventListener("click", () => {
  adminModal.hidden = true;
});

pinInput.addEventListener("input", () => {
  if (pinInput.value.trim() === ADMIN_PIN) {
    openAdminPanel();
  }
});

pinForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (pinInput.value.trim() === ADMIN_PIN) {
    openAdminPanel();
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

const itemImagePreview = document.getElementById("itemImagePreview");
const catImagePreview = document.getElementById("catImagePreview");
const itemSubmitBtn = document.getElementById("itemSubmitBtn");
const cancelItemEdit = document.getElementById("cancelItemEdit");
const catSubmitBtn = document.getElementById("catSubmitBtn");
const cancelCatEdit = document.getElementById("cancelCatEdit");

let editingItemId = null;
let editingItemCurrentImage = "";
let editingCatId = null;
let editingCatCurrentImage = "";

function showPreview(previewBox, src, label = "✓ تم اختيار الصورة بنجاح") {
  if (!src) {
    previewBox.hidden = true;
    return;
  }
  previewBox.querySelector("img").src = src;
  previewBox.querySelector("span").textContent = label;
  previewBox.hidden = false;
}

function bindImagePreview(fileInput, previewBox) {
  fileInput.addEventListener("change", async () => {
    if (fileInput.files && fileInput.files[0]) {
      const dataUrl = await fileToDataUrl(fileInput.files[0]);
      showPreview(previewBox, dataUrl, "✓ تم اختيار الصورة بنجاح");
      showToast("تم تجهيز الصورة بنجاح ✓");
    }
  });
}

bindImagePreview(document.getElementById("itemImageFile"), itemImagePreview);
bindImagePreview(document.getElementById("catImageFile"), catImagePreview);

function resetCatForm() {
  addCategoryForm.reset();
  editingCatId = null;
  editingCatCurrentImage = "";
  catSubmitBtn.textContent = "إضافة القسم";
  cancelCatEdit.hidden = true;
  catImagePreview.hidden = true;
}

function resetItemForm() {
  addItemForm.reset();
  editingItemId = null;
  editingItemCurrentImage = "";
  itemSubmitBtn.textContent = "إضافة الصنف";
  cancelItemEdit.hidden = true;
  itemImagePreview.hidden = true;
}

cancelCatEdit.addEventListener("click", resetCatForm);
cancelItemEdit.addEventListener("click", resetItemForm);

window.editCategory = (id) => {
  const cat = cachedCategories.find((c) => c.id === id);
  if (!cat) return;
  editingCatId = id;
  editingCatCurrentImage = cat.image_url;
  document.getElementById("catName").value = cat.name;
  document.getElementById("catImageFile").value = "";
  showPreview(catImagePreview, cat.image_url, "✓ الصورة الحالية جاهزة (أو اختر صورة جديدة)");
  catSubmitBtn.textContent = "حفظ تعديل القسم";
  cancelCatEdit.hidden = false;
  addCategoryForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
};

window.editItem = (id) => {
  const item = cachedItems.find((i) => i.id === id);
  if (!item) return;
  editingItemId = id;
  editingItemCurrentImage = item.image_url;
  selectedAdminCatId = item.category_id;
  itemCategorySelect.value = String(item.category_id);
  adminCategoryPills.querySelectorAll(".admin-cat-pill").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.catId) === selectedAdminCatId);
  });
  document.getElementById("itemName").value = item.name;
  document.getElementById("itemPrice").value = item.price;
  document.getElementById("itemImageFile").value = "";
  showPreview(itemImagePreview, item.image_url, "✓ الصورة الحالية جاهزة (أو اختر صورة جديدة)");
  itemSubmitBtn.textContent = "حفظ تعديل الصنف";
  cancelItemEdit.hidden = false;
  addItemForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
};

function sendWithProgress(url, method, bodyObj, progressWrap, fillEl, textEl, submitBtn) {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url, true);
    const headers = getSupabaseHeaders({ "Content-Type": "application/json", Prefer: "return=representation" });
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));

    if (progressWrap) progressWrap.hidden = false;
    if (fillEl) fillEl.style.width = "10%";
    if (textEl) textEl.textContent = "جاري الرفع... 10%";
    if (submitBtn) submitBtn.disabled = true;

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && fillEl && textEl) {
        const pct = Math.min(95, Math.max(15, Math.round((e.loaded / e.total) * 100)));
        fillEl.style.width = `${pct}%`;
        textEl.textContent = `جاري الرفع... ${pct}%`;
      }
    };

    xhr.onload = () => {
      if (submitBtn) submitBtn.disabled = false;
      if (xhr.status >= 200 && xhr.status < 300) {
        if (fillEl) fillEl.style.width = "100%";
        if (textEl) textEl.textContent = "تم الرفع بنجاح ✓ 100%";
        setTimeout(() => { if (progressWrap) progressWrap.hidden = true; }, 900);
        try {
          resolve({ ok: true, data: JSON.parse(xhr.responseText || "[]") });
        } catch {
          resolve({ ok: true, data: [] });
        }
      } else {
        if (progressWrap) progressWrap.hidden = true;
        resolve({ ok: false, data: null });
      }
    };

    xhr.onerror = () => {
      if (submitBtn) submitBtn.disabled = false;
      if (progressWrap) progressWrap.hidden = true;
      resolve({ ok: false, data: null });
    };

    xhr.send(JSON.stringify(bodyObj));
  });
}

addCategoryForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("catName").value.trim();
  const catFile = document.getElementById("catImageFile");
  let image_url = catFile.files && catFile.files[0] ? await fileToDataUrl(catFile.files[0]) : "";
  if (!image_url && editingCatId) image_url = editingCatCurrentImage;
  if (!name || !image_url) return showToast("أدخل اسم القسم وصورته");

  const cfg = window.SUPABASE_CONFIG;
  const isEdit = Boolean(editingCatId);
  const endpoint = isEdit ? `${cfg.url}/rest/v1/categories?id=eq.${editingCatId}` : `${cfg.url}/rest/v1/categories`;
  const payload = isEdit ? { name, image_url } : { name, image_url, sort_order: cachedCategories.length + 1 };

  const res = await sendWithProgress(
    endpoint,
    isEdit ? "PATCH" : "POST",
    payload,
    document.getElementById("catUploadProgress"),
    document.getElementById("catProgressFill"),
    document.getElementById("catProgressText"),
    catSubmitBtn
  );

  if (res.ok) {
    resetCatForm();
    showToast(isEdit ? "تم تعديل القسم بنجاح ✓" : "تمت إضافة القسم بنجاح ✓");
    await loadFromSupabase();
  } else {
    showToast(isEdit ? "تعذر تعديل القسم" : "تعذر إضافة القسم (تأكد من سياسات Supabase)");
  }
});

addItemForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const category_id = Number(itemCategorySelect.value);
  const name = document.getElementById("itemName").value.trim();
  const price = Number(document.getElementById("itemPrice").value);
  const itemFile = document.getElementById("itemImageFile");
  let image_url = itemFile.files && itemFile.files[0] ? await fileToDataUrl(itemFile.files[0]) : "";
  if (!image_url && editingItemId) image_url = editingItemCurrentImage;
  if (!category_id || !name || !image_url) return showToast("أكمل بيانات الصنف والصورة");

  const cfg = window.SUPABASE_CONFIG;
  const isEdit = Boolean(editingItemId);
  const endpoint = isEdit ? `${cfg.url}/rest/v1/menu_items?id=eq.${editingItemId}` : `${cfg.url}/rest/v1/menu_items`;
  const payload = isEdit
    ? { name, price, image_url, category_id }
    : { name, price, image_url, category_id, is_available: true, sort_order: cachedItems.length + 1 };

  const res = await sendWithProgress(
    endpoint,
    isEdit ? "PATCH" : "POST",
    payload,
    document.getElementById("itemUploadProgress"),
    document.getElementById("itemProgressFill"),
    document.getElementById("itemProgressText"),
    itemSubmitBtn
  );

  if (res.ok) {
    const savedRow = Array.isArray(res.data) ? res.data[0] : null;
    if (savedRow) {
      const catObj = cachedCategories.find((c) => c.id === category_id);
      const enriched = { ...savedRow, categories: { name: catObj?.name || "" } };
      if (isEdit) {
        cachedItems = cachedItems.map((i) => (i.id === savedRow.id ? enriched : i));
      } else {
        cachedItems = [...cachedItems, enriched];
      }
      renderMenuItems(cachedItems);
      filterMenu();
      renderAdminData();
      idbSet(CACHE_KEY, { categories: cachedCategories, items: cachedItems });
    }
    resetItemForm();
    showToast(isEdit ? "تم تعديل الصنف بنجاح ✓" : "تمت إضافة الصنف بنجاح ✓");
    loadFromSupabase();
  } else {
    showToast(isEdit ? "تعذر تعديل الصنف" : "تعذر إضافة الصنف (تأكد من سياسات Supabase)");
  }
});

window.moveCategory = async (id, direction) => {
  const idx = cachedCategories.findIndex((c) => c.id === id);
  const targetIdx = idx + direction;
  if (idx < 0 || targetIdx < 0 || targetIdx >= cachedCategories.length) return;

  const current = cachedCategories[idx];
  const target = cachedCategories[targetIdx];
  const currentOrder = current.sort_order ?? idx + 1;
  const targetOrder = target.sort_order ?? targetIdx + 1;
  const finalCurrentOrder = currentOrder === targetOrder ? targetIdx + 1 : targetOrder;
  const finalTargetOrder = currentOrder === targetOrder ? idx + 1 : currentOrder;

  const cfg = window.SUPABASE_CONFIG;
  const headers = getSupabaseHeaders({ "Content-Type": "application/json", Prefer: "return=minimal" });

  const [r1, r2] = await Promise.all([
    fetch(`${cfg.url}/rest/v1/categories?id=eq.${current.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ sort_order: finalCurrentOrder })
    }),
    fetch(`${cfg.url}/rest/v1/categories?id=eq.${target.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ sort_order: finalTargetOrder })
    })
  ]);

  if (r1.ok && r2.ok) {
    showToast("تم تغيير ترتيب القسم بنجاح ✓");
    await loadFromSupabase();
  } else {
    showToast("تعذر تغيير ترتيب القسم");
  }
};

window.deleteCategory = async (id) => {
  const cfg = window.SUPABASE_CONFIG;
  const res = await fetch(`${cfg.url}/rest/v1/categories?id=eq.${id}`, {
    method: "DELETE",
    headers: getSupabaseHeaders()
  });
  if (res.ok) {
    if (editingCatId === id) resetCatForm();
    showToast("تم حذف القسم بنجاح ✓");
    await loadFromSupabase();
  } else {
    showToast("تعذر حذف القسم");
  }
};

window.moveItem = async (id, direction) => {
  const catItems = cachedItems.filter((i) => i.category_id === selectedAdminCatId);
  const idx = catItems.findIndex((i) => i.id === id);
  const targetIdx = idx + direction;
  if (idx < 0 || targetIdx < 0 || targetIdx >= catItems.length) return;

  const current = catItems[idx];
  const target = catItems[targetIdx];
  const currentOrder = current.sort_order ?? idx + 1;
  const targetOrder = target.sort_order ?? targetIdx + 1;
  const finalCurrentOrder = currentOrder === targetOrder ? targetIdx + 1 : targetOrder;
  const finalTargetOrder = currentOrder === targetOrder ? idx + 1 : currentOrder;

  const cfg = window.SUPABASE_CONFIG;
  const headers = getSupabaseHeaders({ "Content-Type": "application/json", Prefer: "return=minimal" });

  const [r1, r2] = await Promise.all([
    fetch(`${cfg.url}/rest/v1/menu_items?id=eq.${current.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ sort_order: finalCurrentOrder })
    }),
    fetch(`${cfg.url}/rest/v1/menu_items?id=eq.${target.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ sort_order: finalTargetOrder })
    })
  ]);

  if (r1.ok && r2.ok) {
    showToast("تم تغيير ترتيب الصنف بنجاح ✓");
    await loadFromSupabase();
  } else {
    showToast("تعذر تغيير الترتيب");
  }
};

window.deleteItem = async (id) => {
  const cfg = window.SUPABASE_CONFIG;
  const res = await fetch(`${cfg.url}/rest/v1/menu_items?id=eq.${id}`, {
    method: "DELETE",
    headers: getSupabaseHeaders()
  });
  if (res.ok) {
    if (editingItemId === id) resetItemForm();
    showToast("تم حذف الصنف بنجاح ✓");
    await loadFromSupabase();
  } else {
    showToast("تعذر حذف الصنف");
  }
};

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
