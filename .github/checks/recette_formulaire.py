"""Vérifie une inscription fictive sur la landing publiée, depuis un navigateur vierge."""

import os
import shutil
import time
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen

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
chrome_dir = os.environ.get("CHROMEWEBDRIVER")
driver = Path(chrome_dir, "chromedriver") if chrome_dir else None
driver_path = str(driver) if driver and driver.is_file() else shutil.which("chromedriver")
browser = webdriver.Chrome(service=Service(executable_path=driver_path), options=options)
browser.set_page_load_timeout(45)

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
    with urlopen(endpoint, timeout=40) as health:
        final_host = urlsplit(health.geturl()).hostname
        assert health.status == 200 and final_host != "accounts.google.com", "Le service demande une connexion Google."
        print(f"Application Web accessible anonymement (HTTP {health.status}).")
    assert browser.get_cookie("passation_session_v1") is None
    browser.find_element(By.CSS_SELECTOR, '[data-choice="no"]').click()
    assert browser.find_element(By.ID, "request-form").is_displayed()
    assert browser.get_cookie("passation_choix_v1")["value"] == "no"
    assert browser.get_cookie("passation_session_v1") is None

    browser.find_element(By.ID, "manage").click()
    browser.find_element(By.CSS_SELECTOR, '[data-choice="yes"]').click()
    wait.until(lambda d: d.get_cookie("passation_session_v1"))
    browser.find_element(By.ID, "hero-cta").click()
    browser.find_element(By.NAME, "name").send_keys(ALIAS)
    Select(browser.find_element(By.NAME, "agency")).select_by_visible_text("Studio Onde")
    browser.find_element(By.NAME, "email").send_keys("controle@example.test")
    Select(browser.find_element(By.NAME, "priority")).select_by_visible_text("Licence logicielle")
    browser.find_element(By.CSS_SELECTOR, '#request-form [type="submit"]').click()
    wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, "#form-slot .result"))
    result = browser.find_element(By.CSS_SELECTOR, "#form-slot .result")
    assert "Demande enregistrée dans le CRM de l’atelier." in result.text
    assert result.find_element(By.TAG_NAME, "h3").text == "Licence logicielle"
    assert len(result.find_elements(By.TAG_NAME, "li")) == 3
    print(f"Inscription confirmée par le formulaire public pour {ALIAS}. Canal de mesure : test.")
except Exception:
    messages = browser.find_elements(By.CSS_SELECTOR, "#form-slot .status")
    print("État affiché par la landing :", messages[0].text if messages else "aucun message dans le formulaire")
    raise
finally:
    browser.quit()
