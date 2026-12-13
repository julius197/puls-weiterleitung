/* Weiterleitung der alten Adresse auf https://puls.automatilabs.de – mit Umzug der Daten, die nur im Browser liegen.
   Läuft NUR auf der alten Adresse (eigenes kleines Pages-Repo, siehe LIESMICH.md). Browser-Daten gehören zur Adresse:
   Gespräche, Entwürfe, Zugangscode und Einstellungen lägen sonst nach dem Umschalten unerreichbar auf der alten Adresse.

   Der alte Name wird dabei in den mitgenommenen Daten zu „Puls“ (Groß/klein wie vorher, „Gabi Diem“ – die echte
   Praxismanagerin – bleibt): Rollen-Kennung der Antworten (rolle), Texte und Titel der Gespräche, Brain-Kennungen. Ohne das
   ließe die neue Fassung die Antworten alter Gespräche weg (sie kennt nur die Rolle „puls“). Reine Textwerte im
   localStorage (Zugangscode, Marken, Zeitstempel) bleiben Zeichen für Zeichen, wie sie sind.

   Ablauf: Daten der alten Adresse lesen (localStorage-Schlüssel mit dem alten Vorsatz, die vier IndexedDB-Datenbanken,
   sessionStorage dieses Tabs) → unsichtbares Fenster https://puls.automatilabs.de/umzug.html → Daten per postMessage (nur
   an genau diese Adresse) → dort als EIN Paket in den localStorage der neuen Adresse gelegt → Marke „umgezogen“ → Sprung
   auf https://puls.automatilabs.de/umzug.html?ziel=<Pfad+Suche+Anker>: dort, jetzt als oberste Seite, wird das Paket
   ausgepackt (nur ergänzen, nie überschreiben) und weitergeleitet. Die alten Daten bleiben als Sicherheitskopie liegen.
   Warum der Umweg über den localStorage? Safari/WebKit trennt IndexedDB eingebetteter Fenster nach der obersten Adresse –
   direkt geschrieben wären die Gespräche auf dem iPhone nie angekommen; window.name löscht WebKit beim Adresswechsel
   (beides im Test gesehen). Den localStorage teilt WebKit innerhalb derselben Website (automatilabs.de).
   Klappt etwas nicht (Zeitlimit, Speicher voll): trotzdem weiter – ohne Marke, der nächste Besuch versucht es neu. Mit
   Marke leitet ein späterer Besuch nur noch weiter und holt keine inzwischen gelöschten Gespräche zurück. */
