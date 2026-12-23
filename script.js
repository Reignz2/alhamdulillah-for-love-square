const STORAGE_KEYS = {
    wishes: "love-square-wishes-2027",
    tributes: "love-square-tributes-2027",
    photos: "love-square-photos-2027",
    gallery: "love-square-gallery-2027",
    theme: "love-square-theme-2027",
    lang: "love-square-lang-2027",
    musicMeta: "love-square-music-meta-2027",
    voiceMeta: "love-square-voice-meta-2027",
};

// Cross-Phone Cloud Sync (Supabase REST + Public Storage Bucket)
const CLOUD_SYNC_CONFIG = {
    url: "https://rlyldzxqrvlmimaliyrj.supabase.co",
    apiKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJseWxkenhxcnZsbWltYWxpeXJqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc5MDcwOTQsImV4cCI6MjExMzQ4MzA5NH0.0NHwP-ngPfXg25RSmC-Se0wAowwrvKfXkcNplCT7vcg",
    bucket: "love-square-media",
    wishesTable: "wishes",
    mediaTable: "shared_media",
};

function isCloudSyncEnabled() {
    return Boolean(CLOUD_SYNC_CONFIG.url && CLOUD_SYNC_CONFIG.apiKey);
}

function cloudHeaders(extra = {}) {
    const headers = {
        apikey: CLOUD_SYNC_CONFIG.apiKey,
        ...extra,
    };
    if (CLOUD_SYNC_CONFIG.apiKey && !CLOUD_SYNC_CONFIG.apiKey.startsWith("sb_publishable_")) {
        headers.Authorization = `Bearer ${CLOUD_SYNC_CONFIG.apiKey}`;
    }
    return headers;
}



function extractStoragePathFromUrl(publicUrl) {
    if (!publicUrl || !CLOUD_SYNC_CONFIG.url) return null;
    const prefix = `${CLOUD_SYNC_CONFIG.url}/storage/v1/object/public/${CLOUD_SYNC_CONFIG.bucket}/`;
    if (!publicUrl.startsWith(prefix)) return null;
    return decodeURIComponent(publicUrl.slice(prefix.length).split("?")[0]);
}

async function uploadFileToCloud(slotOrPath, file) {
    if (!isCloudSyncEnabled() || !file) return null;
    try {
        const cleanName = (file.name || "upload").replace(/[^a-zA-Z0-9._-]+/g, "_");
        const objectPath = `${slotOrPath}-${Date.now()}-${cleanName}`;
        const uploadUrl = `${CLOUD_SYNC_CONFIG.url}/storage/v1/object/${CLOUD_SYNC_CONFIG.bucket}/${objectPath}`;
        const res = await fetch(uploadUrl, {
            method: "POST",
            headers: cloudHeaders({
                "Content-Type": file.type || "application/octet-stream",
                "x-upsert": "true",
            }),
            body: file,
        });
        if (!res.ok) return null;
        return `${CLOUD_SYNC_CONFIG.url}/storage/v1/object/public/${CLOUD_SYNC_CONFIG.bucket}/${objectPath}`;
    } catch (err) {
        return null;
    }
}

async function deleteFileFromCloud(publicUrlOrPath) {
    if (!isCloudSyncEnabled() || !publicUrlOrPath) return false;
    const objectPath = publicUrlOrPath.startsWith("http")
        ? extractStoragePathFromUrl(publicUrlOrPath)
        : publicUrlOrPath;
    if (!objectPath) return false;
    try {
        const res = await fetch(
            `${CLOUD_SYNC_CONFIG.url}/storage/v1/object/${CLOUD_SYNC_CONFIG.bucket}/${encodeURIComponent(objectPath)}`,
            {
                method: "DELETE",
                headers: cloudHeaders(),
            }
        );
        return res.ok;
    } catch (err) {
        return false;
    }
}

async function upsertCloudMediaRecord(slot, payload) {
    if (!isCloudSyncEnabled() || !slot) return;
    try {
        await fetch(`${CLOUD_SYNC_CONFIG.url}/rest/v1/${CLOUD_SYNC_CONFIG.mediaTable}?on_conflict=slot`, {
            method: "POST",
            headers: cloudHeaders({
                "Content-Type": "application/json",
                Prefer: "resolution=merge-duplicates,return=minimal",
            }),
            body: JSON.stringify([{ slot, ...payload, updated_at: new Date().toISOString() }]),
        });
    } catch (err) {
        // Keep local copy if offline
    }
}

async function deleteCloudMediaRecord(slot) {
    if (!isCloudSyncEnabled() || !slot) return;
    try {
        await fetch(
            `${CLOUD_SYNC_CONFIG.url}/rest/v1/${CLOUD_SYNC_CONFIG.mediaTable}?slot=eq.${encodeURIComponent(slot)}`,
            {
                method: "DELETE",
                headers: cloudHeaders({ Prefer: "return=minimal" }),
            }
        );
    } catch (err) {
        // Keep local deletion if offline
    }
}

async function fetchCloudMediaRecords() {
    if (!isCloudSyncEnabled()) return [];
    try {
        const res = await fetch(
            `${CLOUD_SYNC_CONFIG.url}/rest/v1/${CLOUD_SYNC_CONFIG.mediaTable}?select=*`,
            { headers: cloudHeaders() }
        );
        if (!res.ok) return [];
        return await res.json();
    } catch (err) {
        return [];
    }
}

const DB_NAME = "love-square-media-db-2027";
const DB_VERSION = 1;
const MEDIA_STORE = "media";

function openMediaDb() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(MEDIA_STORE)) {
                db.createObjectStore(MEDIA_STORE);
            }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function saveMediaBlob(key, blob) {
    try {
        const db = await openMediaDb();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(MEDIA_STORE, "readwrite");
            tx.objectStore(MEDIA_STORE).put(blob, key);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error);
        });
    } catch (err) {
        return false;
    }
}

async function getMediaBlob(key) {
    try {
        const db = await openMediaDb();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(MEDIA_STORE, "readonly");
            const req = tx.objectStore(MEDIA_STORE).get(key);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => reject(req.error);
        });
    } catch (err) {
        return null;
    }
}

async function deleteMediaBlob(key) {
    try {
        const db = await openMediaDb();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(MEDIA_STORE, "readwrite");
            tx.objectStore(MEDIA_STORE).delete(key);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error);
        });
    } catch (err) {
        return false;
    }
}

async function clearAllMediaBlobs() {
    try {
        const db = await openMediaDb();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(MEDIA_STORE, "readwrite");
            tx.objectStore(MEDIA_STORE).clear();
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error);
        });
    } catch (err) {
        return false;
    }
}

function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });
}

function safeSetLocalStorage(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
        // Keep in-memory state and IndexedDB if localStorage is full
    }
}

