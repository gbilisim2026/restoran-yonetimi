let csrfToken = "";
let user = null;
let categories = [];
let products = [];
let cart = [];

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, char => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" })[char]);
const money = (kuruş) => new Intl.NumberFormat("tr-TR", { style:"currency", currency:"TRY" }).format(kuruş / 100);
const localProductImages = {
  1:"/images/humus.svg",2:"/images/borek.svg",3:"/images/kofte.svg",4:"/images/tavuk.svg",
  5:"/images/pizza.svg",6:"/images/pizza.svg",7:"/images/sutlac.svg",8:"/images/sufle.svg",
  9:"/images/juice.svg",10:"/images/cay.svg"
};

async function api(url, options = {}) {
  const method = options.method || "GET";
  const headers = { "Content-Type":"application/json", ...(options.headers || {}) };
  if (!["GET","HEAD","OPTIONS"].includes(method)) headers["X-CSRF-Token"] = csrfToken;
  const response = await fetch(url, { ...options, method, headers, credentials:"same-origin" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Bir hata oluştu.");
  return data;
}

async function refreshCsrf() {
  const result = await api("/api/auth/csrf");
  csrfToken = result.csrfToken;
  return csrfToken;
}

function toast(message) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.add("show");
  setTimeout(() => element.classList.remove("show"), 2600);
}

function openModal(modal) { modal.classList.add("open"); $("#overlay").classList.add("open"); }
function closeModals() { document.querySelectorAll(".modal.open").forEach(modal => modal.classList.remove("open")); $("#cartDrawer").classList.remove("open"); $("#overlay").classList.remove("open"); }

async function loadInitial() {
  const csrf = await api("/api/auth/csrf");
  csrfToken = csrf.csrfToken;
  const [auth, categoriesResult, productsResult] = await Promise.all([
    api("/api/auth/me"),
    api("/api/categories"),
    api("/api/products")
  ]);
  user = auth.user;
  updateAccountButton();
  categories = categoriesResult;
  products = productsResult;
  loadCartForCurrentUser();
  renderCategories();
  renderProducts();
  renderCart();
  loadTables();
  const today = new Date();
  const dateInput = document.querySelector('input[name="reservation_date"]');
  dateInput.min = today.toISOString().slice(0,10);
}

function updateAccountButton() {
  $("#accountBtn").innerHTML = user
    ? `<i class="fa-regular fa-circle-user"></i><span>${escapeHtml(user.name.split(" ")[0])}</span>`
    : `<i class="fa-regular fa-user"></i><span>Giriş</span>`;
  const staffAccount = user && ["admin", "staff"].includes(user.role);
  $("#cartBtn").hidden = Boolean(staffAccount);
  $("#reservationBtn").hidden = Boolean(staffAccount);
  if (typeof filterAndRender === "function") filterAndRender();
}

function renderCategories() {
  $("#categoryTabs").innerHTML = `<button class="active" data-id="">Tümü</button>` +
    categories.map(category => `<button data-id="${category.id}">${escapeHtml(category.name)}</button>`).join("");
  $("#categoryTabs").addEventListener("click", async event => {
    if (!event.target.matches("button")) return;
    document.querySelectorAll("#categoryTabs button").forEach(button => button.classList.remove("active"));
    event.target.classList.add("active");
    const category = event.target.dataset.id;
    products = await api("/api/products" + (category ? `?category=${encodeURIComponent(category)}` : ""));
    filterAndRender();
  });
}

function renderProducts() {
  filterAndRender();
}

function filterAndRender() {
  const search = $("#searchInput").value.trim().toLowerCase();
  const filtered = products.filter(product => !search || product.name.toLowerCase().includes(search) || product.description.toLowerCase().includes(search));
  $("#productGrid").innerHTML = filtered.length ? filtered.map(product => `
    <article class="product-card">
      <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" onerror="this.onerror=null;this.src='/images/pizza.svg'">
      <div class="product-info"><h3>${escapeHtml(product.name)}</h3><p>${escapeHtml(product.description)}</p>
        <div class="product-bottom"><span class="price">${money(product.price)}</span>
          <button class="add-btn" data-id="${product.id}" title="${user && ["admin","staff"].includes(user.role) ? "Müşteri hesabı ile kullanılabilir" : "Sepete ekle"}" ${product.stock < 1 || (user && ["admin","staff"].includes(user.role)) ? "disabled" : ""}><i class="fa-solid fa-plus"></i></button>
        </div>
      </div>
    </article>`).join("") : `<p>Ürün bulunamadı.</p>`;
}

$("#searchInput").addEventListener("input", filterAndRender);

$("#productGrid").addEventListener("click", event => {
  const button = event.target.closest(".add-btn");
  if (!button) return;
  const product = products.find(item => item.id === Number(button.dataset.id));
  const existing = cart.find(item => item.product_id === product.id);
  if (existing) existing.quantity++;
  else cart.push({ product_id:product.id, name:product.name, price:product.price, image:localProductImages[product.id] || product.image || "/images/pizza.svg", quantity:1 });
  saveCart();
  toast(`${product.name} sepete eklendi`);
});

function getCartOwner() {
  return user ? `user:${user.id}` : "guest";
}

function loadCartForCurrentUser() {
  const storedOwner = sessionStorage.getItem("restaurantCartOwner");
  if (storedOwner !== getCartOwner()) {
    cart = [];
    sessionStorage.removeItem("restaurantCart");
    sessionStorage.setItem("restaurantCartOwner", getCartOwner());
  } else {
    cart = JSON.parse(sessionStorage.getItem("restaurantCart") || "[]");
  }
  cart = cart.map(item => {
    const product = products.find(entry => entry.id === Number(item.product_id));
    return {
      ...item,
      name: product?.name || item.name,
      price: product?.price || item.price,
      image: localProductImages[item.product_id] || product?.image || "/images/pizza.svg"
    };
  });
  renderCart();
}

function resetCartForCurrentUser() {
  cart = [];
  sessionStorage.removeItem("restaurantCart");
  sessionStorage.setItem("restaurantCartOwner", getCartOwner());
  renderCart();
}

function saveCart() {
  sessionStorage.setItem("restaurantCartOwner", getCartOwner());
  sessionStorage.setItem("restaurantCart", JSON.stringify(cart));
  renderCart();
}
function cartTotal() { return cart.reduce((sum, item) => sum + item.price * item.quantity, 0); }

function renderCart() {
  $("#cartCount").textContent = cart.reduce((sum, item) => sum + item.quantity, 0);
  $("#cartItems").innerHTML = cart.length ? cart.map(item => `
    <div class="cart-item"><img src="${escapeHtml(item.image || "/images/pizza.svg")}" alt="${escapeHtml(item.name)}" onerror="this.onerror=null;this.src='/images/pizza.svg'">
      <div><h4>${escapeHtml(item.name)}</h4><strong>${money(item.price)}</strong><div class="qty">
        <button data-action="decrease" data-id="${item.product_id}">−</button><span>${item.quantity}</span>
        <button data-action="increase" data-id="${item.product_id}">+</button></div></div>
      <button data-action="remove" data-id="${item.product_id}" style="border:0;background:none;color:#999;cursor:pointer">&times;</button>
    </div>`).join("") : `<p style="color:#777;text-align:center;padding:30px">Sepetiniz boş.</p>`;
  $("#cartFooter").innerHTML = cart.length ? `<div class="cart-total"><span>Toplam</span><strong>${money(cartTotal())}</strong></div><button id="checkoutBtn" class="primary-btn full-btn">Sipariş Ver</button>` : "";
}

$("#cartItems").addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  const id = Number(button.dataset.id);
  const item = cart.find(entry => entry.product_id === id);
  if (button.dataset.action === "increase") item.quantity++;
  if (button.dataset.action === "decrease") item.quantity--;
  if (button.dataset.action === "remove" || item.quantity < 1) cart = cart.filter(entry => entry.product_id !== id);
  saveCart();
});

