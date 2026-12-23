// Toon fouten zichtbaar op het scherm (handig als de preview leeg blijft)
function showFatalError(message) {

    let box = document.getElementById("fatalError");

    if (!box) {
        box = document.createElement("div");
        box.id = "fatalError";
        box.style.cssText =
            "position:fixed;top:0;left:0;right:0;z-index:9999;padding:12px 16px;" +
            "background:#FF3B30;color:#fff;font:14px/1.4 -apple-system,Arial,sans-serif;";
        document.body.appendChild(box);
    }

    box.textContent = "Er ging iets mis: " + message;
}

window.addEventListener("error", (event) => showFatalError(event.message));

window.addEventListener("unhandledrejection", (event) =>
    showFatalError(event.reason?.message || String(event.reason))
);

// Bevestigingsvenster (geeft true terug als de gebruiker bevestigt)
function confirmDialog(title, message, confirmLabel = "Verwijderen") {

    return new Promise(resolve => {

        const overlay = document.createElement("div");
        overlay.className = "dialog-overlay";

        const dialog = document.createElement("div");
        dialog.className = "dialog";
        dialog.setAttribute("role", "alertdialog");
        dialog.setAttribute("aria-modal", "true");

        const heading = document.createElement("h3");
        heading.textContent = title;

        const text = document.createElement("p");
        text.textContent = message;

        const buttons = document.createElement("div");
        buttons.className = "dialog-actions";

        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.textContent = "Annuleren";

        const confirm = document.createElement("button");
        confirm.type = "button";
        confirm.className = "dialog-danger";
        confirm.textContent = confirmLabel;

        function close(result) {
            document.removeEventListener("keydown", onKey);
            overlay.remove();
            resolve(result);
        }

        function onKey(event) {
            if (event.key === "Escape") close(false);
        }

        cancel.addEventListener("click", () => close(false));
        confirm.addEventListener("click", () => close(true));

        // Buiten het venster klikken = annuleren
        overlay.addEventListener("mousedown", (event) => {
            if (event.target === overlay) close(false);
        });

        document.addEventListener("keydown", onKey);

        buttons.append(cancel, confirm);
        dialog.append(heading, text, buttons);
        overlay.appendChild(dialog);
        document.body.appendChild(overlay);

        // Veiligste keuze krijgt de focus
        cancel.focus();
    });
}

const SUPABASE_URL = "https://htosmpfdnbbtiwzolxmk.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_tuNr9rTCU1HRk61p2uBeog_DOSZjREL";

// Mailmelding bij een nieuwe registratie (via Web3Forms, gratis).
// 1. Ga naar https://web3forms.com en maak een "Access Key" met je eigen e-mailadres.
// 2. Plak de sleutel hieronder. Hij mag publiek zijn.
const NOTIFY_ACCESS_KEY = "JOUW_WEB3FORMS_SLEUTEL";

// Komt de gebruiker via de "wachtwoord vergeten"-mail binnen? Dat staat in de url.
const URL_AT_LOAD = window.location.hash + window.location.search;
let recoveryMode = /type=recovery/.test(URL_AT_LOAD);
const recoveryLinkExpired = /error_code=otp_expired|error=access_denied/.test(URL_AT_LOAD);

// Adres van de app zelf (zonder #... of ?...)
function appUrl() {
    return window.location.origin + window.location.pathname;
}

const supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
);

const calendarDays = document.getElementById("calendarDays");
const monthYear = document.getElementById("monthYear");
const selectedDateText = document.getElementById("selectedDate");

let currentDate = new Date();
let selectedDate = new Date();
let weekStart = getMonday(selectedDate);

// Alle maaltijden, gegroepeerd per datum: { "2026-12-23": [{ id, name, description }] }
let meals = {};

// Stock (inventaris), geladen bij het starten
let fridge = [];

// Namen van gezinsleden per gebruikers-id
let familyNames = new Map();

let currentView = "calendar";

// ==============================
// DATUMFUNCTIES
// ==============================

function dateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function getMonday(date) {
    const monday = new Date(date);
    monday.setHours(12, 0, 0, 0);

    const day = monday.getDay();
    const difference = day === 0 ? -6 : 1 - day;

    monday.setDate(monday.getDate() + difference);

    return monday;
}

function formatDate(date) {
    return date.toLocaleDateString("nl-BE", {
        weekday: "long",
        day: "numeric",
        month: "long"
    });
}

function formatShortDate(date) {
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");

    return `${day}/${month}`;
}

const MONTHS_SHORT = [
    "jan", "feb", "mrt", "apr", "mei", "jun",
    "jul", "aug", "sep", "okt", "nov", "dec"
];

// ISO-weeknummer (week 1 = week met de eerste donderdag van het jaar)
function getWeekNumber(date) {

    const d = new Date(Date.UTC(
        date.getFullYear(), date.getMonth(), date.getDate()
    ));

    const dayNumber = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNumber);

    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));

    return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

// bv. "21 – 27 dec 2026"
function formatWeekRange(start, end) {

    const sameYear = start.getFullYear() === end.getFullYear();
    const sameMonth = sameYear && start.getMonth() === end.getMonth();

    const startMonth = MONTHS_SHORT[start.getMonth()];
    const endMonth = MONTHS_SHORT[end.getMonth()];

    if (sameMonth) {
        return `${start.getDate()} – ${end.getDate()} ${endMonth} ${end.getFullYear()}`;
    }

    if (sameYear) {
        return `${start.getDate()} ${startMonth} – ${end.getDate()} ${endMonth} ${end.getFullYear()}`;
    }

    return `${start.getDate()} ${startMonth} ${start.getFullYear()} – ` +
           `${end.getDate()} ${endMonth} ${end.getFullYear()}`;
}

// "Deze week", "Volgende week", "3 weken geleden", ...
function relativeWeekLabel(start) {

    const diff = Math.round(
        (start - getMonday(new Date())) / (7 * 86400000)
    );

    if (diff === 0) return "Deze week";
    if (diff === 1) return "Volgende week";
    if (diff === -1) return "Vorige week";
    if (diff > 1) return `Over ${diff} weken`;

    return `${-diff} weken geleden`;
}

// "12 dec" (met jaartal als het niet dit jaar is)
function formatDayMonth(dateString) {

    const date = new Date(dateString + "T12:00:00");
    const year = date.getFullYear() === new Date().getFullYear()
        ? ""
        : " " + date.getFullYear();

    return `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}${year}`;
}

// "vandaag", "gisteren", "3 weken geleden", ...
function relativeDays(dateString) {

    const today = new Date();
    today.setHours(12, 0, 0, 0);

    const date = new Date(dateString + "T12:00:00");
    const days = Math.round((today - date) / 86400000);

    if (days <= 0) return "vandaag";
    if (days === 1) return "gisteren";
    if (days < 14) return `${days} dagen geleden`;
    if (days < 60) return `${Math.floor(days / 7)} weken geleden`;

    return `${Math.floor(days / 30)} maanden geleden`;
}

// ==============================
// LINKS
// ==============================

// Geeft een nette http(s)-url terug, "" bij leeg, of null als ongeldig
function normalizeUrl(value) {

    const text = (value || "").trim();

    if (!text) return "";

    const withProtocol = /^https?:\/\//i.test(text)
        ? text
        : "https://" + text;

    try {
        const url = new URL(withProtocol);

        if (url.protocol !== "http:" && url.protocol !== "https:") {
            return null;
        }

        if (!url.hostname.includes(".")) {
            return null;
        }

        return url.href;

    } catch {
        return null;
    }
}

// Klikbare link onder een maaltijd (of null als er geen geldige url is)
function createMealLink(url) {

    const safeUrl = normalizeUrl(url);

    if (!safeUrl) return null;

    const link = document.createElement("a");
    link.className = "meal-link";
    link.href = safeUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "🔗 " + new URL(safeUrl).hostname.replace(/^www\./, "");

    return link;
}

// ==============================
// FOTO'S
// ==============================

const PHOTO_BUCKET = "meal-photos";

// pad in storage -> tijdelijke (ondertekende) url om te tonen
let photoUrls = {};

async function ensurePhotoUrl(path) {

    if (!path || photoUrls[path]) return;

    const { data, error } = await supabaseClient.storage
        .from(PHOTO_BUCKET)
        .createSignedUrl(path, 86400);

    if (error) {
        console.error("Foto-url ophalen mislukt:", error);
        return;
    }

    photoUrls[path] = data.signedUrl;
}

// Urls van alle foto's in één keer ophalen
async function loadPhotoUrls() {

    const paths = new Set();

    Object.values(meals).forEach(list =>
        list.forEach(meal => meal.image && paths.add(meal.image))
    );

    recipes.forEach(recipe => recipe.image && paths.add(recipe.image));

    if (paths.size === 0) return;

    const { data, error } = await supabaseClient.storage
        .from(PHOTO_BUCKET)
        .createSignedUrls([...paths], 86400);

    if (error) {
        console.error("Foto's laden mislukt:", error);
        return;
    }

    data.forEach(item => {
        if (item.signedUrl) {
            photoUrls[item.path] = item.signedUrl;
        }
    });
}

// Foto verkleinen (max 1280 px) zodat ze weinig opslagruimte innemen
function resizeImage(file, maxSize = 1280, quality = 0.82) {

    return new Promise((resolve, reject) => {

        const objectUrl = URL.createObjectURL(file);
        const image = new Image();

        image.onload = () => {

            URL.revokeObjectURL(objectUrl);

            const scale = Math.min(
                1,
                maxSize / Math.max(image.width, image.height)
            );

            const canvas = document.createElement("canvas");
            canvas.width = Math.round(image.width * scale);
            canvas.height = Math.round(image.height * scale);

            canvas.getContext("2d").drawImage(
                image, 0, 0, canvas.width, canvas.height
            );

            canvas.toBlob(blob => {
                if (blob) resolve(blob);
                else reject(new Error("Foto kon niet verwerkt worden"));
            }, "image/jpeg", quality);
        };

        image.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error("Foto kon niet gelezen worden"));
        };

        image.src = objectUrl;
    });
}

// Geeft het pad in storage terug, of null als het mislukt
async function uploadPhoto(file) {

    try {
        const blob = await resizeImage(file);
        const path = `${currentFamily.id}/${crypto.randomUUID()}.jpg`;

        const { error } = await supabaseClient.storage
            .from(PHOTO_BUCKET)
            .upload(path, blob, { contentType: "image/jpeg" });

        if (error) throw error;

        await ensurePhotoUrl(path);

        return path;

    } catch (error) {
        console.error("Foto uploaden mislukt:", error);
        alert("Foto uploaden mislukt: " + error.message);
        return null;
    }
}

async function removePhoto(path) {

    if (!path) return;

    await supabaseClient.storage.from(PHOTO_BUCKET).remove([path]);

    delete photoUrls[path];
}

// Foto enkel wissen als geen enkele maaltijd of recept ze nog gebruikt
async function deletePhotoIfUnused(path) {

    if (!path) return;

    const { data, error } = await supabaseClient
        .from("meals")
        .select("id")
        .eq("image_path", path)
        .limit(1);

    if (error) {
        console.error(error);
        return;
    }

    if (data.length === 0) {
        await removePhoto(path);
    }
}

// Foto tonen in een kaart (null als er geen foto is)
function createMealPhoto(path) {

    const url = path ? photoUrls[path] : null;

    if (!url) return null;

    const link = document.createElement("a");
    link.className = "meal-photo-link";
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";

    const image = document.createElement("img");
    image.className = "meal-photo";
    image.src = url;
    image.alt = "";
    image.loading = "lazy";

    link.appendChild(image);

    return link;
}

// Fotoknop: een icoon dat na het kiezen een klein voorbeeld wordt
function createPhotoPicker(initialPath = "") {

    let path = initialPath || "";
    let file = null;
    let previewUrl = null;

    const wrapper = document.createElement("div");
    wrapper.className = "chip-wrap";

    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.style.display = "none";

    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "icon-chip";
    chip.title = "Foto toevoegen";
    chip.setAttribute("aria-label", "Foto toevoegen");

    const icon = document.createElement("span");
    icon.className = "chip-icon";
    icon.textContent = "📷";

    const image = document.createElement("img");
    image.alt = "";

    chip.append(icon, image);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "chip-remove";
    removeButton.textContent = "✕";
    removeButton.title = "Foto verwijderen";
    removeButton.setAttribute("aria-label", "Foto verwijderen");

    wrapper.append(chip, removeButton, input);

    function refresh() {

        if (previewUrl) {
            URL.revokeObjectURL(previewUrl);
            previewUrl = null;
        }

        let source = "";

        if (file) {
            previewUrl = URL.createObjectURL(file);
            source = previewUrl;
        } else if (path && photoUrls[path]) {
            source = photoUrls[path];
        }

        if (source) {
            image.src = source;
        } else {
            image.removeAttribute("src");
        }

        chip.classList.toggle("has-photo", Boolean(source));
        chip.title = source ? "Foto wijzigen" : "Foto toevoegen";
        removeButton.style.display = source ? "flex" : "none";
    }

    chip.addEventListener("click", () => input.click());

    input.addEventListener("change", () => {
        file = input.files[0] || null;
        refresh();
    });

    removeButton.addEventListener("click", () => {
        file = null;
        path = "";
        input.value = "";
        refresh();
    });

    refresh();

    return {
        element: wrapper,
        getValue: () => ({ file, path }),
        setPath(newPath) {
            path = newPath || "";
            file = null;
            input.value = "";
            refresh();
        },
        setFile(newFile) {
            file = newFile || null;
            path = "";
            input.value = "";
            refresh();
        }
    };
}

// Linkveld: een icoon dat bij aantikken een invoerveld wordt
function createLinkField(id = "", initialValue = "") {

    let forceOpen = false;

    const wrapper = document.createElement("div");
    wrapper.className = "link-field";

    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "icon-chip";
    chip.title = "Link toevoegen";
    chip.setAttribute("aria-label", "Link toevoegen");

    const icon = document.createElement("span");
    icon.className = "chip-icon";
    icon.textContent = "🔗";
    chip.appendChild(icon);

    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "url";
    input.placeholder = "Link, bv. www.recepten.be/lasagne";
    input.value = initialValue || "";
    if (id) input.id = id;

    function refresh() {
        const open = forceOpen || input.value.trim() !== "";
        chip.style.display = open ? "none" : "flex";
        input.style.display = open ? "block" : "none";
        wrapper.classList.toggle("open", open);
    }

    function open() {
        forceOpen = true;
        refresh();
        input.focus();
    }

    chip.addEventListener("click", open);

    // Leeg veld + focus kwijt: terug naar het icoon
    input.addEventListener("blur", () => {
        if (input.value.trim() === "") {
            forceOpen = false;
            refresh();
        }
    });

    wrapper.append(chip, input);
    refresh();

    return {
        element: wrapper,
        getValue: () => input.value,
        setValue(value) {
            input.value = value || "";
            forceOpen = false;
            refresh();
        },
        focus: open
    };
}

// Link- en fotoknop naast elkaar
function createExtrasRow(linkField, photoPicker, extra) {

    const row = document.createElement("div");
    row.className = "extras-row";
    row.append(linkField.element, photoPicker.element);

    if (extra) row.appendChild(extra);

    return row;
}

// Vinkje "Ook toevoegen aan recepten"
function createRecipeCheckbox() {

    const label = document.createElement("label");
    label.className = "check-row";

    const box = document.createElement("input");
    box.type = "checkbox";

    const text = document.createElement("span");
    text.textContent = "Toevoegen aan recepten";

    label.append(box, text);

    return {
        element: label,
        isChecked: () => box.checked,
        reset: () => { box.checked = false; }
    };
}

// Soort maaltijd: ontbijt, middageten, avondeten of tussendoortje
const MEAL_TYPES = [
    ["ontbijt", "Ontbijt", "🥐"],
    ["middageten", "Middageten", "🥪"],
    ["avondeten", "Avondeten", "🍝"],
    ["tussendoortje", "Tussendoortje", "🍎"]
];

function mealTypeLabel(type) {
    const found = MEAL_TYPES.find(([value]) => value === type);
    return found ? `${found[2]} ${found[1]}` : "";
}

// Kleine badge die de soort toont (of niets als er geen soort is)
function createTypeBadge(type) {

    const text = mealTypeLabel(type);

    if (!text) return null;

    const badge = document.createElement("span");
    badge.className = "type-badge";
    badge.textContent = text;

    return badge;
}

// Keuzerij: tik om te kiezen, tik opnieuw om te wissen
function createTypePicker(initial = "") {

    let value = initial || "";

    const row = document.createElement("div");
    row.className = "type-picker";

    const buttons = MEAL_TYPES.map(([key, label, icon]) => {

        const button = document.createElement("button");
        button.type = "button";
        button.className = "type-chip";
        button.textContent = `${icon} ${label}`;

        button.addEventListener("click", () => {
            value = value === key ? "" : key;
            refresh();
        });

        row.appendChild(button);
        return [button, key];
    });

    function refresh() {
        buttons.forEach(([button, key]) =>
            button.classList.toggle("active", key === value)
        );
    }

    refresh();

    return {
        element: row,
        getValue: () => value,
        setValue: (next) => { value = next || ""; refresh(); },
        reset: () => { value = ""; refresh(); }
    };
}

// Beschrijving met maximaal DESCRIPTION_LIMIT tekens en een link "Lees meer"
const DESCRIPTION_LIMIT = 140;

function createDescription(text) {

    const p = document.createElement("p");
    p.className = "description";

    if (text.length <= DESCRIPTION_LIMIT) {
        p.textContent = text;
        return p;
    }

    // Afkappen op een woordgrens
    let short = text.slice(0, DESCRIPTION_LIMIT);
    const lastSpace = short.lastIndexOf(" ");
    if (lastSpace > DESCRIPTION_LIMIT * 0.6) short = short.slice(0, lastSpace);
    short = short.replace(/[\s.,;:!?-]+$/, "") + "…";

    const body = document.createElement("span");
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "read-more";

    let expanded = false;

    function render() {
        body.textContent = expanded ? text : short;
        toggle.textContent = expanded ? "Minder tonen" : "Lees meer";
        toggle.setAttribute("aria-expanded", String(expanded));
    }

    toggle.addEventListener("click", () => {
        expanded = !expanded;
        render();
    });

    render();
    p.append(body, " ", toggle);

    return p;
}