// 0. Theme Presets, Reset Defaults & Arabic/English Bilingual Toggle
const themeButtons = document.querySelectorAll(".theme-btn");
const langToggleBtn = document.getElementById("lang-toggle-btn");
const resetDefaultsBtn = document.getElementById("reset-defaults-btn");

function applyTheme(themeName) {
    const validTheme = ["emerald", "midnight", "sand"].includes(themeName) ? themeName : "emerald";
    document.body.setAttribute("data-theme", validTheme);
    themeButtons.forEach((btn) => {
        btn.classList.toggle("active", btn.getAttribute("data-theme") === validTheme);
    });
    localStorage.setItem(STORAGE_KEYS.theme, validTheme);
}

themeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
        applyTheme(btn.getAttribute("data-theme"));
    });
});

resetDefaultsBtn.addEventListener("click", async () => {
    if (!confirm("Reset saved tributes, uploaded couple photos, gallery, audio, music, and notes back to defaults?")) return;
    Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
    await clearAllMediaBlobs();
    window.location.reload();
});

const BILINGUAL_TEXT = {
    en: {
        heroTitle: "Alhamdulillah for 2026 & Happy New Year 2027!",
        heroSubtitleHtml: "Thanking Allah (SWT) for enabling us to complete 2026 together with Love, Faith, and friendship. Here's to another blessed year for <strong>إسماء و صابرة</strong> and <strong>حمزة و أسماء</strong>.",
        audioHeading: "Special Audio Message",
        audioDesc: "Upload a voice note or record a quick New Year greeting directly here.",
        galleryHeading: "Our 2026 Memories",
        wishesHeading: "2026 Gratitude & 2027 Wishes Wall",
        wishesDesc: "Leave a short reflection on what you are grateful to Allah for in 2026 or a wish for 2027.",
        duaHeading: "Closing Du'a",
        duaText: "O Allah, thank you for carrying us through 2026. Grant إسماء، صابرة، حمزة، and أسماء steadfast Faith, Good Health, Strong Brotherhood and Sisterhood, and success in this life and the Hereafter. Ameen.",
    },
    ar: {
        heroTitle: "الحمد لله على عام ٢٠٢٦ وكل عام وأنتم بخير ٢٠٢٧",
        heroSubtitleHtml: "نحمد الله تعالى على إتمام عام ٢٠٢٦ معاً بالمحبة والإيمان والأخوة، وعام جديد مبارك لـ <strong>إسماء و صابرة</strong> و <strong>حمزة و أسماء</strong>.",
        audioHeading: "رسالة صوتية خاصة",
        audioDesc: "ارفع رسالة صوتية أو سجّل تهنئة سريعة للعام الجديد هنا مباشرة.",
        galleryHeading: "ذكرياتنا في ٢٠٢٦",
        wishesHeading: "حائط الشكر على ٢٠٢٦ وأمنيات ٢٠٢٧",
        wishesDesc: "شارك كلمة امتنان لله على ما منّ به في ٢٠٢٦ أو دعاءً لعام ٢٠٢٧.",
        duaHeading: "الدعاء الختامي",
        duaText: "اللهم لك الحمد على ما يسّرت لنا في عام ٢٠٢٦، وبارك لـ إسماء، صابرة، حمزة، و أسماء وارزقهم الثبات والعافية والأخوة الصادقة وخيري الدنيا والآخرة. آمين.",
    },
};

function applyLanguage(lang) {
    const mode = lang === "ar" ? "ar" : "en";
    const t = BILINGUAL_TEXT[mode];

    document.getElementById("hero-title").textContent = t.heroTitle;
    document.getElementById("hero-subtitle").innerHTML = t.heroSubtitleHtml;
    document.getElementById("audio-heading").textContent = t.audioHeading;
    document.getElementById("audio-desc").textContent = t.audioDesc;
    document.getElementById("gallery-heading").textContent = t.galleryHeading;
    document.getElementById("wishes-heading").textContent = t.wishesHeading;
    document.getElementById("wishes-desc").textContent = t.wishesDesc;
    document.getElementById("dua-heading").textContent = t.duaHeading;
    document.getElementById("dua-text").textContent = t.duaText;

    document.querySelectorAll(".countdown-label").forEach((label) => {
        const val = label.getAttribute(mode === "ar" ? "data-ar" : "data-en");
        if (val) label.textContent = val;
    });

    langToggleBtn.textContent = mode === "ar" ? "English / عربي" : "عربي / English";
    localStorage.setItem(STORAGE_KEYS.lang, mode);
}

langToggleBtn.addEventListener("click", () => {
    const current = localStorage.getItem(STORAGE_KEYS.lang) || "en";
    applyLanguage(current === "en" ? "ar" : "en");
});

applyTheme(localStorage.getItem(STORAGE_KEYS.theme) || "emerald");
applyLanguage(localStorage.getItem(STORAGE_KEYS.lang) || "en");

// 1. Persistent tribute text & uploaded couple photos (original photo is never deleted)
const tribute1 = document.getElementById("tribute-1");
const tribute2 = document.getElementById("tribute-2");

let savedTributes = JSON.parse(localStorage.getItem(STORAGE_KEYS.tributes)) || {};
if (savedTributes.tribute1) tribute1.textContent = savedTributes.tribute1;
if (savedTributes.tribute2) tribute2.textContent = savedTributes.tribute2;

[
    { el: tribute1, key: "tribute1" },
    { el: tribute2, key: "tribute2" },
].forEach(({ el, key }) => {
    el.addEventListener("input", () => {
        savedTributes[key] = el.textContent.trim();
        safeSetLocalStorage(STORAGE_KEYS.tributes, savedTributes);
    });
});

let savedCouplePhotos = JSON.parse(localStorage.getItem(STORAGE_KEYS.photos)) || {
    "img-couple-1": [],
    "img-couple-2": [],
};

const COUPLE_DELETE_BUTTON_MAP = {
    "img-couple-1": "delete-couple-1-btn",
    "img-couple-2": "delete-couple-2-btn",
};

function syncCoupleDeleteButtonState(imgId) {
    const btn = document.getElementById(COUPLE_DELETE_BUTTON_MAP[imgId]);
    if (!btn) return;
    const list = Array.isArray(savedCouplePhotos[imgId]) ? savedCouplePhotos[imgId] : [];
    btn.disabled = list.length === 0;
}

function appendCoupleExtraPhoto(imgId, entry) {
    const originalImg = document.getElementById(imgId);
    const frame = originalImg ? originalImg.parentElement : null;
    if (!frame || !entry || !entry.src) return;
    if (frame.querySelector(`img[data-couple-upload-id="${entry.id}"]`)) return;

    const extraImg = document.createElement("img");
    extraImg.src = entry.src;
    extraImg.alt = entry.alt || "Uploaded Photo";
    extraImg.dataset.coupleUploadId = entry.id;
    extraImg.dataset.isUploadedCouple = "true";
    frame.appendChild(extraImg);
    syncCoupleDeleteButtonState(imgId);
}

