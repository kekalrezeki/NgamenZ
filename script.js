/************************
 *  === CONFIG ===
 ************************/
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  getDocs,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: window.ENV.FIREBASE_API_KEY,
  authDomain: window.ENV.FIREBASE_AUTH_DOMAIN,
  projectId: window.ENV.FIREBASE_PROJECT_ID,
  storageBucket: window.ENV.FIREBASE_STORAGE_BUCKET,
  messagingSenderId: window.ENV.FIREBASE_MESSAGING_SENDER_ID,
  appId: window.ENV.FIREBASE_APP_ID
};

const CLOUD_NAME = window.ENV.CLOUDINARY_CLOUD_NAME;
const UPLOAD_PRESET = window.ENV.CLOUDINARY_UPLOAD_PRESET;

/************************
 *  Inisialisasi Firebase
 ************************/
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

/************************
 *  Elemen UI
 ************************/
const btnLogin = document.getElementById('btnLogin');
const btnLogout = document.getElementById('btnLogout');
const userName = document.getElementById('userName');
const btnUpload = document.getElementById('btnUpload');
const fileInput = document.getElementById('fileInput');
const titleInput = document.getElementById('title');
const artistInput = document.getElementById('artist');
const genreInput = document.getElementById('genre');
const donationInput = document.getElementById('donation');
const progressWrap = document.getElementById('progressWrap');
const progressBar = document.getElementById('progressBar');
const progressText = document.getElementById('progressText');
const statusText = document.getElementById('statusText');
const songsGrid = document.getElementById('songsGrid');
const searchInput = document.getElementById('searchInput');
const genreFilter = document.getElementById('genreFilter');
const btnSearch = document.getElementById('btnSearch');

/************************
 *  Auth (Google)
 ************************/
btnLogin.addEventListener('click', async () => {
  const provider = new GoogleAuthProvider();
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    alert('Login error: ' + err.message);
  }
});

btnLogout.addEventListener('click', () => signOut(auth));

onAuthStateChanged(auth, user => {
  if (user) {
    userName.textContent = `Hi, ${user.displayName}`;
    btnLogin.style.display = 'none';
    btnLogout.style.display = 'inline-block';
    btnUpload.disabled = false;
  } else {
    userName.textContent = '';
    btnLogin.style.display = 'inline-block';
    btnLogout.style.display = 'none';
    btnUpload.disabled = true;
  }
});

/************************
 *  Upload ke Cloudinary dan simpan metadata
 ************************/
btnUpload.addEventListener('click', async () => {
  const user = auth.currentUser;
  if (!user) return alert('Login required');

  const file = fileInput.files[0];
  const title = titleInput.value.trim();
  const artist = artistInput.value.trim();
  const genre = genreInput.value.trim();
  const donation = donationInput.value.trim();

  if (!file || !title || !genre) {
    alert('Isi title, genre, dan pilih file MP3');
    return;
  }
  if (file.size > 20 * 1024 * 1024) {
    alert('File terlalu besar (max 20 MB)');
    return;
  }

  progressWrap.style.display = 'block';
  progressBar.style.width = '0%';
  progressText.textContent = '0%';
  statusText.textContent = 'Uploading...';

  const url = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/auto/upload`;
  const form = new FormData();
  form.append('file', file);
  form.append('upload_preset', UPLOAD_PRESET);
  form.append('context', `title=${title}|artist=${artist}|genre=${genre}`);

  const xhr = new XMLHttpRequest();
  xhr.open('POST', url);

  xhr.upload.onprogress = (e) => {
    if (e.lengthComputable) {
      const pct = Math.round((e.loaded / e.total) * 100);
      progressBar.style.width = pct + '%';
      progressText.textContent = pct + '%';
    }
  };

  xhr.onload = async () => {
    if (xhr.status >= 200 && xhr.status < 300) {
      const res = JSON.parse(xhr.responseText);
      const fileUrl = res.secure_url || res.url;
      try {
        await addDoc(collection(db, "songs"), {
          title,
          artist,
          genre,
          donation,
          fileUrl,
          uploaderUid: user.uid,
          uploaderName: user.displayName || user.email,
          createdAt: serverTimestamp()
        });
        statusText.textContent = 'Upload sukses!';
        progressText.textContent = 'Done ✔';
        titleInput.value = '';
        artistInput.value = '';
        genreInput.value = '';
        donationInput.value = '';
        fileInput.value = '';
        loadSongs();
      } catch (err) {
        console.error(err);
        statusText.textContent = 'Gagal menyimpan metadata: ' + err.message;
      }
    } else {
      statusText.textContent = 'Upload ke Cloudinary gagal: ' + xhr.statusText;
    }
  };

  xhr.onerror = () => statusText.textContent = 'Network error saat upload';
  xhr.send(form);
});

/************************
 *  Load songs dari Firestore
 ************************/
async function loadSongs() {
  songsGrid.innerHTML = '<p class="muted">Loading...</p>';
  const q = query(collection(db, "songs"), orderBy("createdAt", "desc"));
  const snapshot = await getDocs(q);
  const docs = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  renderSongs(docs);
}

function renderSongs(list) {
  songsGrid.innerHTML = '';
  if (!list.length) {
    songsGrid.innerHTML = '<p class="muted">No songs yet.</p>'; return;
  }

  const kw = (searchInput.value || '').toLowerCase();
  const genreSel = (genreFilter.value || '').toLowerCase();

  const filtered = list.filter(s => {
    const matchTitle = !kw || (s.title && s.title.toLowerCase().includes(kw));
    const matchGenre = !genreSel || (s.genre && s.genre.toLowerCase() === genreSel);
    return matchTitle && matchGenre;
  });

  if (!filtered.length) {
    songsGrid.innerHTML = '<p class="muted">No songs matched.</p>'; return;
  }

  filtered.forEach(s => {
    const el = document.createElement('div');
    el.className = 'song';
    el.innerHTML = `
      <h3>${escapeHtml(s.title)}</h3>
      <p>${escapeHtml(s.artist || s.uploaderName || 'Unknown')}</p>
      <p class="muted">Genre: ${escapeHtml(s.genre)}</p>
      <audio controls src="${escapeHtml(s.fileUrl)}"></audio>
      <p><a href="${escapeHtml(s.donation || '#')}" target="_blank">💰 Donate</a></p>
    `;
    songsGrid.appendChild(el);
  });
}

function escapeHtml(text) {
  if (!text) return '';
  return String(text).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

/* init */
loadSongs();