// Ingrediënten: een lijst met losse items
function createIngredientsField(initial = []) {

    const wrapper = document.createElement("div");
    wrapper.className = "ingredients-field";

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "ingredients-toggle";
    toggle.setAttribute("aria-expanded", "false");

    const panel = document.createElement("div");
    panel.className = "ingredients-panel";

    const list = document.createElement("div");
    list.className = "ingredients-list";

    const addRow = document.createElement("div");
    addRow.className = "ingredient-row";

    // Tekstvak van één regel, zodat je een hele lijst kan plakken
    const addInput = document.createElement("textarea");
    addInput.rows = 1;
    addInput.className = "ingredient-add";
    addInput.placeholder = "Ingrediënt toevoegen, bv. 200 g spaghetti";
    addInput.enterKeyHint = "done";

    const addButton = document.createElement("button");
    addButton.type = "button";
    addButton.className = "small-button";
    addButton.textContent = "+";
    addButton.setAttribute("aria-label", "Ingrediënt toevoegen");

    addRow.append(addInput, addButton);

    // Keuzes uit de stock (tik om als ingrediënt toe te voegen)
    const stockBox = document.createElement("div");
    stockBox.className = "stock-suggest";

    panel.append(list, addRow, stockBox);
    wrapper.append(toggle, panel);

    function values() {
        return [...list.querySelectorAll("input")]
            .map(input => input.value.trim())
            .filter(Boolean);
    }

    function updateToggle() {
        const count = values().length;
        toggle.innerHTML = "";

        const label = document.createElement("span");
        label.textContent = "🥕 Ingrediënten";

        const right = document.createElement("span");
        right.className = "ingredients-meta";
        right.textContent = count ? String(count) : "";

        const chevron = document.createElement("span");
        chevron.className = "ingredients-chevron";
        chevron.textContent = "›";

        right.appendChild(chevron);
        toggle.append(label, right);

        refreshStock();
    }

    function refreshStock() {

        stockBox.innerHTML = "";

        const typed = addInput.value.trim().toLowerCase();
        const already = values().map(value => value.toLowerCase());

        const options = fridge
            .filter(entry =>
                (!typed || entry.name.toLowerCase().includes(typed)) &&
                !already.some(value => value.includes(entry.name.toLowerCase()))
            )
            .slice(0, 12);

        if (options.length === 0) return;

        const label = document.createElement("span");
        label.className = "stock-label";
        label.textContent = "📦 Uit stock";
        stockBox.appendChild(label);

        options.forEach(entry => {

            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = "filter-chip";
            chip.textContent = entry.amount
                ? `${entry.name} (${entry.amount})`
                : entry.name;

            chip.addEventListener("click", () => {

                addInput.value = "";
                addItem(entry.name);

                // Cursor vooraan, zodat je meteen de hoeveelheid kan typen
                const last = list.lastElementChild?.querySelector("input");

                if (last) {
                    last.focus();
                    last.setSelectionRange(0, 0);
                }
            });

            stockBox.appendChild(chip);
        });
    }

    function addItem(text) {

        const row = document.createElement("div");
        row.className = "ingredient-row";

        const input = document.createElement("input");
        input.type = "text";
        input.value = text;
        input.addEventListener("input", updateToggle);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "small-button ingredient-remove";
        remove.textContent = "✕";
        remove.setAttribute("aria-label", "Ingrediënt verwijderen");
        remove.addEventListener("click", () => {
            row.remove();
            updateToggle();
        });

        row.append(input, remove);
        list.appendChild(row);
        updateToggle();
    }

    // Wat nog in het invoerveld staat, opgesplitst per regel
    function pendingLines() {
        return addInput.value
            .split(/\r?\n/)
            .map(line => line.replace(/^[-•*\s]+/, "").trim())
            .filter(Boolean);
    }

    // Plakken van meerdere regels geeft meerdere items
    function commit() {

        pendingLines().forEach(addItem);
        addInput.value = "";
        addInput.focus();
    }

    addButton.addEventListener("click", commit);

    addInput.addEventListener("input", refreshStock);
    addInput.addEventListener("focus", refreshStock);

    addInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            commit();
        }
    });

    addInput.addEventListener("paste", () => {
        setTimeout(() => {
            if (/\n/.test(addInput.value)) commit();
        }, 0);
    });

    toggle.addEventListener("click", () => {
        const open = panel.classList.toggle("open");
        toggle.setAttribute("aria-expanded", String(open));
        toggle.classList.toggle("open", open);
        refreshStock();
    });

    function setValue(items) {
        list.innerHTML = "";
        (items || []).forEach(addItem);
        addInput.value = "";
        const open = (items || []).length > 0;
        panel.classList.toggle("open", open);
        toggle.classList.toggle("open", open);
        toggle.setAttribute("aria-expanded", String(open));
        updateToggle();
    }

    setValue(initial);

    return {
        element: wrapper,
        // ook wat nog in het invoerveld staat meenemen
        getValue: () => [...values(), ...pendingLines()],
        setValue,
        reset: () => setValue([])
    };
}

// Lijstje met ingrediënten op een kaart (null als er geen zijn)
function createIngredientsList(items) {

    if (!items || items.length === 0) return null;

    const details = document.createElement("details");
    details.className = "ingredients-details";

    const summary = document.createElement("summary");
    summary.textContent = `🥕 Ingrediënten (${items.length})`;

    const ul = document.createElement("ul");

    items.forEach(item => {
        const li = document.createElement("li");
        li.textContent = item;
        ul.appendChild(li);
    });

    details.append(summary, ul);

    return details;
}

// Link + foto voor de twee toevoegformulieren
const mealLink = createLinkField("mealUrl");
const mealPicker = createPhotoPicker("");

const recipeLink = createLinkField("recipeUrl");
const recipePicker = createPhotoPicker("");

const mealRecipeCheck = createRecipeCheckbox();
const mealTypePicker = createTypePicker();
const recipeTypePicker = createTypePicker();
const mealIngredients = createIngredientsField();
const recipeIngredients = createIngredientsField();

function mountExtras(hostId, oldInputId, linkField, photoPicker, extra) {

    // Het oude, losse linkveld uit de HTML vervangen we door de nieuwe rij
    document.getElementById(oldInputId)?.remove();

    const host = document.getElementById(hostId);

    if (!host) return;

    host.appendChild(createExtrasRow(linkField, photoPicker, extra));
}

// Soortkeuze boven de link/foto-rij van de twee toevoegformulieren
document.getElementById("mealPhotoPicker")?.prepend(mealTypePicker.element, mealIngredients.element);
document.getElementById("recipePhotoPicker")?.prepend(recipeTypePicker.element, recipeIngredients.element);

mountExtras("mealPhotoPicker", "mealUrl", mealLink, mealPicker, mealRecipeCheck.element);
mountExtras("recipePhotoPicker", "recipeUrl", recipeLink, recipePicker);

// ==============================
// SUPABASE
// ==============================

// Alle maaltijden ophalen en groeperen per datum
async function loadMeals() {

    const { data, error } = await supabaseClient
        .from("meals")
        .select("*")
        .not("meal_date", "is", null)
        .order("id", { ascending: true });

    if (error) {
        console.error("Laden mislukt:", error);
        alert("Maaltijden laden mislukt: " + error.message);
        return;
    }

    meals = {};

    data.forEach(row => {
        const key = String(row.meal_date).slice(0, 10);

        if (!meals[key]) {
            meals[key] = [];
        }

        meals[key].push({
            id: row.id,
            name: row.name,
            description: row.description || "",
            url: row.url || "",
            image: row.image_path || "",
            type: row.meal_type || "",
            ingredients: row.ingredients || [],
            recipeId: row.recipe_id || "",
            cookedById: row.cooked_by_id || "",
            cookedLegacy: row.cooked_by || ""
        });
    });
}

// Nieuwe maaltijd opslaan
async function insertMeal(key, name, description, url, image = "", type = "", ingredients = [], recipeId = "") {

    // Hoort de maaltijd bij een bestaand recept? Dan koppelen we hem via het id
    const linkedId = recipeId || findRecipeByName(name)?.id || "";

    const { data, error } = await supabaseClient
        .from("meals")
        .insert([{
            name, description, url, image_path: image, meal_date: key,
            meal_type: type || null, ingredients, recipe_id: linkedId || null
        }])
        .select();

    if (error) {
        console.error("Opslaan mislukt:", error);
        alert("Opslaan mislukt: " + error.message);
        return false;
    }

    if (!meals[key]) {
        meals[key] = [];
    }

    meals[key].push({
        id: data[0].id,
        name: data[0].name,
        description: data[0].description || "",
        url: data[0].url || "",
        image: data[0].image_path || "",
        type: data[0].meal_type || "",
        ingredients: data[0].ingredients || [],
        recipeId: data[0].recipe_id || "",
        cookedById: "",
        cookedLegacy: ""
    });

    return true;
}

// Bestaande maaltijd wijzigen
async function updateMeal(key, index, name, description, url, image = "", type = "", ingredients = []) {

    const meal = meals[key][index];

    const { error } = await supabaseClient
        .from("meals")
        .update({ name, description, url, image_path: image, meal_type: type || null, ingredients })
        .eq("id", meal.id);

    if (error) {
        console.error("Wijzigen mislukt:", error);
        alert("Wijzigen mislukt: " + error.message);
        return false;
    }

    meals[key][index] = {
        id: meal.id, name, description, url, image, type, ingredients,
        recipeId: meal.recipeId || "",
        cookedById: meal.cookedById || "",
        cookedLegacy: meal.cookedLegacy || ""
    };

    return true;
}

function findRecipeByName(name) {

    const wanted = name.trim().toLowerCase();

    return recipes.find(recipe => recipe.name.trim().toLowerCase() === wanted);
}

// Maaltijd opslaan en, als het vinkje aanstaat, ook als recept bewaren
async function addMealWithOptionalRecipe(
    key, name, description, url, image, addToRecipes, type = "", ingredients = []
) {

    const ok = await insertMeal(key, name, description, url, image, type, ingredients);

    if (!ok) return false;

    if (addToRecipes && !findRecipeByName(name)) {

        await insertRecipe(name, description, url, image, type, ingredients);

        // De net opgeslagen maaltijd koppelen aan het nieuwe recept
        const recipe = findRecipeByName(name);
        const meal = meals[key]?.[meals[key].length - 1];

        if (recipe && meal) {

            const { error } = await supabaseClient
                .from("meals")
                .update({ recipe_id: recipe.id })
                .eq("id", meal.id);

            if (!error) meal.recipeId = recipe.id;
        }
    }

    return true;
}

// Maaltijd verwijderen
async function deleteMeal(key, index) {

    const meal = meals[key][index];

    const { error } = await supabaseClient
        .from("meals")
        .delete()
        .eq("id", meal.id);

    if (error) {
        console.error("Verwijderen mislukt:", error);
        alert("Verwijderen mislukt: " + error.message);
        return false;
    }

    meals[key].splice(index, 1);

    if (meals[key].length === 0) {
        delete meals[key];
    }

    await deletePhotoIfUnused(meal.image);

    return true;
}

// ==============================
// NAVIGATIETITEL
// ==============================

function updateNavigationTitle() {

    if (currentView === "calendar") {

        monthYear.textContent = currentDate.toLocaleDateString(
            "nl-BE",
            {
                month: "long",
                year: "numeric"
            }
        );

    } else {

        const weekEnd = new Date(weekStart);
        weekEnd.setDate(weekStart.getDate() + 6);

        const main = document.createElement("span");
        main.className = "nav-main";
        main.textContent = `Week ${getWeekNumber(weekStart)}`;

        const sub = document.createElement("span");
        sub.className = "nav-sub";
        sub.textContent = formatWeekRange(weekStart, weekEnd);

        monthYear.textContent = "";
        monthYear.append(main, sub);
    }
}

// ==============================
// MAANDKALENDER
// ==============================

function renderCalendar() {

    calendarDays.innerHTML = "";

    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);

    const startDay = (firstDay.getDay() + 6) % 7;

    updateNavigationTitle();

    for (let i = 0; i < startDay; i++) {
        const empty = document.createElement("div");
        empty.className = "empty";
        calendarDays.appendChild(empty);
    }

    for (let day = 1; day <= lastDay.getDate(); day++) {

        const date = new Date(year, month, day);
        const key = dateKey(date);

        const element = document.createElement("div");
        element.className = "day";
        element.textContent = day;

        if (key === dateKey(new Date())) {
            element.classList.add("today");
        }

        if (key === dateKey(selectedDate)) {
            element.classList.add("selected");
        }

        if (meals[key]?.length) {
            element.classList.add("has-meal");
        }

        element.addEventListener("click", () => {
            selectedDate = new Date(date);
            cancelEdit();
            renderCalendar();
            renderMeals();
        });

        calendarDays.appendChild(element);
    }
}

// ==============================
// MAALTIJDEN MAANDWEERGAVE
// ==============================

function renderMeals() {

    const key = dateKey(selectedDate);

    selectedDateText.textContent = selectedDate.toLocaleDateString(
        "nl-BE",
        {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        }
    );

    const mealList = document.getElementById("mealList");
    mealList.innerHTML = "";

    const dailyMeals = meals[key] || [];

    if (dailyMeals.length === 0) {
        mealList.textContent = "Nog geen maaltijden gepland.";
        return;
    }

    // Alle maaltijden van de dag in één keer koken
    const cookDay = document.createElement("button");
    cookDay.type = "button";
    cookDay.className = "add-from-list cook-day-button";
    cookDay.textContent = "🍳 Start met koken";
    cookDay.addEventListener("click", () => {
        openCooking(
            selectedDate.toLocaleDateString("nl-BE", {
                weekday: "long", day: "numeric", month: "long"
            }),
            dailyMeals,
            () => { renderCalendar(); renderMeals(); }
        );
    });

    // Is alles gekookt, dan staat er wie dat deed in plaats van de startknop
    if (dailyMeals.every(isCooked)) {
        cookDay.textContent = `👨‍🍳 ${cookedByText(dailyMeals)} heeft gekookt`;
        cookDay.classList.add("cooked");
    }

    mealList.appendChild(cookDay);

    dailyMeals.forEach((meal, index) => {

        const card = document.createElement("div");
        card.className = "meal-card";

        const header = document.createElement("div");
        header.className = "meal-card-header";

        const title = document.createElement("h4");
        title.textContent = "🍴 " + meal.name;

        const actions = document.createElement("div");
        actions.className = "meal-actions";

        const editButton = document.createElement("button");
        editButton.className = "edit";
        editButton.textContent = "✏️";
        editButton.title = "Bewerken";
        editButton.setAttribute("aria-label", "Bewerken");

        // Bewerken gebeurt direct in de kaart zelf
        editButton.addEventListener("click", () => {
            showInlineEditor(key, index, card, renderMeals);
        });

        const deleteButton = document.createElement("button");
        deleteButton.className = "delete";
        deleteButton.textContent = "🗑️";
        deleteButton.title = "Verwijderen";
        deleteButton.setAttribute("aria-label", "Verwijderen");

        deleteButton.addEventListener("click", async () => {

            const sure = await confirmDialog(
                "Maaltijd verwijderen?",
                `"${meal.name}" wordt van deze dag verwijderd.`
            );

            if (!sure) return;

            const ok = await deleteMeal(key, index);

            if (!ok) return;

            renderCalendar();
            renderMeals();
        });

        const copyButton = createCopyButton();
        copyButton.addEventListener("click", () => {
            toggleCopyPanel(meal, card, header, () => {
                renderCalendar();
                renderMeals();
            });
        });

        const cookButton = createCookButton();
        cookButton.addEventListener("click", () => {
            openCooking(meal.name, [meal], () => { renderCalendar(); renderMeals(); });
        });

        actions.append(cookButton, editButton, copyButton, deleteButton);
        header.append(title, actions);

        card.appendChild(header);

        const typeBadge = createTypeBadge(meal.type);
        if (typeBadge) card.appendChild(typeBadge);

        const cookedBadge = createCookedBadge(meal);
        if (cookedBadge) card.appendChild(cookedBadge);

        if (meal.description) {
            const description = createDescription(meal.description);
            card.appendChild(description);
        }

        const ingredientList = createIngredientsList(meal.ingredients);
        if (ingredientList) card.appendChild(ingredientList);

        const photo = createMealPhoto(meal.image);
        if (photo) card.appendChild(photo);

        const link = createMealLink(meal.url);
        if (link) card.appendChild(link);
        mealList.appendChild(card);
    });
}

// ==============================
// WEEKOVERZICHT
// ==============================

function renderMealOverview() {

    const overview = document.getElementById("mealOverview");
    overview.innerHTML = "";

    updateNavigationTitle();

    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);

    const weekContainer = document.createElement("div");
    weekContainer.className = "week-container";

    const weekTitle = document.createElement("div");
    weekTitle.className = "week-title";

    const weekLabel = document.createElement("span");
    weekLabel.textContent = relativeWeekLabel(weekStart);
    weekTitle.appendChild(weekLabel);

    if (weekLabel.textContent !== "Deze week") {

        const toToday = document.createElement("button");
        toToday.type = "button";
        toToday.className = "week-today-button";
        toToday.textContent = "Naar deze week";

        toToday.addEventListener("click", () => {
            weekStart = getMonday(new Date());
            renderMealOverview();
        });

        weekTitle.appendChild(toToday);
    }

    weekContainer.appendChild(weekTitle);

    for (let i = 0; i < 7; i++) {

        const date = new Date(weekStart);
        date.setDate(weekStart.getDate() + i);

        const key = dateKey(date);
        const dailyMeals = meals[key] || [];

        const dayContainer = document.createElement("div");
        dayContainer.className = "week-day";

        if (key === dateKey(new Date())) {
            dayContainer.classList.add("today");
        }

        // Daghoofding
        const dayHeader = document.createElement("div");
        dayHeader.className = "week-day-header";

        const dayTitle = document.createElement("h3");
        dayTitle.textContent = formatDate(date);

        dayHeader.appendChild(dayTitle);

        if (key === dateKey(new Date())) {

            const todayLabel = document.createElement("span");
            todayLabel.className = "today-label";
            todayLabel.textContent = "VANDAAG";

            dayHeader.appendChild(todayLabel);
        }

        dayContainer.appendChild(dayHeader);

        if (dailyMeals.length > 0) {

            dailyMeals.forEach((meal, index) => {

                const mealContainer = document.createElement("div");
                mealContainer.className = "week-meal";

                // Maaltijd weergeven
                const mealHeader = document.createElement("div");
                mealHeader.className = "week-meal-header";

                const title = document.createElement("h4");
                title.textContent = "🍽️ " + meal.name;

                // Editknop naast de maaltijdnaam
                const editButton = document.createElement("button");
                editButton.className = "week-edit-button";
                editButton.textContent = "✏️";
                editButton.title = "Bewerken";
                editButton.setAttribute("aria-label", "Bewerken");

                editButton.addEventListener("click", () => {
                    showInlineEditor(
                        key,
                        index,
                        mealContainer,
                        renderMealOverview
                    );
                });

                const copyButton = createCopyButton("week-edit-button");
                copyButton.addEventListener("click", () => {
                    toggleCopyPanel(meal, mealContainer, mealHeader, renderMealOverview);
                });

                const weekActions = document.createElement("div");
                weekActions.className = "week-meal-actions";
                const cookButton = createCookButton("week-edit-button");
                cookButton.addEventListener("click", () => {
                    openCooking(meal.name, [meal], renderMealOverview);
                });

                weekActions.append(cookButton, copyButton, editButton);

                mealHeader.append(title, weekActions);

                mealContainer.appendChild(mealHeader);

                const typeBadge = createTypeBadge(meal.type);
                if (typeBadge) mealContainer.appendChild(typeBadge);

                const cookedBadge = createCookedBadge(meal);
                if (cookedBadge) mealContainer.appendChild(cookedBadge);

                if (meal.description) {
                    const description = createDescription(meal.description);
                    mealContainer.appendChild(description);
                }

                const ingredientList = createIngredientsList(meal.ingredients);
                if (ingredientList) mealContainer.appendChild(ingredientList);

                const photo = createMealPhoto(meal.image);
                if (photo) mealContainer.appendChild(photo);

                const link = createMealLink(meal.url);
                if (link) mealContainer.appendChild(link);

                dayContainer.appendChild(mealContainer);
            });

        } else {

            const noMeal = document.createElement("p");
            noMeal.className = "no-meal";
            noMeal.textContent = "Nog geen maaltijd toegevoegd.";

            dayContainer.appendChild(noMeal);

            const addButton = document.createElement("button");
            addButton.className = "add-from-list";
            addButton.textContent = "+ Voeg maaltijd toe";

            // Direct invullen in het weekoverzicht, zonder van scherm te wisselen
            addButton.addEventListener("click", () => {

                addButton.style.display = "none";
                noMeal.style.display = "none";

                const newMealContainer = document.createElement("div");
                newMealContainer.className = "week-meal";
                dayContainer.appendChild(newMealContainer);

                showEditForm(
                    { name: "", description: "", url: "" },
                    newMealContainer,
                    (name, description, url, image, addToRecipes, type, ingredients) =>
                        addMealWithOptionalRecipe(
                            key, name, description, url, image, addToRecipes, type, ingredients
                        ),
                    renderMealOverview,
                    { isNew: true }
                );
            });

            dayContainer.appendChild(addButton);
        }

        weekContainer.appendChild(dayContainer);
    }

    overview.appendChild(weekContainer);
}

