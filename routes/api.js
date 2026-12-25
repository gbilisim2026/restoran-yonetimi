const express = require("express");
const bcrypt = require("bcrypt");
const crypto = require("crypto");
const db = require("../database");
const { requireAuth, requireRole } = require("../middleware");

const router = express.Router();
const clean = (value) => String(value ?? "").trim();
const isDatePast = (date) => date < new Date().toISOString().slice(0, 10);

function reconcileTableStatus(tableId) {
  if (!tableId) return;
  const table = db.prepare("SELECT * FROM tables WHERE id=?").get(tableId);
  if (!table || table.status === "maintenance") return;
  const activeOrder = db.prepare(
    "SELECT id FROM orders WHERE table_id=? AND status NOT IN ('Teslim edildi','İptal edildi') LIMIT 1"
  ).get(tableId);
  const activeReservation = db.prepare(
    "SELECT id FROM reservations WHERE table_id=? AND status='Onaylandı' LIMIT 1"
  ).get(tableId);
  const status = activeOrder || activeReservation ? "occupied" : "available";
  db.prepare("UPDATE tables SET status=? WHERE id=?").run(status, tableId);
}

router.get("/auth/csrf", (req, res) => {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString("hex");
  res.json({ csrfToken: req.session.csrfToken });
});

router.get("/auth/me", (req, res) => {
  res.json({ user: req.session.user || null });
});

router.post("/auth/register", async (req, res, next) => {
  try {
    const name = clean(req.body.name);
    const email = clean(req.body.email).toLowerCase();
    const phone = clean(req.body.phone);
    const password = String(req.body.password || "");
    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 6) {
      return res.status(400).json({ error: "Geçerli ad, e-posta ve en az 6 karakterlik şifre girin." });
    }
    if (db.prepare("SELECT id FROM users WHERE email = ?").get(email)) {
      return res.status(409).json({ error: "Bu e-posta adresi zaten kayıtlı." });
    }
    const hash = await bcrypt.hash(password, 10);
    const result = db.prepare("INSERT INTO users (name,email,phone,password_hash,role) VALUES (?,?,?,?,?)")
      .run(name, email, phone, hash, "customer");
    const user = { id: result.lastInsertRowid, name, email, phone, role: "customer" };
    req.session.regenerate((sessionError) => {
      if (sessionError) return next(sessionError);
      req.session.user = user;
      req.session.csrfToken = crypto.randomBytes(32).toString("hex");
      res.status(201).json({ user, csrfToken: req.session.csrfToken });
    });
  } catch (error) { next(error); }
});

router.post("/auth/login", async (req, res, next) => {
  try {
    const email = clean(req.body.email).toLowerCase();
    const password = String(req.body.password || "");
    const account = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!account || !account.active || !(await bcrypt.compare(password, account.password_hash))) {
      return res.status(401).json({ error: "E-posta veya şifre hatalı." });
    }
    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.user = { id: account.id, name: account.name, email: account.email, phone: account.phone, role: account.role };
      req.session.csrfToken = crypto.randomBytes(32).toString("hex");
      res.json({ user: req.session.user, csrfToken: req.session.csrfToken });
    });
  } catch (error) { next(error); }
});

router.post("/auth/logout", requireAuth, (req, res, next) => {
  req.session.destroy((error) => error ? next(error) : res.json({ success: true }));
});

router.get("/categories", (req, res) => {
  res.json(db.prepare("SELECT * FROM categories WHERE active = 1 ORDER BY sort_order,name").all());
});

router.post("/categories", requireRole("admin"), (req, res) => {
  const name = clean(req.body.name);
  if (!name) return res.status(400).json({ error: "Kategori adı gerekli." });
  try {
    const result = db.prepare("INSERT INTO categories (name,sort_order) VALUES (?,?)")
      .run(name, Number(req.body.sort_order) || 0);
    res.status(201).json(db.prepare("SELECT * FROM categories WHERE id = ?").get(result.lastInsertRowid));
  } catch (error) {
    res.status(409).json({ error: "Bu kategori zaten mevcut." });
  }
});

router.put("/categories/:id", requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const name = clean(req.body.name);
  if (!name) return res.status(400).json({ error: "Kategori adı gerekli." });
  try {
    db.prepare("UPDATE categories SET name=?, sort_order=? WHERE id=?")
      .run(name, Number(req.body.sort_order) || 0, id);
    res.json(db.prepare("SELECT * FROM categories WHERE id=?").get(id));
  } catch (error) {
    res.status(409).json({ error: "Bu kategori zaten mevcut." });
  }
});

