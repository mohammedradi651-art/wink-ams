const ADMIN_PIN = "777964275";
const SESSION_KEY = "wenak_admin_unlocked";

const pinGate = document.getElementById("pinGate");
const dashboard = document.getElementById("dashboard");
const pinForm = document.getElementById("pinForm");
const pinInput = document.getElementById("pinInput");
const logoutBtn = document.getElementById("logoutBtn");
const toast = document.getElementById("toast");

const statCats = document.getElementById("statCats");
const statItems = document.getElementById("statItems");

const itemCategoryInput = document.getElementById("itemCategory");
const adminCategoryPills = document.getElementById("adminCategoryPills");
const adminItemsList = document.getElementById("adminItemsList");
const adminCategoriesList = document.getElementById("adminCategoriesList");
const adminItemSearch = document.getElementById("adminItemSearch");

const bulkMoveBar = document.getElementById("bulkMoveBar");
const bulkMoveCount = document.getElementById("bulkMoveCount");
const bulkMoveTargets = document.getElementById("bulkMoveTargets");

const addItemForm = document.getElementById("addItemForm");
const itemFormTitle = document.getElementById("itemFormTitle");
const itemSubmitBtn = document.getElementById("itemSubmitBtn");
const cancelItemEdit = document.getElementById("cancelItemEdit");
const itemImagePreview = document.getElementById("itemImagePreview");

const addCategoryForm = document.getElementById("addCategoryForm");
const catFormTitle = document.getElementById("catFormTitle");
const catSubmitBtn = document.getElementById("catSubmitBtn");
const cancelCatEdit = document.getElementById("cancelCatEdit");
const catImagePreview = document.getElementById("catImagePreview");
const whatsappSettingsForm = document.getElementById("whatsappSettingsForm");
const whatsappInput = document.getElementById("whatsappInput");

let cachedCategories = [];
let cachedItems = [];
let selectedCatId = null;
let selectedItemIds = new Set();
let editingItemId = null;
let editingItemImage = "";
let pendingItemImage = "";
let editingCatId = null;
let editingCatImage = "";
let pendingCatImage = "";
let toastTimer;

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2400);
}

function getHeaders(extra = {}) {
  const cfg = window.SUPABASE_CONFIG;
  return {
    apikey: cfg.anonKey,
    Authorization: `Bearer ${cfg.anonKey}`,
    ...extra
  };
}

function unlockDashboard() {
  sessionStorage.setItem(SESSION_KEY, "1");
  pinGate.hidden = true;
  dashboard.hidden = false;
  loadAllData();
}

if (sessionStorage.getItem(SESSION_KEY) === "1") {
  unlockDashboard();
} else {
  setTimeout(() => pinInput.focus(), 100);
}

pinInput.addEventListener("input", () => {
  if (pinInput.value.trim() === ADMIN_PIN) unlockDashboard();
});

pinForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (pinInput.value.trim() === ADMIN_PIN) unlockDashboard();
  else {
    showToast("الرمز السري غير صحيح");
    pinInput.select();
  }
});

logoutBtn.addEventListener("click", () => {
  sessionStorage.removeItem(SESSION_KEY);
  pinInput.value = "";
  dashboard.hidden = true;
  pinGate.hidden = false;
  setTimeout(() => pinInput.focus(), 100);
});

document.querySelectorAll(".nav-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".nav-tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".dash-panel").forEach((p) => (p.hidden = true));
    tab.classList.add("active");
    document.getElementById(tab.dataset.tab).hidden = false;
  });
});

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

function showPreview(box, src, label = "✓ تم اختيار الصورة بنجاح") {
  if (!src) {
    box.hidden = true;
    return;
  }
  box.querySelector("img").src = src;
  box.querySelector("span").textContent = label;
  box.hidden = false;
}