// ==============================
// BOODSCHAPPENLIJST
// ==============================

const UNIT_ALIASES = {
    g: "g", gr: "g", gram: "g", kg: "kg", kilo: "kg",
    ml: "ml", cl: "cl", dl: "dl", l: "l", liter: "l",
    el: "el", tl: "tl",
    stuk: "stuk", stuks: "stuk", st: "stuk"
};

// "200 g spaghetti" -> { qty: 200, unit: "g", name: "spaghetti" }
function parseIngredient(text) {

    const match = text.trim().match(
        /^(\d+(?:[.,]\d+)?)\s*([a-zA-Z]+)?\.?\s+(.+)$/
    );

    if (!match) return { qty: null, unit: "", name: text.trim() };

    const qty = parseFloat(match[1].replace(",", "."));
    const word = (match[2] || "").toLowerCase();

    if (word && UNIT_ALIASES[word]) {
        return { qty, unit: UNIT_ALIASES[word], name: match[3].trim() };
    }

    // geen eenheid: "2 uien" -> hoeveelheid 2, naam "uien"
    const name = (match[2] ? match[2] + " " : "") + match[3];
    return { qty, unit: "", name: name.trim() };
}

function toBaseUnit(qty, unit) {
    if (unit === "kg") return [qty * 1000, "g"];
    if (unit === "l") return [qty * 1000, "ml"];
    if (unit === "dl") return [qty * 100, "ml"];
    if (unit === "cl") return [qty * 10, "ml"];
    return [qty, unit];
}

function formatQty(qty, unit) {

    if (unit === "g" && qty >= 1000) { qty /= 1000; unit = "kg"; }
    if (unit === "ml" && qty >= 1000) { qty /= 1000; unit = "l"; }

    const rounded = Math.round(qty * 100) / 100;

    return String(rounded).replace(".", ",") + (unit ? " " + unit : "");
}

// Datums van de gekozen periode (maximaal 62 dagen)
function datesInRange(fromKey, toKey) {

    const dates = [];

    const [fy, fm, fd] = fromKey.split("-").map(Number);
    const [ty, tm, td] = toKey.split("-").map(Number);

    const start = new Date(fy, fm - 1, fd);
    const end = new Date(ty, tm - 1, td);

    for (let i = 0; i < 62; i++) {
        const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
        if (date > end) break;
        dates.push(date);
    }

    return dates;
}

// Voegt de ingrediënten van alle maaltijden in de periode samen
function buildShoppingItems(dates) {

    const items = new Map();
    let withoutIngredients = 0;

    dates.forEach(date => {

        (meals[dateKey(date)] || []).forEach(meal => {

            if (!meal.ingredients || meal.ingredients.length === 0) {
                withoutIngredients++;
                return;
            }

            meal.ingredients.forEach(text => {

                const parsed = parseIngredient(text);

                let qty = parsed.qty;
                let unit = parsed.unit;

                if (qty !== null) [qty, unit] = toBaseUnit(qty, unit);

                const key = unit + "|" + parsed.name.toLowerCase();

                if (!items.has(key)) {
                    items.set(key, {
                        key, name: parsed.name, unit, qty: null, uses: 0, meals: new Set()
                    });
                }

                const item = items.get(key);
                item.uses++;
                item.meals.add(meal.name);

                if (qty !== null) item.qty = (item.qty || 0) + qty;
            });
        });
    });

    const list = [...items.values()].sort((a, b) =>
        a.name.localeCompare(b.name, "nl")
    );

    return { list, withoutIngredients };
}

function itemLabel(item) {

    if (item.qty !== null) {
        return `${formatQty(item.qty, item.unit)} ${item.name}`;
    }

    return item.name;
}

const BUY_KEY = "maaltijdplanner-toch-kopen";   // ondanks voorraad toch kopen

// Woorden van een naam, zonder hoofdletters, accenten en meervoud
function nameTokens(name) {

    return name
        .toLowerCase()
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .split(/[^a-z0-9]+/)
        .filter(word => word.length >= 2)
        .map(word => {
            if (word.length >= 4 && word.endsWith("en")) return word.slice(0, -2);
            if (word.length > 4 && /[se]$/.test(word)) return word.slice(0, -1);
            return word;
        });
}

// Twee woorden komen overeen als ze (na weglaten van het meervoud) gelijk zijn
function tokenMatch(a, b) {
    return a === b;
}

// Staat dit ingrediënt (ongeveer) al in de frigo? De volgorde van de woorden maakt niet uit.
function fridgeMatch(fridgeName, itemName) {

    const wanted = nameTokens(itemName);
    const have = nameTokens(fridgeName);

    if (wanted.length === 0 || have.length === 0) return false;

    const haveCoversWanted = wanted.every(w => have.some(h => tokenMatch(w, h)));
    const wantedCoversHave = have.every(h => wanted.some(w => tokenMatch(w, h)));

    return haveCoversWanted || wantedCoversHave;
}

// Een eerdere keuze "Toch kopen" vervalt zodra de frigo verandert
function resetBuyOverrides() {
    saveSet(BUY_KEY, new Set());
}

// Hoeveelheid uit een tekst als "5", "5 stuks" of "400 g": { qty, unit } of null
function parseAmount(text) {

    const match = (text || "").trim().match(/^(\d+(?:[.,]\d+)?)\s*([a-zA-Z]*)\.?$/);

    if (!match) return null;

    const qty = parseFloat(match[1].replace(",", "."));
    const word = (match[2] || "").toLowerCase();

    // Onbekend woord ("worsten", "blikken"...) telt als aantal stuks
    const unit = UNIT_ALIASES[word] && UNIT_ALIASES[word] !== "stuk" ? UNIT_ALIASES[word] : "";

    const [baseQty, baseUnit] = toBaseUnit(qty, unit);

    return { qty: baseQty, unit: baseUnit };
}

function unitKey(unit) {
    return unit === "stuk" ? "" : unit;
}

// Hoeveel van dit ingrediënt zit er in de frigo?
// null = niets in de frigo; { covered: true } = genoeg (of hoeveelheid onbekend);
// { covered: false, remaining, haveText } = er zit een deel in de frigo.
function fridgeCoverage(item) {

    const entries = fridge.filter(entry => fridgeMatch(entry.name, item.name));

    if (entries.length === 0) return null;

    // Geen hoeveelheid nodig of bekend: dan beschouwen we het als aanwezig
    if (item.qty === null) return { covered: true };

    const needUnit = unitKey(item.unit);
    let have = 0;

    for (const entry of entries) {

        const amount = parseAmount(entry.amount);

        // Geen (leesbare) hoeveelheid of andere eenheid: niet te vergelijken
        if (!amount || unitKey(amount.unit) !== needUnit) {
            return { covered: true };
        }

        have += amount.qty;
    }

    if (have >= item.qty) return { covered: true };

    return {
        covered: false,
        remaining: item.qty - have,
        haveText: formatQty(have, item.unit)
    };
}

// Heb ik dit al? (handmatig aangeduid of genoeg in de frigo, tenzij ik toch wil kopen)
function haveItem(item, pantry, buy) {

    if (buy.has(item.key)) return false;

    if (pantry.has(item.key)) return true;

    // Deels in de frigo: het tekort moet nog gekocht worden
    if (item.fridgeNote) return false;

    return fridgeCoverage(item)?.covered === true;
}

function setHave(key, have, pantry, buy) {

    if (have) {
        pantry.add(key);
        buy.delete(key);
    } else {
        pantry.delete(key);
        buy.add(key);
    }

    saveSet(PANTRY_KEY, pantry);
    saveSet(BUY_KEY, buy);
}

function loadSet(storageKey) {
    try {
        return new Set(JSON.parse(localStorage.getItem(storageKey) || "[]"));
    } catch (e) {
        return new Set();
    }
}

function saveSet(storageKey, set) {
    try {
        localStorage.setItem(storageKey, JSON.stringify([...set]));
    } catch (e) {
        // niet erg
    }
}

// Periode en weergave van de boodschappenlijst
let shoppingFrom = "";
let shoppingTo = "";
let shoppingView = "total";   // "total" (te kopen) of "fridge"

const PANTRY_KEY = "maaltijdplanner-voorraad";   // items die je nog hebt liggen

// Zet de periode op een hele week: 0 = deze week, 1 = volgende week
function setShoppingWeek(offset) {

    const monday = getMonday(new Date());
    monday.setDate(monday.getDate() + offset * 7);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);

    shoppingFrom = dateKey(monday);
    shoppingTo = dateKey(sunday);
}

function resetShoppingIfEmpty() {
    if (!shoppingFrom || !shoppingTo) setShoppingWeek(0);
}

function resetShoppingRange() {

    setShoppingWeek(0);
}

function buildShoppingPanel() {

    if (!shoppingFrom || !shoppingTo) resetShoppingRange();

    const dates = datesInRange(shoppingFrom, shoppingTo);

    const panel = document.createElement("div");
    panel.className = "shopping-panel";

    // ----- Periode kiezen -----
    const range = document.createElement("div");
    range.className = "shopping-range";

    function dateField(text, value, onChange) {

        const label = document.createElement("label");
        label.className = "copy-label";

        const span = document.createElement("span");
        span.textContent = text;

        const input = document.createElement("input");
        input.type = "date";
        input.value = value;
        input.addEventListener("change", () => {
            if (!input.value) return;
            onChange(input.value);
            renderShopping();
        });

        label.append(span, input);
        return label;
    }

    range.append(
        dateField("Boodschappen vanaf", shoppingFrom, value => {
            shoppingFrom = value;
            if (shoppingTo < shoppingFrom) shoppingTo = shoppingFrom;
        }),
        dateField("tot en met", shoppingTo, value => {
            shoppingTo = value;
            if (shoppingFrom > shoppingTo) shoppingFrom = shoppingTo;
        })
    );

    // ----- Weergave kiezen -----
    const views = document.createElement("div");
    views.className = "view-switch shopping-views";

    [["total", "Te kopen"], ["fridge", "📦 Stock"]].forEach(([value, label]) => {

        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.classList.toggle("active", shoppingView === value);

        button.addEventListener("click", () => {
            shoppingView = value;
            renderShopping();
        });

        views.appendChild(button);
    });

    if (shoppingView === "fridge") {
        panel.appendChild(views);
        panel.appendChild(buildFridgeView());
        return panel;
    }

    panel.appendChild(range);
    panel.appendChild(views);

    const { list, withoutIngredients } = buildShoppingItems(dates);

    if (list.length === 0) {

        const empty = document.createElement("p");
        empty.className = "no-meal";
        empty.textContent = withoutIngredients > 0
            ? "Nog geen ingrediënten toegevoegd aan de maaltijden in deze periode."
            : "Er zijn in deze periode geen maaltijden gepland.";
        panel.appendChild(empty);

        return panel;
    }

    panel.appendChild(buildShoppingTotals(list, withoutIngredients));

    return panel;
}

// Totaallijst: wat moet je kopen, wat heb je al liggen
function buildShoppingTotals(list, withoutIngredients) {

    const wrapper = document.createElement("div");

    const boughtKey = `maaltijdplanner-boodschappen-${shoppingFrom}_${shoppingTo}`;
    const bought = loadSet(boughtKey);
    const pantry = loadSet(PANTRY_KEY);
    const buy = loadSet(BUY_KEY);

    // Zit er een deel in de frigo, dan koop je enkel het tekort
    list = list.map(item => {

        if (pantry.has(item.key) || buy.has(item.key)) return item;

        const coverage = fridgeCoverage(item);

        if (coverage && !coverage.covered) {
            return {
                ...item,
                qty: coverage.remaining,
                fridgeNote: `📦 ${coverage.haveText} in stock`
            };
        }

        return item;
    });

    const isHave = item => haveItem(item, pantry, buy);

    const toBuy = list.filter(item => !isHave(item));
    const have = list.filter(isHave);

    const counter = document.createElement("p");
    counter.className = "shopping-note";

    function updateCounter() {
        const done = toBuy.filter(item => bought.has(item.key)).length;
        counter.textContent = `${done} van ${toBuy.length} afgevinkt`;
    }

    function buildRow(item, inPantry) {

        const li = document.createElement("li");
        li.classList.toggle("done", !inPantry && bought.has(item.key));

        const label = document.createElement("label");

        const box = document.createElement("input");
        box.type = "checkbox";
        box.checked = !inPantry && bought.has(item.key);
        box.disabled = inPantry;

        const text = document.createElement("span");
        text.className = "shopping-text";
        text.textContent = itemLabel(item);

        const from = document.createElement("small");

        const parts = [[...item.meals].join(", ")];

        // Meerdere keer gebruikt: laat dat duidelijk zien
        if (item.uses > 1) parts.unshift(`${item.uses}× gebruikt`);

        if (item.fridgeNote) {
            parts.unshift(item.fridgeNote);
        } else if (inPantry && !pantry.has(item.key) && fridgeCoverage(item)) {
            parts.unshift("📦 in stock");
        }

        from.textContent = parts.join(" · ");

        const textWrap = document.createElement("span");
        textWrap.className = "shopping-item";
        textWrap.append(text, from);

        label.append(box, textWrap);

        box.addEventListener("change", () => {
            if (box.checked) bought.add(item.key); else bought.delete(item.key);
            li.classList.toggle("done", box.checked);
            saveSet(boughtKey, bought);
            updateCounter();
        });

        const pantryButton = document.createElement("button");
        pantryButton.type = "button";
        pantryButton.className = "pantry-button";
        pantryButton.textContent = inPantry ? "Toch kopen" : "🏠 Heb ik al";
        pantryButton.title = inPantry
            ? "Zet terug op de lijst met te kopen items"
            : "Dit heb je nog liggen";

        pantryButton.addEventListener("click", async () => {

            // "Toch kopen": de voorraad wordt voor dit item genegeerd
            if (inPantry) {
                setHave(item.key, false, pantry, buy);
                renderShopping();
                return;
            }

            // "Heb ik al": het item komt echt in de frigo-inventaris
            pantryButton.disabled = true;

            const keepOverrides = new Set(buy);
            keepOverrides.delete(item.key);

            if (item.qty !== null) {
                const [qty, unit] = toBaseUnit(item.qty, item.unit);
                await restoreToFridge(
                    { qty, unit: unitKey(unit), entryName: item.name },
                    item.name
                );
            } else if (!fridge.some(entry => fridgeMatch(entry.name, item.name))) {
                await insertFridgeItem(item.name, "");
            }

            // Andere "Toch kopen"-keuzes blijven bestaan
            saveSet(BUY_KEY, keepOverrides);

            renderShopping();
        });

        li.append(label, pantryButton);
        return li;
    }

    const ul = document.createElement("ul");
    ul.className = "shopping-list";

    if (toBuy.length === 0) {
        const none = document.createElement("li");
        none.className = "shopping-empty";
        none.textContent = "Alles heb je al liggen 🎉";
        ul.appendChild(none);
    }

    toBuy.forEach(item => ul.appendChild(buildRow(item, false)));

    wrapper.append(ul, counter);

    if (have.length > 0) {

        const haveTitle = document.createElement("h4");
        haveTitle.className = "shopping-subtitle";
        haveTitle.textContent = "Heb ik al liggen";

        const haveList = document.createElement("ul");
        haveList.className = "shopping-list have-list";
        have.forEach(item => haveList.appendChild(buildRow(item, true)));

        wrapper.append(haveTitle, haveList);
    }

    if (withoutIngredients > 0) {
        const note = document.createElement("p");
        note.className = "shopping-note";
        note.textContent =
            `${withoutIngredients} maaltijd${withoutIngredients === 1 ? "" : "en"} ` +
            "zonder ingrediënten niet meegerekend.";
        wrapper.appendChild(note);
    }

    const actions = document.createElement("div");
    actions.className = "week-edit-actions";

    const copyButton = document.createElement("button");
    copyButton.type = "button";
    copyButton.className = "week-save-button";
    copyButton.textContent = "Kopieer lijst";

    copyButton.addEventListener("click", async () => {

        const open = toBuy.filter(item => !bought.has(item.key));
        const text = (open.length ? open : toBuy)
            .map(item => "- " + itemLabel(item)).join("\n");

        try {
            await navigator.clipboard.writeText(text);
            copyButton.textContent = "Gekopieerd ✓";
        } catch (e) {
            copyButton.textContent = "Kopiëren niet gelukt";
        }

        setTimeout(() => { copyButton.textContent = "Kopieer lijst"; }, 2000);
    });

    const resetButton = document.createElement("button");
    resetButton.type = "button";
    resetButton.className = "week-cancel-button";
    resetButton.textContent = "Alles uitvinken";

    resetButton.addEventListener("click", () => {
        bought.clear();
        saveSet(boughtKey, bought);
        renderShopping();
    });

    actions.append(copyButton, resetButton);
    wrapper.appendChild(actions);

    updateCounter();

    return wrapper;
}

// ----- Frigo-inventaris -----
// Wordt bewaard in dezelfde tabel (meals) met meal_type "frigo" en zonder datum.


async function loadFridge() {

    const { data, error } = await supabaseClient
        .from("meals")
        .select("*")
        .eq("meal_type", "frigo")
        .order("name", { ascending: true });

    if (error) {
        console.error("Stock laden mislukt:", error);
        return;
    }

    fridge = (data || []).map(row => ({
        id: row.id,
        name: row.name,
        amount: row.description || ""
    }));
}

async function insertFridgeItem(name, amount) {

    const { data, error } = await supabaseClient
        .from("meals")
        .insert([{
            name, description: amount, url: "", image_path: "",
            meal_date: null, meal_type: "frigo", ingredients: []
        }])
        .select();

    if (error) {
        console.error("Stock opslaan mislukt:", error);
        alert("Opslaan mislukt: " + error.message);
        return false;
    }

    fridge.push({ id: data[0].id, name, amount });
    resetBuyOverrides();
    fridge.sort((a, b) => a.name.localeCompare(b.name, "nl"));

    return true;
}

async function updateFridgeItem(item, name, amount) {

    const { error } = await supabaseClient
        .from("meals")
        .update({ name, description: amount })
        .eq("id", item.id);

    if (error) {
        console.error("Stock wijzigen mislukt:", error);
        alert("Wijzigen mislukt: " + error.message);
        return false;
    }

    item.name = name;
    item.amount = amount;
    resetBuyOverrides();

    return true;
}

async function deleteFridgeItem(item) {

    const { error } = await supabaseClient
        .from("meals")
        .delete()
        .eq("id", item.id);

    if (error) {
        console.error("Stock verwijderen mislukt:", error);
        alert("Verwijderen mislukt: " + error.message);
        return false;
    }

    fridge = fridge.filter(entry => entry.id !== item.id);
    resetBuyOverrides();

    return true;
}

