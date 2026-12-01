/* eslint-disable react-hooks/purity */
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Lock, LogOut, Users, Settings, Play, Pause, Zap, Medal, Star, Maximize, X, AlertTriangle, Disc, Wrench, Info, ChevronDown, BookOpen, ChevronLeft, ChevronRight, CheckCircle2, EyeOff, Flag, SquareParking, TrendingUp } from 'lucide-react';
import { db } from '../firebase';
import { doc, getDoc, onSnapshot, collection, serverTimestamp, FieldPath } from 'firebase/firestore';
import { categories } from '../data/questions';
import { checkRateLimit, formatWait, LIMITS } from '../services/rateLimit';
import { store } from '../services/store';

// Satunnainen nelinumeroinen esimerkki-PIN, joka ei ole ilmeisen heikko
// (ei toistuvia numeroita kuten 1111, ei nousevia/laskevia sarjoja kuten 1234 tai 9876).
const isWeakPin = (pin) => {
  const d = pin.split('').map(Number);
  if (d.every(x => x === d[0])) return true;
  const asc = d.every((x, i) => i === 0 || x === (d[i - 1] + 1) % 10);
  const desc = d.every((x, i) => i === 0 || x === (d[i - 1] + 9) % 10);
  return asc || desc;
};

const generateExamplePin = () => {
  const buf = new Uint32Array(1);
  let pin;
  do {
    crypto.getRandomValues(buf);
    pin = String(buf[0] % 10000).padStart(4, '0');
  } while (isWeakPin(pin));
  return pin;
};

const topicDictionary = {
  // Pääkategoriat
  "perusteet": "Tekoälyn alkeet ja käsitteet",
  "konepellin": "Teknologia, Datatiede ja Algoritmit",
  "digiturva": "Tietoturva ja Yksityisyydensuoja",
  "aivoterveys": "Hyvinvointi ja Tasapaino",
  "arjessa": "Sovellukset ja Vaikutus elämään",
  "reilu_peli": "Etiikka ja Lait",
  "kayttotaidot": "Tekoälyn käytännön soveltaminen ja Promptaus",

  // Reilu peli
  "reilu_peli_1": "Tasa-arvo, esteettömyys ja syrjinnän välttäminen",
  "reilu_peli_2": "Vastuukysymykset ja päätöksenteko",
  "reilu_peli_3": "Tekijänoikeudet ja lähteiden luvaton käyttö",
  "reilu_peli_4": "Nettietiketti, Deepfake ja valeuutiset",
  "reilu_peli_5": "Koneen ja ihmisen ero, inhimillistäminen",
  "reilu_peli_6": "Ympäristövaikutukset ja energiankulutus",
  "reilu_peli_7": "Kertaus ja tasokoe (Etiikka)",

  // Konepellin alla
  "konepellin_1": "Datan kerääminen, laatu ja massadata",
  "konepellin_2": "Algoritmien peruskäsitteet ja logiikka",
  "konepellin_3": "Koneoppiminen ja mallien kouluttaminen",
  "konepellin_4": "Neuroverkot ja ihmisaivojen jäljittely",
  "konepellin_5": "Kuvantunnistus ja analytiikka",
  "konepellin_6": "Vinoumat datassa ja harhaisuus (Bias)",
  "konepellin_7": "Kertaus ja tasokoe (Teknologia)",

  // Digiturva
  "digiturva_1": "Salasanat ja vahva tunnistautuminen",
  "digiturva_2": "Yksityisyydensuoja ja omat tiedot",
  "digiturva_3": "Tietojenkalastelu (Phishing)",
  "digiturva_4": "Haittaohjelmat ja virukset",
  "digiturva_5": "Some-huijaukset ja valeprofiilit",
  "digiturva_6": "Kiusaaminen ja häirintä (Turvataidot)",
  "digiturva_7": "Kertaus ja tasokoe (Turvallisuus)",

  // Aivoterveys
  "aivoterveys_1": "Ruutuaika ja tauotus",
  "aivoterveys_2": "Unen merkitys oppimiselle",
  "aivoterveys_3": "Ikärajat ja haitallinen sisältö",
  "aivoterveys_4": "Ulkoilu ja liikunta",
  "aivoterveys_5": "Aito sosiaalinen vuorovaikutus",
  "aivoterveys_6": "Keskittymiskyky ja häiriötekijät",
  "aivoterveys_7": "Kertaus ja tasokoe (Hyvinvointi)",

  // Arjessa
  "arjessa_1": "Älypuhelimet ja virtuaaliavustajat",
  "arjessa_2": "Somen ja videoiden suosittelualgoritmit",
  "arjessa_3": "Pelien tekoäly ja botit",
  "arjessa_4": "Älylaitteet koulussa ja kotona",
  "arjessa_5": "Kielenkääntäjät",
  "arjessa_6": "Arkipäivän rutiinien automatisointi",
  "arjessa_7": "Kertaus ja tasokoe (Sovellukset)",

  // Perusteet
  "perusteet_1": "Mitä tekoäly tarkoittaa",
  "perusteet_2": "Tekoälyn älykkyys vs. Ihmisen luovuus",
  "perusteet_3": "Tekoäly vs. perinteinen koodi",
  "perusteet_4": "Tekoälyn rajoitteet ja virheet",
  "perusteet_5": "Tekoälyn historia ja kehitys",
  "perusteet_6": "Yleiset harhaluulot (myytinmurtajat)",
  "perusteet_7": "Kertaus ja tasokoe (Perusteet)",

  // Käyttötaidot
  "kayttotaidot_1": "Kehotteiden (prompts) kirjoittaminen",
  "kayttotaidot_2": "Lähdekritiikki ja tiedon arviointi",
  "kayttotaidot_3": "Iterointi ja tulosten parantelu",
  "kayttotaidot_4": "Tekoäly ideointityökaluna",
  "kayttotaidot_5": "Oikean palvelun valitseminen",
  "kayttotaidot_6": "Tekoälyn etiikka koulutehtävissä",
  "kayttotaidot_7": "Finaali ja loppukoe"
};

const getTopic = (id) => topicDictionary[id] || "";



const TEACHER_SESSION_KEY = 'aivan_teacher_session';
// Palkinnon lähettämisen jälkeen napit ovat hetken pois käytöstä, ettei kipinöitä lähde vahingossa monta kertaa.
const GIFT_COOLDOWN_MS = 1000;
const GIFT_NOTICE_MS = 4000;
const BOOST_NAMES = { red: 'Yritä uudelleen', yellow: 'Poisto', green: 'Vaihto' };

