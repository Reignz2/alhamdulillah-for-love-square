const STORAGE_KEYS = {
    wishes: "love-square-wishes-2027",
    tributes: "love-square-tributes-2027",
    photos: "love-square-photos-2027",
    gallery: "love-square-gallery-2027",
    theme: "love-square-theme-2027",
    lang: "love-square-lang-2027",
    songs: "love-square-songs-2027",
    voiceNotes: "love-square-voice-notes-2027",
};

const CLOUD_STATE_DOC_ID = "main";
const CLOUD_STATE_COLLECTION = "loveSquareState";
const CLOUD_WISHES_COLLECTION = "loveSquareWishes";
let lastCloudUploadError = "";

function getCloud() {
    return window.LoveSquareCloud || null;
}

function isCloudSyncEnabled() {
    const cloud = getCloud();
    return Boolean(cloud && cloud.db && cloud.firestore);
}

async function uploadFileToCloud(slotOrPath, fileOrBlob, resourceType = "auto", fileName = "") {
    lastCloudUploadError = "";
    const cloud = getCloud();
    if (!cloud || typeof cloud.uploadToCloudinary !== "function" || !fileOrBlob) {
        lastCloudUploadError = "Cloud uploader is not ready yet.";
        return null;
    }
    const safeFileName = fileName || (fileOrBlob && fileOrBlob.name) || "";
    try {
        return await cloud.uploadToCloudinary(fileOrBlob, resourceType, safeFileName);
    } catch (err) {
        if (resourceType !== "auto") {
            try {
                return await cloud.uploadToCloudinary(fileOrBlob, "auto", safeFileName);
            } catch (retryErr) {
                lastCloudUploadError = retryErr?.message || "Cloud upload failed.";
                console.warn("Cloudinary upload fallback to local/IndexedDB:", retryErr);
                return null;
            }
        }
        lastCloudUploadError = err?.message || "Cloud upload failed.";
        console.warn("Cloudinary upload fallback to local/IndexedDB:", err);
        return null;
    }
}

async function syncCloudPatch(patch) {
    if (!isCloudSyncEnabled() || !patch || typeof patch !== "object") return false;
    const cloud = getCloud();
    try {
        const stateRef = cloud.firestore.doc(cloud.db, CLOUD_STATE_COLLECTION, CLOUD_STATE_DOC_ID);
        await cloud.firestore.setDoc(
            stateRef,
            { ...patch, updatedAt: Date.now() },
            { merge: true }
        );
        return true;
    } catch (err) {
        console.warn("Firestore sync error:", err);
        return false;
    }
}

async function syncCloudSharedState() {
    const payload = {
        theme: localStorage.getItem(STORAGE_KEYS.theme) || "emerald",
        lang: localStorage.getItem(STORAGE_KEYS.lang) || "en",
        tributes: savedTributes,
        couplePhotos: savedCouplePhotos,
        gallery: savedGallery.map((g) => ({
            id: g.id,
            src: g.src || "",
            alt: g.alt || "2026 Memory",
        })),
        voiceNotes: savedVoiceNotes.filter((v) => v.url).map((v) => ({
            id: v.id,
            speaker: v.speaker || "H.A.S.I Member",
            fileName: v.fileName || "voice-greeting-2027.mp3",
            url: v.url,
            createdAt: v.createdAt || Date.now(),
        })),
        songs: savedSongs.filter((s) => s.url).map((s) => ({
            id: s.id,
            uploader: s.uploader || "H.A.S.I Member",
            title: s.title || "Shared Song",
            fileName: s.fileName || "song.mp3",
            url: s.url,
            createdAt: s.createdAt || Date.now(),
        })),
    };
    await syncCloudPatch(payload);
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

function pauseContainerAudios(containerEl, exceptEl = null) {
    if (!containerEl) return;
    containerEl.querySelectorAll("audio").forEach((el) => {
        if (el !== exceptEl && !el.paused) el.pause();
    });
}

// 0. Theme Presets, Reset Defaults & Arabic/English Bilingual Toggle
const themeButtons = document.querySelectorAll(".theme-btn");
const langToggleBtn = document.getElementById("lang-toggle-btn");
const resetDefaultsBtn = document.getElementById("reset-defaults-btn");
const milestoneBanner = document.getElementById("milestone-banner");
const countdownHeading = document.getElementById("countdown-heading");
let lastTargetYear = null;

function toArabicDigits(num) {
    return String(num).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
}

function setTextIfExists(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
}

function updateCountdown() {
    const now = new Date();
    const currentYear = now.getFullYear();
    const targetYear = currentYear + 1;
    const target = new Date(targetYear, 0, 1, 0, 0, 0);
    const diffMs = Math.max(0, target - now);

    const totalSeconds = Math.floor(diffMs / 1000);
    const totalDays = Math.floor(totalSeconds / 86400);
    const months = Math.floor(totalDays / 30);
    const remDays = totalDays % 30;
    const weeks = Math.floor(remDays / 7);
    const days = remDays % 7;

    const lang = localStorage.getItem(STORAGE_KEYS.lang) || "en";
    if (countdownHeading) {
        countdownHeading.textContent =
            lang === "ar"
                ? `العد التنازلي لعام ${toArabicDigits(targetYear)}`
                : `Countdown to ${targetYear}`;
    }

    setTextIfExists("cd-months", lang === "ar" ? toArabicDigits(months) : months);
    setTextIfExists("cd-weeks", lang === "ar" ? toArabicDigits(weeks) : weeks);
    setTextIfExists("cd-days", lang === "ar" ? toArabicDigits(days) : days);

    const hoursStr = String(Math.floor((totalSeconds % 86400) / 3600)).padStart(2, "0");
    const minsStr = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, "0");
    const secsStr = String(totalSeconds % 60).padStart(2, "0");

    setTextIfExists("cd-hours", lang === "ar" ? toArabicDigits(hoursStr) : hoursStr);
    setTextIfExists("cd-minutes", lang === "ar" ? toArabicDigits(minsStr) : minsStr);
    setTextIfExists("cd-seconds", lang === "ar" ? toArabicDigits(secsStr) : secsStr);

    if (lastTargetYear !== null && targetYear !== lastTargetYear) {
        if (milestoneBanner) {
            milestoneBanner.hidden = false;
            milestoneBanner.textContent =
                lang === "ar"
                    ? `الحمد لله — أهلاً بعام ${toArabicDigits(currentYear)}! بارك الله في H.A.S.I LEGACY.`
                    : `Alhamdulillah—Welcome to ${currentYear}! May Allah bless H.A.S.I LEGACY (Hamza, Asma, Swabrah, Isma Legacy) with peace, joy, and barakah. Ameen.`;
        }
        if (typeof spawnConfettiBurst === "function") spawnConfettiBurst();
    }
    lastTargetYear = targetYear;
}

