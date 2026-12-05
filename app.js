(function () {
  "use strict";

  // Public values only. No secrets belong in this file.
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
  var TABS = [
    { id: "inbox", label: "Inbox", icon: "M4 5h16v11H8l-4 4z" },
    { id: "home", label: "Home", icon: "M3 11l9-8 9 8M5 10v10h14V10" },
    { id: "dashboard", label: "Dashboard", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2" }
  ];

  var view = document.getElementById("view");
  var nav = document.getElementById("nav");
  var authBtn = document.getElementById("authBtn");
  var current = "home";
  var user = null;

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
  function planById(id) {
    return PLANS.filter(function (p) { return p.id === id; })[0];
  }

  // Token storage and API calls
  function getToken() { try { return localStorage.getItem("tamujin:token"); } catch (e) { return null; } }
  function setToken(t) {
    try { if (t) localStorage.setItem("tamujin:token", t); else localStorage.removeItem("tamujin:token"); } catch (e) { /* storage unavailable */ }
  }
  function api(method, path, body) {
    var headers = { "Content-Type": "application/json" };
    var t = getToken();
    if (t) headers.Authorization = "Bearer " + t;
    return fetch(path, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
      })
      .catch(function () { return { ok: false, status: 0, data: { error: "No connection. Please try again." } }; });
  }
  function loadUser() {
    if (!getToken()) { user = null; return Promise.resolve(); }
    return api("GET", "/api/me").then(function (r) {
      if (r.ok) { user = r.data.user; } else { user = null; if (r.status === 401) setToken(null); }
    });
  }

  function renderNav() {
    nav.innerHTML = TABS.map(function (t) {
      return '<button data-tab="' + t.id + '" class="' + (t.id === current ? "on" : "") + '"><svg viewBox="0 0 24 24"><path d="' + t.icon + '"/></svg>' + t.label + "</button>";
    }).join("");
    authBtn.textContent = user ? "Profile" : "Signup";
  }

  function go(tab) {
    current = tab;
    renderNav();
    window.scrollTo(0, 0);
    var fn = { home: home, inbox: inbox, dashboard: dashboard, profile: profile, signup: signup }[tab];
    fn();
  }

  function needLogin(title) {
    view.innerHTML = "<h1>" + title + '</h1><div class="card"><p>Please sign up or log in to use this page.</p><br><button class="btn full" id="goSignup">Signup / Login</button></div>';
    document.getElementById("goSignup").onclick = function () { go("signup"); };
  }

  // Paddle checkout opens in a new tab.
  function openCheckout(planId) {
    var plan = planById(planId);
    if (!plan || !plan.paddle) return;
    window.open(window.location.pathname + "?buy=" + encodeURIComponent(plan.paddle), "_blank");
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
    if (!user) { msg.textContent = "Please log in first, then choose your plan again."; return; }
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
              msg.textContent = "Payment received. Your plan activates in a few seconds. You can go back to the app.";
            }
          }
        });
        Paddle.Checkout.open({
          items: [{ priceId: priceId, quantity: 1 }],
          customer: { email: user.email },
          customData: { email: user.email }
        });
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
        if (!user) { sessionStorage.setItem("tamujin:pendingPlan", String(id)); go("signup"); return; }
        openCheckout(id);
        go("profile");
      };
    });
  }

  function inbox() {
    if (!user) return needLogin("Inbox");
    loadUser().then(function () {
      if (!user || !user.paid) {
        view.innerHTML = '<h1>Inbox</h1><div class="card"><p>Please pay for a plan first, then you can chat with Tamu.</p><br><button class="btn gold full" id="goPlans">Choose Plan</button></div>';
        document.getElementById("goPlans").onclick = function () { go("home"); };
        return;
      }
      view.innerHTML = '<div class="card agent"><div class="avatar"><svg width="30" height="30" viewBox="0 0 24 24" fill="#f2c14e"><path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/></svg></div><div><b>Tamu - Your AI Agent</b><div class="on-dot">Online</div></div></div>' +
        '<div class="chat" id="chat"></div><div class="row"><input id="msg" placeholder="Write a message" maxlength="1000"><button class="btn" id="send">Send</button></div>';
      var chat = document.getElementById("chat");
      var box = document.getElementById("msg");
      var sendBtn = document.getElementById("send");
      var busy = false;
      function add(from, text) {
        var d = document.createElement("div");
        d.className = "msg " + from;
        d.style.whiteSpace = "pre-wrap";
        d.textContent = text;
        chat.appendChild(d);
        window.scrollTo(0, document.body.scrollHeight);
        return d;
      }
      api("GET", "/api/chat").then(function (r) {
        var list = (r.ok && r.data.messages) || [];
        if (!list.length) add("tamu", "Hello! I am Tamu. Tell me your budget and what you like, and I will help you find products and prepare listings.");
        list.forEach(function (m) { add(m.role === "user" ? "me" : "tamu", m.text); });
      });
      function send() {
        var text = box.value.trim();
        if (!text || busy) return;
        busy = true; sendBtn.disabled = true; box.value = "";
        add("me", text);
        var wait = add("tamu", "Typing...");
        api("POST", "/api/chat", { message: text }).then(function (r) {
          wait.textContent = r.ok ? r.data.reply : (r.data.error || "Something went wrong. Please try again.");
          busy = false; sendBtn.disabled = false;
        });
      }
      sendBtn.onclick = send;
      box.onkeydown = function (e) { if (e.key === "Enter") send(); };
    });
  }

  function dashboard() {
    if (!user) return needLogin("Dashboard");
    var plan = planById(user.plan);
    var names = plan ? plan.platforms : ["Amazon", "eBay", "Etsy"];
    var rows = names.map(function (n) {
      return "<div>" + esc(n) + " <b>$0</b></div><div class=\"bar\"><i style=\"width:0%\"></i></div>";
    }).join("");
    view.innerHTML = '<h1>Dashboard</h1><div class="stats">' +
      '<div class="stat"><b>$0</b><span>Today - 0 Orders</span></div>' +
      '<div class="stat"><b>$0</b><span>This Week - 0 Orders</span></div>' +
      '<div class="stat"><b>$0</b><span>This Month - 0 Orders</span></div></div>' +
      "<h2>Earnings By Platform</h2><div class=\"card\">" + rows + "</div>" +
      '<h2>Recent Orders</h2><div class="card"><div class="empty">No orders yet. Connect a platform in Profile to begin.</div></div>' +
      '<p class="note">Platform payouts go to your own Payoneer account that you add inside each platform.</p>';
  }

  function profile() {
    if (!user) return needLogin("Profile");
    loadUser().then(function () {
      if (!user) return go("signup");
      var plan = planById(user.plan);
      view.innerHTML = "<h1>" + esc(user.name) + '</h1><p class="sub">Plan: ' + (plan && user.paid ? esc(plan.name) + " ($" + plan.price + "/month)" : "No active plan yet") + "</p>" +
        '<h2>Connected Accounts</h2><div class="card" id="conns"><p>Loading...</p></div>' +
        '<p class="note">Never share passwords here.</p><br><button class="btn ghost full" id="logout">Log out</button>';
      document.getElementById("logout").onclick = function () { setToken(null); user = null; go("home"); };
      var box = document.getElementById("conns");
      api("GET", "/api/connectors").then(function (r) {
        if (!r.ok) { box.innerHTML = "<p>" + esc(r.data.error || "Could not load accounts.") + "</p>"; return; }
        if (r.data.locked) { box.innerHTML = "<p>" + esc("Please pay for your plan first to connect accounts.") + "</p>"; return; }
        var list = r.data.connectors;
        box.innerHTML = list.map(function (c, i) {
          var action = "";
          if (c.kind === "soon") {
            action = '<small class="no">Coming soon</small>';
          } else {
            action = '<button class="btn ghost" data-c="' + i + '">' + (c.connected ? "Reconnect" : (c.kind === "oauth" ? "Connect" : "Add New")) + "</button>" +
              (c.connected ? ' <button class="btn ghost" data-r="' + i + '">Remove</button>' : "");
          }
          return '<div class="conn"><div>' + esc(c.name) + '<br><small class="' + (c.connected ? "ok" : "no") + '">' + (c.connected ? "Connected" : "Not Connected") + "</small></div><div>" + action + "</div></div>";
        }).join("");
        box.querySelectorAll("[data-c]").forEach(function (b) {
          b.onclick = function () { connect(list[Number(b.getAttribute("data-c"))]); };
        });
        box.querySelectorAll("[data-r]").forEach(function (b) {
          b.onclick = function () {
            var c = list[Number(b.getAttribute("data-r"))];
            if (!confirm("Remove " + c.name + " from your account?")) return;
            api("POST", "/api/connectors", { id: c.id, remove: true }).then(function () { profile(); });
          };
        });
      });
    });
  }

  function connect(c) {
    if (c.kind === "oauth") {
      var body = { provider: c.id };
      if (c.needsShop) {
        var shop = prompt("Your shop address (example: mystore.myshopify.com)");
        if (!shop || !shop.trim()) return;
        body.shop = shop.trim();
      }
      api("POST", "/api/oauth/start", body).then(function (r) {
        if (r.ok && r.data.url) { window.location.href = r.data.url; } else { alert(r.data.error || "Could not start the connection."); }
      });
      return;
    }
    var values = {};
    for (var i = 0; i < c.fields.length; i++) {
      var v = prompt(c.fields[i][1]);
      if (!v || !v.trim()) return;
      values[c.fields[i][0]] = v.trim();
    }
    api("POST", "/api/connectors", { id: c.id, values: values }).then(function (r) {
      if (!r.ok) alert(r.data.error || "Could not save.");
      profile();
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
      function soon() { alert("Google and Apple login are not available yet. Please use email for now."); }
      document.getElementById("g").onclick = soon;
      document.getElementById("a").onclick = soon;
      document.getElementById("go").onclick = function () {
        var email = document.getElementById("e").value.trim().toLowerCase();
        var pass = pw.value;
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { err.textContent = "Enter a valid email."; return; }
        if (pass.length < 8 || pass.length > 12 || !/[A-Za-z]/.test(pass) || !/[0-9]/.test(pass)) { err.textContent = "Password must be 8 to 12 characters with at least 1 letter and 1 number."; return; }
        var body = { email: email, password: pass };
        if (isSignup) {
          body.name = document.getElementById("n").value.trim();
          body.budget = Number(document.getElementById("b").value) || 0;
          if (!body.name) { err.textContent = "Enter your full name."; return; }
        }
        err.textContent = "Please wait...";
        api("POST", isSignup ? "/api/signup" : "/api/login", body).then(function (r) {
          if (!r.ok) { err.textContent = r.data.error || "Something went wrong."; return; }
          setToken(r.data.token);
          user = r.data.user;
          var pending = Number(sessionStorage.getItem("tamujin:pendingPlan")) || null;
          sessionStorage.removeItem("tamujin:pendingPlan");
          if (pending) { openCheckout(pending); }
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
  authBtn.onclick = function () { go(user ? "profile" : "signup"); };

  var params = new URLSearchParams(window.location.search);
  var buy = params.get("buy");
  var done = params.get("connected");
  var failed = params.get("error");

  loadUser().then(function () {
    if (buy) {
      current = "home";
      renderNav();
      runCheckout(buy);
      return;
    }
    if (done || failed) {
      window.history.replaceState({}, "", window.location.pathname);
      go("profile");
      alert(done ? "Your store is connected." : "The connection could not be completed. Please try again.");
      return;
    }
    go("home");
  });
})();
