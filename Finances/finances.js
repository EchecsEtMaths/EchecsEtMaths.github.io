/* ===================== Configuration Google ===================== */
const CLIENT_ID =
  "295337092689-8ojd0pej3bp2d6gg3hn62mnm2922bb38.apps.googleusercontent.com";
const API_KEY = "AIzaSyCF5pFnQbWh3DK8XMX5feIVZOsgLUWkBM8";
const DISCOVERY_DOC =
  "https://sheets.googleapis.com/$discovery/rest?version=v4";
const SCOPES = "https://www.googleapis.com/auth/spreadsheets";
const SPREADSHEET_ID = "1jds0bdCsWU3BBGJl-heg7os5Ulh1KSLnKFDXSJg-gV8";
const CLE_TOKEN = "gtoken_rw";

// Nouveaux onglets du tableur (créés automatiquement s’ils n’existent pas). L’ancien onglet « 2026 » n’est pas touché.
const TABS = {
  Salaires: ["mois", "Monsieur", "Madame"],
  Dépenses: [
    "id",
    "date",
    "libelle",
    "montant",
    "categorie",
    "commun",
    "payeur",
  ],
  Catégories: ["id", "nom", "type", "valeur", "cagnotte", "pastel"],
};
const DEFAULT_CATS = [
  ["courses", "Courses", "percent", 12, "non", 1],
  ["charges", "Charges", "fixed", 650, "non", 2],
  ["exceptionnel", "Exceptionnel", "none", 0, "non", 3],
  ["plaisir_quotidien", "Plaisir quotidien", "fixed", 120, "oui", 4],
  ["plaisir_exceptionnel", "Plaisir exceptionnel", "percent", 5, "oui", 5],
  ["beaute", "Beauté", "fixed", 60, "oui", 6],
  ["economies", "Économies", "percent", 15, "non", 2],
  ["cadeaux", "Cadeaux", "percent", 5, "oui", 1],
];

/* ===================== Utilitaires ===================== */
const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
const fmtEur = (v) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(
    v || 0,
  );
const ym = (d) => d.toISOString().slice(0, 7);
const titreMois = (m) =>
  new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
  });
const jourSemaine = (iso) => {
  const s = new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
  });
  return s[0].toUpperCase() + s.slice(1);
};
const messageErreur = (e) =>
  e?.status === 401
    ? "Session expirée. Cliquez sur Authorize."
    : e?.status === 403
      ? "Accès refusé : cliquez sur Sign Out puis Authorize."
      : e?.result?.error?.message || e?.message || "Erreur inconnue.";

const state = {
  db: null,
  user: "Monsieur",
  month: ym(new Date()),
  tab: "solo",
  sub: "repartition",
  csub: "regul",
};

/* ===================== Couche données : Google Sheets ===================== */
// Une date collée dans Google Sheets devient un numéro de série : on accepte les deux formats
const isoDate = (v) =>
  typeof v === "number"
    ? new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 10)
    : String(v).slice(0, 10);
const rng = (t, r) => `'${t}'!${r}`;
const api = () => gapi.client.sheets.spreadsheets;

