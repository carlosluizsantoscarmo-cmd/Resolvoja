// Cartões de profissional compartilhados (página inicial, páginas de serviço e perfil público).
(function () {
  var C = window.RJ_APP || {};
  var cores = ["#1F3BD1", "#0E8A5F", "#B4470C", "#7A3BC4", "#B0245A"];
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function ini(n) { return esc(String(n || "?").replace(/[^A-Za-zÀ-ú ]/g, "").split(" ").slice(0, 2).map(function (w) { return w[0] || ""; }).join("").toUpperCase()); }
  function img(path) { return path ? C.url + "/storage/v1/object/public/portfolio/" + String(path).split("/").map(encodeURIComponent).join("/") : ""; }
  function call(fn, body) {
    return fetch(C.url + "/rest/v1/rpc/" + fn, { method: "POST", headers: { apikey: C.anonKey, Authorization: "Bearer " + C.anonKey, "Content-Type": "application/json" }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.ok ? r.json() : null; });
  }
  var PIN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>';
  function askUrl(x, cat) { return "/app/#/?modo=cadastro&pro=" + encodeURIComponent(x.id || "") + (cat || (x.categories || [])[0] ? "&c=" + encodeURIComponent(cat || x.categories[0]) : ""); }
  function perfilUrl(x, cat) { return "/profissional?id=" + encodeURIComponent(x.id || "") + (cat ? "&c=" + encodeURIComponent(cat) : ""); }
  function card(x, i, cat) {
    var src = img(x.avatar_path), href = perfilUrl(x, cat);
    var foto = src ? '<img src="' + esc(src) + '" alt="Foto de ' + esc(x.display_name) + '" loading="lazy">' : '<span class="mono" style="background:' + cores[(i || 0) % cores.length] + '" aria-hidden="true">' + ini(x.display_name) + "</span>";
    var cats = (x.categories || []).slice(0, 2).map(function (c) { return '<span class="tag">' + esc(c) + "</span>"; }).join("");
    var onde = (x.cities || []).slice(0, 3).join(", ") + ((x.cities || []).length > 3 ? " e mais" : "");
    var meta = [];
    if (x.rating_count > 0) meta.push('<span class="star">★</span> ' + Number(x.rating_avg).toFixed(1).replace(".", ",") + " (" + x.rating_count + ")"); else meta.push("Novo no Resolvo Já");
    if (x.years_exp) meta.push(x.years_exp + (x.years_exp === 1 ? " ano" : " anos") + " de experiência");
    return '<article class="pc"><a class="ph" href="' + esc(href) + '" aria-label="Ver perfil de ' + esc(x.display_name) + '">' + foto + "</a>" +
      '<div class="bd"><h3><a href="' + esc(href) + '">' + esc(x.display_name) + "</a></h3>" +
      (x.headline ? '<p class="hl">' + esc(x.headline) + "</p>" : "") +
      (cats ? '<div class="tags">' + cats + "</div>" : "") +
      (onde ? '<div class="where">' + PIN + "<span>" + esc(onde) + "</span></div>" : "") +
      '<div class="meta">' + meta.join(" · ") + "</div>" +
      '<div class="foot"><a class="go" href="' + esc(href) + '">Ver perfil</a><a class="ask" href="' + esc(askUrl(x, cat)) + '">Pedir orçamento</a></div></div></article>';
  }
  window.RJV = { esc: esc, ini: ini, img: img, call: call, card: card, askUrl: askUrl, cores: cores };
})();
