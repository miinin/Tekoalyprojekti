import { categories as defaultCategories } from '../data/questions';
import { doc, setDoc, getDoc, updateDoc, onSnapshot, collection, serverTimestamp, addDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';

// Uuden pelin aloituskipinät. Riittävät juuri opastuksen ostokseen (Autotallin Siivous).
const START_SPARKS = 200;

// A simple abstraction over local storage that simulates an async backend like Firebase
export const store = {
  // Check if there is an active co-op session
  getRoomCode: () => localStorage.getItem('aivan_room') || null,
  setRoomCode: (code) => {
    if (code) {
      localStorage.setItem('aivan_room', code);
    } else {
      localStorage.removeItem('aivan_room');
    }
  },

  // Generates a two-word code
  generateRoomCode: () => {
    const words1 = ['Turbo', 'Nocturne', 'Rauta', 'Salama', 'Kulta', 'Hopea', 'Super', 'Laser'];
    const words2 = ['Kissa', 'Kettu', 'Vasara', 'Pulu', 'Koira', 'Siili', 'Leijona', 'Kotka'];
    const code = `${words1[Math.floor(Math.random() * words1.length)]}${words2[Math.floor(Math.random() * words2.length)]}`;
    return code;
  },

  // Map Animation Location Tracking
  getLastLocation: () => {
    return {
      main: localStorage.getItem('aivan_last_main') || null,
      sub: localStorage.getItem('aivan_last_sub') || null
    };
  },
  
  setLastLocation: (main, sub) => {
    if (main) localStorage.setItem('aivan_last_main', main);
    else localStorage.removeItem('aivan_last_main');
    
    if (sub) localStorage.setItem('aivan_last_sub', sub);
    else localStorage.removeItem('aivan_last_sub');
    
    store.syncClassroomProgress();
  },

  // Map Progress / Completions Tracking
  getCompletions: () => {
    return JSON.parse(localStorage.getItem('aivan_completions') || '[]');
  },

  markCompleted: (id) => {
    const comps = store.getCompletions();
    if (!comps.includes(id)) {
      comps.push(id);
      localStorage.setItem('aivan_completions', JSON.stringify(comps));
      store.syncClassroomProgress();
    }
  },

  getNodeRecords: () => {
    return JSON.parse(localStorage.getItem('aivan_node_records') || '{}');
  },

  saveNodeRecord: (nodeId, newScore) => {
    const records = store.getNodeRecords();
    const currentScore = records[nodeId] || 0;
    if (newScore > currentScore) {
       records[nodeId] = newScore;
       localStorage.setItem('aivan_node_records', JSON.stringify(records));
       store.syncClassroomProgress();
       return newScore - currentScore; // Return the amount of NEW sparks earned
    }
    return 0; // No new sparks earned
  },

  getQuestionRecords: () => {
    return JSON.parse(localStorage.getItem('aivan_question_records') || '{}');
  },

  saveQuestionRecord: (questionId, newScore) => {
    const records = store.getQuestionRecords();
    const currentScore = records[questionId] || 0;
    if (newScore > currentScore) {
       records[questionId] = newScore;
       localStorage.setItem('aivan_question_records', JSON.stringify(records));
       store.syncClassroomProgress();
       return newScore - currentScore; // Return the amount of NEW sparks earned
    }
    return 0; // No new sparks earned
  },

  getQuestionCorrectness: () => {
    return JSON.parse(localStorage.getItem('aivan_question_correctness') || '{}');
  },

  saveQuestionCorrectness: (nodeId, questionId, isCorrect) => {
    const correctness = store.getQuestionCorrectness();
    if (!correctness[nodeId]) correctness[nodeId] = {};
    if (isCorrect || !Object.prototype.hasOwnProperty.call(correctness[nodeId], questionId)) { 
        correctness[nodeId][questionId] = isCorrect;
        localStorage.setItem('aivan_question_correctness', JSON.stringify(correctness));
    }
  },

  getAggregatedNodeStats: (nodeId, totalNodeQuestionsCount) => {
    const correctness = store.getQuestionCorrectness();
    const nodeState = correctness[nodeId] || {};
    let correct = 0;
    Object.values(nodeState).forEach(val => { if (val) correct++; });
    return { correct, total: totalNodeQuestionsCount };
  },

  trackAttempt: (isCorrect) => {
    try {
        const stats = JSON.parse(localStorage.getItem('aivan_global_stats') || '{"attempts":0, "correct":0}');
        stats.attempts++;
        if (isCorrect) stats.correct++;
        localStorage.setItem('aivan_global_stats', JSON.stringify(stats));
        store.syncClassroomProgress();
    } catch(error) { console.error(error); }
  },

  getStreakStats: () => {
    try {
        return JSON.parse(localStorage.getItem('aivan_streak_stats') || '{"current":0, "best":0}');
    } catch {
        return { current: 0, best: 0 };
    }
  },

  trackStreak: (isCorrect, options = {}) => {
    try {
        const stats = store.getStreakStats();
        const oldCurrent = stats.current;
        if (isCorrect) {
            stats.current++;
            if (stats.current > stats.best) {
                stats.best = stats.current;
            }
        } else {
            if (options.forgiveBreak) {
                // Katkeaminen annetaan anteeksi, ketju jatkuu samasta kohtaa
            } else if (options.dropToFive) {
                stats.current = 5;
            } else {
                stats.current = 0;
            }
        }
        localStorage.setItem('aivan_streak_stats', JSON.stringify(stats));
        
        let justReached = null;
        if (oldCurrent < 5 && stats.current === 5) justReached = 5;
        if (oldCurrent < 10 && stats.current === 10) justReached = 10;
        
        return { ...stats, justReached };
    } catch (error) { 
        console.error(error); 
        return { current: 0, best: 0, justReached: null }; 
    }
  },

  getNodeStats: () => {
    return JSON.parse(localStorage.getItem('aivan_node_stats') || '{}');
  },

  saveNodeStats: (nodeId, correctCount, totalCount) => {
    const stats = store.getNodeStats();
    stats[nodeId] = { correct: correctCount, total: totalCount };
    localStorage.setItem('aivan_node_stats', JSON.stringify(stats));
    // Myös uudelleen pelatun sarjan tulos (mitalit) pilveen heti.
    store.syncClassroomProgress();
  },

  _generateSparksHash: (amount) => {
    return btoa(amount.toString() + "_aivan_salt").split('').reverse().join('');
  },

  _setSparksValue: (key, amount) => {
    const amountNum = parseInt(amount, 10) || 0;
    localStorage.setItem(key, amountNum.toString());
    localStorage.setItem(key + '_hash', store._generateSparksHash(amountNum));
    localStorage.setItem(key + '_b', btoa((amountNum ^ 42).toString()));
  },

  getSparks: async () => {
    const room = store.getRoomCode();
    const key = room ? `aivan_sparks_${room}` : 'aivan_sparks';
    const valStr = localStorage.getItem(key) || '0';
    const val = parseInt(valStr, 10);
    
    const savedHash = localStorage.getItem(key + '_hash');
    const expectedHash = store._generateSparksHash(val);
    
    if (savedHash && savedHash !== expectedHash) {
       let restored = 0;
       try {
           const backup = localStorage.getItem(key + '_b');
           if (backup) restored = parseInt(atob(backup), 10) ^ 42;
       } catch {
           // Varmuuskopio puuttuu tai on rikki: käytetään oletusarvoa.
       }
       
       alert("TUTKA VÄLÄHTI!\n\nYrititkö virittää kipinämittaria laittomasti? Katsastusmies huomasi peukaloinnin ja palautti alkuperäiset kipinät! Tästä hyvästä sait 5 kipinän ylinopeussakon!");
       restored = Math.max(0, restored - 5);
       store._setSparksValue(key, restored);
       return restored;
    }
    
    if (!savedHash) {
       store._setSparksValue(key, val);
    }
    
    return val;
  },

  getTutorialSkipped: () => {
    return localStorage.getItem('aivan_tutorial_skipped') === 'true';
  },

  setTutorialSkipped: (skipped) => {
    localStorage.setItem('aivan_tutorial_skipped', skipped ? 'true' : 'false');
  },

  grantSkipTutorialRewards: () => {
    const room = store.getRoomCode();
    const keyItems = room ? `aivan_items_${room}` : 'aivan_items';
    let items = [];
    try { items = JSON.parse(localStorage.getItem(keyItems)) || []; } catch (error) { console.error(error); }
    if (!items.includes('g-clean')) items.push('g-clean');
    localStorage.setItem(keyItems, JSON.stringify(items));
    
    const keyEq = room ? `aivan_equipped_${room}` : 'aivan_equipped';
    let equipped = {};
    try { equipped = JSON.parse(localStorage.getItem(keyEq)) || {}; } catch (error) { console.error(error); }
    equipped['g_floor'] = 'g-clean';
    localStorage.setItem(keyEq, JSON.stringify(equipped));
  },

  getTutorialCompleted: () => {
    return localStorage.getItem('aivan_tutorial_completed') === 'true';
  },

  completeTutorial: () => {
    localStorage.setItem('aivan_tutorial_completed', 'true');
    store.syncClassroomProgress();
  },

  // Turvaverkko Autotallin opastukselle, jossa voi ostaa vain Siivouksen eikä muualle pääse ennen sitä.
  // Jos tila on rikki (esim. aiemmin keskeneräisenä pilveen tallentunut ostos), oppilas jäisi jumiin:
  // siivous on jo ostettu -> opastus merkitään suoritetuksi; kipinät eivät riitä -> palautetaan aloituskipinät.
  ensureTutorialPlayable: () => {
    if (store.getTutorialSkipped() || store.getTutorialCompleted()) return;
    const room = store.getRoomCode();
    let items = [];
    try { items = JSON.parse(localStorage.getItem(room ? `aivan_items_${room}` : 'aivan_items')) || []; } catch { items = []; }
    if (items.includes('g-clean')) {
      store.completeTutorial();
      return;
    }
    const key = room ? `aivan_sparks_${room}` : 'aivan_sparks';
    if ((parseInt(localStorage.getItem(key), 10) || 0) >= START_SPARKS) return;
    store._setSparksValue(key, START_SPARKS);
    store.syncClassroomProgress();
  },

  // Luokkatilassa opastus on pakollinen, jos opettaja on sen valinnut (aivan_tutorial_skipped = false).
  // Tosi, kun oppilas ei ole vielä käynyt Autotallin opastusta läpi: silloin peli ohjataan Autotalliin.
  // Jos oppilaalla on jo opastuksen työkalu (g-clean), opastusta ei voi enää suorittaa, joten sitä ei vaadita.
  needsClassTutorial: () => {
    if (!store.getClassroomCode()) return false;
    if (store.getTutorialSkipped() || store.getTutorialCompleted()) return false;
    const room = store.getRoomCode();
    let items = [];
    try { items = JSON.parse(localStorage.getItem(room ? `aivan_items_${room}` : 'aivan_items')) || []; } catch { items = []; }
    if (items.includes('g-clean')) return false;
    // Jo tehtäviä tehnyttä oppilasta ei palauteta opastukseen: hän on voinut käyttää kipinänsä,
    // eikä opastuksen ostosta voisi silloin tehdä.
    let records = {};
    try { records = JSON.parse(localStorage.getItem('aivan_question_records')) || {}; } catch { records = {}; }
    return Object.keys(records).length === 0;
  },

  getMapTutorialCompleted: () => {
    return localStorage.getItem('aivan_map_tutorial_completed') === 'true';
  },

  completeMapTutorial: () => {
    localStorage.setItem('aivan_map_tutorial_completed', 'true');
    store.syncClassroomProgress();
  },

  addSparks: async (amount) => {
    const room = store.getRoomCode();
    const current = await store.getSparks();
    const key = room ? `aivan_sparks_${room}` : 'aivan_sparks';
    store._setSparksValue(key, current + amount);
    store.syncClassroomProgress();
    return current + amount;
  },

  getTeacherBoosts: () => {
    const defaultMeters = { red: 0, yellow: 0, green: 0 };
    try {
        return JSON.parse(localStorage.getItem('aivan_teacher_boosts') || JSON.stringify(defaultMeters));
    } catch (error) {
        console.error(error);
        return defaultMeters;
    }
  },

  useTeacherBoost: (color) => {
    const boosts = store.getTeacherBoosts();
    if (boosts[color] > 0) {
        boosts[color] -= 1;
        localStorage.setItem('aivan_teacher_boosts', JSON.stringify(boosts));
        store.syncClassroomProgress();
        return true;
    }
    return false;
  },

  getUsedMapBoosts: () => {
    try {
        return JSON.parse(localStorage.getItem('aivan_used_map_boosts') || '{}');
    } catch (error) {
        console.error(error);
        return {};
    }
  },

  useMapBoost: (mapId, color) => {
    const used = store.getUsedMapBoosts();
    const key = `${mapId}_${color}`;
    used[key] = (used[key] || 0) + 1;
    localStorage.setItem('aivan_used_map_boosts', JSON.stringify(used));
    store.syncClassroomProgress();
    return true;
  },

  // Ei synkronoi luokkaan: kutsuja (purchaseItem) lähettää tilanteen vasta, kun myös ostos on tallessa.
  // Muuten pilveen jäisi tilanne, jossa kipinät on vähennetty mutta ostettu esine puuttuu.
  spendSparks: async (amount) => {
    const room = store.getRoomCode();
    const current = await store.getSparks();
    if (current >= amount) {
      const key = room ? `aivan_sparks_${room}` : 'aivan_sparks';
      store._setSparksValue(key, current - amount);
      return true;
    }
    return false;
  },

  getPurchasedItems: async () => {
    const room = store.getRoomCode();
    const key = room ? `aivan_items_${room}` : 'aivan_items';
    const items = localStorage.getItem(key);
    return items ? JSON.parse(items) : [];
  },

  getEquippedItems: async () => {
    const room = store.getRoomCode();
    const key = room ? `aivan_equipped_${room}` : 'aivan_equipped';
    const items = localStorage.getItem(key);
    return items ? JSON.parse(items) : {};
  },

  equipItem: async (itemId, category) => {
    const room = store.getRoomCode();
    const key = room ? `aivan_equipped_${room}` : 'aivan_equipped';
    const items = await store.getEquippedItems();
    items[category] = itemId;
    localStorage.setItem(key, JSON.stringify(items));
    store.syncClassroomProgress();
    return true;
  },

  unequipItem: async (category) => {
    const room = store.getRoomCode();
    const key = room ? `aivan_equipped_${room}` : 'aivan_equipped';
    const items = await store.getEquippedItems();
    delete items[category];
    localStorage.setItem(key, JSON.stringify(items));
    store.syncClassroomProgress();
    return true;
  },

  purchaseItem: async (itemId, price, category = null) => {
    // Jo omistettua esinettä ei veloiteta uudelleen (esim. kaksoisklikkaus).
    if ((await store.getPurchasedItems()).includes(itemId)) return true;
    if (!(await store.spendSparks(price))) return false;
    const room = store.getRoomCode();
    const key = room ? `aivan_items_${room}` : 'aivan_items';
    const items = await store.getPurchasedItems();
    items.push(itemId);
    localStorage.setItem(key, JSON.stringify(items));
    // equipItem synkronoi koko ostoksen kerralla.
    if (category) await store.equipItem(itemId, category);
    else store.syncClassroomProgress();
    return true;
  },

  hasProgress: () => {
    // Check if user has real progress (sparks, items, completions, or answered questions)
    const sparksStr = localStorage.getItem('aivan_sparks');
    if (sparksStr && parseInt(sparksStr, 10) > 0) return true;
    
    const compsStr = localStorage.getItem('aivan_completions');
    if (compsStr && JSON.parse(compsStr).length > 0) return true;
    
    const itemsStr = localStorage.getItem('aivan_items');
    if (itemsStr && JSON.parse(itemsStr).length > 0) return true;
    
    const qRecords = localStorage.getItem('aivan_question_records');
    if (qRecords && Object.keys(JSON.parse(qRecords)).length > 0) return true;

    return false;
  },
  
  clearSinglePlayer: () => {
    store._setSparksValue('aivan_sparks', 0);
    localStorage.removeItem('aivan_items');
    localStorage.removeItem('aivan_equipped');
    localStorage.removeItem('aivan_completions');
    localStorage.removeItem('completed_lessons');
    localStorage.removeItem('aivan_node_records');
    localStorage.removeItem('aivan_question_records');
    localStorage.removeItem('aivan_question_correctness');
    localStorage.removeItem('aivan_node_stats');
    localStorage.removeItem('aivan_tutorial_completed');
    localStorage.removeItem('aivan_map_tutorial_completed');
    localStorage.removeItem('aivan_garage_tuition');
    localStorage.removeItem('aivan_trophy_tuition');
    localStorage.removeItem('aivan_meter_tutorial_seen');
    localStorage.removeItem('closed_tuition');
    localStorage.removeItem('aivan_last_main');
    localStorage.removeItem('aivan_last_sub');
    localStorage.removeItem('aivan_used_map_boosts');
    localStorage.removeItem('aivan_teacher_boosts');
    localStorage.removeItem('aivan_streak_stats');
    localStorage.removeItem('aivan_global_stats');
    store.setRoomCode(null);
  },

  // --- CLOUD SAVE SYSTEM ---
  exportProgressToCloud: async () => {
    try {
      // Rekisterikilpi ABC-123 turvallisilla satunnaisluvuilla.
      const randomInt = (n) => { const buf = new Uint32Array(1); crypto.getRandomValues(buf); return buf[0] % n; };
      const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      const makeCode = () => `${letters[randomInt(26)]}${letters[randomInt(26)]}${letters[randomInt(26)]}-${100 + randomInt(900)}`;

      const payload = { timestamp: new Date().toISOString() };
      
      for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('aivan_') && key !== 'aivan_room') {
              payload[key] = localStorage.getItem(key);
          }
      }
      
      const timeoutPromise = new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Firebase timeout')), 10000);
      });
      // Säännöt sallivat vain uuden tallennuksen luonnin. Jos koodi on jo käytössä,
      // kirjoitus hylätään ja arvotaan uusi koodi, joten kenenkään tallennus ei katoa.
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = makeCode();
        try {
          await Promise.race([setDoc(doc(db, "saves", code), payload), timeoutPromise]);
          return code;
        } catch (err) {
          if (err?.code !== 'permission-denied') throw err;
        }
      }
      throw new Error('Vapaata tallennuskoodia ei löytynyt. Yritä uudelleen.');
    } catch (err) {
      console.error("Save error:", err);
      return { _error: true, message: err.message || "Tuntematon virhe." };
    }
  },

  importProgressFromCloud: async (code) => {
    try {
      if (!code || typeof code !== 'string') return false;
      const upperCode = code.toUpperCase().trim();
      const docRef = doc(db, "saves", upperCode);
      
      const timeoutPromise = new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Firebase timeout')), 5000);
      });
      const docSnap = await Promise.race([getDoc(docRef), timeoutPromise]);
      
      if (docSnap.exists()) {
          const data = docSnap.data();
          // clear existing aivan_ keys EXCEPT room
          const keysToRemove = [];
          for (let i = 0; i < localStorage.length; i++) {
              const key = localStorage.key(i);
              if (key && key.startsWith('aivan_') && key !== 'aivan_room') {
                  keysToRemove.push(key);
              }
          }
          keysToRemove.forEach(k => localStorage.removeItem(k));
          
          // restore keys
          Object.keys(data).forEach(k => {
              if (k.startsWith('aivan_')) {
                  localStorage.setItem(k, data[k]);
              }
          });
          
          return true;
      } else {
          return false;
      }
    } catch (err) {
      console.error("Load error:", err);
      return false;
    }
  },

  downloadLocalSave: () => {
    const payload = { timestamp: new Date().toISOString(), type: 'aivan_save' };
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('aivan_') && key !== 'aivan_room') {
            payload[key] = localStorage.getItem(key);
        }
    }
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(payload));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", `Aivan_Tallennus_${new Date().toLocaleDateString('fi-FI').replace(/\./g, '-')}.json`);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  },

  importLocalSave: (jsonData) => {
    if (!jsonData || jsonData.type !== 'aivan_save') return false;
    
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('aivan_') && key !== 'aivan_room') keysToRemove.push(key);
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
    
    Object.keys(jsonData).forEach(k => {
        if (k.startsWith('aivan_')) localStorage.setItem(k, jsonData[k]);
    });
    return true;
  },

  getQuestions: () => {
    // Deep clone default to avoid reference mutations
    const cats = JSON.parse(JSON.stringify(defaultCategories));
    // Luonnoskysymykset (draft: true, esim. kuva vielä tulossa) näytetään vain, kun
    // localStorage.aivan_show_drafts = '1' tai osoitteessa on ?luonnokset
    let showDrafts = false;
    try {
      showDrafts = localStorage.getItem('aivan_show_drafts') === '1' || /luonnokset/.test(window.location.search + window.location.hash);
    } catch {
      showDrafts = false;
    }
    if (!showDrafts) {
      cats.forEach((c) => c.subcategories.forEach((sub) => { sub.questions = sub.questions.filter((q) => !q.draft); }));
    }
    return cats;
  },

  // --- TEST MODE ---
  getTestMode: () => localStorage.getItem('aivan_test_mode') === 'true',
  setTestMode: (val) => localStorage.setItem('aivan_test_mode', val ? 'true' : 'false'),

  

  // --- BUG REPORTS ---
  saveBugReport: async (questionId, text) => {
    try {
      await addDoc(collection(db, 'bug_reports'), {
        questionId,
        text,
        date: new Date().toISOString()
      });
    } catch (e) {
      console.error('saveBugReport error:', e);
    }
  },

  // --- CLASSROOM MODE ---
  getClassroomCode: () => localStorage.getItem('aivan_classroom') || null,
  getClassroomNickname: () => localStorage.getItem('aivan_classroom_name') || null,
  setClassroomCode: (code, nickname) => {
    if (code) {
      localStorage.setItem('aivan_classroom', code);
      if (nickname) localStorage.setItem('aivan_classroom_name', nickname);
    } else {
      localStorage.removeItem('aivan_classroom');
      localStorage.removeItem('aivan_classroom_name');
    }
  },

  // Samaan tapahtumaan (esim. yksi vastaus tai ostos) kuuluvat tallennuspyynnöt yhdistetään yhdeksi
  // kirjoitukseksi, mikä säästää tietokannan lukuja. Kirjoitus lähtee heti, kun käynnissä oleva
  // käsittely on päivittänyt kaikki tiedot, joten pilveen ei päädy puolivalmista tilannetta.
  // Viive on tarkoituksella 0 ms: pidempi viive voisi hukata viimeisen muutoksen, kun sivu suljetaan.
  // (queueMicrotask ei kävisi: se ehtisi ennen addSparksin jatkoa.)
  _pendingSync: null,
  syncClassroomProgress: () => {
    if (!store._pendingSync) {
      store._pendingSync = new Promise((resolve) => setTimeout(() => {
        store._pendingSync = null;
        resolve(store.writeClassroomProgressNow());
      }, 0));
    }
    return store._pendingSync;
  },

  // Kirjoittaa tilanteen heti. Tavallisesti käytetään syncClassroomProgress-funktiota; tätä vain,
  // kun kirjoituksen pitää lähteä ennen seuraavaa tietokantakirjoitusta.
  writeClassroomProgressNow: async () => {
    const code = store.getClassroomCode();
    const nickname = store.getClassroomNickname();
    if (!code || !nickname) return;
    
    try {
      const sparks = parseInt(localStorage.getItem('aivan_sparks') || '0', 10);
      const stats = store.getNodeStats();
      let platinum = 0, gold = 0, silver = 0, bronze = 0;
      Object.keys(stats).forEach(nodeId => {
          const stat = stats[nodeId];
          if (!stat || stat.total === 0) return;
          if (stat.correct === stat.total) platinum++;
          else if (stat.correct >= Math.floor(stat.total * 0.9)) gold++;
          else if (stat.correct >= Math.floor(stat.total * 0.7)) silver++;
          else if (stat.correct >= 2) bronze++;
      });
      
      const location = store.getLastLocation() || { main: '', sub: '' };
      const locStr = location.main ? (location.sub ? `${location.main} -> ${location.sub}` : location.main) : 'Lobby';

      const rawData = {};
      for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('aivan_') && key !== 'aivan_room') {
              rawData[key] = localStorage.getItem(key);
          }
      }

      let globalStats = { attempts: 0, correct: 0 };
      try {
          globalStats = JSON.parse(localStorage.getItem('aivan_global_stats') || '{"attempts":0, "correct":0}');
      } catch(error) { console.error(error); }

      const dataPayload = {
        sparks,
        medals: { platinum, gold, silver, bronze },
        location: locStr,
        globalStats,
        rawData,
        lastPing: serverTimestamp(),
        lastUpdate: serverTimestamp()
      };
      
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Firebase timeout')), 5000));
      await Promise.race([setDoc(doc(db, "class_sessions", code, "players", nickname), dataPayload, { merge: true }), timeoutPromise]);
      return true;
    } catch (err) {
      console.error('Luokkatilan synkronointi epäonnistui:', err);
      return false;
    }
  },

  pingPresence: async () => {
    const code = store.getClassroomCode();
    const nickname = store.getClassroomNickname();
    if (!code || !nickname) return;
    try {
      await updateDoc(doc(db, "class_sessions", code, "players", nickname), {
          lastPing: serverTimestamp()
      });
    } catch (err) {
      console.error('Ping failed:', err);
    }
  },

  // Oppilaan tehtävistä tähän mennessä keräämät kipinät (opettajan paneeliin): kysymyskohtaisten
  // ennätysten summa. Ostokset eivät pienennä sitä, eikä siihen lasketa aloituskipinöitä tai lahjoja.
  getEarnedFromTasks: (player) => {
    try {
      const records = JSON.parse(player?.rawData?.aivan_question_records || '{}');
      return Object.values(records).reduce((sum, v) => sum + (Number(v) || 0), 0);
    } catch {
      return 0;
    }
  },

  // --- OPETTAJAN KIRJOITUKSET ---
  // Tietokannan säännöt vaativat, että jokaisessa opettajan kirjoituserässä on mukana
  // class_sessions/{code}/private/auth -dokumentin kirjoitus luokan avaimella (token).
  // Avaimen antaa pelin palvelin oikealla PIN-koodilla (store.teacherApi: create / login).
  // Väärällä avaimella koko erä hylätään (permission-denied).
  teacherBatch: async (code, token, build) => {
    const batch = writeBatch(db);
    batch.set(doc(db, 'class_sessions', code, 'private', 'auth'), { token, lastAuthAt: serverTimestamp() });
    if (build) build(batch);
    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Firebase timeout')), 8000));
    await Promise.race([batch.commit(), timeoutPromise]);
  },

  isPermissionDenied: (err) => err?.code === 'permission-denied',

  // Opettajan kirjautumisrajapinta pelin omalla palvelimella (server/teacherApi.js).
  // Palauttaa { status, data }. status 0 = palvelimeen ei saatu yhteyttä.
  teacherApi: async (action, body) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(`/api/teacher/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      let data = {};
      try { data = await res.json(); } catch { /* ei JSON-vastausta */ }
      return { status: res.status, data };
    } catch {
      return { status: 0, data: {} };
    } finally {
      clearTimeout(timer);
    }
  },

  // Käsijarru vapautuu itsestään, jos opettaja unohtaa sen päälle. Muuten unohdettu
  // käsijarru estäisi oppilaiden pelaamisen seuraavalla tunnilla, kunnes opettaja
  // ehtii kirjautua paneeliin. Oppilaan ruutu ja opettajan paneeli käyttävät samaa sääntöä.
  PAUSE_MAX_MS: 3 * 60 * 60 * 1000,

  // Parkkeeraus on käsijarru, joka ei vanhene: peli jatkuu vasta, kun opettaja käynnistää auton.
  isClassParked: (session) => session?.status === 'parked',

  isClassPaused: (session) => {
    if (store.isClassParked(session)) return true;
    if (!session || session.status !== 'paused') return false;
    const pausedAt = session.pausedAt?.toMillis?.() ?? (session.pausedAt?.seconds ? session.pausedAt.seconds * 1000 : null);
    // Vanhoissa tauoissa ei ole aikaleimaa. Ne tulkitaan vanhentuneiksi.
    if (!pausedAt) return false;
    return Date.now() - pausedAt < store.PAUSE_MAX_MS;
  },

  // Oppilaskohtainen käsijarru (pelaajadokumentin teacherPausedAt). Vanhenee samoin kuin luokan käsijarru.
  isPlayerPaused: (player) => {
    const t = player?.teacherPausedAt;
    const pausedAt = t?.toMillis?.() ?? (t?.seconds ? t.seconds * 1000 : null);
    if (!pausedAt) return false;
    return Date.now() - pausedAt < store.PAUSE_MAX_MS;
  },

  // Kutsuu callbackia luokan koko tilalla (tai nullilla, jos luokkaa ei ole).
  listenToClassroomStatus: (code, callback) => {
    return onSnapshot(doc(db, "class_sessions", code), (docSnap) => {
      callback(docSnap.exists() ? docSnap.data() : null);
    }, (err) => {
      console.error('Luokan tilan kuuntelu epäonnistui:', err);
      callback(null);
    });
  },

  // onPlayer saa joka muutoksella oman pelaajadokumentin (tai nullin): oppilaskohtainen käsijarru ja merkintä.
  listenToTeacherGifts: (code, nickname, callback, onPlayer) => {
    return onSnapshot(doc(db, "class_sessions", code, "players", nickname), (docSnap) => {
      if (onPlayer) onPlayer(docSnap.exists() ? docSnap.data() : null);
      if (docSnap.exists()) {
        const data = docSnap.data();
        let updated = false;

        const processedSparksId = localStorage.getItem('aivan_last_teacher_spark_id');
        if (data.teacherGift && data.teacherGift.amount && String(data.teacherGift.id) !== processedSparksId) {
          localStorage.setItem('aivan_last_teacher_spark_id', String(data.teacherGift.id));
          const key = 'aivan_sparks';
          const savedHash = localStorage.getItem(key + '_hash');
          const valStr = localStorage.getItem(key) || '0';
          const expectedHash = store._generateSparksHash(parseInt(valStr, 10));
          let current = parseInt(valStr, 10);
          if (savedHash && savedHash !== expectedHash) current = 0;
          store._setSparksValue(key, current + data.teacherGift.amount);
          updated = true;
          if (callback) callback({ sparks: data.teacherGift.amount });
        }
        
        const processedBoostsId = localStorage.getItem('aivan_last_teacher_boost_id');
        if (data.teacherBoostsGift && data.teacherBoostsGift.amount && String(data.teacherBoostsGift.id) !== processedBoostsId) {
           localStorage.setItem('aivan_last_teacher_boost_id', String(data.teacherBoostsGift.id));
           const currentBoosts = store.getTeacherBoosts();
           const color = data.teacherBoostsGift.color;
           currentBoosts[color] = (currentBoosts[color] || 0) + data.teacherBoostsGift.amount;
           localStorage.setItem('aivan_teacher_boosts', JSON.stringify(currentBoosts));
           updated = true;
           if (callback) callback({ boosts: { [color]: data.teacherBoostsGift.amount } });
        }

        if (updated) {
            // Saadut palkinnot heti pilveen, jotta ne näkyvät opettajalle ja säilyvät uudelleen liityttäessä.
            // Heti eikä yhdistettynä: tallennuksen pitää lähteä ennen kuin palkinto kuitataan.
            store.writeClassroomProgressNow();
            updateDoc(doc(db, "class_sessions", code, "players", nickname), {
              teacherGift: null,
              teacherBoostsGift: null
            });
        }
      }
    });
  },

  joinClassroom: async (code, nickname) => {
      try {
          const upperCode = code.toUpperCase().trim();
          const docRef = doc(db, "class_sessions", upperCode, "players", nickname);
          
          try {
             const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Firebase timeout')), 5000));
             const sessionDoc = await Promise.race([getDoc(doc(db, "class_sessions", upperCode)), timeoutPromise]);
             if (sessionDoc.exists()) {
                const rt = sessionDoc.data().requireTutorial;
                if (typeof rt === 'boolean') {
                    store.setTutorialSkipped(!rt);
                }
             }
          } catch(error) { console.error(error); }
          
          let fetchError = false;
          let docSnap;
          try { 
              const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Firebase timeout')), 5000));
              docSnap = await Promise.race([getDoc(docRef), timeoutPromise]); 
          } catch(error) { 
              console.error(error); 
              fetchError = true;
          }
          
          if (fetchError) return 'error';
          
          if (docSnap && docSnap.exists() && docSnap.data().rawData) {
              const data = docSnap.data().rawData;
              const keysToRemove = [];
              for (let i = 0; i < localStorage.length; i++) {
                  const key = localStorage.key(i);
                  if (key && key.startsWith('aivan_') && key !== 'aivan_room') keysToRemove.push(key);
              }
              keysToRemove.forEach(k => localStorage.removeItem(k));
              
              Object.keys(data).forEach(k => {
                  if (k.startsWith('aivan_')) localStorage.setItem(k, data[k]);
              });
              
              store.setClassroomCode(upperCode, nickname);
              return true; // Resumed
          } else {
              store.clearSinglePlayer();
              store.setClassroomCode(upperCode, nickname);
              
              // Aloituskipinät ennen ensimmäistä synkronointia: pilveen ei saa koskaan jäädä
              // uutta oppilasta ilman niitä, koska uudelleen liittyminen palauttaa pilven tilanteen.
              store._setSparksValue('aivan_sparks', START_SPARKS);

              if (store.getTutorialSkipped()) {
                  store.grantSkipTutorialRewards();
              }
              
              await store.syncClassroomProgress();
              return false; // New
          }
      } catch (error) {
          console.error(error);
          return 'error';
      }
  },
};