export default function TeacherDashboard() {
  const navigate = useNavigate();
  // Avoin oppitunti säilyy sivun päivityksen yli, mutta vain tässä välilehdessä (sessionStorage).
  // Välilehden sulkeminen tai Päävalikkoon poistuminen unohtaa sen, jolloin paluu vaatii PIN-koodin.
  const [savedTeacherSession] = useState(() => {
      try { return JSON.parse(sessionStorage.getItem(TEACHER_SESSION_KEY)) || {}; } catch { return {}; }
  });
  const [sessionCode, setSessionCode] = useState(savedTeacherSession.code || '');
  const [requireTutorial, setRequireTutorial] = useState(true);
  const [sessionData, setSessionData] = useState(null);
  const [pauseBusy, setPauseBusy] = useState(false);
  const [players, setPlayers] = useState([]);
  const [hiddenPlayers, setHiddenPlayers] = useState({});

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
      const timer = setInterval(() => setNow(Date.now()), 10000);
      return () => clearInterval(timer);
  }, []);

  // Sama sääntö kuin oppilaiden ruuduilla: vanhentunut tauko näkyy vapautettuna. `now` päivittyy 10 s välein.
  // Parkkeerattu luokka ei vapaudu itsestään.
  const sessionStatus = !sessionData ? 'active'
      : store.isClassParked(sessionData) ? 'parked'
      : store.isClassPaused(sessionData) ? 'paused' : 'active';

  const isOnline = (p) => {
      const pingTime = p.lastPing?.toMillis?.() || p.lastPing?.seconds * 1000 || p.lastUpdate?.toMillis?.() || p.lastUpdate?.seconds * 1000 || 0;
      return (now - pingTime) < 65000;
  };
  
  // Piilotettu oppilas palaa listalle, jos hän on ollut yhteydessä piilottamisen jälkeen
  const isHidden = (p) => {
      const hiddenAt = hiddenPlayers[p.id];
      if (!hiddenAt) return false;
      const hiddenMillis = hiddenAt.toMillis?.() || hiddenAt.seconds * 1000 || now;
      const pingTime = p.lastPing?.toMillis?.() || p.lastPing?.seconds * 1000 || p.lastUpdate?.toMillis?.() || p.lastUpdate?.seconds * 1000 || 0;
      return pingTime <= hiddenMillis;
  };

  const visiblePlayers = players.filter(p => !isHidden(p));

  const sortedPlayers = [...visiblePlayers].sort((a, b) => {
      const aOnline = isOnline(a);
      const bOnline = isOnline(b);
      if (aOnline === bOnline) return a.id.localeCompare(b.id);
      return aOnline ? -1 : 1;
  });

  const [resumeCode, setResumeCode] = useState('');
  const [showFullscreen, setShowFullscreen] = useState(false);

  // Protection / Error state
  const [errorMsg, setErrorMsg] = useState('');
  
  // PIN protection
  const [newPin, setNewPin] = useState('');
  const [examplePin] = useState(generateExamplePin);
  const [resumePin, setResumePin] = useState('');
  // Avoimen oppitunnin avain, jonka palvelin antaa oikealla PIN-koodilla.
  // Jokainen opettajan kirjoitus tietokantaan todistetaan sillä (store.teacherBatch).
  const [sessionToken, setSessionToken] = useState(savedTeacherSession.token || '');

  useEffect(() => {
      if (sessionCode && sessionToken) {
          sessionStorage.setItem(TEACHER_SESSION_KEY, JSON.stringify({ code: sessionCode, token: sessionToken }));
      } else {
          sessionStorage.removeItem(TEACHER_SESSION_KEY);
      }
  }, [sessionCode, sessionToken]);
  
  const [confirmModal, setConfirmModal] = useState(null);
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(true);
  const [rightSidebarOpen, setRightSidebarOpen] = useState(true);
  const [activeCategoryIndex, setActiveCategoryIndex] = useState(0);
  const [expandedStudents, setExpandedStudents] = useState({});
  
  const toggleStudent = (id) => {
    setExpandedStudents(prev => ({ ...prev, [id]: !prev[id] }));
  };
  
  const createSession = async () => {
      if (newPin.length < 4) {
          setErrorMsg('Kirjoita vähintään 4-numeroinen PIN-koodi ensin.');
          return;
      }
      const rl = checkRateLimit('createSession', LIMITS.createSession.max, LIMITS.createSession.windowMs);
      if (!rl.ok) {
          setErrorMsg(`Olet luonut useita luokkia lyhyessä ajassa. Odota ${formatWait(rl.waitSeconds)} tai palauta aiempi tunti oikealta.`);
          return;
      }
      setErrorMsg('Luodaan luokkaa...');

      // Palvelin arpoo luokkakoodin, tallentaa PIN-koodin piiloon ja palauttaa luokan avaimen.
      const { status, data } = await store.teacherApi('create', { pin: newPin, requireTutorial });
      if (status === 200 && data.code && data.token) {
          setSessionToken(data.token);
          setSessionData(null);
          setErrorMsg('');
          setSessionCode(data.code);
      } else if (status === 429) {
          setErrorMsg(`Palvelussa on juuri nyt ruuhkaa. Odota ${formatWait(data.waitSeconds || 60)} ja yritä uudelleen.`);
      } else if (status === 400) {
          setErrorMsg('PIN-koodissa pitää olla 4–32 merkkiä.');
      } else {
          setErrorMsg('Luokan luominen epäonnistui. Tarkista verkkoyhteys ja yritä uudelleen.');
      }
  };

  const resumeExistingSession = async () => {
      if (resumeCode.length < 6 || resumePin.length < 4) {
          setErrorMsg('Täytä koodi ja PIN.');
          return;
      }
      const rl = checkRateLimit('resumeSession', LIMITS.resumeSession.max, LIMITS.resumeSession.windowMs);
      if (!rl.ok) {
          setErrorMsg(`Liian monta yritystä. Odota ${formatWait(rl.waitSeconds)} ja yritä uudelleen.`);
          return;
      }
      setErrorMsg('Yhdistetään...');
      const code = resumeCode.toUpperCase();
      
      try {
          const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Firebase timeout')), 5000));
          const docSnap = await Promise.race([getDoc(doc(db, "class_sessions", code)), timeoutPromise]);
          
          if (!docSnap.exists()) {
              setErrorMsg('Huonekoodia ei löydy. Tarkista koodi.');
              return;
          }
          const data = docSnap.data();
          if (data.status === 'ended') {
              setErrorMsg('Tämä luokka on suljettu pysyvästi, eikä sitä voi enää jatkaa. Luo uusi oppitunti.');
              return;
          }
          // PIN tarkistetaan palvelimella. Liian monen väärän yrityksen jälkeen luokka lukitaan hetkeksi.
          const { status, data: auth } = await store.teacherApi('login', { code, pin: resumePin });
          if (status === 403) { setErrorMsg('Väärä PIN-koodi.'); return; }
          if (status === 404) { setErrorMsg('Huonekoodia ei löydy. Tarkista koodi.'); return; }
          if (status === 429) { setErrorMsg(`Tähän luokkaan on syötetty liian monta väärää PIN-koodia. Odota ${formatWait(auth.waitSeconds || 900)} ja yritä uudelleen.`); return; }
          if (status !== 200 || !auth.token) { setErrorMsg('Yhteys epäonnistui. Tarkista verkkoyhteys ja yritä uudelleen.'); return; }
          setSessionToken(auth.token);
          setErrorMsg('');
          // Jos tällä laitteella on kokeiltu samaa luokkaa oppilaana, poistetaan oppilastunnus,
          // jottei käsijarru peitä opettajan omaa näkymää, kun hän palaa päävalikkoon.
          if (store.getClassroomCode() === code) store.setClassroomCode(null);
          setSessionCode(code);
      } catch (err) {
          console.error(err);
          setErrorMsg('Yhteys epäonnistui - verkko estää yhteyden (Firebase timeout).');
      }
  }
  
  const endSession = async () => {
      setConfirmModal({
          title: 'Suljetaanko luokka pysyvästi?',
          text: 'VAROITUS: Tätä ei voi perua!\n\n• Luokka suljetaan lopullisesti, eikä sitä voi enää avata.\n• Kaikki oppilaat poistetaan luokasta heti, etkä näe enää heidän edistymistään.\n• Luokan peliä ei voi jatkaa: kun oppilaat liittyvät uudelle oppitunnille, he aloittavat pelin täysin alusta.\n\nJos haluat vain lopettaa tämän tunnin ja jatkaa myöhemmin, älä sulje luokkaa. Paina sen sijaan Parkkeeraa auto ja poistu yläreunan Päävalikkoon-napista.',
          confirmText: 'Sulje luokka pysyvästi',
          confirmColor: '#dc2626',
          onConfirm: async () => {
              if (sessionCode) {
                  try {
                      await store.teacherBatch(sessionCode, sessionToken, (batch) => {
                          batch.update(doc(db, "class_sessions", sessionCode), { status: 'ended', pausedAt: null });
                      });
                  } catch (err) {
                      console.error(err);
                      alert('Oppitunnin päättäminen epäonnistui. Tarkista verkkoyhteys ja yritä uudelleen.');
                      setConfirmModal(null);
                      return;
                  }
              }
              setSessionCode('');
              setPlayers([]);
              setConfirmModal(null);
          }
      });
  };

  // Käsijarru (vanhenee 3 h kuluttua) ja parkkeeraus (ei vanhene). Kummastakin vapautetaan samalla napilla.
  const togglePause = () => setClassStatus(sessionStatus === 'active' ? 'paused' : 'active');
  const toggleParking = () => setClassStatus(sessionStatus === 'parked' ? 'active' : 'parked');
  // Napin päälle hiirellä tuleva ohje: mitä nappi tekee ja miten käsijarru ja parkkeeraus eroavat.
  const pauseTitle = sessionStatus === 'active'
      ? 'Käsijarru: pysäyttää kaikkien oppilaiden pelit lyhyeksi ajaksi, esimerkiksi ohjeiden ajaksi. Vapautuu itsestään 3 tunnin kuluttua, jos unohtuu päälle. Jos pelin pitää pysyä pysähdyksissä pidempään, käytä Parkkeeraa auto -nappia.'
      : sessionStatus === 'parked'
          ? 'Käynnistä auto: oppilaiden pelit jatkuvat. Parkkeeraus ei vapaudu itsestään, vaan vain tästä napista tai sulkemalla luokan pysyvästi.'
          : 'Vapauta pelit: oppilaiden pelit jatkuvat. Käsijarru vapautuisi muuten itsestään 3 tunnin kuluttua.';
  const parkingTitle = 'Parkkeeraa auto: pysäyttää kaikkien oppilaiden pelit, kunnes painat Käynnistä auto. Sopii tunnin lopetukseen: oppilaat eivät voi jatkaa ennen seuraavaa tuntia. Toisin kuin käsijarru, parkkeeraus ei vapaudu itsestään 3 tunnin kuluttua.';
  const setClassStatus = async (newStatus) => {
      if (!sessionCode || pauseBusy) return;
      setPauseBusy(true);
      try {
          // pausedAt kertoo oppilaiden ruuduille, milloin tauko alkoi. Unohdettu tauko vanhenee itsestään.
          await store.teacherBatch(sessionCode, sessionToken, (batch) => {
              batch.update(doc(db, "class_sessions", sessionCode), { status: newStatus, pausedAt: newStatus === 'active' ? null : serverTimestamp() });
          });
      } catch (err) {
          console.error(err);
          alert('Käsijarrun vaihtaminen epäonnistui. Tarkista verkkoyhteys ja yritä uudelleen.');
      }
      setPauseBusy(false);
  };
  
  // Oppilaskohtainen käsijarru ja merkintä (keltainen reunus oppilaan ruudulla, josta opettaja löytää hänet luokassa).
  const [playerBusy, setPlayerBusy] = useState({});
  const updatePlayer = async (nickname, fields, errorText) => {
      if (!sessionCode || playerBusy[nickname]) return;
      setPlayerBusy(b => ({ ...b, [nickname]: true }));
      try {
          await store.teacherBatch(sessionCode, sessionToken, (batch) => {
              batch.update(doc(db, "class_sessions", sessionCode, "players", nickname), fields);
          });
      } catch (err) {
          console.error(err);
          alert(errorText);
      }
      setPlayerBusy(b => ({ ...b, [nickname]: false }));
  };
  const togglePlayerPause = (p) => updatePlayer(p.id,
      { teacherPausedAt: store.isPlayerPaused(p) ? null : serverTimestamp() },
      'Oppilaan käsijarrun vaihtaminen epäonnistui. Tarkista verkkoyhteys ja yritä uudelleen.');
  const togglePlayerMark = (p) => updatePlayer(p.id,
      { teacherMarked: !p.teacherMarked },
      'Oppilaan merkitseminen epäonnistui. Tarkista verkkoyhteys ja yritä uudelleen.');

  const hidePlayer = (nickname) => {
      setConfirmModal({
          title: 'Poista oppilas listalta?',
          text: `Oppilas "${nickname}" piilotetaan luokan seurannasta.\n\nTämä on tarkoitettu ylimääräisten tai vahingossa luotujen tunnusten siivoamiseen. Oppilaan tietoja ei poisteta. Jos oppilas on yhä pelissä tai kirjautuu myöhemmin uudelleen samalla tunnuksella, hän palaa listalle automaattisesti.`,
          confirmText: 'Poista listalta',
          confirmColor: '#dc2626',
          onConfirm: async () => {
              setConfirmModal(null);
              if (!sessionCode) return;
              try {
                  await store.teacherBatch(sessionCode, sessionToken, (batch) => {
                      batch.update(doc(db, "class_sessions", sessionCode), new FieldPath('hiddenPlayers', nickname), serverTimestamp());
                  });
              } catch (err) {
                  console.error(err);
                  alert('Oppilaan poistaminen listalta epäonnistui. Tarkista verkkoyhteys ja yritä uudelleen.');
              }
          }
      });
  };

  // Palkinnot kirjoitetaan opettajan erässä. Säännöt sallivat erää kohti enintään 20 dokumenttitarkistusta,
  // joten koko luokan palkinnot lähetetään 15 oppilaan erissä.
  // giftLock estää kaksoisklikkauksen jo ennen kuin napit ehtivät piirtyä pois käytöstä.
  const giftLock = useRef(false);
  const [giftBusy, setGiftBusy] = useState(false);
  const [giftNotice, setGiftNotice] = useState(null);
  useEffect(() => {
      if (!giftNotice) return;
      const timer = setTimeout(() => setGiftNotice(null), GIFT_NOTICE_MS);
      return () => clearTimeout(timer);
  }, [giftNotice]);

  const giveGifts = async (targets, field, makeGift, what, toAll = false) => {
      if (!sessionCode || giftLock.current || targets.length === 0) return;
      giftLock.current = true;
      setGiftBusy(true);
      setGiftNotice(null);
      const tid = Date.now();
      const offline = targets.filter(p => !isOnline(p)).length;
      try {
          for (let i = 0; i < targets.length; i += 15) {
              const chunk = targets.slice(i, i + 15);
              await store.teacherBatch(sessionCode, sessionToken, (batch) => {
                  chunk.forEach(p => batch.set(doc(db, "class_sessions", sessionCode, "players", p.id), { [field]: makeGift(tid + '_' + p.id, p) }, { merge: true }));
              });
          }
          let detail = '';
          if (offline > 0) {
              detail = !toAll
                  ? 'Oppilas on offline-tilassa ja saa palkinnon, kun palaa peliin.'
                  : offline === 1
                      ? '1 oppilas on offline-tilassa ja saa palkinnon, kun palaa peliin.'
                      : `${offline} oppilasta on offline-tilassa. He saavat palkinnon, kun palaavat peliin.`;
          }
          const receiver = !toAll
              ? `oppilaalle ${targets[0].id}`
              : `koko luokalle (${targets.length} ${targets.length === 1 ? 'oppilas' : 'oppilasta'})`;
          setGiftNotice({ id: tid, title: `Lähetetty: ${what} ${receiver}`, detail });
      } catch (err) {
          console.error(err);
          alert('Palkinnon lähettäminen epäonnistui. Tarkista verkkoyhteys ja yritä uudelleen.');
      }
      setTimeout(() => { giftLock.current = false; setGiftBusy(false); }, GIFT_COOLDOWN_MS);
  };
  // Offline-oppilaan lunastamaton kipinälahja lasketaan mukaan uuteen, ettei uusi lahja korvaa vanhaa.
  const sparkGift = (amount) => (id, p) => ({ amount: amount + (!isOnline(p) ? p.teacherGift?.amount || 0 : 0), id });
  const boostGift = (color, amount) => (id) => ({ color, amount, id });
  const giveSparks = (p, amount) => giveGifts([p], 'teacherGift', sparkGift(amount), `+${amount} kipinää`);
  const giveBoost = (p, color, amount) => giveGifts([p], 'teacherBoostsGift', boostGift(color, amount), `+${amount} ${BOOST_NAMES[color]}`);
  const giveSparksToAll = (amount) => giveGifts(visiblePlayers, 'teacherGift', sparkGift(amount), `+${amount} kipinää`, true);
  const giveBoostToAll = (color, amount) => giveGifts(visiblePlayers, 'teacherBoostsGift', boostGift(color, amount), `+${amount} ${BOOST_NAMES[color]}`, true);

  useEffect(() => {
      if (!sessionCode) return;
      
      // Listen to players
      const unsubscribe = onSnapshot(collection(db, "class_sessions", sessionCode, "players"), (snapshot) => {
          const list = [];
          snapshot.forEach(doc => {
              list.push({ id: doc.id, ...doc.data() });
          });
          
          list.sort((a,b) => a.id.localeCompare(b.id));
          setPlayers(list);
      });
      
      return () => unsubscribe();
  }, [sessionCode]);

  useEffect(() => {
      if (!sessionCode) return;
      
      const unsubStatus = onSnapshot(doc(db, "class_sessions", sessionCode), (docSnap) => {
          if (docSnap.exists() && docSnap.data().status !== 'ended') {
             setSessionData(docSnap.data());
             setHiddenPlayers(docSnap.data().hiddenPlayers || {});
          } else {
             // Luokka on suljettu (esim. toisessa välilehdessä) tai sitä ei ole: takaisin kirjautumiseen.
             setSessionData(null);
             setSessionCode('');
             setSessionToken('');
          }
      });
      return () => unsubStatus();
  }, [sessionCode]);

  return (
    <div className="animate-fade-in" style={{ padding: 'clamp(0.8rem, 2.5vh, 2.5rem) clamp(1rem, 2vw, 2rem)', boxSizing: 'border-box', margin: '0 auto', width: '100%', minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'linear-gradient(135deg, #f0f4f8 0%, #d9e2ec 100%)' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', width: '100%', flexGrow: 1, display: 'flex', flexDirection: 'column' }}>

        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'clamp(0.8rem, 2.5vh, 2.5rem)', flexWrap: 'wrap', gap: '1rem', background: 'rgba(255, 255, 255, 0.7)', backdropFilter: 'blur(16px)', padding: 'clamp(0.7rem, 1.8vh, 1.5rem) clamp(1.2rem, 2.5vw, 2.5rem)', borderRadius: '24px', border: '1px solid rgba(255, 255, 255, 0.4)', boxShadow: '0 8px 32px rgba(0,0,0,0.05)' }}>
           <div style={{ display: 'flex', alignItems: 'center', gap: '1.2rem' }}>
              <div>
                  <h1 style={{ margin: 0, fontSize: 'clamp(1.8rem, 4vh, 2.5rem)', fontFamily: 'var(--font-display)', color: '#0f172a', letterSpacing: '-0.5px' }}>Komentokeskus</h1>
                  <p style={{ margin: '0.1rem 0 0 0', color: '#64748b', fontSize: 'clamp(0.9rem, 1.9vh, 1.1rem)', fontWeight: 500 }}>Opettajan hallintapaneeli</p>
              </div>
           </div>
           
           <button onClick={() => {
                 setConfirmModal({
                     title: 'Siirry Päävalikkoon',
                     text: `Voit myöhemmin palata takaisin tähän oppituntiin päävalikosta.\n\nMUISTA: Tarvitset oppitunnin palauttamiseen SEKÄ luokkakoodin (${sessionCode}) ETTÄ asettamasi PIN-koodin! Ota ne molemmat nyt huolella talteen.\n\n${sessionStatus === 'parked'
                         ? 'Auto on parkissa: oppilaiden pelit pysyvät pysähdyksissä, kunnes palaat ja painat Käynnistä auto.'
                         : sessionStatus === 'paused'
                             ? 'Käsijarru on päällä: oppilaiden pelit pysyvät pysähdyksissä, kunnes vapautat ne tai 3 tuntia on kulunut. Jos oppilaat eivät saa jatkaa ennen seuraavaa tuntia, parkkeeraa auto ennen poistumista.'
                             : 'Oppilaiden peli jatkuu taustalla. Jos oppilaat eivät saa jatkaa ennen seuraavaa tuntia, parkkeeraa auto ennen poistumista.'}`,
                     confirmText: 'Palaa Päävalikkoon',
                     confirmColor: '#3b82f6',
                     onConfirm: () => {
                         // Unohdetaan avain, jottei kuka tahansa samalla koneella pääse paneeliin ilman PIN-koodia.
                         sessionStorage.removeItem(TEACHER_SESSION_KEY);
                         navigate('/lobby');
                     }
                 });
             }} style={{ padding: '0.8rem 1.5rem', background: 'rgba(255, 255, 255, 0.5)', border: '1px solid rgba(0,0,0,0.05)', borderRadius: '14px', color: '#475569', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 10px rgba(0,0,0,0.03)' }} onMouseOver={e=>{e.currentTarget.style.background='white'; e.currentTarget.style.transform='translateY(-2px)'}} onMouseOut={e=>{e.currentTarget.style.background='rgba(255, 255, 255, 0.5)'; e.currentTarget.style.transform='translateY(0)'}}>
               <LogOut size={20} /> Päävalikkoon
           </button>
        </div>

        {!sessionCode ? (
            <div className="teacher-start">
                {/* Uusi oppitunti */}
                <section className="teacher-start__card">
                    <div className="teacher-start__head">
                        <div className="teacher-start__icon teacher-start__icon--blue"><Users size={28} color="#0284c7" /></div>
                        <div>
                            <h2>Uusi oppitunti</h2>
                            <p>Hallitse luokkaa ja jaa Kipinöitä reaaliajassa.</p>
                        </div>
                    </div>

                    <label className="teacher-start__label" htmlFor="new-pin">
                        <Lock size={16} color="#3b82f6" /> Valitse oppitunnille PIN-koodi <span>(väh. 4 merkkiä)</span>
                    </label>
                    <input
                        id="new-pin"
                        className="teacher-start__input"
                        type="password"
                        placeholder={`Esim. ${examplePin}`}
                        value={newPin}
                        maxLength={8}
                        onChange={e => { setNewPin(e.target.value); setErrorMsg(''); }}
                    />

                    {/* Myönteinen vinkki varoituksen sijaan: kerrotaan, mitä hyötyä talteen ottamisesta on. */}
                    <div className="teacher-start__tip">
                        <Info size={18} color="#0369a1" style={{ flexShrink: 0, marginTop: '1px' }} />
                        <div><strong>Vinkki:</strong> Kirjoita PIN ja luokan koodi muistiin. Niillä jatkat tuntia myöhemmin mistä tahansa laitteesta.</div>
                    </div>

                    <label className="teacher-start__check" htmlFor="tut">
                        <input type="checkbox" id="tut" checked={requireTutorial} onChange={e => setRequireTutorial(e.target.checked)} />
                        <span><strong>Opastus ensikertalaisille</strong> Uudet oppilaat käyvät pikaoppaan läpi.</span>
                    </label>

                    <button type="button" className="teacher-start__btn teacher-start__btn--blue" onClick={createSession}>
                        Perusta luokka
                    </button>
                </section>

                {/* Palauta istunto */}
                <section className="teacher-start__card">
                    <div className="teacher-start__head">
                        <div className="teacher-start__icon teacher-start__icon--green"><Lock size={28} color="#059669" /></div>
                        <div>
                            <h2>Palauta istunto</h2>
                            <p>Jatka aiemmin aloitettua oppituntia.</p>
                        </div>
                    </div>

                    <label className="teacher-start__label" htmlFor="resume-code">Oppitunnin koodi</label>
                    <input
                        id="resume-code"
                        className="teacher-start__input teacher-start__input--code"
                        type="text"
                        placeholder="Esim. A8X1K9"
                        value={resumeCode}
                        maxLength={6}
                        onChange={(e) => { setResumeCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); setErrorMsg(''); }}
                    />

                    <label className="teacher-start__label" htmlFor="resume-pin">Oppitunnin PIN-koodi</label>
                    <input
                        id="resume-pin"
                        className="teacher-start__input teacher-start__input--code"
                        type="password"
                        placeholder="PIN"
                        value={resumePin}
                        maxLength={8}
                        onChange={(e) => { setResumePin(e.target.value); setErrorMsg(''); }}
                    />

                    <button type="button" className="teacher-start__btn teacher-start__btn--green" onClick={resumeExistingSession} disabled={resumeCode.length < 6 || resumePin.length < 4}>
                        Palauta istunto
                    </button>
                </section>

                {errorMsg && (
                    // "Luodaan..." ja "Yhdistetään..." ovat tilaviestejä, eivät virheitä.
                    errorMsg.endsWith('...') ? (
                        <div className="teacher-start__msg teacher-start__msg--info">{errorMsg}</div>
                    ) : (
                        <div className="teacher-start__msg teacher-start__msg--error animate-shake">
                            <AlertTriangle size={18} color="#dc2626" style={{ flexShrink: 0 }} /> {errorMsg}
                        </div>
                    )
                )}
            </div>
        ) : (
            <div style={{ display: 'grid', gridTemplateColumns: `${leftSidebarOpen ? 'minmax(320px, 1fr)' : '80px'} minmax(400px, 2.5fr) ${rightSidebarOpen ? 'minmax(320px, 1.2fr)' : '80px'}`, gap: '2rem', alignItems: 'start', transition: 'grid-template-columns 0.3s ease-in-out' }}>
                
                {/* Sidebar */}
                <div style={{ position: 'relative', background: 'rgba(255, 255, 255, 0.85)', backdropFilter: 'blur(16px)', padding: leftSidebarOpen ? '5rem 1.5rem 1.5rem 1.5rem' : '6rem 1rem 1.5rem 1rem', borderRadius: '32px', border: '1px solid rgba(255, 255, 255, 0.6)', boxShadow: '0 20px 50px rgba(0,0,0,0.08)', display: 'flex', flexDirection: 'column', gap: leftSidebarOpen ? '2.5rem' : '1.5rem', transition: 'all 0.3s', overflow: 'hidden' }}>
                    
                    <button onClick={() => setLeftSidebarOpen(!leftSidebarOpen)} title={leftSidebarOpen ? "Piilota sivupalkki" : "Näytä sivupalkki"} style={{ position: 'absolute', top: '24px', right: leftSidebarOpen ? '24px' : 'auto', left: leftSidebarOpen ? 'auto' : '50%', transform: leftSidebarOpen ? 'none' : 'translateX(-50%)', background: '#f8fafc', border: '2px solid #bae6fd', borderRadius: '50%', padding: 0, width: '40px', minWidth: '40px', height: '40px', minHeight: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#0284c7', boxShadow: '0 4px 10px rgba(2, 132, 199, 0.15)', zIndex: 10, transition: 'all 0.2s' }} onMouseOver={e=>e.currentTarget.style.transform=leftSidebarOpen ? 'scale(1.1)' : 'translateX(-50%) scale(1.1)'} onMouseOut={e=>e.currentTarget.style.transform=leftSidebarOpen ? 'none' : 'translateX(-50%)'}>
                        {leftSidebarOpen ? <ChevronLeft size={24} /> : <ChevronRight size={24} />}
                    </button>

                    {leftSidebarOpen ? (
                        <>
                    <div>
                      <h3 style={{ margin: '0 0 0.8rem 0', color: '#64748b', textTransform: 'uppercase', fontSize: '0.9rem', letterSpacing: '2px', textAlign: 'center', fontWeight: 'bold' }}>Liittymiskoodi</h3>
                      <div style={{ position: 'relative', background: '#e0f2fe', border: '2px solid #bae6fd', padding: '1.2rem 1rem', borderRadius: '24px', fontSize: 'clamp(1.8rem, 3vw, 2.5rem)', fontFamily: 'monospace', textAlign: 'center', fontWeight: '900', letterSpacing: '2px', color: '#0369a1', boxShadow: 'inset 0 4px 10px rgba(3, 105, 161, 0.05)', wordBreak: 'break-all' }}>
                          {sessionCode}
                          <button onClick={() => setShowFullscreen(true)} title="Näytä koko ruudulla" style={{ position: 'absolute', top: '-12px', right: '-12px', background: 'white', border: '2px solid #bae6fd', color: '#0369a1', borderRadius: '20px', padding: '0.3rem 0.8rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', cursor: 'pointer', boxShadow: '0 8px 15px rgba(2, 132, 199, 0.15)', fontWeight: 'bold', fontSize: '0.8rem', transition: 'transform 0.2s' }} onMouseOver={e=>e.currentTarget.style.transform='scale(1.05)'} onMouseOut={e=>e.currentTarget.style.transform='scale(1)'}>
                              <Maximize size={14} /> LAAJENNA
                          </button>
                      </div>
                    </div>
                    
                    <hr style={{ borderColor: '#e2e8f0', margin: 0 }} />

                    <div>
                      <h3 style={{ margin: '0 0 1rem 0', color: '#64748b', textTransform: 'uppercase', fontSize: '0.9rem', letterSpacing: '2px', fontWeight: 'bold' }}>Luokan Hallinta</h3>
                      <button 
                         onClick={togglePause}
                         title={pauseTitle}
                         style={{ 
                            background: sessionStatus === 'active' ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)' : 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)', 
                            color: 'white',
                            padding: '1.2rem', 
                            width: '100%', 
                            fontSize: '1.2rem',
                            fontWeight: 'bold',
                            border: 'none',
                            borderRadius: '16px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.8rem',
                            boxShadow: sessionStatus === 'active' ? '0 10px 25px rgba(16, 185, 129, 0.3)' : '0 10px 25px rgba(245, 158, 11, 0.3)',
                            transition: 'all 0.3s'
                         }}
                         onMouseOver={e=>e.currentTarget.style.transform='translateY(-2px)'}
                         onMouseOut={e=>e.currentTarget.style.transform='translateY(0)'}
                      >
                          {sessionStatus === 'active' ? (
                              <><Pause size={24} color="white" strokeWidth={2.5} /> Vedä käsijarru</>
                          ) : sessionStatus === 'parked' ? (
                              <><Play size={24} color="white" strokeWidth={2.5} /> Käynnistä auto</>
                          ) : (
                              <><Play size={24} color="white" strokeWidth={2.5} /> Vapauta pelit</>
                          )}
                      </button>
                      <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '0.5rem 0 0 0', lineHeight: 1.4 }}>
                          {sessionStatus === 'active'
                              ? 'Lyhyt tauko, esim. ohjeiden ajaksi. Vapautuu itsestään 3 tunnin kuluttua.'
                              : sessionStatus === 'parked'
                                  ? 'Auto on parkissa. Oppilaat jatkavat vasta, kun painat tätä.'
                                  : 'Käsijarru on päällä. Vapautuu itsestään 3 tunnin kuluttua.'}
                      </p>
                      {sessionStatus !== 'parked' && (
                          <>
                          <button
                             onClick={toggleParking}
                             title={parkingTitle}
                             style={{ marginTop: '1rem', background: '#f8fafc', border: '2px solid #cbd5e1', color: '#1e3a8a', padding: '0.9rem', width: '100%', fontSize: '1.05rem', fontWeight: 'bold', borderRadius: '16px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem' }}
                          >
                              <SquareParking size={22} strokeWidth={2.5} /> Parkkeeraa auto
                          </button>
                          <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '0.5rem 0 0 0', lineHeight: 1.4 }}>
                              Pysäyttää pelit, kunnes käynnistät auton. Ei vapaudu itsestään.
                          </p>
                          </>
                      )}
                    </div>

                    <div style={{ background: '#f0f9ff', border: '1px solid #bae6fd', borderRadius: '16px', padding: '1rem 1.1rem', color: '#0c4a6e', fontSize: '0.9rem', lineHeight: 1.5 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 'bold', marginBottom: '0.4rem' }}><Info size={18} /> Näin lopetat tunnin</div>
                      <ol style={{ margin: 0, paddingLeft: '1.2rem' }}>
                          <li>Paina <strong>Parkkeeraa auto</strong>, jos oppilaat eivät saa jatkaa ennen seuraavaa tuntia.</li>
                          <li>Ota talteen luokkakoodi <strong>{sessionCode}</strong> ja PIN-koodisi.</li>
                          <li>Poistu yläreunan <strong>Päävalikkoon</strong>-napista.</li>
                      </ol>
                      <div style={{ marginTop: '0.4rem' }}>Seuraavalla tunnilla palaa samalla koodilla ja PIN-koodilla ja paina <strong>Käynnistä auto</strong>. Oppilaat jatkavat siitä, mihin jäivät.</div>
                    </div>

                    <div style={{ marginTop: 'auto', paddingTop: '2rem' }}>
                      <button onClick={endSession} title="Sulkee luokan lopullisesti. Luokkaa ei voi avata uudelleen ja oppilaat aloittavat uudella oppitunnilla alusta." style={{ background: '#f8fafc', border: '2px solid #fecaca', color: '#dc2626', padding: '0.8rem', width: '100%', borderRadius: '16px', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', transition: 'all 0.2s' }} onMouseOver={e=>{e.currentTarget.style.background='#fef2f2'}} onMouseOut={e=>{e.currentTarget.style.background='#f8fafc'}}>
                          <AlertTriangle size={18} /> Sulje luokka pysyvästi
                      </button>
                      <p style={{ fontSize: '0.8rem', color: '#b91c1c', margin: '0.5rem 0 0 0', lineHeight: 1.4 }}>
                          Vain kun koko kurssi on ohi. Luokkaa ei voi enää avata ja oppilaat aloittavat uudella oppitunnilla alusta.
                      </p>
                    </div>
                        </>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', margin: 'auto 0', gap: '3rem' }}>
                            <div style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', fontWeight: '900', color: '#0369a1', letterSpacing: '4px', fontSize: '1.5rem', fontFamily: 'monospace' }}>
                                {sessionCode}
                            </div>
                            <button onClick={togglePause} title={pauseTitle} style={{ background: sessionStatus === 'active' ? '#10b981' : '#f59e0b', color: 'white', border: 'none', borderRadius: '50%', width: '60px', height: '60px', minWidth: '60px', minHeight: '60px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', boxShadow: '0 4px 10px rgba(0,0,0,0.15)', transition: 'all 0.2s', transform: 'scale(1)', padding: 0 }} onMouseOver={e=>e.currentTarget.style.transform='scale(1.1)'} onMouseOut={e=>e.currentTarget.style.transform='scale(1)'}>
                                {sessionStatus === 'active' ? (
                                    <div style={{ display: 'flex', gap: '6px', pointerEvents: 'none' }}>
                                        <div style={{ width: '6px', height: '22px', backgroundColor: 'white', borderRadius: '2px', flexShrink: 0 }} />
                                        <div style={{ width: '6px', height: '22px', backgroundColor: 'white', borderRadius: '2px', flexShrink: 0 }} />
                                    </div>
                                ) : (
                                    <div style={{ width: 0, height: 0, borderTop: '12px solid transparent', borderBottom: '12px solid transparent', borderLeft: '20px solid white', marginLeft: '6px', pointerEvents: 'none', flexShrink: 0 }} />
                                )}
                            </button>
                        </div>
                    )}
                </div>

                {/* Dashboard / Roster */}
                <div style={{ background: 'rgba(255, 255, 255, 0.85)', backdropFilter: 'blur(16px)', padding: '2.5rem', borderRadius: '32px', border: '1px solid rgba(255, 255, 255, 0.6)', boxShadow: '0 20px 50px rgba(0,0,0,0.08)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
                        <h2 style={{ fontSize: '2rem', margin: 0, fontFamily: 'var(--font-display)', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.8rem' }}><Users size={32} color="#0284c7" /> Luokan seuranta</h2>
                        <span style={{ background: '#e0f2fe', color: '#0369a1', padding: '0.6rem 1.5rem', borderRadius: '20px', fontWeight: 'bold', fontSize: '1.1rem', border: '2px solid #bae6fd', boxShadow: '0 4px 10px rgba(3, 105, 161, 0.1)' }}>{visiblePlayers.length} Oppilasta mukana</span>
                    </div>

                    {visiblePlayers.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '4rem 2rem', background: '#f8fafc', borderRadius: '16px', border: '2px dashed #cbd5e1' }}>
                            <div className="animate-pulse" style={{ display: 'inline-block', padding: '1rem', background: '#e0f2fe', borderRadius: '50%', marginBottom: '1rem' }}>
                                <Users size={40} color="#0ea5e9" />
                            </div>
                            <h3 style={{ fontSize: '1.5rem', color: '#475569', margin: '0 0 1rem 0' }}>Odotetaan oppilaita...</h3>
                            <p style={{ color: '#64748b', fontSize: '1.1rem' }}>Oppilaat voivat liittyä Aulasta klikkaamalla <strong>Liity oppituntiin</strong> painiketta ja syöttämällä koodin <strong>{sessionCode}</strong>.</p>
                        </div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.8rem' }}>
                            {/* Anna Kaikille -paneeli */}
                            <div style={{ background: 'linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%)', padding: '2rem', borderRadius: '24px', border: '2px solid #bae6fd', boxShadow: '0 10px 30px rgba(2, 132, 199, 0.1)' }}>
                                <h3 style={{ margin: '0 0 1.5rem 0', color: '#0369a1', fontSize: '1.3rem', display: 'flex', alignItems: 'center', gap: '0.8rem', fontFamily: 'var(--font-display)', letterSpacing: '1px' }}>
                                    <Zap size={24} color="#0ea5e9" fill="#0ea5e9" /> Lähetä resurssipaketti koko luokalle
                                </h3>
                                <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                                    {/* Kipinät Kaikille */}
                                    <div style={{ display: 'flex', gap: '0.8rem', paddingRight: '1rem', borderRight: '2px solid #bae6fd' }}>
                                        <button className="gift-btn" disabled={giftBusy} onClick={() => giveSparksToAll(50)} style={{ background: 'white', color: '#0369a1', padding: '0.8rem 1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1rem', border: '1px solid #7dd3fc', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 10px rgba(0,0,0,0.02)' }} onMouseOver={e=>{e.currentTarget.style.transform='translateY(-2px)'; e.currentTarget.style.boxShadow='0 8px 15px rgba(2, 132, 199, 0.1)'}} onMouseOut={e=>{e.currentTarget.style.transform='translateY(0)'; e.currentTarget.style.boxShadow='0 4px 10px rgba(0,0,0,0.02)'}}>
                                            +50 <Zap size={16} fill="#f59e0b" color="#f59e0b"/>
                                        </button>
                                        <button className="gift-btn" disabled={giftBusy} onClick={() => giveSparksToAll(100)} style={{ background: 'white', color: '#0369a1', padding: '0.8rem 1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1rem', border: '1px solid #7dd3fc', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 10px rgba(0,0,0,0.02)' }} onMouseOver={e=>{e.currentTarget.style.transform='translateY(-2px)'; e.currentTarget.style.boxShadow='0 8px 15px rgba(2, 132, 199, 0.1)'}} onMouseOut={e=>{e.currentTarget.style.transform='translateY(0)'; e.currentTarget.style.boxShadow='0 4px 10px rgba(0,0,0,0.02)'}}>
                                            +100 <Zap size={16} fill="#f59e0b" color="#f59e0b"/>
                                        </button>
                                        <button className="gift-btn" disabled={giftBusy} onClick={() => giveSparksToAll(500)} style={{ background: '#f8fafc', color: '#0284c7', padding: '0.8rem 1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1rem', border: '1px solid #0ea5e9', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 10px rgba(0,0,0,0.02)' }} onMouseOver={e=>{e.currentTarget.style.transform='translateY(-2px)'; e.currentTarget.style.boxShadow='0 8px 15px rgba(2, 132, 199, 0.1)'}} onMouseOut={e=>{e.currentTarget.style.transform='translateY(0)'; e.currentTarget.style.boxShadow='0 4px 10px rgba(0,0,0,0.02)'}}>
                                            +500 <Zap size={16} fill="#f59e0b" color="#f59e0b"/>
                                        </button>
                                    </div>
                                    
                                    {/* Apuvälineet Kaikille */}
                                    <div style={{ display: 'flex', gap: '0.8rem' }}>
                                        <button className="gift-btn" disabled={giftBusy} onClick={() => giveBoostToAll('red', 1)} style={{ background: 'white', color: '#0369a1', padding: '0.8rem 1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1rem', border: '1px dashed #7dd3fc', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 10px rgba(0,0,0,0.02)' }} onMouseOver={e=>{e.currentTarget.style.transform='translateY(-2px)'; e.currentTarget.style.borderColor='#0ea5e9'; e.currentTarget.style.color='#0ea5e9'}} onMouseOut={e=>{e.currentTarget.style.transform='translateY(0)'; e.currentTarget.style.borderColor='#7dd3fc'; e.currentTarget.style.color='#0369a1'}}>
                                            <ShieldCheck size={16} /> +1 Yritä uudelleen
                                        </button>
                                        <button className="gift-btn" disabled={giftBusy} onClick={() => giveBoostToAll('yellow', 1)} style={{ background: 'white', color: '#0369a1', padding: '0.8rem 1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1rem', border: '1px dashed #7dd3fc', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 10px rgba(0,0,0,0.02)' }} onMouseOver={e=>{e.currentTarget.style.transform='translateY(-2px)'; e.currentTarget.style.borderColor='#0ea5e9'; e.currentTarget.style.color='#0ea5e9'}} onMouseOut={e=>{e.currentTarget.style.transform='translateY(0)'; e.currentTarget.style.borderColor='#7dd3fc'; e.currentTarget.style.color='#0369a1'}}>
                                            <Disc size={16} /> +1 Poisto
                                        </button>
                                        <button className="gift-btn" disabled={giftBusy} onClick={() => giveBoostToAll('green', 1)} style={{ background: 'white', color: '#0369a1', padding: '0.8rem 1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1rem', border: '1px dashed #7dd3fc', borderRadius: '12px', fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s', boxShadow: '0 4px 10px rgba(0,0,0,0.02)' }} onMouseOver={e=>{e.currentTarget.style.transform='translateY(-2px)'; e.currentTarget.style.borderColor='#0ea5e9'; e.currentTarget.style.color='#0ea5e9'}} onMouseOut={e=>{e.currentTarget.style.transform='translateY(0)'; e.currentTarget.style.borderColor='#7dd3fc'; e.currentTarget.style.color='#0369a1'}}>
                                            <Wrench size={16} /> +1 Vaihto
                                        </button>
                                    </div>
                                </div>
                            </div>
                            
                            {/* Oppilaat */}
                            <div style={{ display: 'grid', gap: '1.2rem' }}>
                            {sortedPlayers.map(p => {
                                const isExpanded = expandedStudents[p.id];
                                const online = isOnline(p);
                                return (
                                <div key={p.id} className="animate-fade-in" style={{ padding: '1.5rem 2rem', border: p.teacherMarked ? '3px solid #facc15' : '1px solid rgba(255,255,255,0.8)', borderRadius: '24px', background: 'white', boxShadow: '0 4px 15px rgba(0,0,0,0.03)', transition: 'all 0.2s', cursor: 'pointer', opacity: online ? 1 : 0.65, filter: online ? 'none' : 'grayscale(100%)' }} onClick={() => toggleStudent(p.id)} onMouseOver={e=>{e.currentTarget.style.transform='translateY(-4px)'; e.currentTarget.style.boxShadow='0 12px 30px rgba(0,0,0,0.08)'}} onMouseOut={e=>{e.currentTarget.style.transform='translateY(0)'; e.currentTarget.style.boxShadow='0 4px 15px rgba(0,0,0,0.03)'}}>
                                    
                                    {/* Summary View */}
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
                                        <div style={{ flex: '1 1 200px', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                            <h3 style={{ margin: 0, fontSize: '1.4rem', color: '#0f172a' }}>{p.id} {!online && <span style={{ fontSize: '0.9rem', color: '#64748b', fontWeight: 'normal', fontStyle: 'italic', marginLeft: '0.5rem' }}>(Offline)</span>}</h3>
                                            <div style={{ display: 'flex', gap: '0.4rem' }} onClick={e => e.stopPropagation()}>
                                                <button type="button" onClick={() => togglePlayerPause(p)} disabled={!!playerBusy[p.id]} aria-pressed={store.isPlayerPaused(p)} title={store.isPlayerPaused(p) ? 'Vapauta tämän oppilaan peli' : 'Vedä käsijarru vain tälle oppilaalle'} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', padding: '0.35rem 0.7rem', borderRadius: '8px', fontWeight: 'bold', fontSize: '0.85rem', cursor: 'pointer', whiteSpace: 'nowrap', border: store.isPlayerPaused(p) ? '1px solid #d97706' : '1px solid #cbd5e1', background: store.isPlayerPaused(p) ? '#f59e0b' : '#f8fafc', color: store.isPlayerPaused(p) ? 'white' : '#475569' }}>
                                                    {store.isPlayerPaused(p) ? <><Play size={14} /> Vapauta</> : <><Pause size={14} /> Käsijarru</>}
                                                </button>
                                                <button type="button" onClick={() => togglePlayerMark(p)} disabled={!!playerBusy[p.id]} aria-pressed={!!p.teacherMarked} title={p.teacherMarked ? 'Poista keltainen reunus oppilaan ruudulta' : 'Näytä oppilaan ruudun reunassa keltainen reunus, jotta löydät hänet luokassa'} style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', padding: '0.35rem 0.7rem', borderRadius: '8px', fontWeight: 'bold', fontSize: '0.85rem', cursor: 'pointer', whiteSpace: 'nowrap', border: p.teacherMarked ? '1px solid #eab308' : '1px solid #cbd5e1', background: p.teacherMarked ? '#facc15' : '#f8fafc', color: p.teacherMarked ? '#422006' : '#475569' }}>
                                                    <Flag size={14} /> {p.teacherMarked ? 'Poista merkki' : 'Merkitse'}
                                                </button>
                                            </div>
                                            {!isExpanded && p.location && (
                                               <span style={{ color: '#64748b', fontSize: '0.85rem' }}><Star size={12} color="#f59e0b" fill="#f59e0b" style={{ verticalAlign: 'middle', marginRight: '4px' }} />{p.location}</span>
                                            )}
                                        </div>
                                        
                                        {!isExpanded && (
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                                                <div title="Kipinät nyt: oppilaan tällä hetkellä käytettävissä olevat kipinät" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 'bold', fontSize: '1.1rem', color: '#d97706', background: '#fef3c7', padding: '0.4rem 0.8rem', borderRadius: '10px', whiteSpace: 'nowrap' }}>
                                                    <Zap size={18} fill="#d97706" /> {p.sparks || 0} <span style={{ fontSize: '0.8rem' }}>nyt</span>
                                                </div>
                                                <div title="Tehtävistä yhteensä kerätyt kipinät. Ostokset eivät pienennä tätä, eikä mukana ole aloituskipinöitä tai opettajan lahjoja." style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 'bold', fontSize: '1.1rem', color: '#0369a1', background: '#e0f2fe', padding: '0.4rem 0.8rem', borderRadius: '10px', whiteSpace: 'nowrap' }}>
                                                    <TrendingUp size={18} /> {store.getEarnedFromTasks(p)} <span style={{ fontSize: '0.8rem' }}>kerätty</span>
                                                </div>
                                                {p.globalStats && p.globalStats.attempts > 0 && (
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 'bold', fontSize: '1rem', color: '#475569', background: '#f1f5f9', padding: '0.4rem 0.8rem', borderRadius: '10px' }}>
                                                        <CheckCircle2 size={16} color="#10b981" /> {p.globalStats.correct} / {p.globalStats.attempts}
                                                    </div>
                                                )}
                                                </div>
                                                <ChevronDown size={20} color="#94a3b8" style={{ flexShrink: 0, transform: 'rotate(0)', transition: 'transform 0.3s' }} />
                                            </div>
                                        )}
                                        
                                        {isExpanded && (
                                            <div style={{ marginLeft: 'auto' }}>
                                                <ChevronDown size={20} color="#94a3b8" style={{ transform: 'rotate(180deg)', transition: 'transform 0.3s' }} />
                                            </div>
                                        )}
                                    </div>
                                    
                                    {/* Expanded View */}
                                    {isExpanded && (
                                        <div style={{ marginTop: '1.5rem', paddingTop: '1.5rem', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', gap: '2rem', flexWrap: 'wrap' }} onClick={e => e.stopPropagation()}>
                                            
                                            <div style={{ flex: '1 1 200px' }}>
                                                <div style={{ color: '#64748b', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 'bold', marginBottom: '1rem' }}>
                                                    <Star size={14} color="#f59e0b" fill="#f59e0b" /> Sijainti: {p.location || 'Aula'}
                                                </div>
                                                
                                                <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', color: '#d97706', background: '#fef3c7', padding: '0.5rem 1rem', borderRadius: '12px', border: '1px solid #fde68a' }}>
                                                        <span style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Kipinät nyt</span>
                                                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 'bold', fontSize: '1.2rem' }}><Zap size={20} fill="#d97706" /> {p.sparks || 0}</span>
                                                    </div>
                                                    <div title="Ostokset eivät pienennä tätä, eikä mukana ole aloituskipinöitä tai opettajan lahjoja." style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', color: '#0369a1', background: '#e0f2fe', padding: '0.5rem 1rem', borderRadius: '12px', border: '1px solid #bae6fd' }}>
                                                        <span style={{ fontSize: '0.75rem', fontWeight: 'bold' }}>Kerätty tehtävistä yhteensä</span>
                                                        <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 'bold', fontSize: '1.2rem' }}><TrendingUp size={20} /> {store.getEarnedFromTasks(p)}</span>
                                                    </div>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 'bold', fontSize: '1rem', color: '#334155', background: '#f1f5f9', padding: '0.5rem 0.8rem', borderRadius: '12px', border: '1px solid #e2e8f0', flexWrap: 'wrap' }}>
                                                        <Medal size={16} fill="#94a3b8" color="#64748b" title="Platina" /><span style={{color: '#64748b'}}>{p.medals?.platinum || 0}</span>
                                                        <Medal size={16} fill="#f59e0b" color="#d97706" title="Kulta" /> <span style={{color: '#d97706'}}>{p.medals?.gold || 0}</span>
                                                        <Medal size={16} fill="#cbd5e1" color="#94a3b8" title="Hopea" /> <span style={{color: '#94a3b8'}}>{p.medals?.silver || 0}</span>
                                                        <Medal size={16} fill="#b45309" color="#92400e" title="Pronssi" /> <span style={{color: '#92400e'}}>{p.medals?.bronze || 0}</span>
                                                    </div>
                                                </div>

                                                {p.globalStats && p.globalStats.attempts > 0 && (
                                                    <div style={{ width: '100%' }}>
                                                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', color: '#64748b', fontWeight: 'bold', marginBottom: '0.4rem' }}>
                                                            <span>Vastaustarkkuus: {p.globalStats.correct} / {p.globalStats.attempts}</span>
                                                            <span style={{ color: Math.round((p.globalStats.correct / p.globalStats.attempts) * 100) >= 80 ? '#10b981' : Math.round((p.globalStats.correct / p.globalStats.attempts) * 100) >= 50 ? '#f59e0b' : '#ef4444' }}>{Math.round((p.globalStats.correct / p.globalStats.attempts) * 100)}%</span>
                                                        </div>
                                                        <div style={{ width: '100%', height: '10px', background: '#f1f5f9', borderRadius: '5px', overflow: 'hidden', border: '1px solid #e2e8f0' }}>
                                                            <div style={{ 
                                                                width: `${Math.round((p.globalStats.correct / p.globalStats.attempts) * 100)}%`, 
                                                                height: '100%', 
                                                                background: Math.round((p.globalStats.correct / p.globalStats.attempts) * 100) >= 80 ? 'linear-gradient(90deg, #34d399, #10b981)' : Math.round((p.globalStats.correct / p.globalStats.attempts) * 100) >= 50 ? 'linear-gradient(90deg, #fbbf24, #f59e0b)' : 'linear-gradient(90deg, #f87171, #ef4444)', 
                                                                borderRadius: '5px', 
                                                                transition: 'width 0.5s ease-out' 
                                                            }}></div>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                            
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                                                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                                                    <button className="gift-btn" disabled={giftBusy} onClick={() => giveSparks(p, 50)} style={{ background: '#f8fafc', color: '#475569', border: '1px solid #cbd5e1', padding: '0.5rem 0.8rem', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.4rem', transition: 'all 0.2s', fontSize: '0.95rem' }} onMouseOver={e=>{e.currentTarget.style.background='white'; e.currentTarget.style.borderColor='#94a3b8'; e.currentTarget.style.color='#0f172a'}} onMouseOut={e=>{e.currentTarget.style.background='#f8fafc'; e.currentTarget.style.borderColor='#cbd5e1'; e.currentTarget.style.color='#475569'}} title="Anna 50 Kipinää">
                                                        +50 <Zap size={14} fill="#f59e0b" color="#f59e0b" />
                                                    </button>
                                                    <button className="gift-btn" disabled={giftBusy} onClick={() => giveSparks(p, 100)} style={{ background: '#f8fafc', color: '#475569', border: '1px solid #cbd5e1', padding: '0.5rem 0.8rem', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.4rem', transition: 'all 0.2s', fontSize: '0.95rem' }} onMouseOver={e=>{e.currentTarget.style.background='white'; e.currentTarget.style.borderColor='#94a3b8'; e.currentTarget.style.color='#0f172a'}} onMouseOut={e=>{e.currentTarget.style.background='#f8fafc'; e.currentTarget.style.borderColor='#cbd5e1'; e.currentTarget.style.color='#475569'}} title="Anna 100 Kipinää">
                                                        +100 <Zap size={14} fill="#f59e0b" color="#f59e0b" />
                                                    </button>
                                                    <button className="gift-btn" disabled={giftBusy} onClick={() => giveSparks(p, 500)} style={{ background: '#f1f5f9', color: '#334155', border: '1px solid #94a3b8', padding: '0.5rem 0.8rem', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.4rem', transition: 'all 0.2s', fontSize: '0.95rem' }} onMouseOver={e=>{e.currentTarget.style.background='white'; e.currentTarget.style.borderColor='#64748b'; e.currentTarget.style.color='#0f172a'}} onMouseOut={e=>{e.currentTarget.style.background='#f1f5f9'; e.currentTarget.style.borderColor='#94a3b8'; e.currentTarget.style.color='#334155'}} title="Anna 500 Kipinää!">
                                                        +500 <Zap size={14} fill="#f59e0b" color="#f59e0b" />
                                                    </button>
                                                </div>
                                                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                                                    <button className="gift-btn" disabled={giftBusy} onClick={() => giveBoost(p, 'red', 1)} style={{ background: '#f8fafc', color: '#475569', border: '1px dashed #cbd5e1', padding: '0.5rem 0.8rem', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.4rem', transition: 'all 0.2s', fontSize: '0.95rem' }} onMouseOver={e=>{e.currentTarget.style.background='white'; e.currentTarget.style.borderColor='#3b82f6'; e.currentTarget.style.color='#3b82f6'}} onMouseOut={e=>{e.currentTarget.style.background='#f8fafc'; e.currentTarget.style.borderColor='#cbd5e1'; e.currentTarget.style.color='#475569'}} title="Anna 1 Yritä uudelleen -apu">
                                                        <ShieldCheck size={14} /> +1 Yritä uudelleen
                                                    </button>
                                                    <button className="gift-btn" disabled={giftBusy} onClick={() => giveBoost(p, 'yellow', 1)} style={{ background: '#f8fafc', color: '#475569', border: '1px dashed #cbd5e1', padding: '0.5rem 0.8rem', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.4rem', transition: 'all 0.2s', fontSize: '0.95rem' }} onMouseOver={e=>{e.currentTarget.style.background='white'; e.currentTarget.style.borderColor='#3b82f6'; e.currentTarget.style.color='#3b82f6'}} onMouseOut={e=>{e.currentTarget.style.background='#f8fafc'; e.currentTarget.style.borderColor='#cbd5e1'; e.currentTarget.style.color='#475569'}} title="Anna 1 Poisto">
                                                        <Disc size={14} /> +1 Poisto
                                                    </button>
                                                    <button className="gift-btn" disabled={giftBusy} onClick={() => giveBoost(p, 'green', 1)} style={{ background: '#f8fafc', color: '#475569', border: '1px dashed #cbd5e1', padding: '0.5rem 0.8rem', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.4rem', transition: 'all 0.2s', fontSize: '0.95rem' }} onMouseOver={e=>{e.currentTarget.style.background='white'; e.currentTarget.style.borderColor='#3b82f6'; e.currentTarget.style.color='#3b82f6'}} onMouseOut={e=>{e.currentTarget.style.background='#f8fafc'; e.currentTarget.style.borderColor='#cbd5e1'; e.currentTarget.style.color='#475569'}} title="Anna 1 Vaihto">
                                                        <Wrench size={14} /> +1 Vaihto
                                                    </button>
                                                </div>
                                                <button onClick={() => hidePlayer(p.id)} style={{ alignSelf: 'flex-end', marginTop: '0.4rem', background: 'white', color: '#dc2626', border: '1px solid #fecaca', padding: '0.5rem 0.8rem', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '0.4rem', transition: 'all 0.2s', fontSize: '0.9rem' }} onMouseOver={e=>{e.currentTarget.style.background='#fef2f2'; e.currentTarget.style.borderColor='#f87171'}} onMouseOut={e=>{e.currentTarget.style.background='white'; e.currentTarget.style.borderColor='#fecaca'}} title="Piilota oppilas luokan seurannasta">
                                                    <EyeOff size={14} /> Poista listalta
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                                );
                            })}
                        </div>
                        </div>
                    )}
                </div>
                
                {/* Categories Help Column */}
                <div style={{ position: 'relative', background: 'rgba(255, 255, 255, 0.85)', backdropFilter: 'blur(16px)', padding: rightSidebarOpen ? '5rem 1.5rem 1.5rem 1.5rem' : '6rem 1rem 1.5rem 1rem', borderRadius: '32px', border: '1px solid rgba(255, 255, 255, 0.6)', boxShadow: '0 20px 50px rgba(0,0,0,0.08)', transition: 'all 0.3s', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                    <button onClick={() => setRightSidebarOpen(!rightSidebarOpen)} title={rightSidebarOpen ? "Piilota kategoriat" : "Näytä kategoriat"} style={{ position: 'absolute', top: '24px', left: rightSidebarOpen ? '24px' : '50%', transform: rightSidebarOpen ? 'none' : 'translateX(-50%)', background: '#f8fafc', border: '2px solid #bae6fd', borderRadius: '50%', padding: 0, width: '40px', minWidth: '40px', height: '40px', minHeight: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: '#0284c7', boxShadow: '0 4px 10px rgba(2, 132, 199, 0.15)', zIndex: 10, transition: 'all 0.2s' }} onMouseOver={e=>e.currentTarget.style.transform=rightSidebarOpen ? 'scale(1.1)' : 'translateX(-50%) scale(1.1)'} onMouseOut={e=>e.currentTarget.style.transform=rightSidebarOpen ? 'none' : 'translateX(-50%)'}>
                        {rightSidebarOpen ? <ChevronRight size={24} /> : <ChevronLeft size={24} />}
                    </button>

                    {rightSidebarOpen ? (
                        <>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', marginBottom: '1.5rem' }}>
                                <BookOpen size={28} color="#0284c7" />
                                <h2 style={{ fontSize: '1.5rem', margin: 0, fontFamily: 'var(--font-display)', color: '#0f172a' }}>Kategoriat</h2>
                            </div>
                            <p style={{ color: '#64748b', fontSize: '0.95rem', marginBottom: '1.5rem', lineHeight: 1.5 }}>Kartalla näkyvät aihealueet ja niihin sisältyvät kysymyskategoriat.</p>
                            <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1 }}>
                                <select 
                                    value={activeCategoryIndex} 
                                    onChange={e => setActiveCategoryIndex(Number(e.target.value))} 
                                    style={{ width: '100%', padding: '1.2rem 3.5rem 1.2rem 1.5rem', borderRadius: '20px', border: '2px solid #bae6fd', background: '#f0f9ff', fontSize: '1.05rem', fontWeight: 'bold', color: '#0369a1', outline: 'none', cursor: 'pointer', appearance: 'none', backgroundImage: 'url("data:image/svg+xml;charset=US-ASCII,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22292.4%22%20height%3D%22292.4%22%3E%3Cpath%20fill%3D%22%230284c7%22%20d%3D%22M287%2069.4a17.6%2017.6%200%200%200-13-5.4H18.4c-5%200-9.3%201.8-12.9%205.4A17.6%2017.6%200%200%200%200%2082.2c0%205%201.8%209.3%205.4%2012.9l128%20127.9c3.6%203.6%207.8%205.4%2012.8%205.4s9.2-1.8%2012.8-5.4L287%2095c3.5-3.5%205.4-7.8%205.4-12.8%200-5-1.9-9.2-5.5-12.8z%22%2F%3E%3C%2Fsvg%3E")', backgroundRepeat: 'no-repeat', backgroundPosition: 'right 1.5rem top 50%', backgroundSize: '0.8rem auto', boxShadow: '0 4px 6px rgba(2, 132, 199, 0.05)' }}
                                >
                                    {categories.map((cat, i) => <option key={cat.id} value={i}>{cat.name}</option>)}
                                </select>
                                
                                {categories[activeCategoryIndex] && (
                                    <div style={{ marginTop: '1.5rem', background: '#f8fafc', borderRadius: '24px', padding: '1.8rem', border: '1px solid #e2e8f0', flexGrow: 1, boxShadow: 'inset 0 2px 10px rgba(0,0,0,0.02)' }}>
                                        {getTopic(categories[activeCategoryIndex].id) && (
                                            <div style={{ marginBottom: '1.5rem', paddingBottom: '1.2rem', borderBottom: '2px dashed #cbd5e1' }}>
                                                <h3 style={{ margin: '0 0 0.5rem 0', color: '#0ea5e9', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '1.5px', fontWeight: 'bold' }}>Pääteema</h3>
                                                <div style={{ fontWeight: 'bold', color: '#1e293b', fontSize: '1.15rem' }}>{getTopic(categories[activeCategoryIndex].id)}</div>
                                            </div>
                                        )}
                                        <h3 style={{ margin: '0 0 1rem 0', color: '#64748b', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '1.5px', fontWeight: 'bold' }}>Alueet ({categories[activeCategoryIndex].subcategories.length})</h3>
                                        <ul style={{ paddingLeft: '0', margin: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                            {categories[activeCategoryIndex].subcategories.map(sub => (
                                                <li key={sub.id} style={{ marginBottom: '0.2rem', padding: '1.2rem', background: 'white', borderRadius: '16px', borderLeft: '4px solid #0ea5e9', boxShadow: '0 4px 6px rgba(0,0,0,0.02)', borderRight: '1px solid #e2e8f0', borderTop: '1px solid #e2e8f0', borderBottom: '1px solid #e2e8f0' }}>
                                                    <div style={{ color: '#0f172a', fontWeight: '900', fontSize: '1.05rem', marginBottom: '0.8rem', lineHeight: 1.3 }}>
                                                        {getTopic(sub.id) || "Yleinen"}
                                                    </div>
                                                    <div style={{ color: '#64748b', fontSize: '0.85rem' }}>
                                                        <div style={{ marginBottom: '0.4rem', textTransform: 'uppercase', fontSize: '0.7rem', letterSpacing: '1px', fontWeight: 'bold' }}>Kirjaus kartalla</div>
                                                        <div style={{ color: '#0ea5e9', fontWeight: 'bold', display: 'flex', alignItems: 'flex-start', gap: '0.4rem', lineHeight: 1.3 }}>
                                                            <BookOpen size={14} color="#0ea5e9" style={{ marginTop: '2px', flexShrink: 0 }} /> {sub.name}
                                                        </div>
                                                    </div>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                            </div>
                        </>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', margin: 'auto 0' }}>
                            <div style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', fontWeight: 'bold', color: '#64748b', letterSpacing: '2px', fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                <BookOpen size={20} color="#64748b" style={{ transform: 'rotate(90deg)' }} /> KATEGORIAT
                            </div>
                        </div>
                    )}
                </div>

            </div>
        )}

        {confirmModal && createPortal(
            <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.8)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', zIndex: 99999 }}>
                <div className="animate-bounce" style={{ background: 'white', padding: 'clamp(1rem, 2vh, 2rem)', borderRadius: '24px', width: '95%', maxWidth: '600px', boxShadow: '0 25px 50px rgba(0,0,0,0.5)', border: `2px solid ${confirmModal.confirmColor || '#3b82f6'}`, display: 'flex', flexDirection: 'column', gap: 'clamp(0.5rem, 1.5vh, 1.2rem)' }}>
                    <h3 style={{ margin: 0, color: '#0f172a', fontSize: 'clamp(1.1rem, 2.5vh, 1.5rem)', display: 'flex', alignItems: 'center', gap: '0.8rem' }}><AlertTriangle color={confirmModal.confirmColor || '#3b82f6'} size={24} /> {confirmModal.title}</h3>
                    <p style={{ margin: 0, fontSize: 'clamp(0.9rem, 1.8vh, 1.1rem)', color: '#475569', lineHeight: 1.4, whiteSpace: 'pre-wrap' }}>{confirmModal.text}</p>
                    <div style={{ display: 'flex', gap: '1rem', marginTop: 'clamp(0.2rem, 1vh, 0.8rem)' }}>
                        <button onClick={confirmModal.onConfirm} style={{ flex: 1, padding: 'clamp(0.6rem, 1.5vh, 1rem)', background: confirmModal.confirmColor || '#3b82f6', color: 'white', border: 'none', borderRadius: '12px', fontWeight: 'bold', fontSize: 'clamp(0.9rem, 2vh, 1.1rem)', cursor: 'pointer' }}>{confirmModal.confirmText}</button>
                        <button onClick={() => setConfirmModal(null)} style={{ padding: 'clamp(0.6rem, 1.5vh, 1rem) clamp(1rem, 2vh, 2rem)', background: 'transparent', border: '2px solid #cbd5e1', color: '#64748b', borderRadius: '12px', fontWeight: 'bold', fontSize: 'clamp(0.9rem, 2vh, 1.1rem)', cursor: 'pointer' }}>Peruuta</button>
                    </div>
                </div>
            </div>,
            document.body
        )}

        {/* Vahvistus lähetetystä palkinnosta */}
        {sessionCode && giftNotice && createPortal(
            <div key={giftNotice.id} role="status" className="animate-fade-in" style={{ position: 'fixed', top: '1.2rem', left: 0, right: 0, margin: '0 auto', width: 'fit-content', maxWidth: 'min(600px, 92vw)', display: 'flex', alignItems: 'center', gap: '0.9rem', background: '#ecfdf5', border: '2px solid #10b981', color: '#065f46', padding: '0.9rem 1.4rem', borderRadius: '16px', boxShadow: '0 15px 35px rgba(6, 95, 70, 0.25)', zIndex: 99998, pointerEvents: 'none' }}>
                <CheckCircle2 size={28} color="#10b981" style={{ flexShrink: 0 }} />
                <div>
                    <div style={{ fontWeight: 'bold', fontSize: '1.1rem' }}>{giftNotice.title}</div>
                    {giftNotice.detail && <div style={{ fontSize: '0.95rem', marginTop: '0.2rem' }}>{giftNotice.detail}</div>}
                </div>
            </div>,
            document.body
        )}

        {/* Fullscreen Code Modal */}
        {showFullscreen && createPortal(
            <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'linear-gradient(135deg, rgba(224, 242, 254, 0.95) 0%, rgba(219, 234, 254, 0.95) 100%)', backdropFilter: 'blur(10px)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 99999 }} onClick={() => setShowFullscreen(false)}>
                <p style={{ color: '#94a3b8', fontSize: '2rem', marginBottom: '1rem', fontFamily: 'var(--font-display)', fontWeight: 'bold', letterSpacing: '2px' }}>Liity peliin koodilla:</p>
                <div style={{ background: 'white', padding: '4rem 8rem', borderRadius: '32px', boxShadow: '0 25px 50px rgba(0,0,0,0.5)', display: 'flex', flexDirection: 'column', alignItems: 'center' }} onClick={e => e.stopPropagation()}>
                    <h1 style={{ fontSize: '10rem', margin: 0, fontFamily: 'monospace', letterSpacing: '1rem', color: '#0284c7', lineHeight: 1 }}>{sessionCode}</h1>
                </div>
                <button style={{ position: 'absolute', top: '3rem', right: '3rem', background: 'transparent', border: 'none', color: 'white', cursor: 'pointer' }} onClick={() => setShowFullscreen(false)}>
                    <X size={64} color="#3b82f6" />
                </button>
            </div>,
            document.body
        )}


    </div>
    </div>
  );
}


