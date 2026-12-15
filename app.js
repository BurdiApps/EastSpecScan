"use strict";

// ==========================================
// EASTSPECSCAN v0.1
// ==========================================

const $ = id => document.getElementById(id);

function setStatus(message) {
    $("scanMessage").textContent = message;
}


// ==========================================
// APPLICATION STATE
// ==========================================

let cameraStream = null;
let imageURL = null;
let imageLoaded = false;

let selection = null;
let dragStart = null;
let croppedCanvas = null;

const results = {};
const resultControls = {};


// ==========================================
// NAVIGATION
// ==========================================

const navigationButtons =
    document.querySelectorAll("[data-page]");

const pages =
    document.querySelectorAll(".page");

function showPage(pageName) {

    pages.forEach(page => {
        page.hidden = page.id !== pageName;
    });

    if (pageName !== "scan") {
        stopCamera();
    }

    window.scrollTo(0, 0);
}

navigationButtons.forEach(button => {

    button.addEventListener("click", () => {
        showPage(button.dataset.page);
    });

});


// ==========================================
// BUILD RESULTS TABLE
// ==========================================

for (let i = 1; i <= 10; i++) {

    const id = "D" + String(i).padStart(2, "0");

    results[id] = "REVIEW";

    const row = document.createElement("tr");

    const idCell = document.createElement("td");
    idCell.textContent = id;

    const detectedCell = document.createElement("td");
    detectedCell.textContent = "—";

    const verifiedCell = document.createElement("td");

    const resultSelect = document.createElement("select");

    ["REVIEW", "OK", "ATT", "N/A"].forEach(value => {

        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;

        resultSelect.appendChild(option);

    });

    resultSelect.setAttribute(
        "aria-label",
        `${id} verified result`
    );

    verifiedCell.appendChild(resultSelect);


    // CORRECTION CONTROL

    const correctionCell = document.createElement("td");

    const correctionLabel = document.createElement("label");
    correctionLabel.className = "correction-label";

    const correctionCheckbox = document.createElement("input");
    correctionCheckbox.type = "checkbox";

    correctionCheckbox.setAttribute(
        "aria-label",
        `${id} void OK and use ATT`
    );

    correctionLabel.appendChild(correctionCheckbox);

    correctionLabel.appendChild(
        document.createTextNode("Void OK")
    );

    correctionCell.appendChild(correctionLabel);


    // MANUAL RESULT CHANGE

    resultSelect.addEventListener("change", () => {

        results[id] = resultSelect.value;

        correctionCheckbox.checked = false;

        row.classList.remove("corrected-row");

        row.classList.toggle(
            "review-row",
            results[id] === "REVIEW"
        );

        updateExportButton();

    });


    // VOID OK -> ATT

    correctionCheckbox.addEventListener("change", () => {

        if (correctionCheckbox.checked) {

            results[id] = "ATT";
            resultSelect.value = "ATT";

            detectedCell.textContent = "ATT (CORRECTED)";

            row.classList.add("corrected-row");
            row.classList.remove("review-row");

        } else {

            results[id] = "REVIEW";
            resultSelect.value = "REVIEW";

            detectedCell.textContent = "REVIEW";

            row.classList.remove("corrected-row");
            row.classList.add("review-row");

        }

        updateExportButton();

    });


    row.appendChild(idCell);
    row.appendChild(detectedCell);
    row.appendChild(verifiedCell);
    row.appendChild(correctionCell);

    $("resultsTable").appendChild(row);

    resultControls[id] = {
        row,
        detectedCell,
        resultSelect,
        correctionCheckbox
    };

}


// ==========================================
// CAMERA SUPPORT
// ==========================================

function cameraSupported() {

    return Boolean(
        navigator.mediaDevices &&
        navigator.mediaDevices.getUserMedia
    );

}


// ==========================================
// LOAD CAMERAS
// ==========================================

async function loadCameras() {

    if (!cameraSupported()) return;

    try {

        const previous = $("cameraSelect").value;

        const devices =
            await navigator.mediaDevices.enumerateDevices();

        const cameras = devices.filter(
            device => device.kind === "videoinput"
        );

        $("cameraSelect").innerHTML = "";

        $("cameraSelect").add(
            new Option("Default Camera", "")
        );

        cameras.forEach((camera, index) => {

            $("cameraSelect").add(
                new Option(
                    camera.label || `Camera ${index + 1}`,
                    camera.deviceId
                )
            );

        });

        if (
            cameras.some(camera =>
                camera.deviceId === previous
            )
        ) {
            $("cameraSelect").value = previous;
        }

    } catch (error) {

        setStatus("CAMERA LIST ERROR: " + error.message);

    }

}


