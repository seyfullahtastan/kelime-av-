
const WORDS = new Set((window.MAX_WORDS || []).map(w => String(w).toLowerCase()));
const DEFINITIONS = window.WORD_DEFINITIONS || {};

const MIN_LEN = 3;
const GAME_TIME = 75;
const MAX_LIVES = 3;
const DAILY_GOAL = 10;

const PRAISE = [
  "Harika!", "Süpersin!", "Bravo!", "Müthiş!", "Şahane!", "Devam et!"
];
const TRY_AGAIN = [
  "Bir daha dene.", "Az kaldı.", "Kuralı tekrar kontrol et.", "Sıradaki doğru olacak."
];

const state = {
  basladi: false,
  bitti: false,
  kelime: "apple",
  puan: 0,
  seri: 0,
  enIyiSeri: 0,
  sure: GAME_TIME,
  can: MAX_LIVES,
  gecmis: ["apple"],
  kullanilan: new Set(["apple"]),
  dogru: 0,
  timer: null,
  tepkiKilidi: false
};

const $ = (id) => document.getElementById(id);

function rastgeleKelime() {
  const seeds = ["apple","banana","school","happy","smile","friend","rainbow","garden","rocket","elephant","music","window","planet"];
  const nice = seeds.filter(w => WORDS.has(w));
  const pool = nice.length ? nice : [...WORDS].slice(0, 100);
  return pool[Math.floor(Math.random() * pool.length)];
}

function beklenenHarf() {
  return state.kelime.slice(-1);
}

function kelimeBilgisi(word) {
  const found = DEFINITIONS[word];
  if (found) return found;
  return { tr: "İngilizce kelime", example: `"${word}" geçerli bir İngilizce kelimedir.` };
}

function yazSes(text) {
  if (!("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}

let audioCtx = null;
function getAudioCtx() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioCtx;
}

function tone(freq = 440, duration = 0.12, type = "sine", volume = 0.04, when = 0) {
  const ctx = getAudioCtx();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + when);
  gain.gain.setValueAtTime(volume, ctx.currentTime + when);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + when + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + when);
  osc.stop(ctx.currentTime + when + duration);
}
function playSuccessSound() {
  tone(523.25, 0.12, "triangle", 0.05, 0);
  tone(659.25, 0.12, "triangle", 0.05, 0.08);
  tone(783.99, 0.18, "triangle", 0.05, 0.16);
}
function playErrorSound() {
  tone(220, 0.12, "sawtooth", 0.04, 0);
  tone(185, 0.18, "sawtooth", 0.04, 0.1);
}
function playBigComboSound() {
  tone(523.25, 0.12, "square", 0.05, 0);
  tone(659.25, 0.12, "square", 0.05, 0.08);
  tone(783.99, 0.16, "square", 0.05, 0.16);
  tone(1046.5, 0.26, "square", 0.05, 0.24);
}

function setFeedback(text, cls = "info") {
  const box = $("geriBildirim");
  box.textContent = text;
  box.className = `feedback ${cls}`;
}

function durdur() {
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
}

function baslat() {
  durdur();
  const ilk = rastgeleKelime();
  state.basladi = true;
  state.bitti = false;
  state.kelime = ilk;
  state.puan = 0;
  state.seri = 0;
  state.enIyiSeri = 0;
  state.sure = GAME_TIME;
  state.can = MAX_LIVES;
  state.gecmis = [ilk];
  state.kullanilan = new Set([ilk]);
  state.dogru = 0;
  $("kelimeGirdisi").value = "";
  setFeedback(`Başladı! ${ilk.slice(-1).toUpperCase()} harfi ile başlayan bir kelime yaz.`, "info");
  render();
  $("kelimeGirdisi").focus();
  state.timer = setInterval(() => {
    state.sure -= 1;
    if (state.sure <= 0) {
      state.sure = 0;
      render();
      oyunuBitir();
      return;
    }
    render();
  }, 1000);
}

