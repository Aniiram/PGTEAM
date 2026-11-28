const availablePages = new Set(["home", "csv", "comparison"]);
let pageLoadId = 0;

function loadPage(page) {
    const requestId = ++pageLoadId;
    fetch("pages/" + page + ".html", { cache: "no-store" })
        .then(res => res.text())
        .then(html => {
            if (requestId !== pageLoadId) return;
            document.getElementById("app").innerHTML = html;
        });
}

function loadCurrentPage() {
    const requestedPage = window.location.hash.slice(1);
    loadPage(availablePages.has(requestedPage) ? requestedPage : "home");
}

window.addEventListener("hashchange", loadCurrentPage);
loadCurrentPage();