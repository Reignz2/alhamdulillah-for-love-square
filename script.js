const DEFAULT_DATA = {
    theme: "emerald",
    lang: "en",
    tribute1: "May Allah bless your Relationship with endless Sakinah, Barakah, and Joy in 2027.",
    tribute2: "May Allah shower your bond with Mercy, Good Health, and abundant Rizq in 2027.",
    couple1Photo: "images/is.jpg",
    couple2Photo: "images/ha.jpg",
    audioUrl: "",
    audioName: "",
    bgMusicUrl: "",
    bgMusicName: "",
    bgMusicVolume: 0.6,
    gallery: []
};

const LOCAL_STATE_KEY = "loveSquareCache_v1";
const LOCAL_WISHES_KEY = "loveSquareWishesCache_v1";

let appState = loadLocalState();
let wishesList = loadLocalWishes();
let currentLightboxIndex = -1;
let mediaRecorder = null;
let recordedChunks = [];
let recordInterval = null;
let recordSeconds = 0;

function loadLocalState() {
    try {
        const raw = localStorage.getItem(LOCAL_STATE_KEY);
        return raw ? { ...DEFAULT_DATA, ...JSON.parse(raw) } : { ...DEFAULT_DATA };
    } catch {
        return { ...DEFAULT_DATA };
    }
}

function saveLocalState() {
    try {
        localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(appState));
    } catch (err) {
        console.warn("Local cache warning:", err);
    }
}

function loadLocalWishes() {
    try {
        const raw = localStorage.getItem(LOCAL_WISHES_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
}

function saveLocalWishes() {
    try {
        localStorage.setItem(LOCAL_WISHES_KEY, JSON.stringify(wishesList));
    } catch (err) {
        console.warn("Local wishes cache warning:", err);
    }
}

async function syncStateToCloud() {
    saveLocalState();
    const cloud = window.LoveSquareCloud;
    if (!cloud) return;
    try {
        const ref = cloud.firestore.doc(cloud.db, "loveSquareState", "main");
        await cloud.firestore.setDoc(ref, {
            ...appState,
            updatedAt: Date.now()
        }, { merge: true });
    } catch (err) {
        console.error("Firestore state sync error:", err);
    }
}

async function uploadMedia(fileOrBlob, type = "auto") {
    const cloud = window.LoveSquareCloud;
    if (!cloud || typeof cloud.uploadToCloudinary !== "function") {
        throw new Error("Cloudinary helper is not loaded.");
    }
    return await cloud.uploadToCloudinary(fileOrBlob, type);
}

/* ---------------- Theme & Language ---------------- */
function applyTheme(theme) {
    appState.theme = theme;
    document.body.dataset.theme = theme;
    document.querySelectorAll(".theme-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.theme === theme);
    });
}

function applyLanguage(lang) {
    appState.lang = lang;
    const isAr = lang === "ar";
    document.documentElement.lang = isAr ? "ar" : "en";
    document.documentElement.dir = isAr ? "rtl" : "ltr";

    document.querySelectorAll(".countdown-label").forEach((el) => {
        if (el.dataset[lang]) el.textContent = el.dataset[lang];
    });

    const langBtn = document.getElementById("lang-toggle-btn");
    if (langBtn) {
        langBtn.textContent = isAr ? "English / عربي" : "عربي / English";
    }
}

/* ---------------- Countdown & Confetti ---------------- */
function updateCountdown() {
    const target = new Date("2027-01-01T00:00:00").getTime();
    const now = Date.now();
    const diff = target - now;

    const banner = document.getElementById("milestone-banner");
    if (diff <= 0) {
        if (banner) banner.hidden = false;
        ["cd-months", "cd-weeks", "cd-days", "cd-hours", "cd-minutes", "cd-seconds"].forEach((id, idx) => {
            const el = document.getElementById(id);
            if (el) el.textContent = idx >= 3 ? "00" : "0";
        });
        return;
    }

    if (banner) banner.hidden = true;
    const totalSeconds = Math.floor(diff / 1000);
    const daysTotal = Math.floor(totalSeconds / 86400);
    const months = Math.floor(daysTotal / 30);
    const remAfterMonths = daysTotal % 30;
    const weeks = Math.floor(remAfterMonths / 7);
    const days = remAfterMonths % 7;
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = String(val);
    };

    setVal("cd-months", months);
    setVal("cd-weeks", weeks);
    setVal("cd-days", days);
    setVal("cd-hours", String(hours).padStart(2, "0"));
    setVal("cd-minutes", String(minutes).padStart(2, "0"));
    setVal("cd-seconds", String(seconds).padStart(2, "0"));
}