function applyTheme(themeName, syncCloud = false) {
    const validTheme = ["emerald", "midnight", "sand"].includes(themeName) ? themeName : "emerald";
    document.body.setAttribute("data-theme", validTheme);
    themeButtons.forEach((btn) => {
        btn.classList.toggle("active", btn.getAttribute("data-theme") === validTheme);
    });
    localStorage.setItem(STORAGE_KEYS.theme, validTheme);
    if (syncCloud) syncCloudPatch({ theme: validTheme });
}

themeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
        applyTheme(btn.getAttribute("data-theme"), true);
    });
});

resetDefaultsBtn?.addEventListener("click", async () => {
    if (!confirm("Reset saved tributes, uploaded couple photos, gallery, audios, songs, and notes back to defaults?")) return;
    Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
    await clearAllMediaBlobs();
    if (isCloudSyncEnabled()) {
        const cloud = getCloud();
        try {
            await cloud.firestore.setDoc(
                cloud.firestore.doc(cloud.db, CLOUD_STATE_COLLECTION, CLOUD_STATE_DOC_ID),
                {
                    theme: "emerald",
                    lang: "en",
                    tributes: {},
                    couplePhotos: { "img-couple-1": [], "img-couple-2": [] },
                    gallery: [],
                    voiceNotes: [],
                    songs: [],
                    updatedAt: Date.now(),
                }
            );
        } catch (err) {}
    }
    window.location.reload();
});

const BILINGUAL_TEXT = {
    en: {
        heroTitle: "Alhamdulillah for 2026 & New Year Blessings!",
        heroSubtitleHtml: "Thanking Allah (SWT) for enabling us to complete 2026 together with Love, Faith, and friendship. Here's to another blessed year for <strong>H.A.S.I LEGACY</strong> (Hamza, Asma, Swabrah, Isma Legacy) — <strong>إسماء و صابرة</strong> and <strong>حمزة و أسماء</strong>.",
        audioHeading: "Special Audio Messages",
        audioDesc: "Include your name, then upload or record a voice note.",
        galleryHeading: "Our 2026 Memories",
        wishesHeading: "2026 Gratitude & New Year Wishes Wall",
        wishesDesc: "Leave a short reflection on what you are grateful to Allah for in 2026 or a wish for the New Year.",
        duaHeading: "Closing Du'a",
        duaText: "O Allah, thank you for carrying us through 2026. Grant H.A.S.I LEGACY — Hamza, Asma, Swabrah, and Isma — steadfast Faith, Good Health, Strong Brotherhood and Sisterhood, and success in this life and the Hereafter. Ameen.",
    },
    ar: {
        heroTitle: "الحمد لله على عام ٢٠٢٦ وكل عام وأنتم بخير",
        heroSubtitleHtml: "نحمد الله تعالى على إتمام عام ٢٠٢٦ معاً بالمحبة والإيمان والأخوة، وعام جديد مبارك لـ <strong>H.A.S.I LEGACY</strong> — <strong>إسماء و صابرة</strong> و <strong>حمزة و أسماء</strong>.",
        audioHeading: "رسائل صوتية خاصة",
        audioDesc: "اكتب اسمك ثم ارفع أو سجّل رسالة صوتية.",
        galleryHeading: "ذكرياتنا في ٢٠٢٦",
        wishesHeading: "حائط الشكر على ٢٠٢٦ وأمنيات العام الجديد",
        wishesDesc: "شارك كلمة امتنان لله على ما منّ به في ٢٠٢٦ أو دعاءً للعام الجديد.",
        duaHeading: "الدعاء الختامي",
        duaText: "اللهم لك الحمد على ما يسّرت لنا في عام ٢٠٢٦، وبارك لـ H.A.S.I LEGACY — حمزة، أسماء، صابرة، وإسماء — وارزقهم الثبات والعافية والأخوة الصادقة وخيري الدنيا والآخرة. آمين.",
    },
};

function applyLanguage(lang, syncCloud = false) {
    const mode = lang === "ar" ? "ar" : "en";
    const t = BILINGUAL_TEXT[mode];

    document.documentElement.lang = mode;
    document.documentElement.dir = mode === "ar" ? "rtl" : "ltr";

    const setElText = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };
    const setElHtml = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = val;
    };

    setElText("hero-title", t.heroTitle);
    setElHtml("hero-subtitle", t.heroSubtitleHtml);
    setElText("audio-heading", t.audioHeading);
    setElText("audio-desc", t.audioDesc);
    setElText("gallery-heading", t.galleryHeading);
    setElText("wishes-heading", t.wishesHeading);
    setElText("wishes-desc", t.wishesDesc);
    setElText("dua-heading", t.duaHeading);
    setElText("dua-text", t.duaText);

    document.querySelectorAll(".countdown-label").forEach((label) => {
        const val = label.getAttribute(mode === "ar" ? "data-ar" : "data-en");
        if (val) label.textContent = val;
    });

    if (langToggleBtn) {
        langToggleBtn.textContent = mode === "ar" ? "English / عربي" : "عربي / English";
    }
    localStorage.setItem(STORAGE_KEYS.lang, mode);
    updateCountdown();
    if (syncCloud) syncCloudPatch({ lang: mode });
}

langToggleBtn?.addEventListener("click", () => {
    const current = localStorage.getItem(STORAGE_KEYS.lang) || "en";
    applyLanguage(current === "en" ? "ar" : "en", true);
});

applyTheme(localStorage.getItem(STORAGE_KEYS.theme) || "emerald");
applyLanguage(localStorage.getItem(STORAGE_KEYS.lang) || "en");

// 1. Persistent tribute text & uploaded couple photos
const tribute1 = document.getElementById("tribute-1");
const tribute2 = document.getElementById("tribute-2");

let savedTributes = JSON.parse(localStorage.getItem(STORAGE_KEYS.tributes)) || {};
if (savedTributes.tribute1 && tribute1) tribute1.textContent = savedTributes.tribute1;
if (savedTributes.tribute2 && tribute2) tribute2.textContent = savedTributes.tribute2;