function bindImagePreview(fileInput, previewBox, onReady) {
  fileInput.addEventListener("change", async () => {
    if (fileInput.files && fileInput.files[0]) {
      try {
        const dataUrl = await fileToDataUrl(fileInput.files[0]);
        onReady(dataUrl);
        showPreview(previewBox, dataUrl, "✓ تم اختيار الصورة بنجاح");
        showToast("تم تجهيز الصورة بنجاح ✓");
      } catch {
        onReady("");
        showToast("تعذر قراءة الصورة، جرّب صورة أخرى");
      }
    }
  });
}

bindImagePreview(document.getElementById("itemImageFile"), itemImagePreview, (val) => { pendingItemImage = val; });
bindImagePreview(document.getElementById("catImageFile"), catImagePreview, (val) => { pendingCatImage = val; });

function sendWithProgress(url, method, bodyObj, progressWrap, fillEl, textEl, submitBtn) {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url, true);
    const headers = getHeaders({ "Content-Type": "application/json", Prefer: "return=representation" });
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));

    progressWrap.hidden = false;
    fillEl.style.width = "10%";
    textEl.textContent = "جاري الرفع... 10%";
    submitBtn.disabled = true;

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        const pct = Math.min(95, Math.max(15, Math.round((e.loaded / e.total) * 100)));
        fillEl.style.width = `${pct}%`;
        textEl.textContent = `جاري الرفع... ${pct}%`;
      }
    };

    xhr.onload = () => {
      submitBtn.disabled = false;
      if (xhr.status >= 200 && xhr.status < 300) {
        fillEl.style.width = "100%";
        textEl.textContent = "تم الرفع بنجاح ✓ 100%";
        setTimeout(() => { progressWrap.hidden = true; }, 900);
        try {
          resolve({ ok: true, data: JSON.parse(xhr.responseText || "[]") });
        } catch {
          resolve({ ok: true, data: [] });
        }
      } else {
        progressWrap.hidden = true;
        resolve({ ok: false, data: null });
      }
    };

    xhr.onerror = () => {
      submitBtn.disabled = false;
      progressWrap.hidden = true;
      resolve({ ok: false, data: null });
    };

    xhr.send(JSON.stringify(bodyObj));
  });
}

async function loadAllData() {
  const cfg = window.SUPABASE_CONFIG;
  const headers = getHeaders();
  try {
    // المرحلة 1: جلب النصوص والأسعار بسرعة فائقة (~5 KB) بدون الصور
    const [catFastRes, itemFastRes, setRes] = await Promise.all([
      fetch(`${cfg.url}/rest/v1/categories?select=id,name,sort_order&order=sort_order.asc,id.asc`, { headers }),
      fetch(`${cfg.url}/rest/v1/menu_items?select=id,name,price,category_id,sort_order,categories(name)&is_available=eq.true&order=sort_order.asc,id.asc`, { headers }),
      fetch(`${cfg.url}/rest/v1/store_settings?id=eq.1&select=whatsapp_number`, { headers })
    ]);

    if (catFastRes.ok) {
      const oldCatImgs = new Map(cachedCategories.map((c) => [c.id, c.image_url]));
      cachedCategories = (await catFastRes.json()).map((c) => ({ ...c, image_url: oldCatImgs.get(c.id) || "" }));
    }
    if (itemFastRes.ok) {
      const oldItemImgs = new Map(cachedItems.map((i) => [i.id, i.image_url]));
      cachedItems = (await itemFastRes.json()).map((i) => ({ ...i, image_url: oldItemImgs.get(i.id) || "" }));
    }
    if (setRes.ok) {
      const sRows = await setRes.json();
      if (sRows?.[0]?.whatsapp_number && whatsappInput) {
        whatsappInput.value = sRows[0].whatsapp_number;
      }
    }

    statCats.textContent = cachedCategories.length;
    statItems.textContent = cachedItems.length;
    renderDashboard();

    // المرحلة 2: جلب الصور للأقسام والأصناف الناقصة في الخلفية
    if (cachedCategories.some((c) => !c.image_url)) {
      const catImgRes = await fetch(`${cfg.url}/rest/v1/categories?select=id,image_url`, { headers });
      if (catImgRes.ok) {
        const map = new Map((await catImgRes.json()).map((c) => [c.id, c.image_url]));
        cachedCategories = cachedCategories.map((c) => ({ ...c, image_url: map.get(c.id) || c.image_url }));
        renderDashboard();
      }
    }

    const missingItems = cachedItems.filter((i) => !i.image_url);
    const orderedMissing = [
      ...missingItems.filter((i) => i.category_id === selectedCatId),
      ...missingItems.filter((i) => i.category_id !== selectedCatId)
    ];

    await Promise.all(orderedMissing.map(async (item) => {
      try {
        const r = await fetch(`${cfg.url}/rest/v1/menu_items?id=eq.${item.id}&select=image_url`, { headers });
        if (!r.ok) return;
        const rows = await r.json();
        if (rows?.[0]?.image_url) {
          item.image_url = rows[0].image_url;
          if (item.category_id === selectedCatId) renderItemsList();
        }
      } catch {}
    }));
  } catch {
    showToast("تعذر الاتصال بقاعدة البيانات");
  }
}

