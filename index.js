document.getElementById("date").textContent = new Date().toLocaleDateString(
  "fr-FR",
  { weekday: "long", day: "numeric", month: "long", year: "numeric" },
);