async function deleteCoupleUploadedPhoto(imgId, uploadId) {
    const list = Array.isArray(savedCouplePhotos[imgId]) ? savedCouplePhotos[imgId] : [];
    const target = uploadId ? list.find((item) => item.id === uploadId) : list[list.length - 1];
    if (!target) return;

    savedCouplePhotos[imgId] = list.filter((item) => item.id !== target.id);
    safeSetLocalStorage(STORAGE_KEYS.photos, savedCouplePhotos);

    const originalImg = document.getElementById(imgId);
    const frame = originalImg ? originalImg.parentElement : null;
    if (frame) {
        const el = frame.querySelector(`img[data-couple-upload-id="${target.id}"]`);
        if (el) el.remove();
    }

    if (target.dbKey) await deleteMediaBlob(target.dbKey);
    if (target.src) await deleteFileFromCloud(target.src);
    if (target.slot) await deleteCloudMediaRecord(target.slot);

    syncCoupleDeleteButtonState(imgId);
}

["img-couple-1", "img-couple-2"].forEach((imgId) => {
    const btn = document.getElementById(COUPLE_DELETE_BUTTON_MAP[imgId]);
    if (btn) {
        btn.addEventListener("click", async () => {
            const list = savedCouplePhotos[imgId] || [];
            if (list.length === 0) return;
            if (!confirm("Delete the most recently uploaded photo for this card? (Original photo stays intact.)")) return;
            await deleteCoupleUploadedPhoto(imgId);
        });
    }
    syncCoupleDeleteButtonState(imgId);
});

async function loadSavedCouplePhotos() {
    for (const imgId of ["img-couple-1", "img-couple-2"]) {
        const imgEl = document.getElementById(imgId);
        const defaultSrc = imgEl ? imgEl.getAttribute("src") : "";
        if (defaultSrc) {
            imgEl.src = defaultSrc;
        }
        const entries = Array.isArray(savedCouplePhotos[imgId]) ? savedCouplePhotos[imgId] : [];
        for (const entry of entries) {
            if (entry.dbKey) {
                const blob = await getMediaBlob(entry.dbKey);
                if (blob) {
                    appendCoupleExtraPhoto(imgId, { ...entry, src: URL.createObjectURL(blob) });
                    continue;
                }
            }
            if (entry.src) {
                appendCoupleExtraPhoto(imgId, entry);
            }
        }
        syncCoupleDeleteButtonState(imgId);
    }
}
loadSavedCouplePhotos();

async function previewImage(event, imgId) {
    const file = event.target.files[0];
    if (!file) return;

    const uploadId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const dbKey = `couple-${imgId}-${uploadId}`;
    const slot = `couple-${imgId}-${uploadId}`;

    await saveMediaBlob(dbKey, file);
    const cloudUrl = await uploadFileToCloud(`couple-${imgId}`, file);
    const displaySrc = cloudUrl || URL.createObjectURL(file);

    const entry = {
        id: uploadId,
        dbKey,
        slot,
        src: cloudUrl || null,
        alt: file.name.replace(/\.[^.]+$/, "") || "Uploaded Photo",
    };

    if (!Array.isArray(savedCouplePhotos[imgId])) {
        savedCouplePhotos[imgId] = [];
    }
    savedCouplePhotos[imgId].push(entry);
    safeSetLocalStorage(STORAGE_KEYS.photos, savedCouplePhotos);

    appendCoupleExtraPhoto(imgId, { ...entry, src: displaySrc });

    if (cloudUrl) {
        await upsertCloudMediaRecord(slot, { url: cloudUrl, alt: entry.alt });
    }

    event.target.value = "";
}

// 2. Upload audio message, playback speed, download & delete
const audioUpload = document.getElementById("audio-upload");
const audioPlayer = document.getElementById("audio-player");
const downloadAudioBtn = document.getElementById("download-audio-btn");
const speedToggleBtn = document.getElementById("speed-toggle-btn");
const resetAudioBtn = document.getElementById("reset-audio-btn");
let currentAudioDownloadName = "voice-greeting-2027.webm";
let isFastSpeed = false;

speedToggleBtn.addEventListener("click", () => {
    isFastSpeed = !isFastSpeed;
    audioPlayer.playbackRate = isFastSpeed ? 1.25 : 1.0;
    speedToggleBtn.textContent = isFastSpeed ? "Speed: 1.25x" : "Speed: 1x";
});

async function loadSavedVoiceNote() {
    const blob = await getMediaBlob("voice-note-2027");
    if (blob) {
        const meta = JSON.parse(localStorage.getItem(STORAGE_KEYS.voiceMeta)) || {};
        currentAudioDownloadName = meta.fileName || "voice-greeting-2027.webm";
        audioPlayer.src = URL.createObjectURL(blob);
        audioPlayer.playbackRate = isFastSpeed ? 1.25 : 1.0;
    }
}
loadSavedVoiceNote();

audioUpload.addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    currentAudioDownloadName = file.name || "audio-message-2027";
    const localObjUrl = URL.createObjectURL(file);
    await saveMediaBlob("voice-note-2027", file);
    audioPlayer.src = localObjUrl;
    audioPlayer.playbackRate = isFastSpeed ? 1.25 : 1.0;
    audioPlayer.play();

    const cloudUrl = await uploadFileToCloud("voice-note", file);
    localStorage.setItem(
        STORAGE_KEYS.voiceMeta,
        JSON.stringify({ fileName: currentAudioDownloadName, cloudUrl: cloudUrl || null })
    );
    if (cloudUrl) {
        await upsertCloudMediaRecord("voice-note", { url: cloudUrl, file_name: currentAudioDownloadName });
    }
});

downloadAudioBtn.addEventListener("click", () => {
    if (!audioPlayer.src) {
        alert("Record or upload a voice note first before downloading.");
        return;
    }
    const link = document.createElement("a");
    link.href = audioPlayer.src;
    link.download = currentAudioDownloadName;
    link.click();
});

// 3. Record live voice message with timer & delete button
const recordBtn = document.getElementById("record-btn");
const recordTimerEl = document.getElementById("record-timer");
let mediaRecorder;
let audioChunks = [];
let recordSeconds = 0;
let recordInterval = null;

function formatTimer(sec) {
    const mins = String(Math.floor(sec / 60)).padStart(2, "0");
    const rem = String(sec % 60).padStart(2, "0");
    return `${mins}:${rem}`;
}

