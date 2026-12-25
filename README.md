# Lezzet Sofrası - Restoran Sipariş ve Rezervasyon Sistemi

Node.js, Express.js, SQLite ve Vanilla JavaScript ile geliştirilmiş çalışır restoran uygulaması.

## Kurulum

```bash
npm install
npm start
```

Uygulama varsayılan olarak `http://localhost:3000` adresinde çalışır.

İlk çalıştırmada `data/restaurant.db` otomatik oluşturulur ve örnek veriler eklenir.

## Örnek Hesaplar

| Rol | E-posta | Şifre |
|---|---|---|
| Yönetici | admin@restoran.com | admin123 |
| Personel | personel@restoran.com | personel123 |

Müşteri hesabını web arayüzündeki kayıt formundan oluşturabilirsiniz.

## Ortam Değişkenleri

`.env.example` dosyasını `.env` olarak kopyalayın. `SESSION_SECRET` değerini üretim ortamında güçlü rastgele bir değerle değiştirin.

## API

Tüm durum değiştiren istekler oturum ve `X-CSRF-Token` koruması kullanır. Önce `GET /api/auth/csrf` çağrısı yapın.

- `GET /api/auth/me` Oturum kullanıcısı
- `POST /api/auth/register` Müşteri kaydı
- `POST /api/auth/login` Giriş
- `POST /api/auth/logout` Çıkış
- `GET /api/categories`
- `POST /api/categories` Admin
- `PUT /api/categories/:id` Admin
- `DELETE /api/categories/:id` Admin
- `GET /api/products`
- `GET /api/products/admin` Admin
- `POST /api/products` Admin
- `PUT /api/products/:id` Admin
- `DELETE /api/products/:id` Admin
- `POST /api/orders` Girişli müşteri
- `GET /api/orders`
- `GET /api/orders/:id`
- `PUT /api/orders/:id/status` Admin/personel
- `GET /api/tables`
- `POST /api/tables` Admin
- `PUT /api/tables/:id` Admin
- `POST /api/reservations` Girişli müşteri
- `GET /api/reservations`
- `PUT /api/reservations/:id/status` Kullanıcı/admin/personel
- `GET /api/admin/dashboard` Admin
- `GET /api/users` Admin
- `POST /api/users` Admin
- `PUT /api/users/:id` Admin
- `GET /api/settings`
- `PUT /api/settings` Admin

## Özellikler

- Otomatik SQLite şema oluşturma ve seed verileri
- Müşteri kayıt/giriş oturumları ve bcrypt şifreleri
- Gerçek sepet ve transaction tabanlı sipariş oluşturma
- Sipariş ve rezervasyon durum yönetimi
- Masa kapasitesi ve aynı saat çakışma kontrolleri
- Admin/personel/müşteri rol yetkilendirmesi
- CSRF, session, HTTP header ve parametreli SQL güvenlik kontrolleri
- Responsive müşteri ve yönetim arayüzleri
