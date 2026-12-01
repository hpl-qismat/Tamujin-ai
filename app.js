(function () {
  "use strict";

  // Paste your Paddle client-side token here (starts with test_ or live_).
  var PADDLE_CLIENT_TOKEN = "live_b5391ef4d8484ec03a02697da82";

  var COLORS = ["#e8590c", "#f59f00", "#2f9e44", "#1c7ed6", "#9c36b5", "#e03131", "#0c8599", "#d6336c"];
  var PLANS = [
    { id: 1, name: "Amazon + Shopify", price: 100, label: "Monthly Plan", inv: false,
      platforms: ["Amazon", "Shopify"], paddle: "pri_01m8ed96mr71nm8k5yv8a0wdm5" },
    { id: 2, name: "Walmart + Alibaba", price: 50, label: "Monthly Plan", inv: false,
      platforms: ["Walmart", "Alibaba"], paddle: "pri_01m8ed6d1yfwey22kvm70dvzp9" },
    { id: 3, name: "eBay + Etsy", price: 40, label: "Monthly Plan", inv: false,
      platforms: ["eBay", "Etsy"], paddle: "pri_01m8ed4v25d2vn8p72prsy7xbd" },
    { id: 4, name: "Dropshipping", price: 120, label: "Drop Shipping Only", inv: false,
      platforms: ["Amazon", "eBay", "Walmart", "Shopify"], paddle: "pri_01m8ed350w6c67f9bssna0sz1g" },
    { id: 5, name: "Super Pro", price: 250, label: "All 6 Platforms", inv: true,
      platforms: ["Amazon", "eBay", "Walmart", "Etsy", "Alibaba", "Shopify"], paddle: "pri_01m8ed1c2b4r6y31b0p7hbdt90" }
  ];
  var CONNECTORS = ["Amazon Seller", "eBay Account", "Walmart Seller", "Etsy Account", "Alibaba Account", "Shopify Store"];
  var TABS = [
    { id: "home", label: "Home", icon: "M3 11l9-8 9 8M5 10v10h14V10" },
    { id: "inbox", label: "Inbox", icon: "M4 5h16v11H8l-4 4z" },
    { id: "dashboard", label: "Dashboard", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2" },
    { id: "notifications", label: "Notification", icon: "M6 17V11a6 6 0 1112 0v6l2 2H4zM10 21h4" },
    { id: "profile", label: "Profile", icon: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0" }
  ];

  var view = document.getElementById("view");
  var nav = document.getElementById("nav");
  var authBtn = document.getElementById("authBtn");
  var current = "home";
  var session = null;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function color(name) {
    var n = 0;
    for (var i = 0; i < name.length; i++) n += name.charCodeAt(i);
    return COLORS[n % COLORS.length];
  }
  function chip(name) {
    return '<span class="chip"><i class="dot" style="background:' + color(name) + '"></i>' + esc(name) + "</span>";
  }

  // Storage: every user has a separate record keyed by email, so data is never mixed.
  function read(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ }
  }
  function userKey(email) { return "tamujin:user:" + email.toLowerCase(); }
  function getUser() { return session ? read(userKey(session), null) : null; }
  function saveUser(u) { write(userKey(u.email), u); }

  function hash(text) {
    var data = new TextEncoder().encode(text);
    return crypto.subtle.digest("SHA-256", data).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    });
  }
  function validPassword(p) {
    return p.length >= 8 && p.length <= 12 && /[A-Za-z]/.test(p) && /[0-9]/.test(p);
  }

  function renderNav() {
    nav.innerHTML = TABS.map(function (t) {
      return '<button data-tab="' + t.id + '" class="' + (t.id === current ? "on" : "") + '"><svg viewBox="0 0 24 24"><path d="' + t.icon + '"/></svg>' + t.label + "</button>";
    }).join("");
    authBtn.textContent = session ? "Log out" : "Signup";
  }

  function go(tab) {
    current = tab;
    renderNav();
    window.scrollTo(0, 0);
    var fn = { home: home, inbox: inbox, dashboard: dashboard, notifications: notifications, profile: profile, signup: signup }[tab];
    fn();
  }

  function needLogin(title) {
    view.innerHTML = '<h1>' + title + '</h1><div class="card"><p>Please sign up or log in to use this page.</p><br><button class="btn full" id="goSignup">Signup / Login</button></div>';
    document.getElementById("goSignup").onclick = function () { go("signup"); };
  }

  // Paddle: opens the checkout page in a new tab for the chosen plan.
  function openCheckout(planId) {
    var plan = PLANS.filter(function (p) { return p.id === planId; })[0];
    if (!plan || !plan.paddle) return;
    window.open(window.location.pathname + "?buy=" + encodeURIComponent(plan.paddle), "_blank");
  }

  function markPaid(plan) {
    var u = getUser();
    if (!u) return;
    u.paid = true;
    u.plan = plan.id;
    saveUser(u);
  }

  function runCheckout(priceId) {
    var plan = PLANS.filter(function (p) { return p.paddle === priceId; })[0];
    if (!plan) {
      view.innerHTML = '<h1>Checkout</h1><div class="card"><p>This plan was not found.</p></div>';
      return;
    }
    view.innerHTML = '<h1>Checkout</h1><div class="card"><b>' + esc(plan.name) + '</b><div class="price">$' + plan.price + ' <small>/ month</small></div>' +
      '<p class="sub" id="payMsg">Opening payment window...</p><button class="btn full" id="payBack">Back to app</button></div>';
    document.getElementById("payBack").onclick = function () { window.location.href = window.location.pathname; };
    var msg = document.getElementById("payMsg");
    if (PADDLE_CLIENT_TOKEN.indexOf("YOUR_") === 0) {
      msg.textContent = "Payment is not set up yet. Add the Paddle client token in app.js.";
      return;
    }
    var s = document.createElement("script");
    s.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    s.onerror = function () { msg.textContent = "Could not load Paddle. Check your internet and try again."; };
    s.onload = function () {
      try {
        if (PADDLE_CLIENT_TOKEN.indexOf("test_") === 0) Paddle.Environment.set("sandbox");
        Paddle.Initialize({
          token: PADDLE_CLIENT_TOKEN,
          eventCallback: function (ev) {
            if (ev && ev.name === "checkout.completed") {
              markPaid(plan);
              msg.textContent = "Payment done. You can go back to the app.";
            }
          }
        });
        var opts = { items: [{ priceId: priceId, quantity: 1 }] };
        if (session) opts.customer = { email: session };
        Paddle.Checkout.open(opts);
      } catch (e) {
        msg.textContent = "Could not open checkout.";
      }
    };
    document.head.appendChild(s);
  }

  function home() {
    var html = "<h1>Create Your Store</h1><p class=\"sub\">Choose a plan, connect your store with your own API keys, and Tamu will help you sell.</p>";
    PLANS.forEach(function (p) {
      html += '<div class="card"><b>' + esc(p.name) + '</b><div class="price">$' + p.price + " <small>/ month</small></div>" +
        '<span class="tag ' + (p.inv ? "inv" : "") + '">' + esc(p.label) + "</span>" +
        '<div class="chips">' + p.platforms.map(chip).join("") + "</div>" +
        '<button class="btn gold full" data-plan="' + p.id + '">Buy with Paddle</button></div>';
    });
    view.innerHTML = html;
    view.querySelectorAll("[data-plan]").forEach(function (b) {
      b.onclick = function () {
        var id = Number(b.getAttribute("data-plan"));
        if (!session) { sessionStorage.setItem("tamujin:pendingPlan", String(id)); go("signup"); return; }
        var u = getUser(); u.plan = id; saveUser(u);
        openCheckout(id);
        go("profile");
      };
    });
  }

  var REPLIES = [
    "Hello! I am Tamu. Tell me your budget and what you like, and I will suggest product ideas.",
    "Idea: a printable weekly planner. Do you want me to prepare the listing text? Reply yes or no.",
    "Done. I prepared a title, description and keywords. You approve before anything is posted."
  ];
  function inbox() {
    if (!session) return needLogin("Inbox");
    var u = getUser();
    if (!u.paid) {
      view.innerHTML = '<h1>Inbox</h1><div class="card"><p>Please pay for a plan first, then you can chat with Tamu.</p><br><button class="btn gold full" id="goPlans">Choose Plan</button></div>';
      document.getElementById("goPlans").onclick = function () { go("home"); };
      return;
    }
    view.innerHTML = '<div class="card agent"><div class="avatar"><svg width="30" height="30" viewBox="0 0 24 24" fill="#f2c14e"><path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/></svg></div><div><b>Tamu - Your AI Agent</b><div class="on-dot">Online</div></div></div>' +
      '<div class="chat" id="chat"></div><div class="row"><input id="msg" placeholder="Write a message" maxlength="300"><button class="btn" id="send">Send</button></div>' +
      '<p class="note">Demo replies for now. Real AI and platform connections are added by the site owner later.</p>';
    var chat = document.getElementById("chat");
    function draw() {
      chat.innerHTML = u.chat.map(function (m) { return '<div class="msg ' + m.from + '">' + esc(m.text) + "</div>"; }).join("");
    }
    if (!u.chat.length) { u.chat.push({ from: "tamu", text: REPLIES[0] }); saveUser(u); }
    draw();
    function send() {
      var box = document.getElementById("msg");
      var text = box.value.trim();
      if (!text) return;
      u.chat.push({ from: "me", text: text });
      var n = u.chat.filter(function (m) { return m.from === "me"; }).length;
      u.chat.push({ from: "tamu", text: REPLIES[Math.min(n, REPLIES.length - 1)] });
      saveUser(u); box.value = ""; draw();
    }
    document.getElementById("send").onclick = send;
    document.getElementById("msg").onkeydown = function (e) { if (e.key === "Enter") send(); };
  }

  function dashboard() {
    if (!session) return needLogin("Dashboard");
    var rows = ["Etsy", "Amazon", "eBay"].map(function (n) {
      return "<div>" + esc(n) + " <b>$0</b></div><div class=\"bar\"><i style=\"width:0%\"></i></div>";
    }).join("");
    view.innerHTML = '<h1>Dashboard</h1><div class="stats">' +
      '<div class="stat"><b>$0</b><span>Today - 0 Orders</span></div>' +
      '<div class="stat"><b>$0</b><span>This Week - 0 Orders</span></div>' +
      '<div class="stat"><b>$0</b><span>This Month - 0 Orders</span></div></div>' +
      "<h2>Earnings By Platform</h2><div class=\"card\">" + rows + "</div>" +
      '<h2>Recent Orders</h2><div class="card"><div class="empty">No orders yet. Connect a platform in Profile to begin.</div></div>' +
      '<button class="btn gold full" id="wd">Withdraw To Payoneer</button>' +
      '<p class="note">Platform payouts go to your own Payoneer account that you add inside each platform.</p>';
    document.getElementById("wd").onclick = function () {
      alert("Your platform pays you directly to the Payoneer account you added there. Nothing is held here.");
    };
  }

  function notifications() {
    if (!session) return needLogin("Notification");
    view.innerHTML = '<h1>Notification</h1>' +
      '<div class="card notif"><i class="dot" style="background:var(--violet)"></i><div><b>Welcome to Tamujin.ai</b><br><small>Tamu is ready. Open Inbox to start. - just now</small></div></div>' +
      '<div class="empty">New orders and products from Tamu will appear here.</div>';
  }

  function profile() {
    if (!session) return needLogin("Profile");
    var u = getUser();
    var plan = PLANS.filter(function (p) { return p.id === u.plan; })[0];
    var html = '<h1>' + esc(u.name) + '</h1><p class="sub">Plan: ' + (plan ? esc(plan.name) + " ($" + plan.price + "/month)" : "No plan chosen yet") + "</p>" +
      '<h2>Connected Accounts</h2><div class="card">';
    if (!plan) {
      html += '<p>Choose a plan first to connect accounts.</p>';
    } else if (!u.paid) {
      html += '<p>Please pay for your plan first to connect accounts.</p>';
    } else {
      CONNECTORS.forEach(function (c, i) {
        var allowed = plan.platforms.some(function (p) { return c.indexOf(p) !== -1; });
        if (!allowed) return;
        var cred = u.connectors[c];
        var done = !!(cred && cred.key && cred.secret);
        html += '<div class="conn"><div>' + esc(c) + '<br><small class="' + (done ? "ok" : "no") + '">' + (done ? "Connected" : "Not Connected") + '</small></div><button class="btn ghost" data-c="' + i + '">' + (done ? "Change" : "Add New") + "</button></div>";
      });
    }
    html += '</div><p class="note">Never share passwords here.</p>';
    view.innerHTML = html;
    view.querySelectorAll("[data-c]").forEach(function (b) {
      b.onclick = function () {
        var name = CONNECTORS[Number(b.getAttribute("data-c"))];
        var key = prompt("API Key / Client ID for: " + name);
        if (!key || !key.trim()) return;
        var secret = prompt("API Secret / Client Secret for: " + name);
        if (!secret || !secret.trim()) return;
        u.connectors[name] = { key: key.trim().slice(0, 300), secret: secret.trim().slice(0, 300) };
        saveUser(u);
        profile();
      };
    });
  }

  function signup() {
    var mode = "signup";
    function draw() {
      var isSignup = mode === "signup";
      view.innerHTML = "<h1>" + (isSignup ? "Create account" : "Log in") + "</h1><p class=\"sub\">" + (isSignup ? "Choose a way to start." : "Welcome back.") + "</p>" +
        '<button class="btn ghost full" id="g">Continue With Google</button><br><br>' +
        '<button class="btn ghost full" id="a">Continue With Apple</button><div class="or">OR With Email</div>' +
        '<div class="card">' +
        (isSignup ? '<label for="n">Full Name</label><input id="n" maxlength="60" autocomplete="name">' : "") +
        '<label for="e">Email</label><input id="e" type="email" autocomplete="email">' +
        '<label for="p">Password (8 to 12 characters, 1 letter and 1 number)</label><div class="pw"><input id="p" type="password" maxlength="12" autocomplete="' + (isSignup ? "new-password" : "current-password") + '"><button type="button" id="eye" aria-label="Show or hide password">Show</button></div>' +
        (isSignup ? '<label for="b">Budget (USD)</label><input id="b" type="number" min="0" inputmode="numeric">' : "") +
        '<div class="err" id="err"></div><button class="btn full" id="go">' + (isSignup ? "Create account" : "Log in") + "</button></div>" +
        '<button class="btn ghost full" id="sw">' + (isSignup ? "I already have an account" : "Create a new account") + "</button>";
      var pw = document.getElementById("p"), eye = document.getElementById("eye"), err = document.getElementById("err");
      eye.onclick = function () { var show = pw.type === "password"; pw.type = show ? "text" : "password"; eye.textContent = show ? "Hide" : "Show"; };
      document.getElementById("sw").onclick = function () { mode = isSignup ? "login" : "signup"; draw(); };
      function soon() { alert("Google and Apple login need the site owner to set up official sign-in keys. Please use email for now."); }
      document.getElementById("g").onclick = soon;
      document.getElementById("a").onclick = soon;
      document.getElementById("go").onclick = function () {
        var email = document.getElementById("e").value.trim().toLowerCase();
        var pass = pw.value;
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { err.textContent = "Enter a valid email."; return; }
        if (!validPassword(pass)) { err.textContent = "Password must be 8 to 12 characters with at least 1 letter and 1 number."; return; }
        hash(pass).then(function (h) {
          var existing = read(userKey(email), null);
          if (isSignup) {
            var name = document.getElementById("n").value.trim();
            if (!name) { err.textContent = "Enter your full name."; return; }
            if (existing) { err.textContent = "This email already has an account. Log in instead."; return; }
            var pending = Number(sessionStorage.getItem("tamujin:pendingPlan")) || null;
            saveUser({ name: name, email: email, hash: h, budget: Number(document.getElementById("b").value) || 0, plan: pending, connectors: {}, chat: [] });
          } else if (!existing || existing.hash !== h) { err.textContent = "Email or password is not correct."; return; }
          session = email; write("tamujin:session", email);
          go(isSignup ? "profile" : "dashboard");
        });
      };
    }
    draw();
  }

  nav.onclick = function (e) {
    var b = e.target.closest("button[data-tab]");
    if (b) go(b.getAttribute("data-tab"));
  };
  authBtn.onclick = function () {
    if (session) { session = null; write("tamujin:session", null); go("home"); } else { go("signup"); }
  };

  session = read("tamujin:session", null);
  if (session && !read(userKey(session), null)) session = null;

  var buy = new URLSearchParams(window.location.search).get("buy");
  if (buy) {
    current = "home";
    renderNav();
    runCheckout(buy);
  } else {
    go("home");
  }
})();
