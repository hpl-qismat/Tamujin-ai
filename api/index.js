"use strict";
const crypto = require("crypto");
const { MongoClient } = require("mongodb");

// ---------- Plans and connectors ----------
const PLANS = {
  1: { name: "Amazon + Shopify", priceId: "pri_01m8ed96mr71nm8k5yv8a0wdm5", platforms: ["amazon", "shopify"] },
  2: { name: "Walmart + Alibaba", priceId: "pri_01m8ed6d1yfwey22kvm70dvzp9", platforms: ["walmart", "alibaba"] },
  3: { name: "eBay + Etsy", priceId: "pri_01m8ed4v25d2vn8p72prsy7xbd", platforms: ["ebay", "etsy"] },
  4: { name: "Dropshipping", priceId: "pri_01m8ed350w6c67f9bssna0sz1g", platforms: ["amazon", "ebay", "walmart", "shopify"] },
  5: { name: "Super Pro", priceId: "pri_01m8ed1c2b4r6y31b0p7hbdt90", platforms: ["amazon", "ebay", "walmart", "etsy", "alibaba", "shopify"] }
};
const DEFS = {
  etsy: { name: "Etsy", kind: "oauth" },
  shopify: { name: "Shopify", kind: "oauth", needsShop: true },
  ebay: { name: "eBay", kind: "oauth" },
  amazon: { name: "Amazon", kind: "keys", fields: [["clientId", "Amazon Client ID"], ["secretId", "Amazon Secret ID"], ["refreshToken", "Amazon Refresh Token"]] },
  walmart: { name: "Walmart", kind: "keys", fields: [["clientId", "Walmart Client ID"], ["secretId", "Walmart Secret ID"]] },
  alibaba: { name: "Alibaba", kind: "soon" }
};
const ETSY_SCOPE = "listings_r listings_w transactions_r shops_r";
const SHOPIFY_SCOPE = "read_products,write_products,read_orders";
const EBAY_SCOPE = "https://api.ebay.com/oauth/api_scope/sell.inventory https://api.ebay.com/oauth/api_scope/sell.fulfillment";

const SYSTEM = "You are Tamu, an expert AI agent that helps sellers earn on Amazon, Walmart, Shopify, eBay, Etsy and Alibaba. " +
  "Give practical, specific help: product research, winning product ideas, listing titles, descriptions, keywords, pricing, dropshipping steps and questions for suppliers. " +
  "Follow each platform's policies. Never suggest copying other sellers, fake reviews or misleading claims. Never promise income. " +
  "You cannot post listings or accept orders yourself yet, so prepare drafts and ask the seller to approve. " +
  "Reply in the language the seller writes in. Keep answers short and clear for a phone screen.";

// ---------- Helpers ----------
let cachedDb = null;
function getDb() {
  if (!cachedDb) {
    cachedDb = new MongoClient(process.env.MONGODB_URI).connect().then(async (c) => {
      const d = c.db("tamujin");
      await d.collection("users").createIndex({ email: 1 }, { unique: true });
      return d;
    });
    cachedDb.catch(() => { cachedDb = null; });
  }
  return cachedDb;
}
const send = (res, code, obj) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(obj)); };
const redirect = (res, url) => { res.statusCode = 302; res.setHeader("Location", url); res.end(); };
const appUrl = () => (process.env.APP_URL || "").replace(/\/$/, "");
const callbackUrl = () => appUrl() + "/api/oauth/callback";
const qs = (o) => new URLSearchParams(o).toString().replace(/\+/g, "%20");

