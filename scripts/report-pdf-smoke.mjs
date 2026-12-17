import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { inspectPlanningPresentation } from "./planning-presentation-smoke.mjs";

export async function runReportPdfSmoke({ evaluate, command, sleep, origin, context, waitForMap, setZoom, capture, resultDir, planningReview }) {
  const url = origin + "/#/dzialki?ctx=" + context;
  const assertions = [];
  const click = id => evaluate("document.getElementById(" + JSON.stringify("dzialki-" + id) + ").click()");
  const mapMenu = () => evaluate(`(()=>{const el=document.querySelector('.dzialki-map'),r=el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:r.left+r.width/2,clientY:r.top+70}));})()`);
  const clickWithProgress = id => evaluate(`(() => {
    document.getElementById(${JSON.stringify("dzialki-" + id)}).click();
    const notice = document.querySelector('.dzialki-report-notice');
    return !notice.hidden && notice.dataset.state === 'progress' ? notice.querySelector('span').textContent : '';
  })()`);
  const report = () => evaluate(`(()=>({
    parcels:document.querySelectorAll('[id^="dzialki-pdf-remove-parcel-"]').length,
    maps:document.querySelectorAll('[id^="dzialki-pdf-remove-map-"]').length,
    text:document.querySelector('#dzialki-pdf-status').textContent,
    saveDisabled:document.querySelector('#dzialki-pdf-save').disabled,
  }))()`);
  const notice = () => evaluate(`(() => {
    const map = document.querySelector('.dzialki-map'), card = document.querySelector('.dzialki-report-notice');
    const a = map.getBoundingClientRect(), b = card.getBoundingClientRect();
    return { hidden: card.hidden, state: card.dataset.state, text: card.querySelector('span').textContent,
      outsideMap: !map.contains(card), centered: Math.abs(a.x + a.width / 2 - b.x - b.width / 2) < 1
        && Math.abs(a.y + a.height / 2 - b.y - b.height / 2) < 1 };
  })()`);
  async function waitFor(predicate) {
    for (let i = 0; i < 80; i++) {
      const state = await report();
      if (predicate(state)) return state;
      await sleep(250);
    }
    throw new Error("Brak oczekiwanego wyniku raportu PDF: " + (await report()).text);
  }
  await command("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: resultDir });
  await command("Page.navigate", { url });
  await waitForMap(origin);
  await setZoom();
  const empty = await report();
  const coverage = await evaluate(`(async () => {
    const { captureReportMap } = await import("/js/modules/dzialki/report-snapshot.js");
    const frame = document.createElement("section");
    frame.style.cssText = "position:fixed;left:0;top:0;width:100px;height:80px;";
    document.body.append(frame);
    const signal = new AbortController().signal;
    function tile(z, planningLayer, base = false) {
      const pane = document.createElement("div");
      pane.className = "leaflet-pane" + (base ? " leaflet-tile-pane" : "");
      pane.style.zIndex = z;
      const tile = document.createElement("canvas");
      tile.className = "leaflet-tile leaflet-tile-loaded";
      tile.width = 100;
      tile.height = 80;
      tile.style.cssText = "position:absolute;left:0;top:0;width:100px;height:80px";
      if (planningLayer) tile.dataset.reportPlanningLayer = planningLayer;
      pane.append(tile);
      frame.append(pane);
      return tile;
    }
    function fill(tile, x, y, width, height, color) {
      const ctx = tile.getContext("2d");
      ctx.fillStyle = color;
      ctx.fillRect(x, y, width, height);
    }
    try {
      fill(tile(200, null, true), 0, 0, 100, 80, "#fff");
      const mpzp = tile(400, "mpzp");
      const layer = document.createElement("div");
      layer.className = "leaflet-layer";
      layer.style.opacity = "0.6";
      mpzp.replaceWith(layer);
      layer.append(mpzp);
      mpzp.style.opacity = "0";
      mpzp.dataset.tileState = "loaded";
      mpzp.dataset.planningPending = "false";
      const noPlan = await captureReportMap(frame, signal);
      fill(mpzp, 5, 5, 25, 30, "#f00");
      mpzp.dataset.tileState = "loading";
      mpzp.dataset.planningPending = "true";
      const pendingPlan = await captureReportMap(frame, signal);
      mpzp.dataset.tileState = "loaded";
      mpzp.dataset.planningPending = "false";
      fill(tile(401, "pogAdopted"), 50, 5, 30, 30, "#cce");
      const plan = await captureReportMap(frame, signal);
      const cover = tile(425);
      fill(cover, 0, 0, 40, 40, "#fff");
      const ownership = await captureReportMap(frame, signal);
      const network = tile(445);
      fill(network, 10, 10, 5, 10, "#0000ff");
      network.style.filter = "brightness(0)";
      const withNetwork = await captureReportMap(frame, signal);
      const popupPane = document.createElement("div");
      popupPane.className = "leaflet-pane leaflet-popup-pane";
      popupPane.innerHTML = '<div class="leaflet-popup" style="position:absolute;left:45px;top:40px;width:50px"><div class="leaflet-popup-content-wrapper"><div class="leaflet-popup-content" style="margin:0">MPZP</div></div></div>';
      frame.append(popupPane);
      const progress = document.createElement("div");
      progress.style.cssText = "position:absolute;left:0;top:40px;width:10px;height:10px;background:red";
      progress.textContent = "Zapisywanie widoku mapy…";
      frame.append(progress);
      const popupMap = await captureReportMap(frame, signal);
      const screenshot = new Image();
      screenshot.src = withNetwork.image;
      await screenshot.decode();
      const painted = document.createElement("canvas");
      painted.width = screenshot.width;
      painted.height = screenshot.height;
      const paintedContext = painted.getContext("2d");
      paintedContext.drawImage(screenshot, 0, 0);
      const pixel = [...paintedContext.getImageData(24, 24, 1, 1).data];
      screenshot.src = plan.image;
      await screenshot.decode();
      paintedContext.drawImage(screenshot, 0, 0);
      const mpzpPixel = [...paintedContext.getImageData(32, 32, 1, 1).data];
      screenshot.src = popupMap.image;
      await screenshot.decode();
      paintedContext.drawImage(screenshot, 0, 0);
      const popupText = [...paintedContext.getImageData(92, 82, 72, 32).data].some((value, i) => i % 4 === 0 && value < 170);
      const progressPixel = [...paintedContext.getImageData(4, 88, 1, 1).data];
      return { empty: noPlan.visiblePlanningLayers, visible: plan.visiblePlanningLayers,
        covered: ownership.visiblePlanningLayers, pending: pendingPlan.visiblePlanningLayers,
        mpzpPixel, pixel, popupText, progressPixel };
    } finally { frame.remove(); }
  })()`);
  assertions.push(
    { name: "Legenda korzysta z widocznego MPZP i POG, a pomija pusty lub zasłonięty raster",
      pass: JSON.stringify(coverage.empty) === "[]" && JSON.stringify(coverage.visible) === '["mpzp","pogAdopted"]'
        && JSON.stringify(coverage.covered) === '["pogAdopted"]' },
    { name: "Gotowy MPZP jest zapisany z przezroczystością warstwy mimo zatrzymanego pojawiania się kafelka",
      pass: coverage.pending.length === 0 && coverage.mpzpPixel.join(",") === "255,102,102,255" },
    { name: "PNG raportu zachowuje filtr kontrastu warstwy", pass: coverage.pixel.join(",") === "0,0,0,255" },
    { name: "PNG raportu zawiera treść popupu i pomija komunikat zapisu", pass: coverage.popupText && coverage.progressPixel.join(",") === "255,255,255,255" },
  );
  await mapMenu();
  const parcelProgress = await clickWithProgress("menu-add-parcel");
  const parcel = await waitFor(state => state.parcels === 1);
  const parcelNotice = await notice();
  await evaluate(`(()=>{const toggle = el => {el.checked=true;el.dispatchEvent(new Event('change',{bubbles:true}));};
    toggle(document.querySelector('[data-planning-layer="mpzp"]'));toggle(document.querySelector('[data-thematic-layer="kiut"]'));
    const note=document.createElement('p');note.textContent='TEST OFFLINE - dane fikcyjne';document.querySelector('.dzialki-header').append(note);})()`);
  await sleep(1700);
  await evaluate(`(()=>{const el=document.querySelector('.dzialki-map'),r=el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2}));})()`);
  for (let i = 0; i < 40 && !await evaluate("!!document.querySelector('.leaflet-popup .dzialki-planning-popup [data-state=ready], .leaflet-popup .dzialki-planning-popup [data-state=empty]')"); i++) await sleep(250);
  assertions.push({ name: "Otwarty popup z planowaniem jest gotowy do dodania widoku",
    pass: !!await evaluate("document.querySelector('.leaflet-popup .dzialki-planning-popup')") });
  const previousMpzpState = await evaluate(`(() => {
    const status = document.querySelector('[data-planning-status="mpzp"]');
    const previous = status.dataset.state;
    status.dataset.state = "loading";
    return previous;
  })()`);
  await mapMenu();
  const mapProgress = await clickWithProgress("menu-add-map");
  const waiting = await report();
  const waitingNotice = await notice();
  assertions.push({ name: "Zapis czeka na MPZP przed dodaniem widoku",
    pass: waiting.maps === 0 && /Czekam na warstwy mapy.*MPZP/.test(waiting.text)
      && mapProgress === waiting.text && waitingNotice.centered && waitingNotice.state === "progress" });
  await evaluate(`document.querySelector('[data-planning-status="mpzp"]').dataset.state = ${JSON.stringify(previousMpzpState)}`);
  const captured = await waitFor(state => state.maps === 1);
  const mapNotice = await notice();
  await capture("pdf-map-confirmation.png");
  const unchangedImage = await evaluate(`(async () => {
    const { captureReportMap } = await import('/js/modules/dzialki/report-snapshot.js');
    const map = document.querySelector('.dzialki-map');
    const notice = document.querySelector('.dzialki-report-notice');
    if (notice.hidden) return false;
    const signal = new AbortController().signal;
    const shown = await captureReportMap(map, signal);
    notice.style.visibility = 'hidden';
    try { return shown.image === (await captureReportMap(map, signal)).image; }
    finally { notice.style.visibility = ''; }
  })()`);
  const dismissedSuccess = await evaluate(`new Promise(resolve => {
    const notice = document.querySelector('.dzialki-report-notice');
    if (notice.hidden) { resolve(true); return; }
    const observer = new MutationObserver(() => { if (notice.hidden) { observer.disconnect(); resolve(true); } });
    observer.observe(notice, { attributeFilter: ['hidden'] });
    setTimeout(() => { observer.disconnect(); resolve(notice.hidden); }, 4500);
  })`);
  await evaluate(`(async () => {
    const map = document.querySelector('.dzialki-map');
    map.getBoundingClientRect = () => new DOMRect();
    try {
      document.getElementById('dzialki-pdf-add-map').click();
      const deadline = Date.now() + 5000;
      while (document.querySelector('.dzialki-report-notice').dataset.state === 'progress' && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    } finally { delete map.getBoundingClientRect; }
  })()`);
  await waitFor(state => state.text.startsWith("Nie udało się zapisać widoku mapy"));
  const errorNotice = await notice();
  await click("report-dismiss");
  const dismissedError = (await notice()).hidden;
  let planning = null;
  const expectedMaps = planningReview ? 2 : 3;
  if (planningReview) {
    planning = await inspectPlanningPresentation({ evaluate, command, sleep, capture });
    assertions.push(...planning.assertions);
    await click("pdf-add-map");
    await waitFor(state => state.maps === expectedMaps);
  } else {
    await evaluate(`(() => {
      for (const [selector, checked] of [['[data-planning-layer="mpzp"]', false],
        ['[data-thematic-layer="kiut"]', false], ['[data-thematic-layer="ownership"]', true]]) {
        const input = document.querySelector(selector);
        input.checked = checked;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    })()`);
    for (let i = 0; i < 40 && !await evaluate("document.querySelector('.dzialki-ownership-shape')"); i++) await sleep(250);
    assertions.push({ name: "Widok własności zawiera fikcyjny poligon grupy rejestrowej",
      pass: !!await evaluate("document.querySelector('.dzialki-ownership-shape')") });
    await evaluate(`(() => {
      const fixture = document.createElement('p');
      fixture.id = 'fixture-map-report-limit';
      fixture.dataset.reportLayer = 'Testowa warstwa';
      fixture.dataset.state = 'incomplete';
      fixture.textContent = 'Testowa warstwa nie zwróciła kafelka.';
      document.querySelector('[data-report-layer]').parentElement.append(fixture);
    })()`);
    await click("pdf-add-map");
    await waitFor(state => state.maps === 2);
    const warning = await notice();
    assertions.push({ name: "Ograniczenie zapisu jest widoczne na środku mapy i przy zapisanym widoku",
      pass: warning.state === "warning" && warning.centered && warning.outsideMap && warning.text.includes("nie zwróciła kafelka")
        && await evaluate("!document.getElementById('dzialki-pdf-limits').hidden && document.getElementById('dzialki-pdf-snapshots').textContent.includes('Testowa warstwa')") });
    await capture("pdf-warning-in-app.png");
    await evaluate("document.getElementById('fixture-map-report-limit').remove()");
    await evaluate(`document.querySelector('.dzialki-ownership-shape').ownerSVGElement.classList
      .add('dzialki-thematic-tile-ownership-wrosip')`);
    await click("pdf-add-map");
    const skipped = await waitFor(state => state.text.includes("Użyj obrazów mapy i legendy"));
    assertions.push({ name: "WroSIP kieruje do importu obrazów bez dodawania samych konturów", pass: skipped.maps === 2
      && await evaluate("!document.getElementById('dzialki-report-ownership-files').hidden") });
    await capture("pdf-ownership-files-notice.png");
    await click("report-ownership-files");
    await evaluate(`(async () => {
      for (const [id,label,w,h] of [["map","Fikcyjna mapa własności",500,290],["legend","Fikcyjna legenda",330,100]]) {
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff"; ctx.fillRect(0,0,w,h);
        ctx.fillStyle = "#f4d45e"; ctx.fillRect(12,40,w/2-12,h-52);
        ctx.fillStyle = "#6db3bd"; ctx.fillRect(w/2,40,w/2-12,h-52);
        ctx.strokeStyle = "#194a91"; ctx.lineWidth = 3; ctx.strokeRect(35,47,w/2-60,h-67);
        ctx.font = "22px sans-serif"; ctx.fillStyle = "#172b3a"; ctx.fillText(label,12,30);
        const blob = await new Promise(resolve => canvas.toBlob(resolve));
        const data = new DataTransfer();
        data.items.add(new File([blob], id + ".png", {type:"image/png"}));
        const input = document.getElementById("dzialki-pdf-ownership-" + id);
        input.files = data.files;
        input.dispatchEvent(new Event("change",{bubbles:true}));
      }
    })()`);
    await capture("pdf-ownership-files-form.png");
    await click("pdf-ownership-add");
    const imported = await waitFor(state => state.maps === expectedMaps);
    assertions.push({ name: "Obrazy mapy i legendy trafiają razem do raportu", pass: imported.text.includes("mapę własności z legendą")
      && await evaluate("document.getElementById('dzialki-pdf-snapshots').textContent.includes('Mapa własności WroSIP')") });
  }
  await evaluate("document.querySelector('[data-module-link=\"rcn\"]').click()");
  await evaluate("document.querySelector('[data-module-link=\"dzialki\"]').click()");
  await waitForMap(origin);
  const restored = await report();
  await evaluate("document.querySelector('.dzialki-pdf').scrollIntoView({block:'nearest'})");
  await capture("pdf-draft.png");
  await click("pdf-save");
  let filename;
  let pdf;
  for (let i = 0; i < 80; i++) {
    filename = (await readdir(resultDir)).find(name => /^raport-nieruchomosc-\d{4}-\d{2}-\d{2}\.pdf$/.test(name));
    if (filename) {
      pdf = await readFile(join(resultDir, filename)).catch(() => null);
      if (pdf?.subarray(-30).includes(Buffer.from("%%EOF"))) break;
    }
    await sleep(250);
  }
  await click("pdf-remove-map-0");
  const removed = await report();
  await click("pdf-clear");
  const cleared = await report();
  await command("Emulation.setDeviceMetricsOverride", { width: 390, height: 600, deviceScaleFactor: 1, mobile: true });
  await sleep(400);
  await evaluate("document.querySelector('.dzialki-pdf').scrollIntoView({block:'nearest'})");
  await capture("pdf-mobile.png");
  const mobile = await evaluate("({viewport:innerWidth,body:document.documentElement.scrollWidth})");
  await click("pdf-add-map");
  await waitFor(state => state.maps === 1);
  const mobileNotice = await notice();
  await command("Page.reload");
  await waitForMap(origin);
  const reloaded = await report();
  assertions.push(
    { name: "Pusta lista nie eksportuje dokumentu", pass: empty.saveDisabled },
    { name: "Menu mapy dodaje działkę po danych punktu", pass: parcel.parcels === 1 },
    { name: "Zapisano widok mapy z warstwami", pass: captured.maps === 1 && captured.text === "Dodano widok mapy do raportu." },
    { name: "Menu PPM pokazuje postęp i potwierdzenie na środku mapy", pass:
      parcelProgress === "Pobieranie danych działki do raportu…" && parcelNotice.state === "success"
      && parcelNotice.centered && !parcelNotice.hidden && parcelNotice.text === parcel.text
      && /^Czekam na warstwy mapy.*MPZP/.test(mapProgress) && mapNotice.state === "success"
      && mapNotice.centered && !mapNotice.hidden && mapNotice.text === captured.text },
    { name: "Komunikat nie zmienia obrazu mapy i potwierdzenie znika automatycznie", pass:
      mapNotice.outsideMap && unchangedImage && dismissedSuccess },
    { name: "Błąd zapisu można zamknąć z mapy", pass:
      !errorNotice.hidden && errorNotice.state === "error" && errorNotice.centered && dismissedError },
    { name: "Zmiana zakładki zachowuje działkę i obrazy", pass: restored.parcels === 1 && restored.maps === expectedMaps },
    { name: "Przeglądarka pobrała prawidłowy plik PDF", pass: !!pdf && pdf.subarray(0, 5).toString() === "%PDF-" && pdf.subarray(-30).includes(Buffer.from("%%EOF")) },
    { name: "Usunięcie pozycji i wyczyszczenie listy", pass: removed.maps === expectedMaps - 1 && removed.parcels === 1 && cleared.saveDisabled },
    { name: "390 px bez poziomego przewijania strony, komunikat wyśrodkowany", pass:
      mobile.body <= mobile.viewport + 1 && !mobileNotice.hidden && mobileNotice.centered },
    { name: "Odświeżenie usuwa roboczy raport", pass: reloaded.parcels === 0 && reloaded.maps === 0 && reloaded.saveDisabled },
  );
  return { assertions, filename, bytes: pdf?.length ?? 0, captured, mobile, planning };
}