function launchConfetti() {
    const canvas = document.getElementById("confetti-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ["#d4af37", "#10b981", "#fef3c7", "#34d399", "#f59e0b"];
    const pieces = Array.from({ length: 110 }, () => ({
        x: Math.random() * canvas.width,
        y: -20 - Math.random() * canvas.height * 0.4,
        w: 6 + Math.random() * 8,
        h: 4 + Math.random() * 6,
        vy: 2 + Math.random() * 4,
        vx: -2 + Math.random() * 4,
        rot: Math.random() * Math.PI * 2,
        vRot: -0.08 + Math.random() * 0.16,
        color: colors[Math.floor(Math.random() * colors.length)]
    }));

    let frame = 0;
    function tick() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        pieces.forEach((p) => {
            p.x += p.vx;
            p.y += p.vy;
            p.rot += p.vRot;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
            ctx.restore();
        });
        frame++;
        if (frame < 160) {
            requestAnimationFrame(tick);
        } else {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
    }
    tick();
}

/* ---------------- Tributes & Couple Photos ---------------- */
function renderTributesAndPhotos() {
    const t1 = document.getElementById("tribute-1");
    const t2 = document.getElementById("tribute-2");
    if (t1 && document.activeElement !== t1) t1.textContent = appState.tribute1;
    if (t2 && document.activeElement !== t2) t2.textContent = appState.tribute2;

    const img1 = document.getElementById("img-couple-1");
    const img2 = document.getElementById("img-couple-2");
    if (img1) img1.src = appState.couple1Photo || "images/is.jpg";
    if (img2) img2.src = appState.couple2Photo || "images/ha.jpg";

    const del1 = document.getElementById("delete-couple-1-btn");
    const del2 = document.getElementById("delete-couple-2-btn");
    if (del1) del1.disabled = !appState.couple1Photo || appState.couple1Photo === "images/is.jpg";
    if (del2) del2.disabled = !appState.couple2Photo || appState.couple2Photo === "images/ha.jpg";
}

window.previewImage = async function (event, imgId) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
        const url = await uploadMedia(file, "image");
        if (imgId === "img-couple-1") {
            appState.couple1Photo = url;
        } else if (imgId === "img-couple-2") {
            appState.couple2Photo = url;
        }
        renderTributesAndPhotos();
        await syncStateToCloud();
    } catch (err) {
        alert("Photo upload failed: " + err.message);
    } finally {
        event.target.value = "";
    }
};

function bindTributeEvents() {
    const t1 = document.getElementById("tribute-1");
    const t2 = document.getElementById("tribute-2");

    if (t1) {
        t1.addEventListener("blur", async () => {
            appState.tribute1 = t1.textContent.trim();
            await syncStateToCloud();
        });
    }
    if (t2) {
        t2.addEventListener("blur", async () => {
            appState.tribute2 = t2.textContent.trim();
            await syncStateToCloud();
        });
    }

    document.getElementById("delete-couple-1-btn")?.addEventListener("click", async () => {
        appState.couple1Photo = "images/is.jpg";
        renderTributesAndPhotos();
        await syncStateToCloud();
    });

    document.getElementById("delete-couple-2-btn")?.addEventListener("click", async () => {
        appState.couple2Photo = "images/ha.jpg";
        renderTributesAndPhotos();
        await syncStateToCloud();
    });
}

/* ---------------- Audio Message & Recording ---------------- */
function renderAudioPlayer() {
    const player = document.getElementById("audio-player");
    if (!player) return;
    if (appState.audioUrl) {
        player.src = appState.audioUrl;
    } else {
        player.removeAttribute("src");
        player.load();
    }
}