function buildFridgeView() {

    const wrapper = document.createElement("div");
    wrapper.className = "fridge";

    const hint = document.createElement("p");
    hint.className = "shopping-note";
    hint.textContent =
        "Wat je hier toevoegt, staat in de boodschappenlijst automatisch " +
        "onder \"Heb ik al liggen\". Dit is gedeeld met je hele gezin.";
    wrapper.appendChild(hint);

    // Toevoegen
    const addRow = document.createElement("div");
    addRow.className = "fridge-add";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.placeholder = "Wat heb je in stock?";
    nameInput.enterKeyHint = "done";

    const amountInput = document.createElement("input");
    amountInput.type = "text";
    amountInput.placeholder = "Hoeveel? (optioneel)";
    amountInput.enterKeyHint = "done";

    const addButton = document.createElement("button");
    addButton.type = "button";
    addButton.className = "week-save-button";
    addButton.textContent = "+ Toevoegen";

    async function add() {

        const name = nameInput.value.trim();

        if (!name) {
            nameInput.focus();
            return;
        }

        addButton.disabled = true;

        const ok = await insertFridgeItem(name, amountInput.value.trim());

        addButton.disabled = false;

        if (ok) renderShopping();
    }

    addButton.addEventListener("click", add);

    [nameInput, amountInput].forEach(input =>
        input.addEventListener("keydown", (event) => {
            if (event.key === "Enter") { event.preventDefault(); add(); }
        })
    );

    addRow.append(nameInput, amountInput, addButton);
    wrapper.appendChild(addRow);

    // Lijst
    if (fridge.length === 0) {

        const empty = document.createElement("p");
        empty.className = "no-meal";
        empty.textContent = "De stock is nog leeg.";
        wrapper.appendChild(empty);

        return wrapper;
    }

    const ul = document.createElement("ul");
    ul.className = "shopping-list fridge-list";

    fridge.forEach(item => {

        const li = document.createElement("li");

        const name = document.createElement("input");
        name.type = "text";
        name.value = item.name;
        name.className = "fridge-name";

        const amount = document.createElement("input");
        amount.type = "text";
        amount.value = item.amount;
        amount.placeholder = "hoeveel?";
        amount.className = "fridge-amount";

        async function save() {

            const newName = name.value.trim();

            if (!newName) {
                name.value = item.name;
                return;
            }

            if (newName === item.name && amount.value.trim() === item.amount) return;

            await updateFridgeItem(item, newName, amount.value.trim());
        }

        name.addEventListener("change", save);
        amount.addEventListener("change", save);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "small-button ingredient-remove";
        remove.textContent = "✕";
        remove.setAttribute("aria-label", "Uit stock halen");

        remove.addEventListener("click", async () => {

            const ok = await deleteFridgeItem(item);

            if (ok) renderShopping();
        });

        li.append(name, amount, remove);
        ul.appendChild(li);
    });

    wrapper.appendChild(ul);

    return wrapper;
}

// ==============================
// KOKEN: ingrediënten klaarnemen en uit de frigo halen
// ==============================

const COOK_KEY = "maaltijdplanner-gekookt";

function loadCookState() {
    try {
        return JSON.parse(localStorage.getItem(COOK_KEY) || "{}");
    } catch (e) {
        return {};
    }
}

function saveCookState(state) {
    try {
        localStorage.setItem(COOK_KEY, JSON.stringify(state));
    } catch (e) {
        // niet erg
    }
}

// Haalt een ingrediënt uit de frigo. Geeft true terug als er niets aan de frigo wijzigde,
// anders { qty, unit, entryName, removed } zodat het ongedaan gemaakt kan worden.
async function deductFromFridge(parsed) {

    const entries = fridge.filter(entry => fridgeMatch(entry.name, parsed.name));

    if (entries.length === 0) return true;

    const hasQty = parsed.qty !== null;

    let need = 0;
    let wantedUnit = "";

    if (hasQty) {
        const [q, u] = toBaseUnit(parsed.qty, parsed.unit);
        need = q;
        wantedUnit = unitKey(u);
    }

    let deducted = 0;
    let entryName = "";
    const removed = [];

    for (const entry of entries) {

        const amount = parseAmount(entry.amount);

        // Hoeveelheid onbekend (of niet bij het recept): de hele regel gaat uit de frigo
        if (!hasQty || !amount) {

            if (await deleteFridgeItem(entry)) {
                removed.push({ name: entry.name, amount: entry.amount });
            }

            continue;
        }

        // Andere eenheid: niet te vergelijken, dus laten we de frigo ongemoeid
        if (amount.qty <= 0 || unitKey(amount.unit) !== wantedUnit || need <= 0) continue;

        const take = Math.min(need, amount.qty);
        const left = amount.qty - take;

        const ok = left > 0
            ? await updateFridgeItem(entry, entry.name, formatQty(left, amount.unit))
            : await deleteFridgeItem(entry);

        if (!ok) break;

        deducted += take;
        need -= take;
        entryName = entryName || entry.name;
    }

    if (deducted === 0 && removed.length === 0) return true;

    return { qty: deducted, unit: wantedUnit, entryName, removed };
}

// Zet een eerder afgehaalde hoeveelheid terug in de frigo
async function restoreToFridge(info, ingredientName) {

    if (info === true || !info) return;

    // Hele regels die verwijderd werden, opnieuw aanmaken
    for (const entry of info.removed || []) {
        await insertFridgeItem(entry.name, entry.amount);
    }

    if (!info.qty) return;

    const entry = fridge.find(candidate => {

        if (!fridgeMatch(candidate.name, ingredientName)) return false;

        const amount = parseAmount(candidate.amount);

        return amount && unitKey(amount.unit) === info.unit;
    });

    if (entry) {
        const amount = parseAmount(entry.amount);
        await updateFridgeItem(entry, entry.name, formatQty(amount.qty + info.qty, info.unit));
    } else {
        await insertFridgeItem(info.entryName || ingredientName, formatQty(info.qty, info.unit));
    }
}

// Namen van de gezinsleden, opgezocht via hun id (zo blijft de naam altijd actueel)
async function loadFamilyNames() {

    const { data, error } = await supabaseClient.rpc("family_member_names");

    if (error) {
        console.error("Namen laden mislukt:", error);
        return;
    }

    familyNames = new Map(
        (data || []).map(row => [row.user_id, { first: row.first_name, last: row.last_name }])
    );
}

// Id van de ingelogde gebruiker
async function getUserId() {

    const { data } = await supabaseClient.auth.getSession();

    return data?.session?.user?.id || null;
}

// Zet "gekookt door" (het id van de gebruiker) bij de maaltijden in de database
async function markCooked(mealList, userId) {

    const ids = mealList.map(meal => meal.id);

    const { error } = await supabaseClient
        .from("meals")
        .update({ cooked_by_id: userId, cooked_by: null })
        .in("id", ids);

    if (error) {
        console.error("Gekookt opslaan mislukt:", error);
        alert("Opslaan mislukt: " + error.message + "\n\nVoer in Supabase eerst de SQL voor 'cooked_by_id' uit.");
        return false;
    }

    mealList.forEach(meal => {
        meal.cookedById = userId;
        meal.cookedLegacy = "";
    });

    return true;
}

function isCooked(meal) {
    return Boolean(meal.cookedById || meal.cookedLegacy);
}

// Huidige voornaam van wie kookte (via id), of de oude opgeslagen tekst
function cookedLabel(meal) {

    if (meal.cookedById) {
        return familyNames.get(meal.cookedById)?.first || meal.cookedLegacy || "Iemand";
    }

    return meal.cookedLegacy || "";
}

// Wie kookte er? Bijvoorbeeld "Jan" of "Jan en Els"
function cookedByText(mealList) {

    const names = [...new Set(mealList.map(cookedLabel).filter(Boolean))];

    return names.length > 1
        ? names.slice(0, -1).join(", ") + " en " + names[names.length - 1]
        : names[0] || "";
}

function createCookedBadge(meal) {

    if (!isCooked(meal)) return null;

    const badge = document.createElement("span");
    badge.className = "type-badge cooked-badge";
    badge.textContent = `👨‍🍳 ${cookedLabel(meal)} heeft gekookt`;

    return badge;
}

// Volledig scherm met de ingrediënten van één of meer maaltijden
function openCooking(title, mealList, onFinished) {

    document.querySelector(".cook-overlay")?.remove();

    const overlay = document.createElement("div");
    overlay.className = "cook-overlay";

    document.body.appendChild(overlay);
    document.body.classList.add("cook-open");

    function close() {
        overlay.remove();
        document.body.classList.remove("cook-open");
    }

    // Stap 1: ingrediënten klaarnemen. Stap 2: uitleg, beschrijving en foto.
    let step = 1;
    const funnyTexts = new Map();

    function buildNav(buttons) {

        const nav = document.createElement("div");
        nav.className = "cook-nav";

        buttons.forEach(([label, className, handler]) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = className;
            button.textContent = label;
            button.addEventListener("click", handler);
            nav.appendChild(button);
        });

        return nav;
    }

    function renderStepTwo(inner) {

        const hint = document.createElement("p");
        hint.className = "shopping-note";
        hint.textContent = "Zo ga je aan de slag.";
        inner.appendChild(hint);

        mealList.forEach(meal => {

            const card = document.createElement("div");
            card.className = "shopping-meal cook-meal";

            const name = document.createElement("strong");
            name.textContent = "🍽️ " + meal.name;
            card.appendChild(name);

            const photo = createMealPhoto(meal.image);
            if (photo) card.appendChild(photo);

            const text = document.createElement("p");

            const summary = meal.url ? linkSummaries.get(meal.url) : undefined;

            if (meal.description) {
                text.className = "description cook-description";
                text.textContent = meal.description;
            } else if (meal.url && summary === undefined) {

                // Samenvatting van de link ophalen en daarna opnieuw tonen
                linkSummaries.set(meal.url, "loading");

                summarizeLink(meal.url).then(result => {
                    linkSummaries.set(meal.url, result);
                    if (step === 2 && document.body.contains(overlay)) render();
                });

                text.className = "cook-funny";
                text.textContent = "⏳ Een samenvatting van de link wordt opgehaald...";

            } else if (meal.url && summary === "loading") {

                text.className = "cook-funny";
                text.textContent = "⏳ Een samenvatting van de link wordt opgehaald...";

            } else if (meal.url && summary) {

                text.className = "cook-summary";
                text.textContent = summary;

            } else {
                // Geen beschrijving: elke keer een andere grappige tekst
                if (!funnyTexts.has(meal.id)) {
                    funnyTexts.set(meal.id, nextFunnyText());
                }
                text.className = "cook-funny";
                text.textContent = funnyTexts.get(meal.id);
            }

            card.appendChild(text);

            const link = createMealLink(meal.url);
            if (link) card.appendChild(link);

            inner.appendChild(card);
        });

        inner.appendChild(buildNav([
            ["‹ Terug", "week-cancel-button", () => { step = 1; render(); overlay.scrollTop = 0; }],
            ["Klaar", "week-save-button", async () => {

                const userId = await getUserId();

                await markCooked(mealList, userId);

                close();

                if (onFinished) onFinished();
            }]
        ]));
    }

    function render() {

        const state = loadCookState();

        overlay.innerHTML = "";

        const inner = document.createElement("div");
        inner.className = "cook-inner";

        const header = document.createElement("div");
        header.className = "cook-header";

        const h2 = document.createElement("h2");
        h2.textContent = "🍳 " + title;

        const closeButton = document.createElement("button");
        closeButton.type = "button";
        closeButton.className = "week-cancel-button";
        closeButton.textContent = "Sluiten";
        closeButton.addEventListener("click", close);

        header.append(h2, closeButton);
        inner.appendChild(header);

        if (step === 2) {
            renderStepTwo(inner);
            overlay.innerHTML = "";
            overlay.appendChild(inner);
            return;
        }

        const hint = document.createElement("p");
        hint.className = "shopping-note";
        hint.textContent =
            "Neem de ingrediënten klaar en vink ze af. De hoeveelheid gaat dan " +
            "uit je stock. Vink je iets per ongeluk af, dan zet je het " +
            "gewoon weer uit.";
        inner.appendChild(hint);

        mealList.forEach(meal => {

            const card = document.createElement("div");
            card.className = "shopping-meal cook-meal";

            const name = document.createElement("strong");
            name.textContent = "🍽️ " + meal.name;
            card.appendChild(name);

            const items = meal.ingredients || [];

            if (items.length === 0) {

                const none = document.createElement("p");
                none.className = "shopping-note";
                none.textContent = "Geen ingrediënten toegevoegd aan deze maaltijd.";
                card.appendChild(none);

                inner.appendChild(card);
                return;
            }

            const done = items.filter((_, index) => state[`${meal.id}|${index}`]).length;

            const progress = document.createElement("p");
            progress.className = "shopping-note";
            progress.textContent = `${done} van ${items.length} klaargenomen`;
            card.appendChild(progress);

            const ul = document.createElement("ul");
            ul.className = "shopping-list";

            items.forEach((text, index) => {

                const key = `${meal.id}|${index}`;
                const parsed = parseIngredient(text);

                const li = document.createElement("li");
                li.classList.toggle("done", Boolean(state[key]));

                const label = document.createElement("label");

                const box = document.createElement("input");
                box.type = "checkbox";
                box.checked = Boolean(state[key]);

                const main = document.createElement("span");
                main.className = "shopping-text";
                main.textContent = text;

                const note = document.createElement("small");

                if (state[key] && state[key] !== true) {
                    note.textContent = "✓ uit stock gehaald";
                } else if (!state[key]) {
                    const coverage = fridgeCoverage({
                        name: parsed.name,
                        qty: parsed.qty === null ? null : toBaseUnit(parsed.qty, parsed.unit)[0],
                        unit: parsed.qty === null ? "" : toBaseUnit(parsed.qty, parsed.unit)[1]
                    });

                    if (coverage === null) note.textContent = "niet in stock";
                    else if (coverage.covered) note.textContent = "📦 in stock";
                    else note.textContent = `📦 maar ${coverage.haveText} in stock`;
                }

                const wrap = document.createElement("span");
                wrap.className = "shopping-item";
                wrap.appendChild(main);
                if (note.textContent) wrap.appendChild(note);

                label.append(box, wrap);

                box.addEventListener("change", async () => {

                    box.disabled = true;

                    const current = loadCookState();

                    if (box.checked) {
                        current[key] = await deductFromFridge(parsed);
                    } else {
                        await restoreToFridge(current[key], parsed.name);
                        delete current[key];
                    }

                    saveCookState(current);
                    render();
                });

                li.appendChild(label);
                ul.appendChild(li);
            });

            card.appendChild(ul);
            inner.appendChild(card);
        });

        inner.appendChild(buildNav([
            ["Volgende ›", "week-save-button", () => { step = 2; render(); overlay.scrollTop = 0; }]
        ]));

        overlay.appendChild(inner);
    }

    render();
}

// Korte samenvatting van een receptlink (enkel de eerste stappen of de omschrijving van de pagina)
const linkSummaries = new Map();   // url -> tekst, "" (niets gevonden) of "loading"

function shorten(text, max) {
    return text.length <= max ? text : text.slice(0, max).replace(/\s+\S*$/, "") + "…";
}

async function summarizeLink(url) {

    const safeUrl = normalizeUrl(url);

    if (!safeUrl) return "";

    const html = await fetchThroughProxy(safeUrl);

    if (!html) return "";

    const page = parseRecipePage(html, safeUrl);

    if (page.steps.length > 0) {
        const shown = page.steps.slice(0, 4)
            .map((step, index) => `${index + 1}. ${shorten(step, 130)}`);
        if (page.steps.length > 4) shown.push("…");
        return shown.join("\n");
    }

    if (page.description) return shorten(page.description, 300);

    return "";
}

// Grappige teksten voor maaltijden zonder beschrijving. Telkens een andere.
const FUNNY_TEXTS = [
    "Geen beschrijving gevonden. Je bent nu op jezelf aangewezen, succes!",
    "Hier staat geen recept. Vertrouw op je neus en je gezond verstand.",
    "Er is geen uitleg. Improviseren is ook een kunst, chef!",
    "De kookgidsen zwijgen. Het is aan jou om geschiedenis te schrijven.",
    "Geen instructies beschikbaar. Proef regelmatig en hoop op het beste.",
    "Dit gerecht is een geheim. Zelfs de app weet niet hoe het moet.",
    "Je bent de chef vandaag. Niemand zal weten dat er geen recept was.",
    "Geen stappenplan. Houd een brandblusser in de buurt, voor de zekerheid.",
    "Hier ben je alleen met je kookkunsten. Zet je schort maar aan!",
    "Geen beschrijving. Een snuifje zout lost bijna alles op.",
    "Er is geen uitleg, maar je kan dit. Waarschijnlijk. Misschien.",
    "Kookvrijheid! Niemand die zegt hoe lang het in de pan moet."
];

let lastFunnyIndex = -1;

function nextFunnyText() {

    let index;

    do {
        index = Math.floor(Math.random() * FUNNY_TEXTS.length);
    } while (index === lastFunnyIndex && FUNNY_TEXTS.length > 1);

    lastFunnyIndex = index;

    return FUNNY_TEXTS[index];
}

function createCookButton(className = "edit") {

    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = "🍳";
    button.title = "Koken";
    button.setAttribute("aria-label", "Koken");

    return button;
}

// ----- Tabblad "Boodschappen" -----

function renderShopping() {

    const panel = document.getElementById("tabShopping");

    if (!panel) return;

    panel.querySelector(".shopping-host")?.remove();

    const host = document.createElement("div");
    host.className = "shopping-host";
    host.appendChild(buildShoppingPanel());

    panel.appendChild(host);
}

function setupShoppingTab() {

    if (document.getElementById("tabShopping")) return;

    const panel = document.createElement("div");
    panel.id = "tabShopping";
    panel.className = "tab-panel";
    panel.style.display = "none";

    const title = document.createElement("h2");
    title.className = "tab-title";
    title.textContent = "Boodschappen";
    panel.appendChild(title);

    document.getElementById("tabRecipes").after(panel);
    tabPanels.shopping = panel;

    const bar = document.querySelector("#tabBar .tab-bar-inner");

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.tab = "shopping";
    button.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2.5l2 11h10l2-8H7"/>' +
        '<circle cx="9.5" cy="19.5" r="1.4"/><circle cx="16.5" cy="19.5" r="1.4"/></svg>' +
        "<span>Boodschappen</span>";
    button.addEventListener("click", () => showTab("shopping"));

    bar.insertBefore(button, bar.querySelector('[data-tab="settings"]'));
}

// ==============================
// INLINE BEWERKEN WEEKOVERZICHT
// ==============================

