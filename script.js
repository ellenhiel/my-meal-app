
const calendarDays = document.getElementById("calendarDays");
const monthYear = document.getElementById("monthYear");
const selectedDateText = document.getElementById("selectedDate");

let currentDate = new Date();
let selectedDate = new Date();
let weekStart = getMonday(selectedDate);

let meals = JSON.parse(localStorage.getItem("meals") || "{}");

let editingIndex = null;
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

        monthYear.textContent =
            `${formatShortDate(weekStart)} - ${formatShortDate(weekEnd)}`;
    }
}

// ==============================
// OPSLAAN
// ==============================

function saveMeals() {
    localStorage.setItem("meals", JSON.stringify(meals));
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

        const title = document.createElement("h4");
        title.textContent = "🍴 " + meal.name;

        const description = document.createElement("p");
        description.textContent = meal.description;

        const editButton = document.createElement("button");
        editButton.className = "edit";
        editButton.textContent = "✏️ Bewerken";

        editButton.addEventListener("click", () => {

            document.getElementById("mealName").value = meal.name;
            document.getElementById("mealDescription").value =
                meal.description;

            editingIndex = index;

            document.getElementById("addMeal").textContent =
                "Wijzigingen opslaan";

            document.getElementById("cancelEdit").style.display =
                "block";
        });

        const deleteButton = document.createElement("button");
        deleteButton.className = "delete";
        deleteButton.textContent = "Verwijderen";

        deleteButton.addEventListener("click", () => {

            meals[key].splice(index, 1);

            if (meals[key].length === 0) {
                delete meals[key];
            }

            saveMeals();
            renderCalendar();
            renderMeals();
        });

        card.append(title, description, editButton, deleteButton);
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

    const weekTitle = document.createElement("h2");
    weekTitle.className = "week-title";

    weekTitle.textContent =
        `${formatShortDate(weekStart)} - ${formatShortDate(weekEnd)}`;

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
                editButton.textContent = "✏️ Bewerken";

                editButton.addEventListener("click", () => {
                    showInlineEditor(
                        key,
                        index,
                        mealContainer
                    );
                });

                mealHeader.append(title, editButton);

                const description = document.createElement("p");
                description.textContent =
                    meal.description || "Geen beschrijving toegevoegd.";

                mealContainer.append(mealHeader, description);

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

            addButton.addEventListener("click", () => {

                selectedDate = new Date(date);

                currentDate = new Date(
                    date.getFullYear(),
                    date.getMonth(),
                    1
                );

                switchToCalendar();

                renderCalendar();
                renderMeals();

                document.getElementById("mealName").focus();

                window.scrollTo({
                    top: 0,
                    behavior: "smooth"
                });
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

function showInlineEditor(key, index, mealContainer) {

    const meal = meals[key][index];

    // Bestaande inhoud tijdelijk vervangen
    mealContainer.innerHTML = "";

    const form = document.createElement("div");
    form.className = "week-edit-form";

    // Naam aanpassen
    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.value = meal.name;
    nameInput.placeholder = "Naam van de maaltijd";

    // Beschrijving aanpassen
    const descriptionInput = document.createElement("textarea");
    descriptionInput.value = meal.description || "";
    descriptionInput.placeholder = "Beschrijving van de maaltijd";

    // Actieknoppen
    const actions = document.createElement("div");
    actions.className = "week-edit-actions";

    const saveButton = document.createElement("button");
    saveButton.className = "week-save-button";
    saveButton.textContent = "✓ Opslaan";

    const cancelButton = document.createElement("button");
    cancelButton.className = "week-cancel-button";
    cancelButton.textContent = "Annuleren";

    // OPSLAAN
    saveButton.addEventListener("click", () => {

        const newName = nameInput.value.trim();
        const newDescription = descriptionInput.value.trim();

        if (!newName) {
            alert("Vul een naam voor de maaltijd in.");
            nameInput.focus();
            return;
        }

        // Gegevens aanpassen
        meals[key][index] = {
            name: newName,
            description: newDescription
        };

        saveMeals();

        // Weekoverzicht opnieuw tonen
        renderMealOverview();
    });

    // ANNULEREN
    cancelButton.addEventListener("click", () => {
        renderMealOverview();
    });

    actions.append(saveButton, cancelButton);

    form.append(
        nameInput,
        descriptionInput,
        actions
    );

    mealContainer.appendChild(form);

    // Direct cursor in het naamveld
    nameInput.focus();
    nameInput.select();
}

// ==============================
// MAALTIJD BEWERKEN MAANDWEERGAVE
// ==============================

function cancelEdit() {

    editingIndex = null;

    document.getElementById("mealName").value = "";
    document.getElementById("mealDescription").value = "";

    document.getElementById("addMeal").textContent =
        "+ Maaltijd toevoegen";

    document.getElementById("cancelEdit").style.display =
        "none";
}

// ==============================
// MAALTIJD TOEVOEGEN / OPSLAAN
// ==============================

document.getElementById("addMeal").addEventListener("click", () => {

    const name = document.getElementById("mealName").value.trim();

    const description =
        document.getElementById("mealDescription").value.trim();

    if (!name) {
        alert("Vul eerst een naam voor de maaltijd in.");
        return;
    }

    const key = dateKey(selectedDate);

    if (!meals[key]) {
        meals[key] = [];
    }

    if (editingIndex !== null) {

        meals[key][editingIndex] = {
            name,
            description
        };

    } else {

        meals[key].push({
            name,
            description
        });
    }

    saveMeals();
    cancelEdit();
    renderCalendar();
    renderMeals();
});

document.getElementById("cancelEdit").addEventListener(
    "click",
    cancelEdit
);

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

renderCalendar();
renderMeals();
updateNavigationTitle();