[
    { el: tribute1, key: "tribute1" },
    { el: tribute2, key: "tribute2" },
].forEach(({ el, key }) => {
    if (!el) return;
    el.addEventListener("input", () => {
        savedTributes[key] = el.textContent.trim();
        safeSetLocalStorage(STORAGE_KEYS.tributes, savedTributes);
    });
    el.addEventListener("blur", () => {
        savedTributes[key] = el.textContent.trim();
        safeSetLocalStorage(STORAGE_KEYS.tributes, savedTributes);
        syncCloudPatch({ tributes: savedTributes });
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
    syncCoupleDeleteButtonState(imgId);
    await syncCloudPatch({ couplePhotos: savedCouplePhotos });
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
        if (defaultSrc && imgEl.src !== defaultSrc) imgEl.src = defaultSrc;
        const entries = Array.isArray(savedCouplePhotos[imgId]) ? savedCouplePhotos[imgId] : [];
        for (const entry of entries) {
            if (entry.dbKey) {
                const blob = await getMediaBlob(entry.dbKey);
                if (blob) {
                    appendCoupleExtraPhoto(imgId, { ...entry, src: URL.createObjectURL(blob) });
                    continue;
                }
            }
            if (entry.src) appendCoupleExtraPhoto(imgId, entry);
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

    await saveMediaBlob(dbKey, file);
    const cloudUrl = await uploadFileToCloud(`couple-${imgId}`, file, "image", file.name);
    const displaySrc = cloudUrl || URL.createObjectURL(file);

    const entry = {
        id: uploadId,
        dbKey,
        src: cloudUrl || null,
        alt: file.name.replace(/\.[^.]+$/, "") || "Uploaded Photo",
    };

    if (!Array.isArray(savedCouplePhotos[imgId])) savedCouplePhotos[imgId] = [];
    savedCouplePhotos[imgId].push(entry);
    safeSetLocalStorage(STORAGE_KEYS.photos, savedCouplePhotos);

    appendCoupleExtraPhoto(imgId, { ...entry, src: displaySrc });
    if (cloudUrl) await syncCloudPatch({ couplePhotos: savedCouplePhotos });
    event.target.value = "";
}
window.previewImage = previewImage;

// 2 & 3. Unlimited Voice Notes Wall (append-only across devices)
const audioUpload = document.getElementById("audio-upload");
const audioPlayer = document.getElementById("audio-player");
const downloadAudioBtn = document.getElementById("download-audio-btn");
const speedToggleBtn = document.getElementById("speed-toggle-btn");
const resetAudioBtn = document.getElementById("reset-audio-btn");
const audioDescEl = document.getElementById("audio-desc");
const voiceSpeakerInput = document.getElementById("voice-speaker-input");
const voiceNotesList = document.getElementById("voice-notes-list");
const recordBtn = document.getElementById("record-btn");
const recordTimerEl = document.getElementById("record-timer");

let savedVoiceNotes = JSON.parse(localStorage.getItem(STORAGE_KEYS.voiceNotes)) || [];
let currentAudioDownloadName = "voice-greeting.mp3";
let isFastSpeed = false;
let mediaRecorder;
let audioChunks = [];
let recordSeconds = 0;
let recordInterval = null;

function setAudioStatus(message) {
    if (!audioDescEl) return;
    if (message) {
        audioDescEl.textContent = message;
    } else {
        const mode = localStorage.getItem(STORAGE_KEYS.lang) === "ar" ? "ar" : "en";
        audioDescEl.textContent = BILINGUAL_TEXT[mode].audioDesc;
    }
}

function saveVoiceNotesLocal() {
    safeSetLocalStorage(
        STORAGE_KEYS.voiceNotes,
        savedVoiceNotes.map((v) => ({
            id: v.id,
            dbKey: v.dbKey || null,
            speaker: v.speaker || "H.A.S.I Member",
            fileName: v.fileName || "voice-greeting.mp3",
            url: v.url || "",
            createdAt: v.createdAt || Date.now(),
        }))
    );
}

function voiceNotesCloudPayload() {
    return savedVoiceNotes.filter((v) => v.url).map((v) => ({
        id: v.id,
        speaker: v.speaker,
        fileName: v.fileName,
        url: v.url,
        createdAt: v.createdAt,
    }));
}

async function renderVoiceNotes() {
    if (!voiceNotesList) return;
    voiceNotesList.innerHTML = "";

    for (const item of savedVoiceNotes) {
        let src = item.url || "";
        if (!src && item.dbKey) {
            const blob = await getMediaBlob(item.dbKey);
            if (blob) src = URL.createObjectURL(blob);
        }
        if (!src) continue;

        const card = document.createElement("div");
        card.className = "voice-note-card";

        const header = document.createElement("div");
        header.className = "voice-note-header";

        const author = document.createElement("strong");
        author.className = "voice-note-author";
        author.textContent = item.speaker || "H.A.S.I Member";

        const badge = document.createElement("span");
        badge.className = "voice-note-music";
        badge.textContent = "Voice Note";

        header.appendChild(author);
        header.appendChild(badge);

        const player = document.createElement("audio");
        player.controls = true;
        player.preload = "metadata";
        player.src = src;
        player.playbackRate = isFastSpeed ? 1.25 : 1.0;
        player.addEventListener("play", () => {
            pauseContainerAudios(voiceNotesList, player);
            pauseContainerAudios(songsListEl);
            if (audioPlayer && !audioPlayer.paused) audioPlayer.pause();
        });

        const actions = document.createElement("div");
        actions.className = "voice-note-actions";

        const dlBtn = document.createElement("button");
        dlBtn.type = "button";
        dlBtn.className = "btn-outline";
        dlBtn.textContent = "Download";
        dlBtn.addEventListener("click", () => {
            const a = document.createElement("a");
            a.href = src;
            a.download = item.fileName || `${item.speaker || "voice-note"}.mp3`;
            a.target = "_blank";
            a.click();
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn-outline btn-danger-outline";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", async () => {
            if (!confirm(`Delete voice note from ${item.speaker || "this member"}?`)) return;
            savedVoiceNotes = savedVoiceNotes.filter((v) => v.id !== item.id);
            saveVoiceNotesLocal();
            if (item.dbKey) await deleteMediaBlob(item.dbKey);
            await syncCloudPatch({ voiceNotes: voiceNotesCloudPayload() });
            await renderVoiceNotes();
        });

        actions.appendChild(dlBtn);
        actions.appendChild(delBtn);

        card.appendChild(header);
        card.appendChild(player);
        card.appendChild(actions);
        voiceNotesList.appendChild(card);
    }
}

audioPlayer?.addEventListener("play", () => {
    pauseContainerAudios(voiceNotesList);
    pauseContainerAudios(songsListEl);
});

speedToggleBtn?.addEventListener("click", () => {
    isFastSpeed = !isFastSpeed;
    if (audioPlayer) audioPlayer.playbackRate = isFastSpeed ? 1.25 : 1.0;
    voiceNotesList?.querySelectorAll("audio").forEach((el) => {
        el.playbackRate = isFastSpeed ? 1.25 : 1.0;
    });
    speedToggleBtn.textContent = isFastSpeed ? "Speed: 1.25x" : "Speed: 1x";
});

async function addVoiceNoteEntry(fileOrBlob, fileName, speaker) {
    const id = `vn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const dbKey = `voice-${id}`;
    const cleanSpeaker = (speaker || "").trim() || "H.A.S.I Member";

    await saveMediaBlob(dbKey, fileOrBlob);
    const localUrl = URL.createObjectURL(fileOrBlob);
    if (audioPlayer) {
        audioPlayer.src = localUrl;
        audioPlayer.playbackRate = isFastSpeed ? 1.25 : 1.0;
    }
    currentAudioDownloadName = fileName;

    setAudioStatus(`Uploading ${cleanSpeaker}'s voice note for all phones...`);
    const cloudUrl = await uploadFileToCloud(`voice-${id}`, fileOrBlob, "auto", fileName);
    const finalName = cloudUrl && /\.mp3$/i.test(cloudUrl)
        ? fileName.replace(/\.(webm|ogg)$/i, ".mp3")
        : fileName;

    const entry = {
        id,
        dbKey,
        speaker: cleanSpeaker,
        fileName: finalName,
        url: cloudUrl || "",
        createdAt: Date.now(),
    };

    savedVoiceNotes.unshift(entry);
    saveVoiceNotesLocal();
    await renderVoiceNotes();

    if (cloudUrl) {
        const synced = await syncCloudPatch({ voiceNotes: voiceNotesCloudPayload() });
        setAudioStatus(synced ? "Voice note saved & synced for everyone!" : "Uploaded, but cloud sync failed.");
        setTimeout(() => setAudioStatus(""), 3500);
    } else {
        setAudioStatus("");
        alert(`Saved on this phone, but failed to sync: ${lastCloudUploadError || "Check connection or file size."}`);
    }
}

audioUpload?.addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    await addVoiceNoteEntry(file, file.name || "voice-note.mp3", voiceSpeakerInput?.value || "");
    event.target.value = "";
});

downloadAudioBtn?.addEventListener("click", () => {
    const latest = savedVoiceNotes[0];
    const src = audioPlayer?.src || latest?.url;
    if (!src) return alert("Record or upload a voice note first before downloading.");
    const link = document.createElement("a");
    link.href = src;
    link.download = latest?.fileName || currentAudioDownloadName;
    link.target = "_blank";
    link.click();
});

function getSupportedAudioMimeType() {
    if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return "";
    const candidates = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
    return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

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

resetAudioBtn?.addEventListener("click", async () => {
    if (savedVoiceNotes.length === 0) return;
    if (!confirm("Delete ALL saved voice notes across devices?")) return;
    if (mediaRecorder && mediaRecorder.state === "recording") mediaRecorder.stop();
    stopRecordTimer();
    recordSeconds = 0;
    if (recordTimerEl) recordTimerEl.textContent = "00:00";
    if (recordBtn) recordBtn.textContent = "Start Recording";

    for (const v of savedVoiceNotes) {
        if (v.dbKey) await deleteMediaBlob(v.dbKey);
    }
    savedVoiceNotes = [];
    saveVoiceNotesLocal();
    if (audioPlayer) {
        audioPlayer.pause();
        audioPlayer.removeAttribute("src");
        audioPlayer.load();
    }
    await renderVoiceNotes();
    await syncCloudPatch({ voiceNotes: [] });
});

recordBtn?.addEventListener("click", async () => {
    if (mediaRecorder && mediaRecorder.state === "recording") {
        mediaRecorder.stop();
        stopRecordTimer();
        recordBtn.textContent = "Start Recording";
        return;
    }
    try {
        pauseContainerAudios(songsListEl);
        pauseContainerAudios(voiceNotesList);
        if (audioPlayer && !audioPlayer.paused) audioPlayer.pause();

        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const preferredMime = getSupportedAudioMimeType();
        mediaRecorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
        audioChunks = [];

        mediaRecorder.ondataavailable = (e) => {
            if (e.data && e.data.size > 0) audioChunks.push(e.data);
        };
        mediaRecorder.onstop = async () => {
            stream.getTracks().forEach((track) => track.stop());
            stopRecordTimer();
            if (audioChunks.length === 0) return;

            const rawType = mediaRecorder.mimeType || (audioChunks[0] && audioChunks[0].type) || "audio/webm";
            const cleanType = rawType.split(";")[0];
            const ext = cleanType.includes("mp4") || cleanType.includes("m4a") ? "m4a" : cleanType.includes("ogg") ? "ogg" : "webm";

            const speaker = voiceSpeakerInput?.value || "";
            const safeSlug = (speaker || "hasi").toLowerCase().replace(/[^a-z0-9]+/g, "-");
            const fileName = `voice-${safeSlug}-${Date.now()}.${ext}`;
            const audioBlob = new Blob(audioChunks, { type: cleanType });
            const audioFile = new File([audioBlob], fileName, { type: cleanType });

            await addVoiceNoteEntry(audioFile, fileName, speaker);
        };

        mediaRecorder.start();
        recordSeconds = 0;
        if (recordTimerEl) recordTimerEl.textContent = "00:00";
        recordBtn.textContent = "Stop Recording";
        recordInterval = setInterval(() => {
            recordSeconds += 1;
            if (recordTimerEl) recordTimerEl.textContent = formatTimer(recordSeconds);
        }, 1000);
    } catch (err) {
        stopRecordTimer();
        recordBtn.textContent = "Start Recording";
        alert("Microphone access is required to record an audio message.");
    }
});

renderVoiceNotes();

// 3b. Shared Songs Library (append-only across devices)
const songUploaderInput = document.getElementById("song-uploader-input");
const songUploadInput = document.getElementById("song-upload-input");
const songsListEl = document.getElementById("songs-list");

let savedSongs = JSON.parse(localStorage.getItem(STORAGE_KEYS.songs)) || [];

function saveSongsLocal() {
    safeSetLocalStorage(
        STORAGE_KEYS.songs,
        savedSongs.map((s) => ({
            id: s.id,
            dbKey: s.dbKey || null,
            uploader: s.uploader || "H.A.S.I Member",
            title: s.title || "Shared Song",
            fileName: s.fileName || "song.mp3",
            url: s.url || "",
            createdAt: s.createdAt || Date.now(),
        }))
    );
}

function songsCloudPayload() {
    return savedSongs.filter((s) => s.url).map((s) => ({
        id: s.id,
        uploader: s.uploader,
        title: s.title,
        fileName: s.fileName,
        url: s.url,
        createdAt: s.createdAt,
    }));
}

async function renderSongsList() {
    if (!songsListEl) return;
    songsListEl.innerHTML = "";

    for (const song of savedSongs) {
        let src = song.url || "";
        if (!src && song.dbKey) {
            const blob = await getMediaBlob(song.dbKey);
            if (blob) src = URL.createObjectURL(blob);
        }
        if (!src) continue;

        const row = document.createElement("div");
        row.className = "voice-note-card";

        const meta = document.createElement("div");
        meta.className = "voice-note-header";

        const titleEl = document.createElement("strong");
        titleEl.className = "voice-note-author";
        titleEl.textContent = song.title || "Shared Song";

        const uploaderEl = document.createElement("span");
        uploaderEl.className = "voice-note-music";
        uploaderEl.textContent = `by ${song.uploader || "H.A.S.I Member"}`;

        meta.appendChild(titleEl);
        meta.appendChild(uploaderEl);

        const player = document.createElement("audio");
        player.controls = true;
        player.preload = "metadata";
        player.src = src;
        player.addEventListener("play", () => {
            pauseContainerAudios(songsListEl, player);
            pauseContainerAudios(voiceNotesList);
            if (audioPlayer && !audioPlayer.paused) audioPlayer.pause();
        });

        const actions = document.createElement("div");
        actions.className = "voice-note-actions";

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn-outline btn-danger-outline";
        delBtn.textContent = "Remove";
        delBtn.addEventListener("click", async () => {
            if (!confirm(`Remove "${song.title}" for everyone?`)) return;
            savedSongs = savedSongs.filter((x) => x.id !== song.id);
            saveSongsLocal();
            if (song.dbKey) await deleteMediaBlob(song.dbKey);
            await syncCloudPatch({ songs: songsCloudPayload() });
            await renderSongsList();
        });

        actions.appendChild(delBtn);
        row.appendChild(meta);
        row.appendChild(player);
        row.appendChild(actions);
        songsListEl.appendChild(row);
    }
}

songUploadInput?.addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const id = `song-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const dbKey = `media-${id}`;
    const uploader = (songUploaderInput?.value || "").trim() || "H.A.S.I Member";
    const title = file.name.replace(/\.[^.]+$/, "") || "Shared Song";

    await saveMediaBlob(dbKey, file);
    const cloudUrl = await uploadFileToCloud(id, file, "auto", file.name);

    const entry = {
        id,
        dbKey,
        uploader,
        title,
        fileName: file.name,
        url: cloudUrl || "",
        createdAt: Date.now(),
    };

    savedSongs.unshift(entry);
    saveSongsLocal();
    await renderSongsList();

    if (cloudUrl) {
        await syncCloudPatch({ songs: songsCloudPayload() });
    } else {
        alert(`Saved locally, but cloud upload failed: ${lastCloudUploadError || "Check connection/size."}`);
    }
    event.target.value = "";
});

renderSongsList();

// 4. Persistent 2026 memories gallery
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

    const card = galleryGrid?.querySelector(`.gallery-item[data-gallery-id="${itemId}"]`);
    if (card) card.remove();

    if (item && item.dbKey) await deleteMediaBlob(item.dbKey);
    await syncCloudPatch({
        gallery: savedGallery.map((g) => ({ id: g.id, src: g.src || "", alt: g.alt || "2026 Memory" })),
    });
}

function appendGalleryImage(src, altText, itemId) {
    if (!src || !galleryGrid) return;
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
        if (item.src) appendGalleryImage(item.src, item.alt, item.id);
    }
}
loadSavedGallery();

galleryUpload?.addEventListener("change", async (event) => {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;
    const customCaption = galleryCaptionInput?.value.trim() || "";

    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const fallbackName = file.name.replace(/\.[^.]+$/, "") || "2026 Memory";
        const captionText = customCaption
            ? (files.length > 1 ? `${customCaption} (${i + 1})` : customCaption)
            : fallbackName;

        const itemId = `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`;
        const dbKey = `gallery-${itemId}`;
        const savedInDb = await saveMediaBlob(dbKey, file);
        const cloudUrl = await uploadFileToCloud(`gallery-${itemId}`, file, "image", file.name);

        const entry = { id: itemId, dbKey: savedInDb ? dbKey : null, src: cloudUrl || null, alt: captionText };

        if (cloudUrl) {
            appendGalleryImage(cloudUrl, captionText, itemId);
            savedGallery.push(entry);
            safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
            await syncCloudPatch({
                gallery: savedGallery.map((g) => ({ id: g.id, src: g.src || "", alt: g.alt || "2026 Memory" })),
            });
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

    if (galleryCaptionInput) galleryCaptionInput.value = "";
    galleryUpload.value = "";
});

clearGalleryBtn?.addEventListener("click", async () => {
    if (savedGallery.length === 0 && (!galleryGrid || galleryGrid.children.length === 0)) {
        alert("The gallery is already empty.");
        return;
    }
    if (!confirm("Remove all saved photos from the gallery across devices?")) return;
    const itemsToRemove = [...savedGallery];
    savedGallery = [];
    safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
    if (galleryGrid) galleryGrid.innerHTML = "";
    for (const item of itemsToRemove) {
        if (item.dbKey) await deleteMediaBlob(item.dbKey);
    }
    await syncCloudPatch({ gallery: [] });
});

// 5. Confetti
const canvas = document.getElementById("confetti-canvas");
const ctx = canvas ? canvas.getContext("2d") : null;
let particles = [];

const THEME_CONFETTI_COLORS = {
    emerald: ["#d4af37", "#f3dc8d", "#0f3d2e", "#124d39", "#2ea376", "#f8f5ec"],
    midnight: ["#f8fafc", "#cbd5e1", "#13294b", "#0f2442", "#60a5fa"],
    sand: ["#d9a05b", "#f5dfb8", "#4a3525", "#3a291c", "#fbf6ee"],
};

function spawnConfettiBurst() {
    if (!canvas || !ctx) return;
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
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();
document.getElementById("celebrate-btn")?.addEventListener("click", spawnConfettiBurst);

function animateConfetti() {
    if (canvas && ctx) {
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
    }
    requestAnimationFrame(animateConfetti);
}
animateConfetti();

// 6. Countdown tick (auto-updates each year in EN & AR)
updateCountdown();
setInterval(updateCountdown, 1000);

// 7. Wishes Wall + Firestore Sync
const wishNameInput = document.getElementById("wish-name");
const wishTextInput = document.getElementById("wish-text");
const addWishBtn = document.getElementById("add-wish-btn");
const wishList = document.getElementById("wishes-list");

document.getElementById("prompt-chips")?.addEventListener("click", (event) => {
    const chip = event.target.closest(".prompt-chip");
    if (!chip || !wishTextInput) return;
    wishTextInput.value = chip.getAttribute("data-prompt") || "";
    wishTextInput.focus();
});

let savedWishes = JSON.parse(localStorage.getItem(STORAGE_KEYS.wishes)) || [];
function saveWishes() { safeSetLocalStorage(STORAGE_KEYS.wishes, savedWishes); }
function wishDocId(wishId) { return `wish-${String(wishId)}`; }

async function syncWishToCloud(wish) {
    if (!isCloudSyncEnabled() || !wish || !wish.id) return;
    const cloud = getCloud();
    try {
        await cloud.firestore.setDoc(
            cloud.firestore.doc(cloud.db, CLOUD_WISHES_COLLECTION, wishDocId(wish.id)),
            { id: wish.id, name: wish.name, text: wish.text, pinned: Boolean(wish.pinned) }
        );
    } catch (err) {}
}

async function deleteWishFromCloud(wishId) {
    if (!isCloudSyncEnabled() || !wishId) return;
    const cloud = getCloud();
    try {
        await cloud.firestore.deleteDoc(
            cloud.firestore.doc(cloud.db, CLOUD_WISHES_COLLECTION, wishDocId(wishId))
        );
    } catch (err) {}
}

async function clearAllWishesFromCloud() {
    if (!isCloudSyncEnabled()) return;
    const cloud = getCloud();
    try {
        for (const w of savedWishes) {
            if (w && w.id) {
                await cloud.firestore.deleteDoc(
                    cloud.firestore.doc(cloud.db, CLOUD_WISHES_COLLECTION, wishDocId(w.id))
                );
            }
        }
    } catch (err) {}
}

async function applyRemoteSharedState(remote) {
    if (!remote || typeof remote !== "object") return;

    if (remote.theme) applyTheme(remote.theme, false);
    if (remote.lang) applyLanguage(remote.lang, false);

    if (remote.tributes && typeof remote.tributes === "object") {
        savedTributes = { ...savedTributes, ...remote.tributes };
        if (savedTributes.tribute1 && tribute1 && document.activeElement !== tribute1) tribute1.textContent = savedTributes.tribute1;
        if (savedTributes.tribute2 && tribute2 && document.activeElement !== tribute2) tribute2.textContent = savedTributes.tribute2;
        safeSetLocalStorage(STORAGE_KEYS.tributes, savedTributes);
    }

    if (Array.isArray(remote.voiceNotes)) {
        const localById = new Map(savedVoiceNotes.map((v) => [v.id, v]));
        const merged = [];
        const seen = new Set();

        for (const r of remote.voiceNotes) {
            if (!r || !r.id || !r.url) continue;
            seen.add(r.id);
            const local = localById.get(r.id);
            merged.push({
                id: r.id,
                dbKey: local?.dbKey || null,
                speaker: r.speaker || "H.A.S.I Member",
                fileName: r.fileName || "voice-greeting-2027.mp3",
                url: r.url,
                createdAt: r.createdAt || Date.now(),
            });
        }
        for (const local of savedVoiceNotes) {
            if (!seen.has(local.id) && !local.url) merged.push(local);
        }
        merged.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

        const prevIds = savedVoiceNotes.map((v) => `${v.id}:${v.url || ""}`).join("|");
        const nextIds = merged.map((v) => `${v.id}:${v.url || ""}`).join("|");
        savedVoiceNotes = merged;
        saveVoiceNotesLocal();
        if (prevIds !== nextIds) await renderVoiceNotes();
    }

    if (Array.isArray(remote.songs)) {
        const localById = new Map(savedSongs.map((s) => [s.id, s]));
        const merged = [];
        const seen = new Set();

        for (const r of remote.songs) {
            if (!r || !r.id || !r.url) continue;
            seen.add(r.id);
            const local = localById.get(r.id);
            merged.push({
                id: r.id,
                dbKey: local?.dbKey || null,
                uploader: r.uploader || "H.A.S.I Member",
                title: r.title || "Shared Song",
                fileName: r.fileName || "song.mp3",
                url: r.url,
                createdAt: r.createdAt || Date.now(),
            });
        }
        for (const local of savedSongs) {
            if (!seen.has(local.id) && !local.url) merged.push(local);
        }
        merged.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

        const prevIds = savedSongs.map((s) => `${s.id}:${s.url || ""}`).join("|");
        const nextIds = merged.map((s) => `${s.id}:${s.url || ""}`).join("|");
        savedSongs = merged;
        saveSongsLocal();
        if (prevIds !== nextIds) await renderSongsList();
    }

    if (Array.isArray(remote.gallery)) {
        const remoteMap = new Map(
            remote.gallery
                .filter((item) => item && item.id && item.src)
                .map((item) => [item.id, { id: item.id, src: item.src, alt: item.alt || "2026 Memory" }])
        );
        const localById = new Map(savedGallery.map((g) => [g.id, g]));
        const nextGallery = [];

        for (const [id, remoteItem] of remoteMap.entries()) {
            const existing = localById.get(id);
            const merged = existing
                ? { ...existing, src: remoteItem.src, alt: remoteItem.alt }
                : remoteItem;
            nextGallery.push(merged);

            const existingCard = galleryGrid?.querySelector(`.gallery-item[data-gallery-id="${id}"]`);
            if (!existingCard) {
                appendGalleryImage(merged.src, merged.alt, id);
            } else {
                const imgEl = existingCard.querySelector("img");
                const capEl = existingCard.querySelector(".gallery-item-caption");
                if (imgEl && imgEl.src !== merged.src) imgEl.src = merged.src;
                if (imgEl) imgEl.alt = merged.alt;
                if (capEl && capEl.textContent !== merged.alt) capEl.textContent = merged.alt;
            }
        }

        for (const localItem of savedGallery) {
            if (!remoteMap.has(localItem.id) && !localItem.src) {
                nextGallery.push(localItem);
            } else if (!remoteMap.has(localItem.id) && localItem.src) {
                const card = galleryGrid?.querySelector(`.gallery-item[data-gallery-id="${localItem.id}"]`);
                if (card) card.remove();
                if (localItem.dbKey) await deleteMediaBlob(localItem.dbKey);
            }
        }

        savedGallery = nextGallery;
        safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
    }

    if (remote.couplePhotos && typeof remote.couplePhotos === "object") {
        let coupleChanged = false;
        for (const imgId of ["img-couple-1", "img-couple-2"]) {
            const remoteList = Array.isArray(remote.couplePhotos[imgId]) ? remote.couplePhotos[imgId] : [];
            const localList = Array.isArray(savedCouplePhotos[imgId]) ? savedCouplePhotos[imgId] : [];
            const mergedList = [];

            for (const entry of remoteList) {
                if (!entry || !entry.id || !entry.src) continue;
                const localEntry = localList.find((x) => x.id === entry.id);
                const mergedEntry = localEntry ? { ...localEntry, src: entry.src, alt: entry.alt || localEntry.alt } : entry;
                mergedList.push(mergedEntry);

                const frame = document.getElementById(imgId)?.parentElement;
                const existingImg = frame?.querySelector(`img[data-couple-upload-id="${entry.id}"]`);
                if (!existingImg) {
                    appendCoupleExtraPhoto(imgId, mergedEntry);
                    coupleChanged = true;
                } else if (existingImg.alt !== mergedEntry.alt) {
                    existingImg.alt = mergedEntry.alt;
                    coupleChanged = true;
                }
            }

            if (mergedList.length !== localList.length) coupleChanged = true;
            savedCouplePhotos[imgId] = mergedList;
            syncCoupleDeleteButtonState(imgId);
        }
        if (coupleChanged) safeSetLocalStorage(STORAGE_KEYS.photos, savedCouplePhotos);
    }
}

async function loadCloudWishesAndMedia() {
    if (!isCloudSyncEnabled()) return;
    const cloud = getCloud();
    try {
        const stateRef = cloud.firestore.doc(cloud.db, CLOUD_STATE_COLLECTION, CLOUD_STATE_DOC_ID);
        cloud.firestore.onSnapshot(stateRef, (stateSnap) => {
            if (stateSnap.exists()) applyRemoteSharedState(stateSnap.data());
        });
    } catch (err) {}

    try {
        const q = cloud.firestore.query(
            cloud.firestore.collection(cloud.db, CLOUD_WISHES_COLLECTION),
            cloud.firestore.orderBy("id", "desc")
        );
        cloud.firestore.onSnapshot(q, (snapshot) => {
            const remoteWishes = snapshot.docs.map((docSnap) => docSnap.data());
            const mergedMap = new Map();
            remoteWishes.forEach((w) => {
                if (w && w.id !== undefined) mergedMap.set(w.id, w);
            });
            savedWishes = Array.from(mergedMap.values());
            saveWishes();
            renderAllWishes();
        });
    } catch (err) {}
}

function renderAllWishes() {
    if (!wishList) return;
    wishList.innerHTML = "";
    const ordered = [...savedWishes].sort((a, b) => {
        if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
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

addWishBtn?.addEventListener("click", async () => {
    const name = wishNameInput?.value.trim() || "";
    const text = wishTextInput?.value.trim() || "";
    if (!name || !text) {
        alert("Please enter both your name and a wish or gratitude note.");
        return;
    }
    const newWish = { id: Date.now(), name, text, pinned: false };
    savedWishes.push(newWish);
    saveWishes();
    renderAllWishes();
    await syncWishToCloud(newWish);
    if (wishNameInput) wishNameInput.value = "";
    if (wishTextInput) wishTextInput.value = "";
});

const copyWishesBtn = document.getElementById("copy-wishes-btn");
const downloadWishesBtn = document.getElementById("download-wishes-btn");
const exportBackupBtn = document.getElementById("export-backup-btn");
const importBackupInput = document.getElementById("import-backup-input");
const clearWishesBtn = document.getElementById("clear-wishes-btn");

function formatWishesText() {
    if (savedWishes.length === 0) return "";
    const header = "H.A.S.I LEGACY (Hamza, Asma, Swabrah, Isma Legacy) — 2026 & New Year Wishes\n\n";
    return header + savedWishes
        .map((w, idx) => `${idx + 1}. ${w.pinned ? "[Pinned] " : ""}${w.name}: ${w.text}`)
        .join("\n\n");
}

copyWishesBtn?.addEventListener("click", async () => {
    const formatted = formatWishesText();
    if (!formatted) return alert("There are no notes to copy yet.");
    try {
        await navigator.clipboard.writeText(formatted);
        alert("All notes copied to clipboard (ready to paste in WhatsApp).");
    } catch (err) {
        alert("Could not copy automatically. Try Download Notes instead.");
    }
});

downloadWishesBtn?.addEventListener("click", () => {
    const formatted = formatWishesText();
    if (!formatted) return alert("There are no notes to download yet.");
    const blob = new Blob([formatted], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "hasi-legacy-2026-wishes.txt";
    link.click();
    URL.revokeObjectURL(url);
});

exportBackupBtn?.addEventListener("click", () => {
    const backup = {
        exportedAt: new Date().toISOString(),
        group: "H.A.S.I LEGACY (Hamza, Asma, Swabrah, Isma Legacy)",
        theme: localStorage.getItem(STORAGE_KEYS.theme) || "emerald",
        lang: localStorage.getItem(STORAGE_KEYS.lang) || "en",
        tributes: savedTributes,
        wishes: savedWishes,
        voiceNotes: savedVoiceNotes.filter((v) => v.url),
        songs: savedSongs.filter((s) => s.url),
        gallery: savedGallery.map((g) => ({ id: g.id, src: g.src || "", alt: g.alt || "" })),
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "hasi-legacy-backup.json";
    link.click();
    URL.revokeObjectURL(url);
});

importBackupInput?.addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
        const parsed = JSON.parse(await file.text());
        if (parsed.theme) applyTheme(parsed.theme, false);
        if (parsed.lang) applyLanguage(parsed.lang, false);
        if (parsed.tributes && typeof parsed.tributes === "object") {
            savedTributes = { ...savedTributes, ...parsed.tributes };
            if (savedTributes.tribute1 && tribute1) tribute1.textContent = savedTributes.tribute1;
            if (savedTributes.tribute2 && tribute2) tribute2.textContent = savedTributes.tribute2;
            safeSetLocalStorage(STORAGE_KEYS.tributes, savedTributes);
        }
        if (Array.isArray(parsed.wishes)) {
            savedWishes = parsed.wishes;
            saveWishes();
            renderAllWishes();
            for (const w of savedWishes) await syncWishToCloud(w);
        }
        if (Array.isArray(parsed.voiceNotes)) {
            for (const v of parsed.voiceNotes) {
                if (v && v.id && v.url && !savedVoiceNotes.some((x) => x.id === v.id)) {
                    savedVoiceNotes.unshift(v);
                }
            }
            saveVoiceNotesLocal();
            await renderVoiceNotes();
        }
        if (Array.isArray(parsed.songs)) {
            for (const s of parsed.songs) {
                if (s && s.id && s.url && !savedSongs.some((x) => x.id === s.id)) {
                    savedSongs.unshift(s);
                }
            }
            saveSongsLocal();
            await renderSongsList();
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
        await syncCloudSharedState();
        alert("Backup restored.");
    } catch (err) {
        alert("Could not read that backup file.");
    }
    event.target.value = "";
});

clearWishesBtn?.addEventListener("click", async () => {
    if (savedWishes.length === 0) return alert("There are no notes to clear.");
    if (!confirm("Delete all saved notes across devices?")) return;
    await clearAllWishesFromCloud();
    savedWishes = [];
    saveWishes();
    renderAllWishes();
});

// 8. Photo Lightbox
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
    lightboxDelete.hidden = !Boolean(item.galleryId || item.coupleUploadId);
}

function showLightboxAt(index) {
    lightboxItems = collectLightboxItems();
    if (lightboxItems.length === 0) return;
    lightboxIndex = ((index % lightboxItems.length) + lightboxItems.length) % lightboxItems.length;
    const item = lightboxItems[lightboxIndex];
    if (!item || !item.src) return;
    if (lightboxImg) { lightboxImg.src = item.src; lightboxImg.alt = item.alt || "Photo"; }
    if (lightboxCaption) lightboxCaption.textContent = item.alt || "";
    updateLightboxDeleteVisibility(item);
}

function openLightboxFromElement(imgEl) {
    lightboxItems = collectLightboxItems();
    const foundIdx = lightboxItems.findIndex((entry) => entry.el === imgEl);
    showLightboxAt(foundIdx >= 0 ? foundIdx : 0);
    if (lightbox) { lightbox.classList.add("open"); lightbox.setAttribute("aria-hidden", "false"); }
}

function closeLightboxModal() {
    if (lightbox) { lightbox.classList.remove("open"); lightbox.setAttribute("aria-hidden", "true"); }
}

document.addEventListener("click", (event) => {
    const targetImg = event.target.closest(".photo-frame img, .gallery-grid img");
    if (targetImg && !event.target.closest("button")) openLightboxFromElement(targetImg);
});

lightboxClose?.addEventListener("click", closeLightboxModal);
lightbox?.addEventListener("click", (event) => { if (event.target === lightbox) closeLightboxModal(); });
lightboxPrev?.addEventListener("click", () => showLightboxAt(lightboxIndex - 1));
lightboxNext?.addEventListener("click", () => showLightboxAt(lightboxIndex + 1));

lightboxEditCaption?.addEventListener("click", async () => {
    const item = lightboxItems[lightboxIndex];
    if (!item) return;
    const nextCaption = prompt("Edit photo caption:", item.alt || "");
    if (nextCaption === null) return;
    const trimmed = nextCaption.trim();

    if (item.galleryId) {
        const gIdx = savedGallery.findIndex((g) => g.id === item.galleryId);
        if (gIdx !== -1) {
            savedGallery[gIdx].alt = trimmed || "2026 Memory";
            safeSetLocalStorage(STORAGE_KEYS.gallery, savedGallery);
            const capEl = galleryGrid?.querySelector(`.gallery-item[data-gallery-id="${item.galleryId}"] .gallery-item-caption`);
            if (capEl) capEl.textContent = savedGallery[gIdx].alt;
            await syncCloudPatch({ gallery: savedGallery.map((g) => ({ id: g.id, src: g.src || "", alt: g.alt || "2026 Memory" })) });
        }
    } else if (item.coupleImgId && item.coupleUploadId) {
        const list = savedCouplePhotos[item.coupleImgId] || [];
        const cItem = list.find((x) => x.id === item.coupleUploadId);
        if (cItem) {
            cItem.alt = trimmed || "Uploaded Photo";
            safeSetLocalStorage(STORAGE_KEYS.photos, savedCouplePhotos);
            await syncCloudPatch({ couplePhotos: savedCouplePhotos });
        }
    }
    item.alt = trimmed;
    if (lightboxCaption) lightboxCaption.textContent = trimmed;
});

lightboxDownload?.addEventListener("click", () => {
    const item = lightboxItems[lightboxIndex];
    if (!item || !item.src) return;
    const link = document.createElement("a");
    link.href = item.src;
    link.download = `${(item.alt || "hasi-legacy-photo").replace(/[^a-zA-Z0-9_-]+/g, "_")}.jpg`;
    link.target = "_blank";
    link.click();
});

lightboxDelete?.addEventListener("click", async () => {
    const item = lightboxItems[lightboxIndex];
    if (!item) return;
    if (!confirm("Delete this photo?")) return;
    if (item.galleryId) await deleteGalleryItemById(item.galleryId);
    else if (item.coupleImgId && item.coupleUploadId) await deleteCoupleUploadedPhoto(item.coupleImgId, item.coupleUploadId);
    lightboxItems = collectLightboxItems();
    if (lightboxItems.length === 0) closeLightboxModal();
    else showLightboxAt(lightboxIndex);
});

let touchStartX = 0;
lightbox?.addEventListener("touchstart", (e) => { touchStartX = e.changedTouches[0].screenX; }, { passive: true });
lightbox?.addEventListener("touchend", (e) => {
    const diff = e.changedTouches[0].screenX - touchStartX;
    if (Math.abs(diff) > 45) {
        if (diff > 0) showLightboxAt(lightboxIndex - 1);
        else showLightboxAt(lightboxIndex + 1);
    }
}, { passive: true });

document.addEventListener("keydown", (event) => {
    if (!lightbox || !lightbox.classList.contains("open")) return;
    if (event.key === "Escape") closeLightboxModal();
    if (event.key === "ArrowLeft") showLightboxAt(lightboxIndex - 1);
    if (event.key === "ArrowRight") showLightboxAt(lightboxIndex + 1);
});

window.addEventListener("DOMContentLoaded", () => {
    loadCloudWishesAndMedia();
});