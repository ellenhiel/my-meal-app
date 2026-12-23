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

// Link + foto voor de twee toevoegformulieren
const mealLink = createLinkField("mealUrl");
const mealPicker = createPhotoPicker("");

const recipeLink = createLinkField("recipeUrl");
const recipePicker = createPhotoPicker("");

const mealRecipeCheck = createRecipeCheckbox();

function mountExtras(hostId, oldInputId, linkField, photoPicker, extra) {

    // Het oude, losse linkveld uit de HTML vervangen we door de nieuwe rij
    document.getElementById(oldInputId)?.remove();

    const host = document.getElementById(hostId);

    if (!host) return;

    host.appendChild(createExtrasRow(linkField, photoPicker, extra));
}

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
            image: row.image_path || ""
        });
    });
}

// Nieuwe maaltijd opslaan
async function insertMeal(key, name, description, url, image = "") {

    const { data, error } = await supabaseClient
        .from("meals")
        .insert([{ name, description, url, image_path: image, meal_date: key }])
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
        image: data[0].image_path || ""
    });

    return true;
}

// Bestaande maaltijd wijzigen
async function updateMeal(key, index, name, description, url, image = "") {

    const meal = meals[key][index];

    const { error } = await supabaseClient
        .from("meals")
        .update({ name, description, url, image_path: image })
        .eq("id", meal.id);

    if (error) {
        console.error("Wijzigen mislukt:", error);
        alert("Wijzigen mislukt: " + error.message);
        return false;
    }

    meals[key][index] = { id: meal.id, name, description, url, image };

    return true;
}

function findRecipeByName(name) {

    const wanted = name.trim().toLowerCase();

    return recipes.find(recipe => recipe.name.trim().toLowerCase() === wanted);
}

// Maaltijd opslaan en, als het vinkje aanstaat, ook als recept bewaren
async function addMealWithOptionalRecipe(
    key, name, description, url, image, addToRecipes
) {

    const ok = await insertMeal(key, name, description, url, image);

    if (!ok) return false;

    if (addToRecipes && !findRecipeByName(name)) {
        await insertRecipe(name, description, url, image);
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
        deleteButton.textContent = "Verwijderen";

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

        actions.append(editButton, deleteButton);
        header.append(title, actions);

        card.appendChild(header);

        if (meal.description) {
            const description = document.createElement("p");
            description.textContent = meal.description;
            card.appendChild(description);
        }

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

                mealHeader.append(title, editButton);

                mealContainer.appendChild(mealHeader);

                if (meal.description) {
                    const description = document.createElement("p");
                    description.textContent = meal.description;
                    mealContainer.appendChild(description);
                }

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
                    (name, description, url, image, addToRecipes) =>
                        addMealWithOptionalRecipe(
                            key, name, description, url, image, addToRecipes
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
            recipeCheck ? recipeCheck.isChecked() : false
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
        (name, description, url, image) =>
            updateMeal(key, index, name, description, url, image),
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
        key, name, description, url, image, mealRecipeCheck.isChecked()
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
        image: row.image_path || ""
    }));

    sortRecipes();
}

async function insertRecipe(name, description, url, image = "") {

    const { data, error } = await supabaseClient
        .from("meals")
        .insert([{ name, description, url, image_path: image, meal_date: null }])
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
        image: data[0].image_path || ""
    });

    sortRecipes();

    return true;
}

// Past ingeplande maaltijden van dit recept aan na een wijziging van het recept.
// Velden die je bij een maaltijd zelf had aangepast, blijven ongemoeid.
async function syncPlannedMeals(old, updated) {

    const oldKey = old.name.trim().toLowerCase();
    const jobs = [];

    Object.values(meals).forEach(dayMeals => {

        dayMeals.forEach(meal => {

            if (meal.name.trim().toLowerCase() !== oldKey) return;

            const next = {
                name: updated.name,
                description: meal.description === old.description
                    ? updated.description : meal.description,
                url: meal.url === old.url ? updated.url : meal.url,
                image: meal.image === old.image ? updated.image : meal.image
            };

            if (
                next.name === meal.name &&
                next.description === meal.description &&
                next.url === meal.url &&
                next.image === meal.image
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
                        image_path: next.image
                    })
                    .eq("id", meal.id)
                    .then(({ error }) => {
                        if (error) {
                            console.error("Maaltijd bijwerken mislukt:", error);
                        } else {
                            Object.assign(meal, next);
                        }
                    })
            );
        });
    });

    await Promise.all(jobs);
}

async function updateRecipe(recipe, name, description, url, image = "") {

    const old = {
        name: recipe.name,
        description: recipe.description,
        url: recipe.url,
        image: recipe.image
    };

    const { error } = await supabaseClient
        .from("meals")
        .update({ name, description, url, image_path: image })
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

    // Ook de maaltijden die dit recept op een dag hebben, bijwerken
    await syncPlannedMeals(old, { name, description, url, image });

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

    await deletePhotoIfUnused(recipe.image);

    return true;
}