function renderDashboard() {
  if (cachedCategories.length && (!selectedCatId || !cachedCategories.some((c) => c.id === selectedCatId))) {
    selectedCatId = cachedCategories[0].id;
  }
  itemCategoryInput.value = selectedCatId ? String(selectedCatId) : "";

  adminCategoryPills.innerHTML = cachedCategories
    .map((c) => `<button type="button" class="cat-pill ${c.id === selectedCatId ? "active" : ""}" data-id="${c.id}">${c.name}</button>`)
    .join("");

  adminCategoryPills.querySelectorAll(".cat-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedCatId = Number(btn.dataset.id);
      selectedItemIds.clear();
      updateBulkBar();
      itemCategoryInput.value = String(selectedCatId);
      adminCategoryPills.querySelectorAll(".cat-pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      renderItemsList();
    });
  });

  adminCategoriesList.innerHTML = cachedCategories
    .map((c, idx) => `
      <div class="item-row">
        <div class="row-info">
          <img src="${c.image_url}" alt="">
          <div class="row-text"><strong>${c.name}</strong></div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn-move" onclick="moveCategory(${c.id}, -1)" ${idx === 0 ? "disabled" : ""}>▲</button>
          <button type="button" class="btn-move" onclick="moveCategory(${c.id}, 1)" ${idx === cachedCategories.length - 1 ? "disabled" : ""}>▼</button>
          <button type="button" class="btn-edit" onclick="editCategory(${c.id})">تعديل</button>
          <button type="button" class="btn-del" onclick="deleteCategory(${c.id})">حذف</button>
        </div>
      </div>
    `)
    .join("");

  renderItemsList();
}

function renderItemsList() {
  const q = adminItemSearch.value.trim().toLowerCase();
  const catItems = cachedItems.filter((i) => i.category_id === selectedCatId && (!q || i.name.toLowerCase().includes(q)));

  adminItemsList.innerHTML = catItems.length
    ? catItems
        .map((item, idx) => `
          <div class="item-row">
            <div class="row-info">
              <input type="checkbox" class="item-check" ${selectedItemIds.has(item.id) ? "checked" : ""} onchange="toggleSelectItem(${item.id}, this.checked)">
              <img src="${item.image_url}" alt="">
              <div class="row-text">
                <strong>${item.name}</strong>
                <span>${Number(item.price)} ريال</span>
              </div>
            </div>
            <div class="row-actions">
              <button type="button" class="btn-move" onclick="moveItem(${item.id}, -1)" ${idx === 0 ? "disabled" : ""}>▲</button>
              <button type="button" class="btn-move" onclick="moveItem(${item.id}, 1)" ${idx === catItems.length - 1 ? "disabled" : ""}>▼</button>
              <button type="button" class="btn-edit" onclick="editItem(${item.id})">تعديل</button>
              <button type="button" class="btn-del" onclick="deleteItem(${item.id})">حذف</button>
            </div>
          </div>
        `)
        .join("")
    : `<p style="text-align:center;color:rgba(255,255,255,.6);padding:20px 0;">لا توجد أصناف في هذا القسم</p>`;
}