async function loadTables() {
  const tables = await api("/api/tables");
  $("#tableSelect").innerHTML = tables.filter(table => table.active === 1 && table.status === "available").map(table => `<option value="${table.id}">${escapeHtml(table.name)} - ${table.capacity} kişi</option>`).join("");
  $("#reservationTables").innerHTML = tables.filter(table => table.active === 1).map(table => `<option value="${table.id}" ${table.capacity < 1 ? "disabled":""}>${escapeHtml(table.name)} - ${table.capacity} kişi</option>`).join("");
}

$("#cartBtn").addEventListener("click", () => { $("#cartDrawer").classList.add("open"); $("#overlay").classList.add("open"); });
$(".drawer-close").addEventListener("click", closeModals);
$("#overlay").addEventListener("click", closeModals);
document.querySelectorAll(".modal-close").forEach(button => button.addEventListener("click", closeModals));

$("#cartFooter").addEventListener("click", event => {
  if (!event.target.closest("#checkoutBtn")) return;
  if (!user) { closeModals(); showAuth(); return toast("Sipariş için giriş yapın."); }
  if (["admin","staff"].includes(user.role)) return toast("Sipariş işlemleri yalnızca müşteri hesaplarına açık.");
  const nameInput = document.querySelector('#checkoutForm input[name="customer_name"]');
  const phoneInput = document.querySelector('#checkoutForm input[name="customer_phone"]');
  nameInput.value = user.name || "";
  phoneInput.value = user.phone || "";
  $("#checkoutSummary").innerHTML = `<strong>Ara Toplam:</strong> ${money(cartTotal())}<br><strong>Toplam:</strong> ${money(cartTotal())}`;
  openModal($("#checkoutModal"));
});

$("#orderType").addEventListener("change", () => $("#tableField").classList.toggle("hidden", $("#orderType").value !== "dine_in"));