function stopRecordTimer() {
    if (recordInterval) {
        clearInterval(recordInterval);
        recordInterval = null;
    }
}

resetAudioBtn.addEventListener("click", async () => {
    if (mediaRecorder && mediaRecorder.state === "recording") {
        mediaRecorder.stop();
    }
    stopRecordTimer();
    recordSeconds = 0;
    recordTimerEl.textContent = "00:00";
    recordBtn.textContent = "Start Recording";
    isFastSpeed = false;
    speedToggleBtn.textContent = "Speed: 1x";

    const meta = JSON.parse(localStorage.getItem(STORAGE_KEYS.voiceMeta)) || {};
    const cloudUrlToDelete = meta.cloudUrl || (audioPlayer.src && audioPlayer.src.startsWith("http") ? audioPlayer.src : null);

    audioPlayer.pause();
    audioPlayer.removeAttribute("src");
    audioPlayer.load();
    audioUpload.value = "";
    currentAudioDownloadName = "voice-greeting-2027.webm";
    localStorage.removeItem(STORAGE_KEYS.voiceMeta);
    await deleteMediaBlob("voice-note-2027");
    if (cloudUrlToDelete) await deleteFileFromCloud(cloudUrlToDelete);
    await deleteCloudMediaRecord("voice-note");
});

recordBtn.addEventListener("click", async () => {
    if (mediaRecorder && mediaRecorder.state === "recording") {
        mediaRecorder.stop();
        stopRecordTimer();
        recordBtn.textContent = "Start Recording";
        return;
    }
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorder = new MediaRecorder(stream);
        audioChunks = [];

        mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);
        mediaRecorder.onstop = async () => {
            const audioBlob = new Blob(audioChunks, { type: "audio/webm" });
            currentAudioDownloadName = "voice-greeting-2027.webm";
            await saveMediaBlob("voice-note-2027", audioBlob);
            audioPlayer.src = URL.createObjectURL(audioBlob);
            audioPlayer.playbackRate = isFastSpeed ? 1.25 : 1.0;
            stream.getTracks().forEach((track) => track.stop());
            stopRecordTimer();

            const cloudUrl = await uploadFileToCloud("voice-note", audioBlob);
            localStorage.setItem(
                STORAGE_KEYS.voiceMeta,
                JSON.stringify({ fileName: currentAudioDownloadName, cloudUrl: cloudUrl || null })
            );
            if (cloudUrl) {
                await upsertCloudMediaRecord("voice-note", { url: cloudUrl, file_name: currentAudioDownloadName });
            }
        };

        mediaRecorder.start();
        recordSeconds = 0;
        recordTimerEl.textContent = "00:00";
        recordBtn.textContent = "Stop Recording";
        recordInterval = setInterval(() => {
            recordSeconds += 1;
            recordTimerEl.textContent = formatTimer(recordSeconds);
        }, 1000);
    } catch (err) {
        stopRecordTimer();
        recordBtn.textContent = "Start Recording";
        alert("Microphone access is required to record an audio message.");
    }
});

// 4. Persistent 2026 memories gallery (per-item delete + clear all + cloud sync)
const galleryUpload = document.getElementById("gallery-upload");
const galleryCaptionInput = document.getElementById("gallery-caption-input");
const galleryGrid = document.getElementById("gallery-grid");
const clearGalleryBtn = document.getElementById("clear-gallery-btn");

let savedGallery = JSON.parse(localStorage.getItem(STORAGE_KEYS.gallery)) || [];

async function deleteGalleryItemById(itemId) {
    if (!itemId) return;
    const item = savedGallery.find((g) => g.id === itemId);
    savedGallery = savedGallery.filter((g) => g.id !== itemId);
    safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);

    const card = galleryGrid.querySelector(`.gallery-item[data-gallery-id="${itemId}"]`);
    if (card) card.remove();

    if (item && item.dbKey) await deleteMediaBlob(item.dbKey);
    if (item && item.src) await deleteFileFromCloud(item.src);
    await deleteCloudMediaRecord(`gallery-${itemId}`);
}

function appendGalleryImage(src, altText, itemId) {
    if (!src) return;
    if (itemId && galleryGrid.querySelector(`.gallery-item[data-gallery-id="${itemId}"]`)) return;

    const card = document.createElement("div");
    card.className = "gallery-item";
    if (itemId) card.dataset.galleryId = itemId;

    const img = document.createElement("img");
    img.src = src;
    img.alt = altText || "2026 Memory";
    if (itemId) img.dataset.galleryId = itemId;

    const caption = document.createElement("span");
    caption.className = "gallery-item-caption";
    caption.textContent = altText || "2026 Memory";

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "gallery-delete-btn";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        if (!confirm("Delete this photo from the gallery across devices?")) return;
        await deleteGalleryItemById(itemId);
    });

    card.appendChild(img);
    card.appendChild(caption);
    if (itemId) card.appendChild(delBtn);
    galleryGrid.appendChild(card);
}

async function loadSavedGallery() {
    for (const item of savedGallery) {
        if (item.dbKey) {
            const blob = await getMediaBlob(item.dbKey);
            if (blob) {
                appendGalleryImage(URL.createObjectURL(blob), item.alt, item.id);
                continue;
            }
        }
        if (item.src) {
            appendGalleryImage(item.src, item.alt, item.id);
        }
    }
}
loadSavedGallery();

galleryUpload.addEventListener("change", async (event) => {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;
    const customCaption = galleryCaptionInput.value.trim();

    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const fallbackName = file.name.replace(/\.[^.]+$/, "") || "2026 Memory";
        const captionText = customCaption
            ? (files.length > 1 ? `${customCaption} (${i + 1})` : customCaption)
            : fallbackName;

        const itemId = `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`;
        const dbKey = `gallery-${itemId}`;
        const savedInDb = await saveMediaBlob(dbKey, file);
        const cloudUrl = await uploadFileToCloud(`gallery-${itemId}`, file);

        const entry = {
            id: itemId,
            dbKey: savedInDb ? dbKey : null,
            src: cloudUrl || null,
            alt: captionText,
        };

        if (cloudUrl) {
            appendGalleryImage(cloudUrl, captionText, itemId);
            savedGallery.push(entry);
            safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
            await upsertCloudMediaRecord(`gallery-${itemId}`, { url: cloudUrl, alt: captionText });
        } else if (savedInDb) {
            appendGalleryImage(URL.createObjectURL(file), captionText, itemId);
            savedGallery.push(entry);
            safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
        } else {
            try {
                const dataUrl = await readFileAsDataUrl(file);
                entry.src = dataUrl;
                appendGalleryImage(dataUrl, captionText, itemId);
                savedGallery.push(entry);
                safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
            } catch (err) {
                const tempUrl = URL.createObjectURL(file);
                entry.src = tempUrl;
                appendGalleryImage(tempUrl, captionText, itemId);
                savedGallery.push(entry);
            }
        }
    }

    galleryCaptionInput.value = "";
    galleryUpload.value = "";
});