function bindAudioEvents() {
    const uploadInput = document.getElementById("audio-upload");
    const recordBtn = document.getElementById("record-btn");
    const timerEl = document.getElementById("record-timer");
    const speedBtn = document.getElementById("speed-toggle-btn");
    const downloadBtn = document.getElementById("download-audio-btn");
    const resetBtn = document.getElementById("reset-audio-btn");
    const player = document.getElementById("audio-player");

    uploadInput?.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const url = await uploadMedia(file, "video");
            appState.audioUrl = url;
            appState.audioName = file.name;
            renderAudioPlayer();
            await syncStateToCloud();
        } catch (err) {
            alert("Audio upload failed: " + err.message);
        } finally {
            e.target.value = "";
        }
    });

    recordBtn?.addEventListener("click", async () => {
        if (mediaRecorder && mediaRecorder.state === "recording") {
            mediaRecorder.stop();
            recordBtn.textContent = "Start Recording";
            clearInterval(recordInterval);
            return;
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            recordedChunks = [];
            recordSeconds = 0;
            if (timerEl) timerEl.textContent = "00:00";

            mediaRecorder = new MediaRecorder(stream);
            mediaRecorder.ondataavailable = (ev) => {
                if (ev.data.size > 0) recordedChunks.push(ev.data);
            };
            mediaRecorder.onstop = async () => {
                stream.getTracks().forEach((tr) => tr.stop());
                const blob = new Blob(recordedChunks, { type: mediaRecorder.mimeType || "audio/webm" });
                try {
                    const url = await uploadMedia(blob, "video");
                    appState.audioUrl = url;
                    appState.audioName = "voice-note-2027.webm";
                    renderAudioPlayer();
                    await syncStateToCloud();
                } catch (err) {
                    alert("Voice note upload failed: " + err.message);
                }
            };

            mediaRecorder.start();
            recordBtn.textContent = "Stop Recording";
            recordInterval = setInterval(() => {
                recordSeconds++;
                const m = String(Math.floor(recordSeconds / 60)).padStart(2, "0");
                const s = String(recordSeconds % 60).padStart(2, "0");
                if (timerEl) timerEl.textContent = `${m}:${s}`;
            }, 1000);
        } catch (err) {
            alert("Microphone access failed: " + err.message);
        }
    });

    speedBtn?.addEventListener("click", () => {
        if (!player) return;
        const rates = [1, 1.25, 1.5];
        const next = rates[(rates.indexOf(player.playbackRate) + 1) % rates.length] || 1;
        player.playbackRate = next;
        speedBtn.textContent = `Speed: ${next}x`;
    });

    downloadBtn?.addEventListener("click", () => {
        if (!appState.audioUrl) return;
        const a = document.createElement("a");
        a.href = appState.audioUrl;
        a.download = appState.audioName || "voice-note.mp3";
        a.target = "_blank";
        a.click();
    });

    resetBtn?.addEventListener("click", async () => {
        appState.audioUrl = "";
        appState.audioName = "";
        renderAudioPlayer();
        await syncStateToCloud();
    });
}

/* ---------------- 2026 Gallery & Lightbox ---------------- */
function renderGallery() {
    const grid = document.getElementById("gallery-grid");
    if (!grid) return;
    grid.innerHTML = "";

    appState.gallery.forEach((item, idx) => {
        const card = document.createElement("div");
        card.className = "gallery-item";

        const img = document.createElement("img");
        img.src = item.url;
        img.alt = item.caption || `Memory ${idx + 1}`;
        img.loading = "lazy";
        img.addEventListener("click", () => openLightbox(idx));

        const cap = document.createElement("p");
        cap.className = "gallery-caption";
        cap.textContent = item.caption || "";

        card.appendChild(img);
        if (item.caption) card.appendChild(cap);
        grid.appendChild(card);
    });
}

function openLightbox(index) {
    if (!appState.gallery[index]) return;
    currentLightboxIndex = index;
    const item = appState.gallery[index];
    const lb = document.getElementById("lightbox");
    const img = document.getElementById("lightbox-img");
    const cap = document.getElementById("lightbox-caption");

    if (img) img.src = item.url;
    if (cap) cap.textContent = item.caption || "";
    if (lb) {
        lb.classList.add("open");
        lb.setAttribute("aria-hidden", "false");
    }
}