// Gedeeld bewerkformulier voor maaltijden en recepten.
// save(naam, beschrijving, url) moet true teruggeven als het gelukt is.
function showEditForm(item, container, save, onDone, options = {}) {

    const oldImage = item.image || "";

    // Bestaande inhoud tijdelijk vervangen
    container.innerHTML = "";

    const form = document.createElement("div");
    form.className = "week-edit-form";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.value = item.name;
    nameInput.placeholder = "Naam";

    const descriptionInput = document.createElement("textarea");
    descriptionInput.value = item.description || "";
    descriptionInput.placeholder = "Beschrijving";

    const linkField = createLinkField("", item.url || "");

    const picker = createPhotoPicker(oldImage);

    const typePicker = createTypePicker(item.type || "");

    const ingredientsField = createIngredientsField(item.ingredients || []);

    // Nieuwe maaltijd: recepten voorstellen tijdens het typen + vinkje
    let nameField = nameInput;
    let recipeCheck = null;

    if (options.isNew) {

        const wrapper = document.createElement("div");
        wrapper.className = "autocomplete";

        const box = document.createElement("div");
        box.className = "suggestions";
        box.style.display = "none";

        wrapper.append(nameInput, box);
        nameField = wrapper;

        attachRecipeSuggestions(nameInput, box, (recipe) => {
            nameInput.value = recipe.name;
            descriptionInput.value = recipe.description;
            linkField.setValue(recipe.url);
            picker.setPath(recipe.image);
            typePicker.setValue(recipe.type);
            ingredientsField.setValue(recipe.ingredients);
        });

        recipeCheck = createRecipeCheckbox();
    }

    const actions = document.createElement("div");
    actions.className = "week-edit-actions";

    const saveButton = document.createElement("button");
    saveButton.className = "week-save-button";
    saveButton.textContent = "Opslaan";

    const cancelButton = document.createElement("button");
    cancelButton.className = "week-cancel-button";
    cancelButton.textContent = "Annuleren";

    saveButton.addEventListener("click", async () => {

        const newName = nameInput.value.trim();
        const newDescription = descriptionInput.value.trim();
        const newUrl = normalizeUrl(linkField.getValue());

        if (!newName) {
            alert("Vul een naam in.");
            nameInput.focus();
            return;
        }

        if (newUrl === null) {
            alert("Dit is geen geldige link.");
            linkField.focus();
            return;
        }

        // Nieuwe foto uploaden (indien gekozen)
        const photo = picker.getValue();
        let newImage = photo.path;

        if (photo.file) {
            newImage = await uploadPhoto(photo.file);
            if (newImage === null) return;
        }

        const ok = await save(
            newName, newDescription, newUrl, newImage,
            recipeCheck ? recipeCheck.isChecked() : false,
            typePicker.getValue(),
            ingredientsField.getValue()
        );

        if (!ok) {
            if (photo.file) await removePhoto(newImage);
            return;
        }

        // Oude foto opruimen als ze vervangen of verwijderd werd
        if (oldImage && oldImage !== newImage) {
            await deletePhotoIfUnused(oldImage);
        }

        onDone();
    });

    cancelButton.addEventListener("click", () => {
        onDone();
    });

    actions.append(saveButton, cancelButton);
    form.append(
        nameField,
        descriptionInput,
        typePicker.element,
        ingredientsField.element,
        createExtrasRow(
            linkField,
            picker,
            recipeCheck ? recipeCheck.element : null
        ),
        actions
    );
    container.appendChild(form);

    nameInput.focus();
    nameInput.select();
}

function showInlineEditor(key, index, mealContainer, onDone) {

    const meal = meals[key][index];

    showEditForm(
        meal,
        mealContainer,
        (name, description, url, image, addToRecipes, type, ingredients) =>
            updateMeal(key, index, name, description, url, image, type, ingredients),
        onDone
    );
}

// ==============================
// FORMULIER LEEGMAKEN
// ==============================

function cancelEdit() {

    document.getElementById("mealName").value = "";
    document.getElementById("mealDescription").value = "";
    mealLink.setValue("");
    mealPicker.setPath("");
    mealRecipeCheck.reset();
    mealTypePicker.reset();
    mealIngredients.reset();
}

// ==============================
// MAALTIJD TOEVOEGEN / OPSLAAN
// ==============================

document.getElementById("addMeal").addEventListener("click", async () => {

    const name = document.getElementById("mealName").value.trim();

    const description =
        document.getElementById("mealDescription").value.trim();

    if (!name) {
        alert("Vul eerst een naam voor de maaltijd in.");
        return;
    }

    const key = dateKey(selectedDate);

    const url = normalizeUrl(mealLink.getValue());

    if (url === null) {
        alert("Dit is geen geldige link.");
        return;
    }

    const photo = mealPicker.getValue();
    let image = photo.path;

    if (photo.file) {
        image = await uploadPhoto(photo.file);
        if (image === null) return;
    }

    const ok = await addMealWithOptionalRecipe(
        key, name, description, url, image, mealRecipeCheck.isChecked(),
        mealTypePicker.getValue(),
        mealIngredients.getValue()
    );

    if (!ok) {
        if (photo.file) await removePhoto(image);
        return;
    }

    cancelEdit();
    renderCalendar();
    renderMeals();
});

// ==============================
// VORIGE / VOLGENDE
// ==============================

document.getElementById("prev").addEventListener("click", () => {

    cancelEdit();

    if (currentView === "calendar") {

        currentDate = new Date(
            currentDate.getFullYear(),
            currentDate.getMonth() - 1,
            1
        );

        renderCalendar();

    } else {

        weekStart.setDate(weekStart.getDate() - 7);

        renderMealOverview();
    }
});

document.getElementById("next").addEventListener("click", () => {

    cancelEdit();

    if (currentView === "calendar") {

        currentDate = new Date(
            currentDate.getFullYear(),
            currentDate.getMonth() + 1,
            1
        );

        renderCalendar();

    } else {

        weekStart.setDate(weekStart.getDate() + 7);

        renderMealOverview();
    }
});

// ==============================
// WEERGAVE WISSELEN
// ==============================

function switchToCalendar() {

    currentView = "calendar";

    document.getElementById("calendarSection").style.display = "block";
    document.getElementById("listSection").style.display = "none";

    document.getElementById("calendarView").classList.add("active");
    document.getElementById("listView").classList.remove("active");

    updateNavigationTitle();
}

function switchToList() {

    currentView = "list";

    weekStart = getMonday(selectedDate);

    document.getElementById("calendarSection").style.display = "none";
    document.getElementById("listSection").style.display = "block";

    document.getElementById("calendarView").classList.remove("active");
    document.getElementById("listView").classList.add("active");

    cancelEdit();
    renderMealOverview();
}

document.getElementById("calendarView").addEventListener(
    "click",
    switchToCalendar
);

document.getElementById("listView").addEventListener(
    "click",
    switchToList
);

// ==============================
// APP STARTEN
// ==============================

// ==============================
// RECEPTEN
// ==============================

let recipes = [];

function sortRecipes() {
    recipes.sort((a, b) => a.name.localeCompare(b.name, "nl"));
}

async function loadRecipes() {

    const { data, error } = await supabaseClient
        .from("meals")
        .select("*")
        .is("meal_date", null)
        .or("meal_type.is.null,meal_type.neq.frigo")
        .order("name", { ascending: true });

    if (error) {
        console.error("Recepten laden mislukt:", error);
        alert("Recepten laden mislukt: " + error.message);
        return;
    }

    recipes = data.map(row => ({
        id: row.id,
        name: row.name,
        description: row.description || "",
        url: row.url || "",
        image: row.image_path || "",
        type: row.meal_type || "",
        ingredients: row.ingredients || []
    }));

    sortRecipes();
}

async function insertRecipe(name, description, url, image = "", type = "", ingredients = []) {

    const { data, error } = await supabaseClient
        .from("meals")
        .insert([{ name, description, url, image_path: image, meal_date: null, meal_type: type || null, ingredients }])
        .select();

    if (error) {
        console.error("Recept opslaan mislukt:", error);
        alert("Opslaan mislukt: " + error.message);
        return false;
    }

    recipes.push({
        id: data[0].id,
        name: data[0].name,
        description: data[0].description || "",
        url: data[0].url || "",
        image: data[0].image_path || "",
        type: data[0].meal_type || "",
        ingredients: data[0].ingredients || []
    });

    sortRecipes();

    return true;
}

// Past ingeplande maaltijden van dit recept aan na een wijziging van het recept.
// Velden die je bij een maaltijd zelf had aangepast, blijven ongemoeid.
function sameList(a, b) {
    return JSON.stringify(a || []) === JSON.stringify(b || []);
}

async function syncPlannedMeals(old, updated, recipeId) {

    const oldKey = old.name.trim().toLowerCase();
    const jobs = [];

    Object.values(meals).forEach(dayMeals => {

        dayMeals.forEach(meal => {

            // Gekoppeld via id; oudere maaltijden zonder koppeling vallen terug op de naam
            const isThisRecipe = meal.recipeId
                ? meal.recipeId === recipeId
                : meal.name.trim().toLowerCase() === oldKey;

            if (!isThisRecipe) return;

            const next = {
                name: meal.name === old.name ? updated.name : meal.name,
                description: meal.description === old.description
                    ? updated.description : meal.description,
                url: meal.url === old.url ? updated.url : meal.url,
                image: meal.image === old.image ? updated.image : meal.image,
                type: meal.type === old.type ? updated.type : meal.type,
                ingredients: sameList(meal.ingredients, old.ingredients)
                    ? updated.ingredients : meal.ingredients
            };

            if (
                next.name === meal.name &&
                next.description === meal.description &&
                next.url === meal.url &&
                next.image === meal.image &&
                next.type === meal.type &&
                sameList(next.ingredients, meal.ingredients)
            ) {
                return;
            }

            jobs.push(
                supabaseClient
                    .from("meals")
                    .update({
                        name: next.name,
                        description: next.description,
                        url: next.url,
                        image_path: next.image,
                        meal_type: next.type || null,
                        ingredients: next.ingredients || [],
                        recipe_id: recipeId
                    })
                    .eq("id", meal.id)
                    .then(({ error }) => {
                        if (error) {
                            console.error("Maaltijd bijwerken mislukt:", error);
                        } else {
                            Object.assign(meal, next, { recipeId });
                        }
                    })
            );
        });
    });

    await Promise.all(jobs);
}

async function updateRecipe(recipe, name, description, url, image = "", type = "", ingredients = []) {

    const old = {
        name: recipe.name,
        description: recipe.description,
        url: recipe.url,
        image: recipe.image,
        type: recipe.type || "",
        ingredients: recipe.ingredients || []
    };

    const { error } = await supabaseClient
        .from("meals")
        .update({ name, description, url, image_path: image, meal_type: type || null, ingredients })
        .eq("id", recipe.id);

    if (error) {
        console.error("Recept wijzigen mislukt:", error);
        alert("Wijzigen mislukt: " + error.message);
        return false;
    }

    recipe.name = name;
    recipe.description = description;
    recipe.url = url;
    recipe.image = image;
    recipe.type = type;
    recipe.ingredients = ingredients;

    // Ook de maaltijden die dit recept op een dag hebben, bijwerken
    await syncPlannedMeals(old, { name, description, url, image, type, ingredients }, recipe.id);

    sortRecipes();

    return true;
}

async function deleteRecipe(recipe) {

    const { error } = await supabaseClient
        .from("meals")
        .delete()
        .eq("id", recipe.id);

    if (error) {
        console.error("Recept verwijderen mislukt:", error);
        alert("Verwijderen mislukt: " + error.message);
        return false;
    }

    recipes = recipes.filter(item => item.id !== recipe.id);

    // Ingeplande maaltijden blijven bestaan, maar zijn niet meer aan dit recept gekoppeld
    Object.values(meals).forEach(dayMeals => dayMeals.forEach(meal => {
        if (meal.recipeId === recipe.id) meal.recipeId = "";
    }));

    await deletePhotoIfUnused(recipe.image);

    return true;
}

// ----- Filters voor de receptenlijst -----

const recipeFilter = {
    search: "",
    sort: "az",
    withPhoto: false,
    withLink: false,
    neverPlanned: false,
    type: ""
};

const SORT_OPTIONS = [
    ["az", "A–Z"],
    ["recent", "Laatst ingepland"],
    ["oldest", "Langst geleden"],
    ["popular", "Meest gekozen"]
];

const TOGGLE_OPTIONS = [
    ["withPhoto", "📷 Met foto"],
    ["withLink", "🔗 Met link"],
    ["neverPlanned", "Nog nooit ingepland"]
];

function buildRecipeFilterBar() {

    const list = document.getElementById("recipeList");

    if (!list || document.getElementById("recipeFilters")) return;

    const bar = document.createElement("div");
    bar.id = "recipeFilters";
    bar.className = "recipe-filters";

    const search = document.createElement("input");
    search.type = "search";
    search.className = "recipe-search";
    search.placeholder = "Zoek in recepten...";
    search.autocomplete = "off";

    search.addEventListener("input", () => {
        recipeFilter.search = search.value.trim().toLowerCase();
        renderRecipes();
    });

    const chips = document.createElement("div");
    chips.className = "chip-scroll";

    const sortButtons = [];

    SORT_OPTIONS.forEach(([value, label]) => {

        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "filter-chip";
        chip.textContent = label;

        chip.addEventListener("click", () => {
            recipeFilter.sort = value;
            sortButtons.forEach(([button, v]) =>
                button.classList.toggle("active", v === value)
            );
            renderRecipes();
        });

        chip.classList.toggle("active", recipeFilter.sort === value);
        sortButtons.push([chip, value]);
        chips.appendChild(chip);
    });

    const divider = document.createElement("span");
    divider.className = "chip-divider";
    chips.appendChild(divider);

    TOGGLE_OPTIONS.forEach(([key, label]) => {

        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "filter-chip";
        chip.textContent = label;

        chip.addEventListener("click", () => {
            recipeFilter[key] = !recipeFilter[key];
            chip.classList.toggle("active", recipeFilter[key]);
            renderRecipes();
        });

        chips.appendChild(chip);
    });

    const typeDivider = document.createElement("span");
    typeDivider.className = "chip-divider";
    chips.appendChild(typeDivider);

    const typeButtons = [];

    MEAL_TYPES.forEach(([key, label, icon]) => {

        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "filter-chip";
        chip.textContent = `${icon} ${label}`;

        chip.addEventListener("click", () => {
            recipeFilter.type = recipeFilter.type === key ? "" : key;
            typeButtons.forEach(([button, k]) =>
                button.classList.toggle("active", k === recipeFilter.type)
            );
            renderRecipes();
        });

        typeButtons.push([chip, key]);
        chips.appendChild(chip);
    });

    bar.append(search, chips);
    list.parentNode.insertBefore(bar, list);
}

// Per receptnaam: wanneer laatst / eerstvolgende ingepland en hoe vaak
function getRecipeStats() {

    const today = dateKey(new Date());
    const stats = {};

    Object.entries(meals).forEach(([date, dayMeals]) => {

        dayMeals.forEach(meal => {

            // Per recept-id; zonder koppeling zoeken we het recept op naam
            const key = meal.recipeId
                || findRecipeByName(meal.name)?.id
                || meal.name.trim().toLowerCase();

            if (!stats[key]) {
                stats[key] = { last: null, next: null, count: 0 };
            }

            const stat = stats[key];

            stat.count++;

            if (date <= today) {
                if (!stat.last || date > stat.last) stat.last = date;
            } else if (!stat.next || date < stat.next) {
                stat.next = date;
            }
        });
    });

    return stats;
}

function recipeMetaText(stat) {

    const parts = [];

    if (stat.next) {
        parts.push(`Gepland op ${formatDayMonth(stat.next)}`);
    }

    if (stat.last) {
        parts.push(
            `Laatst ${formatDayMonth(stat.last)} (${relativeDays(stat.last)})`
        );
    }

    if (stat.count > 1) {
        parts.push(`${stat.count}× ingepland`);
    }

    if (parts.length === 0) {
        return "Nog nooit ingepland";
    }

    return parts.join(" · ");
}

function renderRecipes() {

    buildRecipeFilterBar();

    const list = document.getElementById("recipeList");
    list.innerHTML = "";

    if (recipes.length === 0) {
        const empty = document.createElement("p");
        empty.className = "no-meal";
        empty.textContent = "Nog geen recepten opgeslagen.";
        list.appendChild(empty);
        return;
    }

    const stats = getRecipeStats();
    const emptyStat = { last: null, next: null, count: 0 };

    const statOf = (recipe) =>
        stats[recipe.id] || emptyStat;

    // Filteren
    let visible = recipes.filter(recipe => {

        if (recipeFilter.search) {
            const text = (recipe.name + " " + recipe.description + " " + (recipe.ingredients || []).join(" ")).toLowerCase();
            if (!text.includes(recipeFilter.search)) return false;
        }

        if (recipeFilter.type && recipe.type !== recipeFilter.type) return false;
        if (recipeFilter.withPhoto && !recipe.image) return false;
        if (recipeFilter.withLink && !recipe.url) return false;
        if (recipeFilter.neverPlanned && statOf(recipe).count > 0) return false;

        return true;
    });

    // Sorteren
    const byName = (a, b) => a.name.localeCompare(b.name, "nl");

    visible = [...visible].sort((a, b) => {

        const statA = statOf(a);
        const statB = statOf(b);

        if (recipeFilter.sort === "recent") {
            // Recent eerst, nooit ingepland onderaan
            if (statA.last !== statB.last) {
                if (!statA.last) return 1;
                if (!statB.last) return -1;
                return statA.last < statB.last ? 1 : -1;
            }
        }

        if (recipeFilter.sort === "oldest") {
            // Nooit ingepland eerst, daarna het langst geleden
            if (statA.last !== statB.last) {
                if (!statA.last) return -1;
                if (!statB.last) return 1;
                return statA.last < statB.last ? -1 : 1;
            }
        }

        if (recipeFilter.sort === "popular" && statA.count !== statB.count) {
            return statB.count - statA.count;
        }

        return byName(a, b);
    });

    if (visible.length === 0) {
        const empty = document.createElement("p");
        empty.className = "no-meal";
        empty.textContent = "Geen recepten gevonden met deze filters.";
        list.appendChild(empty);
        return;
    }

    visible.forEach(recipe => {

        const card = document.createElement("div");
        card.className = "meal-card";

        const header = document.createElement("div");
        header.className = "meal-card-header";

        const title = document.createElement("h4");
        title.textContent = "📖 " + recipe.name;

        const actions = document.createElement("div");
        actions.className = "meal-actions";

        const editButton = document.createElement("button");
        editButton.className = "edit";
        editButton.textContent = "✏️";
        editButton.title = "Bewerken";
        editButton.setAttribute("aria-label", "Bewerken");

        editButton.addEventListener("click", () => {
            showEditForm(
                recipe,
                card,
                (name, description, url, image, addToRecipes, type, ingredients) =>
                    updateRecipe(recipe, name, description, url, image, type, ingredients),
                renderRecipes
            );
        });

        const deleteButton = document.createElement("button");
        deleteButton.className = "delete";
        deleteButton.textContent = "🗑️";
        deleteButton.title = "Verwijderen";
        deleteButton.setAttribute("aria-label", "Verwijderen");

        deleteButton.addEventListener("click", async () => {

            const sure = await confirmDialog(
                "Recept verwijderen?",
                `"${recipe.name}" wordt verwijderd uit je recepten. ` +
                "Al ingeplande maaltijden blijven staan."
            );

            if (!sure) return;

            const ok = await deleteRecipe(recipe);
            if (ok) renderRecipes();
        });

        actions.append(editButton, deleteButton);
        header.append(title, actions);

        card.appendChild(header);

        const meta = document.createElement("p");
        meta.className = "recipe-meta";
        meta.textContent = recipeMetaText(statOf(recipe));
        card.appendChild(meta);

        const typeBadge = createTypeBadge(recipe.type);
        if (typeBadge) card.appendChild(typeBadge);

        if (recipe.description) {
            const description = createDescription(recipe.description);
            card.appendChild(description);
        }

        const ingredientList = createIngredientsList(recipe.ingredients);
        if (ingredientList) card.appendChild(ingredientList);

        const photo = createMealPhoto(recipe.image);
        if (photo) card.appendChild(photo);

        const link = createMealLink(recipe.url);
        if (link) card.appendChild(link);

        // Recept inplannen op een dag
        const planArea = document.createElement("div");
        planArea.className = "plan-area";

        const planButton = document.createElement("button");
        planButton.className = "add-from-list";
        planButton.textContent = "📅 Inplannen";

        const planRow = document.createElement("div");
        planRow.className = "plan-row";
        planRow.style.display = "none";

        const dateInput = document.createElement("input");
        dateInput.type = "date";
        dateInput.value = dateKey(selectedDate);

        const confirmButton = document.createElement("button");
        confirmButton.className = "week-save-button";
        confirmButton.textContent = "Plan in";

        planButton.addEventListener("click", () => {
            const open = planRow.style.display === "none";
            planRow.style.display = open ? "flex" : "none";
        });

        confirmButton.addEventListener("click", async () => {

            if (!dateInput.value) {
                alert("Kies eerst een datum.");
                return;
            }

            const ok = await insertMeal(
                dateInput.value,
                recipe.name,
                recipe.description,
                recipe.url,
                recipe.image,
                recipe.type,
                recipe.ingredients,
                recipe.id
            );

            if (!ok) return;

            renderCalendar();
            renderMeals();

            // Herlaadt de lijst, waardoor "Gepland op ..." meteen verschijnt
            renderRecipes();
        });

        planRow.append(dateInput, confirmButton);
        planArea.append(planButton, planRow);
        card.appendChild(planArea);

        list.appendChild(card);
    });
}