clearGalleryBtn.addEventListener("click", async () => {
    if (savedGallery.length === 0 && galleryGrid.children.length === 0) {
        alert("The gallery is already empty.");
        return;
    }
    if (!confirm("Remove all saved photos from the gallery across devices?")) return;
    const itemsToRemove = [...savedGallery];
    savedGallery = [];
    safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
    galleryGrid.innerHTML = "";

    for (const item of itemsToRemove) {
        if (item.dbKey) await deleteMediaBlob(item.dbKey);
        if (item.src) await deleteFileFromCloud(item.src);
        if (item.id) await deleteCloudMediaRecord(`gallery-${item.id}`);
    }
});

// 5. Theme-matched confetti animation
const canvas = document.getElementById("confetti-canvas");
const ctx = canvas.getContext("2d");
let particles = [];

const THEME_CONFETTI_COLORS = {
    emerald: ["#d4af37", "#f3dc8d", "#0f3d2e", "#124d39", "#2ea376", "#f8f5ec"],
    midnight: ["#f8fafc", "#cbd5e1", "#13294b", "#0f2442", "#60a5fa"],
    sand: ["#d9a05b", "#f5dfb8", "#4a3525", "#3a291c", "#fbf6ee"],
};

function spawnConfettiBurst() {
    const activeTheme = document.body.getAttribute("data-theme") || "emerald";
    const colors = THEME_CONFETTI_COLORS[activeTheme] || THEME_CONFETTI_COLORS.emerald;
    for (let i = 0; i < 120; i++) {
        particles.push({
            x: canvas.width / 2,
            y: canvas.height / 3,
            vx: (Math.random() - 0.4) * 5,
            vy: (Math.random() - 0.7) * 5,
            size: Math.random() * 6 + 3,
            color: colors[Math.floor(Math.random() * colors.length)],
            life: 100,
        });
    }
}

function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

document.getElementById("celebrate-btn").addEventListener("click", spawnConfettiBurst);

function animateConfetti() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles = particles.filter((p) => p.life > 0);
    particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.99;
        p.vy += 0.01;
        p.life -= 0.5;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.size, p.size);
    });
    requestAnimationFrame(animateConfetti);
}
animateConfetti();

// 6. Countdown to New Year 2027 & Milestone Banner
const milestoneBanner = document.getElementById("milestone-banner");
let milestoneTriggered = false;

function updateCountdown() {
    const now = new Date();
    const target = new Date(2027, 0, 1, 0, 0, 0);
    const diffMs = target - now;
    const totalSeconds = Math.max(0, Math.floor(diffMs / 1000));

    const totalDays = Math.floor(totalSeconds / 86400);
    const months = Math.floor(totalDays / 30);
    const remDays = totalDays % 30;
    const weeks = Math.floor(remDays / 7);
    const days = remDays % 7;

    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    document.getElementById("cd-months").textContent = months;
    document.getElementById("cd-weeks").textContent = weeks;
    document.getElementById("cd-days").textContent = days;
    document.getElementById("cd-hours").textContent = String(hours).padStart(2, "0");
    document.getElementById("cd-minutes").textContent = String(minutes).padStart(2, "0");
    document.getElementById("cd-seconds").textContent = String(seconds).padStart(2, "0");

    if (diffMs <= 0) {
        milestoneBanner.hidden = false;
        if (!milestoneTriggered) {
            milestoneTriggered = true;
            spawnConfettiBurst();
        }
    }
}

updateCountdown();
setInterval(updateCountdown, 1000);

// 7. Personal Wishes & Notes Wall (with Pinning, Delete, Clear All, localStorage, JSON backup & cloud)
const wishNameInput = document.getElementById("wish-name");
const wishTextInput = document.getElementById("wish-text");
const addWishBtn = document.getElementById("add-wish-btn");
const wishList = document.getElementById("wishes-list");

document.getElementById("prompt-chips").addEventListener("click", (event) => {
    const chip = event.target.closest(".prompt-chip");
    if (!chip) return;
    wishTextInput.value = chip.getAttribute("data-prompt") || "";
    wishTextInput.focus();
});

let savedWishes = JSON.parse(localStorage.getItem(STORAGE_KEYS.wishes)) || [];

function saveWishes() {
    safeSetLocalStorage(STORAGE_KEYS.wishes, savedWishes);
}

async function syncWishToCloud(wish) {
    if (!isCloudSyncEnabled()) return;
    try {
        await fetch(`${CLOUD_SYNC_CONFIG.url}/rest/v1/${CLOUD_SYNC_CONFIG.wishesTable}?on_conflict=id`, {
            method: "POST",
            headers: cloudHeaders({
                "Content-Type": "application/json",
                Prefer: "resolution=merge-duplicates,return=minimal",
            }),
            body: JSON.stringify([{
                id: wish.id,
                name: wish.name,
                text: wish.text,
                pinned: Boolean(wish.pinned),
            }]),
        });
    } catch (err) {
        // Keep local wish if offline
    }
}

async function deleteWishFromCloud(wishId) {
    if (!isCloudSyncEnabled() || !wishId) return;
    try {
        await fetch(
            `${CLOUD_SYNC_CONFIG.url}/rest/v1/${CLOUD_SYNC_CONFIG.wishesTable}?id=eq.${encodeURIComponent(wishId)}`,
            {
                method: "DELETE",
                headers: cloudHeaders({ Prefer: "return=minimal" }),
            }
        );
    } catch (err) {
        // Keep local deletion if offline
    }
}

async function clearAllWishesFromCloud() {
    if (!isCloudSyncEnabled()) return;
    try {
        await fetch(
            `${CLOUD_SYNC_CONFIG.url}/rest/v1/${CLOUD_SYNC_CONFIG.wishesTable}?id=gt.0`,
            {
                method: "DELETE",
                headers: cloudHeaders({ Prefer: "return=minimal" }),
            }
        );
    } catch (err) {
        // Keep local clear if offline
    }
}