function closeLightbox() {
    const lb = document.getElementById("lightbox");
    if (lb) {
        lb.classList.remove("open");
        lb.setAttribute("aria-hidden", "true");
    }
    currentLightboxIndex = -1;
}

function bindGalleryAndLightbox() {
    const uploadInput = document.getElementById("gallery-upload");
    const captionInput = document.getElementById("gallery-caption-input");
    const clearBtn = document.getElementById("clear-gallery-btn");

    uploadInput?.addEventListener("change", async (e) => {
        const files = Array.from(e.target.files || []);
        if (!files.length) return;
        const caption = captionInput?.value.trim() || "";

        try {
            for (const file of files) {
                const url = await uploadMedia(file, "image");
                appState.gallery.push({
                    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                    url,
                    caption
                });
            }
            if (captionInput) captionInput.value = "";
            renderGallery();
            await syncStateToCloud();
        } catch (err) {
            alert("Gallery upload failed: " + err.message);
        } finally {
            e.target.value = "";
        }
    });

    clearBtn?.addEventListener("click", async () => {
        appState.gallery = [];
        renderGallery();
        await syncStateToCloud();
    });

    document.getElementById("lightbox-close")?.addEventListener("click", closeLightbox);
    document.getElementById("lightbox-prev")?.addEventListener("click", () => {
        if (!appState.gallery.length) return;
        const next = (currentLightboxIndex - 1 + appState.gallery.length) % appState.gallery.length;
        openLightbox(next);
    });
    document.getElementById("lightbox-next")?.addEventListener("click", () => {
        if (!appState.gallery.length) return;
        const next = (currentLightboxIndex + 1) % appState.gallery.length;
        openLightbox(next);
    });
    document.getElementById("lightbox-edit-caption")?.addEventListener("click", async () => {
        if (currentLightboxIndex < 0) return;
        const current = appState.gallery[currentLightboxIndex];
        const updated = prompt("Edit photo caption:", current.caption || "");
        if (updated !== null) {
            current.caption = updated.trim();
            renderGallery();
            openLightbox(currentLightboxIndex);
            await syncStateToCloud();
        }
    });
    document.getElementById("lightbox-download")?.addEventListener("click", () => {
        if (currentLightboxIndex < 0) return;
        const item = appState.gallery[currentLightboxIndex];
        const a = document.createElement("a");
        a.href = item.url;
        a.download = `memory-${currentLightboxIndex + 1}.jpg`;
        a.target = "_blank";
        a.click();
    });
    document.getElementById("lightbox-delete")?.addEventListener("click", async () => {
        if (currentLightboxIndex < 0) return;
        appState.gallery.splice(currentLightboxIndex, 1);
        renderGallery();
        await syncStateToCloud();
        closeLightbox();
    });

    document.addEventListener("keydown", (e) => {
        const lb = document.getElementById("lightbox");
        if (!lb || !lb.classList.contains("open")) return;
        if (e.key === "Escape") closeLightbox();
        if (e.key === "ArrowLeft") document.getElementById("lightbox-prev")?.click();
        if (e.key === "ArrowRight") document.getElementById("lightbox-next")?.click();
    });
}

/* ---------------- Wishes / Notes Wall ---------------- */
function renderWishes() {
    const list = document.getElementById("wishes-list");
    if (!list) return;
    list.innerHTML = "";

    wishesList.forEach((w) => {
        const item = document.createElement("div");
        item.className = "wish-item";

        const author = document.createElement("strong");
        author.textContent = w.name || "Anonymous";

        const body = document.createElement("p");
        body.textContent = w.text;

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn-outline btn-danger-outline";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", async () => {
            wishesList = wishesList.filter((x) => x.id !== w.id);
            saveLocalWishes();
            renderWishes();
            const cloud = window.LoveSquareCloud;
            if (cloud && w.firestoreId) {
                try {
                    await cloud.firestore.deleteDoc(
                        cloud.firestore.doc(cloud.db, "loveSquareWishes", w.firestoreId)
                    );
                } catch (err) {
                    console.error("Error deleting wish:", err);
                }
            }
        });

        item.appendChild(author);
        item.appendChild(body);
        item.appendChild(delBtn);
        list.appendChild(item);
    });
}

