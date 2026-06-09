/* =========================================================================
   i18n runtime — HU (default) / EN / DE
   ========================================================================= */
"use strict";

(function () {
  const SUPPORTED = ["hu", "en", "de"];
  const STORAGE_KEY = "nm.lang";
  const DEFAULT_LANG = "hu";

  // Centralised translation table. Strings may contain {name}-style placeholders
  // resolved by t(). HTML is allowed when applied via data-i18n-html.
  const T = {
    /* ===== Top bar ===== */
    "topbar.title":           { hu: "Számmaszk · Képszerkesztő",       en: "Number Mask · Image Editor",      de: "Zahlenmaske · Bildeditor" },
    "topbar.home":            { hu: "Kezdőlap",                         en: "Home",                            de: "Startseite" },
    "topbar.steps.label":     { hu: "Munkafolyamat lépései",            en: "Workflow steps",                  de: "Workflow-Schritte" },
    "topbar.step.mask":       { hu: "Maszk",                            en: "Mask",                            de: "Maske" },
    "topbar.step.cut":        { hu: "Vágás",                            en: "Cut",                             de: "Schnitt" },
    "topbar.step.fill":       { hu: "Kitöltés",                         en: "Fill",                            de: "Füllen" },
    "topbar.step.export":     { hu: "Exportálás",                       en: "Export",                          de: "Exportieren" },
    "topbar.help":            { hu: "Használati útmutató",              en: "User guide",                      de: "Bedienungsanleitung" },
    "topbar.export_png":      { hu: "PNG exportálása",                  en: "Export PNG",                      de: "PNG exportieren" },
    "topbar.lang":            { hu: "Nyelv",                            en: "Language",                        de: "Sprache" },

    /* ===== Panel 1 — Mask ===== */
    "panel.mask.title":       { hu: "Maszk",                            en: "Mask",                            de: "Maske" },
    "panel.mask.sub":         { hu: "Add meg a számot és a vászon méretét", en: "Set the number and canvas size", de: "Zahl und Leinwandgröße festlegen" },
    "panel.mask.number":      { hu: "Szám",                             en: "Number",                          de: "Zahl" },
    "panel.mask.width":       { hu: "Szélesség (px)",                   en: "Width (px)",                      de: "Breite (px)" },
    "panel.mask.height":      { hu: "Magasság (px)",                    en: "Height (px)",                     de: "Höhe (px)" },
    "panel.mask.padding":     { hu: "Margó",                            en: "Padding",                         de: "Rand" },
    "panel.mask.render":      { hu: "Maszk készítése",                  en: "Render mask",                     de: "Maske erstellen" },

    /* ===== Panel 2 — Cut ===== */
    "panel.cut.title":        { hu: "Vágás régiókra",                   en: "Cut into regions",                de: "In Regionen schneiden" },
    "panel.cut.sub":          { hu: "Rajzolj vonalakat, amelyek elvágják a számot", en: "Draw lines that slice the number", de: "Zeichne Linien, die die Zahl zerteilen" },
    "panel.cut.tool":         { hu: "Eszköz",                           en: "Tool",                            de: "Werkzeug" },
    "panel.cut.tool.draw":    { hu: "Vágás",                            en: "Cut",                             de: "Schnitt" },
    "panel.cut.tool.draw.title": { hu: "Vágóvonal rajzolása (L)",       en: "Draw cut line (L)",               de: "Schnittlinie zeichnen (L)" },
    "panel.cut.tool.select":  { hu: "Kiválasztás",                      en: "Select",                          de: "Auswählen" },
    "panel.cut.tool.select.title": { hu: "Régió kiválasztása (V)",      en: "Select region (V)",               de: "Region auswählen (V)" },
    "panel.cut.line_width":   { hu: "Vonalvastagság (px)",              en: "Line width (px)",                 de: "Linienstärke (px)" },
    "panel.cut.lines_count":  { hu: "{n} vonal",                        en: "{n} line(s)",                     de: "{n} Linie(n)" },
    "panel.cut.toggle.hide":  { hu: "Vonalak elrejtése",                en: "Hide lines",                      de: "Linien ausblenden" },
    "panel.cut.toggle.show":  { hu: "Vonalak megjelenítése",            en: "Show lines",                      de: "Linien anzeigen" },
    "panel.cut.undo":         { hu: "Visszavonás",                      en: "Undo",                            de: "Rückgängig" },
    "panel.cut.undo.title":   { hu: "Utolsó vonal visszavonása (Ctrl+Z)", en: "Undo last line (Ctrl+Z)",       de: "Letzte Linie rückgängig (Strg+Z)" },
    "panel.cut.clear":        { hu: "Törlés",                           en: "Clear",                           de: "Leeren" },
    "panel.cut.compute":      { hu: "Régiók kiszámítása",               en: "Compute regions",                 de: "Regionen berechnen" },
    "panel.cut.line.delete":  { hu: "Vonal törlése",                    en: "Delete line",                     de: "Linie löschen" },
    "panel.cut.thickness":    { hu: "Vastagság",                        en: "Thickness",                       de: "Stärke" },

    /* ===== Panel 3 — Style ===== */
    "panel.style.title":      { hu: "Stílus",                           en: "Style",                           de: "Stil" },
    "panel.style.sub":        { hu: "Háttér és számhatások",            en: "Background & number effects",     de: "Hintergrund & Zahleffekte" },
    "style.bg.title":         { hu: "Háttér",                           en: "Background",                      de: "Hintergrund" },
    "style.bg.type":          { hu: "Háttér típus",                     en: "Background type",                 de: "Hintergrundtyp" },
    "style.bg.transparent":   { hu: "Átlátszó",                         en: "Transparent",                     de: "Transparent" },
    "style.bg.transparent.title": { hu: "A számon kívüli rész átlátszó marad", en: "Outside the number stays transparent", de: "Außerhalb der Zahl bleibt transparent" },
    "style.bg.color":         { hu: "Szín",                             en: "Color",                           de: "Farbe" },
    "style.bg.color.title":   { hu: "Tömör színű háttér",               en: "Solid color background",          de: "Einfarbiger Hintergrund" },
    "style.bg.image":         { hu: "Kép",                              en: "Image",                           de: "Bild" },
    "style.bg.image.hint":    { hu: "(opcionális, a háttérre kerül)",   en: "(optional, on top of background)", de: "(optional, über dem Hintergrund)" },
    "style.bg.image.none":    { hu: "— nincs —",                        en: "— none —",                        de: "— keines —" },
    "style.bg.upload":        { hu: "Új háttérkép feltöltése",          en: "Upload new background image",     de: "Neues Hintergrundbild hochladen" },
    "style.bg.upload.title":  { hu: "Új háttérkép feltöltése és kiválasztása", en: "Upload and pick a new background image", de: "Neues Hintergrundbild hochladen und auswählen" },
    "style.bg.mode":          { hu: "Illesztési mód",                   en: "Fit mode",                        de: "Anpassen" },
    "style.bg.mode.cover":    { hu: "Kitöltés",                         en: "Cover",                           de: "Cover" },
    "style.bg.mode.contain":  { hu: "Befoglalás",                       en: "Contain",                         de: "Contain" },
    "style.bg.mode.stretch":  { hu: "Nyújtás",                          en: "Stretch",                         de: "Strecken" },
    "style.shadow.title":     { hu: "Vetett árnyék",                    en: "Drop shadow",                     de: "Schlagschatten" },
    "style.glow.title":       { hu: "Ragyogás",                         en: "Glow",                            de: "Schein" },
    "style.offset_x":         { hu: "X eltolás",                        en: "X offset",                        de: "X-Versatz" },
    "style.offset_y":         { hu: "Y eltolás",                        en: "Y offset",                        de: "Y-Versatz" },
    "style.shadow.blur":      { hu: "Elmosás (lágyítja az árnyékot)",   en: "Blur (softens the shadow)",       de: "Weichzeichnung (mildert den Schatten)" },
    "style.glow.blur":        { hu: "Terjedés / elmosás",               en: "Spread / blur",                   de: "Streuung / Weichzeichnung" },
    "style.color":            { hu: "Szín",                             en: "Color",                           de: "Farbe" },
    "style.opacity":          { hu: "Átlátszatlanság",                  en: "Opacity",                         de: "Deckkraft" },

    /* ===== Panel 4 — Texts ===== */
    "panel.texts.title":      { hu: "Szövegek",                         en: "Texts",                           de: "Texte" },
    "panel.texts.sub":        { hu: "Opcionális — felirat, dátum, név…", en: "Optional — labels, dates, names…", de: "Optional — Beschriftung, Datum, Name…" },
    "panel.texts.add":        { hu: "Új szöveg hozzáadása",             en: "Add a new text",                  de: "Neuen Text hinzufügen" },
    "panel.texts.count":      { hu: "{n} szöveg",                       en: "{n} text(s)",                     de: "{n} Text(e)" },
    "text.content":           { hu: "Tartalom",                         en: "Content",                         de: "Inhalt" },
    "text.placeholder":       { hu: "Írj ide…",                         en: "Type here…",                      de: "Hier eingeben…" },
    "text.size":              { hu: "Méret",                            en: "Size",                            de: "Größe" },
    "text.fill":              { hu: "Kitöltés",                         en: "Fill",                            de: "Füllung" },
    "text.fill.color":        { hu: "Tömör szín",                       en: "Solid color",                     de: "Volltonfarbe" },
    "text.fill.image":        { hu: "Kép maszk",                        en: "Image mask",                      de: "Bildmaske" },
    "text.delete":            { hu: "Szöveg törlése",                   en: "Delete text",                     de: "Text löschen" },
    "text.empty":             { hu: "(üres)",                           en: "(empty)",                         de: "(leer)" },

    /* ===== Canvas area ===== */
    "canvas.empty.title":     { hu: "Még nincs maszk",                  en: "No mask yet",                     de: "Noch keine Maske" },
    "canvas.empty.hint":      { hu: "Add meg a számot a bal oldalon, és kattints a <b>Maszk készítése</b> gombra.", en: "Set the number on the left, then click <b>Render mask</b>.", de: "Gib links die Zahl ein und klicke auf <b>Maske erstellen</b>." },
    "canvas.tool.draw":       { hu: "Vágás",                            en: "Cut",                             de: "Schnitt" },
    "canvas.tool.select":     { hu: "Kiválasztás",                      en: "Select",                          de: "Auswählen" },
    "canvas.tool.undo":       { hu: "Visszavonás",                      en: "Undo",                            de: "Rückgängig" },
    "canvas.rendering":       { hu: "Előnézet renderelése…",            en: "Rendering preview…",              de: "Vorschau wird erstellt…" },
    "canvas.status.ready":    { hu: "Kész.",                            en: "Ready.",                          de: "Bereit." },

    /* ===== Right sidebar ===== */
    "tab.regions":            { hu: "Régiók",                           en: "Regions",                         de: "Regionen" },
    "tab.images":             { hu: "Képek",                            en: "Images",                          de: "Bilder" },
    "region.label":           { hu: "{n}. régió",                       en: "Region {n}",                      de: "Region {n}" },
    "regions.empty":          { hu: "A régiók a vágás<br/>kiszámítása után jelennek meg.", en: "Regions appear after you<br/>compute cuts.", de: "Regionen erscheinen, sobald die<br/>Schnitte berechnet wurden." },
    "regions.select_all":     { hu: "Mind kijelölése",                  en: "Select all",                      de: "Alle auswählen" },
    "regions.select_all.title": { hu: "Minden régió kijelölése (Ctrl+A)", en: "Select all regions (Ctrl+A)",   de: "Alle Regionen auswählen (Strg+A)" },
    "regions.ctrl_hint":      { hu: "Ctrl+klikk: több",                 en: "Ctrl+click: multi",               de: "Strg+Klick: mehrere" },
    "regions.ctrl_hint.title": { hu: "Tartsd lenyomva a Ctrl-t a többszörös kijelöléshez", en: "Hold Ctrl to select multiple regions", de: "Strg gedrückt halten, um mehrere Regionen auszuwählen" },
    "regions.multi.count":    { hu: "{n} régió kijelölve",              en: "{n} region(s) selected",          de: "{n} Region(en) ausgewählt" },
    "regions.multi.count_lbl": { hu: "régió kijelölve",                  en: "region(s) selected",              de: "Region(en) ausgewählt" },
    "regions.multi.fill":     { hu: "Kitöltés egy képpel",              en: "Fill with one image",             de: "Mit einem Bild füllen" },
    "regions.multi.clear":    { hu: "Kijelölés törlése (Esc)",          en: "Clear selection (Esc)",           de: "Auswahl aufheben (Esc)" },

    "images.dropzone":        { hu: "<b>Húzd ide a képeket</b>, vagy kattints a feltöltéshez", en: "<b>Drop images</b> here or click to upload", de: "<b>Bilder hierher ziehen</b> oder zum Hochladen klicken" },
    "images.dropzone.formats": { hu: "PNG, JPG, WebP — maximum 64 MB",  en: "PNG, JPG, WebP — up to 64 MB",    de: "PNG, JPG, WebP — bis zu 64 MB" },

    /* ===== Region-fill modal ===== */
    "modal.fill.title":       { hu: "Régió kitöltése",                  en: "Fill region",                     de: "Region füllen" },
    "modal.fill.group_count": { hu: "({n} régió egyben)",               en: "({n} regions together)",          de: "({n} Regionen zusammen)" },
    "modal.close":            { hu: "Bezárás",                          en: "Close",                           de: "Schließen" },
    "modal.fill.hint.drag":   { hu: "Húzás: kép mozgatása",             en: "Drag: move image",                de: "Ziehen: Bild verschieben" },
    "modal.fill.hint.scroll": { hu: "görgő: kép zoom",                  en: "scroll: image zoom",              de: "Mausrad: Bild-Zoom" },
    "modal.fill.hint.ctrl":   { hu: "+görgő: régió zoom",               en: "+scroll: region zoom",            de: "+Mausrad: Region-Zoom" },
    "modal.fill.image":       { hu: "Kép",                              en: "Image",                           de: "Bild" },
    "modal.fill.upload":      { hu: "Új kép feltöltése",                en: "Upload new image",                de: "Neues Bild hochladen" },
    "modal.fill.region_view": { hu: "Régió nézet",                      en: "Region view",                     de: "Regionsansicht" },
    "modal.fill.region_view.hint": { hu: "(zoom — nem érinti a képet)", en: "(zoom — doesn't affect the image)", de: "(Zoom — verändert das Bild nicht)" },
    "modal.fill.pos_size":    { hu: "Pozíció és méret",                 en: "Position & scale",                de: "Position & Größe" },
    "modal.fill.pos_size.hint": { hu: "(a kép)",                        en: "(of the image)",                  de: "(des Bildes)" },
    "modal.fill.reset":       { hu: "Alapra (középre, 50%)",            en: "Reset (centered, 50%)",           de: "Zurücksetzen (zentriert, 50%)" },
    "modal.fill.reset.title": { hu: "Középre, a régió ~50%-án",         en: "Centered, ~50% of the region",    de: "Zentriert, ca. 50% der Region" },
    "modal.fill.unassign":    { hu: "Kép eltávolítása a régióból",      en: "Remove image from region",        de: "Bild aus Region entfernen" },
    "modal.fill.cancel":      { hu: "Mégse",                            en: "Cancel",                          de: "Abbrechen" },
    "modal.fill.apply":       { hu: "Alkalmaz",                         en: "Apply",                           de: "Anwenden" },
    "modal.fill.apply_multi": { hu: "Alkalmaz mind a {n} régióra",      en: "Apply to all {n} regions",        de: "Auf alle {n} Regionen anwenden" },
    "modal.fill.image.none":  { hu: "— válassz képet —",                en: "— select image —",                de: "— Bild wählen —" },
    "modal.loading.region":   { hu: "Régió betöltése…",                 en: "Loading region…",                 de: "Region wird geladen…" },
    "modal.loading.regions":  { hu: "Régiók betöltése…",                en: "Loading regions…",                de: "Regionen werden geladen…" },
    "modal.loading.image":    { hu: "{name} betöltése…",                en: "Loading {name}…",                 de: "{name} wird geladen…" },
    "modal.loading.uploading": { hu: "{name} feltöltése…",              en: "Uploading {name}…",               de: "{name} wird hochgeladen…" },
    "modal.loading.upload_modal": { hu: "{name} betöltése a modalba…",  en: "Loading {name} into the modal…",  de: "{name} wird in den Dialog geladen…" },

    /* ===== Toasts / statuses ===== */
    "status.boot":            { hu: "Adj meg egy számot a bal oldalon, majd kattints a <b>Maszk készítése</b> gombra.", en: "Type a number on the left, then click <b>Render mask</b>.", de: "Gib links eine Zahl ein und klicke auf <b>Maske erstellen</b>." },
    "status.session_loaded":  { hu: "Meglévő munkamenet betöltve.",     en: "Loaded existing session.",        de: "Bestehende Sitzung geladen." },
    "status.mask_loaded":     { hu: "Maszk betöltve. Rajzolj vágásokat, majd kattints a <b>Régiók kiszámítása</b> gombra.", en: "Mask loaded. Draw cuts, then click <b>Compute regions</b>.", de: "Maske geladen. Zeichne Schnitte und klicke dann auf <b>Regionen berechnen</b>." },
    "status.mask_rendering":  { hu: "Maszk renderelése…",               en: "Rendering mask…",                 de: "Maske wird erstellt…" },
    "status.mask_ready":      { hu: "A maszk elkészült. Rajzolj vágóvonalakat, majd kattints a <b>Régiók kiszámítása</b> gombra.", en: "Mask is ready. Draw cut lines, then click <b>Compute regions</b>.", de: "Maske ist fertig. Zeichne Schnittlinien und klicke dann auf <b>Regionen berechnen</b>." },
    "status.computing":       { hu: "Régiók kiszámítása…",              en: "Computing regions…",              de: "Regionen werden berechnet…" },
    "status.regions_done":    { hu: "{n} régió — kattints egyre a képpel való kitöltéshez.", en: "{n} regions — click one to fill it with an image.", de: "{n} Regionen — klicke auf eine, um sie mit einem Bild zu füllen." },
    "status.no_regions":      { hu: "Nem keletkezett régió. Próbálj kevesebb vagy más vágóvonalakat.", en: "No regions formed. Try fewer or different cut lines.", de: "Keine Regionen entstanden. Versuche weniger oder andere Schnittlinien." },

    "toast.enter_number":     { hu: "Először add meg a számot.",        en: "Enter a number first.",           de: "Zuerst eine Zahl eingeben." },
    "toast.render_mask_first": { hu: "Először készítsd el a maszkot.",  en: "Render the mask first.",          de: "Zuerst die Maske erstellen." },
    "toast.mask_failed":      { hu: "A maszk készítése sikertelen",     en: "Failed to render mask",           de: "Maske erstellen fehlgeschlagen" },
    "toast.mask_done":        { hu: "Maszk elkészült.",                 en: "Mask rendered.",                  de: "Maske erstellt." },
    "toast.regions_found":    { hu: "{n} régió található.",             en: "Found {n} regions.",              de: "{n} Regionen gefunden." },
    "toast.click_region":     { hu: "Kattints egy színes régió belsejébe.", en: "Click inside a colored region.", de: "Klicke in eine farbige Region." },
    "toast.upload_failed":    { hu: "A feltöltés sikertelen",           en: "Upload failed",                   de: "Hochladen fehlgeschlagen" },
    "toast.upload_wait":      { hu: "{name} feltöltése — kérlek várj, amíg renderelődik…", en: "Uploading {name} — please wait while it renders…", de: "{name} wird hochgeladen — bitte warten, bis es gerendert ist…" },
    "toast.upload_render":    { hu: "Előnézet renderelése: {name}…",    en: "Rendering preview for {name}…",   de: "Vorschau für {name} wird erstellt…" },
    "toast.upload_ready":     { hu: "{name} kész.",                     en: "{name} is ready.",                de: "{name} ist bereit." },
    "toast.uploaded_n":       { hu: "{n} kép feltöltve.",               en: "Uploaded {n} image(s).",          de: "{n} Bild(er) hochgeladen." },
    "toast.image_uploaded":   { hu: "Kép feltöltve.",                   en: "Image uploaded.",                 de: "Bild hochgeladen." },
    "toast.assign_failed":    { hu: "A hozzárendelés sikertelen",       en: "Assignment failed",               de: "Zuweisung fehlgeschlagen" },
    "toast.assigned_region":  { hu: "Kép hozzárendelve a {n}. régióhoz", en: "Image assigned to region {n}",   de: "Bild der Region {n} zugewiesen" },
    "toast.region_cleared":   { hu: "{n}. régió törölve.",              en: "Region {n} cleared.",             de: "Region {n} geleert." },
    "toast.region_updated":   { hu: "{n}. régió frissítve.",            en: "Region {n} updated.",             de: "Region {n} aktualisiert." },
    "toast.pick_image":       { hu: "Először válassz vagy tölts fel egy képet.", en: "Pick or upload an image first.", de: "Wähle zuerst ein Bild aus oder lade eines hoch." },
    "toast.multi.assigning":  { hu: "Hozzárendelés {n} régióhoz…",      en: "Assigning to {n} regions…",       de: "Wird {n} Regionen zugewiesen…" },
    "toast.multi.assigned":   { hu: "{n} régió frissítve egyetlen képpel.", en: "Updated {n} regions with one image.", de: "{n} Regionen mit einem Bild aktualisiert." },
    "toast.multi.assign_err": { hu: "Hiba a hozzárendelés közben.",     en: "Error during assignment.",        de: "Fehler beim Zuweisen." },
    "toast.multi.unassigning": { hu: "{n} régió ürítése…",              en: "Clearing {n} regions…",           de: "{n} Regionen werden geleert…" },
    "toast.multi.unassigned": { hu: "{n} régió törölve.",               en: "{n} regions cleared.",            de: "{n} Regionen geleert." },
    "toast.bg.image_set":     { hu: "Háttérkép beállítva.",             en: "Background image set.",           de: "Hintergrundbild gesetzt." },
    "toast.export.rendering": { hu: "Teljes felbontású exportálás renderelése — kérlek várj…", en: "Rendering full-resolution export — please wait…", de: "Volle Auflösung wird erstellt — bitte warten…" },
    "toast.export.ready":     { hu: "Az exportálás kész.",              en: "Export ready.",                   de: "Export bereit." },
    "toast.export.failed":    { hu: "Az exportálás sikertelen",         en: "Export failed",                   de: "Export fehlgeschlagen" },
    "toast.text.added":       { hu: "Szöveg hozzáadva.",                en: "Text added.",                     de: "Text hinzugefügt." },
    "toast.text.add_failed":  { hu: "Nem sikerült hozzáadni.",          en: "Could not add.",                  de: "Konnte nicht hinzugefügt werden." },

    /* In-card "Uploading…" / "Failed" labels and "N helyen" image card meta */
    "image.uploading":        { hu: "Feltöltés…",                       en: "Uploading…",                      de: "Hochladen…" },
    "image.failed":           { hu: "Sikertelen",                       en: "Failed",                          de: "Fehlgeschlagen" },
    "image.used_n":           { hu: "{n} helyen",                       en: "{n} use(s)",                      de: "{n}-mal verwendet" },

    "btn.loading":            { hu: "Folyamatban…",                     en: "Working…",                        de: "Wird ausgeführt…" },

    /* ===== Help modal ===== */
    "help.title":             { hu: "Használati útmutató",              en: "User guide",                      de: "Bedienungsanleitung" },
    "help.greeting":          { hu: "Üdvözöllek!",                      en: "Welcome!",                        de: "Willkommen!" },
    "help.intro":             { hu: "Itt egy gyors recept, hogyan készíts egy szám-alakú képkollázst:", en: "Here's a quick recipe to make a number-shaped photo collage:", de: "Hier ist eine kurze Anleitung für eine zahlenförmige Foto-Collage:" },
    "help.optional":          { hu: "opcionális",                       en: "optional",                        de: "optional" },
    "help.step.1.title":      { hu: "Maszk készítése",                  en: "Render the mask",                 de: "Maske erstellen" },
    "help.step.1.desc":       { hu: "Bal oldalt írd be a <b>számot</b>, állítsd a vászonméretet, majd nyomd meg a <b>Maszk készítése</b> gombot.", en: "On the left, type the <b>number</b>, set the canvas size, then click <b>Render mask</b>.", de: "Gib links die <b>Zahl</b> ein, stelle die Leinwandgröße ein und klicke auf <b>Maske erstellen</b>." },
    "help.step.2.title":      { hu: "Vágás",                            en: "Cut",                             de: "Schneiden" },
    "help.step.2.desc":       { hu: "A <b>Vágás</b> eszközzel <b>klikk + húzd</b> a vonalakat. Ezek vágják szét a számot régiókra. A vonal sorára kattintva utólag is mozgatható, törölhető vagy átméretezhető.", en: "With the <b>Cut</b> tool, <b>click + drag</b> lines. They slice the number into regions. Click a line's row later to move, delete, or resize it.", de: "Mit dem <b>Schnitt</b>-Werkzeug <b>klicken und ziehen</b>. Die Linien zerteilen die Zahl in Regionen. Klicke später auf eine Linie in der Liste, um sie zu verschieben, zu löschen oder ihre Stärke zu ändern." },
    "help.step.3.title":      { hu: "Régiók kiszámítása",               en: "Compute regions",                 de: "Regionen berechnen" },
    "help.step.3.desc":       { hu: "Kattints a <b>Régiók kiszámítása</b> gombra — minden vágott rész egy színes régió lesz a jobb oldalon.", en: "Click <b>Compute regions</b> — every sliced piece becomes a colored region on the right.", de: "Klicke auf <b>Regionen berechnen</b> — jedes Stück wird zu einer farbigen Region rechts." },
    "help.step.4.title":      { hu: "Képek feltöltése",                 en: "Upload images",                   de: "Bilder hochladen" },
    "help.step.4.desc":       { hu: "A jobb oldali <b>Képek</b> fülre <b>húzd</b> a fájlokat, vagy kattints a feltöltés mezőre. Több képet is feltölthetsz egyszerre.", en: "Drag files onto the <b>Images</b> tab on the right, or click the upload field. Multiple files at once are fine.", de: "Ziehe Dateien in die <b>Bilder</b>-Lasche rechts oder klicke in das Upload-Feld. Mehrere Dateien gleichzeitig sind möglich." },
    "help.step.5.title":      { hu: "Régiók kitöltése",                 en: "Fill regions",                    de: "Regionen füllen" },
    "help.step.5.desc":       { hu: "Válts <b>Kiválasztás</b> eszközre, kattints egy régióra. A felugró ablakban <b>válassz képet</b>, igazítsd csúszkával / húzással / görgővel, és nyomj <b>Alkalmaz</b>-t.", en: "Switch to the <b>Select</b> tool and click a region. In the dialog, <b>pick an image</b>, adjust with sliders / drag / scroll, then press <b>Apply</b>.", de: "Wechsle zum <b>Auswählen</b>-Werkzeug und klicke eine Region an. Im Dialog ein <b>Bild auswählen</b>, mit Schiebereglern / Ziehen / Mausrad anpassen und <b>Anwenden</b>." },
    "help.step.6.title":      { hu: "Stílus",                           en: "Style",                           de: "Stil" },
    "help.step.6.desc":       { hu: "A bal oldali <b>Stílus</b> panelben adj a számnak <b>hátteret</b>, <b>vetett árnyékot</b> vagy <b>ragyogást</b>. Élőben látod a változást a vásznon.", en: "In the left <b>Style</b> panel, give the number a <b>background</b>, <b>drop shadow</b>, or <b>glow</b>. Changes preview live on the canvas.", de: "Gib der Zahl im linken <b>Stil</b>-Panel einen <b>Hintergrund</b>, <b>Schlagschatten</b> oder <b>Schein</b>. Änderungen erscheinen live auf der Leinwand." },
    "help.step.7.title":      { hu: "Szövegek",                         en: "Texts",                           de: "Texte" },
    "help.step.7.desc":       { hu: "A <b>Szövegek</b> panelben <b>Új szöveg hozzáadása</b>. A lista egy sorára kattintva szerkesztheted: tartalom, méret, <b>tömör szín</b> vagy <b>kép maszkkal kitöltve</b>, plusz saját <b>árnyék</b> + <b>ragyogás</b>. A vásznon kiválasztva <b>húzással</b> mozgathatod, és bármikor törölhető.", en: "In the <b>Texts</b> panel, <b>Add a new text</b>. Click a row to edit: content, size, <b>solid color</b> or <b>image-mask fill</b>, plus its own <b>shadow</b> + <b>glow</b>. Select it on the canvas to <b>drag</b> into place; delete anytime.", de: "Im <b>Texte</b>-Panel <b>Neuen Text hinzufügen</b>. Klicke eine Zeile zum Bearbeiten an: Inhalt, Größe, <b>Volltonfarbe</b> oder <b>Bildmaske</b> sowie eigener <b>Schatten</b> und <b>Schein</b>. Auf der Leinwand kannst du den ausgewählten Text per <b>Drag</b> verschieben und jederzeit löschen." },
    "help.step.8.title":      { hu: "Exportálás",                       en: "Export",                          de: "Exportieren" },
    "help.step.8.desc":       { hu: "Jobb felül a <b>PNG exportálása</b> gomb — a kész képet azonnal letölti a böngésződ.", en: "Top right, click <b>Export PNG</b> — your browser downloads the finished image immediately.", de: "Oben rechts auf <b>PNG exportieren</b> klicken — der Browser lädt das fertige Bild sofort herunter." },
    "help.tips.title":        { hu: "Gyors tippek",                     en: "Quick tips",                      de: "Schnelle Tipps" },
    "help.tip.undo":          { hu: "<kbd>Ctrl</kbd>+<kbd>Z</kbd> — utolsó vonal visszavonása", en: "<kbd>Ctrl</kbd>+<kbd>Z</kbd> — undo last line", de: "<kbd>Strg</kbd>+<kbd>Z</kbd> — letzte Linie rückgängig" },
    "help.tip.tools":         { hu: "<kbd>V</kbd> / <kbd>L</kbd> — Kiválasztás / Vágás eszköz", en: "<kbd>V</kbd> / <kbd>L</kbd> — Select / Cut tool", de: "<kbd>V</kbd> / <kbd>L</kbd> — Auswählen / Schnitt-Werkzeug" },
    "help.tip.delete":        { hu: "<kbd>Del</kbd> — kijelölt vonal vagy szöveg törlése", en: "<kbd>Del</kbd> — delete selected line or text", de: "<kbd>Entf</kbd> — ausgewählte Linie oder Text löschen" },
    "help.tip.multi":         { hu: "<kbd>Ctrl</kbd>+klikk régiókon → <b>több kijelölése</b>, majd <b>Kitöltés egy képpel</b> → egy kép tölti ki mindet", en: "<kbd>Ctrl</kbd>+click on regions → <b>multi-select</b>, then <b>Fill with one image</b> → one image fills them all", de: "<kbd>Strg</kbd>+Klick auf Regionen → <b>Mehrfachauswahl</b>, dann <b>Mit einem Bild füllen</b> → ein Bild füllt alle" },
    "help.tip.select_all":    { hu: "<kbd>Ctrl</kbd>+<kbd>A</kbd> — minden régió kijelölése", en: "<kbd>Ctrl</kbd>+<kbd>A</kbd> — select all regions", de: "<kbd>Strg</kbd>+<kbd>A</kbd> — alle Regionen auswählen" },
    "help.tip.region_zoom":   { hu: "<kbd>Ctrl</kbd>+görgő a régió-modálban — régió nézet zoom", en: "<kbd>Ctrl</kbd>+scroll in the region modal — viewport zoom", de: "<kbd>Strg</kbd>+Mausrad im Regionsdialog — Ansicht-Zoom" },
    "help.tip.text_drag":     { hu: "Szöveget a vásznon kijelölve <b>húzással</b> mozgathatsz", en: "Select a text on the canvas and <b>drag</b> to move it", de: "Markiere einen Text auf der Leinwand und <b>ziehe</b>, um ihn zu verschieben" },
    "help.tip.reuse":         { hu: "Ugyanaz a kép több régióban, azonos pozícióval → összefüggő kompozit", en: "Same image on multiple regions with the same position → seamless composite", de: "Dasselbe Bild in mehreren Regionen mit derselben Position → nahtloser Komposit" },
    "help.start":             { hu: "Kezdjük!",                         en: "Let's go!",                       de: "Los geht's!" },

    /* Brand fallback (used only if logo.png + svg both fail) */
    "brand.fallback":         { hu: "Képszerkesztő",                    en: "Image Editor",                    de: "Bildeditor" },
  };

  // ----- Runtime -----
  function currentLang() {
    let l = null;
    try { l = localStorage.getItem(STORAGE_KEY); } catch (_) {}
    if (!SUPPORTED.includes(l)) {
      const nav = (navigator.language || "").slice(0, 2).toLowerCase();
      l = SUPPORTED.includes(nav) ? nav : DEFAULT_LANG;
    }
    return l;
  }

  function t(key, params) {
    const lang = currentLang();
    const entry = T[key];
    let s = (entry && (entry[lang] ?? entry[DEFAULT_LANG])) || key;
    if (params) {
      for (const k of Object.keys(params)) {
        s = s.split("{" + k + "}").join(String(params[k]));
      }
    }
    return s;
  }

  function applyI18n(root) {
    root = root || document;
    root.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
    root.querySelectorAll("[data-i18n-html]").forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
    root.querySelectorAll("[data-i18n-title]").forEach((el) => { el.title = t(el.dataset.i18nTitle); });
    root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    root.querySelectorAll("[data-i18n-aria-label]").forEach((el) => { el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel)); });
    if (root === document) {
      const lang = currentLang();
      document.documentElement.lang = lang;
      document.title = t("topbar.title");
      // Mark active button in the segmented language switcher
      document.querySelectorAll(".lang-btn").forEach((b) => {
        const on = b.dataset.lang === lang;
        b.classList.toggle("active", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      // Legacy <select id="langPicker"> still gets synced if present
      const sel = document.getElementById("langPicker");
      if (sel && sel.tagName === "SELECT") sel.value = lang;
    }
  }

  function setLanguage(lang) {
    if (!SUPPORTED.includes(lang)) lang = DEFAULT_LANG;
    try { localStorage.setItem(STORAGE_KEY, lang); } catch (_) {}
    applyI18n();
    // Let app.js know so it can re-render dynamic lists (region rows, text cards, etc.)
    window.dispatchEvent(new CustomEvent("i18n:changed", { detail: { lang } }));
  }

  // Public surface
  window.i18n = {
    t,
    apply: applyI18n,
    setLanguage,
    getLanguage: currentLang,
    supported: SUPPORTED.slice(),
  };

  // Auto-apply on DOM ready (script is loaded before app.js but DOM may not be parsed)
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => applyI18n());
  } else {
    applyI18n();
  }
})();
