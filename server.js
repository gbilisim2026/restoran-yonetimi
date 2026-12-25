require("dotenv").config();
const path = require("path");
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const db = require("./database");
const api = require("./routes/api");
const { csrfProtection } = require("./middleware");

const app = express();
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(session({
  secret: process.env.SESSION_SECRET || "yerel-gelistirme-gizli-anahtari-degistirin",
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 1000 * 60 * 60 * 8
  }
}));
app.use(csrfProtection);

app.use("/api", api);
app.use(express.static(path.join(__dirname, "public")));

app.get("/admin", (req, res) => res.sendFile(path.join(__dirname, "public", "admin.html")));
app.use((req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ error: err.message || "Beklenmeyen bir hata oluştu." });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`Sunucu http://localhost:${port} adresinde çalışıyor`));