function bindWishesEvents() {
    const nameInput = document.getElementById("wish-name");
    const textInput = document.getElementById("wish-text");
    const addBtn = document.getElementById("add-wish-btn");

    document.querySelectorAll(".prompt-chip").forEach((chip) => {
        chip.addEventListener("click", () => {
            if (!textInput) return;
            const current = textInput.value.trim();
            textInput.value = current ? `${current}\n${chip.dataset.prompt}` : chip.dataset.prompt;
            textInput.focus();
        });
    });

    addBtn?.addEventListener("click", async () => {
        const name = nameInput?.value.trim() || "Friend";
        const text = textInput?.value.trim();
        if (!text) return;

        const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const entry = { id: localId, name, text, createdAt: Date.now() };
        wishesList.unshift(entry);
        saveLocalWishes();
        renderWishes();

        if (textInput) textInput.value = "";

        const cloud = window.LoveSquareCloud;
        if (cloud) {
            try {
                const docRef = await cloud.firestore.addDoc(
                    cloud.firestore.collection(cloud.db, "loveSquareWishes"),
                    entry
                );
                entry.firestoreId = docRef.id;
                saveLocalWishes();
            } catch (err) {
                console.error("Firestore add wish error:", err);
            }
        }
    });

    document.getElementById("copy-wishes-btn")?.addEventListener("click", async () => {
        const formatted = wishesList.map((w) => `${w.name}: ${w.text}`).join("\n\n");
        if (!formatted) return;
        await navigator.clipboard.writeText(formatted);
        alert("Notes copied to clipboard.");
    });

    document.getElementById("download-wishes-btn")?.addEventListener("click", () => {
        const formatted = wishesList.map((w) => `${w.name}: ${w.text}`).join("\n\n");
        const blob = new Blob([formatted], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "2027-wishes-and-gratitude.txt";
        a.click();
        URL.revokeObjectURL(url);
    });

    document.getElementById("export-backup-btn")?.addEventListener("click", () => {
        const payload = JSON.stringify({ state: appState, wishes: wishesList }, null, 2);
        const blob = new Blob([payload], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "love-square-backup-2027.json";
        a.click();
        URL.revokeObjectURL(url);
    });

    document.getElementById("import-backup-input")?.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const parsed = JSON.parse(await file.text());
            if (parsed.state) {
                appState = { ...DEFAULT_DATA, ...parsed.state };
                await syncStateToCloud();
            }
            if (Array.isArray(parsed.wishes)) {
                wishesList = parsed.wishes;
                saveLocalWishes();
                renderWishes();
            }
            renderAll();
            alert("Backup restored.");
        } catch (err) {
            alert("Invalid backup JSON: " + err.message);
        } finally {
            e.target.value = "";
        }
    });

    document.getElementById("clear-wishes-btn")?.addEventListener("click", async () => {
        const cloud = window.LoveSquareCloud;
        if (cloud) {
            for (const w of wishesList) {
                if (w.firestoreId) {
                    try {
                        await cloud.firestore.deleteDoc(
                            cloud.firestore.doc(cloud.db, "loveSquareWishes", w.firestoreId)
                        );
                    } catch (err) {
                        console.error("Delete wish error:", err);
                    }
                }
            }
        }
        wishesList = [];
        saveLocalWishes();
        renderWishes();
    });
}

/* ---------------- Background Music Widget ---------------- */
function renderBgMusic() {
    const audio = document.getElementById("bg-music-audio");
    const slider = document.getElementById("music-volume-slider");
    const titleEl = document.getElementById("music-track-title");

    if (audio) {
        audio.volume = typeof appState.bgMusicVolume === "number" ? appState.bgMusicVolume : 0.6;
        if (appState.bgMusicUrl && audio.src !== appState.bgMusicUrl) {
            audio.src = appState.bgMusicUrl;
        } else if (!appState.bgMusicUrl) {
            audio.pause();
            audio.removeAttribute("src");
            audio.load();
        }
    }
    if (slider) slider.value = String(appState.bgMusicVolume ?? 0.6);
    if (titleEl) {
        if (appState.bgMusicName) {
            titleEl.textContent = appState.bgMusicName;
            titleEl.hidden = false;
        } else {
            titleEl.textContent = "";
            titleEl.hidden = true;
        }
    }
}

