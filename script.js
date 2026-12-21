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
// Fill in url and apiKey after creating your Supabase project, bucket, and tables.
const CLOUD_SYNC_CONFIG = {
    url: "",
    apiKey: "",
    bucket: "love-square-media",
    wishesTable: "wishes",
    mediaTable: "shared_media",
};

function isCloudSyncEnabled() {
    return Boolean(CLOUD_SYNC_CONFIG.url && CLOUD_SYNC_CONFIG.apiKey);
}

function cloudHeaders(extra = {}) {
    return {
        apikey: CLOUD_SYNC_CONFIG.apiKey,
        Authorization: `Bearer ${CLOUD_SYNC_CONFIG.apiKey}`,
        ...extra,
    };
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

async function upsertCloudMediaRecord(slot, payload) {
    if (!isCloudSyncEnabled()) return;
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
    if (!confirm("Reset saved tributes, photos, gallery, audio, music, and notes back to defaults?")) return;
    Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
    await clearAllMediaBlobs();
    window.location.reload();
});

const BILINGUAL_TEXT = {
    en: {
        heroTitle: "Alhamdulillah for 2026 & Happy New Year 2027!",
        heroSubtitleHtml: 'Thanking Allah (SWT) for enabling us to complete 2026 together with Love, Faith, and friendship. Here\'s to another blessed year for <strong>إسماء و صابرة</strong> and <strong>حمزة و أسماء</strong>.',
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
        heroSubtitleHtml: 'نحمد الله تعالى على إتمام عام ٢٠٢٦ معاً بالمحبة والإيمان والأخوة، وعام جديد مبارك لـ <strong>إسماء و صابرة</strong> و <strong>حمزة و أسماء</strong>.',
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

// 1. Persistent tribute text & uploaded couple photos (keeps original photo intact and appends new ones)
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

let savedCouplePhotos = JSON.parse(localStorage.getItem(STORAGE_KEYS.photos)) || {};

async function loadSavedCouplePhotos() {
    for (const imgId of ["img-couple-1", "img-couple-2"]) {
        const imgEl = document.getElementById(imgId);
        const defaultSrc = imgEl ? imgEl.getAttribute("src") : "";
        if (defaultSrc) {
            imgEl.src = defaultSrc;
        }
    }
}
loadSavedCouplePhotos();

async function previewImage(event, imgId) {
    const file = event.target.files[0];
    if (!file) return;

    const originalImg = document.getElementById(imgId);
    const frame = originalImg ? originalImg.parentElement : null;
    const objectUrl = URL.createObjectURL(file);

    if (frame) {
        const extraImg = document.createElement("img");
        extraImg.src = objectUrl;
        extraImg.alt = file.name.replace(/\.[^.]+$/, "") || "Uploaded Photo";
        frame.appendChild(extraImg);
    }

    await saveMediaBlob(`couple-${imgId}-${Date.now()}`, file);

    const cloudUrl = await uploadFileToCloud(`couple-${imgId}`, file);
    if (cloudUrl) {
        await upsertCloudMediaRecord(`couple-${imgId}-${Date.now()}`, { url: cloudUrl });
    }

    event.target.value = "";
}

// 2. Upload audio message, playback speed, download & reset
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
    localStorage.setItem(STORAGE_KEYS.voiceMeta, JSON.stringify({ fileName: currentAudioDownloadName }));
    await saveMediaBlob("voice-note-2027", file);
    audioPlayer.src = URL.createObjectURL(file);
    audioPlayer.playbackRate = isFastSpeed ? 1.25 : 1.0;
    audioPlayer.play();

    const cloudUrl = await uploadFileToCloud("voice-note", file);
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

// 3. Record live voice message with timer & reset button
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
    audioPlayer.pause();
    audioPlayer.removeAttribute("src");
    audioPlayer.load();
    audioUpload.value = "";
    currentAudioDownloadName = "voice-greeting-2027.webm";
    localStorage.removeItem(STORAGE_KEYS.voiceMeta);
    await deleteMediaBlob("voice-note-2027");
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
            localStorage.setItem(STORAGE_KEYS.voiceMeta, JSON.stringify({ fileName: currentAudioDownloadName }));
            await saveMediaBlob("voice-note-2027", audioBlob);
            audioPlayer.src = URL.createObjectURL(audioBlob);
            audioPlayer.playbackRate = isFastSpeed ? 1.25 : 1.0;
            stream.getTracks().forEach((track) => track.stop());
            stopRecordTimer();

            const cloudUrl = await uploadFileToCloud("voice-note", audioBlob);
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

// 4. Persistent 2026 memories gallery (existing photos remain when new photos are added)
const galleryUpload = document.getElementById("gallery-upload");
const galleryCaptionInput = document.getElementById("gallery-caption-input");
const galleryGrid = document.getElementById("gallery-grid");
const clearGalleryBtn = document.getElementById("clear-gallery-btn");

let savedGallery = JSON.parse(localStorage.getItem(STORAGE_KEYS.gallery)) || [];

function appendGalleryImage(src, altText, itemId) {
    if (!src) return;
    if (itemId && galleryGrid.querySelector(`img[data-gallery-id="${itemId}"]`)) return;
    const img = document.createElement("img");
    img.src = src;
    img.alt = altText || "2026 Memory";
    if (itemId) img.dataset.galleryId = itemId;
    galleryGrid.appendChild(img);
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
    if (!confirm("Remove all saved photos from the gallery?")) return;
    for (const item of savedGallery) {
        if (item.dbKey) await deleteMediaBlob(item.dbKey);
    }
    savedGallery = [];
    safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
    galleryGrid.innerHTML = "";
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

// 7. Personal Wishes & Notes Wall (with Pinning, Prompt Chips, localStorage, JSON backup & cloud)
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
        await fetch(`${CLOUD_SYNC_CONFIG.url}/rest/v1/${CLOUD_SYNC_CONFIG.wishesTable}`, {
            method: "POST",
            headers: cloudHeaders({
                "Content-Type": "application/json",
                Prefer: "return=minimal",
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

async function loadCloudWishesAndMedia() {
    if (!isCloudSyncEnabled()) return;
    try {
        const res = await fetch(
            `${CLOUD_SYNC_CONFIG.url}/rest/v1/${CLOUD_SYNC_CONFIG.wishesTable}?select=*&order=id.desc`,
            { headers: cloudHeaders() }
        );
        if (res.ok) {
            const remoteWishes = await res.json();
            if (Array.isArray(remoteWishes) && remoteWishes.length > 0) {
                const mergedMap = new Map();
                [...savedWishes, ...remoteWishes].forEach((w) => mergedMap.set(w.id, w));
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
            if (!hasLocal) {
                bgMusicUrl = rec.url;
                bgMusicAudio.src = rec.url;
                bgMusicAudio.load();
                if (rec.track_name) {
                    musicTrackTitle.textContent = rec.track_name;
                    musicTrackTitle.hidden = false;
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
        }
    }

    if (galleryChanged) {
        safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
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
        pinBtn.addEventListener("click", () => {
            savedWishes = savedWishes.map((item) =>
                item.id === wish.id ? { ...item, pinned: !item.pinned } : item
            );
            saveWishes();
            renderAllWishes();
        });

        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = "delete-wish-btn";
        deleteBtn.textContent = "Delete";
        deleteBtn.addEventListener("click", () => {
            savedWishes = savedWishes.filter((item) => item.id !== wish.id);
            saveWishes();
            renderAllWishes();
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
        couplePhotos: savedCouplePhotos,
        gallery: savedGallery,
        wishes: savedWishes,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "alhamdulillah-2026-2027-backup.json";
    link.click();
    URL.revokeObjectURL(url);
});

importBackupInput.addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
        const raw = await file.text();
        const data = JSON.parse(raw);

        if (data.theme) applyTheme(data.theme);
        if (data.lang) applyLanguage(data.lang);

        if (data.tributes && typeof data.tributes === "object") {
            savedTributes = data.tributes;
            if (savedTributes.tribute1) tribute1.textContent = savedTributes.tribute1;
            if (savedTributes.tribute2) tribute2.textContent = savedTributes.tribute2;
            safeSetLocalStorage(STORAGE_KEYS.tributes, savedTributes);
        }

        if (data.couplePhotos && typeof data.couplePhotos === "object") {
            savedCouplePhotos = data.couplePhotos;
            for (const imgId of ["img-couple-1", "img-couple-2"]) {
                if (savedCouplePhotos[imgId]) {
                    document.getElementById(imgId).src = savedCouplePhotos[imgId];
                }
            }
            safeSetLocalStorage(STORAGE_KEYS.photos, savedCouplePhotos);
        }

        if (Array.isArray(data.gallery)) {
            savedGallery = data.gallery;
            galleryGrid.innerHTML = "";
            await loadSavedGallery();
            safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
        }

        if (Array.isArray(data.wishes)) {
            savedWishes = data.wishes;
            renderAllWishes();
            saveWishes();
        }

        alert("Backup restored successfully.");
    } catch (err) {
        alert("Could not import backup. Make sure you selected a valid .json backup file.");
    }
    importBackupInput.value = "";
});

clearWishesBtn.addEventListener("click", () => {
    if (savedWishes.length === 0) {
        alert("The wishes wall is already empty.");
        return;
    }
    if (!confirm("Delete all saved notes from this browser?")) return;
    savedWishes = [];
    saveWishes();
    renderAllWishes();
});

// 8. Photo Click Lightbox (with Caption, Inline Caption Edit, Prev/Next, Swipe, Hint & Save Image)
const lightbox = document.getElementById("lightbox");
const lightboxImg = document.getElementById("lightbox-img");
const lightboxCaption = document.getElementById("lightbox-caption");
const lightboxClose = document.getElementById("lightbox-close");
const lightboxPrev = document.getElementById("lightbox-prev");
const lightboxNext = document.getElementById("lightbox-next");
const lightboxDownload = document.getElementById("lightbox-download");
const lightboxEditCaption = document.getElementById("lightbox-edit-caption");

let lightboxPhotos = [];
let currentLightboxIndex = -1;
let touchStartX = null;

function getAllLightboxPhotos() {
    return Array.from(document.querySelectorAll(".photo-frame img, .gallery-grid img"));
}

function updateLightboxCaptionDisplay() {
    if (currentLightboxIndex < 0 || !lightboxPhotos[currentLightboxIndex]) return;
    const targetImg = lightboxPhotos[currentLightboxIndex];
    const captionText = targetImg.alt || "2026 & 2027 Memory";
    lightboxImg.alt = captionText;
    lightboxCaption.textContent = `${captionText} (${currentLightboxIndex + 1} / ${lightboxPhotos.length})`;
}

function showLightboxAt(index) {
    if (lightboxPhotos.length === 0) return;
    currentLightboxIndex = (index + lightboxPhotos.length) % lightboxPhotos.length;
    const targetImg = lightboxPhotos[currentLightboxIndex];

    lightboxImg.src = targetImg.src;
    updateLightboxCaptionDisplay();
    lightbox.classList.add("open");
    lightbox.setAttribute("aria-hidden", "false");
}

function openLightboxFromImg(clickedImg) {
    if (!clickedImg || !clickedImg.src) return;
    lightboxPhotos = getAllLightboxPhotos();
    const foundIndex = lightboxPhotos.indexOf(clickedImg);
    showLightboxAt(foundIndex >= 0 ? foundIndex : 0);
}

function closeLightbox() {
    lightbox.classList.remove("open");
    lightbox.setAttribute("aria-hidden", "true");
    lightboxImg.src = "";
    lightboxCaption.textContent = "";
    currentLightboxIndex = -1;
}

lightboxEditCaption.addEventListener("click", (event) => {
    event.stopPropagation();
    if (currentLightboxIndex < 0 || !lightboxPhotos[currentLightboxIndex]) return;
    const targetImg = lightboxPhotos[currentLightboxIndex];
    const updated = prompt("Enter a new caption for this photo:", targetImg.alt || "");
    if (updated === null) return;
    const trimmed = updated.trim() || "2026 & 2027 Memory";
    targetImg.alt = trimmed;

    const galleryId = targetImg.dataset.galleryId;
    if (galleryId) {
        savedGallery = savedGallery.map((item) =>
            item.id === galleryId ? { ...item, alt: trimmed } : item
        );
        safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
    }
    updateLightboxCaptionDisplay();
});

lightboxDownload.addEventListener("click", (event) => {
    event.stopPropagation();
    if (!lightboxImg.src) return;
    const link = document.createElement("a");
    link.href = lightboxImg.src;
    const cleanName = (lightboxImg.alt || "memory-photo").replace(/[^a-zA-Z0-9-_]+/g, "-").toLowerCase();
    link.download = `${cleanName}.jpg`;
    link.click();
});

document.addEventListener("click", (event) => {
    const clickedImg = event.target.closest(".photo-frame img, .gallery-grid img");
    if (clickedImg) {
        openLightboxFromImg(clickedImg);
        return;
    }

    if (event.target === lightbox || event.target === lightboxClose) {
        closeLightbox();
    }
});

lightboxPrev.addEventListener("click", (event) => {
    event.stopPropagation();
    showLightboxAt(currentLightboxIndex - 1);
});

lightboxNext.addEventListener("click", (event) => {
    event.stopPropagation();
    showLightboxAt(currentLightboxIndex + 1);
});

lightbox.addEventListener("touchstart", (event) => {
    if (!lightbox.classList.contains("open") || event.touches.length !== 1) return;
    touchStartX = event.touches[0].clientX;
}, { passive: true });

lightbox.addEventListener("touchend", (event) => {
    if (!lightbox.classList.contains("open") || touchStartX === null) return;
    const touchEndX = event.changedTouches[0].clientX;
    const deltaX = touchEndX - touchStartX;
    touchStartX = null;

    if (Math.abs(deltaX) > 45) {
        if (deltaX > 0) {
            showLightboxAt(currentLightboxIndex - 1);
        } else {
            showLightboxAt(currentLightboxIndex + 1);
        }
    }
}, { passive: true });

document.addEventListener("keydown", (event) => {
    if (!lightbox.classList.contains("open")) return;
    if (event.key === "Escape") closeLightbox();
    if (event.key === "ArrowLeft") showLightboxAt(currentLightboxIndex - 1);
    if (event.key === "ArrowRight") showLightboxAt(currentLightboxIndex + 1);
});

// 9. Persistent Background Music Toggle (with IndexedDB, Track Title, Volume Control & cloud)
const musicToggleBtn = document.getElementById("music-toggle-btn");
const bgMusicInput = document.getElementById("bg-music-input");
const bgMusicAudio = document.getElementById("bg-music-audio");
const musicTrackTitle = document.getElementById("music-track-title");
const musicVolumeSlider = document.getElementById("music-volume-slider");

let bgMusicUrl = null;
bgMusicAudio.volume = parseFloat(musicVolumeSlider.value);

async function loadSavedBgMusic() {
    const blob = await getMediaBlob("bg-music-2027");
    const meta = JSON.parse(localStorage.getItem(STORAGE_KEYS.musicMeta)) || {};
    if (blob) {
        bgMusicUrl = URL.createObjectURL(blob);
        bgMusicAudio.src = bgMusicUrl;
        if (meta.trackName) {
            musicTrackTitle.textContent = meta.trackName;
            musicTrackTitle.hidden = false;
        }
    }
}
loadSavedBgMusic();

musicVolumeSlider.addEventListener("input", () => {
    bgMusicAudio.volume = parseFloat(musicVolumeSlider.value);
});

bgMusicInput.addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    if (bgMusicUrl && bgMusicUrl.startsWith("blob:")) {
        URL.revokeObjectURL(bgMusicUrl);
    }
    const trackName = file.name.replace(/\.[^.]+$/, "");
    localStorage.setItem(STORAGE_KEYS.musicMeta, JSON.stringify({ trackName }));
    await saveMediaBlob("bg-music-2027", file);

    bgMusicUrl = URL.createObjectURL(file);
    bgMusicAudio.src = bgMusicUrl;

    musicTrackTitle.textContent = trackName;
    musicTrackTitle.hidden = false;

    bgMusicAudio.play().then(() => {
        musicToggleBtn.textContent = "Pause Music";
    }).catch(() => {
        musicToggleBtn.textContent = "Play Music";
    });

    const cloudUrl = await uploadFileToCloud("bg-music", file);
    if (cloudUrl) {
        await upsertCloudMediaRecord("bg-music", { url: cloudUrl, track_name: trackName });
    }
});

musicToggleBtn.addEventListener("click", () => {
    if (!bgMusicAudio.src) {
        bgMusicInput.click();
        return;
    }

    if (bgMusicAudio.paused) {
        bgMusicAudio.play();
        musicToggleBtn.textContent = "Pause Music";
    } else {
        bgMusicAudio.pause();
        musicToggleBtn.textContent = "Play Music";
    }
});

loadCloudWishesAndMedia();