// ==========================================
// OPEN HOVERCAM
// ==========================================

async function openCamera() {

    setStatus("CONNECTING TO CAMERA...");

    if (!cameraSupported()) {

        setStatus("CAMERA API UNAVAILABLE");
        return;

    }

    try {

        const selectedCamera = $("cameraSelect").value;

        stopCamera();

        const constraints = {

            audio: false,

            video: selectedCamera
                ? {
                    deviceId: {
                        exact: selectedCamera
                    }
                }
                : {
                    width: { ideal: 1920 },
                    height: { ideal: 1080 }
                }

        };

        cameraStream =
            await navigator.mediaDevices.getUserMedia(
                constraints
            );

        $("cameraPreview").srcObject = cameraStream;

        await $("cameraPreview").play();

        $("captureImage").disabled = false;
        $("stopCamera").disabled = false;

        await loadCameras();

        setStatus("CAMERA CONNECTED // READY");

    } catch (error) {

        stopCamera();

        setStatus(
            "CAMERA ERROR: " +
            error.name + " - " + error.message
        );

    }

}


// ==========================================
// STOP CAMERA
// ==========================================

function stopCamera() {

    if (cameraStream) {

        cameraStream.getTracks().forEach(track => {
            track.stop();
        });

        cameraStream = null;

    }

    $("cameraPreview").srcObject = null;

    $("captureImage").disabled = true;
    $("stopCamera").disabled = true;

}


// ==========================================
// CAPTURE IMAGE
// ==========================================

function captureInspection() {

    if (!cameraStream) return;

    const video = $("cameraPreview");

    if (!video.videoWidth || !video.videoHeight) {

        setStatus("CAMERA IMAGE NOT READY");
        return;

    }

    const canvas = $("captureCanvas");

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext("2d");

    context.drawImage(
        video,
        0,
        0,
        canvas.width,
        canvas.height
    );

    canvas.toBlob(blob => {

        if (blob) {
            loadImage(blob);
        } else {
            setStatus("IMAGE CAPTURE FAILED");
        }

    }, "image/png");

}


// ==========================================
// LOAD IMAGE
// ==========================================

function loadImage(blob) {

    if (imageURL) {
        URL.revokeObjectURL(imageURL);
    }

    imageURL = URL.createObjectURL(blob);

    imageLoaded = false;
    selection = null;
    croppedCanvas = null;

    $("selection").hidden = true;
    $("cropPreview").hidden = true;

    $("cropButton").disabled = true;
    $("fullImageButton").disabled = true;
    $("analyzeButton").disabled = true;

    clearResults();

    const image = $("sourceImage");

    image.onload = () => {

        imageLoaded = true;

        $("cropButton").disabled = false;
        $("fullImageButton").disabled = false;

        setStatus("IMAGE LOADED // SELECT INSPECTION TABLE");

    };

    image.src = imageURL;

}


// ==========================================
// IMAGE UPLOAD
// ==========================================

$("inspectionFile").addEventListener("change", event => {

    const file = event.target.files[0];

    if (!file) return;

    if (
        !["image/png", "image/jpeg"].includes(file.type)
    ) {

        setStatus("INVALID FILE // USE PNG OR JPG");
        return;

    }

    if (file.size > 20 * 1024 * 1024) {

        setStatus("FILE TOO LARGE // MAX 20 MB");
        return;

    }

    loadImage(file);

});


// ==========================================
// TABLE SELECTION
// ==========================================

const stage = $("imageStage");

function getPoint(event) {

    const rect = $("sourceImage").getBoundingClientRect();

    return {

        x: Math.max(
            0,
            Math.min(rect.width, event.clientX - rect.left)
        ),

        y: Math.max(
            0,
            Math.min(rect.height, event.clientY - rect.top)
        )

    };

}


stage.addEventListener("pointerdown", event => {

    if (!imageLoaded) return;

    event.preventDefault();

    stage.setPointerCapture(event.pointerId);

    dragStart = getPoint(event);

    selection = {
        x: dragStart.x,
        y: dragStart.y,
        width: 0,
        height: 0
    };

    $("selection").hidden = false;

});


stage.addEventListener("pointermove", event => {

    if (!dragStart) return;

    const point = getPoint(event);

    selection = {

        x: Math.min(point.x, dragStart.x),

        y: Math.min(point.y, dragStart.y),

        width: Math.abs(point.x - dragStart.x),

        height: Math.abs(point.y - dragStart.y)

    };

    Object.assign($("selection").style, {

        left: selection.x + "px",
        top: selection.y + "px",

        width: selection.width + "px",
        height: selection.height + "px"

    });

});