const Sheets = {
  ids: {},
  async ensure() {
    const meta = await api().get({
      spreadsheetId: SPREADSHEET_ID,
      fields: "sheets.properties(sheetId,title)",
    });
    meta.result.sheets.forEach(
      (s) => (this.ids[s.properties.title] = s.properties.sheetId),
    );
    const manque = Object.keys(TABS).filter((t) => !(t in this.ids));
    if (!manque.length) return;
    // Tableur vierge : la feuille par défaut (gid 0, non utilisée) est renommée en premier onglet manquant
    const defaut =
      meta.result.sheets.length === 1 &&
      !(meta.result.sheets[0].properties.title in TABS)
        ? meta.result.sheets[0].properties
        : null;
    const requetes = manque.map((title, i) =>
      i === 0 && defaut
        ? {
            updateSheetProperties: {
              properties: { sheetId: defaut.sheetId, title },
              fields: "title",
            },
          }
        : { addSheet: { properties: { title } } },
    );
    await api().batchUpdate({
      spreadsheetId: SPREADSHEET_ID,
      resource: { requests: requetes },
    });
    for (const t of manque) await this.write(t, "A1", [TABS[t]]);
    if (manque.includes("Catégories"))
      await this.add("Catégories", DEFAULT_CATS);
    return this.ensure();
  },
  write: (t, ref, rows) =>
    api().values.update({
      spreadsheetId: SPREADSHEET_ID,
      range: rng(t, ref),
      valueInputOption: "RAW",
      resource: { values: rows },
    }),
  add: (t, rows) =>
    api().values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: rng(t, "A1"),
      valueInputOption: "RAW",
      insertDataOption: "INSERT_ROWS",
      resource: { values: rows },
    }),

  async loadAll() {
    await this.ensure();
    const r = await api().values.batchGet({
      spreadsheetId: SPREADSHEET_ID,
      ranges: Object.keys(TABS).map((t) => rng(t, "A2:G")),
      valueRenderOption: "UNFORMATTED_VALUE",
    });
    const [sal, dep, cat] = r.result.valueRanges.map((v) => v.values || []);
    const salaries = {},
      salRow = {};
    sal.forEach((l, i) => {
      if (l[0]) {
        salaries[l[0]] = { Monsieur: +l[1] || 0, Madame: +l[2] || 0 };
        salRow[l[0]] = i + 2;
      }
    });
    const expenses = dep
      .map((l, i) => ({
        id: l[0],
        date: isoDate(l[1]),
        label: l[2],
        amount: +l[3] || 0,
        categoryId: l[4],
        isCommon: l[5] === "oui",
        payer: l[6],
        row: i + 2,
      }))
      .filter((e) => e.id);
    const categories = cat
      .filter((l) => l[0])
      .map((l) => ({
        id: l[0],
        name: l[1],
        budgetType: l[2],
        budgetValue: +l[3] || 0,
        hasCagnotte: l[4] === "oui",
        pastel: +l[5] || 1,
      }));
    const months = [
      ...new Set([
        ...Object.keys(salaries),
        ...expenses.map((e) => e.date.slice(0, 7)),
        ym(new Date()),
      ]),
    ].sort();
    return { salaries, salRow, expenses, categories, months };
  },
  setSalary(m, u, v) {
    const row = state.db.salRow[m];
    if (row)
      return this.write("Salaires", (u === "Monsieur" ? "B" : "C") + row, [
        [v],
      ]);
    const s = { Monsieur: 0, Madame: 0, [u]: v };
    return this.add("Salaires", [[m, s.Monsieur, s.Madame]]);
  },
  addExpense: (e) =>
    Sheets.add("Dépenses", [
      [
        "e" + Date.now(),
        e.date,
        e.label,
        e.amount,
        e.categoryId,
        e.isCommon ? "oui" : "non",
        e.payer,
      ],
    ]),
  deleteExpense(row) {
    return api().batchUpdate({
      spreadsheetId: SPREADSHEET_ID,
      resource: {
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: this.ids["Dépenses"],
                dimension: "ROWS",
                startIndex: row - 1,
                endIndex: row,
              },
            },
          },
        ],
      },
    });
  },
};

/* ===================== Calculs (prorata, cagnotte, épargne, régul) ===================== */
const Engine = {
  sal: (db, m, u) => db.salaries[m]?.[u] || 0,
  ratio(db, m) {
    const M = this.sal(db, m, "Monsieur"),
      F = this.sal(db, m, "Madame"),
      t = M + F;
    return t > 0
      ? { Monsieur: M / t, Madame: F / t }
      : { Monsieur: 0.5, Madame: 0.5 };
  },
  share(db, e, u) {
    return e.isCommon
      ? e.amount * this.ratio(db, e.date.slice(0, 7))[u]
      : e.payer === u
        ? e.amount
        : 0;
  },
  planned(cat, salaire) {
    return cat.budgetType === "fixed"
      ? cat.budgetValue
      : cat.budgetType === "percent"
        ? (salaire * cat.budgetValue) / 100
        : null;
  },
  spent(db, u, m, catId) {
    return db.expenses
      .filter((e) => e.date.startsWith(m) && (!catId || e.categoryId === catId))
      .reduce((s, e) => s + this.share(db, e, u), 0);
  },
  cagnotte(db, u, cat, m) {
    // cumul (planifié − dépensé) depuis le premier mois, négatif autorisé
    if (!cat.hasCagnotte) return null;
    return db.months
      .filter((x) => x <= m)
      .reduce(
        (b, x) =>
          b +
          (this.planned(cat, this.sal(db, x, u)) || 0) -
          this.spent(db, u, x, cat.id),
        0,
      );
  },
  savings: (db, u, m) => Engine.sal(db, m, u) - Engine.spent(db, u, m),
  regul(db, m) {
    // > 0 : Madame doit à Monsieur
    const c = db.expenses.filter((e) => e.isCommon && e.date.startsWith(m));
    const total = c.reduce((s, e) => s + e.amount, 0),
      payeMadame = c
        .filter((e) => e.payer === "Madame")
        .reduce((s, e) => s + e.amount, 0);
    const r = this.ratio(db, m);
    return { total, ratio: r, solde: total * r.Madame - payeMadame };
  },
  series: (db) =>
    db.months.map((m) => {
      const o = {
        month: m,
        salMonsieur: Engine.sal(db, m, "Monsieur"),
        salMadame: Engine.sal(db, m, "Madame"),
        expMonsieur: Engine.spent(db, "Monsieur", m),
        expMadame: Engine.spent(db, "Madame", m),
      };
      return {
        ...o,
        salEnsemble: o.salMonsieur + o.salMadame,
        expEnsemble: o.expMonsieur + o.expMadame,
      };
    }),
};