async function rawBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks).toString("utf8");
}
function hashPw(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + crypto.scryptSync(pw, salt, 64).toString("hex");
}
function checkPw(pw, stored) {
  const parts = String(stored).split(":");
  const a = Buffer.from(parts[1] || "", "hex");
  const b = crypto.scryptSync(pw, parts[0], 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const hmac = (data) => crypto.createHmac("sha256", process.env.SESSION_SECRET).update(data).digest("base64url");
function signToken(email) {
  const body = Buffer.from(JSON.stringify({ e: email, x: Date.now() + 30 * 86400000 })).toString("base64url");
  return body + "." + hmac(body);
}
function readToken(header) {
  const t = String(header || "").replace(/^Bearer /, "");
  const i = t.indexOf(".");
  if (i < 1) return null;
  const body = t.slice(0, i), sig = t.slice(i + 1), exp = hmac(body);
  if (sig.length !== exp.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(exp))) return null;
  try { const p = JSON.parse(Buffer.from(body, "base64url").toString()); return p.x > Date.now() ? p.e : null; } catch (e) { return null; }
}
function enc(obj) {
  const key = crypto.createHash("sha256").update(process.env.ENCRYPTION_KEY).digest();
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}
const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const publicUser = (u) => ({ name: u.name, email: u.email, plan: u.plan || null, paid: !!u.paid });
const planPlatforms = (u) => (u.paid && PLANS[u.plan] ? PLANS[u.plan].platforms : []);

async function askGemini(history, text, user) {
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const stores = Object.keys(user.connectors || {}).join(", ") || "none yet";
  const contents = history.slice(-20).map((m) => ({ role: m.role, parts: [{ text: m.text }] }));
  contents.push({ role: "user", parts: [{ text }] });
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM + " Seller plan: " + PLANS[user.plan].name + ". Connected stores: " + stores + "." }] },
      contents,
      generationConfig: { maxOutputTokens: 800, temperature: 0.7 }
    })
  });
  if (!r.ok) throw new Error("gemini " + r.status);
  const j = await r.json();
  const parts = j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts;
  return (parts && parts.map((p) => p.text || "").join("")) || "Sorry, I could not answer that. Please try again.";
}

function verifyPaddle(raw, header) {
  const p = {};
  String(header || "").split(";").forEach((s) => { const i = s.indexOf("="); if (i > 0) p[s.slice(0, i)] = s.slice(i + 1); });
  if (!p.ts || !p.h1 || !process.env.PADDLE_WEBHOOK_SECRET) return false;
  const h = crypto.createHmac("sha256", process.env.PADDLE_WEBHOOK_SECRET).update(p.ts + ":" + raw).digest("hex");
  return safeEq(h, p.h1) && Math.abs(Date.now() / 1000 - Number(p.ts)) < 300;
}

// ---------- OAuth ----------
async function oauthStart(db, user, body) {
  const id = String(body.provider || "");
  const def = DEFS[id];
  if (!def || def.kind !== "oauth" || planPlatforms(user).indexOf(id) < 0) return { code: 400, data: { error: "This store is not available on your plan." } };
  const state = crypto.randomBytes(24).toString("hex");
  const doc = { state, email: user.email, provider: id, exp: Date.now() + 600000 };
  let url;
  if (id === "etsy") {
    doc.verifier = crypto.randomBytes(32).toString("base64url");
    const challenge = crypto.createHash("sha256").update(doc.verifier).digest("base64url");
    url = "https://www.etsy.com/oauth/connect?" + qs({ response_type: "code", client_id: process.env.ETSY_KEYSTRING, redirect_uri: callbackUrl(), scope: ETSY_SCOPE, state, code_challenge: challenge, code_challenge_method: "S256" });
  } else if (id === "shopify") {
    const shop = String(body.shop || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) return { code: 400, data: { error: "Enter your shop address like mystore.myshopify.com" } };
    doc.shop = shop;
    url = "https://" + shop + "/admin/oauth/authorize?" + qs({ client_id: process.env.SHOPIFY_CLIENT_ID, scope: SHOPIFY_SCOPE, redirect_uri: callbackUrl(), state });
  } else {
    url = "https://auth.ebay.com/oauth2/authorize?" + qs({ client_id: process.env.EBAY_CLIENT_ID, response_type: "code", redirect_uri: process.env.EBAY_RU_NAME, scope: EBAY_SCOPE, state });
  }
  await db.collection("oauth_states").insertOne(doc);
  return { code: 200, data: { url } };
}