async function loadCloudWishesAndMedia() {
    if (!isCloudSyncEnabled()) return;
    try {
        const res = await fetch(
            `${CLOUD_SYNC_CONFIG.url}/rest/v1/${CLOUD_SYNC_CONFIG.wishesTable}?select=*&order=id.desc`,
            { headers: cloudHeaders() }
        );
        if (res.ok) {
            const remoteWishes = await res.json();
            if (Array.isArray(remoteWishes)) {
                const mergedMap = new Map();
                remoteWishes.forEach((w) => mergedMap.set(w.id, w));
                savedWishes.forEach((w) => {
                    if (!mergedMap.has(w.id)) mergedMap.set(w.id, w);
                });
                savedWishes = Array.from(mergedMap.values());
                saveWishes();
                renderAllWishes();
            }
        }
    } catch (err) {
        // Keep local wishes on error
    }

    const records = await fetchCloudMediaRecords();
    let galleryChanged = false;
    let coupleChanged = false;

    for (const rec of records) {
        if (!rec || !rec.slot || !rec.url) continue;
        if (rec.slot === "voice-note") {
            const hasLocal = await getMediaBlob("voice-note-2027");
            if (!hasLocal) {
                currentAudioDownloadName = rec.file_name || "voice-greeting-2027.webm";
                audioPlayer.src = rec.url;
                audioPlayer.load();
            }
        } else if (rec.slot === "bg-music") {
            const hasLocal = await getMediaBlob("bg-music-2027");
            if (!hasLocal && typeof bgMusicAudio !== "undefined" && bgMusicAudio) {
                bgMusicUrl = rec.url;
                bgMusicAudio.src = rec.url;
                bgMusicAudio.load();
                if (rec.track_name && musicTrackTitle) {
                    musicTrackTitle.textContent = rec.track_name;
                    musicTrackTitle.hidden = false;
                }
                if (typeof syncMusicDeleteButtonState === "function") {
                    syncMusicDeleteButtonState();
                }
            }
        } else if (rec.slot.startsWith("gallery-")) {
            const itemId = rec.slot.replace(/^gallery-/, "");
            const existingIndex = savedGallery.findIndex((g) => g.id === itemId);
            if (existingIndex === -1) {
                const entry = { id: itemId, src: rec.url, alt: rec.alt || "2026 Memory" };
                savedGallery.push(entry);
                galleryChanged = true;
                appendGalleryImage(entry.src, entry.alt, entry.id);
            } else if (!savedGallery[existingIndex].src) {
                savedGallery[existingIndex].src = rec.url;
                galleryChanged = true;
            }
        } else if (rec.slot.startsWith("couple-img-couple-1-")) {
            const uploadId = rec.slot.replace(/^couple-img-couple-1-/, "");
            const list = savedCouplePhotos["img-couple-1"] || [];
            if (!list.some((item) => item.id === uploadId)) {
                const entry = { id: uploadId, slot: rec.slot, src: rec.url, alt: rec.alt || "Uploaded Photo" };
                list.push(entry);
                savedCouplePhotos["img-couple-1"] = list;
                coupleChanged = true;
                appendCoupleExtraPhoto("img-couple-1", entry);
            }
        } else if (rec.slot.startsWith("couple-img-couple-2-")) {
            const uploadId = rec.slot.replace(/^couple-img-couple-2-/, "");
            const list = savedCouplePhotos["img-couple-2"] || [];
            if (!list.some((item) => item.id === uploadId)) {
                const entry = { id: uploadId, slot: rec.slot, src: rec.url, alt: rec.alt || "Uploaded Photo" };
                list.push(entry);
                savedCouplePhotos["img-couple-2"] = list;
                coupleChanged = true;
                appendCoupleExtraPhoto("img-couple-2", entry);
            }
        }
    }

    if (galleryChanged) {
        safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
    }
    if (coupleChanged) {
        safeSetLocalStorage(STORAGE_KEYS.photos, savedCouplePhotos);
        ["img-couple-1", "img-couple-2"].forEach(syncCoupleDeleteButtonState);
    }
}

function renderAllWishes() {
    wishList.innerHTML = "";
    const ordered = [...savedWishes].sort((a, b) => {
        if (Boolean(b.pinned) !== Boolean(a.pinned)) {
            return b.pinned ? 1 : -1;
        }
        return b.id - a.id;
    });

    ordered.forEach((wish) => {
        const note = document.createElement("div");
        note.className = wish.pinned ? "wish-note pinned" : "wish-note";

        const author = document.createElement("strong");
        author.textContent = wish.pinned ? `★ ${wish.name}` : wish.name;

        const message = document.createElement("p");
        message.textContent = wish.text;

        const actions = document.createElement("div");
        actions.className = "wish-note-actions";

        const pinBtn = document.createElement("button");
        pinBtn.type = "button";
        pinBtn.className = wish.pinned ? "pin-wish-btn active" : "pin-wish-btn";
        pinBtn.textContent = wish.pinned ? "Pinned" : "Pin";
        pinBtn.addEventListener("click", async () => {
            const updatedWish = { ...wish, pinned: !wish.pinned };
            savedWishes = savedWishes.map((item) => (item.id === wish.id ? updatedWish : item));
            saveWishes();
            renderAllWishes();
            await syncWishToCloud(updatedWish);
        });

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = "delete-wish-btn";
        deleteBtn.textContent = "Delete";
        deleteBtn.addEventListener("click", async () => {
            savedWishes = savedWishes.filter((item) => item.id !== wish.id);
            saveWishes();
            renderAllWishes();
            await deleteWishFromCloud(wish.id);
        });

        actions.appendChild(pinBtn);
        actions.appendChild(deleteBtn);

        note.appendChild(author);
        note.appendChild(message);
        note.appendChild(actions);
        wishList.appendChild(note);
    });
}

renderAllWishes();

addWishBtn.addEventListener("click", async () => {
    const name = wishNameInput.value.trim();
    const text = wishTextInput.value.trim();
    if (!name || !text) {
        alert("Please enter both your name and a wish or gratitude note.");
        return;
    }

    const newWish = {
        id: Date.now(),
        name,
        text,
        pinned: false,
    };

    savedWishes.push(newWish);
    saveWishes();
    renderAllWishes();
    await syncWishToCloud(newWish);

    wishNameInput.value = "";
    wishTextInput.value = "";
});

const copyWishesBtn = document.getElementById("copy-wishes-btn");
const downloadWishesBtn = document.getElementById("download-wishes-btn");
const exportBackupBtn = document.getElementById("export-backup-btn");
const importBackupInput = document.getElementById("import-backup-input");
const clearWishesBtn = document.getElementById("clear-wishes-btn");

function formatWishesText() {
    if (savedWishes.length === 0) return "";
    const header = "Alhamdulillah for 2026 & Happy New Year 2027 (إسماء و صابرة | حمزة و أسماء)\n\n";
    return header + savedWishes
        .map((w, idx) => `${idx + 1}. ${w.pinned ? "[Pinned] " : ""}${w.name}: ${w.text}`)
        .join("\n\n");
}