function bindBgMusicEvents() {
    const audio = document.getElementById("bg-music-audio");
    const toggleBtn = document.getElementById("music-toggle-btn");
    const slider = document.getElementById("music-volume-slider");
    const input = document.getElementById("bg-music-input");
    const delBtn = document.getElementById("delete-music-btn");

    toggleBtn?.addEventListener("click", async () => {
        if (!audio || !appState.bgMusicUrl) {
            alert("Add a track first using '+ Track'.");
            return;
        }
        if (audio.paused) {
            await audio.play();
            toggleBtn.textContent = "Pause Music";
        } else {
            audio.pause();
            toggleBtn.textContent = "Play Music";
        }
    });

    slider?.addEventListener("input", async () => {
        const vol = parseFloat(slider.value);
        appState.bgMusicVolume = vol;
        if (audio) audio.volume = vol;
        saveLocalState();
    });

    input?.addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const url = await uploadMedia(file, "video");
            appState.bgMusicUrl = url;
            appState.bgMusicName = file.name;
            renderBgMusic();
            await syncStateToCloud();
        } catch (err) {
            alert("Background track upload failed: " + err.message);
        } finally {
            e.target.value = "";
        }
    });

    delBtn?.addEventListener("click", async () => {
        appState.bgMusicUrl = "";
        appState.bgMusicName = "";
        if (toggleBtn) toggleBtn.textContent = "Play Music";
        renderBgMusic();
        await syncStateToCloud();
    });
}

/* ---------------- Toolbar & Live Listeners ---------------- */
function renderAll() {
    applyTheme(appState.theme || "emerald");
    applyLanguage(appState.lang || "en");
    renderTributesAndPhotos();
    renderAudioPlayer();
    renderGallery();
    renderWishes();
    renderBgMusic();
}

function bindToolbarEvents() {
    document.querySelectorAll(".theme-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
            applyTheme(btn.dataset.theme);
            await syncStateToCloud();
        });
    });

    document.getElementById("lang-toggle-btn")?.addEventListener("click", async () => {
        applyLanguage(appState.lang === "ar" ? "en" : "ar");
        await syncStateToCloud();
    });

    document.getElementById("reset-defaults-btn")?.addEventListener("click", async () => {
        appState = { ...DEFAULT_DATA };
        renderAll();
        await syncStateToCloud();
    });

    document.getElementById("celebrate-btn")?.addEventListener("click", launchConfetti);
}

function startRealtimeListeners() {
    const cloud = window.LoveSquareCloud;
    if (!cloud) return;

    const stateRef = cloud.firestore.doc(cloud.db, "loveSquareState", "main");
    cloud.firestore.onSnapshot(stateRef, (snap) => {
        if (snap.exists()) {
            const remote = snap.data();
            appState = { ...DEFAULT_DATA, ...remote };
            saveLocalState();
            renderAll();
        }
    });

    const wishesQuery = cloud.firestore.query(
        cloud.firestore.collection(cloud.db, "loveSquareWishes"),
        cloud.firestore.orderBy("createdAt", "desc")
    );
    cloud.firestore.onSnapshot(wishesQuery, (snapshot) => {
        wishesList = snapshot.docs.map((d) => ({
            firestoreId: d.id,
            ...d.data()
        }));
        saveLocalWishes();
        renderWishes();
    });
}

document.addEventListener("DOMContentLoaded", () => {
    renderAll();
    bindToolbarEvents();
    bindTributeEvents();
    bindAudioEvents();
    bindGalleryAndLightbox();
    bindWishesEvents();
    bindBgMusicEvents();
    updateCountdown();
    setInterval(updateCountdown, 1000);
    startRealtimeListeners();
});