router.delete("/categories/:id", requireRole("admin"), (req, res) => {
  db.prepare("UPDATE products SET category_id=NULL WHERE category_id=?").run(req.params.id);
  db.prepare("DELETE FROM categories WHERE id=?").run(req.params.id);
  res.json({ success: true });
});

router.get("/products", (req, res) => {
  const categoryId = req.query.category ? Number(req.query.category) : null;
  const search = clean(req.query.search).toLowerCase();
  let sql = `SELECT p.*, c.name AS category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.active=1`;
  const params = [];
  if (categoryId) { sql += " AND p.category_id=?"; params.push(categoryId); }
  if (search) { sql += " AND (LOWER(p.name) LIKE ? OR LOWER(p.description) LIKE ?)"; params.push(`%${search}%`, `%${search}%`); }
  sql += " ORDER BY p.id DESC";
  res.json(db.prepare(sql).all(...params));
});

router.get("/products/admin", requireRole("admin"), (req, res) => {
  res.json(db.prepare("SELECT p.*, c.name AS category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id ORDER BY p.id DESC").all());
});

router.post("/products", requireRole("admin"), (req, res) => {
  const name = clean(req.body.name);
  const price = Number(req.body.price);
  if (!name || !Number.isInteger(price) || price < 0) return res.status(400).json({ error: "Ürün adı ve geçerli kuruş cinsinden fiyat gerekli." });
  const result = db.prepare("INSERT INTO products (category_id,name,description,price,image,stock,active) VALUES (?,?,?,?,?,?,?)")
    .run(req.body.category_id ? Number(req.body.category_id) : null, name, clean(req.body.description),
      price, clean(req.body.image), Math.max(0, Number(req.body.stock) || 0), req.body.active === false ? 0 : 1);
  res.status(201).json(db.prepare("SELECT * FROM products WHERE id=?").get(result.lastInsertRowid));
});

router.put("/products/:id", requireRole("admin"), (req, res) => {
  const id = Number(req.params.id);
  const current = db.prepare("SELECT * FROM products WHERE id=?").get(id);
  if (!current) return res.status(404).json({ error: "Ürün bulunamadı." });
  const name = clean(req.body.name) || current.name;
  const price = req.body.price === undefined ? current.price : Number(req.body.price);
  if (!Number.isInteger(price) || price < 0) return res.status(400).json({ error: "Geçersiz fiyat." });
  db.prepare("UPDATE products SET category_id=?,name=?,description=?,price=?,image=?,stock=?,active=? WHERE id=?")
    .run(req.body.category_id === undefined ? current.category_id : (req.body.category_id ? Number(req.body.category_id) : null),
      name, req.body.description === undefined ? current.description : clean(req.body.description),
      price, req.body.image === undefined ? current.image : clean(req.body.image),
      req.body.stock === undefined ? current.stock : Math.max(0, Number(req.body.stock) || 0),
      req.body.active === undefined ? current.active : (req.body.active ? 1 : 0), id);
  res.json(db.prepare("SELECT * FROM products WHERE id=?").get(id));
});

router.delete("/products/:id", requireRole("admin"), (req, res) => {
  db.prepare("UPDATE products SET active=0 WHERE id=?").run(req.params.id);
  res.json({ success: true });
});

