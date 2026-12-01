"use strict";
(async () => {
  const byId = id => document.getElementById(id);
  const fields = new URLSearchParams(location.hash.slice(1));
  const book = fields.get("classeur") || "";
  const project = fields.get("projet") || "";
  const valid = value => /^[A-Za-z0-9_-]{20,150}$/.test(value);
  const status = byId("status");
  if (!valid(book) || !valid(project)) {
    status.textContent = "Utilise le lien d’activation personnel enregistré dans l’onglet Pilotage de ton CRM.";
    return;
  }
  const link = byId("editeur");
  link.href = "https://script.google.com/home/projects/" + project + "/edit";
  link.hidden = false;
  try {
    const response = await fetch("./Modele.gs.txt", {credentials:"omit",referrerPolicy:"no-referrer"});
    if (!response.ok) throw new Error("Chargement");
    const template = await response.text();
    if (template.split("__CLASSEUR__").length !== 2) throw new Error("Modèle");
    const source = template.replace("__CLASSEUR__",book);
    const copy = byId("copier");
    copy.disabled = false;
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(source);
        status.textContent = "Code copié. Tu peux le coller dans le fichier Code.gs de ton onglet Apps Script.";
      } catch {
        byId("secours").hidden = false;
        const area = byId("source");
        area.value = source;
        area.focus();
        area.select();
        status.textContent = "Le code est sélectionné ci-dessous. Utilise Ctrl+C ou ⌘C, puis colle-le dans l’éditeur Google.";
      }
    });
  } catch {
    status.textContent = "Le modèle n’a pas pu être chargé. Actualise la page pour réessayer.";
  }
})();
