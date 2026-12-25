// Mostra, nas páginas de serviço, os profissionais aprovados daquela categoria e cidade (dados públicos do app).
(function () {
  var C = window.RJ_APP, cat = document.body.getAttribute("data-cat"), cid = document.body.getAttribute("data-cidade");
  if (!C || !C.url || !C.anonKey || !cat || !cid || !window.fetch) return;
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function norm(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); }
  var cores = ["#1F3BD1", "#0E8A5F", "#B4470C", "#7A3BC4", "#B0245A"];
  fetch(C.url + "/rest/v1/rpc/public_pros", { method: "POST", headers: { apikey: C.anonKey, Authorization: "Bearer " + C.anonKey, "Content-Type": "application/json" }, body: "{}" })
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (l) {
      if (!Array.isArray(l)) return;
      l = l.filter(function (x) {
        var okCat = (x.categories || []).some(function (c) { return norm(c) === norm(cat); });
        var okCid = (x.cities || []).some(function (c) { return norm(c).indexOf(norm(cid)) === 0; });
        return okCat && okCid;
      });
      if (!l.length) { var v = document.getElementById("vazio"); if (v) v.hidden = false; return; }
      document.getElementById("vitrine-n").textContent = (l.length === 1 ? "1 profissional aprovado" : l.length + " profissionais aprovados") + " pela nossa equipe para este serviço.";
      var box = document.getElementById("vitrine-list");
      box.className = "pgrid";
      box.innerHTML = l.slice(0, 12).map(function (x, i) { return window.RJV ? window.RJV.card(x, i, cat) : ""; }).join("");
      document.getElementById("vitrine").hidden = false;
    }).catch(function () {});
})();
