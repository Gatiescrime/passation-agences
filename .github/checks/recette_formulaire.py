"""Vérifie une inscription fictive sur la landing publiée, depuis un navigateur vierge."""

import os
import json
import shutil
import time
from pathlib import Path
from urllib.parse import urlsplit

from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import Select, WebDriverWait


PAGE = "https://gatiescrime.github.io/passation-agences/"
RUN_ID = os.environ["GITHUB_RUN_ID"]
ALIAS = f"TEST-PUBLIC-{RUN_ID}"
options = webdriver.ChromeOptions()
options.add_argument("--headless=new")
options.add_argument("--disable-dev-shm-usage")
options.add_argument("--window-size=1280,900")
options.add_argument("--force-prefers-reduced-motion")
options.set_capability("goog:loggingPrefs", {"performance": "ALL"})
chrome_dir = os.environ.get("CHROMEWEBDRIVER")
driver = Path(chrome_dir, "chromedriver") if chrome_dir else None
driver_path = str(driver) if driver and driver.is_file() else shutil.which("chromedriver")
browser = webdriver.Chrome(service=Service(executable_path=driver_path), options=options)
browser.set_page_load_timeout(45)

def click_visible(selector):
    element = browser.find_element(By.CSS_SELECTOR, selector)
    browser.execute_script("arguments[0].scrollIntoView({block:'center',behavior:'instant'});", element)
    WebDriverWait(browser, 12).until(lambda d: d.execute_script(
        "const e=arguments[0],r=e.getBoundingClientRect(); "
        "return e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));", element))
    element.click()


def confirm_public_access(endpoint):
    original = browser.current_window_handle
    browser.switch_to.new_window("tab")
    try:
        for attempt in range(9):
            browser.get(endpoint + "?controle=" + RUN_ID + "-" + str(attempt))
            headings = browser.find_elements(By.CSS_SELECTOR, "h1, h2, [role=heading]")
            message = " ".join(h.text for h in headings).lower()
            blocked = ("you need access" in message or "access denied" in browser.title.lower()
                       or "besoin d'une autorisation" in message or urlsplit(browser.current_url).hostname == "accounts.google.com")
            if not blocked:
                print("Ouverture publique de l’application Web acceptée par Google.")
                return
            if attempt < 8:
                time.sleep(15)
        raise RuntimeError("Google demande encore une autorisation à un visiteur anonyme.")
    finally:
        browser.close()
        browser.switch_to.window(original)


try:
    for attempt in range(6):
        browser.get(f"{PAGE}?utm_source=test&recette={RUN_ID}-{attempt}")
        if browser.find_elements(By.ID, "request-form"):
            break
        if attempt == 5:
            raise RuntimeError("La version publique ne présente pas le formulaire intégré.")
        time.sleep(8)

    wait = WebDriverWait(browser, 65)
    endpoint = browser.execute_script("return window.PASSATION.sheetsWebAppUrl;")
    assert urlsplit(endpoint).hostname == "script.google.com"
    confirm_public_access(endpoint)
    assert browser.get_cookie("passation_session_v1") is None
    click_visible('[data-choice="no"]')
    assert browser.find_element(By.ID, "request-form").is_displayed()
    assert browser.get_cookie("passation_choix_v1")["value"] == "no"
    assert browser.get_cookie("passation_session_v1") is None

    click_visible("#manage")
    click_visible('[data-choice="yes"]')
    wait.until(lambda d: d.get_cookie("passation_session_v1"))
    click_visible("#hero-cta")
    browser.find_element(By.NAME, "name").send_keys(ALIAS)
    Select(browser.find_element(By.NAME, "agency")).select_by_visible_text("Studio Onde")
    browser.find_element(By.NAME, "email").send_keys("controle@example.test")
    Select(browser.find_element(By.NAME, "priority")).select_by_visible_text("Licence logicielle")
    click_visible('#request-form [type="submit"]')
    wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, "#form-slot .result"))
    result = browser.find_element(By.CSS_SELECTOR, "#form-slot .result")
    assert "Demande enregistrée dans le CRM de l’atelier." in result.text
    assert result.find_element(By.TAG_NAME, "h3").text == "Licence logicielle"
    assert len(result.find_elements(By.TAG_NAME, "li")) == 3
    print(f"Inscription confirmée par le formulaire public pour {ALIAS}. Canal de mesure : test.")
except Exception:
    messages = browser.find_elements(By.CSS_SELECTOR, "#form-slot .status")
    print("État affiché par la landing :", messages[0].text if messages else "aucun message dans le formulaire")
    for entry in browser.get_log("performance"):
        event = json.loads(entry["message"])["message"]
        if event["method"] != "Network.responseReceived":
            continue
        response = event["params"]["response"]
        host = urlsplit(response["url"]).hostname or ""
        if host in {"script.google.com", "accounts.google.com"} or host.endswith(".googleusercontent.com"):
            print("Réponse du service :", host, response["status"])
    endpoint = browser.execute_script("return window.PASSATION && window.PASSATION.sheetsWebAppUrl;")
    if endpoint and urlsplit(endpoint).hostname == "script.google.com":
        browser.switch_to.new_window("tab")
        browser.get(endpoint)
        print("Ouverture de l’application Web :", urlsplit(browser.current_url).hostname, browser.title[:140])
        paragraphs = browser.find_elements(By.CSS_SELECTOR, "h1, h2, [role=heading], #af-error-container")
        print("Titres de la page Google :", [p.text[:120] for p in paragraphs if p.text][:3])
    raise
finally:
    browser.quit()
