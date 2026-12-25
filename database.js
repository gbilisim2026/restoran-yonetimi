const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");
const bcrypt = require("bcrypt");

const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, "restaurant.db"));
db.pragma("foreign_keys = ON");
db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('customer','staff','admin')),
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id INTEGER,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL CHECK(price >= 0),
    image TEXT NOT NULL DEFAULT '',
    stock INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(category_id) REFERENCES categories(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS tables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    capacity INTEGER NOT NULL CHECK(capacity > 0),
    status TEXT NOT NULL DEFAULT 'available' CHECK(status IN ('available','occupied','maintenance')),
    active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    order_type TEXT NOT NULL CHECK(order_type IN ('dine_in','pickup')),
    table_id INTEGER,
    payment_method TEXT NOT NULL DEFAULT 'cash',
    status TEXT NOT NULL DEFAULT 'Yeni sipariş' CHECK(status IN ('Yeni sipariş','Onaylandı','Hazırlanıyor','Hazır','Teslim edildi','İptal edildi')),
    note TEXT NOT NULL DEFAULT '',
    subtotal INTEGER NOT NULL CHECK(subtotal >= 0),
    total INTEGER NOT NULL CHECK(total >= 0),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY(table_id) REFERENCES tables(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id INTEGER,
    product_name TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity > 0),
    unit_price INTEGER NOT NULL CHECK(unit_price >= 0),
    FOREIGN KEY(order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY(product_id) REFERENCES products(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS reservations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    table_id INTEGER,
    table_name TEXT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    reservation_date TEXT NOT NULL,
    reservation_time TEXT NOT NULL,
    guests INTEGER NOT NULL CHECK(guests > 0),
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Beklemede' CHECK(status IN ('Beklemede','Onaylandı','Reddedildi','İptal edildi','Tamamlandı')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY(table_id) REFERENCES tables(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS restaurant_settings (
    id INTEGER PRIMARY KEY CHECK(id = 1),
    restaurant_name TEXT NOT NULL DEFAULT 'Lezzet Sofrası',
    phone TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    opening_hours TEXT NOT NULL DEFAULT '09:00 - 23:00',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
  CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
  CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
  CREATE INDEX IF NOT EXISTS idx_reservations_user ON reservations(user_id);
  CREATE INDEX IF NOT EXISTS idx_reservations_table_date_time ON reservations(table_id, reservation_date, reservation_time);
`);

const reservationColumns = db.prepare("PRAGMA table_info(reservations)").all();
if (!reservationColumns.some(column => column.name === "table_name")) {
  db.exec("ALTER TABLE reservations ADD COLUMN table_name TEXT");
}
db.exec(`UPDATE reservations
  SET table_name=(SELECT name FROM tables WHERE tables.id=reservations.table_id)
  WHERE table_name IS NULL OR table_name=''`);

const seeded = db.prepare("SELECT COUNT(*) AS count FROM users").get().count;
if (seeded === 0) {
  const seed = db.transaction(() => {
    const password = bcrypt.hashSync("admin123", 10);
    db.prepare("INSERT INTO users (name,email,phone,password_hash,role) VALUES (?,?,?,?,?)")
      .run("Sistem Yöneticisi", "admin@restoran.com", "0555 000 0000", password, "admin");

    db.prepare("INSERT INTO users (name,email,phone,password_hash,role) VALUES (?,?,?,?,?)")
      .run("Restoran Personeli", "personel@restoran.com", "0555 000 0001", bcrypt.hashSync("personel123", 10), "staff");

    db.prepare("INSERT INTO categories (name,sort_order) VALUES (?,?)").run("Başlangıçlar", 1);
    db.prepare("INSERT INTO categories (name,sort_order) VALUES (?,?)").run("Ana Yemekler", 2);
    db.prepare("INSERT INTO categories (name,sort_order) VALUES (?,?)").run("Pizza", 3);
    db.prepare("INSERT INTO categories (name,sort_order) VALUES (?,?)").run("Tatlılar", 4);
    db.prepare("INSERT INTO categories (name,sort_order) VALUES (?,?)").run("İçecekler", 5);

    const insertProduct = db.prepare("INSERT INTO products (category_id,name,description,price,image,stock) VALUES (?,?,?,?,?,?)");
    insertProduct.run(1, "Humus", "Tahin, zeytinyağı ve baharatlarla hazırlanan klasik humus.", 9500, "/images/humus.svg", 100);
    insertProduct.run(1, "Çıtır Sigara Böreği", "Peynirli, altın renginde çıtır börek.", 14500, "/images/borek.svg", 100);
    insertProduct.run(2, "Izgara Köfte", "Özel baharatlı köfte, pilav ve közlenmiş sebze.", 28500, "/images/kofte.svg", 50);
    insertProduct.run(2, "Mantarlı Tavuk", "Kremalı mantarlı sos eşliğinde tavuk.", 32000, "/images/tavuk.svg", 50);
    insertProduct.run(3, "Margherita Pizza", "Domates, mozzarella ve taze fesleğen.", 24500, "/images/pizza.svg", 40);
    insertProduct.run(3, "Karışık Pizza", "Sucuk, biber, mantar ve mozzarella.", 29500, "/images/pizza.svg", 40);
    insertProduct.run(4, "Fırın Sütlaç", "Vanilya ve tarçınla hazırlanan geleneksel tatlı.", 11000, "/images/sutlac.svg", 60);
    insertProduct.run(4, "Çikolatalı Sufle", "Sıcak çikolatalı, vanilyalı dondurma eşliğinde.", 16500, "/images/sufle.svg", 60);
    insertProduct.run(5, "Taze Portakal Suyu", "Günlük sıkılmış portakal.", 8500, "/images/juice.svg", 100);
    insertProduct.run(5, "Türk Çayı", "Demli klasik Türk çayı.", 4500, "/images/cay.svg", 200);

    for (let i = 1; i <= 12; i++) {
      db.prepare("INSERT INTO tables (name,capacity) VALUES (?,?)")
        .run(`Masa ${i}`, i <= 4 ? 2 : i <= 9 ? 4 : 6);
    }
    db.prepare("INSERT INTO restaurant_settings (id,restaurant_name,phone,address,opening_hours) VALUES (1,?,?,?,?)")
      .run("Lezzet Sofrası", "0212 555 44 33", "İstanbul, Türkiye", "09:00 - 23:00");
  });
  seed();
}

const localImages = [
  "/images/humus.svg",
  "/images/borek.svg",
  "/images/kofte.svg",
  "/images/tavuk.svg",
  "/images/pizza.svg",
  "/images/pizza.svg",
  "/images/sutlac.svg",
  "/images/sufle.svg",
  "/images/juice.svg",
  "/images/cay.svg"
];
const migrateImages = db.prepare("UPDATE products SET image=? WHERE id=?");
for (let i = 0; i < localImages.length; i++) {
  migrateImages.run(localImages[i], i + 1);
}

module.exports = db;