// ----- Filters voor de receptenlijst -----

const recipeFilter = {
    search: "",
    sort: "az",
    withPhoto: false,
    withLink: false,
    neverPlanned: false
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

    bar.append(search, chips);
    list.parentNode.insertBefore(bar, list);
}

// Per receptnaam: wanneer laatst / eerstvolgende ingepland en hoe vaak
function getRecipeStats() {

    const today = dateKey(new Date());
    const stats = {};

    Object.entries(meals).forEach(([date, dayMeals]) => {

        dayMeals.forEach(meal => {

            const key = meal.name.trim().toLowerCase();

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
        stats[recipe.name.trim().toLowerCase()] || emptyStat;

    // Filteren
    let visible = recipes.filter(recipe => {

        if (recipeFilter.search) {
            const text = (recipe.name + " " + recipe.description).toLowerCase();
            if (!text.includes(recipeFilter.search)) return false;
        }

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
                (name, description, url, image) =>
                    updateRecipe(recipe, name, description, url, image),
                renderRecipes
            );
        });

        const deleteButton = document.createElement("button");
        deleteButton.className = "delete";
        deleteButton.textContent = "Verwijderen";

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

        if (recipe.description) {
            const description = document.createElement("p");
            description.textContent = recipe.description;
            card.appendChild(description);
        }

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
                recipe.image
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

    const ok = await insertRecipe(name, description, url, image);

    if (!ok) {
        if (photo.file) await removePhoto(image);
        return;
    }

    recipePicker.setPath("");
    document.getElementById("recipeName").value = "";
    document.getElementById("recipeDescription").value = "";
    recipeLink.setValue("");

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
});

// ==============================
// TABS
// ==============================

const tabPanels = {
    planning: document.getElementById("tabPlanning"),
    recipes: document.getElementById("tabRecipes"),
    settings: document.getElementById("tabSettings")
};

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

    // Rij "Naam" bovenaan de accountgroep (enkel als er een naam is)
    const emailRow = document.getElementById("settingsEmail").closest(".settings-row");
    let nameRow = document.getElementById("settingsNameRow");

    if (fullName) {

        if (!nameRow) {
            nameRow = document.createElement("div");
            nameRow.className = "settings-row";
            nameRow.id = "settingsNameRow";
            nameRow.innerHTML = "<span>Naam</span><span class=\"settings-value\"></span>";
            emailRow.parentNode.insertBefore(nameRow, emailRow);
        }

        nameRow.querySelector(".settings-value").textContent = fullName;

    } else if (nameRow) {
        nameRow.remove();
    }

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
        deleteButton.textContent = "Verwijderen";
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
    setupAdminUi();

    // Admin zonder eigen gezin: enkel Beheer en Instellingen
    const hasFamily = Boolean(currentFamily);

    ["planning", "recipes"].forEach(tab => {
        document.querySelector(`#tabBar [data-tab="${tab}"]`)
            .style.display = hasFamily ? "" : "none";
    });

    if (!hasFamily) {
        showTab("admin");
        return;
    }

    showTab("planning");

    await Promise.all([loadMeals(), loadRecipes()]);
    await loadPhotoUrls();

    renderCalendar();
    renderMeals();
    updateNavigationTitle();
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

function setAuthMode(mode) {

    authMode = mode;

    loginError.textContent = "";

    registerFields.style.display = mode === "register" ? "flex" : "none";
    firstNameInput.required = mode === "register";
    lastNameInput.required = mode === "register";

    passwordConfirmInput.style.display = mode === "register" ? "block" : "none";
    passwordConfirmInput.required = mode === "register";
    passwordConfirmInput.value = "";

    if (mode === "login") {
        loginButton.textContent = "Inloggen";
        toggleAuthMode.textContent = "Nog geen account? Registreer";
        document.querySelector("#loginScreen p").textContent =
            "Log in om verder te gaan";
        document.getElementById("loginPassword").autocomplete =
            "current-password";
    } else {
        loginButton.textContent = "Account aanmaken";
        toggleAuthMode.textContent = "Al een account? Log in";
        document.querySelector("#loginScreen p").textContent =
            "Maak een account aan";
        document.getElementById("loginPassword").autocomplete =
            "new-password";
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
// UITLOGGEN
// ==============================

document.querySelectorAll(".logout-button").forEach(button => {
    button.addEventListener("click", async () => {
        await supabaseClient.auth.signOut();
        showLogin();
    });
});

// Sessie verlopen of elders uitgelogd
supabaseClient.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") {
        showLogin();
    }
});

// ==============================
// START: ben ik al ingelogd?
// ==============================

async function startApp() {

    const { data } = await supabaseClient.auth.getSession();

    if (data.session) {
        await enterApp();
    } else {
        showLogin();
    }
}

startApp();