document.getElementById("addRecipe").addEventListener("click", async () => {

    const name = document.getElementById("recipeName").value.trim();
    const description = document.getElementById("recipeDescription").value.trim();
    const url = normalizeUrl(recipeLink.getValue());

    if (!name) {
        alert("Vul eerst een naam voor het recept in.");
        return;
    }

    if (url === null) {
        alert("Dit is geen geldige link.");
        return;
    }

    const photo = recipePicker.getValue();
    let image = photo.path;

    if (photo.file) {
        image = await uploadPhoto(photo.file);
        if (image === null) return;
    }

    const ok = await insertRecipe(name, description, url, image, recipeTypePicker.getValue(), recipeIngredients.getValue());

    if (!ok) {
        if (photo.file) await removePhoto(image);
        return;
    }

    recipePicker.setPath("");
    document.getElementById("recipeName").value = "";
    document.getElementById("recipeDescription").value = "";
    recipeLink.setValue("");
    recipeTypePicker.reset();
    recipeIngredients.reset();

    renderRecipes();
});

// ==============================
// RECEPTEN VOORSTELLEN BIJ TYPEN
// ==============================

// Toont onder een naamveld de passende recepten; onPick krijgt het gekozen recept
function attachRecipeSuggestions(input, box, onPick) {

    function hide() {
        box.style.display = "none";
        box.innerHTML = "";
    }

    function show() {

        const query = input.value.trim().toLowerCase();

        if (!query) {
            hide();
            return;
        }

        const matches = recipes
            .filter(recipe => recipe.name.toLowerCase().includes(query))
            .slice(0, 5);

        if (matches.length === 0) {
            hide();
            return;
        }

        box.innerHTML = "";

        matches.forEach(recipe => {

            const item = document.createElement("button");
            item.type = "button";
            item.className = "suggestion";

            const name = document.createElement("span");
            name.textContent = "📖 " + recipe.name;

            const tag = document.createElement("small");
            tag.textContent = "Recept";

            item.append(name, tag);

            // mousedown i.p.v. click, zodat het veld niet eerst zijn focus verliest
            item.addEventListener("mousedown", (event) => {
                event.preventDefault();
                onPick(recipe);
                hide();
            });

            box.appendChild(item);
        });

        box.style.display = "block";
    }

    input.addEventListener("input", show);
    input.addEventListener("focus", show);
    input.addEventListener("blur", hide);

    input.addEventListener("keydown", (event) => {
        if (event.key === "Escape") hide();
    });
}

// Maandweergave: recept kiezen vult naam, beschrijving, link en foto in
const mealNameInput = document.getElementById("mealName");
const suggestionBox = document.getElementById("recipeSuggestions");

attachRecipeSuggestions(mealNameInput, suggestionBox, (recipe) => {
    mealNameInput.value = recipe.name;
    document.getElementById("mealDescription").value = recipe.description;
    mealLink.setValue(recipe.url);
    mealPicker.setPath(recipe.image);
    mealTypePicker.setValue(recipe.type);
    mealIngredients.setValue(recipe.ingredients);
});

// ==============================
// TABS
// ==============================

const tabPanels = {
    planning: document.getElementById("tabPlanning"),
    recipes: document.getElementById("tabRecipes"),
    settings: document.getElementById("tabSettings")
};

setupShoppingTab();

function showTab(name) {

    Object.entries(tabPanels).forEach(([key, panel]) => {
        panel.style.display = key === name ? "block" : "none";
    });

    document.querySelectorAll("#tabBar button").forEach(button => {
        button.classList.toggle("active", button.dataset.tab === name);
    });

    if (name === "recipes") {
        renderRecipes();
    }

    if (name === "shopping") {
        resetShoppingIfEmpty();
        renderShopping();
    }

    if (name === "admin") {
        openAdminTab();
    }

    if (name === "planning") {
        // Toont wijzigingen die vanuit de recepten gebeurd zijn
        renderCalendar();
        renderMeals();

        if (currentView === "list") renderMealOverview();
    }

    window.scrollTo({ top: 0 });
}

document.querySelectorAll("#tabBar button").forEach(button => {
    button.addEventListener("click", () => showTab(button.dataset.tab));
});

// ==============================
// INSTELLINGEN
// ==============================

function renderSettings(user) {

    const email = user?.email;
    const first = user?.user_metadata?.first_name || "";
    const last = user?.user_metadata?.last_name || "";
    const fullName = `${first} ${last}`.trim();

    fillPersonalFields(user);

    document.getElementById("settingsFamilyName").textContent =
        currentFamily ? currentFamily.name : "Geen gezin";

    document.getElementById("settingsFamilyCode").textContent =
        currentFamily ? currentFamily.inviteCode : "–";

    document.getElementById("settingsEmail").textContent = email || "";
}

document.getElementById("copyCode").addEventListener("click", async () => {

    const button = document.getElementById("copyCode");

    try {
        if (!currentFamily) return;

        await navigator.clipboard.writeText(currentFamily.inviteCode);
        button.textContent = "Gekopieerd ✓";
    } catch {
        button.textContent = "Selecteer & kopieer";
    }

    setTimeout(() => {
        button.textContent = "Kopieer";
    }, 2000);
});

// ==============================
// BEHEER (alleen voor admins)
// ==============================

let isAdmin = false;
let homeFamilyId = null;   // eigen gezin van de admin

// Wisselt als admin van gezin (null = terug naar eigen gezin)
async function switchFamily(familyId) {

    const target = familyId && familyId !== homeFamilyId ? familyId : null;

    const { error } = await supabaseClient.auth.updateUser({
        data: { active_family: target }
    });

    if (error) {
        alert("Wisselen mislukt: " + error.message);
        return false;
    }

    // Nieuwe sessie ophalen zodat de database het gekozen gezin gebruikt
    const refreshed = await supabaseClient.auth.refreshSession();

    if (refreshed.error) {
        alert("Wisselen mislukt: " + refreshed.error.message);
        return false;
    }

    meals = {};
    recipes = [];
    await enterApp();
    return true;
}

// Keuzelijst bovenaan de app (enkel admins)
async function renderFamilySwitcher() {

    let bar = document.getElementById("familySwitcher");

    if (!isAdmin) {
        bar?.remove();
        return;
    }

    if (!bar) {
        bar = document.createElement("div");
        bar.id = "familySwitcher";
        bar.className = "family-switcher";
        appScreen.prepend(bar);
    }

    const { data } = await supabaseClient.rpc("admin_list_families");
    const families = data || [];

    bar.innerHTML = "";

    const label = document.createElement("span");
    label.textContent = "Gezin";

    const select = document.createElement("select");
    select.setAttribute("aria-label", "Gezin wisselen");

    if (!homeFamilyId) {
        const none = document.createElement("option");
        none.value = "";
        none.textContent = "Geen gezin gekozen";
        select.appendChild(none);
    }

    families.forEach(family => {
        const option = document.createElement("option");
        option.value = family.id;
        option.textContent =
            (family.id === homeFamilyId ? "★ " : "") + family.name;
        select.appendChild(option);
    });

    select.value = currentFamily?.id || "";

    select.addEventListener("change", () => switchFamily(select.value || null));

    bar.append(label, select);
}
let adminSelfId = null;
let adminFamilies = [];
let adminUsers = [];
let adminView = "families";   // "families" of "users"
let adminEdit = false;        // bewerkmodus aan/uit
let adminSearch = "";

const ADMIN_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/>' +
    '<circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.2c2.4.1 4.5 1.9 4.5 4.8"/>' +
    '</svg>';

// Maakt de tab "Beheer" aan voor admins (en verwijdert hem voor anderen)
function setupAdminUi() {

    const bar = document.querySelector("#tabBar .tab-bar-inner");

    let button = bar.querySelector('[data-tab="admin"]');
    let panel = document.getElementById("tabAdmin");

    if (!isAdmin) {
        button?.remove();
        panel?.remove();
        delete tabPanels.admin;
        return;
    }

    if (!panel) {
        panel = document.createElement("div");
        panel.id = "tabAdmin";
        panel.className = "tab-panel";
        panel.style.display = "none";
        document.getElementById("tabSettings").after(panel);
    }

    tabPanels.admin = panel;

    if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.dataset.tab = "admin";
        button.innerHTML = ADMIN_ICON + "<span>Beheer</span>";
        button.addEventListener("click", () => showTab("admin"));

        bar.insertBefore(button, bar.querySelector('[data-tab="settings"]'));
    }
}

async function loadAdminData() {

    const [families, users] = await Promise.all([
        supabaseClient.rpc("admin_list_families"),
        supabaseClient.rpc("admin_list_users")
    ]);

    const error = families.error || users.error;

    if (error) {
        console.error("Beheerdata laden mislukt:", error);
        alert("Beheerdata laden mislukt: " + error.message);
        return false;
    }

    adminFamilies = families.data || [];
    adminUsers = users.data || [];

    return true;
}

async function openAdminTab() {

    const panel = tabPanels.admin;

    if (!panel) return;

    if (adminFamilies.length === 0 && adminUsers.length === 0) {
        panel.textContent = "Laden...";
    }

    await loadAdminData();
    renderAdmin();
}

// Voert een beheeractie uit; geeft true terug als het gelukt is
async function adminCall(functionName, args) {

    const { error } = await supabaseClient.rpc(functionName, args);

    if (error) {
        console.error(error);
        alert(error.message);
        return false;
    }

    return true;
}

// Na een wijziging: lijst vernieuwen (en opnieuw starten als je eigen gezin veranderde)
async function afterAdminChange() {

    const mine = await loadFamily();

    if ((mine?.id || null) !== (currentFamily?.id || null)) {
        await enterApp();
        return;
    }

    if (mine) currentFamily = mine;

    await loadAdminData();
    renderAdmin();
}

function adminDate(iso) {

    if (!iso) return "nooit";

    return new Date(iso).toLocaleDateString("nl-BE", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

function adminFullName(user) {

    const name = `${user.first_name || ""} ${user.last_name || ""}`.trim();

    return name || "(geen naam)";
}

function createSwitch(options, active, onPick) {

    const wrapper = document.createElement("div");
    wrapper.className = "view-switch";

    options.forEach(([value, label]) => {

        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.classList.toggle("active", value === active);
        button.addEventListener("click", () => onPick(value));

        wrapper.appendChild(button);
    });

    return wrapper;
}

function renderAdmin() {

    const panel = tabPanels.admin;

    if (!panel) return;

    panel.innerHTML = "";
    panel.classList.toggle("admin-editing", adminEdit);

    const title = document.createElement("h2");
    title.className = "tab-title";
    title.textContent = "Beheer";

    const summary = document.createElement("p");
    summary.className = "admin-summary";
    summary.textContent =
        `${adminFamilies.length} gezinnen · ${adminUsers.length} gebruikers`;

    const viewSwitch = createSwitch(
        [["families", "Gezinnen"], ["users", "Gebruikers"]],
        adminView,
        (value) => { adminView = value; renderAdmin(); }
    );

    const modeSwitch = createSwitch(
        [["view", "Bekijken"], ["edit", "✏️ Bewerken"]],
        adminEdit ? "edit" : "view",
        (value) => { adminEdit = value === "edit"; renderAdmin(); }
    );

    const search = document.createElement("input");
    search.type = "search";
    search.className = "recipe-search";
    search.placeholder = "Zoeken...";
    search.autocomplete = "off";
    search.value = adminSearch;

    search.addEventListener("input", () => {
        adminSearch = search.value.trim().toLowerCase();
        renderAdminList();
    });

    const list = document.createElement("div");
    list.id = "adminList";

    panel.append(title, summary, viewSwitch, modeSwitch, search, list);

    renderAdminList();
}

function renderAdminList() {

    const list = document.getElementById("adminList");

    if (!list) return;

    list.innerHTML = "";

    const query = adminSearch;
    let cards = [];

    if (adminView === "families") {

        cards = adminFamilies
            .filter(family => {

                if (!query) return true;

                const members = adminUsers
                    .filter(user => user.family_id === family.id)
                    .map(user => adminFullName(user) + " " + user.email)
                    .join(" ");

                return (family.name + " " + family.invite_code + " " + members)
                    .toLowerCase()
                    .includes(query);
            })
            .map(buildAdminFamilyCard);

    } else {

        cards = adminUsers
            .filter(user =>
                !query ||
                (adminFullName(user) + " " + user.email + " " +
                    (user.family_name || ""))
                    .toLowerCase()
                    .includes(query)
            )
            .map(buildAdminUserCard);
    }

    if (cards.length === 0) {
        const empty = document.createElement("p");
        empty.className = "no-meal";
        empty.textContent = "Niets gevonden.";
        list.appendChild(empty);
        return;
    }

    cards.forEach(card => list.appendChild(card));
}

function adminActions(onEdit, onDelete) {

    const actions = document.createElement("div");
    actions.className = "meal-actions";

    const editButton = document.createElement("button");
    editButton.className = "edit";
    editButton.textContent = "✏️";
    editButton.title = "Bewerken";
    editButton.setAttribute("aria-label", "Bewerken");
    editButton.addEventListener("click", onEdit);
    actions.appendChild(editButton);

    if (onDelete) {
        const deleteButton = document.createElement("button");
        deleteButton.className = "delete";
        deleteButton.textContent = "🗑️";
        deleteButton.title = "Verwijderen";
        deleteButton.setAttribute("aria-label", "Verwijderen");
        deleteButton.addEventListener("click", onDelete);
        actions.appendChild(deleteButton);
    }

    return actions;
}

function buildAdminFamilyCard(family) {

    const card = document.createElement("div");
    card.className = "meal-card admin-card";

    const header = document.createElement("div");
    header.className = "meal-card-header";

    const title = document.createElement("h4");
    title.textContent = "👪 " + family.name;

    header.appendChild(title);

    if (adminEdit) {
        header.appendChild(adminActions(
            () => showAdminFamilyEditor(card, family),
            async () => {

                const sure = await confirmDialog(
                    "Gezin verwijderen?",
                    `"${family.name}" en alle maaltijden en recepten van dit gezin ` +
                    "worden definitief verwijderd. De leden blijven bestaan, maar zonder gezin."
                );

                if (!sure) return;

                const ok = await adminCall("admin_delete_family", {
                    p_family_id: family.id
                });

                if (ok) await afterAdminChange();
            }
        ));
    }

    const meta = document.createElement("p");
    meta.className = "admin-meta";
    meta.textContent =
        `Code ${family.invite_code} · ${family.member_count} leden · ` +
        `${family.meal_count} maaltijden · ${family.recipe_count} recepten · ` +
        `aangemaakt ${adminDate(family.created_at)}`;

    card.append(header, meta);

    const viewButton = document.createElement("button");
    viewButton.type = "button";
    viewButton.className = "link-button admin-view";
    viewButton.textContent =
        currentFamily?.id === family.id ? "✓ Dit gezin wordt bekeken" : "Bekijk dit gezin";
    viewButton.disabled = currentFamily?.id === family.id;
    viewButton.addEventListener("click", async () => {
        await switchFamily(family.id);
        showTab("planning");
    });
    card.appendChild(viewButton);

    const members = adminUsers.filter(user => user.family_id === family.id);

    if (members.length > 0) {

        const list = document.createElement("ul");
        list.className = "admin-members";

        members.forEach(user => {
            const item = document.createElement("li");
            item.textContent = `${adminFullName(user)} · ${user.email}`;
            list.appendChild(item);
        });

        card.appendChild(list);
    }

    return card;
}

function buildAdminUserCard(user) {

    const card = document.createElement("div");
    card.className = "meal-card admin-card";

    const header = document.createElement("div");
    header.className = "meal-card-header";

    const title = document.createElement("h4");
    title.textContent = "👤 " + adminFullName(user);

    if (user.is_admin) {
        const badge = document.createElement("span");
        badge.className = "admin-badge";
        badge.textContent = "Admin";
        title.append(" ", badge);
    }

    header.appendChild(title);

    if (adminEdit) {

        const isSelf = user.user_id === adminSelfId;

        header.appendChild(adminActions(
            () => showAdminUserEditor(card, user),
            isSelf ? null : async () => {

                const sure = await confirmDialog(
                    "Gebruiker verwijderen?",
                    `Het account van ${user.email} wordt definitief verwijderd.`
                );

                if (!sure) return;

                const ok = await adminCall("admin_delete_user", {
                    p_user_id: user.user_id
                });

                if (ok) await afterAdminChange();
            }
        ));
    }

    const email = document.createElement("p");
    email.className = "admin-meta";
    email.textContent = user.email;

    const meta = document.createElement("p");
    meta.className = "admin-meta";
    meta.textContent =
        `Gezin: ${user.family_name || "geen gezin"} · ` +
        `geregistreerd ${adminDate(user.created_at)} · ` +
        `laatst ingelogd ${adminDate(user.last_sign_in_at)}`;

    card.append(header, email, meta);

    return card;
}

// Gezin hernoemen (in de kaart zelf)
function showAdminFamilyEditor(card, family) {

    card.innerHTML = "";

    const form = document.createElement("div");
    form.className = "week-edit-form";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.value = family.name;
    nameInput.placeholder = "Naam van het gezin";

    const actions = document.createElement("div");
    actions.className = "week-edit-actions";

    const save = document.createElement("button");
    save.className = "week-save-button";
    save.textContent = "Opslaan";

    const cancel = document.createElement("button");
    cancel.className = "week-cancel-button";
    cancel.textContent = "Annuleren";

    save.addEventListener("click", async () => {

        const name = nameInput.value.trim();

        if (!name) {
            alert("Vul een naam in.");
            return;
        }

        const ok = await adminCall("admin_update_family", {
            p_family_id: family.id,
            p_name: name
        });

        if (ok) await afterAdminChange();
    });

    cancel.addEventListener("click", renderAdminList);

    actions.append(save, cancel);
    form.append(nameInput, actions);
    card.appendChild(form);

    nameInput.focus();
    nameInput.select();
}

// Gebruiker bewerken: naam en gezin
function showAdminUserEditor(card, user) {

    card.innerHTML = "";

    const form = document.createElement("div");
    form.className = "week-edit-form";

    const firstInput = document.createElement("input");
    firstInput.type = "text";
    firstInput.value = user.first_name || "";
    firstInput.placeholder = "Voornaam";

    const lastInput = document.createElement("input");
    lastInput.type = "text";
    lastInput.value = user.last_name || "";
    lastInput.placeholder = "Achternaam";

    const familySelect = document.createElement("select");

    const none = document.createElement("option");
    none.value = "";
    none.textContent = "Geen gezin";
    familySelect.appendChild(none);

    adminFamilies.forEach(family => {
        const option = document.createElement("option");
        option.value = family.id;
        option.textContent = family.name;
        familySelect.appendChild(option);
    });

    familySelect.value = user.family_id || "";

    const email = document.createElement("p");
    email.className = "admin-meta";
    email.textContent = user.email;

    const actions = document.createElement("div");
    actions.className = "week-edit-actions";

    const save = document.createElement("button");
    save.className = "week-save-button";
    save.textContent = "Opslaan";

    const cancel = document.createElement("button");
    cancel.className = "week-cancel-button";
    cancel.textContent = "Annuleren";

    save.addEventListener("click", async () => {

        const first = firstInput.value.trim();
        const last = lastInput.value.trim();

        let ok = await adminCall("admin_update_user", {
            p_user_id: user.user_id,
            p_first: first,
            p_last: last
        });

        if (ok && familySelect.value !== (user.family_id || "")) {
            ok = await adminCall("admin_set_user_family", {
                p_user_id: user.user_id,
                p_family_id: familySelect.value || null
            });
        }

        if (ok) await afterAdminChange();
    });

    cancel.addEventListener("click", renderAdminList);

    actions.append(save, cancel);
    form.append(email, firstInput, lastInput, familySelect, actions);
    card.appendChild(form);

    firstInput.focus();
}

const loginScreen = document.getElementById("loginScreen");
const familyScreen = document.getElementById("familyScreen");
const appScreen = document.getElementById("appScreen");

const loginForm = document.getElementById("loginForm");
const loginError = document.getElementById("loginError");
const loginInfo = document.getElementById("loginInfo");
const loginButton = document.getElementById("loginButton");
const toggleAuthMode = document.getElementById("toggleAuthMode");
const familyError = document.getElementById("familyError");

// Scherm "Nieuw wachtwoord" (bereikt via de link in de mail)
const resetScreen = document.createElement("div");
resetScreen.id = "resetScreen";
resetScreen.className = "app login-card";
resetScreen.style.display = "none";
resetScreen.innerHTML =
    '<svg class="logo logo-large" role="img" aria-label="Logo"><use href="#appLogo"/></svg>' +
    "<h1>Nieuw wachtwoord</h1>" +
    "<p>Kies een nieuw wachtwoord voor je account</p>" +
    '<form class="login-form" id="resetForm">' +
    '<input type="password" id="resetPassword" placeholder="Nieuw wachtwoord" autocomplete="new-password" required>' +
    '<input type="password" id="resetPasswordConfirm" placeholder="Herhaal nieuw wachtwoord" autocomplete="new-password" required>' +
    '<p class="login-error" id="resetError"></p>' +
    '<button id="resetButton" type="submit">Wachtwoord opslaan</button>' +
    "</form>";

document.body.insertBefore(resetScreen, document.getElementById("tabBar"));

// Voornaam en achternaam (enkel zichtbaar bij registreren)
const registerFields = document.createElement("div");
registerFields.className = "register-fields";
registerFields.style.display = "none";

const firstNameInput = document.createElement("input");
firstNameInput.type = "text";
firstNameInput.id = "registerFirstName";
firstNameInput.placeholder = "Voornaam";
firstNameInput.autocomplete = "given-name";

const lastNameInput = document.createElement("input");
lastNameInput.type = "text";
lastNameInput.id = "registerLastName";
lastNameInput.placeholder = "Achternaam";
lastNameInput.autocomplete = "family-name";

registerFields.append(firstNameInput, lastNameInput);
loginForm.insertBefore(registerFields, document.getElementById("loginEmail"));

// Wachtwoord herhalen (enkel zichtbaar bij registreren)
const passwordConfirmInput = document.createElement("input");
passwordConfirmInput.type = "password";
passwordConfirmInput.id = "registerPasswordConfirm";
passwordConfirmInput.placeholder = "Herhaal wachtwoord";
passwordConfirmInput.autocomplete = "new-password";
passwordConfirmInput.style.display = "none";

document.getElementById("loginPassword").after(passwordConfirmInput);

let authMode = "login"; // "login" of "register"
let currentFamily = null;

// ==============================
// SCHERMEN
// ==============================

function hideAllScreens() {
    resetScreen.style.display = "none";
    loginScreen.style.display = "none";
    familyScreen.style.display = "none";
    appScreen.style.display = "none";
    document.getElementById("tabBar").style.display = "none";
    document.body.classList.remove("has-tabbar");
}

function showLogin() {
    meals = {};
    recipes = [];
    photoUrls = {};
    isAdmin = false;
    setupAdminUi();
    currentFamily = null;

    hideAllScreens();
    loginScreen.style.display = "block";

    document.getElementById("loginPassword").value = "";
}

function showResetPassword() {
    hideAllScreens();
    resetScreen.style.display = "block";

    document.getElementById("resetError").textContent = "";
    document.getElementById("resetPassword").value = "";
    document.getElementById("resetPasswordConfirm").value = "";
}

function showFamilySetup() {
    hideAllScreens();
    familyScreen.style.display = "block";

    familyError.textContent = "";
    document.getElementById("familyName").value = "";
    document.getElementById("familyCode").value = "";
}

async function showApp() {
    hideAllScreens();
    appScreen.style.display = "block";
    document.getElementById("tabBar").style.display = "block";
    document.body.classList.add("has-tabbar");

    const { data: sessionData } = await supabaseClient.auth.getSession();
    const user = sessionData.session?.user;

    adminSelfId = user?.id || null;
    renderSettings(user);
    setupChangePassword();
    setupPersonal();
    setupAdminUi();
    await renderFamilySwitcher();

    // Admin zonder eigen gezin: enkel Beheer en Instellingen
    const hasFamily = Boolean(currentFamily);

    ["planning", "recipes", "shopping"].forEach(tab => {
        document.querySelector(`#tabBar [data-tab="${tab}"]`)
            .style.display = hasFamily ? "" : "none";
    });

    stopRealtime();

    if (!hasFamily) {
        showTab("admin");
        return;
    }

    showTab("planning");

    await Promise.all([loadMeals(), loadRecipes(), loadFridge(), loadFamilyNames()]);
    await loadPhotoUrls();

    renderCalendar();
    renderMeals();
    updateNavigationTitle();

    startRealtime();
}

// ==============================
// GEZIN OPHALEN
// ==============================

async function loadFamily() {

    const { data, error } = await supabaseClient
        .from("family_members")
        .select("family_id, families(name, invite_code)")
        .maybeSingle();

    if (error) {
        console.error("Gezin laden mislukt:", error);
        return null;
    }

    if (!data || !data.families) {
        return null;
    }

    return {
        id: data.family_id,
        name: data.families.name,
        inviteCode: data.families.invite_code
    };
}

// Na inloggen: heeft deze gebruiker al een gezin?
async function enterApp() {

    const { data } = await supabaseClient.auth.getSession();

    isAdmin = data.session?.user?.app_metadata?.is_admin === true;

    currentFamily = await loadFamily();
    homeFamilyId = currentFamily?.id || null;

    // Admin: eventueel een ander gezin bekijken (zie SQL: my_family_id())
    if (isAdmin) {
        const activeId = data.session?.user?.user_metadata?.active_family || null;

        if (activeId && activeId !== homeFamilyId) {
            const { data: list } = await supabaseClient.rpc("admin_list_families");
            const found = (list || []).find(f => f.id === activeId);

            if (found) {
                currentFamily = {
                    id: found.id,
                    name: found.name,
                    inviteCode: found.invite_code
                };
            }
        }
    }

    // Een admin mag ook zonder eigen gezin naar binnen (enkel Beheer)
    if (currentFamily || isAdmin) {
        await showApp();
    } else {
        showFamilySetup();
    }
}

// ==============================
// INLOGGEN / REGISTREREN
// ==============================

// Stuurt jou een mail met e-mailadres, voornaam en achternaam (nooit het wachtwoord)
async function notifyNewRegistration(email, firstName, lastName) {

    if (!NOTIFY_ACCESS_KEY || NOTIFY_ACCESS_KEY.startsWith("JOUW_")) {
        console.warn("Geen Web3Forms-sleutel ingesteld: er wordt geen mail verstuurd.");
        return;
    }

    try {
        await fetch("https://api.web3forms.com/submit", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json"
            },
            body: JSON.stringify({
                access_key: NOTIFY_ACCESS_KEY,
                subject: "Nieuwe registratie in Mijn Maaltijdplanner",
                from_name: "Mijn Maaltijdplanner",
                Voornaam: firstName,
                Achternaam: lastName,
                email: email
            })
        });
    } catch (error) {
        console.error("Mailmelding versturen mislukt:", error);
    }
}