adminItemSearch.addEventListener("input", renderItemsList);

function updateBulkBar() {
  const count = selectedItemIds.size;
  if (!count) {
    bulkMoveBar.hidden = true;
    return;
  }
  bulkMoveBar.hidden = false;
  bulkMoveCount.textContent = `نقل (${count}) إلى قسم:`;
  bulkMoveTargets.innerHTML = cachedCategories
    .filter((c) => c.id !== selectedCatId)
    .map((c) => `<button type="button" class="cat-pill" onclick="moveSelectedToCategory(${c.id})">${c.name}</button>`)
    .join("");
}

window.toggleSelectItem = (id, checked) => {
  if (checked) selectedItemIds.add(id);
  else selectedItemIds.delete(id);
  updateBulkBar();
};

window.moveSelectedToCategory = async (targetCatId) => {
  if (!selectedItemIds.size) return;
  const ids = Array.from(selectedItemIds).join(",");
  const cfg = window.SUPABASE_CONFIG;
  const res = await fetch(`${cfg.url}/rest/v1/menu_items?id=in.(${ids})`, {
    method: "PATCH",
    headers: getHeaders({ "Content-Type": "application/json", Prefer: "return=minimal" }),
    body: JSON.stringify({ category_id: targetCatId })
  });
  if (res.ok) {
    const movedCount = selectedItemIds.size;
    selectedItemIds.clear();
    updateBulkBar();
    showToast(`تم نقل ${movedCount} صنف بنجاح ✓`);
    await loadAllData();
  } else {
    showToast("تعذر نقل الأصناف");
  }
};

function resetItemForm() {
  addItemForm.reset();
  editingItemId = null;
  editingItemImage = "";
  pendingItemImage = "";
  itemFormTitle.textContent = "إضافة صنف جديد";
  itemSubmitBtn.textContent = "إضافة الصنف";
  cancelItemEdit.hidden = true;
  itemImagePreview.hidden = true;
}

function resetCatForm() {
  addCategoryForm.reset();
  editingCatId = null;
  editingCatImage = "";
  pendingCatImage = "";
  catFormTitle.textContent = "إضافة قسم جديد";
  catSubmitBtn.textContent = "إضافة القسم";
  cancelCatEdit.hidden = true;
  catImagePreview.hidden = true;
}

cancelItemEdit.addEventListener("click", resetItemForm);
cancelCatEdit.addEventListener("click", resetCatForm);

window.editItem = (id) => {
  const item = cachedItems.find((i) => i.id === id);
  if (!item) return;
  editingItemId = id;
  editingItemImage = item.image_url;
  selectedCatId = item.category_id;
  itemCategoryInput.value = String(item.category_id);
  adminCategoryPills.querySelectorAll(".cat-pill").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.id) === selectedCatId);
  });
  document.getElementById("itemName").value = item.name;
  document.getElementById("itemPrice").value = item.price;
  document.getElementById("itemImageFile").value = "";
  showPreview(itemImagePreview, item.image_url, "✓ الصورة الحالية جاهزة (أو اختر صورة جديدة)");
  itemFormTitle.textContent = `تعديل: ${item.name}`;
  itemSubmitBtn.textContent = "حفظ تعديل الصنف";
  cancelItemEdit.hidden = false;
  addItemForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
};