function oyunuBitir() {
  durdur();
  state.basladi = false;
  state.bitti = true;
  const best = Math.max(Number(localStorage.getItem("alikbabapro-high-score") || 0), state.puan);
  localStorage.setItem("alikbabapro-high-score", String(best));
  setFeedback(state.puan > 0 ? `Oyun bitti! Puanın: ${state.puan}` : "Oyun bitti! Tekrar başla ve kelime avına devam et.", "end");
  render();
}

function sadeceHarfler(s) {
  return /^[a-z]+$/.test(s);
}

async function cevrimiciDogrula(word) {
  // Optional online fallback for words not in the local max dictionary
  try {
    const cacheKey = "alikbabapro-extra-words";
    const cached = JSON.parse(localStorage.getItem(cacheKey) || "[]");
    if (cached.includes(word)) return true;
    const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
    if (res.ok) {
      cached.push(word);
      localStorage.setItem(cacheKey, JSON.stringify([...new Set(cached)].slice(-500)));
      return true;
    }
  } catch (e) {}
  return false;
}

async function kelimeGonder() {
  if (!state.basladi || state.bitti || state.tepkiKilidi) return;
  const input = $("kelimeGirdisi");
  const aday = input.value.trim().toLowerCase();
  if (!aday) return;

  if (!sadeceHarfler(aday)) {
    hatali("Sadece İngilizce harfler kullan.");
    return;
  }
  if (aday.length < MIN_LEN) {
    hatali(`En az ${MIN_LEN} harf kullan.`);
    return;
  }
  if (!aday.startsWith(beklenenHarf())) {
    hatali(`Kelime ${beklenenHarf().toUpperCase()} harfi ile başlamalı.`);
    return;
  }
  if (state.kullanilan.has(aday)) {
    hatali("Bu kelimeyi bu turda zaten kullandın.");
    return;
  }

  let accepted = WORDS.has(aday);
  if (!accepted) {
    accepted = await cevrimiciDogrula(aday);
  }
  if (!accepted) {
    hatali("Bu kelime sözlükte bulunamadı.");
    return;
  }

  dogruCevap(aday);
}

function dogruCevap(aday) {
  inputTemizle();
  state.kullanilan.add(aday);
  state.kelime = aday;
  state.gecmis.push(aday);
  state.dogru += 1;

  const yeniSeri = state.seri + 1;
  const uzunlukBonus = aday.length >= 7 ? 6 : aday.length >= 5 ? 3 : 0;
  const nadirBonus = ["q","x","z"].includes(aday[0]) ? 10 : 0;
  const carpan = yeniSeri >= 10 ? 3 : yeniSeri >= 5 ? 2 : 1;
  const kazanilan = (10 + uzunlukBonus + nadirBonus) * carpan;

  state.seri = yeniSeri;
  state.enIyiSeri = Math.max(state.enIyiSeri, yeniSeri);
  state.puan += kazanilan;
  state.sure = Math.min(state.sure + 2, 99);

  playSuccessSound();
  const mesaj = PRAISE[Math.floor(Math.random() * PRAISE.length)];
  setFeedback(`${mesaj} +${kazanilan} puan`, "ok");
  render();

  if (state.seri >= 3) {
    showHarikaOverlay();
  } else {
    showReaction("like");
  }
}

function hatali(mesaj) {
  inputTemizle();
  state.can -= 1;
  state.seri = 0;
  playErrorSound();
  setFeedback(`${mesaj} ${TRY_AGAIN[Math.floor(Math.random() * TRY_AGAIN.length)]}`, "err");
  render();
  showReaction("dislike");
  if (state.can <= 0) {
    setTimeout(oyunuBitir, 700);
  }
}

function inputTemizle() {
  $("kelimeGirdisi").value = "";
  $("kelimeGirdisi").focus();
}