// Knop "Wachtwoord vergeten?" onder het inlogformulier
const forgotButton = document.createElement("button");
forgotButton.type = "button";
forgotButton.className = "link-button";
forgotButton.textContent = "Wachtwoord vergeten?";
forgotButton.addEventListener("click", () => {
    loginInfo.textContent = "";
    setAuthMode("forgot");
});
toggleAuthMode.before(forgotButton);

function setAuthMode(mode) {

    authMode = mode;

    loginError.textContent = "";

    const passwordInput = document.getElementById("loginPassword");
    const subtitle = document.querySelector("#loginScreen p");

    registerFields.style.display = mode === "register" ? "flex" : "none";
    firstNameInput.required = mode === "register";
    lastNameInput.required = mode === "register";

    passwordConfirmInput.style.display = mode === "register" ? "block" : "none";
    passwordConfirmInput.required = mode === "register";
    passwordConfirmInput.value = "";

    // Bij "wachtwoord vergeten" is enkel het e-mailadres nodig
    passwordInput.style.display = mode === "forgot" ? "none" : "";
    passwordInput.required = mode !== "forgot";

    forgotButton.style.display = mode === "login" ? "block" : "none";

    if (mode === "login") {
        loginButton.textContent = "Inloggen";
        toggleAuthMode.textContent = "Nog geen account? Registreer";
        subtitle.textContent = "Log in om verder te gaan";
        passwordInput.autocomplete = "current-password";
    } else if (mode === "register") {
        loginButton.textContent = "Account aanmaken";
        toggleAuthMode.textContent = "Al een account? Log in";
        subtitle.textContent = "Maak een account aan";
        passwordInput.autocomplete = "new-password";
    } else {
        loginButton.textContent = "Resetlink versturen";
        toggleAuthMode.textContent = "Terug naar inloggen";
        subtitle.textContent =
            "Vul je e-mailadres in. We sturen je een link om een nieuw wachtwoord te kiezen.";
    }
}

toggleAuthMode.addEventListener("click", () => {
    loginInfo.textContent = "";
    setAuthMode(authMode === "login" ? "register" : "login");
});

loginForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    loginError.textContent = "";
    loginInfo.textContent = "";
    loginButton.disabled = true;

    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;

    if (authMode === "forgot") {

        const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
            redirectTo: appUrl()
        });

        loginButton.disabled = false;

        if (error) {
            loginError.textContent = "Versturen mislukt: " + error.message;
            return;
        }

        // Bewust neutraal: we verklappen niet of het adres bestaat
        loginInfo.textContent =
            "Is dit e-mailadres bekend? Dan ontvang je zo een mail met een link om je wachtwoord te herstellen.";
        return;
    }

    if (authMode === "login") {

        const { error } = await supabaseClient.auth.signInWithPassword({
            email,
            password
        });

        loginButton.disabled = false;

        if (error) {
            loginError.textContent =
                "Inloggen mislukt: onjuist e-mailadres of wachtwoord.";
            return;
        }

        await enterApp();
        return;
    }

    // Registreren: eerst het wachtwoord controleren
    if (password.length < 6) {
        loginError.textContent = "Kies een wachtwoord van minstens 6 tekens.";
        loginButton.disabled = false;
        return;
    }

    if (password !== passwordConfirmInput.value) {
        loginError.textContent = "De twee wachtwoorden zijn niet hetzelfde.";
        loginButton.disabled = false;
        passwordConfirmInput.focus();
        return;
    }

    const firstName = firstNameInput.value.trim();
    const lastName = lastNameInput.value.trim();

    const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: {
            data: { first_name: firstName, last_name: lastName }
        }
    });

    loginButton.disabled = false;

    if (error) {
        loginError.textContent = "Registreren mislukt: " + error.message;
        return;
    }

    // Een bestaand e-mailadres geeft geen foutmelding, maar wel een lege identities-lijst
    const alreadyRegistered = data.user?.identities?.length === 0;

    if (!alreadyRegistered) {
        notifyNewRegistration(email, firstName, lastName);
    }

    if (data.session) {
        // E-mailbevestiging staat uit: meteen ingelogd
        await enterApp();
    } else {
        // E-mailbevestiging staat aan
        setAuthMode("login");
        loginInfo.textContent =
            "Account aangemaakt. Bevestig je e-mailadres via de mail die je kreeg en log daarna in.";
    }
});

// ==============================
// GEZIN AANMAKEN / AANSLUITEN
// ==============================

document.getElementById("createFamilyForm").addEventListener(
    "submit",
    async (event) => {

        event.preventDefault();
        familyError.textContent = "";

        const name = document.getElementById("familyName").value.trim();

        const { error } = await supabaseClient.rpc("create_family", {
            family_name: name
        });

        if (error) {
            familyError.textContent = error.message;
            return;
        }

        await enterApp();
    }
);

document.getElementById("joinFamilyForm").addEventListener(
    "submit",
    async (event) => {

        event.preventDefault();
        familyError.textContent = "";

        const code = document.getElementById("familyCode").value.trim();

        const { error } = await supabaseClient.rpc("join_family", {
            code
        });

        if (error) {
            familyError.textContent = error.message;
            return;
        }

        await enterApp();
    }
);

// ==============================
// NIEUW WACHTWOORD (na de link in de mail)
// ==============================

document.getElementById("resetForm").addEventListener("submit", async (event) => {

    event.preventDefault();

    const error = document.getElementById("resetError");
    const button = document.getElementById("resetButton");
    const password = document.getElementById("resetPassword").value;
    const confirmation = document.getElementById("resetPasswordConfirm").value;

    error.textContent = "";

    if (password.length < 6) {
        error.textContent = "Kies een wachtwoord van minstens 6 tekens.";
        return;
    }

    if (password !== confirmation) {
        error.textContent = "De twee wachtwoorden zijn niet hetzelfde.";
        return;
    }

    button.disabled = true;

    const { error: updateError } = await supabaseClient.auth.updateUser({ password });

    button.disabled = false;

    if (updateError) {

        const message = updateError.message || "";

        if (/session/i.test(message)) {
            error.textContent =
                "Deze link is verlopen of al gebruikt. Vraag een nieuwe aan via 'Wachtwoord vergeten?'.";
        } else if (/different/i.test(message)) {
            error.textContent = "Kies een ander wachtwoord dan je vorige.";
        } else {
            error.textContent = "Opslaan mislukt: " + message;
        }

        return;
    }

    // Klaar: adres opschonen en de app openen
    recoveryMode = false;
    window.history.replaceState(null, "", appUrl());

    await enterApp();
});


// ==============================
// MAALTIJD KOPIEREN / HERHALEN
// ==============================

function createCopyButton(className = "edit") {

    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = "🔄";
    button.title = "Kopiëren of herhalen";
    button.setAttribute("aria-label", "Kopiëren of herhalen");

    return button;
}

const REPEAT_OPTIONS = [
    ["once", "Eenmalig"],
    ["day", "Elke dag"],
    ["week", "Elke week"],
    ["month", "Elke maand"]
];

const MAX_REPEATS = 366;

// Alle datums vanaf start tot en met einde, volgens de gekozen herhaling
function buildRepeatDates(start, end, mode) {

    const dates = [];

    if (mode === "once") return [new Date(start)];

    for (let i = 0; dates.length <= MAX_REPEATS; i++) {

        let date;

        if (mode === "day") {
            date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
        } else if (mode === "week") {
            date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i * 7);
        } else {
            // Maandelijks: zelfde dag van de maand, of de laatste dag als die niet bestaat
            const first = new Date(start.getFullYear(), start.getMonth() + i, 1);
            const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
            date = new Date(first.getFullYear(), first.getMonth(), Math.min(start.getDate(), lastDay));
        }

        if (date > end) break;

        dates.push(date);
    }

    return dates;
}

// Meerdere dagen in één keer opslaan
async function insertMealCopies(keys, meal) {

    const rows = keys.map(key => ({
        name: meal.name,
        description: meal.description,
        url: meal.url,
        image_path: meal.image,
        meal_date: key,
        meal_type: meal.type || null,
        ingredients: meal.ingredients || [],
        recipe_id: meal.recipeId || null
    }));

    const { data, error } = await supabaseClient
        .from("meals")
        .insert(rows)
        .select();

    if (error) {
        console.error("Kopiëren mislukt:", error);
        alert("Kopiëren mislukt: " + error.message);
        return false;
    }

    data.forEach(row => {

        const key = String(row.meal_date).slice(0, 10);

        if (!meals[key]) meals[key] = [];

        meals[key].push({
            id: row.id,
            name: row.name,
            description: row.description || "",
            url: row.url || "",
            image: row.image_path || "",
            type: row.meal_type || "",
            ingredients: row.ingredients || [],
            recipeId: row.recipe_id || "",
            cookedById: "",
            cookedLegacy: ""
        });
    });

    return true;
}

// Klapt onder de kaart een klein paneel open (of dicht)
function toggleCopyPanel(meal, container, header, onDone) {

    const existing = container.querySelector(":scope > .copy-panel");

    if (existing) {
        existing.remove();
        return;
    }

    const panel = document.createElement("div");
    panel.className = "copy-panel";

    function labeled(text, field) {
        const label = document.createElement("label");
        label.className = "copy-label";
        const span = document.createElement("span");
        span.textContent = text;
        label.append(span, field);
        return label;
    }

    const dateInput = document.createElement("input");
    dateInput.type = "date";

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    dateInput.value = dateKey(tomorrow);

    const repeatSelect = document.createElement("select");

    REPEAT_OPTIONS.forEach(([value, label]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        repeatSelect.appendChild(option);
    });

    const endInput = document.createElement("input");
    endInput.type = "date";

    const endLabel = labeled("Tot en met", endInput);
    endLabel.style.display = "none";

    const startLabel = labeled("Op", dateInput);

    repeatSelect.addEventListener("change", () => {

        const repeating = repeatSelect.value !== "once";

        endLabel.style.display = repeating ? "" : "none";
        startLabel.firstChild.textContent = repeating ? "Vanaf" : "Op";

        if (repeating && !endInput.value && dateInput.value) {
            // Voorstel: vier weken later
            const [y, m, d] = dateInput.value.split("-").map(Number);
            endInput.value = dateKey(new Date(y, m - 1, d + 28));
        }
    });

    const saveButton = document.createElement("button");
    saveButton.type = "button";
    saveButton.className = "week-save-button";
    saveButton.textContent = "Kopieer";

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "week-cancel-button";
    cancelButton.textContent = "Annuleren";

    const buttons = document.createElement("div");
    buttons.className = "week-edit-actions";
    buttons.append(saveButton, cancelButton);

    panel.append(
        labeled("Herhaling", repeatSelect),
        startLabel,
        endLabel,
        buttons
    );

    cancelButton.addEventListener("click", () => panel.remove());

    saveButton.addEventListener("click", async () => {

        if (!dateInput.value) {
            alert("Kies eerst een datum.");
            return;
        }

        const mode = repeatSelect.value;

        if (mode !== "once" && !endInput.value) {
            alert("Kies een einddatum.");
            return;
        }

        const [y, m, d] = dateInput.value.split("-").map(Number);
        const start = new Date(y, m - 1, d);

        let end = start;

        if (mode !== "once") {
            const [ey, em, ed] = endInput.value.split("-").map(Number);
            end = new Date(ey, em - 1, ed);

            if (end < start) {
                alert("De einddatum ligt vóór de startdatum.");
                return;
            }
        }

        const dates = buildRepeatDates(start, end, mode);

        if (dates.length > MAX_REPEATS) {
            alert(`Dat zijn te veel dagen (max. ${MAX_REPEATS}). Kies een eerdere einddatum.`);
            return;
        }

        if (dates.length > 1) {
            const sure = await confirmDialog(
                "Maaltijd herhalen?",
                `"${meal.name}" wordt ${dates.length} keer toegevoegd.`,
                "Toevoegen"
            );
            if (!sure) return;
        }

        saveButton.disabled = true;

        await insertMealCopies(dates.map(dateKey), meal);

        panel.remove();
        onDone();
    });

    header.after(panel);
}

