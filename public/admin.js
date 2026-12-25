let csrfToken="", user=null, chartLoaded=false;
const $=(s)=>document.querySelector(s);
const escapeHtml=(v)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"})[c]);
const money=(k)=>new Intl.NumberFormat("tr-TR",{style:"currency",currency:"TRY"}).format(k/100);
async function api(url,options={}){
  const method=options.method||"GET",headers={"Content-Type":"application/json",...(options.headers||{})};
  if(!["GET","HEAD","OPTIONS"].includes(method))headers["X-CSRF-Token"]=csrfToken;
  const r=await fetch(url,{...options,method,headers,credentials:"same-origin"});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(d.error||"Bir hata oluştu.");
  return d;
}
function toast(m){const e=$("#toast");e.textContent=m;e.classList.add("show");setTimeout(()=>e.classList.remove("show"),2600)}
function badge(status){let cls=status==="Onaylandı"||status==="Teslim edildi"||status==="Tamamlandı"?"success":status==="Reddedildi"||status==="İptal edildi"?"danger":"";return `<span class="badge ${cls}">${escapeHtml(status)}</span>`}
async function init(){
  csrfToken=(await api("/api/auth/csrf")).csrfToken;
  user=(await api("/api/auth/me")).user;
  if(!user||!["admin","staff"].includes(user.role)){location.href="/";return}
  $("#adminName").textContent=user.name;
  $("#adminRole").textContent=user.role==="admin"?"Yönetici":"Personel";
  if(user.role==="staff"){
    document.querySelectorAll("[data-page]").forEach(b=>{if(!["dashboard","orders","reservations"].includes(b.dataset.page)&&b.dataset.page) b.remove()});
  }
  loadPage(location.hash.slice(1)||"dashboard");
}
async function loadPage(page){
  document.querySelectorAll(".sidebar [data-page]").forEach(b=>b.classList.toggle("active",b.dataset.page===page));
  try{
    if(page==="dashboard")await dashboard();
    if(page==="orders")await ordersPage();
    if(page==="categories")await categoriesPage();
    if(page==="products")await productsPage();
    if(page==="reservations")await reservationsPage();
    if(page==="tables")await tablesPage();
    if(page==="users")await usersPage();
    if(page==="staff")await usersPage(true);
    if(page==="reports")await reportsPage();
    if(page==="settings")await settingsPage();
  }catch(e){toast(e.message)}
}
async function dashboard(){
  const d=await api("/api/admin/dashboard");
  $("#adminContent").innerHTML=`<div class="page-title"><h1>Dashboard</h1></div><div class="stats-grid">
    ${stat("Toplam Sipariş",d.totalOrders,"fa-receipt")}
    ${stat("Bugünkü Sipariş",d.todayOrders,"fa-calendar-day")}
    ${stat("Günlük Ciro",money(d.todayRevenue),"fa-wallet")}
    ${stat("Aylık Ciro",money(d.monthRevenue),"fa-chart-line")}</div>
    <div class="stats-grid" style="margin-top:16px">${stat("Toplam Müşteri",d.customers,"fa-users")}${stat("Bekleyen Rezervasyon",d.pendingReservations,"fa-clock")}</div>
    <div class="panel-grid"><div class="panel"><h3>Son Siparişler</h3><div class="table-wrap">${ordersTable(d.recentOrders)}</div></div>
    <div class="panel"><h3>Son Rezervasyonlar</h3><div class="table-wrap">${reservationTable(d.recentReservations)}</div></div></div>
    <div class="panel" style="margin-top:16px"><h3>Satış Grafiği</h3><canvas id="salesChart" class="chart"></canvas></div>`;
  loadChart(d.sales);
}
function stat(title,value,icon){return `<div class="stat-card"><div><span>${title}</span><strong>${value}</strong></div><i class="fa-solid ${icon}"></i></div>`}
function ordersTable(rows){return `<table class="data-table"><thead><tr><th>#</th><th>Müşteri</th><th>Tutar</th><th>Durum</th></tr></thead><tbody>${rows.map(o=>`<tr><td>${o.id}</td><td>${escapeHtml(o.customer_name)}</td><td>${money(o.total)}</td><td>${badge(o.status)}</td></tr>`).join("")}</tbody></table>`}
function reservationTable(rows){return `<table class="data-table"><thead><tr><th>Masa</th><th>Tarih</th><th>Durum</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${escapeHtml(r.table_name||"-")}</td><td>${escapeHtml(r.reservation_date)} ${escapeHtml(r.reservation_time)}</td><td>${badge(r.status)}</td></tr>`).join("")}</tbody></table>`}
async function loadChart(sales){
  if(!window.Chart){const s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/chart.js";await new Promise(r=>s.onload=r);document.head.appendChild(s)}
  await new Promise(r=>setTimeout(r,20));
  new Chart($("#salesChart"),{type:"line",data:{labels:sales.map(x=>x.date).reverse(),datasets:[{label:"Satış (₺)",data:sales.map(x=>x.total/100).reverse(),borderColor:"#e85d04",backgroundColor:"#e85d0420",fill:true,tension:.35}]},options:{responsive:true,maintainAspectRatio:false}});
}
async function ordersPage(){
  const rows=await api("/api/orders");
  $("#adminContent").innerHTML=`<div class="page-title"><h1>Siparişler</h1></div><div class="panel table-wrap"><table class="data-table"><thead><tr><th>#</th><th>Müşteri</th><th>Telefon</th><th>Tür</th><th>Tutar</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>${rows.map(o=>`<tr><td>${o.id}</td><td>${escapeHtml(o.customer_name)}</td><td>${escapeHtml(o.customer_phone)}</td><td>${o.order_type==="dine_in"?"Masada":"Gel-Al"}</td><td>${money(o.total)}</td><td>${badge(o.status)}</td><td><select class="order-status" data-id="${o.id}">${["Yeni sipariş","Onaylandı","Hazırlanıyor","Hazır","Teslim edildi","İptal edildi"].map(s=>`<option ${s===o.status?"selected":""}>${s}</option>`).join("")}</select></td></tr>`).join("")}</tbody></table></div>`;
  document.querySelectorAll(".order-status").forEach(s=>s.addEventListener("change",async()=>{try{await api(`/api/orders/${s.dataset.id}/status`,{method:"PUT",body:JSON.stringify({status:s.value})});toast("Sipariş durumu güncellendi");loadPage("orders")}catch(e){toast(e.message)}}));
}
async function reservationsPage(){
  const rows=await api("/api/reservations");
  $("#adminContent").innerHTML=`<div class="page-title"><h1>Rezervasyonlar</h1></div><div class="panel table-wrap"><table class="data-table"><thead><tr><th>#</th><th>Müşteri</th><th>Masa</th><th>Tarih/Saat</th><th>Kişi</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${r.id}</td><td>${escapeHtml(r.name)}<br><small>${escapeHtml(r.phone)}</small></td><td>${escapeHtml(r.table_name||"-")}</td><td>${r.reservation_date} ${r.reservation_time}</td><td>${r.guests}</td><td>${badge(r.status)}</td><td><select class="reservation-status" data-id="${r.id}">${["Beklemede","Onaylandı","Reddedildi","İptal edildi","Tamamlandı"].map(s=>`<option ${s===r.status?"selected":""}>${s}</option>`).join("")}</select></td></tr>`).join("")}</tbody></table></div>`;
  document.querySelectorAll(".reservation-status").forEach(s=>s.addEventListener("change",async()=>{try{await api(`/api/reservations/${s.dataset.id}/status`,{method:"PUT",body:JSON.stringify({status:s.value})});toast("Rezervasyon güncellendi");loadPage("reservations")}catch(e){toast(e.message)}}));
}
async function categoriesPage(){
  const rows=await api("/api/categories");
  $("#adminContent").innerHTML=`<div class="page-title"><h1>Kategoriler</h1><button class="primary-btn" id="addCategory"><i class="fa-solid fa-plus"></i> Yeni Kategori</button></div><div class="panel table-wrap"><table class="data-table"><thead><tr><th>#</th><th>Ad</th><th>Sıra</th><th>İşlem</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${r.id}</td><td>${escapeHtml(r.name)}</td><td>${r.sort_order}</td><td><button class="action-btn edit-category" data-id="${r.id}" data-name="${escapeHtml(r.name)}" data-order="${r.sort_order}">Düzenle</button><button class="action-btn danger delete-category" data-id="${r.id}">Sil</button></td></tr>`).join("")}</tbody></table></div>`;
  $("#addCategory").addEventListener("click",()=>categoryForm());
  document.querySelectorAll(".edit-category").forEach(b=>b.addEventListener("click",()=>categoryForm(b.dataset)));
  document.querySelectorAll(".delete-category").forEach(b=>b.addEventListener("click",async()=>{if(confirm("Kategori silinsin mi?")){await api(`/api/categories/${b.dataset.id}`,{method:"DELETE",body:"{}"});loadPage("categories")}}));
}
function categoryForm(data={}){openAdminModal(`<h3>${data.id?"Kategori Düzenle":"Yeni Kategori"}</h3><form id="categoryForm"><div class="form-grid"><label>Ad<input name="name" value="${escapeHtml(data.name||"")}" required></label><label>Sıra<input name="sort_order" type="number" value="${data.order||0}"></label></div><button class="primary-btn full-btn">Kaydet</button></form>`);$("#categoryForm").addEventListener("submit",async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target));try{await api(data.id?`/api/categories/${data.id}`:"/api/categories",{method:data.id?"PUT":"POST",body:JSON.stringify(d)});closeAdminModal();loadPage("categories")}catch(x){toast(x.message)}})}
async function productsPage(){
  const [rows,categories]=await Promise.all([api("/api/products/admin"),api("/api/categories")]);
  $("#adminContent").innerHTML=`<div class="page-title"><h1>Ürünler</h1><button class="primary-btn" id="addProduct"><i class="fa-solid fa-plus"></i> Yeni Ürün</button></div><div class="panel table-wrap"><table class="data-table"><thead><tr><th>Ürün</th><th>Kategori</th><th>Fiyat</th><th>Stok</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>${rows.map(p=>`<tr><td><b>${escapeHtml(p.name)}</b></td><td>${escapeHtml(p.category_name||"-")}</td><td>${money(p.price)}</td><td>${p.stock}</td><td>${p.active?"Aktif":"Pasif"}</td><td><button class="action-btn edit-product" data-id="${p.id}">Düzenle</button><button class="action-btn danger delete-product" data-id="${p.id}">Sil</button></td></tr>`).join("")}</tbody></table></div>`;
  $("#addProduct").addEventListener("click",()=>productForm(null,categories));
  document.querySelectorAll(".edit-product").forEach(b=>b.addEventListener("click",()=>productForm(rows.find(p=>p.id==b.dataset.id),categories)));
  document.querySelectorAll(".delete-product").forEach(b=>b.addEventListener("click",async()=>{if(confirm("Ürün pasife alınsın mı?")){await api(`/api/products/${b.dataset.id}`,{method:"DELETE",body:"{}"});loadPage("products")}}));
}
function productForm(p,categories){
  openAdminModal(`<h3>${p?"Ürün Düzenle":"Yeni Ürün"}</h3><form id="productForm"><div class="form-grid">
  <label>Ad<input name="name" value="${escapeHtml(p?.name||"")}" required></label><label>Kategori<select name="category_id">${categories.map(c=>`<option value="${c.id}" ${p?.category_id==c.id?"selected":""}>${escapeHtml(c.name)}</option>`).join("")}</select></label>
  <label>Fiyat (Kuruş)<input name="price" type="number" value="${p?.price||0}" required></label><label>Stok<input name="stock" type="number" value="${p?.stock||0}"></label>
  <label class="full">Fotoğraf URL<input name="image" value="${escapeHtml(p?.image||"")}"></label><label class="full">Açıklama<textarea name="description" rows="3">${escapeHtml(p?.description||"")}</textarea></label>
  <label>Aktif<select name="active"><option value="true" ${p?.active?"selected":""}>Aktif</option><option value="false" ${p&&!p.active?"selected":""}>Pasif</option></select></label></div><button class="primary-btn full-btn">Kaydet</button></form>`);
  $("#productForm").addEventListener("submit",async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target));d.category_id=d.category_id?Number(d.category_id):null;d.price=Number(d.price);d.stock=Number(d.stock);d.active=d.active==="true";try{await api(p?`/api/products/${p.id}`:"/api/products",{method:p?"PUT":"POST",body:JSON.stringify(d)});closeAdminModal();loadPage("products")}catch(x){toast(x.message)}})
}
async function tablesPage(){
  const rows=await api("/api/tables");
  $("#adminContent").innerHTML=`<div class="page-title"><h1>Masalar</h1><button class="primary-btn" id="addTable"><i class="fa-solid fa-plus"></i> Yeni Masa</button></div><div class="panel table-wrap"><table class="data-table"><thead><tr><th>Masa</th><th>Kapasite</th><th>Aktiflik</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>${rows.map(t=>`<tr><td>${escapeHtml(t.name)}</td><td>${t.capacity} kişi</td><td>${t.active?'<span class="badge success">Aktif</span>':'<span class="badge danger">Pasif</span>'}</td><td>${badge(t.status==="available"?"Müsait":t.status==="occupied"?"Dolu":"Bakımda")}</td><td><button class="action-btn edit-table" data-id="${t.id}">Düzenle</button>${t.active?`<button class="action-btn danger deactivate-table" data-id="${t.id}">Pasife Al</button>`:`<button class="action-btn activate-table" data-id="${t.id}">Aktife Al</button>`}</td></tr>`).join("")}</tbody></table></div>`;
  $("#addTable").addEventListener("click",()=>tableForm(null));
  document.querySelectorAll(".edit-table").forEach(b=>b.addEventListener("click",()=>tableForm(rows.find(t=>t.id==b.dataset.id))));
  document.querySelectorAll(".deactivate-table").forEach(b=>b.addEventListener("click",async()=>{if(confirm("Masa pasife alınsın mı?")){await api(`/api/tables/${b.dataset.id}`,{method:"PUT",body:JSON.stringify({active:false})});loadPage("tables")}}));
  document.querySelectorAll(".activate-table").forEach(b=>b.addEventListener("click",async()=>{await api(`/api/tables/${b.dataset.id}`,{method:"PUT",body:JSON.stringify({active:true,status:"available"})});toast("Masa aktif edildi");loadPage("tables")}));
}
function tableForm(t){
  openAdminModal(`<h3>${t?"Masa Düzenle":"Yeni Masa"}</h3><form id="tableForm" class="form-grid"><label>Masa Adı<input name="name" value="${escapeHtml(t?.name||"")}" required></label><label>Kapasite<input name="capacity" type="number" min="1" value="${t?.capacity||2}"></label><label>Durum<select name="status"><option value="available" ${t?.status==="available"?"selected":""}>Müsait</option><option value="occupied" ${t?.status==="occupied"?"selected":""}>Dolu</option><option value="maintenance" ${t?.status==="maintenance"?"selected":""}>Bakımda</option></select></label><label>Aktiflik<select name="active"><option value="true" ${t?.active!==0?"selected":""}>Aktif</option><option value="false" ${t?.active===0?"selected":""}>Pasif</option></select></label><button class="primary-btn full-btn">Kaydet</button></form>`);
  $("#tableForm").addEventListener("submit",async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target));d.capacity=Number(d.capacity);d.active=d.active==="true";try{await api(t?`/api/tables/${t.id}`:"/api/tables",{method:t?"PUT":"POST",body:JSON.stringify(d)});closeAdminModal();loadPage("tables")}catch(x){toast(x.message)}})
}
async function usersPage(staffOnly=false){
  const all=await api("/api/users");const rows=all.filter(u=>staffOnly?u.role==="staff"||u.role==="admin":u.role==="customer");
  $("#adminContent").innerHTML=`<div class="page-title"><h1>${staffOnly?"Personel":"Müşteriler"}</h1>${staffOnly?`<button class="primary-btn" id="addUser"><i class="fa-solid fa-plus"></i> Personel Ekle</button>`:""}</div><div class="panel table-wrap"><table class="data-table"><thead><tr><th>Ad</th><th>E-posta</th><th>Telefon</th><th>Rol</th><th>Durum</th></tr></thead><tbody>${rows.map(u=>`<tr><td>${escapeHtml(u.name)}</td><td>${escapeHtml(u.email)}</td><td>${escapeHtml(u.phone||"-")}</td><td>${u.role}</td><td>${u.active?"Aktif":"Pasif"}</td></tr>`).join("")}</tbody></table></div>`;
  if($("#addUser"))$("#addUser").addEventListener("click",()=>userForm());
}
function userForm(){
  openAdminModal(`<h3>Yeni Personel</h3><form id="userForm" class="form-grid"><label>Ad Soyad<input name="name" required></label><label>E-posta<input name="email" type="email" required></label><label>Telefon<input name="phone"></label><label>Şifre<input name="password" type="password" required></label><label>Rol<select name="role"><option value="staff">Personel</option><option value="admin">Yönetici</option></select></label><button class="primary-btn full-btn">Ekle</button></form>`);
  $("#userForm").addEventListener("submit",async e=>{e.preventDefault();try{await api("/api/users",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});closeAdminModal();loadPage("staff")}catch(x){toast(x.message)}})
}
async function reportsPage(){
  const d=await api("/api/admin/dashboard");
  $("#adminContent").innerHTML=`<div class="page-title"><h1>Raporlar</h1></div><div class="stats-grid">${stat("Günlük Ciro",money(d.todayRevenue),"fa-wallet")}${stat("Aylık Ciro",money(d.monthRevenue),"fa-chart-line")}</div><div class="panel" style="margin-top:16px"><h3>Son 30 Gün Satış</h3><canvas id="salesChart" class="chart"></canvas></div>`;
  loadChart(d.sales);
}
async function settingsPage(){
  const s=await api("/api/settings");
  $("#adminContent").innerHTML=`<div class="page-title"><h1>Ayarlar</h1></div><div class="panel"><form id="settingsForm" class="form-grid"><label>Restoran Adı<input name="restaurant_name" value="${escapeHtml(s.restaurant_name)}"></label><label>Telefon<input name="phone" value="${escapeHtml(s.phone)}"></label><label class="full">Adres<input name="address" value="${escapeHtml(s.address)}"></label><label>Çalışma Saatleri<input name="opening_hours" value="${escapeHtml(s.opening_hours)}"></label><button class="primary-btn full-btn">Kaydet</button></form></div>`;
  $("#settingsForm").addEventListener("submit",async e=>{e.preventDefault();try{await api("/api/settings",{method:"PUT",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});toast("Ayarlar kaydedildi")}catch(x){toast(x.message)}})
}
function openAdminModal(html){$("#adminModalBody").innerHTML=html;$("#adminModal").classList.add("open")}
function closeAdminModal(){ $("#adminModal").classList.remove("open")}
document.querySelectorAll(".modal-close").forEach(b=>b.addEventListener("click",closeAdminModal));
document.querySelectorAll(".sidebar [data-page]").forEach(b=>b.addEventListener("click",()=>{location.hash=b.dataset.page;loadPage(b.dataset.page);$("#sidebar").classList.remove("open")}));
$("#menuToggle").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
$("#adminLogout").addEventListener("click",async()=>{await api("/api/auth/logout",{method:"POST",body:"{}"});location.href="/"});
window.addEventListener("hashchange",()=>loadPage(location.hash.slice(1)));
init().catch(e=>{toast(e.message);setTimeout(()=>location.href="/",1200)});