/* ===================== Graphique SVG ===================== */
// Paliers ronds : pas de 1, 2 ou 5 × 10^k (ex. 500, 1 000, 2 000), environ 4 à 5 paliers
function paliers(brut) {
  const unite = 10 ** Math.floor(Math.log10(brut / 4));
  const pas = [1, 2, 5, 10].map((k) => k * unite).find((v) => brut / v <= 5);
  return { max: Math.ceil(brut / pas) * pas, pas };
}
function grilleY(max, pas, x1, x2, y) {
  let g = "";
  for (let v = 0; v <= max + 1e-9; v += pas) {
    g +=
      `<line x1="${x1}" y1="${y(v)}" x2="${x2}" y2="${y(v)}" stroke="currentColor" stroke-opacity=".12" stroke-dasharray="4 4"/>` +
      `<text x="${x1 - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="currentColor" opacity=".65">${v.toLocaleString("fr-FR")} €</text>`;
  }
  return g;
}

function lineChart(series, lines) {
  const W = 520,
    H = 220,
    L = 62,
    R = 20,
    T = 18,
    B = 32,
    pw = W - L - R,
    ph = H - T - B,
    n = series.length;
  const { max, pas } = paliers(
    Math.max(100, ...series.flatMap((p) => lines.map((l) => p[l.key]))),
  );
  const x = (i) => (n < 2 ? L + pw / 2 : L + (i / (n - 1)) * pw),
    y = (v) => T + ph - (v / max) * ph;
  let g = grilleY(max, pas, L, W - R, y);
  // Étiquettes de mois : une sur k pour ne jamais se chevaucher, en partant du mois le plus récent
  const every = Math.max(1, Math.ceil(48 / (n < 2 ? 48 : pw / (n - 1)))),
    court = (m) =>
      new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString("fr-FR", {
        month: "short",
        year: "2-digit",
      });
  g += series
    .map((p, i) =>
      (n - 1 - i) % every === 0
        ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="currentColor" opacity=".75">${court(p.month)}</text>`
        : "",
    )
    .join("");
  const r = n > 18 ? 3 : 4.5;
  g += lines
    .map(
      (l) =>
        `<polyline fill="none" stroke="${l.color}" stroke-width="3" stroke-linejoin="round" points="${series.map((p, i) => `${x(i)},${y(p[l.key])}`).join(" ")}"/>` +
        series
          .map(
            (p, i) =>
              `<circle cx="${x(i)}" cy="${y(p[l.key])}" r="${r}" fill="${l.color}"><title>${l.label} (${titreMois(p.month)}) : ${fmtEur(p[l.key])}</title></circle>`,
          )
          .join(""),
    )
    .join("");
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}">${g}</svg><div class="legend">${lines.map((l) => `<span><i style="background:${l.color}"></i>${l.label}</span>`).join("")}</div></div>`;
}

// Dépenses par jour du mois affiché : barres empilées selon qui a payé
function dayChart(db, month) {
  const W = 520,
    H = 220,
    L = 62,
    R = 20,
    T = 18,
    B = 32,
    pw = W - L - R,
    ph = H - T - B;
  const n = new Date(+month.slice(0, 4), +month.slice(5), 0).getDate(),
    jours = Array.from({ length: n }, () => ({ Madame: 0, Monsieur: 0 }));
  db.expenses
    .filter((e) => e.date.startsWith(month))
    .forEach((e) => {
      const j = jours[+e.date.slice(8, 10) - 1];
      if (j && j[e.payer] !== undefined) j[e.payer] += e.amount;
    });
  const { max, pas } = paliers(
    Math.max(100, ...jours.map((j) => j.Madame + j.Monsieur)),
  );
  const y = (v) => T + ph - (v / max) * ph,
    pas_x = pw / n,
    bw = Math.max(3, pas_x * 0.7);
  let g = grilleY(max, pas, L, W - R, y);
  jours.forEach((j, i) => {
    const d = i + 1,
      cx = L + pas_x * i + pas_x / 2,
      hM = (j.Madame / max) * ph,
      hH = (j.Monsieur / max) * ph;
    const tip = `<title>${jourSemaine(`${month}-${String(d).padStart(2, "0")}`)} : Madame ${fmtEur(j.Madame)}, Monsieur ${fmtEur(j.Monsieur)}</title>`;
    if (hM > 0)
      g += `<rect x="${cx - bw / 2}" y="${y(j.Madame)}" width="${bw}" height="${hM}" fill="#db2777">${tip}</rect>`;
    if (hH > 0)
      g += `<rect x="${cx - bw / 2}" y="${y(j.Madame + j.Monsieur)}" width="${bw}" height="${hH}" fill="#2563eb">${tip}</rect>`;
    if (d === 1 || d % 5 === 0)
      g += `<text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="11" fill="currentColor" opacity=".75">${d}</text>`;
  });
  const total = jours.reduce((t, j) => t + j.Madame + j.Monsieur, 0);
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}">${g}</svg><div class="legend"><span><i style="background:#db2777"></i>Payé par Madame</span><span><i style="background:#2563eb"></i>Payé par Monsieur</span><span class="muted">Total du mois : ${fmtEur(total)}</span></div></div>`;
}

