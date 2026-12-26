/* Resolvo Já — app (PWA). Cliente e profissional no mesmo aplicativo.
   Fala direto com o Supabase; quem protege os dados são as regras do banco (RLS). */
(function () {
  "use strict";
  var CFG = window.RJ_APP || {};
  var app = document.getElementById("app");
  var TERMS_VERSION = "2026-10-v2";
  var sb = null, user = null, profile = null, pro = null, proReady = false;
  var cats = [], regions = [], timer = null, installEvt = null, recovering = false;

  // ---------- utilidades ----------
  function e(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function brl(c) { return "R$ " + (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function parseBrl(s) {
    s = String(s || "").trim().replace(/[R$\s]/g, "");
    if (!s) return NaN;
    if (s.indexOf(",") > -1) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    var n = Number(s);
    return isFinite(n) && n > 0 ? Math.round(n * 100) : NaN;
  }
  function dt(iso) { return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); }
  function hm(iso) { return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); }
  function $(id) { return document.getElementById(id); }
  function toast(m) { var t = $("toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 3200); }
  function friendly(err) {
    var m = String((err && (err.message || err.error_description)) || err || "");
    if (/^Por segurança/.test(m)) return m;
    if (/^Envie o documento completo/.test(m)) return m;
    if (/captcha/i.test(m)) return "Não conseguimos confirmar que você não é um robô. Atualize a página e tente de novo (se usa bloqueador de anúncios, libere o resolvoja.app.br).";
    if (/invalid login/i.test(m)) return "E-mail ou senha incorretos.";
    if (/already registered|already been registered/i.test(m)) return "Este e-mail já tem cadastro. Use a aba Entrar.";
    if (/not confirmed/i.test(m)) return "Confirme seu e-mail (veja a caixa de entrada) antes de entrar.";
    if (/password/i.test(m) && /(short|least|weak)/i.test(m)) return "A senha precisa ter pelo menos 8 caracteres.";
    if (/rate limit|too many/i.test(m)) return "Muitas tentativas. Espere um pouco e tente de novo.";
    if (/failed to fetch|network/i.test(m)) return "Sem conexão. Confira a internet e tente de novo.";
    if (/row-level security|permission denied/i.test(m)) return "Sem permissão para essa ação.";
    if (/invalid/i.test(m) && /email/i.test(m)) return "O Supabase não aceitou este e-mail. Use um e-mail real (ex.: Gmail).";
    if (/signups? not allowed/i.test(m)) return "Novos cadastros estão desativados no Supabase (Authentication > Sign In / Providers > Allow new users to sign up).";
    if (/email (signups?|provider|logins?) (is|are) disabled/i.test(m)) return "O cadastro por e-mail está desligado no Supabase (Authentication > Sign In / Providers > Email > Enable Email provider). (Detalhe técnico: " + m.slice(0, 120) + ")";
    try { console.error("Erro do app:", err); } catch (x) {}
    return "Não foi possível concluir agora. Tente de novo em instantes. (Detalhe técnico: " + m.slice(0, 160) + ")";
  }
  // texto recusado por conter contato: registra a tentativa para a equipe (o banco confere de novo)
  function logBlocked(err, field, body, rid) {
    var m = String((err && err.message) || "");
    if (!/^Por segurança/.test(m) || !body) return;
    try { sb.rpc("log_contact_attempt", { p_field: field, p_body: String(body).slice(0, 4000), p_request: rid || null }).then(function () {}, function () {}); } catch (x) {}
  }
  var STATUS = { open: ["Aberto", "warn"], awaiting_payment: ["Aguardando pagamento", "warn"], hired: ["Em andamento", "ok"], completed: ["Concluído", "ok"], cancelled: ["Cancelado", "err"], disputed: ["Em disputa", "err"] };
  var PSTATUS = { sent: ["Enviada", "warn"], accepted: ["Aceita", "ok"], rejected: ["Não escolhida", "err"], withdrawn: ["Retirada", "err"] };
  var SLOT = { manha: "Manhã", tarde: "Tarde", noite: "Noite", flexivel: "Flexível" };
  function pill(map, k) { var m = map[k] || [k, ""]; return '<span class="pill ' + m[1] + '">' + e(m[0]) + "</span>"; }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  function go(h) { if (location.hash === h) route(); else location.hash = h; }

  // ---------- ícones e peças de tela ----------
  var ICONS = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
    list: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    brush: '<path d="M18 3l3 3-9 9-3-3z"/><path d="M9 12c-3 0-4 2-4 4s-1 3-2 4c3 1 8 0 8-5"/>',
    broom: '<path d="M14 3l-4 8"/><path d="M7 11h8l3 10H4z"/>',
    truck: '<path d="M2 6h11v10H2zM13 9h5l3 3v4h-8"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
    bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
    wrench: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    pin: '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    send: '<path d="M3 11l18-8-8 18-2-8z"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" fill="currentColor"/>'
  };
  function icon(n, s) { s = s || 22; return '<svg class="ic" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[n] || "") + "</svg>"; }
  function catIcon(name) { var n = String(name || "").toLowerCase(); return /eletric/.test(n) ? "bolt" : /encan|hidr/.test(n) ? "drop" : /pintor/.test(n) ? "brush" : /diarista|limpez/.test(n) ? "broom" : /frete|mudan/.test(n) ? "truck" : "wrench"; }
  // Categorias ativas com departamento (se a coluna ainda não existir, cai para o modo simples).
  async function loadCats() {
    var c = await sb.from("categories").select("id,name,dept,section,dept_order").eq("active", true).order("dept_order").order("name");
    if (c.error) c = await sb.from("categories").select("id,name").eq("active", true).order("name");
    return c.data || [];
  }
  function catGroups(list) {
    var g = [];
    list.forEach(function (x) { var n = x.dept || "Outros serviços", o = g.filter(function (a) { return a.name === n; })[0]; if (!o) { o = { name: n, items: [] }; g.push(o); } o.items.push(x); });
    return g;
  }
  function initials(n) { var p = String(n || "?").trim().split(/\s+/); return ((p[0] || "?").charAt(0) + (p[1] ? p[1].charAt(0) : "")).toUpperCase(); }
  var AVC = ["", "g", "o", "p"];
  function avatar(n, i, path) {
    if (path && sb) return '<img class="av avimg" src="' + e(photoUrl(path)) + '" alt="" loading="lazy">';
    return '<span class="av ' + AVC[(i || 0) % 4] + '" aria-hidden="true">' + e(initials(n)) + "</span>";
  }
  function topbar(title, back) {
    return '<div class="topbar">' + (back ? '<a class="iconbtn" href="' + back + '" aria-label="Voltar">' + icon("back") + "</a>" : "") + "<h2>" + e(title) + "</h2></div>";
  }
  function hashParts() {
    var h = location.hash || "#/", i = h.indexOf("?");
    return { path: i < 0 ? h : h.slice(0, i), q: new URLSearchParams(i < 0 ? "" : h.slice(i + 1)) };
  }

  // ---------- estrutura da tela ----------
  function shell(inner, tab, head) {
    var isPro = profile && profile.role === "pro";
    var items = isPro
      ? [["home", "#/", "Início", "home"], ["propostas", "#/propostas", "Propostas", "list"], ["msg", "#/mensagens", "Mensagens", "chat"], ["perfil", "#/perfil", "Perfil", "user"]]
      : [["home", "#/", "Início", "home"], ["pedidos", "#/pedidos", "Pedidos", "list"], ["msg", "#/mensagens", "Mensagens", "chat"], ["perfil", "#/perfil", "Perfil", "user"]];
    var nav = items.map(function (i) { return '<a href="' + i[1] + '" class="' + (tab === i[0] ? "on" : "") + '"' + (tab === i[0] ? ' aria-current="page"' : "") + ">" + icon(i[3]) + i[2] + "</a>"; }).join("");
    var top = head || '<div class="topbar"><span class="logo">Resolvo <b>Já</b></span><span style="flex:1"></span><span class="muted small">' + e(profile ? profile.name.split(" ")[0] : "") + "</span></div>";
    app.innerHTML = top + '<div class="pad">' + inner + '</div><nav class="bottom"><div class="in">' + nav + "</div></nav>";
    try { window.scrollTo(0, 0); } catch (x) {}
  }
  // No navegador, o logo volta ao site. No app instalado na tela inicial, fica só o nome (sem link).
  function logoHtml() {
    var instalado = false;
    try { instalado = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true; } catch (x) {}
    return instalado
      ? '<span class="logo">Resolvo <b>Já</b></span>'
      : '<a class="logo" href="/" aria-label="Voltar ao site do Resolvo Já" style="text-decoration:none">Resolvo <b>Já</b></a>';
  }
  // ---------- suporte ----------
  var SUP_WA = "5527996133207", SUP_MAIL = "contato@resolvoja.app.br";
  function supLink(msg) { return "https://wa.me/" + SUP_WA + "?text=" + encodeURIComponent(msg); }
  function supportCard() {
    return '<div class="card"><b>Precisa de ajuda?</b><p class="muted small" style="margin:6px 0 12px">Fale com a equipe do Resolvo Já. Respondemos o mais rápido que der.</p>' +
      '<a class="btn full" href="' + supLink("Olá! Preciso de ajuda com o Resolvo Já.") + '" target="_blank" rel="noopener" style="text-decoration:none;text-align:center">Falar pelo WhatsApp</a>' +
      '<p class="small center muted" style="margin:10px 0 0">ou escreva para <a href="mailto:' + SUP_MAIL + '">' + SUP_MAIL + "</a></p></div>";
  }
  function supportLine(msg) {
    return '<p class="small center muted" style="margin:12px 0 0">Problema com o pagamento? <a href="' + supLink(msg) + '" target="_blank" rel="noopener">Fale com a gente</a>.</p>';
  }
  function plain(inner, heroTitle, heroSub) {
    app.innerHTML = '<div class="hero"><div class="hrow">' + logoHtml() + '</div>' + (heroTitle ? "<h1>" + e(heroTitle) + "</h1>" + (heroSub ? '<p class="sub">' + e(heroSub) + "</p>" : "") : "") + '</div><div class="authbox">' + inner + "</div>";
  }
  function loading() { app.innerHTML = '<p class="boot">Carregando…</p>'; }

  // ---------- telas de entrada ----------
  function screenConfig(msg) {
    plain('<div class="card"><p class="muted" style="margin:0">' + e(msg || "O aplicativo ainda não foi configurado.") + "</p></div>", "App em preparação");
  }

  function installBlock() {
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    var standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    if (standalone) return "";
    if (installEvt) return '<button class="ghost full" id="inst" type="button">Instalar o app no celular</button>';
    if (ios) return '<p class="muted small center" style="margin-top:14px">No iPhone: toque em <b>Compartilhar</b> e depois em <b>Adicionar à Tela de Início</b>.</p>';
    return '<p class="muted small center" style="margin-top:14px">No Android: abra o menu do navegador e escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</p>';
  }
  function bindInstall() {
    var b = $("inst");
    if (b) b.onclick = function () { installEvt.prompt(); installEvt.userChoice.finally(function () { installEvt = null; }); };
  }

  // ---------- Face ID / digital (passkey) ----------
  function passkeySupported() { return !!(window.PublicKeyCredential && sb && sb.auth && sb.auth.signInWithPasskey && sb.auth.registerPasskey); }
  function passkeyLoginHtml() {
    if (!passkeySupported()) return "";
    return '<div class="card" style="margin-top:14px;text-align:center"><button type="button" class="ghost full" id="pk">Entrar com Face ID ou digital</button>' +
      '<p class="muted small" style="margin:8px 0 0">Para usar, entre uma vez com e-mail e senha e ative em Perfil.</p><div id="pkerr"></div></div>';
  }
  function passkeyLoginBind() {
    var b = $("pk"); if (!b) return;
    b.onclick = async function () {
      b.disabled = true; $("pkerr").innerHTML = "";
      try {
        var r = await sb.auth.signInWithPasskey();
        if (r && r.error) throw r.error;
      } catch (x) {
        b.disabled = false;
        var cancelled = x && /cancel|abort|NotAllowed/i.test(String(x.name || "") + String(x.message || ""));
        $("pkerr").innerHTML = '<div class="banner err" role="alert" style="margin-top:10px">' + e(cancelled ? "Entrada cancelada." : "Não foi possível entrar com Face ID. Entre com e-mail e senha.") + "</div>";
      }
    };
  }
  function passkeyCardHtml() {
    if (!passkeySupported()) return "";
    return '<div class="card"><b>Entrar com Face ID ou digital</b><p class="muted small" style="margin:6px 0 12px">Ative neste aparelho e entre mais rápido, sem digitar a senha.</p><button type="button" class="ghost full" id="pkreg">Ativar Face ID neste aparelho</button></div>';
  }
  function passkeyCardBind() {
    var b = $("pkreg"); if (!b) return;
    b.onclick = async function () {
      b.disabled = true;
      try {
        var r = await sb.auth.registerPasskey();
        if (r && r.error) throw r.error;
        toast("Face ID ativado neste aparelho. Na próxima vez, toque em Entrar com Face ID.");
      } catch (x) {
        var cancelled = x && /cancel|abort|NotAllowed/i.test(String(x.name || "") + String(x.message || ""));
        toast(cancelled ? "Ativação cancelada." : "Não foi possível ativar o Face ID neste aparelho.");
      }
      b.disabled = false;
    };
  }

  function screenAuth(mode) {
    stopTimer();
    mode = mode || "login";
    var signup = mode === "signup";
    plain(
      '<div class="tabs"><button type="button" id="t1" class="' + (signup ? "" : "on") + '">Entrar</button><button type="button" id="t2" class="' + (signup ? "on" : "") + '">Criar conta</button></div>' +
      '<form class="card" id="f" novalidate>' +
      (signup
        ? '<label for="nome">Nome completo</label><input id="nome" autocomplete="name" maxlength="100">' +
          '<label for="tel">WhatsApp com DDD</label><input id="tel" type="tel" autocomplete="tel" placeholder="(27) 9 0000-0000" maxlength="20">'
        : "") +
      '<label for="email">E-mail</label><input id="email" type="email" autocomplete="email" maxlength="120">' +
      '<label for="senha">Senha</label><input id="senha" type="password" autocomplete="' + (signup ? "new-password" : "current-password") + '" maxlength="72">' +
      (signup
        ? '<p class="muted small" style="margin:6px 0 0">Mínimo de 8 caracteres.</p>' +
          '<label>Como você vai usar o app?</label><div class="chips"><label><input type="radio" name="role" value="client" checked> Quero contratar</label><label><input type="radio" name="role" value="pro"> Sou profissional</label></div>' +
          '<p id="prohint" class="banner" hidden>Profissional: depois de criar a conta e entrar, você escolhe os <b>serviços</b>, os <b>bairros</b>, informa a <b>experiência</b> e envia o <b>documento (RG, CNH, RNE ou passaporte, frente e verso)</b> na próxima tela. Deixe o documento à mão.</p>' +
      '<label style="font-weight:500;display:flex;gap:8px;align-items:flex-start;margin-top:16px"><input id="ok" type="checkbox" style="width:auto;margin-top:4px"><span>Li e aceito os <a href="/termos.html" target="_blank" rel="noopener">Termos</a> e a <a href="/privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>.</span></label>'
        : "") +
      '<div id="cfts" style="margin-top:14px"></div><div id="err"></div><button class="full" id="go" type="submit">' + (signup ? "Criar conta" : "Entrar") + "</button></form>" + (signup ? "" : '<p class="center" style="margin:14px 0 0"><button type="button" class="ghost slim" id="forgot">Esqueci minha senha</button></p>') + (signup ? "" : passkeyLoginHtml()) + installBlock(),
      signup ? "Criar conta" : "Entrar", "Peça serviços e receba propostas de profissionais perto de você."
    );
    bindInstall(); passkeyLoginBind();
    RJCaptcha.montar($("cfts"));
    Array.prototype.forEach.call(document.querySelectorAll('input[name="role"]'), function (r) {
      r.onchange = function () { var h = $("prohint"); if (h) h.hidden = document.querySelector('input[name="role"]:checked').value !== "pro"; };
    });
    if ($("forgot")) $("forgot").onclick = screenForgot;
    $("t1").onclick = function () { screenAuth("login"); };
    $("t2").onclick = function () { screenAuth("signup"); };
    $("f").onsubmit = async function (ev) {
      ev.preventDefault();
      var err = $("err"), btn = $("go"); err.innerHTML = "";
      function bad(m) { err.innerHTML = '<div class="banner err" role="alert">' + e(m) + "</div>"; }
      var email = $("email").value.trim(), senha = $("senha").value;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return bad("Confira o e-mail.");
      if (senha.length < 8) return bad("A senha precisa ter pelo menos 8 caracteres.");
      if (RJCaptcha.falta()) return bad("Aguarde a verificação anti-robô (a caixa acima do botão) terminar e tente de novo.");
      btn.disabled = true;
      try {
        if (!signup) {
          var r = await sb.auth.signInWithPassword({ email: email, password: senha, options: { captchaToken: RJCaptcha.token() } });
          RJCaptcha.reset();
          if (r.error) throw r.error;
        } else {
          var nome = $("nome").value.trim(), tel = $("tel").value.trim(), digits = tel.replace(/\D/g, "");
          if (nome.length < 2) { btn.disabled = false; return bad("Informe seu nome."); }
          if (digits.length < 10 || digits.length > 13) { btn.disabled = false; return bad("Confira o WhatsApp. Use o DDD."); }
          if (!$("ok").checked) { btn.disabled = false; return bad("Marque a aceitação dos Termos e da Política de Privacidade."); }
          var role = document.querySelector('input[name="role"]:checked').value;
          try { localStorage.setItem("rj_pending", JSON.stringify({ email: email.toLowerCase(), role: role, name: nome, phone: tel })); } catch (x) {}
          var s = await sb.auth.signUp({ email: email, password: senha, options: { data: { name: nome }, emailRedirectTo: location.origin + "/app/", captchaToken: RJCaptcha.token() } });
          RJCaptcha.reset();
          if (s.error) throw s.error;
          if (!s.data.session) {
            plain('<div class="card"><p>Enviamos uma mensagem para <b>' + e(email) + '</b>. Abra o link para ativar a conta e depois volte aqui para entrar.' + (role === "pro" ? " Ao entrar, você completa serviços, bairros e experiência." : "") + '</p><button class="full" id="vol" type="button">Ir para Entrar</button></div>', "Confirme seu e-mail");
            $("vol").onclick = function () { screenAuth("login"); };
          }
        }
      } catch (x) { btn.disabled = false; bad(friendly(x)); }
    };
  }

  // ---------- recuperar senha ----------
  function screenForgot() {
    stopTimer();
    plain('<form class="card" id="f" novalidate><label for="email" style="margin-top:0">E-mail da sua conta</label><input id="email" type="email" autocomplete="email" maxlength="120">' +
      '<div id="cfts" style="margin-top:14px"></div><div id="err"></div><button class="full" id="go" type="submit">Enviar link para criar nova senha</button></form><p class="center" style="margin-top:14px"><button type="button" class="ghost slim" id="back">Voltar</button></p>',
      "Recuperar senha", "Enviaremos um link para o seu e-mail.");
    $("back").onclick = function () { screenAuth("login"); };
    RJCaptcha.montar($("cfts"));
    $("f").onsubmit = async function (ev) {
      ev.preventDefault();
      var email = $("email").value.trim();
      if (RJCaptcha.falta()) { $("err").innerHTML = '<div class="banner err" role="alert">Aguarde a verificação anti-robô (a caixa acima do botão) terminar e tente de novo.</div>'; return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { $("err").innerHTML = '<div class="banner err" role="alert">Confira o e-mail.</div>'; return; }
      $("go").disabled = true;
      try {
        var r = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + "/app/", captchaToken: RJCaptcha.token() });
        RJCaptcha.reset();
        if (r.error) throw r.error;
        plain('<div class="card"><p>Se existir uma conta com <b>' + e(email) + '</b>, enviamos um link para criar uma nova senha. Abra o e-mail (veja também o spam) e clique uma vez no link.</p><button class="full" id="vol" type="button">Voltar para Entrar</button></div>', "Confira seu e-mail");
        $("vol").onclick = function () { screenAuth("login"); };
      } catch (x) { $("go").disabled = false; $("err").innerHTML = '<div class="banner err" role="alert">' + e(friendly(x)) + "</div>"; }
    };
  }
  function screenNewPassword() {
    stopTimer();
    plain('<form class="card" id="f" novalidate><label for="np" style="margin-top:0">Nova senha</label><input id="np" type="password" autocomplete="new-password" maxlength="72"><p class="muted small" style="margin:6px 0 0">Mínimo de 8 caracteres.</p>' +
      '<label for="np2">Repita a nova senha</label><input id="np2" type="password" autocomplete="new-password" maxlength="72"><div id="err"></div><button class="full" id="go" type="submit">Salvar nova senha</button></form>', "Criar nova senha");
    $("f").onsubmit = async function (ev) {
      ev.preventDefault();
      function bad(m) { $("err").innerHTML = '<div class="banner err" role="alert">' + e(m) + "</div>"; }
      var a = $("np").value, b = $("np2").value;
      if (a.length < 8) return bad("A senha precisa ter pelo menos 8 caracteres.");
      if (a !== b) return bad("As duas senhas não são iguais.");
      $("go").disabled = true;
      try {
        var r = await sb.auth.updateUser({ password: a });
        if (r.error) throw r.error;
        recovering = false; toast("Senha alterada!"); profile = null; pro = null; route();
      } catch (x) { $("go").disabled = false; bad(friendly(x)); }
    };
  }

  // ---------- cadastro básico / profissional ----------
  function screenBasicProfile() {
    plain('<form class="card" id="f" novalidate>' +
      '<label for="nome">Nome completo</label><input id="nome" maxlength="100" autocomplete="name">' +
      '<label for="tel">WhatsApp com DDD</label><input id="tel" type="tel" maxlength="20" placeholder="(27) 9 0000-0000">' +
      '<label>Como você vai usar o app?</label><div class="chips"><label><input type="radio" name="role" value="client" checked> Quero contratar</label><label><input type="radio" name="role" value="pro"> Sou profissional</label></div>' +
      '<label for="foto">Foto de perfil (opcional)</label><input id="foto" type="file" accept="image/*"><p class="muted small">Pode adicionar agora ou depois, no Perfil.</p><div id="err"></div><button class="full" id="go" type="submit">Continuar</button></form>', "Complete seu cadastro");
    $("f").onsubmit = async function (ev) {
      ev.preventDefault();
      var nome = $("nome").value.trim(), tel = $("tel").value.trim(), d = tel.replace(/\D/g, "");
      if (nome.length < 2 || d.length < 10 || d.length > 13) { $("err").innerHTML = '<div class="banner err">Confira nome e WhatsApp (com DDD).</div>'; return; }
      $("go").disabled = true;
      try { await createProfile({ role: document.querySelector('input[name="role"]:checked').value, name: nome, phone: tel }); var fo = $("foto").files && $("foto").files[0]; if (fo) { try { await uploadAvatarFile(fo); } catch (x2) { toast("Não deu para enviar a foto agora. Você pode adicionar no Perfil."); } } await loadMe(true); route(); }
      catch (x) { $("go").disabled = false; $("err").innerHTML = '<div class="banner err">' + e(friendly(x)) + "</div>"; }
    };
  }

  async function createProfile(p) {
    var r = await sb.from("profiles").insert({ id: user.id, role: p.role === "pro" ? "pro" : "client", name: p.name, phone: p.phone });
    if (r.error) throw r.error;
    try { localStorage.removeItem("rj_pending"); } catch (x) {}
  }

  async function screenProSetup() {
    loading();
    var c = { data: await loadCats() };
    var rg = await sb.from("regions").select("id,city,name").eq("active", true).order("city").order("name");
    cats = c.data || []; regions = rg.data || [];
    plain('<form class="card" id="f" novalidate>' +
      '<label>O que você faz?</label><div style="max-height:46vh;overflow:auto;padding-right:4px">' + catGroups(cats).map(function (g) { return '<div class="muted small" style="margin:10px 0 4px;font-weight:700">' + e(g.name) + '</div><div class="chips">' + g.items.map(function (x) { return '<label><input type="checkbox" name="cat" value="' + x.id + '"> ' + e(x.name) + "</label>"; }).join("") + "</div>"; }).join("") + "</div>" +
      '<label for="outra" style="margin-top:14px">Sua profissão não está na lista? (opcional)</label><input id="outra" maxlength="60" placeholder="Ex.: Fotógrafo" autocomplete="off"><p class="muted small" style="margin:6px 0 0">Escreva aqui e a equipe cria a categoria para você.</p>' +
      '<label>Onde você atende?</label><label style="font-weight:700;display:flex;gap:8px;align-items:center;margin:6px 0 10px"><input id="all" type="checkbox" style="width:auto"' + (pro && pro.serves_all ? " checked" : "") + '><span>Atendo todo o Brasil</span></label><div id="regbox"><div class="chips">' + regions.map(function (x) { return '<label><input type="checkbox" name="reg" value="' + x.id + '"> ' + e(x.name) + " (" + e(x.city) + ")</label>"; }).join("") + "</div>" +
      '<label style="margin-top:14px">Seu bairro não está na lista? (opcional)</label><div style="display:flex;gap:10px"><input id="ocity" maxlength="60" placeholder="Cidade" aria-label="Cidade" autocomplete="off"><input id="onei" maxlength="60" placeholder="Bairro" aria-label="Bairro" autocomplete="off"></div><p class="muted small" style="margin:6px 0 0">Se você atende em outro lugar, escreva aqui. Avisamos quando chegarmos lá.</p></div>' +
      '<label for="exp">Anos de experiência</label><input id="exp" type="number" inputmode="numeric" min="0" max="70">' +
      '<label for="bio">Fale um pouco sobre seu trabalho</label><textarea id="bio" maxlength="600" placeholder="Ex.: Eletricista há 8 anos. Instalação de chuveiro, tomadas, quadro de luz."></textarea>' +
          '<label for="foto">Foto de perfil (opcional)</label><input id="foto" type="file" accept="image/*"><p class="muted small">Uma foto sua de rosto, para os clientes confiarem mais.</p>' + docFields(pro) +
      '<label style="font-weight:500;display:flex;gap:8px;align-items:flex-start;margin-top:16px"><input id="ok" type="checkbox" style="width:auto;margin-top:4px"><span>Li e aceito o <a href="/termo-prestador.html" target="_blank" rel="noopener">Termo do Prestador</a> e os <a href="/termos.html" target="_blank" rel="noopener">Termos de Uso</a>, inclusive a taxa de verificação de R$ 29,90 e a comissão de 10% sobre os serviços feitos pelo app.</span></label>' +
      '<div id="err"></div><button class="full" id="go" type="submit">Enviar para análise</button></form>', "Cadastro de profissional", "Nossa equipe confere seus dados antes de liberar os pedidos. Você só aparece para clientes depois de aprovado.");
    function allToggle() { var on = $("all").checked, bx = $("regbox"); bx.style.opacity = on ? ".4" : ""; bx.style.pointerEvents = on ? "none" : ""; Array.prototype.forEach.call(bx.querySelectorAll("input"), function (i) { i.disabled = on; }); }
    $("all").onchange = allToggle; allToggle();
    $("f").onsubmit = async function (ev) {
      ev.preventDefault();
      function bad(m) { $("err").innerHTML = '<div class="banner err" role="alert">' + e(m) + "</div>"; }
      var cs = Array.prototype.map.call(document.querySelectorAll('input[name="cat"]:checked'), function (i) { return Number(i.value); });
      var rs = Array.prototype.map.call(document.querySelectorAll('input[name="reg"]:checked'), function (i) { return Number(i.value); });
      var exp = $("exp").value === "" ? null : Number($("exp").value), bio = $("bio").value.trim();
      var outra = ($("outra").value || "").replace(/\s+/g, " ").trim();
      if (outra && outra.length < 3) return bad("Escreva o nome da profissão com pelo menos 3 letras.");
      if (!cs.length && !outra) return bad("Escolha pelo menos um serviço ou escreva a sua profissão.");
      var all = $("all").checked;
      if (all) rs = [];
      var oc = all ? "" : ($("ocity").value || "").replace(/\s+/g, " ").trim(), on = all ? "" : ($("onei").value || "").replace(/\s+/g, " ").trim();
      if ((oc && !on) || (!oc && on)) return bad("Preencha a cidade e o bairro, ou deixe os dois em branco.");
      if (oc && (oc.length < 2 || on.length < 2)) return bad("Confira o nome da cidade e do bairro.");
      if (!all && !rs.length && !(oc && on)) return bad("Escolha pelo menos um bairro, escreva o seu ou marque \"Atendo todo o Brasil\".");
      if (exp !== null && (!(exp >= 0) || exp > 70)) return bad("Confira os anos de experiência.");
      var dErr = docValidate(pro);
      if (dErr) return bad(dErr);
      if (!$("ok").checked) return bad("Marque a aceitação dos Termos para continuar.");
      $("go").disabled = true;
      try {
        var dp = await docPatch();
        if (!pro) {
          var a = await sb.from("pro_profiles").insert(Object.assign({ user_id: user.id, bio: bio || null, years_exp: exp, status: "pending", other_category: outra || null, other_city: oc || null, other_neighborhood: on || null, serves_all: all }, dp));
          if (a.error) { logBlocked(a.error, "perfil", bio); throw a.error; }
        } else {
          var up = { other_category: outra || null, other_city: oc || null, other_neighborhood: on || null, serves_all: all };
          Object.assign(up, dp);
          var a2 = await sb.from("pro_profiles").update(up).eq("user_id", user.id);
          if (a2.error) throw a2.error;
        }
        if (cs.length) {
          var b1 = await sb.from("pro_categories").upsert(cs.map(function (id) { return { user_id: user.id, category_id: id }; }));
          if (b1.error) throw b1.error;
        }
        if (rs.length) {
          var b2 = await sb.from("pro_regions").upsert(rs.map(function (id) { return { user_id: user.id, region_id: id }; }));
          if (b2.error) throw b2.error;
        }
        var t = await sb.from("terms_acceptances").select("id").eq("document", "termo_prestador").limit(1);
        if (!t.data || !t.data.length) {
          var t2 = await sb.rpc("accept_terms", { p_version: TERMS_VERSION, p_user_agent: String(navigator.userAgent).slice(0, 200) });
          if (t2.error) throw t2.error;
        }
        var fo = $("foto").files && $("foto").files[0];
        if (fo) { try { await uploadAvatarFile(fo); } catch (x2) { toast("Cadastro enviado, mas a foto não subiu. Adicione no Perfil."); } }
        await loadMe(true); go("#/");
      } catch (x) { $("go").disabled = false; bad(friendly(x)); }
    };
  }

  // ---------- documento do profissional (tipo, frente e verso, como no SpeakerConnect) ----------
  // Documento completo: frente e verso. Só a frente basta para PDF (CNH digital), CNH ou passaporte.
  function docSingle(d) { return !!d && (/\.pdf$/i.test(d.document_path || "") || d.doc_type === "Passaporte" || d.doc_type === "CNH"); }
  function docOk(d) { return !!(d && d.document_path && d.doc_type && (d.document_back_path || docSingle(d))); }
  function docFields(d) {
    d = d || {};
    var types = ["RG", "CNH", "RNE", "Passaporte"], acc = "image/jpeg,image/png,image/webp,application/pdf";
    return '<label for="dt">Tipo de documento</label><select id="dt">' + types.map(function (t) { return "<option" + (d.doc_type === t ? " selected" : "") + ">" + t + "</option>"; }).join("") + "</select>" +
      '<label for="doc">Frente do documento (ou PDF da CNH digital)' + (d.document_path ? " · já enviada, envie outra só se quiser trocar" : "") + '</label><input id="doc" type="file" accept="' + acc + '">' +
      '<label for="docb">Verso (só para RG e RNE)' + (d.document_back_path ? " · já enviado, envie outro só se quiser trocar" : "") + '</label><input id="docb" type="file" accept="' + acc + '">' +
      '<p class="muted small">Foto nítida do documento inteiro, com todos os números legíveis, ou PDF, até 5 MB. Só a equipe do Resolvo Já vê estes arquivos, para confirmar quem você é. Eles não aparecem para clientes.</p>';
  }
  function docCheck(f) {
    var pdf = f.type === "application/pdf";
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(f.type)) return "Envie uma foto (JPG, PNG) ou um PDF.";
    if (pdf && f.size > 5 * 1024 * 1024) return "O PDF passa de 5 MB. Envie um PDF menor ou tire uma foto do documento.";
    if (!pdf && f.size > 15 * 1024 * 1024) return "A imagem é muito grande. Tire a foto de novo com menos qualidade.";
    return "";
  }
  // d = cadastro atual do profissional (ou null). Devolve o texto do erro, ou "" se está tudo certo.
  function docValidate(d) {
    var type = $("dt").value, ff = $("doc").files[0], bf = $("docb").files[0];
    if (!ff && !(d && d.document_path)) return "Envie a foto da frente do seu documento para a equipe conferir.";
    var pdf = ff ? ff.type === "application/pdf" : /\.pdf$/i.test((d && d.document_path) || "");
    if (!(pdf || type === "CNH" || type === "Passaporte") && !bf && !(d && d.document_back_path)) return "Envie também a foto do verso do " + type + ".";
    return (ff ? docCheck(ff) : "") || (bf ? docCheck(bf) : "");
  }
  async function uploadDoc(f, side) {
    var pdf = f.type === "application/pdf", blob = pdf ? f : await shrink(f, 1800);
    var path = user.id + "/documento-" + (side === "back" ? "verso-" : "frente-") + Date.now() + (pdf ? ".pdf" : ".jpg");
    var r = await sb.storage.from("documentos").upload(path, blob, { contentType: pdf ? "application/pdf" : "image/jpeg", upsert: false });
    if (r.error) throw r.error;
    return path;
  }
  // Sobe os arquivos escolhidos e devolve os campos para gravar em pro_profiles.
  async function docPatch() {
    var ff = $("doc").files[0], bf = $("docb").files[0], p = { doc_type: $("dt").value };
    if (ff) p.document_path = await uploadDoc(ff, "front");
    if (bf) p.document_back_path = await uploadDoc(bf, "back");
    return p;
  }

  // ---------- dados do usuário ----------
  async function loadMe(force) {
    if (!user) return;
    if (profile && !force) return;
    var p = await sb.from("profiles").select("*").eq("id", user.id).maybeSingle();
    profile = p.data || null;
    if (!profile) {
      var pend = null;
      try { pend = JSON.parse(localStorage.getItem("rj_pending") || "null"); } catch (x) {}
      if (pend && user.email && pend.email === String(user.email).toLowerCase()) {
        try { await createProfile(pend); var p2 = await sb.from("profiles").select("*").eq("id", user.id).maybeSingle(); profile = p2.data || null; } catch (x) {}
      }
    }
    pro = null; proReady = true;
    if (profile && profile.role === "pro") {
      var q = await sb.from("pro_profiles").select("*").eq("user_id", user.id).maybeSingle();
      pro = q.data || null;
      if (pro) {
        var c = await sb.from("pro_categories").select("category_id", { count: "exact", head: true }).eq("user_id", user.id);
        var t = await sb.from("terms_acceptances").select("id", { count: "exact", head: true }).eq("document", "termo_prestador");
        if (!(c.count > 0 || pro.other_category) || !(t.count > 0)) pro._incomplete = true;
      }
    }
  }

  // ---------- roteador ----------
  async function route() {
    stopTimer();
    if (!sb) return screenConfig(CFG.anonKey ? "Não foi possível carregar o aplicativo. Confira a internet e abra de novo." : "Falta configurar a chave pública do banco de dados.");
    if (!user) return screenAuth(hashParts().q.get("modo") === "cadastro" ? "signup" : "login");
    if (recovering) return screenNewPassword();
    loading();
    try {
      await loadMe();
      if (!profile) return screenBasicProfile();
      if (profile.role === "admin") {
        // Conta da equipe: vai direto para o painel (a sessão é a mesma, não pede login de novo).
        loading();
        location.replace("/equipe/");
        return;
      }
      if (profile.role === "pro" && (!pro || pro._incomplete)) return screenProSetup();
      var hp = hashParts(), h = hp.path, m;
      if (h === "#/perfil") return screenPerfil();
      if (h === "#/mensagens") return messagesList();
      if ((m = h.match(/^#\/pedido\/([0-9a-f-]{36})$/i))) return profile.role === "pro" ? proRequest(m[1]) : clientRequest(m[1]);
      if (profile.role === "pro") return h === "#/propostas" ? proProposals() : proHome();
      if (h === "#/novo") return clientNew(hp.q);
      if (h === "#/" && (hp.q.get("pro") || hp.q.get("c"))) { var qs = new URLSearchParams(); if (hp.q.get("pro")) qs.set("pro", hp.q.get("pro")); if (hp.q.get("c")) qs.set("c", hp.q.get("c")); return go("#/novo?" + qs.toString()); }
      if (h === "#/pedidos") return clientList();
      return clientHome();
    } catch (x) {
      shell('<div class="banner err" role="alert">' + e(friendly(x)) + '</div><button class="full" id="re" type="button">Tentar de novo</button>', "home");
      $("re").onclick = route;
    }
  }

  async function signOut() { await sb.auth.signOut(); profile = null; pro = null; user = null; location.hash = ""; route(); }

  // ---------- perfil ----------
  // ---------- portfólio (fotos dos trabalhos) ----------
  function photoUrl(path) { return sb.storage.from("portfolio").getPublicUrl(path).data.publicUrl; }
  function shrink(file, max) {
    return new Promise(function (ok, no) {
      var img = new Image(), u = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, (max || 1280) / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
        c.toBlob(function (b) { b ? ok(b) : no(new Error("img")); }, "image/jpeg", 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(u); no(new Error("img")); };
      img.src = u;
    });
  }
  async function portfolioHtml() {
    var r = await sb.from("pro_photos").select("id,path,public_ok").eq("user_id", user.id).order("created_at", { ascending: false });
    if (r.error) return "";
    var l = r.data || [];
    return '<h2>Meus trabalhos</h2><div class="card"><p class="muted small" style="margin:0 0 10px">Mostre fotos de serviços que você já fez. Os clientes veem na hora de comparar propostas, depois que a equipe confere cada foto. Não use fotos com telefone, e-mail ou redes sociais: elas ficam ocultas. (' + l.length + "/10)</p>" +
      (l.length ? '<div class="pgrid">' + l.map(function (x) { return '<div class="ph"><img src="' + e(photoUrl(x.path)) + '" alt="Foto de trabalho" loading="lazy">' + (x.public_ok ? "" : '<span class="muted small" style="position:absolute;left:4px;bottom:4px;background:#fff;border-radius:6px;padding:1px 6px">Em análise</span>') + '<button type="button" class="phx" data-pdel="' + x.id + '" data-ppath="' + e(x.path) + '" aria-label="Apagar foto">×</button></div>'; }).join("") + "</div>" : "") +
      (l.length < 10 ? '<label class="btn full" style="margin-top:12px;text-align:center;cursor:pointer">Adicionar fotos<input id="pfile" type="file" accept="image/*" multiple hidden></label><div id="pmsg"></div>' : "") + "</div>";
  }
  function portfolioBind() {
    var f = $("pfile");
    if (f) f.onchange = async function () {
      var files = Array.prototype.slice.call(f.files || []), msg = $("pmsg"), room = 10 - ((document.querySelectorAll("[data-pdel]") || []).length), n = 0;
      files = files.slice(0, room);
      for (var i = 0; i < files.length; i++) {
        if (msg) msg.innerHTML = '<p class="muted small">Enviando ' + (i + 1) + " de " + files.length + "…</p>";
        try {
          var blob = await shrink(files[i]), path = user.id + "/" + Date.now() + "-" + i + ".jpg";
          var up = await sb.storage.from("portfolio").upload(path, blob, { contentType: "image/jpeg" });
          if (up.error) throw up.error;
          var ins = await sb.from("pro_photos").insert({ user_id: user.id, path: path });
          if (ins.error) { await sb.storage.from("portfolio").remove([path]); throw ins.error; }
          n++;
        } catch (x) { toast(friendly(x)); break; }
      }
      if (n) toast(n === 1 ? "Foto adicionada!" : n + " fotos adicionadas!");
      screenPerfil();
    };
    Array.prototype.forEach.call(document.querySelectorAll("[data-pdel]"), function (b) {
      b.onclick = async function () {
        if (!confirm("Apagar esta foto?")) return;
        b.disabled = true;
        await sb.storage.from("portfolio").remove([b.getAttribute("data-ppath")]);
        var d = await sb.from("pro_photos").delete().eq("id", b.getAttribute("data-pdel"));
        if (d.error) { b.disabled = false; toast(friendly(d.error)); } else screenPerfil();
      };
    });
  }
  function photoStrip(paths) {
    if (!paths || !paths.length) return "";
    return '<div class="pstrip" aria-label="Trabalhos do profissional">' + paths.slice(0, 8).map(function (p) { return '<img src="' + e(photoUrl(p)) + '" data-ph="' + e(photoUrl(p)) + '" alt="Foto de trabalho do profissional" loading="lazy">'; }).join("") + "</div>";
  }
  function photoBind() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-ph]"), function (im) {
      im.onclick = function () {
        var o = document.createElement("div"); o.className = "lb"; o.innerHTML = '<img src="' + e(im.getAttribute("data-ph")) + '" alt="Foto ampliada">';
        o.onclick = function () { o.remove(); }; document.body.appendChild(o);
      };
    });
  }


  async function uploadAvatarFile(file) {
    var blob = await shrink(file, 480), path = user.id + "/avatar-" + Date.now() + ".jpg";
    var up = await sb.storage.from("portfolio").upload(path, blob, { contentType: "image/jpeg" });
    if (up.error) throw up.error;
    var u = await sb.from("profiles").update({ avatar_path: path }).eq("id", user.id);
    if (u.error) { await sb.storage.from("portfolio").remove([path]); throw u.error; }
    return path;
  }
  function avatarBind() {
    var f = $("avfile"); if (!f) return;
    f.onchange = async function () {
      var file = f.files && f.files[0]; if (!file) return;
      $("avmsg").innerHTML = '<p class="muted small">Enviando…</p>';
      try {
        var blob = await shrink(file, 480), path = user.id + "/avatar-" + Date.now() + ".jpg", old = profile.avatar_path;
        var up = await sb.storage.from("portfolio").upload(path, blob, { contentType: "image/jpeg" });
        if (up.error) throw up.error;
        var u = await sb.from("profiles").update({ avatar_path: path }).eq("id", user.id);
        if (u.error) { await sb.storage.from("portfolio").remove([path]); throw u.error; }
        if (old) sb.storage.from("portfolio").remove([old]);
        profile.avatar_path = path; toast("Foto de perfil atualizada!"); screenPerfil();
      } catch (x) { $("avmsg").innerHTML = ""; toast(friendly(x)); }
    };
  }
  // ---------- perfil público do profissional (modelo do SpeakerConnect) ----------
  var PPD = null;
  function ppScore(d) {
    var items = [
      [!!(profile && profile.avatar_path), 15, "foto de perfil"], [(d.headline || "").length >= 10, 10, "um título"], [(d.bio || "").length >= 80, 20, "a apresentação (mín. 80 letras)"],
      [d.nc > 0 || !!d.other_category, 10, "o que você faz"], [!!d.serves_all || d.nr > 0 || !!d.other_city, 10, "onde você atende"], [d.years_exp != null, 5, "anos de experiência"],
      [d.nph > 0, 15, "fotos de trabalhos"], [docOk(d), 15, "documento (frente e verso)"]
    ];
    var pts = 0; items.forEach(function (x) { if (x[0]) pts += x[1]; });
    return { pct: pts, tips: items.filter(function (x) { return !x[0]; }).map(function (x) { return x[2]; }) };
  }
  async function proProfileCardHtml() {
    var cl = await loadCats();
    var rg = await sb.from("regions").select("id,city,name").eq("active", true).order("city").order("name");
    cats = cl || []; regions = rg.data || [];
    var rs = await Promise.all([
      sb.from("pro_categories").select("category_id").eq("user_id", user.id),
      sb.from("pro_regions").select("region_id").eq("user_id", user.id),
      sb.from("pro_photos").select("id", { count: "exact", head: true }).eq("user_id", user.id)
    ]);
    var myC = (rs[0].data || []).map(function (x) { return x.category_id; }), myR = (rs[1].data || []).map(function (x) { return x.region_id; });
    PPD = Object.assign({}, pro, { nc: myC.length, nr: myR.length, nph: rs[2].count || 0 });
    var sc = ppScore(PPD);
    var st = pro.status === "approved" ? ["Publicado", "ok"] : pro.status === "suspended" ? ["Suspenso", "err"] : ["Em análise", "warn"];
    return '<h2>Meu perfil público</h2><div class="card"><div style="display:flex;justify-content:space-between;align-items:baseline"><h3 style="margin:0">Perfil ' + sc.pct + '% completo</h3><span class="pill ' + st[1] + '">' + st[0] + "</span></div>" +
      '<div style="height:10px;border-radius:99px;background:#E4E3F1;margin:10px 0 8px;overflow:hidden"><div style="height:100%;width:' + sc.pct + "%;background:" + (sc.pct === 100 ? "#15803D" : "#F5B841") + ';border-radius:99px"></div></div>' +
      (sc.tips.length ? '<p class="muted small" style="margin:0">Para fechar mais serviços, complete: ' + e(sc.tips.join(", ").replace(/, ([^,]*)$/, " e $1")) + ".</p>" : '<p class="muted small" style="margin:0">Ótimo! Perfis completos chamam mais a atenção dos clientes.</p>') + "</div>" +
      '<form class="card" id="ppf" novalidate>' +
      '<label for="pphl" style="margin-top:0">Título <span class="muted small">(uma frase sobre o que você entrega)</span></label><input id="pphl" maxlength="120" value="' + e(pro.headline || "") + '" placeholder="Ex.: Eletricista residencial, atendimento rápido e orçamento claro">' +
      '<label for="ppbio">Apresentação</label><textarea id="ppbio" maxlength="600" style="min-height:130px" placeholder="Sua experiência, o que você faz e como trabalha.">' + e(pro.bio || "") + '</textarea><p class="muted small" id="ppbc" style="margin:4px 0 0"></p>' +
      '<label for="ppexp">Anos de experiência</label><input id="ppexp" type="number" inputmode="numeric" min="0" max="70" value="' + (pro.years_exp != null ? pro.years_exp : "") + '">' +
      '<label>O que você faz</label><div style="max-height:40vh;overflow:auto;padding-right:4px">' + catGroups(cats).map(function (g) { return '<div class="muted small" style="margin:10px 0 4px;font-weight:700">' + e(g.name) + '</div><div class="chips">' + g.items.map(function (x) { return '<label><input type="checkbox" name="ppcat" value="' + x.id + '"' + (myC.indexOf(x.id) > -1 ? " checked" : "") + "> " + e(x.name) + "</label>"; }).join("") + "</div>"; }).join("") + "</div>" +
      '<label>Onde você atende</label><label style="font-weight:700;display:flex;gap:8px;align-items:center;margin:6px 0 10px"><input id="ppall" type="checkbox" style="width:auto"' + (pro.serves_all ? " checked" : "") + '><span>Atendo todo o Brasil</span></label><div id="pprbox"><div class="chips">' + regions.map(function (x) { return '<label><input type="checkbox" name="ppreg" value="' + x.id + '"' + (myR.indexOf(x.id) > -1 ? " checked" : "") + "> " + e(x.name) + " (" + e(x.city) + ")</label>"; }).join("") + "</div></div>" +
      '<p class="muted small" style="margin:12px 0 0">Para sua segurança e a do cliente, o perfil não mostra telefone, e-mail, redes sociais nem links. Os contatos são liberados depois do pagamento.</p>' +
      '<div id="ppmsg" role="alert"></div><button class="full" id="ppsave" type="submit">Salvar perfil</button></form>';
  }
  function proProfileBind() {
    var f = $("ppf"); if (!f) return;
    function cnt() { var n = $("ppbio").value.length; $("ppbc").textContent = n < 80 ? "Faltam " + (80 - n) + " letras para o mínimo recomendado." : n + " letras."; }
    $("ppbio").oninput = cnt; cnt();
    function tg() { var on = $("ppall").checked, bx = $("pprbox"); bx.style.opacity = on ? ".4" : ""; bx.style.pointerEvents = on ? "none" : ""; Array.prototype.forEach.call(bx.querySelectorAll("input"), function (i) { i.disabled = on; }); }
    $("ppall").onchange = tg; tg();
    f.onsubmit = async function (ev) {
      ev.preventDefault();
      var msg = $("ppmsg"), btn = $("ppsave");
      function bad(m) { msg.innerHTML = '<div class="banner err" role="alert">' + e(m) + "</div>"; }
      msg.innerHTML = "";
      var cs = Array.prototype.map.call(document.querySelectorAll('input[name="ppcat"]:checked'), function (i) { return Number(i.value); });
      var all = $("ppall").checked;
      var rs = all ? [] : Array.prototype.map.call(document.querySelectorAll('input[name="ppreg"]:checked'), function (i) { return Number(i.value); });
      var exp = $("ppexp").value === "" ? null : Number($("ppexp").value), hl = $("pphl").value.replace(/\s+/g, " ").trim(), bio = $("ppbio").value.trim();
      if (!cs.length && !pro.other_category) return bad("Escolha pelo menos um serviço.");
      if (!all && !rs.length && !(pro.other_city && pro.other_neighborhood)) return bad("Escolha pelo menos um bairro ou marque \"Atendo todo o Brasil\".");
      if (exp !== null && (!(exp >= 0) || exp > 70)) return bad("Confira os anos de experiência.");
      btn.disabled = true;
      try {
        var u = await sb.from("pro_profiles").update({ headline: hl || null, bio: bio || null, years_exp: exp, serves_all: all }).eq("user_id", user.id);
        if (u.error) { logBlocked(u.error, "perfil", [hl, bio].join("\n")); throw u.error; }
        var d1 = cs.length ? await sb.from("pro_categories").delete().eq("user_id", user.id).not("category_id", "in", "(" + cs.join(",") + ")") : await sb.from("pro_categories").delete().eq("user_id", user.id);
        if (d1.error) throw d1.error;
        if (cs.length) { var i1 = await sb.from("pro_categories").upsert(cs.map(function (id) { return { user_id: user.id, category_id: id }; })); if (i1.error) throw i1.error; }
        var d2 = rs.length ? await sb.from("pro_regions").delete().eq("user_id", user.id).not("region_id", "in", "(" + rs.join(",") + ")") : await sb.from("pro_regions").delete().eq("user_id", user.id);
        if (d2.error) throw d2.error;
        if (rs.length) { var i2 = await sb.from("pro_regions").upsert(rs.map(function (id) { return { user_id: user.id, region_id: id }; })); if (i2.error) throw i2.error; }
        pro.headline = hl || null; pro.bio = bio || null; pro.years_exp = exp; pro.serves_all = all;
        toast("Perfil salvo."); screenPerfil();
      } catch (x) { btn.disabled = false; bad(friendly(x)); }
    };
  }

  async function screenPerfil() {
    var isPro = profile.role === "pro";
    var mpHtml = isPro && pro && pro.status === "approved" ? await mpConnectHtml() : "";
    var pfHtml = isPro ? await portfolioHtml() : "";
    var ppHtml = isPro && pro ? await proProfileCardHtml() : "";
    shell('<div class="card"><div class="row" style="justify-content:flex-start;gap:14px">' + avatar(profile.name, 0, profile.avatar_path) + '<div><b>' + e(profile.name) + '</b><br><span class="muted small">' + e(user.email || "") + "<br>" + e(profile.phone || "") + "</span></div></div>" + ('<label class="btn slim" style="margin-top:12px;display:inline-block;cursor:pointer">' + (profile.avatar_path ? "Trocar foto de perfil" : "Adicionar foto de perfil") + '<input id="avfile" type="file" accept="image/*" hidden></label><div id="avmsg"></div>' + (profile.avatar_path && !profile.avatar_ok && isPro ? '<p class="muted small" style="margin:8px 0 0">Foto em análise: aparece para os clientes depois que a equipe conferir. Não use foto com telefone, e-mail ou redes sociais.</p>' : '')) +
      '<p style="margin:12px 0 0">' + (isPro ? "Profissional " + (pro && pro.status === "approved" ? '<span class="pill ok">aprovado</span>' : pro && pro.status === "suspended" ? '<span class="pill err">suspenso</span>' : '<span class="pill warn">em análise</span>') : "Cliente") + "</p></div>" +
      ppHtml + mpHtml + pfHtml + supportCard() + passkeyCardHtml() + installBlock() +
      '<p class="small center muted" style="margin-top:18px"><a href="/termos.html" target="_blank" rel="noopener">Termos</a> · <a href="/privacidade.html" target="_blank" rel="noopener">Privacidade</a></p>' +
      '<button class="danger full" id="out" type="button">Sair da conta</button>', "perfil", topbar("Perfil"));
    $("out").onclick = signOut; bindInstall(); mpConnectBind(); passkeyCardBind(); avatarBind(); if (isPro) { portfolioBind(); if (pro) proProfileBind(); }
  }

  // ---------- chat ----------
  function chatBlock(requestId) {
    return '<h2>Conversa</h2><div class="card"><div class="chat" id="chat" aria-live="polite"></div><p class="muted small" style="margin:0 0 10px">Por segurança, telefone, e-mail, redes sociais e links só podem ser trocados depois do pagamento pelo app. Antes disso, essas mensagens são bloqueadas.</p><form id="cf" class="cform"><input id="cm" maxlength="500" placeholder="Escreva uma mensagem" aria-label="Mensagem"><button type="submit" aria-label="Enviar">' + icon("send", 20) + "</button></form></div>";
  }
  async function chatLoad(requestId) {
    var r = await sb.from("messages").select("id,sender_id,body,created_at").eq("request_id", requestId).order("created_at");
    var box = $("chat"); if (!box || r.error) return;
    var stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    box.innerHTML = (r.data || []).length ? r.data.map(function (m) { return '<div class="msg ' + (m.sender_id === user.id ? "me" : "") + '">' + e(m.body) + "<time>" + dt(m.created_at) + " " + hm(m.created_at) + "</time></div>"; }).join("") : '<p class="muted small center">Nenhuma mensagem ainda.</p>';
    if (stick) box.scrollTop = box.scrollHeight;
  }
  function chatBind(requestId) {
    chatLoad(requestId);
    timer = setInterval(function () { chatLoad(requestId); }, 8000);
    $("cf").onsubmit = async function (ev) {
      ev.preventDefault();
      var v = $("cm").value.trim(); if (!v) return;
      $("cm").value = "";
      var r = await sb.from("messages").insert({ request_id: requestId, sender_id: user.id, body: v });
      if (r.error) { logBlocked(r.error, "chat", v, requestId); toast(/^Por segurança/.test(String(r.error.message || "")) ? friendly(r.error) : "Não foi possível enviar a mensagem."); $("cm").value = v; } else chatLoad(requestId);
    };
  }

  // ---------- acompanhamento ----------
  function stepsBlock(status) {
    if (status === "cancelled" || status === "disputed") return "";
    var labels = ["Pedido enviado", "Propostas dos profissionais", "Contratação e pagamento", "Serviço em andamento", "Concluído"];
    var now = { open: 1, awaiting_payment: 2, hired: 3, completed: 5 }[status];
    if (now == null) return "";
    return "<h2>Acompanhamento</h2><div class=\"card\"><ol class=\"steps\">" + labels.map(function (l, i) {
      var cls = i < now ? "done" : i === now ? "now" : "";
      return '<li class="' + cls + '"><span class="sdot">' + (i < now ? icon("check", 14) : "") + "</span><span>" + e(l) + "</span></li>";
    }).join("") + "</ol></div>";
  }

  // ---------- mensagens ----------
  async function messagesList() {
    var items = [];
    if (profile.role === "pro") {
      var m = await sb.from("proposals").select("request_id,status,service_requests(id,title,status,categories(name))").eq("pro_id", user.id);
      (m.data || []).forEach(function (p) {
        var s = p.service_requests;
        if (!s || p.status === "rejected" || p.status === "withdrawn") return;
        if (["open", "awaiting_payment", "hired"].indexOf(s.status) < 0) return;
        items.push({ id: s.id, title: s.title, cat: s.categories ? s.categories.name : "", status: s.status });
      });
    } else {
      var r = await sb.from("service_requests").select("id,title,status,categories(name)").in("status", ["open", "awaiting_payment", "hired"]).order("created_at", { ascending: false });
      var list = r.data || [], cnt = {};
      if (list.length) {
        var pr = await sb.from("proposals").select("request_id,status").in("request_id", list.map(function (x) { return x.id; }));
        (pr.data || []).forEach(function (p) { if (p.status !== "withdrawn") cnt[p.request_id] = (cnt[p.request_id] || 0) + 1; });
      }
      list.forEach(function (x) { if (x.status !== "open" || cnt[x.id]) items.push({ id: x.id, title: x.title, cat: x.categories ? x.categories.name : "", status: x.status }); });
    }
    shell(items.length ? '<p class="muted small">Toque em um pedido para abrir a conversa com a outra pessoa.</p>' + items.map(function (x) {
      return '<a class="card reqcard" href="#/pedido/' + x.id + '"><span class="ico">' + icon("chat", 22) + '</span><div class="t"><b>' + e(x.title) + '</b><span class="muted small">' + e(x.cat) + "</span><span style=\"display:block;margin-top:6px\">" + pill(STATUS, x.status) + "</span></div></a>";
    }).join("") : '<div class="empty">Nenhuma conversa ainda.<br>Elas aparecem aqui quando houver propostas em um pedido.</div>', "msg", topbar("Mensagens"));
  }

  // ---------- cliente ----------
  function reqCard(x, n) {
    var ci = catIcon(x.categories ? x.categories.name : "");
    return '<a class="card reqcard" href="#/pedido/' + x.id + '"><span class="ico">' + icon(ci, 22) + '</span><div class="t"><b>' + e(x.title) + '</b><span class="muted small">' + e(x.categories ? x.categories.name : "") + " · " + dt(x.created_at) + (x.status === "open" ? " · " + (n ? n + " proposta" + (n > 1 ? "s" : "") : "aguardando propostas") : "") + "</span><span style=\"display:block;margin-top:6px\">" + pill(STATUS, x.status) + "</span></div></a>";
  }
  async function clientRequests() {
    var r = await sb.from("service_requests").select("id,title,status,created_at,categories(name)").order("created_at", { ascending: false });
    if (r.error) throw r.error;
    var list = r.data || [], counts = {};
    if (list.length) {
      var pr = await sb.from("proposals").select("request_id,status").in("request_id", list.map(function (x) { return x.id; }));
      (pr.data || []).forEach(function (p) { if (p.status === "sent") counts[p.request_id] = (counts[p.request_id] || 0) + 1; });
    }
    return { list: list, counts: counts };
  }

  async function clientHome() {
    var d = await clientRequests(), list = d.list;
    var c = { data: await loadCats() };
    var quick = [["Chuveiro queimou", "eletric"], ["Torneira pingando", "encan"], ["Montar guarda-roupa", "montad"]];
    var first = profile.name.split(" ")[0];
    var head = '<div class="hero"><div class="hrow"><div><small>Serviço em</small><span class="loc">' + icon("pin", 18) + 'Todo o Brasil</span></div><span class="hello">Olá, ' + e(first) + "</span></div>" +
      "<h1>O que você precisa resolver hoje?</h1>" +
      '<form class="search" id="sf" role="search">' + icon("search", 20) + '<input id="sq" maxlength="80" placeholder="Ex.: chuveiro não esquenta" aria-label="Descreva o serviço"><button type="submit" class="slim">Buscar</button></form>' +
      '<div class="chips-h">' + quick.map(function (q) { return '<a href="#/novo?t=' + encodeURIComponent(q[0]) + "&c=" + q[1] + '">' + e(q[0]) + "</a>"; }).join("") + "</div>" +
      '<a class="btn sun full" href="#/novo">' + icon("plus", 20) + "Pedir orçamento</a></div>";
    var cs = c.data || [];
    var POP = ["Eletricista", "Encanador", "Montador de móveis", "Pintor", "Diarista", "Pedreiro", "Fretes e mudanças", "Chaveiro", "Jardineiro", "Instalação de ar-condicionado", "Marido de aluguel", "Mecânico"];
    var pop = POP.map(function (n) { return cs.filter(function (x) { return x.name === n; })[0]; }).filter(Boolean);
    if (pop.length >= 4) cs = pop;
    var body = '<div class="section"><h2>Meus pedidos</h2>' + (list.length > 3 ? '<a href="#/pedidos">Ver todos</a>' : "") + "</div>" +
      (list.length ? list.slice(0, 3).map(function (x) { return reqCard(x, d.counts[x.id] || 0); }).join("") : '<div class="empty">Você ainda não fez nenhum pedido.<br>Toque em <b>Pedir orçamento</b> para começar.</div>') +
      (cs.length ? '<div class="section"><h2>Categorias</h2></div><div class="catgrid">' + cs.map(function (x) {
        return '<a class="cat" href="#/novo?cid=' + x.id + '"><span class="ico">' + icon(catIcon(x.name), 24) + "</span>" + e(x.name) + "</a>";
      }).join("") + "</div>" : "");
    shell(body, "home", head);
    $("sf").onsubmit = function (ev) { ev.preventDefault(); var q = $("sq").value.trim(); go("#/novo" + (q ? "?t=" + encodeURIComponent(q) : "")); };
  }

  async function clientList() {
    var d = await clientRequests();
    shell(d.list.length ? d.list.map(function (x) { return reqCard(x, d.counts[x.id] || 0); }).join("") : '<div class="empty">Você ainda não fez nenhum pedido.</div><a class="btn full" href="#/novo">Pedir orçamento</a>', "pedidos", topbar("Meus pedidos"));
  }

  async function clientNew(params) {
    var c = { data: await loadCats() };
    var rg = await sb.from("regions").select("id,city,name").eq("active", true).order("city").order("name");
    cats = c.data || []; regions = rg.data || [];
    var UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];
    var cityList = regions.map(function (x) { return x.city; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    var preCat = "";
    if (params && params.get("cid")) preCat = params.get("cid");
    else if (params && params.get("c")) { var k = cats.filter(function (x) { return x.name.toLowerCase().indexOf(params.get("c").toLowerCase()) === 0; })[0]; if (k) preCat = String(k.id); }
    var preTit = params && params.get("t") ? params.get("t").slice(0, 80) : "";
    var targetId = params && /^[0-9a-f-]{36}$/i.test(params.get("pro") || "") ? params.get("pro") : "", targetName = "";
    if (targetId) {
      var tp = await sb.from("pro_public").select("name").eq("id", targetId).maybeSingle();
      if (tp.data && tp.data.name) { var nn = tp.data.name.trim().split(/\s+/); targetName = nn[0] + (nn.length > 1 ? " " + nn[nn.length - 1][0].toUpperCase() + "." : ""); } else targetId = "";
    }
    shell((targetId ? '<div class="banner ok">Você está pedindo um orçamento para <b>' + e(targetName) + "</b>. Ele será avisado primeiro.</div>" : "") + '<p class="muted">Descreva o que você precisa. Profissionais perto de você enviam propostas.</p>' +
      '<form class="card" id="f" novalidate>' +
      '<label for="cat" style="margin-top:0">Tipo de serviço</label><select id="cat"><option value="">Escolha…</option>' + catGroups(cats).map(function (g) { return '<optgroup label="' + e(g.name) + '">' + g.items.map(function (x) { return '<option value="' + x.id + '">' + e(x.name) + "</option>"; }).join("") + "</optgroup>"; }).join("") + "</select>" +
      '<label for="tit">Título curto</label><input id="tit" maxlength="80" placeholder="Ex.: Trocar chuveiro elétrico">' +
      '<label for="des">Descreva o serviço</label><textarea id="des" maxlength="1000" placeholder="O que precisa ser feito? Tem alguma urgência?"></textarea>' +
      '<label for="cidsel">Cidade</label><select id="cidsel"><option value="">Escolha…</option>' + cityList.map(function (c2) { return '<option value="' + e(c2) + '"' + (c2 === "Serra" ? " selected" : "") + ">" + e(c2) + "</option>"; }).join("") + '<option value="__outra">Outra cidade…</option></select>' +
      '<input id="cid" maxlength="60" autocomplete="address-level2" placeholder="Digite o nome da cidade" hidden style="margin-top:8px">' +
      '<label for="uf">Estado</label><select id="uf">' + UFS.map(function (u) { return '<option' + (u === "ES" ? " selected" : "") + ">" + u + "</option>"; }).join("") + "</select>" +
      '<label for="bai">Bairro</label><input id="bai" maxlength="60" autocomplete="off" placeholder="Ex.: Laranjeiras">' +
      '<p class="muted small" style="margin:6px 0 0">O endereço completo só é liberado ao profissional contratado.</p>' +
      '<label for="rua">Rua</label><input id="rua" maxlength="120" autocomplete="address-line1">' +
      '<div class="row" style="align-items:flex-start;gap:10px"><div style="flex:1"><label for="num">Número</label><input id="num" maxlength="12"></div><div style="flex:2"><label for="comp">Complemento</label><input id="comp" maxlength="60"></div></div>' +
      '<label for="dat">Data desejada (opcional)</label><input id="dat" type="date">' +
      '<label for="slot">Horário</label><select id="slot"><option value="flexivel">Flexível</option><option value="manha">Manhã</option><option value="tarde">Tarde</option><option value="noite">Noite</option></select>' +
      '<div id="err"></div><button class="full" id="go" type="submit">Publicar pedido</button></form>', "home", topbar("Novo pedido", "#/"));
    var CITY_UF = { "serra": "ES", "vitoria": "ES", "vila velha": "ES", "cariacica": "ES", "guarapari": "ES", "viana": "ES", "caucaia": "CE", "camboriu": "SC", "balneario camboriu": "SC", "brasilia": "DF", "belo horizonte": "MG", "niteroi": "RJ", "ourinhos": "SP", "sao paulo": "SP", "porto alegre": "RS", "rio de janeiro": "RJ", "salvador": "BA", "curitiba": "PR", "fortaleza": "CE", "recife": "PE", "goiania": "GO", "manaus": "AM", "belem": "PA" };
    function cityKey(x) { return String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }
    function syncCity() {
      var other = $("cidsel").value === "__outra";
      $("cid").hidden = !other;
      var v = other ? $("cid").value : $("cidsel").value, uf = CITY_UF[cityKey(v)];
      if (uf) $("uf").value = uf;
    }
    $("cidsel").onchange = function () { syncCity(); if ($("cidsel").value === "__outra") $("cid").focus(); };
    $("cid").oninput = syncCity;
    syncCity();
    $("dat").min = new Date().toISOString().slice(0, 10);
    if (preCat) $("cat").value = preCat;
    if (preTit) $("tit").value = preTit;
    $("f").onsubmit = async function (ev) {
      ev.preventDefault();
      function bad(m) { $("err").innerHTML = '<div class="banner err" role="alert">' + e(m) + "</div>"; }
      var cat = Number($("cat").value), cid = ($("cidsel").value === "__outra" ? $("cid").value : $("cidsel").value).trim().replace(/\s+/g, " "), bai = $("bai").value.trim();
      if ($("cidsel").value === "__outra") cid = cid.toLowerCase().replace(/(^|\s)(\S)/g, function (m, a1, b1) { return a1 + b1.toUpperCase(); }).replace(/\s(Da|De|Do|Das|Dos)(?=\s)/g, function (m) { return m.toLowerCase(); });
      var tit = $("tit").value.trim(), des = $("des").value.trim(), rua = $("rua").value.trim();
      if (!cat) return bad("Escolha o tipo de serviço.");
      if (tit.length < 4) return bad("Escreva um título (mínimo de 4 letras).");
      if (des.length < 10) return bad("Descreva melhor o serviço.");
      if (cid.length < 2) return bad("Escolha ou digite a cidade.");
      var ufDaCidade = CITY_UF[cityKey(cid)];
      if (ufDaCidade && ufDaCidade !== $("uf").value) return bad(cid + " fica em " + ufDaCidade + ". Confira o estado.");
      if (bai.length < 2) return bad("Informe o bairro.");
      if (rua.length < 3) return bad("Informe a rua.");
      $("go").disabled = true;
      try {
        var a = await sb.from("addresses").insert({ user_id: user.id, label: "Pedido", street: rua, number: $("num").value.trim() || null, complement: $("comp").value.trim() || null, neighborhood: bai, city: cid, state: $("uf").value }).select("id").single();
        if (a.error) throw a.error;
        var q = await sb.from("service_requests").insert({ client_id: user.id, category_id: cat, address_id: a.data.id, title: tit, description: des, desired_date: $("dat").value || null, desired_slot: $("slot").value, target_pro: targetId || null }).select("id").single();
        if (q.error) { logBlocked(q.error, "pedido", [tit, des].join("\n")); throw q.error; }
        toast("Pedido publicado!"); go("#/pedido/" + q.data.id);
      } catch (x) { $("go").disabled = false; bad(friendly(x)); }
    };
  }

  async function clientRequest(id) {
    var r = await sb.from("service_requests").select("*,categories(name)").eq("id", id).maybeSingle();
    if (r.error) throw r.error;
    if (!r.data) return shell('<div class="empty">Pedido não encontrado.</div><a class="btn full" href="#/pedidos">Voltar</a>', "pedidos", topbar("Pedido", "#/pedidos"));
    var q = r.data;
    var pr = await sb.from("proposals").select("*").eq("request_id", id).order("amount_cents");
    var props = pr.data || [], names = {}, phs = {};
    if (props.length) {
      var pp = await sb.from("pro_public").select("id,name,headline,bio,years_exp,rating_avg,rating_count,avatar_path").in("id", props.map(function (x) { return x.pro_id; }));
      (pp.data || []).forEach(function (x) { names[x.id] = x; });
      var pf = await sb.from("pro_photos").select("user_id,path").in("user_id", props.map(function (x) { return x.pro_id; })).order("created_at", { ascending: false });
      (pf.data || []).forEach(function (x) { (phs[x.user_id] = phs[x.user_id] || []).push(x.path); });
    }
    var html = "<h1>" + e(q.title) + '</h1><div class="row"><span class="muted small">' + e(q.categories ? q.categories.name : "") + " · " + dt(q.created_at) + "</span>" + pill(STATUS, q.status) + "</div>" +
      '<div class="card"><p style="white-space:pre-wrap;margin:0">' + e(q.description) + "</p>" +
      (q.desired_date || q.desired_slot ? '<p class="muted small" style="margin:10px 0 0">Preferência: ' + (q.desired_date ? new Date(q.desired_date + "T12:00:00").toLocaleDateString("pt-BR") + " · " : "") + e(SLOT[q.desired_slot] || "") + "</p>" : "") + "</div>";
    html += stepsBlock(q.status);
    var accepted = props.filter(function (x) { return x.status === "accepted"; })[0], payMode = "";
    if (q.status === "awaiting_payment" && accepted) {
      var cn = await sb.rpc("request_pro_connected", { p_request: id });
      if (cn.data === true) { html += payHtml(accepted.amount_cents); payMode = "pay"; }
    }
    if (q.status === "awaiting_payment" && !payMode) html += '<div class="banner">Você escolheu uma proposta. O pagamento seguro dentro do app ainda está sendo liberado: a equipe do Resolvo Já vai falar com você no WhatsApp para combinar os próximos passos.</div>';
    if (q.status === "hired") {
      var hp0 = await sb.from("payments").select("provider,method,status").eq("request_id", id).maybeSingle();
      if (hp0.data && hp0.data.provider === "mercadopago") { html += doneHtml(hp0.data); payMode = "done"; }
    }
    if (q.status === "open" || q.status === "awaiting_payment" || q.status === "hired" || q.status === "completed") {
      html += "<h2>Propostas" + (props.length ? " (" + props.length + ")" : "") + "</h2>";
      html += props.length ? props.map(function (p, i) {
        var n = names[p.pro_id] || {};
        return '<div class="card prop"><div class="who">' + avatar(n.name || "P", i, n.avatar_path) + '<div class="t"><b>' + e(n.name || "Profissional") + '</b><span class="muted small">' + (n.rating_count ? '<span class="star">' + icon("star", 14) + "</span> " + Number(n.rating_avg).toFixed(1) + " (" + n.rating_count + ") · " : "Novo no Resolvo Já · ") + (n.years_exp != null ? n.years_exp + " anos de experiência" : "") + '</span></div><span class="price">' + brl(p.amount_cents) + "</span></div>" +
          '<p style="margin:10px 0 0">' + pill(PSTATUS, p.status) + "</p>" +
          (p.eta_text ? '<p style="margin:8px 0 0"><b>Prazo:</b> ' + e(p.eta_text) + "</p>" : "") + (p.message ? '<p style="margin:6px 0 0;white-space:pre-wrap">' + e(p.message) + "</p>" : "") +
          (n.headline ? '<p style="margin:6px 0 0"><b>' + e(n.headline) + "</b></p>" : "") + (n.bio ? '<p class="muted small" style="margin:6px 0 0">' + e(n.bio) + "</p>" : "") + photoStrip(phs[p.pro_id]) +
          (q.status === "open" && p.status === "sent" ? '<button class="full" data-acc="' + p.id + '" type="button">Aceitar esta proposta</button>' : "") + "</div>";
      }).join("") : '<div class="empty">Ainda não chegaram propostas. Avisaremos quando chegar a primeira — volte aqui em alguns minutos.</div>';
    }
    if ((q.status === "open" && props.length) || q.status === "awaiting_payment" || q.status === "hired") html += chatBlock(id);
    if (q.status === "open" || q.status === "awaiting_payment") html += '<button class="danger full" id="can" type="button">Cancelar pedido</button>';
    if (accepted && q.status !== "cancelled") html += reportHtml();
    shell(html, "pedidos", topbar("Pedido", "#/pedidos")); photoBind();
    if (accepted) reportBind(id, accepted.pro_id);
    Array.prototype.forEach.call(document.querySelectorAll("[data-acc]"), function (b) {
      b.onclick = async function () {
        if (!confirm("Aceitar esta proposta? As outras serão recusadas.")) return;
        b.disabled = true;
        var x = await sb.rpc("accept_proposal", { p_proposal: b.getAttribute("data-acc") });
        if (x.error) { b.disabled = false; toast(friendly(x.error)); } else { toast("Proposta aceita!"); route(); }
      };
    });
    if ($("can")) $("can").onclick = async function () {
      if (!confirm("Cancelar este pedido?")) return;
      var x = await sb.from("service_requests").update({ status: "cancelled" }).eq("id", id);
      if (x.error) toast(friendly(x.error)); else { toast("Pedido cancelado."); route(); }
    };
    if (payMode === "pay") payBind(id, accepted.amount_cents);
    if (payMode === "done") doneBind(id);
    if ($("chat")) chatBind(id);
    if (q.status === "awaiting_payment" || q.status === "hired") {
      var t0 = timer; if (t0) clearInterval(t0);
      timer = setInterval(async function () {
        if ($("chat")) chatLoad(id);
        var st = await sb.from("service_requests").select("status").eq("id", id).maybeSingle();
        if (st.data && st.data.status !== q.status) route();
      }, 6000);
    }
  }

  // ---------- pagamento (Mercado Pago) ----------
  async function api(path, body) {
    var ses = await sb.auth.getSession();
    var tk = ses.data && ses.data.session ? ses.data.session.access_token : "";
    var res, data = {};
    try {
      res = await fetch(path, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + tk }, body: JSON.stringify(body || {}) });
      data = await res.json().catch(function () { return {}; });
    } catch (x) { return { ok: false, error: "Sem conexão. Confira a internet e tente de novo." }; }
    if (!res.ok && !data.error) data.error = "Não foi possível concluir agora. Tente de novo.";
    if (!res.ok) data.ok = false;
    return data;
  }
  var mpSdk = null;
  function loadMpSdk() {
    if (window.MercadoPago) return Promise.resolve();
    if (mpSdk) return mpSdk;
    mpSdk = new Promise(function (ok, bad) {
      var s = document.createElement("script"); s.src = "https://sdk.mercadopago.com/js/v2"; s.onload = ok;
      s.onerror = function () { mpSdk = null; bad(new Error("Não foi possível carregar o pagamento. Confira a internet.")); };
      document.head.appendChild(s);
    });
    return mpSdk;
  }
  // Script de segurança do Mercado Pago: gera o Device ID (window.MP_DEVICE_SESSION_ID) usado pelo antifraude.
  var mpSec = null;
  function loadMpSecurity() {
    if (window.MP_DEVICE_SESSION_ID) return Promise.resolve();
    if (mpSec) return mpSec;
    mpSec = new Promise(function (ok) {
      var s = document.createElement("script"); s.src = "https://www.mercadopago.com/v2/security.js"; s.setAttribute("view", "checkout");
      s.onload = function () { setTimeout(ok, 600); }; s.onerror = function () { ok(); };
      document.head.appendChild(s);
    });
    return mpSec;
  }
  function payBox(msg, cls) { var b = $("payerr"); if (b) b.innerHTML = msg ? '<div class="banner ' + (cls || "err") + '" role="alert">' + e(msg) + "</div>" : ""; }

  // Tela de pagamento do cliente (pedido em "awaiting_payment" com o profissional já conectado).
  function payHtml(amount) {
    return '<h2>Pagamento</h2><div class="card" id="paycard"><div class="row"><span>Valor do serviço</span><span class="price">' + brl(amount) + '</span></div>' +
      '<p class="muted small" style="margin:8px 0 12px">Pagamento seguro pelo Mercado Pago. O valor só é repassado ao profissional depois que você confirmar o serviço.</p><p class="muted small" style="margin:0 0 12px"><b>Para pagar com cartão, use um cartão no seu nome.</b> Cartão de outra pessoa pode ser recusado por segurança. Se for o caso, use o Pix.</p>' +
      '<div id="payerr"></div><div class="chips" id="pm"><button type="button" class="full" id="pix">Pagar com Pix</button><button type="button" class="ghost full" id="crd">Pagar com cartão</button></div><div id="paybody"></div>' + supportLine("Olá! Estou com problema para pagar meu pedido no Resolvo Já.") + "</div>";
  }
  function pixView(pix) {
    var img = pix.qr_base64 ? '<img alt="QR Code Pix" style="width:200px;height:200px;display:block;margin:12px auto" src="data:image/png;base64,' + e(pix.qr_base64) + '">' : "";
    $("paybody").innerHTML = img + '<p class="small center muted" style="margin:0 0 8px">Abra o app do seu banco, escolha Pix e leia o QR Code, ou use o código abaixo.</p>' +
      '<input id="pixcode" readonly value="' + e(pix.code || "") + '" aria-label="Código Pix copia e cola"><button type="button" class="full" id="cp">Copiar código Pix</button>' +
      '<p class="small center muted" style="margin:10px 0 0">Esta tela atualiza sozinha assim que o pagamento for confirmado.' + (pix.expires_at ? " O código vale até " + hm(pix.expires_at) + "." : "") + "</p>";
    $("cp").onclick = function () {
      var v = $("pixcode").value;
      (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(v) : Promise.reject()).then(function () { toast("Código copiado!"); }, function () { $("pixcode").select(); toast("Selecione e copie o código."); });
    };
  }
  async function startPix(id) {
    payBox(""); $("pix").disabled = true; $("paybody").innerHTML = '<p class="muted small center">Gerando o Pix…</p>';
    var r = await api("/api/mp/pay", { request_id: id, method: "pix" });
    $("pix").disabled = false;
    if (!r.ok || !r.pix || !r.pix.code) { $("paybody").innerHTML = ""; return payBox(r.error || "Não foi possível gerar o Pix agora."); }
    pixView(r.pix);
  }
  async function startCard(id, amount) {
    payBox(""); $("paybody").innerHTML = '<p class="muted small center">Carregando o formulário do cartão…</p>';
    try {
      var cfg = await fetch("/api/mp/config").then(function (x) { return x.json(); });
      if (!cfg.public_key) throw new Error("Pagamento por cartão ainda não está disponível.");
      await loadMpSdk();
      await loadMpSecurity();
      var mp = new window.MercadoPago(cfg.public_key, { locale: "pt-BR" });
      $("paybody").innerHTML = '<div id="cardbrick"></div>';
      await mp.bricks().create("cardPayment", "cardbrick", {
        initialization: { amount: amount / 100, payer: { email: user.email || "" } },
        customization: { visual: { hidePaymentButton: false }, paymentMethods: { maxInstallments: 1 } },
        callbacks: {
          onReady: function () {},
          onError: function () { payBox("Confira os dados do cartão e tente de novo."); },
          onSubmit: function (d) {
            payBox("");
            return api("/api/mp/pay", { request_id: id, method: "card", token: d.token, installments: d.installments, payment_method_id: d.payment_method_id, issuer_id: d.issuer_id, device_id: window.MP_DEVICE_SESSION_ID || null, identification: d.payer && d.payer.identification }).then(function (r) {
              if (!r.ok) { payBox(r.error || "Pagamento não aprovado."); throw new Error("recusado"); }
              toast("Pagamento reservado no cartão!"); route();
            });
          }
        }
      });
    } catch (x) { $("paybody").innerHTML = ""; payBox(friendly(x)); }
  }
  async function payBind(id, amount) {
    var pm = await sb.from("payments").select("status,method,pix_code,pix_qr,expires_at").eq("request_id", id).maybeSingle();
    var p = pm.data;
    if (p && p.status === "pending" && p.method === "pix" && p.pix_code && (!p.expires_at || Date.parse(p.expires_at) > Date.now())) pixView({ code: p.pix_code, qr_base64: p.pix_qr, expires_at: p.expires_at });
    $("pix").onclick = function () { startPix(id); };
    $("crd").onclick = function () { startCard(id, amount); };
    // O cartão aparece sempre; some só se MP_CARTAO_ATIVO=0 no Cloudflare.
    fetch("/api/mp/config").then(function (x) { return x.json(); }).then(function (c) { if (c && c.card_enabled === false && $("crd")) $("crd").hidden = true; }, function () {});
  }
  function doneHtml(pay) {
    var how = pay && pay.method === "card" ? "O valor está reservado no seu cartão e só será cobrado quando você confirmar o serviço (ou automaticamente em até 4 dias)." : "Pagamento por Pix confirmado.";
    return '<h2>Pagamento</h2><div class="card"><p style="margin:0">' + e(how) + '</p><p class="muted small" style="margin:8px 0 0">Quando o serviço terminar, confirme abaixo. Se algo deu errado, abra um problema antes de confirmar.</p>' +
      '<div id="payerr"></div><button class="full" id="conf" type="button">Confirmar serviço concluído</button><button class="ghost full" id="prob" type="button">Tive um problema</button></div>';
  }
  function doneBind(id) {
    $("conf").onclick = async function () {
      if (!confirm("Confirmar que o serviço foi concluído? O pagamento será liberado ao profissional.")) return;
      $("conf").disabled = true;
      var r = await api("/api/mp/confirm", { request_id: id });
      if (!r.ok) { $("conf").disabled = false; return payBox(r.error || "Não foi possível confirmar agora."); }
      toast("Serviço confirmado. Obrigado!"); route();
    };
    $("prob").onclick = async function () {
      var why = prompt("Conte o que aconteceu (a equipe do Resolvo Já vai analisar):");
      if (!why || why.trim().length < 10) { if (why !== null) toast("Descreva melhor o problema (mínimo de 10 letras)."); return; }
      var x = await sb.from("disputes").insert({ request_id: id, opened_by: user.id, reason: why.trim().slice(0, 1000) });
      if (x.error) toast(friendly(x.error)); else { toast("Problema enviado. A equipe vai entrar em contato."); route(); }
    };
  }

  // Denunciar: abre um registro para a equipe analisar (aparece na aba Denúncias do painel).
  function reportHtml() { return '<p class="center small" style="margin-top:18px"><button class="ghost" id="rep" type="button">Denunciar um problema neste pedido</button></p>'; }
  function reportBind(requestId, targetId) {
    var b = $("rep"); if (!b) return;
    b.onclick = async function () {
      var why = prompt("Conte o que aconteceu. A equipe do Resolvo Já vai analisar e entrar em contato:");
      if (why === null) return;
      why = why.trim();
      if (why.length < 10) { toast("Descreva melhor (mínimo de 10 letras)."); return; }
      b.disabled = true;
      var x = await sb.from("reports").insert({ reporter_id: user.id, target_user_id: targetId || null, request_id: requestId, reason: why.slice(0, 1000) });
      b.disabled = false;
      if (x.error) toast(/limite/i.test(x.error.message) ? x.error.message : friendly(x.error)); else toast("Denúncia enviada. Obrigado por avisar.");
    };
  }

  // Cartão "Conectar Mercado Pago" do profissional.
  async function mpConnectHtml() {
    var c = await sb.rpc("my_mp_connected");
    if (c.error) return "";
    if (c.data) return '<div class="banner ok">Mercado Pago conectado. Você recebe os pagamentos direto na sua conta.</div>';
    return '<div class="card"><b>Conecte sua conta do Mercado Pago</b><p class="muted small" style="margin:6px 0 10px">É por ela que você recebe: o cliente paga pelo app e o valor (menos 10% de comissão) cai na sua conta. Sem a conexão, os clientes não conseguem pagar pelo app.</p><div id="mperr"></div><button class="full" id="mpc" type="button">Conectar Mercado Pago</button></div>';
  }
  function mpConnectBind() {
    if (!$("mpc")) return;
    $("mpc").onclick = async function () {
      $("mpc").disabled = true;
      var r = await api("/api/mp/connect", {});
      if (!r.url) { $("mpc").disabled = false; $("mperr").innerHTML = '<div class="banner err" role="alert">' + e(r.error || "Não foi possível conectar agora.") + "</div>"; return; }
      location.href = r.url;
    };
  }

  // ---------- profissional ----------
  function proHead(title, sub) {
    return '<div class="hero"><div class="hrow"><div><small>Olá, ' + e(profile.name.split(" ")[0]) + '</small><span class="loc">' + icon("pin", 18) + "Sua região</span></div></div><h1>" + e(title) + "</h1>" + (sub ? '<p class="sub">' + e(sub) + "</p>" : "") + "</div>";
  }
  async function proHome() {
    var banner = "";
    if (pro.status === "pending" && !docOk(pro)) {
      return shell('<div class="banner">' + (pro.document_path ? "Falta completar o documento: confira o tipo e envie a foto que falta (o verso, no caso de RG ou RNE)." : "Falta um passo: envie o seu documento (frente e verso) para a equipe conferir.") + " Sem o documento completo, seu cadastro não pode ser aprovado.</div>" +
        '<form class="card" id="df">' + docFields(pro) + '<div id="derr"></div><button class="full" id="dgo" type="submit">Enviar documento</button></form>', "home", proHead("Início")),
        ($("df").onsubmit = async function (ev) {
          ev.preventDefault();
          var m = docValidate(pro);
          if (m) { $("derr").innerHTML = '<div class="banner err" role="alert">' + e(m) + "</div>"; return; }
          $("dgo").disabled = true;
          try {
            var u = await sb.from("pro_profiles").update(await docPatch()).eq("user_id", user.id);
            if (u.error) throw u.error;
            toast("Documento enviado. Obrigado!"); await loadMe(true); route();
          } catch (x) { $("dgo").disabled = false; $("derr").innerHTML = '<div class="banner err" role="alert">' + e(friendly(x)) + "</div>"; }
        });
    }
    if (pro.status === "pending") banner = '<div class="banner">Seu cadastro está em análise pela equipe. Assim que for aprovado, os pedidos da sua região aparecem aqui.</div>';
    if (pro.status === "suspended") banner = '<div class="banner err">Seu cadastro está suspenso. Fale com o suporte do Resolvo Já.</div>' + supportCard();
    if (pro.other_category) banner += '<div class="banner">Você pediu a categoria <b>' + e(pro.other_category) + '</b>. A equipe vai criá-la em breve e avisa você.</div>';
    if (pro.other_city && pro.other_neighborhood) banner += '<div class="banner">Você pediu atendimento em <b>' + e(pro.other_neighborhood) + " (" + e(pro.other_city) + ')</b>. A equipe avisa você quando chegarmos lá.</div>';
    if (pro.status !== "approved") return shell(banner, "home", proHead("Início"));
    var mpHtml = await mpConnectHtml();
    var mine = await sb.from("proposals").select("request_id").eq("pro_id", user.id);
    var proposed = {};
    (mine.data || []).forEach(function (p) { proposed[p.request_id] = true; });
    var r = await sb.from("service_requests").select("id,title,description,desired_date,desired_slot,created_at,categories(name)").eq("status", "open").order("created_at", { ascending: false });
    if (r.error) throw r.error;
    var list = (r.data || []).filter(function (x) { return !proposed[x.id]; });
    var body = list.length ? list.map(function (x) {
      return '<a class="card reqcard" href="#/pedido/' + x.id + '"><span class="ico">' + icon(catIcon(x.categories ? x.categories.name : ""), 22) + '</span><div class="t"><b>' + e(x.title) + '</b><span class="muted small">' + e(x.categories ? x.categories.name : "") + (x.desired_date ? " · para " + new Date(x.desired_date + "T12:00:00").toLocaleDateString("pt-BR") : "") + " · " + dt(x.created_at) + '</span><span class="small" style="display:block;white-space:normal;margin-top:4px">' + e(x.description.slice(0, 100)) + (x.description.length > 100 ? "…" : "") + "</span></div></a>";
    }).join("") : '<div class="empty">Nenhum pedido novo na sua região agora. Volte daqui a pouco.</div>';
    shell(mpHtml + body, "home", proHead("Pedidos abertos", "Envie sua proposta e conquiste o cliente."));
    mpConnectBind();
  }

  async function proProposals() {
    var mine = await sb.from("proposals").select("*,service_requests(id,title,status,categories(name))").eq("pro_id", user.id).order("created_at", { ascending: false });
    var myList = mine.data || [];
    shell(myList.length ? myList.map(function (p) {
      var s = p.service_requests || {};
      return '<a class="card reqcard" href="#/pedido/' + p.request_id + '"><span class="ico">' + icon(catIcon(s.categories ? s.categories.name : ""), 22) + '</span><div class="t"><b>' + e(s.title || "Pedido") + '</b><span class="muted small">' + brl(p.amount_cents) + " · " + e(s.categories ? s.categories.name : "") + " · " + dt(p.created_at) + "</span><span style=\"display:block;margin-top:6px\">" + pill(PSTATUS, p.status) + "</span></div></a>";
    }).join("") : '<div class="empty">Você ainda não enviou propostas.</div>', "propostas", topbar("Minhas propostas"));
  }

  async function proRequest(id) {
    var r = await sb.from("service_requests").select("*,categories(name)").eq("id", id).maybeSingle();
    if (r.error) throw r.error;
    if (!r.data) return shell('<div class="empty">Pedido não encontrado ou já não está disponível.</div><a class="btn full" href="#/">Voltar</a>', "home", topbar("Pedido", "#/"));
    var q = r.data;
    var m = await sb.from("proposals").select("*").eq("request_id", id).eq("pro_id", user.id).maybeSingle();
    var mine = m.data || null;
    var html = "<h1>" + e(q.title) + '</h1><div class="row"><span class="muted small">' + e(q.categories ? q.categories.name : "") + " · " + dt(q.created_at) + "</span>" + pill(STATUS, q.status) + "</div>" +
      '<div class="card"><p style="white-space:pre-wrap;margin:0">' + e(q.description) + "</p>" +
      (q.desired_date || q.desired_slot ? '<p class="muted small" style="margin:10px 0 0">Preferência: ' + (q.desired_date ? new Date(q.desired_date + "T12:00:00").toLocaleDateString("pt-BR") + " · " : "") + e(SLOT[q.desired_slot] || "") + "</p>" : "") +
      '<p class="muted small" style="margin:8px 0 0">O endereço completo e o contato do cliente são liberados depois da contratação e do pagamento.</p></div>';
    if (mine) {
      html += "<h2>Sua proposta</h2><div class=\"card\"><div class=\"row\"><span class=\"price\">" + brl(mine.amount_cents) + "</span>" + pill(PSTATUS, mine.status) + "</div>" +
        (mine.eta_text ? "<p style=\"margin:8px 0 0\"><b>Prazo:</b> " + e(mine.eta_text) + "</p>" : "") + (mine.message ? '<p style="margin:6px 0 0;white-space:pre-wrap">' + e(mine.message) + "</p>" : "") +
        '<p class="muted small" style="margin:8px 0 0">Você recebe ' + brl(Math.round(mine.amount_cents * 0.9)) + " (valor menos a comissão de 10%).</p>" +
        (mine.status === "sent" && q.status === "open" ? '<button class="danger full" id="wd" type="button">Retirar proposta</button>' : "") + "</div>";
      if (mine.status === "accepted") html += '<div class="banner ok">Você foi escolhido! Assim que o cliente pagar, você será avisado e o valor cai direto na sua conta do Mercado Pago (menos a comissão de 10%). Se ainda não conectou o Mercado Pago, faça isso na tela Início.</div>';
      if (mine.status !== "rejected" && mine.status !== "withdrawn" && (q.status === "open" || q.status === "awaiting_payment" || q.status === "hired")) html += chatBlock(id);
    } else if (q.status === "open") {
      html += '<h2>Enviar proposta</h2><form class="card" id="f" novalidate>' +
        '<label for="val" style="margin-top:0">Valor do serviço (R$)</label><input id="val" inputmode="decimal" placeholder="Ex.: 150,00">' +
        '<p class="muted small" id="liq" style="margin:6px 0 0"></p>' +
        '<label for="eta">Quando você pode fazer?</label><input id="eta" maxlength="80" placeholder="Ex.: Amanhã à tarde">' +
        '<label for="msg">Mensagem (opcional)</label><textarea id="msg" maxlength="500" placeholder="Explique o que está incluso no valor."></textarea>' +
        '<div id="err"></div><button class="full" id="go" type="submit">Enviar proposta</button></form>';
    } else html += '<div class="empty">Este pedido não está mais aberto.</div>';
    if (mine && mine.status === "accepted") html += reportHtml();
    shell(html, mine ? "propostas" : "home", topbar("Pedido", mine ? "#/propostas" : "#/"));
    if (mine && mine.status === "accepted") reportBind(id, q.client_id);
    if ($("val")) $("val").oninput = function () { var c = parseBrl($("val").value); $("liq").textContent = isNaN(c) ? "" : "Você recebe " + brl(Math.round(c * 0.9)) + " (valor menos a comissão de 10%)."; };
    if ($("f")) $("f").onsubmit = async function (ev) {
      ev.preventDefault();
      function bad(t) { $("err").innerHTML = '<div class="banner err" role="alert">' + e(t) + "</div>"; }
      var c = parseBrl($("val").value);
      if (isNaN(c)) return bad("Informe o valor. Exemplo: 150,00");
      if (c > 5000000) return bad("Confira o valor informado.");
      $("go").disabled = true;
      var x = await sb.from("proposals").insert({ request_id: id, pro_id: user.id, amount_cents: c, eta_text: $("eta").value.trim() || null, message: $("msg").value.trim() || null });
      if (x.error) { logBlocked(x.error, "proposta", [$("eta").value, $("msg").value].join("\n"), id); $("go").disabled = false; bad(friendly(x.error)); } else { toast("Proposta enviada!"); route(); }
    };
    if ($("wd")) $("wd").onclick = async function () {
      if (!confirm("Retirar sua proposta?")) return;
      var x = await sb.from("proposals").update({ status: "withdrawn" }).eq("id", mine.id);
      if (x.error) toast(friendly(x.error)); else { toast("Proposta retirada."); route(); }
    };
    if ($("chat")) chatBind(id);
  }

  // ---------- início ----------
  window.addEventListener("beforeinstallprompt", function (ev) { ev.preventDefault(); installEvt = ev; });
  window.addEventListener("hashchange", route);
  if ("serviceWorker" in navigator) window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });

  function init() {
    // Link do e-mail vencido ou já usado: avisa em português e limpa o endereço.
    recovering = /[#&]type=recovery/.test(location.hash);
    var linkErr = /[#&]error_code=/.test(location.hash) ? (/otp_expired/.test(location.hash) ? "expired" : "other") : "";
    if (linkErr) { try { history.replaceState(null, "", location.pathname); } catch (x) {} }
    if (recovering) { setTimeout(function () { try { history.replaceState(null, "", location.pathname); } catch (x) {} }, 1500); }
    var mpRes = new URLSearchParams(location.search).get("mp");
    if (mpRes) { try { history.replaceState(null, "", location.pathname + location.hash); } catch (x) {} }
    if (!CFG.url || !CFG.anonKey || !window.supabase) { sb = null; return route(); }
    sb = window.supabase.createClient(CFG.url, CFG.anonKey, { auth: { persistSession: true, autoRefreshToken: true, experimental: { passkey: true } } });
    var started = false;
    sb.auth.onAuthStateChange(function (ev, session) {
      if (ev === "PASSWORD_RECOVERY") { recovering = true; user = session ? session.user : user; if (started) screenNewPassword(); return; }
      if (!started) return;
      var u = session ? session.user : null;
      if ((u && u.id) !== (user && user.id)) { user = u; profile = null; pro = null; setTimeout(route, 0); }
    });
    sb.auth.getSession().then(function (r) {
      var u = r.data && r.data.session ? r.data.session.user : null;
      user = u; started = true;
      if (recovering && u) screenNewPassword(); else { recovering = false; route(); }
      if (mpRes) toast(mpRes === "ok" ? "Mercado Pago conectado com sucesso!" : "Não foi possível conectar o Mercado Pago. Tente de novo.");
      if (linkErr) toast(linkErr === "expired" ? "Esse link venceu ou já foi usado. Tente entrar com seu e-mail e senha." : "Não foi possível usar esse link. Tente entrar com seu e-mail e senha.");
    });
  }
  init();
})();