window.editCategory = (id) => {
  const cat = cachedCategories.find((c) => c.id === id);
  if (!cat) return;
  editingCatId = id;
  editingCatImage = cat.image_url;
  document.getElementById("catName").value = cat.name;
  document.getElementById("catImageFile").value = "";
  showPreview(catImagePreview, cat.image_url, "✓ الصورة الحالية جاهزة (أو اختر صورة جديدة)");
  catFormTitle.textContent = `تعديل: ${cat.name}`;
  catSubmitBtn.textContent = "حفظ تعديل القسم";
  cancelCatEdit.hidden = false;
  addCategoryForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
};

addItemForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const category_id = Number(itemCategoryInput.value);
  const name = document.getElementById("itemName").value.trim();
  const price = Number(document.getElementById("itemPrice").value);
  const itemFile = document.getElementById("itemImageFile");
  const progressWrap = document.getElementById("itemUploadProgress");
  const fillEl = document.getElementById("itemProgressFill");
  const textEl = document.getElementById("itemProgressText");

  if (!category_id || !name) return showToast("أكمل بيانات الصنف");
  let image_url = pendingItemImage || (editingItemId ? editingItemImage : "");
  if (!image_url && itemFile.files && itemFile.files[0]) {
    progressWrap.hidden = false;
    fillEl.style.width = "5%";
    textEl.textContent = "جاري تجهيز الصورة...";
    itemSubmitBtn.disabled = true;
    try {
      image_url = await fileToDataUrl(itemFile.files[0]);
    } catch {
      progressWrap.hidden = true;
      itemSubmitBtn.disabled = false;
      return showToast("تعذر قراءة الصورة، جرّب صورة أخرى");
    }
  }
  if (!image_url) return showToast("اختر صورة الصنف أولاً");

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
      if (isEdit) cachedItems = cachedItems.map((i) => (i.id === savedRow.id ? enriched : i));
      else cachedItems = [...cachedItems, enriched];
      statItems.textContent = cachedItems.length;
      renderItemsList();
    }
    resetItemForm();
    showToast(isEdit ? "تم تعديل الصنف بنجاح ✓" : "تمت إضافة الصنف بنجاح ✓");
    loadAllData();
  } else {
    showToast(isEdit ? "تعذر تعديل الصنف" : "تعذر إضافة الصنف");
  }
});

addCategoryForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("catName").value.trim();
  const catFile = document.getElementById("catImageFile");
  let image_url = pendingCatImage || (editingCatId ? editingCatImage : "");
  if (!image_url && catFile.files && catFile.files[0]) {
    try {
      image_url = await fileToDataUrl(catFile.files[0]);
    } catch {
      return showToast("تعذر قراءة الصورة، جرّب صورة أخرى");
    }
  }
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
    const savedCat = Array.isArray(res.data) ? res.data[0] : null;
    if (savedCat) {
      if (isEdit) cachedCategories = cachedCategories.map((c) => (c.id === savedCat.id ? savedCat : c));
      else cachedCategories = [...cachedCategories, savedCat];
      statCats.textContent = cachedCategories.length;
      renderDashboard();
    }
    resetCatForm();
    showToast(isEdit ? "تم تعديل القسم بنجاح ✓" : "تمت إضافة القسم بنجاح ✓");
    loadAllData();
  } else {
    showToast(isEdit ? "تعذر تعديل القسم" : "تعذر إضافة القسم");
  }
});

window.moveItem = async (id, direction) => {
  const catItems = cachedItems.filter((i) => i.category_id === selectedCatId);
  const idx = catItems.findIndex((i) => i.id === id);
  const targetIdx = idx + direction;
  if (idx < 0 || targetIdx < 0 || targetIdx >= catItems.length) return;

  const current = catItems[idx];
  const target = catItems[targetIdx];
  const cOrder = current.sort_order ?? idx + 1;
  const tOrder = target.sort_order ?? targetIdx + 1;

  const cfg = window.SUPABASE_CONFIG;
  const headers = getHeaders({ "Content-Type": "application/json", Prefer: "return=minimal" });
  const [r1, r2] = await Promise.all([
    fetch(`${cfg.url}/rest/v1/menu_items?id=eq.${current.id}`, { method: "PATCH", headers, body: JSON.stringify({ sort_order: cOrder === tOrder ? targetIdx + 1 : tOrder }) }),
    fetch(`${cfg.url}/rest/v1/menu_items?id=eq.${target.id}`, { method: "PATCH", headers, body: JSON.stringify({ sort_order: cOrder === tOrder ? idx + 1 : cOrder }) })
  ]);
  if (r1.ok && r2.ok) {
    showToast("تم تغيير ترتيب الصنف بنجاح ✓");
    await loadAllData();
  }
};