/* ===================== Vues ===================== */
function renderNav() {
  const { db, month, user, tab, sub, csub } = state,
    i = db.months.indexOf(month);
  $("mois-label").textContent = titreMois(month);
  $("prev").disabled = i <= 0;
  $("next").disabled = i >= db.months.length - 1;
  document
    .querySelectorAll(".user-switch button")
    .forEach((b) => b.classList.toggle("active", b.dataset.user === user));
  const btns = (list, cur, attr) =>
    list
      .map(
        ([id, label]) =>
          `<button class="${cur === id ? "active" : ""}" ${attr}="${id}">${label}</button>`,
      )
      .join("");
  $("tabs").innerHTML = btns(
    [
      ["solo", "👤 Solo"],
      ["commun", "👥 Commun"],
    ],
    tab,
    "data-tab",
  );
  $("subtabs").innerHTML =
    tab === "solo"
      ? btns(
          [
            ["repartition", "Répartition"],
            ["saisie", "Saisie"],
            ["detail", "Détail"],
          ],
          sub,
          "data-sub",
        )
      : btns(
          [
            ["regul", "Régul & courbes"],
            ["detail", "Détail"],
          ],
          csub,
          "data-csub",
        );
}

function vueSolo() {
  const { db, user, month, sub } = state,
    salaire = Engine.sal(db, month, user),
    ep = Engine.savings(db, user, month);
  const bandeau = `<div class="savings"><div><strong>Épargne automatique fin de mois (${user})</strong><div class="muted" style="font-size:13px">Salaire (${fmtEur(salaire)}) − dépenses imputées</div></div>
        <div class="val" style="color:${ep >= 0 ? "var(--good)" : "var(--bad)"}">${ep >= 0 ? "+" : ""}${fmtEur(ep)}</div></div>`;

  if (sub === "repartition") {
    return (
      bandeau +
      '<div class="bento">' +
      db.categories
        .map((cat) => {
          const prevu = Engine.planned(cat, salaire),
            cag = Engine.cagnotte(db, user, cat, month);
          const lignes = db.expenses.filter(
            (e) =>
              e.date.startsWith(month) &&
              e.categoryId === cat.id &&
              (e.isCommon || e.payer === user),
          );
          const depense = lignes.reduce(
            (s, e) => s + Engine.share(db, e, user),
            0,
          );
          const pct = prevu ? Math.min(100, (depense / prevu) * 100) : 0;
          return `<article class="tile p${cat.pastel}">
                <div style="display:flex;justify-content:space-between;gap:8px"><h3>${esc(cat.name)}</h3>
                ${cag !== null ? `<span class="badge ${cag < 0 ? "neg" : "pos"}">Cagnotte : ${cag >= 0 ? "+" : ""}${fmtEur(cag)}</span>` : ""}</div>
                <div style="display:flex;justify-content:space-between;align-items:baseline"><span style="font-size:24px;font-weight:700">${fmtEur(depense)}</span>
                <span class="muted" style="font-size:13px">${prevu !== null ? "Prévu : " + fmtEur(prevu) : "Sans budget fixe"}</span></div>
                ${prevu !== null ? `<div class="track"><div class="fill ${depense > prevu ? (cat.id === "economies" ? "over-positive" : "over") : ""}" style="width:${pct}%"></div></div>` : ""}
                ${
                  lignes.length
                    ? `<ul class="mini">${lignes.map((e) => `<li><span><strong>${esc(e.label)}</strong><br><small class="muted">${jourSemaine(e.date)} ${e.isCommon ? '<span class="badge">Commun</span>' : ""}</small></span><strong>${fmtEur(Engine.share(db, e, user))}</strong></li>`).join("")}</ul>`
                    : '<p class="muted" style="font-size:13px">Aucune dépense ce mois-ci.</p>'
                }</article>`;
        })
        .join("") +
      "</div>"
    );
  }

  if (sub === "saisie") {
    const auj = new Date().toISOString().slice(0, 10),
      dateDef = auj.startsWith(month) ? auj : month + "-15";
    return (
      bandeau +
      `<div style="display:grid;gap:16px">
            <section class="tile"><h3>Salaire de ${user} (${titreMois(month)})</h3>
                <form id="salaryForm" class="form" style="max-width:460px"><label class="field">Montant net mensuel (€)<input id="salaryInput" type="number" step="0.01" min="0" inputmode="decimal" value="${salaire}" required></label>
                <button class="btn-primary">Enregistrer</button></form><p class="statut" id="statut-sal" role="status"></p></section>
            <section class="tile"><h3>Nouvelle dépense (${user})</h3>
                <form id="expenseForm" class="form">
                    <label class="field">Date<input id="expDate" type="date" value="${dateDef}" required></label>
                    <label class="field">Libellé<input id="expLabel" type="text" placeholder="Ex : Courses, cinéma…" required></label>
                    <label class="field">Montant (€)<input id="expAmount" type="number" step="0.01" min="0.01" inputmode="decimal" required></label>
                    <label class="field">Catégorie<select id="expCat">${db.categories.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></label>
                    <label class="field check"><input id="expCommon" type="checkbox">Dépense commune</label>
                    <button class="btn-primary">Ajouter</button></form><p class="statut" id="statut-dep" role="status"></p></section></div>`
    );
  }

  const liste = db.expenses
    .filter((e) => e.date.startsWith(month) && (e.isCommon || e.payer === user))
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    bandeau +
    tableauDepenses(
      `Détail des dépenses · ${user} (${titreMois(month)})`,
      liste,
      true,
    )
  );
}