copyWishesBtn.addEventListener("click", async () => {
    const formatted = formatWishesText();
    if (!formatted) {
        alert("There are no notes to copy yet.");
        return;
    }
    try {
        await navigator.clipboard.writeText(formatted);
        alert("All notes copied to clipboard (ready to paste in WhatsApp).");
    } catch (err) {
        alert("Could not copy automatically. Try Download Notes instead.");
    }
});

downloadWishesBtn.addEventListener("click", () => {
    const formatted = formatWishesText();
    if (!formatted) {
        alert("There are no notes to download yet.");
        return;
    }
    const blob = new Blob([formatted], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "2026-2027-wishes-notes.txt";
    link.click();
    URL.revokeObjectURL(url);
});

exportBackupBtn.addEventListener("click", () => {
    const backup = {
        exportedAt: new Date().toISOString(),
        theme: localStorage.getItem(STORAGE_KEYS.theme) || "emerald",
        lang: localStorage.getItem(STORAGE_KEYS.lang) || "en",
        tributes: savedTributes,
        wishes: savedWishes,
        gallery: savedGallery.map((g) => ({ id: g.id, src: g.src || "", alt: g.alt || "" })),
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "love-square-2027-backup.json";
    link.click();
    URL.revokeObjectURL(url);
});

importBackupInput.addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
        const parsed = JSON.parse(await file.text());
        if (parsed.theme) applyTheme(parsed.theme);
        if (parsed.lang) applyLanguage(parsed.lang);
        if (parsed.tributes && typeof parsed.tributes === "object") {
            savedTributes = { ...savedTributes, ...parsed.tributes };
            if (savedTributes.tribute1) tribute1.textContent = savedTributes.tribute1;
            if (savedTributes.tribute2) tribute2.textContent = savedTributes.tribute2;
            safeSetLocalStorage(STORAGE_KEYS.tributes, savedTributes);
        }
        if (Array.isArray(parsed.wishes)) {
            savedWishes = parsed.wishes;
            saveWishes();
            renderAllWishes();
            for (const w of savedWishes) await syncWishToCloud(w);
        }
        if (Array.isArray(parsed.gallery)) {
            for (const item of parsed.gallery) {
                if (item && item.src) {
                    const id = item.id || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                    if (!savedGallery.some((g) => g.id === id)) {
                        savedGallery.push({ id, src: item.src, alt: item.alt || "2026 Memory" });
                        appendGalleryImage(item.src, item.alt || "2026 Memory", id);
                    }
                }
            }
            safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
        }
        alert("Backup restored.");
    } catch (err) {
        alert("Could not read that backup file.");
    }
    event.target.value = "";
});

clearWishesBtn.addEventListener("click", async () => {
    if (savedWishes.length === 0) {
        alert("There are no notes to clear.");
        return;
    }
    if (!confirm("Delete all saved notes across devices?")) return;
    savedWishes = [];
    saveWishes();
    renderAllWishes();
    await clearAllWishesFromCloud();
});

// 8. Background Music Widget (Play/Pause, Volume, Upload & Delete Track)
const musicToggleBtn = document.getElementById("music-toggle-btn");
const musicVolumeSlider = document.getElementById("music-volume-slider");
const bgMusicInput = document.getElementById("bg-music-input");
const deleteMusicBtn = document.getElementById("delete-music-btn");
const musicTrackTitle = document.getElementById("music-track-title");
const bgMusicAudio = document.getElementById("bg-music-audio");
let bgMusicUrl = "";

function syncMusicDeleteButtonState() {
    if (!deleteMusicBtn) return;
    const hasTrack = Boolean(bgMusicAudio && (bgMusicAudio.getAttribute("src") || bgMusicUrl));
    deleteMusicBtn.disabled = !hasTrack;
}

if (bgMusicAudio && musicVolumeSlider) {
    bgMusicAudio.volume = Number(musicVolumeSlider.value) || 0.6;
    musicVolumeSlider.addEventListener("input", () => {
        bgMusicAudio.volume = Number(musicVolumeSlider.value);
    });
}

async function loadSavedBgMusic() {
    const meta = JSON.parse(localStorage.getItem(STORAGE_KEYS.musicMeta)) || {};
    const blob = await getMediaBlob("bg-music-2027");
    if (blob && bgMusicAudio) {
        bgMusicUrl = URL.createObjectURL(blob);
        bgMusicAudio.src = bgMusicUrl;
        if (meta.trackName && musicTrackTitle) {
            musicTrackTitle.textContent = meta.trackName;
            musicTrackTitle.hidden = false;
        }
    } else if (meta.cloudUrl && bgMusicAudio) {
        bgMusicUrl = meta.cloudUrl;
        bgMusicAudio.src = meta.cloudUrl;
        if (meta.trackName && musicTrackTitle) {
            musicTrackTitle.textContent = meta.trackName;
            musicTrackTitle.hidden = false;
        }
    }
    syncMusicDeleteButtonState();
}
loadSavedBgMusic();

if (musicToggleBtn && bgMusicAudio) {
    musicToggleBtn.addEventListener("click", async () => {
        if (!bgMusicAudio.src) {
            alert("Upload a background music track first using + Track.");
            return;
        }
        if (bgMusicAudio.paused) {
            try {
                await bgMusicAudio.play();
                musicToggleBtn.textContent = "Pause Music";
            } catch (err) {
                alert("Could not play audio. Tap again or check the audio file.");
            }
        } else {
            bgMusicAudio.pause();
            musicToggleBtn.textContent = "Play Music";
        }
    });

    bgMusicAudio.addEventListener("ended", () => {
        musicToggleBtn.textContent = "Play Music";
    });
}

if (bgMusicInput && bgMusicAudio) {
    bgMusicInput.addEventListener("change", async (event) => {
        const file = event.target.files[0];
        if (!file) return;
        const trackName = file.name.replace(/\.[^.]+$/, "") || "Background Track";
        bgMusicUrl = URL.createObjectURL(file);
        bgMusicAudio.src = bgMusicUrl;
        if (musicTrackTitle) {
            musicTrackTitle.textContent = trackName;
            musicTrackTitle.hidden = false;
        }
        await saveMediaBlob("bg-music-2027", file);
        syncMusicDeleteButtonState();

        try {
            await bgMusicAudio.play();
            if (musicToggleBtn) musicToggleBtn.textContent = "Pause Music";
        } catch (err) {
            // Autoplay may be blocked until user clicks Play
        }

        const cloudUrl = await uploadFileToCloud("bg-music", file);
        localStorage.setItem(
            STORAGE_KEYS.musicMeta,
            JSON.stringify({ trackName, cloudUrl: cloudUrl || null })
        );
        if (cloudUrl) {
            await upsertCloudMediaRecord("bg-music", { url: cloudUrl, track_name: trackName });
        }
        event.target.value = "";
    });
}