function render() {
  $("puan").textContent = state.puan;
  $("seri").textContent = `x${state.seri}`;
  $("sure").textContent = `${state.sure}s`;
  $("can").textContent = "❤️".repeat(Math.max(state.can, 0)) || "—";
  $("simdikiKelime").textContent = state.kelime;
  $("sonrakiHarf").textContent = beklenenHarf();
  $("enIyiSeri").textContent = state.enIyiSeri;
  $("kullanilanSayi").textContent = state.gecmis.length;
  $("yuksekPuan").textContent = Number(localStorage.getItem("alikbabapro-high-score") || 0);
  $("hedefYazi").textContent = `${state.dogru} / ${DAILY_GOAL} doğru kelime`;
  $("hedefBar").style.width = `${Math.min((state.dogru / DAILY_GOAL) * 100, 100)}%`;
  $("kelimeGirdisi").placeholder = `${beklenenHarf().toUpperCase()} ile başlayan kelime...`;
  $("gonderBtn").disabled = !state.basladi || state.bitti;
  $("yenidenBtn").textContent = state.basladi && !state.bitti ? "Yeniden Başlat" : "Başlat";
  $("sesBtn").onclick = () => yazSes(state.kelime);

  const info = kelimeBilgisi(state.gecmis[state.gecmis.length - 1]);
  $("ogrenKelime").textContent = state.gecmis[state.gecmis.length - 1];
  $("ogrenTr").textContent = `Türkçe: ${info.tr}`;
  $("ogrenCumle").textContent = `Örnek: ${info.example}`;

  const zincir = $("zincir");
  zincir.innerHTML = "";
  state.gecmis.forEach((w) => {
    const span = document.createElement("span");
    span.className = "tag";
    span.textContent = w;
    zincir.appendChild(span);
  });
}

function showReaction(type = "like") {
  if (state.tepkiKilidi) return;
  state.tepkiKilidi = true;
  const ov = $("tepkiOverlay");
  const img = $("tepkiImg");
  const title = $("tepkiBaslik");
  const desc = $("tepkiYazi");
  if (type === "like") {
    img.src = "assets/like.gif";
    title.textContent = "Süpersin!";
    desc.textContent = "Doğru kelime buldun.";
  } else {
    img.src = "assets/dislike.gif";
    title.textContent = "Kural Hatası";
    desc.textContent = "Kuralı kontrol edip tekrar dene.";
  }
  ov.classList.add("show");
  setTimeout(() => {
    ov.classList.remove("show");
    state.tepkiKilidi = false;
  }, 1200);
}

function showHarikaOverlay() {
  const ov = $("harikaOverlay");
  const video = $("harikaVideo");
  $("harikaSeri").textContent = `Kombon x${state.seri}`;
  ov.classList.add("show");
  playBigComboSound();
  video.currentTime = 0;
  video.play().catch(() => {});
  setTimeout(() => {
    video.pause();
    ov.classList.remove("show");
  }, 2400);
}

function introKapatVeBaslat() {
  $("intro").classList.remove("show");
  baslat();
}

window.addEventListener("DOMContentLoaded", () => {
  $("yenidenBtn").addEventListener("click", () => {
    if (getAudioCtx().state === "suspended") getAudioCtx().resume();
    baslat();
  });
  $("gonderBtn").addEventListener("click", kelimeGonder);
  $("kelimeGirdisi").addEventListener("keydown", (e) => {
    if (e.key === "Enter") kelimeGonder();
  });
  $("ogrenSesBtn").addEventListener("click", () => yazSes(state.gecmis[state.gecmis.length - 1]));
  $("introBtn").addEventListener("click", () => {
    if (getAudioCtx().state === "suspended") getAudioCtx().resume();
    introKapatVeBaslat();
  });
  $("intro").classList.add("show");
  setFeedback("Hazırsan başlat ve kelime avına katıl!", "info");
  render();
});