window.moveCategory = async (id, direction) => {
  const idx = cachedCategories.findIndex((c) => c.id === id);
  const targetIdx = idx + direction;
  if (idx < 0 || targetIdx < 0 || targetIdx >= cachedCategories.length) return;

  const current = cachedCategories[idx];
  const target = cachedCategories[targetIdx];
  const cOrder = current.sort_order ?? idx + 1;
  const tOrder = target.sort_order ?? targetIdx + 1;

  const cfg = window.SUPABASE_CONFIG;
  const headers = getHeaders({ "Content-Type": "application/json", Prefer: "return=minimal" });
  const [r1, r2] = await Promise.all([
    fetch(`${cfg.url}/rest/v1/categories?id=eq.${current.id}`, { method: "PATCH", headers, body: JSON.stringify({ sort_order: cOrder === tOrder ? targetIdx + 1 : tOrder }) }),
    fetch(`${cfg.url}/rest/v1/categories?id=eq.${target.id}`, { method: "PATCH", headers, body: JSON.stringify({ sort_order: cOrder === tOrder ? idx + 1 : cOrder }) })
  ]);
  if (r1.ok && r2.ok) {
    showToast("تم تغيير ترتيب القسم بنجاح ✓");
    await loadAllData();
  }
};

window.deleteItem = async (id) => {
  const cfg = window.SUPABASE_CONFIG;
  const res = await fetch(`${cfg.url}/rest/v1/menu_items?id=eq.${id}`, { method: "DELETE", headers: getHeaders() });
  if (res.ok) {
    cachedItems = cachedItems.filter((i) => i.id !== id);
    statItems.textContent = cachedItems.length;
    if (editingItemId === id) resetItemForm();
    renderItemsList();
    showToast("تم حذف الصنف بنجاح ✓");
  } else {
    showToast("تعذر حذف الصنف");
  }
};

window.deleteCategory = async (id) => {
  const cfg = window.SUPABASE_CONFIG;
  const res = await fetch(`${cfg.url}/rest/v1/categories?id=eq.${id}`, { method: "DELETE", headers: getHeaders() });
  if (res.ok) {
    cachedCategories = cachedCategories.filter((c) => c.id !== id);
    cachedItems = cachedItems.filter((i) => i.category_id !== id);
    statCats.textContent = cachedCategories.length;
    statItems.textContent = cachedItems.length;
    if (editingCatId === id) resetCatForm();
    renderDashboard();
    showToast("تم حذف القسم بنجاح ✓");
  } else {
    showToast("تعذر حذف القسم");
  }
};

if (whatsappSettingsForm) {
  whatsappSettingsForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const num = whatsappInput.value.replace(/\D/g, "");
    if (!num) return showToast("أدخل رقم واتساب صحيح");
    const cfg = window.SUPABASE_CONFIG;
    const res = await fetch(`${cfg.url}/rest/v1/store_settings?id=eq.1`, {
      method: "PATCH",
      headers: getHeaders({ "Content-Type": "application/json", Prefer: "return=minimal" }),
      body: JSON.stringify({ whatsapp_number: num })
    });
    if (res.ok) showToast("تم حفظ رقم الواتساب بنجاح ✓");
    else showToast("تأكد من تنفيذ جدول store_settings في Supabase");
  });
}