function tableauDepenses(titre, liste, avecPart) {
  const { db, user } = state;
  return `<div class="tile table-wrap"><h3>${titre}</h3><table><thead><tr><th>Date</th><th>Libellé</th><th>Catégorie</th><th>Payé par</th><th>Montant</th>${avecPart ? `<th>Part ${user}</th>` : ""}<th></th></tr></thead><tbody>
        ${
          liste.length
            ? liste
                .map(
                  (
                    e,
                  ) => `<tr><td>${e.date}</td><td><strong>${esc(e.label)}</strong> ${e.isCommon ? '<span class="badge">Commun</span>' : ""}</td>
            <td>${esc(db.categories.find((c) => c.id === e.categoryId)?.name || e.categoryId)}</td><td>${esc(e.payer)}</td><td>${fmtEur(e.amount)}</td>
            ${avecPart ? `<td><strong>${fmtEur(Engine.share(db, e, user))}</strong></td>` : ""}
            <td><button class="btn-danger" data-del="${e.row}" title="Supprimer">🗑</button></td></tr>`,
                )
                .join("")
            : `<tr><td colspan="7" class="muted" style="text-align:center">Aucune dépense ce mois-ci.</td></tr>`
        }</tbody></table></div>`;
}

function vueCommun() {
  const { db, month, csub } = state,
    r = Engine.regul(db, month),
    d = Math.abs(r.solde);
  const cls = d < 0.01 ? "ok" : r.solde > 0 ? "madame" : "monsieur";
  const txt =
    d < 0.01
      ? "Les comptes sont équilibrés"
      : `Régul : ${r.solde > 0 ? "Madame doit" : "Monsieur doit"} ${fmtEur(d)} à ${r.solde > 0 ? "Monsieur" : "Madame"}`;
  const banniere = `<div class="regul ${cls}">${txt}</div>`;
  if (csub === "regul") {
    const s = Engine.series(db),
      L = (k, label, color) => ({ key: k, label, color });
    return (
      banniere +
      `<div class="charts">
            <section class="tile"><h3>Revenus mensuels</h3>${lineChart(s, [L("salMadame", "Madame", "#db2777"), L("salMonsieur", "Monsieur", "#2563eb"), L("salEnsemble", "Ensemble", "#14804a")])}</section>
            <section class="tile"><h3>Dépenses mensuelles</h3>${lineChart(s, [L("expMadame", "Madame", "#db2777"), L("expMonsieur", "Monsieur", "#2563eb"), L("expEnsemble", "Ensemble", "#f59e0b")])}</section>
            <section class="tile" style="grid-column:1/-1"><h3>Dépenses par jour · ${titreMois(month)}</h3>${dayChart(db, month)}</section></div>`
    );
  }
  const liste = db.expenses
    .filter((e) => e.isCommon && e.date.startsWith(month))
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    banniere +
    tableauDepenses(
      `Dépenses communes (${titreMois(month)}) · prorata Monsieur ${Math.round(r.ratio.Monsieur * 100)} % / Madame ${Math.round(r.ratio.Madame * 100)} %`,
      liste,
      false,
    )
  );
}