stage.addEventListener("pointerup", () => {

    dragStart = null;

    if (!selection) return;

    if (
        selection.width < 25 ||
        selection.height < 25
    ) {

        selection = null;

        $("selection").hidden = true;

        setStatus("SELECTION TOO SMALL");

    } else {

        setStatus("TABLE SELECTED // CLICK CROP");

    }

});


// ==========================================
// CROP IMAGE
// ==========================================

function cropImage(useFullImage = false) {

    if (!imageLoaded) return;

    const image = $("sourceImage");

    const displayedWidth = image.clientWidth;
    const displayedHeight = image.clientHeight;

    if (!displayedWidth || !displayedHeight) return;

    let x = 0;
    let y = 0;

    let width = displayedWidth;
    let height = displayedHeight;

    if (!useFullImage) {

        if (!selection) {

            setStatus("SELECT THE TABLE FIRST");
            return;

        }

        x = selection.x;
        y = selection.y;

        width = selection.width;
        height = selection.height;

    }

    const scaleX = image.naturalWidth / displayedWidth;
    const scaleY = image.naturalHeight / displayedHeight;

    const canvas = document.createElement("canvas");

    canvas.width = Math.round(width * scaleX);
    canvas.height = Math.round(height * scaleY);

    const context = canvas.getContext("2d");

    context.drawImage(

        image,

        x * scaleX,
        y * scaleY,

        canvas.width,
        canvas.height,

        0,
        0,

        canvas.width,
        canvas.height

    );

    croppedCanvas = canvas;

    $("cropPreview").src =
        canvas.toDataURL("image/png");

    $("cropPreview").hidden = false;

    $("analyzeButton").disabled = false;

    setStatus("CROP READY // DETECT CHECKBOXES");

}


// ==========================================
// CHECKBOX IMAGE ANALYSIS
// ==========================================

function darkScore(
    pixels,
    width,
    height,
    centerX,
    centerY
) {

    const radius = Math.max(
        2,
        Math.round(Math.min(width, height) * 0.018)
    );

    let dark = 0;
    let total = 0;

    for (
        let y = Math.max(0, centerY - radius);
        y <= Math.min(height - 1, centerY + radius);
        y++
    ) {

        for (
            let x = Math.max(0, centerX - radius);
            x <= Math.min(width - 1, centerX + radius);
            x++
        ) {

            const index = (y * width + x) * 4;

            const gray =
                pixels[index] * 0.299 +
                pixels[index + 1] * 0.587 +
                pixels[index + 2] * 0.114;

            if (gray < 135) {
                dark++;
            }

            total++;

        }

    }

    return total ? dark / total : 0;

}


// ==========================================
// DETECT D01-D10
// ==========================================

function detectCheckboxes() {

    if (!croppedCanvas) {

        setStatus("NO CROPPED IMAGE AVAILABLE");
        return;

    }

    const firstY = Number($("firstY").value);
    const lastY = Number($("lastY").value);

    const columns = [
        Number($("okX").value),
        Number($("attX").value),
        Number($("naX").value)
    ];

    const values = [firstY, lastY, ...columns];

    if (
        values.some(value =>
            !Number.isFinite(value) ||
            value < 0 ||
            value > 100
        ) ||
        firstY >= lastY ||
        columns[0] >= columns[1] ||
        columns[1] >= columns[2]
    ) {

        setStatus("INVALID DETECTION SETTINGS");
        return;

    }

    const width = croppedCanvas.width;
    const height = croppedCanvas.height;

    const context = croppedCanvas.getContext("2d");

    const pixels = context.getImageData(
        0,
        0,
        width,
        height
    ).data;

    let recognized = 0;

    for (let i = 0; i < 10; i++) {

        const id = "D" + String(i + 1).padStart(2, "0");

        const rowY = Math.round(

            (
                firstY +
                (lastY - firstY) * i / 9
            ) / 100 * height

        );

        const scores = columns.map(column => {

            const x = Math.round(
                column / 100 * width
            );

            return darkScore(
                pixels,
                width,
                height,
                x,
                rowY
            );

        });

        const sorted = scores
            .map((score, index) => ({
                score,
                index
            }))
            .sort((a, b) => b.score - a.score);

        let result = "REVIEW";

        if (
            sorted[0].score >= 0.12 &&
            sorted[0].score - sorted[1].score >= 0.07
        ) {

            result = [
                "OK",
                "ATT",
                "N/A"
            ][sorted[0].index];

        }

        // Conflicting OK and ATT marks
        // require manual verification.

        
        if (
            scores[0] > 0.28 &&   // where do these values come from??
            scores[1] > 0.12
        ) {

            result = "REVIEW";

        }

        results[id] = result;

        const controls = resultControls[id];

        controls.detectedCell.textContent = result;

        controls.resultSelect.value = result;

        controls.correctionCheckbox.checked = false;

        controls.row.classList.remove("corrected-row");

        controls.row.classList.toggle(
            "review-row",
            result === "REVIEW"
        );

        if (result !== "REVIEW") {
            recognized++;
        }

    }

    updateExportButton();

    setStatus(
        `DETECTION COMPLETE // ${recognized}/10 TENTATIVE RESULTS`
    );

}


