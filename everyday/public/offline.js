const offlineNote=document.getElementById("offline-ready")
if ("serviceWorker" in navigator && offlineNote) {
  navigator.serviceWorker.register("/sw.js")
    .then(()=>navigator.serviceWorker.ready)
    .then(()=>{offlineNote.textContent="These six tools are available offline after the initial download."})
    .catch(()=>{})
}