function render() {
  if (!state.db) return;
  if (!state.db.months.includes(state.month))
    state.month = state.db.months.at(-1);
  renderNav();
  $("view").innerHTML = state.tab === "solo" ? vueSolo() : vueCommun();
}
const afficher = (txt, cls = "muted") => {
  $("view").innerHTML = `<p class="${cls}">${esc(txt)}</p>`;
};

async function refresh({ loader = true } = {}) {
  if (loader)
    $("view").innerHTML =
      '<div class="loader" role="status" aria-label="Chargement"></div>';
  try {
    state.db = await Sheets.loadAll();
    render();
  } catch (err) {
    if (err?.status === 401) deconnecter();
    afficher(messageErreur(err), "statut erreur");
  }
}
// Voile de chargement affiché pendant une saisie (ajout, suppression, salaire)
const voile = document.createElement("div");
voile.className = "overlay";
voile.hidden = true;
voile.innerHTML =
  '<div class="loader" role="status" aria-label="Enregistrement en cours"></div>';
document.body.appendChild(voile);

// Exécute une écriture puis recharge les données
async function action(fn, idStatut) {
  voile.hidden = false;
  try {
    await fn();
    await refresh({ loader: false });
  } catch (err) {
    document
      .querySelectorAll("#view button:disabled")
      .forEach((b) => (b.disabled = false));
    const el = $(idStatut);
    if (el) {
      el.textContent = messageErreur(err);
      el.className = "statut erreur";
    } else afficher(messageErreur(err), "statut erreur");
  } finally {
    voile.hidden = true;
  }
}