// ==========================================
// CLEAR RESULTS
// ==========================================

function clearResults() {

    for (const id of Object.keys(results)) {

        results[id] = "REVIEW";

        const controls = resultControls[id];

        controls.detectedCell.textContent = "—";

        controls.resultSelect.value = "REVIEW";

        controls.correctionCheckbox.checked = false;

        controls.row.classList.remove(
            "corrected-row",
            "review-row"
        );

    }

    updateExportButton();

    setStatus("RESULTS CLEARED");

}


// ==========================================
// EXPORT VALIDATION
// ==========================================

function updateExportButton() {

    const allVerified = Object.values(results)
        .every(result => result !== "REVIEW");

    const assetValid =
        $("assetNumber").value.trim().length > 0;

    const dateValid =
        $("inspectionDate").value.length > 0;

    $("exportButton").disabled = !(
        allVerified &&
        assetValid &&
        dateValid
    );

}


// ==========================================
// CSV EXPORT
// ==========================================

function csvValue(value) {

    return '"' +
        String(value).replaceAll('"', '""') +
        '"';

}


function exportCSV() {

    updateExportButton();

    if ($("exportButton").disabled) return;

    const headers = [
        "Date",
        "Asset #",
        ...Object.keys(results)
    ];

    const row = [
        $("inspectionDate").value,
        $("assetNumber").value.trim(),
        ...Object.values(results)
    ];

    const csv = "\uFEFF" +
        [headers, row]
            .map(values =>
                values.map(csvValue).join(",")
            )
            .join("\r\n");

    const blob = new Blob(
        [csv],
        { type: "text/csv;charset=utf-8" }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download =
        "EastSpecScan_" +
        $("assetNumber").value.trim()
            .replace(/[^a-z0-9_-]/gi, "_") +
        "_" +
        $("inspectionDate").value +
        ".csv";

    link.click();

    setTimeout(() => {
        URL.revokeObjectURL(url);
    }, 1000);

    setStatus("CSV EXPORTED // ORIGINAL WORKBOOK UNCHANGED");

}


// ==========================================
// BUTTON EVENTS
// ==========================================

$("startCamera").addEventListener(
    "click",
    openCamera
);

$("captureImage").addEventListener(
    "click",
    captureInspection
);

$("stopCamera").addEventListener("click", () => {

    stopCamera();

    setStatus("CAMERA DISCONNECTED");

});

$("cameraSelect").addEventListener("change", () => {

    if (cameraStream) {
        openCamera();
    }

});

$("cropButton").addEventListener("click", () => {
    cropImage(false);
});

$("fullImageButton").addEventListener("click", () => {
    cropImage(true);
});

$("analyzeButton").addEventListener(
    "click",
    detectCheckboxes
);

$("clearButton").addEventListener(
    "click",
    clearResults
);

$("exportButton").addEventListener(
    "click",
    exportCSV
);

$("assetNumber").addEventListener(
    "input",
    updateExportButton
);

$("inspectionDate").addEventListener(
    "change",
    updateExportButton
);


// ==========================================
// ERROR HANDLING
// ==========================================

window.addEventListener("error", event => {

    setStatus(
        "JAVASCRIPT ERROR // " + event.message
    );

});

window.addEventListener("unhandledrejection", event => {

    setStatus(
        "ASYNC ERROR // " + String(event.reason)
    );

});


// ==========================================
// INITIALIZATION
// ==========================================

$("inspectionDate").value =
    new Date().toISOString().slice(0, 10);

showPage("home");

if (cameraSupported()) {

    loadCameras();

} else {

    setStatus(
        "CAMERA API UNAVAILABLE // FILE UPLOAD STILL WORKS"
    );

}

window.addEventListener("pagehide", () => {

    stopCamera();

    if (imageURL) {
        URL.revokeObjectURL(imageURL);
    }

});