$("#checkoutForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.target);
  try {
    const result = await api("/api/orders", { method:"POST", body:JSON.stringify({
      customer_name:form.get("customer_name"), customer_phone:form.get("customer_phone"),
      order_type:form.get("order_type"), table_id:form.get("table_id"), payment_method:form.get("payment_method"),
      note:form.get("note"), items:cart.map(item => ({ product_id:item.product_id, quantity:item.quantity }))
    }) });
    resetCartForCurrentUser(); closeModals(); toast(`Sipariş #${result.id} oluşturuldu`);
  } catch (error) { toast(error.message); }
});

function showAuth() {
  renderAuth("login");
  openModal($("#authModal"));
}

function renderAuth(tab) {
  $("#authForms").innerHTML = `<div class="auth-tabs"><button data-tab="login" class="${tab==="login"?"active":""}">Giriş</button><button data-tab="register" class="${tab==="register"?"active":""}">Kayıt Ol</button></div>
    <form class="auth-form" id="${tab}Form">${tab==="register" ? `<label>Ad Soyad<input name="name" required></label><label>Telefon<input name="phone"></label>` : ""}
      <label>E-posta<input name="email" type="email" required></label><label>Şifre<input name="password" type="password" required></label>
      <button class="primary-btn full-btn" type="submit">${tab==="login"?"Giriş Yap":"Hesap Oluştur"}</button></form>`;
  document.querySelectorAll(".auth-tabs button").forEach(button => button.addEventListener("click", () => renderAuth(button.dataset.tab)));
  $(`#${tab}Form`).addEventListener("submit", async event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.target));
    const submitButton = event.target.querySelector("button[type='submit']");
    submitButton.disabled = true;
    submitButton.textContent = tab === "login" ? "Giriş yapılıyor..." : "Hesap oluşturuluyor...";
    try {
      const result = await api(`/api/auth/${tab}`, { method:"POST", body:JSON.stringify(data) });
      if (result.csrfToken) csrfToken = result.csrfToken;
      user = result.user;
      resetCartForCurrentUser();
      updateAccountButton();
      closeModals();
      toast(tab==="login"?"Giriş başarılı":"Hesabınız oluşturuldu");
    } catch (error) { toast(error.message); }
    finally {
      submitButton.disabled = false;
      submitButton.textContent = tab === "login" ? "Giriş Yap" : "Hesap Oluştur";
    }
  });
}

async function showAccount() {
  if (!user) return showAuth();
  try {
    const [orders, reservations] = await Promise.all([api("/api/orders"), api("/api/reservations")]);
    $("#authForms").innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><h3>Merhaba, ${escapeHtml(user.name)}</h3><button id="logoutBtn" class="primary-btn">Çıkış</button></div>
      ${user.role==="admin" || user.role==="staff" ? `<p><a href="/admin" class="primary-btn">Yönetim Paneli</a></p>` : ""}
      <h4>Siparişlerim</h4>${orders.length ? orders.map(order => `<div style="border-bottom:1px solid #eee;padding:10px 0"><b>#${order.id}</b> - ${escapeHtml(order.status)} - ${money(order.total)}</div>`).join("") : "<p>Henüz siparişiniz yok.</p>"}
      <h4>Rezervasyonlarım</h4>${reservations.length ? reservations.map(r => `<div style="border-bottom:1px solid #eee;padding:10px 0;display:flex;justify-content:space-between;gap:10px"><span>${escapeHtml(r.reservation_date)} ${escapeHtml(r.reservation_time)} - ${escapeHtml(r.table_name || "")}</span><b>${escapeHtml(r.status)}</b></div>`).join("") : "<p>Henüz rezervasyonunuz yok.</p>"}`;
    $("#logoutBtn").addEventListener("click", async () => {
      await api("/api/auth/logout", { method:"POST", body:"{}" });
      await refreshCsrf();
      user = null;
      resetCartForCurrentUser();
      updateAccountButton();
      closeModals();
      toast("Çıkış yapıldı");
    });
    openModal($("#authModal"));
  } catch (error) { toast(error.message); }
}

$("#accountBtn").addEventListener("click", showAccount);
$("#reservationBtn").addEventListener("click", () => {
  if (!user) { showAuth(); return toast("Rezervasyon için giriş yapın."); }
  if (["admin","staff"].includes(user.role)) return toast("Rezervasyon işlemleri yalnızca müşteri hesaplarına açık.");
  document.querySelector('#reservationForm input[name="name"]').value = user.name || "";
  document.querySelector('#reservationForm input[name="phone"]').value = user.phone || "";
  openModal($("#reservationModal"));
});

$("#reservationForm").addEventListener("submit", async event => {
  event.preventDefault();
  try {
    await api("/api/reservations", { method:"POST", body:JSON.stringify(Object.fromEntries(new FormData(event.target))) });
    event.target.reset(); closeModals(); toast("Rezervasyonunuz beklemeye alındı");
  } catch (error) { toast(error.message); }
});

loadInitial().catch(error => toast(error.message));