router.post("/orders", requireRole("customer"), (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({ error: "Sepet boş olamaz." });
  const account = db.prepare("SELECT name,phone FROM users WHERE id=?").get(req.session.user.id);
  const customerName = clean(req.body.customer_name) || clean(account?.name);
  const customerPhone = clean(req.body.customer_phone) || clean(account?.phone);
  const orderType = req.body.order_type;
  if (!customerName || !customerPhone || !["dine_in", "pickup"].includes(orderType)) {
    return res.status(400).json({ error: "Müşteri bilgileri ve sipariş türü gerekli." });
  }
  let tableId = orderType === "dine_in" ? Number(req.body.table_id) : null;
  if (orderType === "dine_in") {
    const table = db.prepare("SELECT * FROM tables WHERE id=? AND active=1").get(tableId);
    if (!table || table.status !== "available") return res.status(400).json({ error: "Geçerli ve uygun bir masa seçin." });
  }

  const create = db.transaction(() => {
    let subtotal = 0;
    const normalized = [];
    for (const item of items) {
      const product = db.prepare("SELECT * FROM products WHERE id=? AND active=1").get(Number(item.product_id));
      const quantity = Math.max(1, Math.min(99, Number(item.quantity) || 1));
      if (!product || product.stock < quantity) throw Object.assign(new Error("Ürün stokta bulunmuyor veya stok yetersiz."), { status: 400 });
      subtotal += product.price * quantity;
      normalized.push({ product, quantity });
    }
    const result = db.prepare(`INSERT INTO orders (user_id,customer_name,customer_phone,order_type,table_id,payment_method,status,note,subtotal,total)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(req.session.user.id, customerName, customerPhone, orderType, tableId,
        req.body.payment_method === "restaurant" ? "restaurant" : "cash", "Yeni sipariş", clean(req.body.note), subtotal, subtotal);
    const itemInsert = db.prepare("INSERT INTO order_items (order_id,product_id,product_name,quantity,unit_price) VALUES (?,?,?,?,?)");
    const stockUpdate = db.prepare("UPDATE products SET stock=stock-? WHERE id=?");
    for (const { product, quantity } of normalized) {
      itemInsert.run(result.lastInsertRowid, product.id, product.name, quantity, product.price);
      stockUpdate.run(quantity, product.id);
    }
    if (tableId) db.prepare("UPDATE tables SET status='occupied' WHERE id=?").run(tableId);
    return result.lastInsertRowid;
  });
  try {
    const id = create();
    res.status(201).json({ id, message: "Siparişiniz oluşturuldu." });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

router.get("/orders", requireAuth, (req, res) => {
  const isStaff = ["admin", "staff"].includes(req.session.user.role);
  const sql = isStaff
    ? "SELECT * FROM orders ORDER BY created_at DESC"
    : "SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC";
  const orders = isStaff ? db.prepare(sql).all() : db.prepare(sql).all(req.session.user.id);
  res.json(orders.map(order => ({
    ...order,
    items: db.prepare("SELECT product_name,quantity,unit_price FROM order_items WHERE order_id=?").all(order.id)
  })));
});

router.get("/orders/:id", requireAuth, (req, res) => {
  const order = db.prepare("SELECT * FROM orders WHERE id=?").get(req.params.id);
  if (!order) return res.status(404).json({ error: "Sipariş bulunamadı." });
  if (!["admin", "staff"].includes(req.session.user.role) && order.user_id !== req.session.user.id) {
    return res.status(403).json({ error: "Bu siparişe erişim yetkiniz yok." });
  }
  order.items = db.prepare("SELECT product_name,quantity,unit_price FROM order_items WHERE order_id=?").all(order.id);
  res.json(order);
});

router.put("/orders/:id/status", requireRole("admin", "staff"), (req, res) => {
  const statuses = ["Yeni sipariş","Onaylandı","Hazırlanıyor","Hazır","Teslim edildi","İptal edildi"];
  const status = req.body.status;
  if (!statuses.includes(status)) return res.status(400).json({ error: "Geçersiz sipariş durumu." });
  const order = db.prepare("SELECT * FROM orders WHERE id=?").get(req.params.id);
  if (!order) return res.status(404).json({ error: "Sipariş bulunamadı." });
  db.prepare("UPDATE orders SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(status, order.id);
  if (order.table_id && ["Teslim edildi","İptal edildi"].includes(status)) {
    reconcileTableStatus(order.table_id);
  }
  res.json(db.prepare("SELECT * FROM orders WHERE id=?").get(order.id));
});

router.get("/tables", (req, res) => {
  const role = req.session.user?.role;
  const tables = ["admin", "staff"].includes(role)
    ? db.prepare("SELECT * FROM tables ORDER BY id").all()
    : db.prepare("SELECT * FROM tables WHERE active=1 ORDER BY id").all();
  res.json(tables);
});

router.post("/tables", requireRole("admin"), (req, res) => {
  const name = clean(req.body.name);
  const capacity = Number(req.body.capacity);
  if (!name || !Number.isInteger(capacity) || capacity < 1) return res.status(400).json({ error: "Masa adı ve kapasitesi gerekli." });
  try {
    const active = req.body.active === undefined || req.body.active ? 1 : 0;
    const result = db.prepare("INSERT INTO tables (name,capacity,status,active) VALUES (?,?,?,?)")
      .run(name, capacity, req.body.status || "available", active);
    res.status(201).json(db.prepare("SELECT * FROM tables WHERE id=?").get(result.lastInsertRowid));
  } catch (error) { res.status(409).json({ error: "Bu masa adı zaten mevcut." }); }
});

router.put("/tables/:id", requireRole("admin"), (req, res) => {
  const current = db.prepare("SELECT * FROM tables WHERE id=?").get(req.params.id);
  if (!current) return res.status(404).json({ error: "Masa bulunamadı." });
  const name = clean(req.body.name) || current.name;
  const capacity = req.body.capacity === undefined ? current.capacity : Number(req.body.capacity);
  const status = req.body.status || current.status;
  if (!Number.isInteger(capacity) || capacity < 1) return res.status(400).json({ error: "Geçersiz kapasite." });
  db.prepare("UPDATE tables SET name=?,capacity=?,status=?,active=? WHERE id=?")
    .run(name, capacity, status, req.body.active === undefined ? current.active : (req.body.active ? 1 : 0), current.id);
  res.json(db.prepare("SELECT * FROM tables WHERE id=?").get(current.id));
});

router.delete("/tables/:id", requireRole("admin"), (req, res) => {
  db.prepare("UPDATE tables SET active=0 WHERE id=?").run(req.params.id);
  res.json({ success: true });
});

router.post("/reservations", requireRole("customer"), (req, res) => {
  const account = db.prepare("SELECT name,phone FROM users WHERE id=?").get(req.session.user.id);
  const name = clean(req.body.name) || clean(account?.name);
  const phone = clean(req.body.phone) || clean(account?.phone);
  const date = clean(req.body.reservation_date);
  const time = clean(req.body.reservation_time);
  const guests = Number(req.body.guests);
  const tableId = Number(req.body.table_id);
  if (!name || !phone || !date || !time || !Number.isInteger(guests) || guests < 1 || !tableId) {
    return res.status(400).json({ error: "Tüm rezervasyon bilgilerini doldurun." });
  }
  if (isDatePast(date)) return res.status(400).json({ error: "Geçmiş tarih için rezervasyon yapılamaz." });
  const table = db.prepare("SELECT * FROM tables WHERE id=? AND active=1").get(tableId);
  if (!table) return res.status(404).json({ error: "Masa bulunamadı." });
  if (table.capacity < guests) return res.status(400).json({ error: "Kişi sayısı masa kapasitesini aşıyor." });
  const conflict = db.prepare(`SELECT id FROM reservations WHERE table_id=? AND reservation_date=? AND reservation_time=? AND status IN ('Beklemede','Onaylandı')`)
    .get(tableId, date, time);
  if (conflict) return res.status(409).json({ error: "Bu masa ve saat için zaten bir rezervasyon var." });
  const result = db.prepare(`INSERT INTO reservations (user_id,table_id,table_name,name,phone,reservation_date,reservation_time,guests,note,status)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(req.session.user.id, tableId, table.name, name, phone, date, time, guests, clean(req.body.note), "Beklemede");
  res.status(201).json(db.prepare("SELECT * FROM reservations WHERE id=?").get(result.lastInsertRowid));
});

router.get("/reservations", requireAuth, (req, res) => {
  const isStaff = ["admin", "staff"].includes(req.session.user.role);
  const reservations = isStaff
    ? db.prepare("SELECT r.*, COALESCE(r.table_name,t.name) AS table_name FROM reservations r LEFT JOIN tables t ON t.id=r.table_id ORDER BY reservation_date DESC,reservation_time DESC").all()
    : db.prepare("SELECT r.*, COALESCE(r.table_name,t.name) AS table_name FROM reservations r LEFT JOIN tables t ON t.id=r.table_id WHERE r.user_id=? ORDER BY reservation_date DESC,reservation_time DESC").all(req.session.user.id);
  res.json(reservations);
});

router.put("/reservations/:id/status", requireAuth, (req, res) => {
  const reservation = db.prepare("SELECT * FROM reservations WHERE id=?").get(req.params.id);
  if (!reservation) return res.status(404).json({ error: "Rezervasyon bulunamadı." });
  const isStaff = ["admin", "staff"].includes(req.session.user.role);
  if (!isStaff && reservation.user_id !== req.session.user.id) return res.status(403).json({ error: "Bu rezervasyona erişim yetkiniz yok." });
  const allowed = isStaff ? ["Beklemede","Onaylandı","Reddedildi","İptal edildi","Tamamlandı"] : ["İptal edildi"];
  if (!allowed.includes(req.body.status)) return res.status(400).json({ error: "Geçersiz rezervasyon durumu." });
  if (isStaff && req.body.status === "Onaylandı" && reservation.table_id) {
    const table = db.prepare("SELECT * FROM tables WHERE id=?").get(reservation.table_id);
    if (!table || table.active !== 1) return res.status(400).json({ error: "Bu masa aktif değil." });
    if (table.status === "maintenance") return res.status(400).json({ error: "Bakımda olan masa onaylanamaz." });
  }
  db.prepare("UPDATE reservations SET status=? WHERE id=?").run(req.body.status, reservation.id);
  reconcileTableStatus(reservation.table_id);
  res.json(db.prepare("SELECT * FROM reservations WHERE id=?").get(reservation.id));
});

router.get("/admin/dashboard", requireRole("admin"), (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = today.slice(0, 7) + "-01";
  const totalOrders = db.prepare("SELECT COUNT(*) count FROM orders").get().count;
  const todayOrders = db.prepare("SELECT COUNT(*) count FROM orders WHERE substr(created_at,1,10)=?").get(today).count;
  const todayRevenue = db.prepare("SELECT COALESCE(SUM(total),0) total FROM orders WHERE substr(created_at,1,10)=? AND status!='İptal edildi'").get(today).total;
  const monthRevenue = db.prepare("SELECT COALESCE(SUM(total),0) total FROM orders WHERE substr(created_at,1,10)>=? AND status!='İptal edildi'").get(monthStart).total;
  const customers = db.prepare("SELECT COUNT(*) count FROM users WHERE role='customer'").get().count;
  const pendingReservations = db.prepare("SELECT COUNT(*) count FROM reservations WHERE status='Beklemede'").get().count;
  const recentOrders = db.prepare("SELECT * FROM orders ORDER BY created_at DESC LIMIT 5").all();
  const recentReservations = db.prepare("SELECT r.*,COALESCE(r.table_name,t.name) table_name FROM reservations r LEFT JOIN tables t ON t.id=r.table_id ORDER BY r.created_at DESC LIMIT 5").all();
  const sales = db.prepare(`SELECT substr(created_at,1,10) date, COALESCE(SUM(total),0) total
    FROM orders WHERE status!='İptal edildi' AND substr(created_at,1,10)>=?
    GROUP BY substr(created_at,1,10) ORDER BY date DESC LIMIT 30`).all(monthStart);
  res.json({ totalOrders,todayOrders,todayRevenue,monthRevenue,customers,pendingReservations,recentOrders,recentReservations,sales });
});

router.get("/users", requireRole("admin"), (req, res) => {
  res.json(db.prepare("SELECT id,name,email,phone,role,active,created_at FROM users ORDER BY id DESC").all());
});

router.post("/users", requireRole("admin"), async (req, res, next) => {
  try {
    const name = clean(req.body.name), email = clean(req.body.email).toLowerCase(), role = req.body.role;
    const password = String(req.body.password || "");
    if (!name || !email || !["staff","admin","customer"].includes(role) || password.length < 6) {
      return res.status(400).json({ error: "Kullanıcı bilgileri ve en az 6 karakterlik şifre gerekli." });
    }
    const hash = await bcrypt.hash(password, 10);
    const result = db.prepare("INSERT INTO users (name,email,phone,password_hash,role) VALUES (?,?,?,?,?)")
      .run(name,email,clean(req.body.phone),hash,role);
    res.status(201).json(db.prepare("SELECT id,name,email,phone,role,active,created_at FROM users WHERE id=?").get(result.lastInsertRowid));
  } catch (error) { next(error); }
});

router.put("/users/:id", requireRole("admin"), (req, res) => {
  const user = db.prepare("SELECT * FROM users WHERE id=?").get(req.params.id);
  if (!user) return res.status(404).json({ error: "Kullanıcı bulunamadı." });
  const role = req.body.role && ["staff","admin","customer"].includes(req.body.role) ? req.body.role : user.role;
  const active = req.body.active === undefined ? user.active : (req.body.active ? 1 : 0);
  db.prepare("UPDATE users SET role=?,active=? WHERE id=?").run(role,active,user.id);
  res.json(db.prepare("SELECT id,name,email,phone,role,active,created_at FROM users WHERE id=?").get(user.id));
});

router.get("/settings", (req, res) => {
  res.json(db.prepare("SELECT * FROM restaurant_settings WHERE id=1").get());
});

router.put("/settings", requireRole("admin"), (req, res) => {
  db.prepare(`UPDATE restaurant_settings SET restaurant_name=?,phone=?,address=?,opening_hours=?,updated_at=CURRENT_TIMESTAMP WHERE id=1`)
    .run(clean(req.body.restaurant_name), clean(req.body.phone), clean(req.body.address), clean(req.body.opening_hours));
  res.json(db.prepare("SELECT * FROM restaurant_settings WHERE id=1").get());
});

module.exports = router;