async function exchange(st, q) {
  const code = q.get("code");
  let r;
  if (st.provider === "etsy") {
    r = await fetch("https://api.etsy.com/v3/public/oauth/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", client_id: process.env.ETSY_KEYSTRING, redirect_uri: callbackUrl(), code, code_verifier: st.verifier })
    });
  } else if (st.provider === "shopify") {
    const msg = Array.from(q.entries()).filter((e) => e[0] !== "hmac").sort((a, b) => a[0].localeCompare(b[0])).map((e) => e[0] + "=" + e[1]).join("&");
    const h = crypto.createHmac("sha256", process.env.SHOPIFY_CLIENT_SECRET).update(msg).digest("hex");
    if (!safeEq(h, q.get("hmac") || "") || q.get("shop") !== st.shop) throw new Error("bad shopify signature");
    r = await fetch("https://" + st.shop + "/admin/oauth/access_token", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: process.env.SHOPIFY_CLIENT_ID, client_secret: process.env.SHOPIFY_CLIENT_SECRET, code })
    });
  } else {
    const basic = Buffer.from(process.env.EBAY_CLIENT_ID + ":" + process.env.EBAY_CLIENT_SECRET).toString("base64");
    r = await fetch("https://api.ebay.com/identity/v1/oauth2/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: "Basic " + basic },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: process.env.EBAY_RU_NAME })
    });
  }
  if (!r.ok) throw new Error("token " + r.status);
  const tokens = await r.json();
  if (st.shop) tokens.shop = st.shop;
  return tokens;
}

async function oauthCallback(db, q, res) {
  const st = await db.collection("oauth_states").findOneAndDelete({ state: q.get("state") || "" });
  if (!st || st.exp < Date.now() || !q.get("code")) return redirect(res, appUrl() + "/?error=connect_failed");
  try {
    const tokens = await exchange(st, q);
    await db.collection("users").updateOne({ email: st.email }, { $set: { ["connectors." + st.provider]: { connected: true, data: enc(tokens), at: new Date() } } });
    return redirect(res, appUrl() + "/?connected=" + st.provider);
  } catch (e) {
    return redirect(res, appUrl() + "/?error=connect_failed");
  }
}