// ==============================
// LIVE SYNCHRONISATIE
// ==============================

let realtimeChannel = null;
let realtimeTimer = null;

function stopRealtime() {

    clearTimeout(realtimeTimer);
    realtimeTimer = null;

    if (realtimeChannel) {
        supabaseClient.removeChannel(realtimeChannel);
        realtimeChannel = null;
    }
}

function startRealtime() {

    stopRealtime();

    if (!currentFamily) return;

    // Wijzigingen in de tabel meals (de database toont enkel wat bij jouw gezin hoort)
    realtimeChannel = supabaseClient
        .channel("meals-" + currentFamily.id)
        .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "meals" },
            () => scheduleRealtimeRefresh(800)
        )
        .subscribe();
}

function userIsBusy() {

    const active = document.activeElement;

    return Boolean(
        document.querySelector(".week-edit-form, .copy-panel, .dialog-overlay") ||
        (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))
    );
}

function scheduleRealtimeRefresh(delay) {

    clearTimeout(realtimeTimer);

    realtimeTimer = setTimeout(async () => {

        // Niet midden in het typen of bewerken alles vervangen
        if (userIsBusy()) {
            scheduleRealtimeRefresh(4000);
            return;
        }

        if (!currentFamily) return;

        await Promise.all([loadMeals(), loadRecipes(), loadFridge(), loadFamilyNames()]);
        await loadPhotoUrls();

        renderCalendar();
        renderMeals();
        renderRecipes();

        if (tabPanels.shopping?.style.display === "block") {
            renderShopping();
        }

        if (currentView !== "calendar") {
            renderMealOverview();
        }

    }, delay);
}

// Na een tijd op de achtergrond (telefoon) meteen bijwerken
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && realtimeChannel) {
        scheduleRealtimeRefresh(300);
    }
});

// ==============================
// PERSOONLIJK (instellingen): voornaam, achternaam en e-mail
// ==============================

function fillPersonalFields(user) {

    const first = document.getElementById("profileFirstValue");
    const last = document.getElementById("profileLastValue");

    if (first) first.textContent = user?.user_metadata?.first_name || "–";
    if (last) last.textContent = user?.user_metadata?.last_name || "–";
}

function iconButton(symbol, label) {

    const button = document.createElement("button");
    button.type = "button";
    button.className = "small-button icon-only";
    button.textContent = symbol;
    button.title = label;
    button.setAttribute("aria-label", label);

    return button;
}

// Maakt van een rij een waarde met potlood. Na het potlood wordt de waarde zelf een invoerveld.
// onSave(nieuweWaarde) geeft { ok, display, message } terug.
function makeInlineEditable({ valueEl, type, autocomplete, placeholder, getCurrent, onSave, messageEl }) {

    const holder = valueEl.parentElement;
    const pencil = iconButton("✏️", "Wijzigen");

    holder.classList.add("with-pencil");
    valueEl.after(pencil);

    function exitEdit(input, saveButton, cancelButton) {
        input.remove();
        saveButton.remove();
        cancelButton.remove();
        valueEl.style.display = "";
        pencil.style.display = "";
    }

    pencil.addEventListener("click", async () => {

        const current = await getCurrent();

        const input = document.createElement("input");
        input.type = type;
        input.className = "settings-input editing";
        input.value = current;
        input.placeholder = placeholder;
        input.autocomplete = autocomplete;

        const saveButton = iconButton("✓", "Opslaan");
        const cancelButton = iconButton("✕", "Annuleren");

        saveButton.classList.add("confirm");

        valueEl.style.display = "none";
        pencil.style.display = "none";

        valueEl.after(input);
        input.after(saveButton);
        saveButton.after(cancelButton);

        input.focus();
        input.select();

        if (messageEl) messageEl.textContent = "";

        const cancel = () => exitEdit(input, saveButton, cancelButton);

        async function save() {

            saveButton.disabled = true;

            const result = await onSave(input.value.trim(), input);

            saveButton.disabled = false;

            if (messageEl) {
                messageEl.className = "settings-message " + (result.ok ? "ok" : "error");
                messageEl.textContent = result.message || "";
            }

            if (!result.ok) return;

            if (result.display !== undefined) valueEl.textContent = result.display || "–";

            cancel();

            if (messageEl && !result.keepMessage) {
                setTimeout(() => { messageEl.textContent = ""; }, 2000);
            }
        }

        saveButton.addEventListener("click", save);
        cancelButton.addEventListener("click", cancel);

        input.addEventListener("keydown", (event) => {
            if (event.key === "Enter") { event.preventDefault(); save(); }
            if (event.key === "Escape") { cancel(); }
        });
    });
}

function setupPersonal() {

    const accountGroup = document.getElementById("settingsEmail")
        ?.closest(".settings-group");

    if (!accountGroup || document.getElementById("personalGroup")) return;

    // ----- Groep "Persoonlijk" boven "Account" -----
    const accountTitle = accountGroup.previousElementSibling;

    const title = document.createElement("h3");
    title.className = "list-label";
    title.textContent = "Persoonlijk";

    const group = document.createElement("div");
    group.className = "settings-group";
    group.id = "personalGroup";

    function valueRow(labelText, valueId) {

        const row = document.createElement("div");
        row.className = "settings-row";

        const label = document.createElement("span");
        label.textContent = labelText;

        const value = document.createElement("span");
        value.className = "settings-value";
        value.id = valueId;
        value.textContent = "–";

        row.append(label, value);
        group.appendChild(row);

        return value;
    }

    const firstValue = valueRow("Voornaam", "profileFirstValue");
    const lastValue = valueRow("Achternaam", "profileLastValue");

    const message = document.createElement("p");
    message.className = "settings-message";

    accountTitle.before(title, group, message);

    async function currentUser() {
        const { data } = await supabaseClient.auth.getSession();
        return data?.session?.user || null;
    }

    currentUser().then(fillPersonalFields);

    // Naam opslaan: elk veld los
    function nameEditor(valueEl, metaKey, placeholder, autocomplete) {

        makeInlineEditable({
            valueEl,
            type: "text",
            autocomplete,
            placeholder,
            messageEl: message,
            getCurrent: async () => (await currentUser())?.user_metadata?.[metaKey] || "",
            onSave: async (value) => {

                const { error } = await supabaseClient.auth.updateUser({
                    data: { [metaKey]: value }
                });

                if (error) {
                    return { ok: false, message: "Opslaan mislukt: " + error.message };
                }

                // Eigen naam meteen bijwerken bij "heeft gekookt"
                const user = await currentUser();

                if (user) {
                    const meta = { ...(user.user_metadata || {}), [metaKey]: value };
                    familyNames.set(user.id, {
                        first: meta.first_name || (user.email || "").split("@")[0],
                        last: meta.last_name || ""
                    });
                    renderCalendar();
                    renderMeals();
                    if (currentView !== "calendar") renderMealOverview();
                }

                return { ok: true, display: value, message: "Opgeslagen ✓" };
            }
        });
    }

    nameEditor(firstValue, "first_name", "Voornaam", "given-name");
    nameEditor(lastValue, "last_name", "Achternaam", "family-name");

    // ----- E-mail: potlood naast het adres -----
    const emailMessage = document.createElement("p");
    emailMessage.className = "settings-message";
    accountGroup.after(emailMessage);

    makeInlineEditable({
        valueEl: document.getElementById("settingsEmail"),
        type: "email",
        autocomplete: "email",
        placeholder: "E-mailadres",
        messageEl: emailMessage,
        getCurrent: async () => (await currentUser())?.email || "",
        onSave: async (value, input) => {

            if (!value || !input.checkValidity()) {
                return { ok: false, message: "Vul een geldig e-mailadres in." };
            }

            const current = (await currentUser())?.email || "";

            if (value.toLowerCase() === current.toLowerCase()) {
                return { ok: true, message: "" };
            }

            const { error } = await supabaseClient.auth.updateUser(
                { email: value },
                { emailRedirectTo: appUrl() }
            );

            if (error) {
                return { ok: false, message: "Wijzigen mislukt: " + error.message };
            }

            // Het adres verandert pas na bevestiging via de mail
            return {
                ok: true,
                keepMessage: true,
                message:
                    "Bevestig je nieuwe e-mailadres via de mail die we net stuurden. " +
                    "Tot dan blijf je inloggen met je huidige adres."
            };
        }
    });
}

// ==============================
// WACHTWOORD WIJZIGEN (instellingen)
// ==============================

function setupChangePassword() {

    const group = document.getElementById("settingsEmail")
        ?.closest(".settings-group");

    if (!group || document.getElementById("changePasswordRow")) return;

    const row = document.createElement("div");
    row.className = "settings-row";
    row.id = "changePasswordRow";
    row.innerHTML =
        "<span>Wachtwoord</span>" +
        "<span class=\"settings-value\">" +
        "<button type=\"button\" class=\"small-button\">Wijzigen</button></span>";

    const form = document.createElement("form");
    form.id = "changePasswordForm";
    form.className = "settings-form";
    form.style.display = "none";
    form.innerHTML =
        "<input type=\"password\" id=\"newPassword\" placeholder=\"Nieuw wachtwoord (min. 6 tekens)\" autocomplete=\"new-password\">" +
        "<input type=\"password\" id=\"newPasswordConfirm\" placeholder=\"Herhaal nieuw wachtwoord\" autocomplete=\"new-password\">" +
        "<p class=\"settings-message\" id=\"changePasswordMessage\"></p>" +
        "<div class=\"week-edit-actions\">" +
        "<button type=\"submit\" class=\"week-save-button\">Opslaan</button>" +
        "<button type=\"button\" class=\"week-cancel-button\">Annuleren</button></div>";

    group.append(row);
    group.after(form);

    const message = form.querySelector("#changePasswordMessage");
    const first = form.querySelector("#newPassword");
    const second = form.querySelector("#newPasswordConfirm");

    function close() {
        form.style.display = "none";
        form.reset();
        message.textContent = "";
    }

    row.querySelector("button").addEventListener("click", () => {
        const open = form.style.display === "none";
        if (open) {
            form.style.display = "flex";
            first.focus();
        } else {
            close();
        }
    });

    form.querySelector(".week-cancel-button").addEventListener("click", close);

    form.addEventListener("submit", async (event) => {

        event.preventDefault();

        message.className = "settings-message error";

        if (first.value.length < 6) {
            message.textContent = "Kies een wachtwoord van minstens 6 tekens.";
            return;
        }

        if (first.value !== second.value) {
            message.textContent = "De twee wachtwoorden zijn niet hetzelfde.";
            return;
        }

        const { error } = await supabaseClient.auth.updateUser({
            password: first.value
        });

        if (error) {
            message.textContent = /different/i.test(error.message)
                ? "Kies een ander wachtwoord dan je huidige."
                : "Wijzigen mislukt: " + error.message;
            return;
        }

        message.className = "settings-message ok";
        message.textContent = "Wachtwoord gewijzigd ✓";
        form.reset();
        setTimeout(close, 2000);
    });
}

// ==============================
// RECEPT IMPORTEREN UIT EEN LINK
// ==============================

// Browsers mogen een andere website niet zomaar lezen, dus gaan we via een
// publieke doorgeefdienst (de link die je plakt wordt daar dus ook naartoe gestuurd).
const IMPORT_PROXIES = [
    (url) => "https://api.allorigins.win/raw?url=" + encodeURIComponent(url),
    (url) => "https://corsproxy.io/?url=" + encodeURIComponent(url),
    (url) => "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent(url),
    (url) => "https://thingproxy.freeboard.io/fetch/" + url,
    (url) => "https://cors.isomorphic-git.org/" + url
];

// Eerst je eigen Supabase-functie "import-recipe" (betrouwbaarst), daarna de openbare diensten
async function fetchThroughProxy(url, asBlob = false) {

    try {
        const { data, error } = await supabaseClient.functions.invoke(
            "import-recipe",
            { body: { url, binary: asBlob } }
        );

        if (!error && data) {

            if (asBlob) {
                return data instanceof Blob
                    ? new Blob([data], { type: data.type && data.type.startsWith("image/") ? data.type : "image/jpeg" })
                    : null;
            }

            if (typeof data === "string" && data.length > 0) return data;
        }
    } catch (e) {
        // functie niet beschikbaar: openbare diensten proberen
    }

    for (const makeUrl of IMPORT_PROXIES) {

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);

        try {
            const response = await fetch(makeUrl(url), { signal: controller.signal });

            if (!response.ok) continue;

            const result = asBlob ? await response.blob() : await response.text();

            if (!asBlob && !result.trim()) continue;

            return result;

        } catch (error) {
            // volgende dienst proberen
        } finally {
            clearTimeout(timer);
        }
    }

    return null;
}

function decodeEntities(text) {
    const box = document.createElement("textarea");
    box.innerHTML = text;
    return box.value;
}

// Zoekt het Recipe-object in de JSON-LD van de pagina
function findRecipeData(doc) {

    const found = [];

    function walk(node) {
        if (!node) return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (typeof node !== "object") return;

        const type = node["@type"];
        const types = Array.isArray(type) ? type : [type];

        if (types.includes("Recipe")) found.push(node);

        if (node["@graph"]) walk(node["@graph"]);
    }

    doc.querySelectorAll('script[type="application/ld+json"]').forEach(script => {
        try { walk(JSON.parse(script.textContent)); } catch (e) { /* negeren */ }
    });

    return found[0] || null;
}

// Bereidingsstappen uit de JSON-LD (tekst, lijst of groepen met stappen)
function extractSteps(value) {

    const steps = [];

    function walk(node) {
        if (!node) return;
        if (typeof node === "string") { steps.push(node); return; }
        if (Array.isArray(node)) { node.forEach(walk); return; }
        if (typeof node === "object") {
            if (node.itemListElement) walk(node.itemListElement);
            else if (node.text) steps.push(node.text);
            else if (node.name) steps.push(node.name);
        }
    }

    walk(value);

    return steps
        .map(step => decodeEntities(String(step)).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim())
        .filter(Boolean);
}

function firstImage(value) {

    if (!value) return "";
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return firstImage(value[0]);
    if (typeof value === "object") return firstImage(value.url || value.contentUrl);

    return "";
}

// Geeft { name, description, image } terug uit de html van een pagina
function parseRecipePage(html, pageUrl) {

    const doc = new DOMParser().parseFromString(html, "text/html");
    const meta = (key) =>
        doc.querySelector(`meta[property="${key}"], meta[name="${key}"]`)
            ?.getAttribute("content") || "";

    const recipe = findRecipeData(doc);

    let name = "";
    let description = "";
    let image = "";
    let ingredients = [];
    let steps = [];

    if (recipe) {

        steps = extractSteps(recipe.recipeInstructions);


        name = recipe.name || "";
        description = recipe.description || "";
        image = firstImage(recipe.image);

        if (Array.isArray(recipe.recipeIngredient)) {
            ingredients = recipe.recipeIngredient
                .map(item => decodeEntities(String(item)).replace(/\s+/g, " ").trim())
                .filter(Boolean);
        }
    }

    if (!name) name = meta("og:title") || doc.querySelector("title")?.textContent || "";
    if (!description) description = meta("og:description") || meta("description");
    if (!image) image = meta("og:image");

    name = decodeEntities(name).trim();
    description = decodeEntities(description).trim().slice(0, 2000);

    try {
        image = image ? new URL(image, pageUrl).href : "";
    } catch (e) {
        image = "";
    }

    return { name, description, image, ingredients, steps };
}

async function importRecipeFromUrl(rawUrl) {

    const url = normalizeUrl(rawUrl);

    if (!url) return { error: "Dit is geen geldige link." };

    const html = await fetchThroughProxy(url);

    if (!html) {
        return { error: "De pagina kon niet opgehaald worden. Vul het recept zelf in." };
    }

    const result = parseRecipePage(html, url);

    if (!result.name) {
        return { error: "Op deze pagina is geen recept gevonden." };
    }

    // Foto ophalen (lukt niet altijd)
    let file = null;

    if (result.image) {
        const blob = await fetchThroughProxy(result.image, true);

        if (blob && blob.type.startsWith("image/") && blob.size < 8 * 1024 * 1024) {
            file = new File([blob], "import.jpg", { type: blob.type });
        }
    }

    return { url, ...result, file };
}

function setupRecipeImport() {

    const form = document.getElementById("recipeName")?.closest(".meal-form");

    if (!form || document.getElementById("importRow")) return;

    const row = document.createElement("div");
    row.id = "importRow";
    row.className = "import-row";

    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "url";
    input.placeholder = "Importeer uit een link: plak hier de receptlink";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "small-button";
    button.textContent = "Ophalen";

    const message = document.createElement("p");
    message.className = "settings-message";

    row.append(input, button);
    form.prepend(row, message);

    async function run() {

        if (!input.value.trim()) return;

        button.disabled = true;
        button.textContent = "Bezig...";
        message.className = "settings-message";
        message.textContent = "";

        const result = await importRecipeFromUrl(input.value);

        button.disabled = false;
        button.textContent = "Ophalen";

        if (result.error) {
            message.className = "settings-message error";
            message.textContent = result.error;
            return;
        }

        document.getElementById("recipeName").value = result.name;
        document.getElementById("recipeDescription").value = result.description;
        recipeLink.setValue(result.url);
        recipePicker.setFile(result.file);
        recipeIngredients.setValue(result.ingredients);

        input.value = "";
        message.className = "settings-message ok";
        message.textContent = result.file
            ? "Ingevuld ✓ Controleer de gegevens en kies Recept toevoegen."
            : "Ingevuld ✓ (zonder foto). Controleer de gegevens en kies Recept toevoegen.";
    }

    button.addEventListener("click", run);
    input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") { event.preventDefault(); run(); }
    });
}

setupRecipeImport();

// ==============================
// UITLOGGEN
// ==============================

document.querySelectorAll(".logout-button").forEach(button => {
    button.addEventListener("click", async () => {
        stopRealtime();
        await supabaseClient.auth.signOut();
        showLogin();
    });
});

// Sessie verlopen of elders uitgelogd
supabaseClient.auth.onAuthStateChange((event) => {

    if (event === "PASSWORD_RECOVERY") {
        recoveryMode = true;
        showResetPassword();
        return;
    }

    if (event === "SIGNED_OUT") {
        stopRealtime();
        showLogin();
    }
});

// ==============================
// START: ben ik al ingelogd?
// ==============================

async function startApp() {

    // Via de herstel-link binnengekomen: eerst een nieuw wachtwoord laten kiezen
    if (recoveryMode) {
        showResetPassword();
        return;
    }

    // Verlopen of ongeldige link
    if (recoveryLinkExpired) {
        window.history.replaceState(null, "", appUrl());
        showLogin();
        setAuthMode("forgot");
        loginError.textContent =
            "Deze link is verlopen. Vraag hieronder een nieuwe aan.";
        return;
    }

    const { data } = await supabaseClient.auth.getSession();

    if (data.session) {
        await enterApp();
    } else {
        showLogin();
    }
}

startApp();