(function () {
  "use strict";
  var ZIEL = "https://puls.automatilabs.de";
  var ALT = "gabi"; // Vorsatz der alten Fassung (bis v2.5): localStorage „gabi.…“, IndexedDB „gabi“, „gabi-demo“, „gabi-brain“ …
  var NEU = "puls";
  var DATENBANKEN = [ALT, ALT + "-demo", ALT + "-brain", ALT + "-brain-demo"];
  var MARKE_UMGEZOGEN = ALT + ".umgezogen";
  var ZEITLIMIT = 8000;
  var ziel = ZIEL + location.pathname + location.search + location.hash;
  var weg = false;

  function weiter() {
    if (weg) return;
    weg = true;
    location.replace(ziel);
  }
  var link = document.getElementById("weiter");
  if (link) link.href = ziel;

  function neuerName(name) { return NEU + name.slice(ALT.length); }

  var DIEM = "\u0000DIEM\u0000";
  function textUmbenennen(s) {
    // Brain-Persona: seit v2.7 namensneutral „s-persona“ / „sk-persona“ / Seed „persona“ (vorher mit dem alten Namen)
    return s.replace(/persona-gabi\b/g, "persona").replace(/Gabi Diem/g, DIEM).replace(/\bGabis\b/g, "Puls\u2019")
      .replace(/GABI/g, "PULS").replace(/Gabi/g, "Puls").replace(/gabi/g, "puls").split(DIEM).join("Gabi Diem");
  }
  /** Gespeicherte Daten tief umbenennen: Texte und Objekt-Schlüssel; Dateien, Daten (Date) und Binäres bleiben. */
  function umbenennen(w) {
    if (typeof w === "string") return textUmbenennen(w);
    if (Array.isArray(w)) return w.map(umbenennen);
    if (w && typeof w === "object") {
      var proto = Object.getPrototypeOf(w);
      if (proto !== Object.prototype && proto !== null) return w;
      var aus = {};
      Object.keys(w).forEach(function (k) { aus[textUmbenennen(k)] = umbenennen(w[k]); });
      return aus;
    }
    return w;
  }
  /** localStorage-Wert: JSON-Objekt/-Liste umbenennen, reine Textwerte (z. B. der Zugangscode) nie anfassen. */
  function wertUmbenennen(v) {
    if (typeof v !== "string" || !/^\s*[[{]/.test(v)) return v;
    try { return JSON.stringify(umbenennen(JSON.parse(v))); } catch (e) { return v; }
  }

  function speicherLesen(art) {
    var aus = {};
    try {
      var s = window[art];
      for (var i = 0; i < s.length; i++) {
        var k = s.key(i);
        if (k && k.indexOf(ALT + ".") === 0 && k !== MARKE_UMGEZOGEN) aus[neuerName(k)] = wertUmbenennen(s.getItem(k));
      }
    } catch (e) { /* gesperrt: nichts mitzunehmen */ }
    return aus;
  }

  /** Eine Datenbank lesen, ohne sie anzulegen: fehlt sie, bricht das Upgrade ab (dann gibt es nichts zu holen). */
  function datenbankLesen(name) {
    return new Promise(function (ok) {
      var r;
      try { r = indexedDB.open(name); } catch (e) { ok(null); return; }
      var neu = false;
      r.onupgradeneeded = function () { neu = true; try { r.transaction.abort(); } catch (e) { /* egal */ } };
      r.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); ok(null); };
      r.onblocked = function () { ok(null); };
      r.onsuccess = function () {
        var db = r.result;
        if (neu) { db.close(); ok(null); return; }
        var namen = Array.prototype.slice.call(db.objectStoreNames);
        if (!namen.length) { db.close(); ok(null); return; }
        var stores = [];
        var t;
        try { t = db.transaction(namen, "readonly"); } catch (e) { db.close(); ok(null); return; }
        namen.forEach(function (sn) {
          var s = t.objectStore(sn);
          var indizes = Array.prototype.slice.call(s.indexNames).map(function (iname) {
            var ix = s.index(iname);
            return { name: iname, keyPath: ix.keyPath, unique: ix.unique, multiEntry: ix.multiEntry };
          });
          var eintrag = { name: sn, keyPath: s.keyPath, autoIncrement: s.autoIncrement, indizes: indizes, eintraege: [] };
          stores.push(eintrag);
          var c = s.openCursor();
          c.onsuccess = function () {
            var cur = c.result;
            if (!cur) return;
            eintrag.eintraege.push({ schluessel: umbenennen(cur.primaryKey), wert: umbenennen(cur.value) });
            cur.continue();
          };
        });
        t.oncomplete = function () { db.close(); ok({ name: neuerName(name), version: db.version, stores: stores }); };
        t.onerror = t.onabort = function () { db.close(); ok(null); };
      };
    });
  }

  function leer(o) { for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) return false; return true; }

  function umziehen() {
    var umgezogen = null;
    try { umgezogen = localStorage.getItem(MARKE_UMGEZOGEN); } catch (e) { umgezogen = null; }
    if (umgezogen || typeof window.postMessage !== "function") { weiter(); return; }
    var lokal = speicherLesen("localStorage");
    var sitzung = speicherLesen("sessionStorage");
    var lesen = typeof indexedDB === "undefined" ? Promise.resolve([]) : Promise.all(DATENBANKEN.map(datenbankLesen));
    lesen.then(function (liste) {
      var datenbanken = liste.filter(function (d) { return d && d.stores.some(function (s) { return s.eintraege.length; }); });
      if (leer(lokal) && leer(sitzung) && !datenbanken.length) { weiter(); return; } // nichts da: gleich weiter
      var rahmen = document.createElement("iframe");
      rahmen.hidden = true;
      rahmen.title = "Umzug";
      rahmen.src = ZIEL + "/umzug.html";
      var uhr = setTimeout(weiter, ZEITLIMIT);
      window.addEventListener("message", function (e) {
        if (e.origin !== ZIEL || e.source !== rahmen.contentWindow || !e.data || typeof e.data !== "object") return;
        if (e.data.typ === "umzug-bereit") {
          rahmen.contentWindow.postMessage({ typ: "umzug-daten", version: 1, lokal: lokal, sitzung: sitzung, datenbanken: datenbanken }, ZIEL);
        } else if (e.data.typ === "umzug-fertig") {
          clearTimeout(uhr);
          if (!e.data.ok) { weiter(); return; } // Paket passte nicht: Daten bleiben hier, der nächste Besuch versucht es neu
          try { localStorage.setItem(MARKE_UMGEZOGEN, new Date().toISOString()); } catch (err) { /* egal */ }
          if (weg) return;
          weg = true;
          location.replace(ZIEL + "/umzug.html?ziel=" + encodeURIComponent(location.pathname + location.search + location.hash));
        }
      });
      document.body.appendChild(rahmen);
    }, weiter);
  }

  try { umziehen(); } catch (e) { weiter(); }
})();