// ---------- Main handler ----------
module.exports = async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const path = url.pathname.replace(/\/$/, "");
    const m = req.method;
    const raw = m === "POST" ? await rawBody(req) : "";
    let body = {};
    if (raw && path !== "/api/paddle-webhook") { try { body = JSON.parse(raw); } catch (e) { body = {}; } }
    const db = await getDb();
    const users = db.collection("users");

    // Paddle webhook (signature protected)
    if (path === "/api/paddle-webhook" && m === "POST") {
      if (!verifyPaddle(raw, req.headers["paddle-signature"])) return send(res, 401, { error: "bad signature" });
      const ev = JSON.parse(raw);
      const d = ev.data || {};
      const email = String((d.custom_data && d.custom_data.email) || "").toLowerCase();
      const item = (d.items || [])[0] || {};
      const priceId = (item.price && item.price.id) || item.price_id;
      const planId = Object.keys(PLANS).filter((k) => PLANS[k].priceId === priceId)[0];
      if (email && planId && ev.event_type === "transaction.completed") await users.updateOne({ email }, { $set: { paid: true, plan: Number(planId) } });
      if (email && ev.event_type === "subscription.canceled") await users.updateOne({ email }, { $set: { paid: false } });
      return send(res, 200, { ok: true });
    }

    // OAuth callback (browser redirect, identity comes from the saved state)
    if (path === "/api/oauth/callback" && m === "GET") return oauthCallback(db, url.searchParams, res);

    // Sign up and log in
    if (path === "/api/signup" && m === "POST") {
      const name = String(body.name || "").trim().slice(0, 60);
      const email = String(body.email || "").trim().toLowerCase();
      const pw = String(body.password || "");
      if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return send(res, 400, { error: "Enter a valid name and email." });
      if (pw.length < 8 || pw.length > 12 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return send(res, 400, { error: "Password must be 8 to 12 characters with at least 1 letter and 1 number." });
      const u = { email, name, hash: hashPw(pw), budget: Number(body.budget) || 0, plan: null, paid: false, connectors: {}, chat: [], createdAt: new Date() };
      try { await users.insertOne(u); } catch (e) { return send(res, e.code === 11000 ? 409 : 500, { error: e.code === 11000 ? "This email already has an account. Log in instead." : "Server error" }); }
      return send(res, 200, { token: signToken(email), user: publicUser(u) });
    }
    if (path === "/api/login" && m === "POST") {
      const email = String(body.email || "").trim().toLowerCase();
      const u = await users.findOne({ email });
      if (!u || !checkPw(String(body.password || ""), u.hash)) return send(res, 401, { error: "Email or password is not correct." });
      return send(res, 200, { token: signToken(email), user: publicUser(u) });
    }

    // Everything below needs a logged in user. Each request only touches that user's own record.
    const email = readToken(req.headers.authorization);
    const user = email ? await users.findOne({ email }) : null;
    if (!user) return send(res, 401, { error: "Please log in." });

    if (path === "/api/me" && m === "GET") return send(res, 200, { user: publicUser(user) });

    if (path === "/api/chat" && m === "GET") return send(res, 200, { messages: (user.chat || []).slice(-50) });
    if (path === "/api/chat" && m === "POST") {
      if (!user.paid || !PLANS[user.plan]) return send(res, 402, { error: "Please pay for a plan first, then you can chat with Tamu." });
      const text = String(body.message || "").trim().slice(0, 1000);
      if (!text) return send(res, 400, { error: "Write a message." });
      let reply;
      try { reply = await askGemini(user.chat || [], text, user); } catch (e) { return send(res, 502, { error: "Tamu is busy right now. Please try again." }); }
      await users.updateOne({ email }, { $push: { chat: { $each: [{ role: "user", text }, { role: "model", text: reply }], $slice: -40 } } });
      return send(res, 200, { reply });
    }

    if (path === "/api/connectors" && m === "GET") {
      if (!user.paid || !PLANS[user.plan]) return send(res, 200, { locked: true, message: "Please pay for your plan first to connect accounts." });
      const list = PLANS[user.plan].platforms.map((id) => Object.assign({ id, connected: !!(user.connectors && user.connectors[id] && user.connectors[id].connected) }, DEFS[id]));
      return send(res, 200, { locked: false, connectors: list });
    }
    if (path === "/api/connectors" && m === "POST") {
      const id = String(body.id || "");
      const def = DEFS[id];
      if (!def || planPlatforms(user).indexOf(id) < 0) return send(res, 403, { error: "This store is not available on your plan." });
      if (body.remove) { await users.updateOne({ email }, { $unset: { ["connectors." + id]: "" } }); return send(res, 200, { ok: true }); }
      if (def.kind !== "keys") return send(res, 400, { error: "Use the connect button for this store." });
      const values = {};
      for (const f of def.fields) {
        const v = String((body.values || {})[f[0]] || "").trim().slice(0, 500);
        if (!v) return send(res, 400, { error: "Please fill every field." });
        values[f[0]] = v;
      }
      await users.updateOne({ email }, { $set: { ["connectors." + id]: { connected: true, data: enc(values), at: new Date() } } });
      return send(res, 200, { ok: true });
    }
    if (path === "/api/oauth/start" && m === "POST") {
      const r = await oauthStart(db, user, body);
      return send(res, r.code, r.data);
    }

    return send(res, 404, { error: "Not found" });
  } catch (e) {
    return send(res, 500, { error: "Server error" });
  }
};