/* ===================== Événements ===================== */
document.addEventListener("click", (e) => {
  const t = e.target,
    s = state;
  if (t.closest("#prev, #next") && s.db) {
    s.month =
      s.db.months[
        s.db.months.indexOf(s.month) + (t.closest("#prev") ? -1 : 1)
      ] || s.month;
    render();
    return;
  }
  const pick = (sel, fn) => {
    const b = t.closest(sel);
    if (b) {
      fn(b);
      render();
    }
  };
  pick(".user-switch button", (b) => (s.user = b.dataset.user));
  pick("[data-tab]", (b) => (s.tab = b.dataset.tab));
  pick("[data-sub]", (b) => (s.sub = b.dataset.sub));
  pick("[data-csub]", (b) => (s.csub = b.dataset.csub));
  const del = t.closest("[data-del]");
  if (del && confirm("Supprimer cette dépense ?"))
    action(() => Sheets.deleteExpense(+del.dataset.del));
});

document.addEventListener("submit", (e) => {
  e.preventDefault();
  const bouton = e.target.querySelector("button");
  bouton.disabled = true;
  if (e.target.id === "salaryForm")
    action(
      () =>
        Sheets.setSalary(
          state.month,
          state.user,
          Number($("salaryInput").value) || 0,
        ),
      "statut-sal",
    );
  if (e.target.id === "expenseForm") {
    const date = $("expDate").value,
      exp = {
        date,
        label: $("expLabel").value.trim(),
        amount: parseFloat($("expAmount").value),
        categoryId: $("expCat").value,
        isCommon: $("expCommon").checked,
        payer: state.user,
      };
    action(async () => {
      await Sheets.addExpense(exp);
      state.month = date.slice(0, 7);
      state.sub = "repartition";
    }, "statut-dep");
  }
});

/* ===================== Authentification Google (inchangée) ===================== */
const authBtn = $("authorize_button"),
  signoutBtn = $("signout_button");
let tokenClient,
  gapiInited = false,
  gisInited = false;
authBtn.style.visibility = signoutBtn.style.visibility = "hidden";
authBtn.addEventListener("click", handleAuthClick);
signoutBtn.addEventListener("click", handleSignoutClick);

function gapiLoaded() {
  gapi.load("client", async () => {
    await gapi.client.init({ apiKey: API_KEY, discoveryDocs: [DISCOVERY_DOC] });
    try {
      const saved = JSON.parse(localStorage.getItem(CLE_TOKEN) || "null");
      if (saved && saved.expires_at > Date.now())
        gapi.client.setToken(saved.token);
    } catch (e) {}
    gapiInited = true;
    maybeEnableButtons();
  });
}
function gisLoaded() {
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID,
    scope: SCOPES,
    callback: "",
  });
  gisInited = true;
  maybeEnableButtons();
}
function maybeEnableButtons() {
  if (!(gapiInited && gisInited)) return;
  authBtn.style.visibility = "visible";
  if (gapi.client.getToken()) {
    signoutBtn.style.visibility = "visible";
    authBtn.innerText = "Refresh";
    refresh();
  }
}
function handleAuthClick() {
  tokenClient.callback = async (resp) => {
    if (resp.error !== undefined) throw resp;
    signoutBtn.style.visibility = "visible";
    authBtn.innerText = "Refresh";
    localStorage.setItem(
      CLE_TOKEN,
      JSON.stringify({
        token: gapi.client.getToken(),
        expires_at: Date.now() + (Number(resp.expires_in) - 60) * 1000,
      }),
    );
    await refresh();
  };
  tokenClient.requestAccessToken({
    prompt: gapi.client.getToken() === null ? "consent" : "",
  });
}
function deconnecter() {
  gapi.client.setToken("");
  localStorage.removeItem(CLE_TOKEN);
  authBtn.innerText = "Authorize";
  signoutBtn.style.visibility = "hidden";
}
function handleSignoutClick() {
  const token = gapi.client.getToken();
  if (token !== null) {
    google.accounts.oauth2.revoke(token.access_token);
    deconnecter();
    state.db = null;
    afficher("Déconnecté. Cliquez sur Authorize pour recharger les données.");
  }
}

function chargerScript(src) {
  return new Promise((ok, ko) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = ok;
    s.onerror = () =>
      ko(
        new Error(
          `Impossible de charger ${src} (bloqueur de publicités ou réseau ?)`,
        ),
      );
    document.head.appendChild(s);
  });
}
chargerScript("https://apis.google.com/js/api.js")
  .then(gapiLoaded)
  .catch((err) => afficher(err.message));
chargerScript("https://accounts.google.com/gsi/client")
  .then(gisLoaded)
  .catch((err) => afficher(err.message));
