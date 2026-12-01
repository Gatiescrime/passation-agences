(() => {
  "use strict";
  const config = window.PASSATION || {};
  const byId = id => document.getElementById(id);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) && /^https?:$/.test(location.protocol);
  const sheetsUrl = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(config.sheetsWebAppUrl) ? config.sheetsWebAppUrl : "";
  const integrated = local || Boolean(sheetsUrl);
  const gaId = /^G-[A-Z0-9]{5,20}$/.test(config.ga4MeasurementId) ? config.ga4MeasurementId : "";
  const basePath = location.pathname.replace(/[^/]*$/, "") || "/";
  const consentKey = "passation_choix_v1";
  const demoCookie = "passation_session_v1";
  const gaPrefix = "passation";
  const sheets = {
    "Licence logicielle": [
      "Avant l’arrivée, le responsable studio vérifie si une licence est disponible et désigne qui peut en commander une.",
      "La recrue transmet l’outil et la durée souhaitée. Le responsable confirme le budget avant l’achat.",
      "La personne qui achète rattache la facture à la dépense et note la date de renouvellement."
    ],
    "Déplacement client": [
      "Le chef de projet confirme le rendez-vous client, l’itinéraire et la personne qui prend en charge le billet.",
      "La recrue soumet son option de transport avant la réservation. Le chef de projet valide le montant.",
      "Après le déplacement, la personne qui a réservé classe le justificatif avec le nom de la mission."
    ],
    "Achat pour une mission": [
      "Le chef de projet précise le livrable et vérifie que l’achat figure dans le budget de la mission.",
      "L’équipe soumet la référence et le montant. Le responsable désigné donne son accord avant la commande.",
      "La facture est classée avec le client, le projet et la personne qui a validé l’achat."
    ]
  };
  const consent = byId("consent");
  const slot = byId("form-slot");
  function readCookie(name) {
    const item = document.cookie.split("; ").find(part => part.startsWith(name + "="));
    return item ? item.substring(name.length + 1) : "";
  }
  function writeCookie(name, value, seconds) {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = name + "=" + value + "; Path=" + basePath + "; Max-Age=" + seconds + "; SameSite=Lax" + secure;
  }
  let choice = readCookie(consentKey);
  let visitDispatched = false;
  let gaLoaded = false;
  let currentRequest = null;
  let formOpened = false;
  const allowedCampaigns = new Set(["linkedin","classe","professeur","qr","test"]);
  const rawSource = new URLSearchParams(location.search).get("utm_source") || "";
  function channel() {
    if (allowedCampaigns.has(rawSource.toLowerCase())) return rawSource.toLowerCase();
    if (!document.referrer) return "direct";
    try {
      const host = new URL(document.referrer).hostname;
      if (host === location.hostname) return "direct";
      if (/(^|\.)(linkedin\.com|lnkd\.in)$/.test(host)) return "linkedin";
      if (/(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com)$/.test(host)) return "recherche";
    } catch { return "direct"; }
    return "reference";
  }
  function localId() {
    const localSession = readCookie(demoCookie) || crypto.randomUUID();
    writeCookie(demoCookie, localSession, 1800);
    return localSession;
  }
  function ga() { window.dataLayer.push(arguments); }
  // Apps Script exécute la réponse HTML dans une iframe Google imbriquée.
  // L'accusé de réception porte le nonce imprévisible propre à chaque requête.
  function postToSheets(kind, payload) {
    return new Promise((resolve, reject) => {
      const nonce = crypto.randomUUID();
      const frame = document.createElement("iframe");
      frame.name = "passation-" + nonce; frame.hidden = true; frame.title = "Transmission à l’atelier";
      const form = document.createElement("form");
      form.hidden = true; form.method = "POST"; form.target = frame.name; form.action = sheetsUrl;
      const field = document.createElement("input"); field.type = "hidden"; field.name = "payload";
      field.value = JSON.stringify({kind,nonce,payload});
      form.appendChild(field);
      function finish(ok) {
        window.removeEventListener("message",receive);
        window.clearTimeout(timeout); form.remove(); frame.remove();
        if (ok) resolve(); else reject(new Error("Confirmation absente"));
      }
      function receive(event) {
        if (!/^https:\/\/(?:script\.google\.com|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.googleusercontent\.com)$/.test(event.origin)) return;
        if (event.data?.type === "passation-receipt" && event.data?.nonce === nonce) finish(event.data.ok === true);
      }
      const timeout = window.setTimeout(() => finish(false),45000);
      window.addEventListener("message",receive); document.body.append(frame,form); form.submit();
    });
  }
  async function submitData(kind, payload) {
    if (!local) return postToSheets(kind,payload);
    const response = await fetch("./api/" + kind, {method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify(payload),keepalive:kind === "mesure"});
    if (!response.ok || !(await response.json()).recorded) throw new Error("Écriture non confirmée");
  }
  function enableGA() {
    if (!gaId || local || gaLoaded) return;
    gaLoaded = true;
    window.dataLayer = window.dataLayer || [];
    window["ga-disable-" + gaId] = false;
    ga("consent", "default", {analytics_storage:"granted",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});
    ga("js", new Date());
    ga("config", gaId, {
      send_page_view:false, allow_google_signals:false, allow_ad_personalization_signals:false,
      cookie_prefix:gaPrefix, cookie_path:basePath, cookie_domain:"none", cookie_expires:15552000,
      page_location:location.origin + location.pathname, page_referrer:"", campaign_source:channel(),
      campaign_medium:channel() === "linkedin" ? "social" : "atelier", campaign_name:"passation"
    });
    const tag = document.createElement("script");
    tag.async = true;
    tag.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(gaId);
    document.head.appendChild(tag);
  }
  async function measure(kind) {
    if (choice !== "yes") return;
    if (integrated) {
      try {
        await submitData("mesure",{event:kind,session:localId(),source:channel()});
      } catch { /* La mesure est indépendante du formulaire. */ }
    } else if (gaId) {
      enableGA();
      ga("event", kind, {send_to:gaId, canal_atelier:channel(), page_location:location.origin + location.pathname, page_referrer:""});
    }
  }
  function beginVisit() {
    if (choice !== "yes" || visitDispatched) return;
    visitDispatched = true;
    void measure("page_view");
  }
  function removeAnalytics() {
    writeCookie(demoCookie, "", 0);
    if (gaId) window["ga-disable-" + gaId] = true;
    document.cookie.split("; ").forEach(part => {
      const key = part.split("=")[0];
      if (key.startsWith(gaPrefix + "_ga") || key.startsWith("_ga_" + gaPrefix)) writeCookie(key,"",0);
    });
  }
  function setChoice(value) {
    const old = choice;
    choice = value; writeCookie(consentKey, value, 15552000); consent.hidden = true;
    if (choice === "yes") {
      if (gaId) window["ga-disable-" + gaId] = false;
      beginVisit();
    } else {
      removeAnalytics(); visitDispatched = false;
      if (old === "yes" && gaLoaded) { location.reload(); return; }
    }
    if (preferencesOpened) byId("manage").focus({preventScroll:true});
    preferencesOpened = false;
  }
  let preferencesOpened = false;
  byId("manage").addEventListener("click", () => {
    preferencesOpened = true; consent.hidden = false; consent.querySelector("button").focus();
  });
  consent.querySelectorAll("button").forEach(button => button.addEventListener("click", () => setChoice(button.dataset.choice)));
  if (!integrated && gaId) byId("consent-text").textContent = "Avec votre accord, Google Analytics mesure les visites et les clics pour le cours. Vous pouvez remplir le formulaire quel que soit votre choix.";
  if (!local && sheetsUrl) byId("consent-text").textContent = "Avec votre accord, un cookie de session de 30 minutes permet de compter les visites et les clics dans le tableau privé de l’atelier sur Google Sheets. Le formulaire fonctionne aussi après refus.";
  if (integrated || gaId) { consent.hidden = ["yes","no"].includes(choice); beginVisit(); }
  else { byId("manage").hidden = true; }
  byId("hero-cta").addEventListener("click", () => { void measure("clic_cta"); byId("form-title").focus({preventScroll:true}); });
  function startForm() { if (!formOpened) { formOpened = true; void measure("ouverture_formulaire"); } }
  function element(tag, value) { const result = document.createElement(tag); result.textContent = value; return result; }
  function showResult(priority) {
    const result = document.createElement("div"); result.className = "result"; result.tabIndex = -1;
    result.append(element("p","Demande enregistrée dans le CRM de l’atelier."),element("h3",priority));
    const items = document.createElement("ul");
    sheets[priority].forEach(tip => items.append(element("li",tip)));
    const print = element("button","Imprimer ma fiche"); print.className = "button"; print.type = "button";
    print.addEventListener("click", () => window.print());
    result.append(items,print); slot.replaceChildren(result); result.focus();
  }
  function mountInline() {
    slot.replaceChildren(byId("inline-form").content.cloneNode(true));
    const form = byId("request-form");
    form.addEventListener("focusin",startForm);
    form.addEventListener("input",() => { currentRequest = null; });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const button = form.querySelector("button");
      if (button.disabled) return;
      button.disabled = true;
      const status = form.querySelector(".status");
      status.textContent = "Enregistrement…";
      currentRequest ||= crypto.randomUUID();
      const values = Object.fromEntries(new FormData(form));
      try {
        await submitData("inscriptions",{...values,request_id:currentRequest,session:choice === "yes" ? localId() : null,source:choice === "yes" ? channel() : null});
        showResult(values.priority);
      } catch {
        status.textContent = "L’enregistrement n’a pas pu être confirmé. Vous pouvez réessayer avec ces mêmes informations.";
        button.disabled = false;
      }
    });
  }
  function mountPublic() {
    let url = null;
    try { url = new URL(config.notionFormUrl); } catch { /* Configuration incomplète. */ }
    if (!url || url.protocol !== "https:" || !/(^|\.)(notion\.so|notion\.site|notion\.com)$/.test(url.hostname)) {
      slot.replaceChildren(element("h3","Formulaire en préparation"),element("p","Le formulaire de l’atelier ouvrira dès que le CRM de la classe sera relié."));
      return;
    }
    const link = element("a","Ouvrir le formulaire de test");
    link.className = "button primary"; link.href = url.href; link.rel = "noreferrer";
    link.addEventListener("click",startForm);
    slot.replaceChildren(element("h3","Votre demande de test"),element("p","Quatre champs : nom de test, agence fictive, e-mail de test et priorité. Votre fiche apparaît sur l’écran de confirmation."),link);
  }
  if (integrated) mountInline(); else mountPublic();
})();