if (deleteMusicBtn && bgMusicAudio) {
    deleteMusicBtn.addEventListener("click", async () => {
        if (!bgMusicAudio.getAttribute("src") && !bgMusicUrl) return;
        if (!confirm("Delete the background music track across devices?")) return;

        const meta = JSON.parse(localStorage.getItem(STORAGE_KEYS.musicMeta)) || {};
        const cloudUrlToDelete = meta.cloudUrl || (bgMusicUrl && bgMusicUrl.startsWith("http") ? bgMusicUrl : null);

        bgMusicAudio.pause();
        bgMusicAudio.removeAttribute("src");
        bgMusicAudio.load();
        bgMusicUrl = "";
        if (musicToggleBtn) musicToggleBtn.textContent = "Play Music";
        if (musicTrackTitle) {
            musicTrackTitle.textContent = "";
            musicTrackTitle.hidden = true;
        }
        localStorage.removeItem(STORAGE_KEYS.musicMeta);
        await deleteMediaBlob("bg-music-2027");
        if (cloudUrlToDelete) await deleteFileFromCloud(cloudUrlToDelete);
        await deleteCloudMediaRecord("bg-music");
        syncMusicDeleteButtonState();
    });
}

// 9. Photo Lightbox (View, Edit Caption, Download & Delete Uploaded/Gallery Photos)
const lightbox = document.getElementById("lightbox");
const lightboxImg = document.getElementById("lightbox-img");
const lightboxCaption = document.getElementById("lightbox-caption");
const lightboxClose = document.getElementById("lightbox-close");
const lightboxPrev = document.getElementById("lightbox-prev");
const lightboxNext = document.getElementById("lightbox-next");
const lightboxEditCaption = document.getElementById("lightbox-edit-caption");
const lightboxDownload = document.getElementById("lightbox-download");
const lightboxDelete = document.getElementById("lightbox-delete");

let lightboxItems = [];
let lightboxIndex = 0;

function collectLightboxItems() {
    const imgs = Array.from(document.querySelectorAll(".photo-frame img, .gallery-grid img"));
    return imgs.map((img) => ({
        el: img,
        src: img.src,
        alt: img.alt || "Photo",
        galleryId: img.dataset.galleryId || null,
        coupleUploadId: img.dataset.coupleUploadId || null,
        coupleImgId: img.dataset.coupleUploadId && img.parentElement
            ? (img.parentElement.querySelector('img[id^="img-couple-"]') || {}).id || null
            : null,
    }));
}

function updateLightboxDeleteVisibility(item) {
    if (!lightboxDelete || !item) return;
    const canDelete = Boolean(item.galleryId || item.coupleUploadId);
    lightboxDelete.hidden = !canDelete;
}

function showLightboxAt(index) {
    lightboxItems = collectLightboxItems();
    if (lightboxItems.length === 0) return;
    lightboxIndex = ((index % lightboxItems.length) + lightboxItems.length) % lightboxItems.length;
    const current = lightboxItems[lightboxIndex];
    lightboxImg.src = current.src;
    lightboxImg.alt = current.alt;
    lightboxCaption.textContent = current.alt;
    updateLightboxDeleteVisibility(current);
}

function openLightboxFromElement(imgEl) {
    lightboxItems = collectLightboxItems();
    const foundIdx = lightboxItems.findIndex((item) => item.el === imgEl);
    if (foundIdx === -1) return;
    showLightboxAt(foundIdx);
    lightbox.classList.add("open");
    lightbox.setAttribute("aria-hidden", "false");
}

function closeLightbox() {
    lightbox.classList.remove("open");
    lightbox.setAttribute("aria-hidden", "true");
}

document.addEventListener("click", (event) => {
    const targetImg = event.target.closest(".photo-frame img, .gallery-grid img");
    if (targetImg) {
        openLightboxFromElement(targetImg);
    }
});

if (lightboxClose) lightboxClose.addEventListener("click", closeLightbox);
if (lightboxPrev) lightboxPrev.addEventListener("click", () => showLightboxAt(lightboxIndex - 1));
if (lightboxNext) lightboxNext.addEventListener("click", () => showLightboxAt(lightboxIndex + 1));

if (lightbox) {
    lightbox.addEventListener("click", (event) => {
        if (event.target === lightbox) closeLightbox();
    });
}

if (lightboxEditCaption) {
    lightboxEditCaption.addEventListener("click", async () => {
        const current = lightboxItems[lightboxIndex];
        if (!current) return;
        const nextCaption = prompt("Update photo caption:", current.alt);
        if (nextCaption === null) return;
        const trimmed = nextCaption.trim() || current.alt;
        current.alt = trimmed;
        current.el.alt = trimmed;
        lightboxCaption.textContent = trimmed;

        if (current.galleryId) {
            const card = galleryGrid.querySelector(`.gallery-item[data-gallery-id="${current.galleryId}"] .gallery-item-caption`);
            if (card) card.textContent = trimmed;
            savedGallery = savedGallery.map((g) => (g.id === current.galleryId ? { ...g, alt: trimmed } : g));
            safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
            const match = savedGallery.find((g) => g.id === current.galleryId);
            if (match && match.src) {
                await upsertCloudMediaRecord(`gallery-${current.galleryId}`, { url: match.src, alt: trimmed });
            }
        }
    });
}

if (lightboxDownload) {
    lightboxDownload.addEventListener("click", () => {
        const current = lightboxItems[lightboxIndex];
        if (!current || !current.src) return;
        const link = document.createElement("a");
        link.href = current.src;
        link.download = `${(current.alt || "photo").replace(/[^a-zA-Z0-9._-]+/g, "_")}.jpg`;
        link.click();
    });
}

if (lightboxDelete) {
    lightboxDelete.addEventListener("click", async () => {
        const current = lightboxItems[lightboxIndex];
        if (!current) return;
        if (current.galleryId) {
            if (!confirm("Delete this photo from the gallery across devices?")) return;
            await deleteGalleryItemById(current.galleryId);
        } else if (current.coupleUploadId && current.coupleImgId) {
            if (!confirm("Delete this uploaded photo? (Original photo stays intact.)")) return;
            await deleteCoupleUploadedPhoto(current.coupleImgId, current.coupleUploadId);
        } else {
            return;
        }
        lightboxItems = collectLightboxItems();
        if (lightboxItems.length === 0) {
            closeLightbox();
        } else {
            showLightboxAt(lightboxIndex);
        }
    });
}

document.addEventListener("keydown", (event) => {
    if (!lightbox || !lightbox.classList.contains("open")) return;
    if (event.key === "Escape") closeLightbox();
    if (event.key === "ArrowLeft") showLightboxAt(lightboxIndex - 1);
    if (event.key === "ArrowRight") showLightboxAt(lightboxIndex + 1);
});

loadCloudWishesAndMedia();