// THE CASE OF THE MISSING FLOPPA — Main Point-and-Click Detective Engine
// 6 Chapters, 10 Illustrated Scenes, 65+ Interactive Hotspots, 20 Logical Puzzles,
// Inventory + Item Combining, Detective Evidence Board, John Pork's Phone,
// Branching Dialogues, Easter Eggs, Achievements, Save/Load & 3 Endings.

import {
  GAME_META, CHARACTERS, CHAPTERS, SCENES, ITEMS, COMBINATIONS, PUZZLES,
  EVIDENCE_CLUES, BOARD_LINKS, DIALOGUES, PHONE_CALLS, JOHN_VOICEMAILS,
  FRIDGE_JOKES, ACHIEVEMENTS, ENDINGS,
} from './data.js?v=20261216133009';
import { createAudio } from './audio.js?v=20261216133009';
import { getPortraitSVG, renderScene } from './art.js?v=20261216133009';
import { createPuzzleModal } from './puzzles.js?v=20261216133009';
import { createUI } from './ui.js?v=20261216133009';

const SAVE_KEY = 'dillion:missingfloppa:save:v1';
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function init() {
  const boot = document.getElementById('mf-boot');
  const canvas = document.getElementById('mf-canvas');
  const ctx = canvas.getContext('2d');
  const audio = createAudio();
  const puzzles = createPuzzleModal(document.body, (name, opts) => audio.sfx(name, opts), {
    onHint: () => { state.hintsUsed++; saveGame(true); },
  });

  const settings = { volume: 0.85, music: 0.55, muted: false };

  const state = {
    screen: 'title', // title | play
    sceneId: 'office',
    chapterIdx: 0,
    inventory: ['detective_badge'],
    selectedItem: null,
    clues: [],
    linkedBoards: [],
    solvedPuzzles: [],
    flags: {},
    unlockedScenes: ['office', 'hallway'],
    achievements: [],
    messages: [],
    voicemails: [],
    fridgeClicks: 0,
    johnCalls: 0,
    bathtubExamined: false,
    ended: false,
    boardSel: null,
    credibility: 5,
    maxCredibility: 5,
    mistakes: 0,
    hintsUsed: 0,
    reprimands: 0,
    boardWrongStreak: 0,
  };

  let hoverHotspot = null;
  let animT = 0;

  // ------------------------------------------------------------------ Helpers
  function currentScene() { return SCENES[state.sceneId] || SCENES.office; }
  function currentChapter() { return CHAPTERS[Math.min(CHAPTERS.length - 1, state.chapterIdx)] || CHAPTERS[0]; }

  function detectiveRank() {
    const score = state.solvedPuzzles.length * 5 + state.linkedBoards.length * 6 - state.mistakes * 4 - state.hintsUsed * 3 - state.reprimands * 12;
    if (state.reprimands === 0 && state.hintsUsed === 0 && state.mistakes <= 1 && state.solvedPuzzles.length >= 10) return 'S+ (NOIR LEGEND)';
    if (score >= 45 && state.reprimands === 0) return 'S (MASTER SLEUTH)';
    if (score >= 25) return 'A (SHARP DETECTIVE)';
    if (score >= 10) return 'B (GUMSHOE)';
    return 'C (ROOKIE PIG)';
  }

  function loseCredibility(reason = 'Careless detective work!') {
    state.mistakes++;
    state.credibility = Math.max(0, state.credibility - 1);
    ui.flashCredibility();
    if (state.credibility <= 0) {
      state.reprimands++;
      state.credibility = 3;
      ui.toast(`🚨 CHIEF'S REPRIMAND #${state.reprimands}: "${reason}" — Credibility reset to 3★ (affects Final Rank!)`);
    } else {
      ui.toast(`⚠️ -1 Credibility (${state.credibility}/${state.maxCredibility}★): ${reason}`);
    }
    saveGame(true);
    syncUI();
  }

  function gainCredibility() {
    if (state.credibility < state.maxCredibility) {
      state.credibility++;
      syncUI();
    }
  }

  function visibleHotspots(scene = currentScene()) {
    return (scene.hotspots || []).filter((hs) => {
      if (hs.hiddenIfFlag && state.flags[hs.hiddenIfFlag]) return false;
      if (hs.showIfFlag && !state.flags[hs.showIfFlag]) return false;
      if (hs.kind === 'pickup' && hs.itemReward && state.inventory.includes(hs.itemReward)) return false;
      return true;
    });
  }

  function completionPct() {
    const pDone = state.solvedPuzzles.length;
    const cDone = state.clues.length;
    const aDone = state.achievements.length;
    const total = PUZZLES.length + Object.keys(EVIDENCE_CLUES).length + ACHIEVEMENTS.length;
    return Math.min(100, Math.round(((pDone + cDone + aDone) / Math.max(1, total)) * 100));
  }

  function syncUI() {
    const ch = currentChapter();
    const sc = currentScene();
    const canLink = BOARD_LINKS.some((L) => !state.linkedBoards.includes(L.id) && state.clues.includes(L.a) && state.clues.includes(L.b));
    ui.updateHeader({
      chapter: { num: ch.number || (state.chapterIdx + 1), title: ch.title },
      sceneName: sc.name,
      pct: completionPct(),
      hasBoardHint: canLink,
      hasPhoneUnread: state.messages.some((m) => m.unread),
      credibility: state.credibility,
      maxCredibility: state.maxCredibility,
    });
    const invObjs = state.inventory.map((id) => ITEMS[id]).filter(Boolean);
    ui.renderInventory(invObjs, state.selectedItem, (id) => {
      state.selectedItem = id;
      audio.sfx('click');
      if (id && ITEMS[id]) ui.say(`Selected: ${ITEMS[id].name} — ${ITEMS[id].desc || ''}`, 3200);
      syncUI();
    }, handleCombineItems);
  }

  function unlockAchievement(id) {
    if (state.achievements.includes(id)) return;
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    if (!a) return;
    state.achievements.push(id);
    audio.sfx('achievement');
    ui.toast(`🏆 Achievement Unlocked: ${a.title} — ${a.description || a.desc || ''}`, 'ach');
    syncUI();
  }

  function addItem(id, silent = false) {
    if (!id || !ITEMS[id] || state.inventory.includes(id)) return;
    state.inventory.push(id);
    if (!silent) {
      audio.sfx('pickup');
      ui.toast(`🎒 Collected: ${ITEMS[id].icon || '📦'} ${ITEMS[id].name}`);
    }
    // Check Secret Ending C relics
    if (['floppa_manifesto', 'golden_medallion', 'gosha_polaroid'].every((r) => state.inventory.includes(r))) {
      solvePuzzle('p20');
      ui.toast('✨ ALL 3 ANCIENT FLOPPA RELICS COLLECTED! Secret Ending Unlocked!', 'ach');
    }
    syncUI();
  }

  function addClue(id) {
    if (!id || !EVIDENCE_CLUES[id] || state.clues.includes(id)) return;
    state.clues.push(id);
    audio.sfx('clue');
    ui.toast(`📌 Evidence Pinned: ${EVIDENCE_CLUES[id].title}`);
    syncUI();
  }

  function unlockScene(id) {
    if (!id || !SCENES[id] || state.unlockedScenes.includes(id)) return;
    state.unlockedScenes.push(id);
    ui.toast(`🗺️ New Location Unlocked: ${SCENES[id].name}`);
  }

  function setChapter(idx) {
    if (idx <= state.chapterIdx || idx >= CHAPTERS.length) return;
    state.chapterIdx = idx;
    const ch = CHAPTERS[idx];
    audio.sfx('chapter');
    ui.showChapterBanner(ch.number || (idx + 1), ch.title);
    // Chapter-specific ambient phone calls
    if (idx === 1) setTimeout(() => triggerPhoneCall('ch2_unknown_call'), 4500);
    if (idx === 2) setTimeout(() => triggerPhoneCall('ch3_bingus_buttdial'), 5000);
    if (idx === 3) setTimeout(() => triggerPhoneCall('ch4_tim_panic'), 5000);
    if (idx === 4) setTimeout(() => triggerPhoneCall('ch5_john_hint'), 4800);
    saveGame(true);
    syncUI();
  }

  function solvePuzzle(id) {
    if (!id || state.solvedPuzzles.includes(id)) return;
    state.solvedPuzzles.push(id);
    const p = PUZZLES.find((x) => x.id === id);
    if (p) {
      if (p.rewardFlag) state.flags[p.rewardFlag] = true;
      if (p.rewardItem) addItem(p.rewardItem);
      if (p.rewardClue) addClue(p.rewardClue);
      gainCredibility();
      ui.toast(`✅ Puzzle Solved (${state.solvedPuzzles.length}/20): ${p.title}`);
    }
    if (state.solvedPuzzles.length >= 20) unlockAchievement('master_detective');
    saveGame(true);
    syncUI();
  }

  function goToScene(id) {
    if (!SCENES[id]) return;
    if (!state.unlockedScenes.includes(id)) unlockScene(id);
    state.sceneId = id;
    hoverHotspot = null;
    ui.closeVerbMenu();
    ui.setHover(null);
    audio.sfx('door');
    audio.setMusicMode(SCENES[id].musicMode || 'office');
    // Auto-advance chapters on milestone rooms
    if (id === 'floppa_living') setChapter(1);
    if (id === 'bingus_hideout') setChapter(2);
    if (id === 'cheese_lab') setChapter(3);
    if (id === 'underground_entry' || id === 'underground_vault') setChapter(4);
    if (id === 'underground_vault' && state.solvedPuzzles.includes('p19')) setChapter(5);
    ui.say(SCENES[id].subtitle || SCENES[id].name, 3400);
    saveGame(true);
    syncUI();
  }

  function pushText(from, text) {
    state.messages.unshift({ from, text, unread: true });
    audio.sfx('text_ping');
    syncUI();
  }

  // ------------------------------------------------------------------ Phone Calls
  function triggerPhoneCall(callId) {
    const c = PHONE_CALLS[callId];
    if (!c || ui.isCallOpen()) return;
    if (callId !== 'opening_call' && (puzzles.isOpen() || ui.isModalOpen() || ui.isDialogueOpen())) {
      setTimeout(() => { if (state.screen === 'play') triggerPhoneCall(callId); }, 3500);
      return;
    }
    audio.playRingtone(true);
    const acceptScript = (c.lines || []).map((l) => `${(CHARACTERS[l.speaker]?.name || l.speaker)}: ${l.text}`).join(' ');
    ui.showIncomingCall({
      callerName: c.callerName || 'JOHN PORK',
      callerSub: c.subtitle || 'Incoming Encrypted Call',
      charId: c.callerId || 'john_pork',
      ringText: c.banner || 'JOHN PORK IS CALLING…',
      acceptText: acceptScript || '“Find Floppa. Trust nobody.” *CLICK*',
      declineText: 'You declined the call… Seconds later a frantic voicemail drops onto your phone: “Find Floppa. Trust nobody. Check Apt #404!”',
      onDone: (accepted) => {
        if (c.unlocksAchievement && accepted) unlockAchievement(c.unlocksAchievement);
        if (c.clueReward) addClue(c.clueReward);
        state.voicemails.unshift({ from: c.callerName, text: accepted ? acceptScript : '“Find Floppa. Trust nobody.”' });
        pushText(c.callerName, accepted ? (c.lines?.[c.lines.length - 1]?.text || 'Find Floppa.') : 'Bro why did you decline?! Check Apt #404!');
        if (callId === 'opening_call') {
          addItem('john_phone', true);
          ui.say('Line went dead. Check the Detective Office files, then head out the door to Floppa’s Apartment #404!', 5500);
        }
        saveGame(true);
      },
    });
  }

  // ------------------------------------------------------------------ Item Combinations
  function handleCombineItems(idA, idB) {
    const combo = COMBINATIONS.find((c) => (c.a === idA && c.b === idB) || (c.a === idB && c.b === idA));
    state.selectedItem = null;
    if (!combo) {
      audio.sfx('error');
      ui.say(`Combining ${ITEMS[idA]?.name} with ${ITEMS[idB]?.name} accomplishes nothing—except making you look suspicious.`, 3500);
      syncUI();
      return;
    }
    audio.sfx('combine');
    if (combo.consumeA) state.inventory = state.inventory.filter((x) => x !== combo.a);
    if (combo.consumeB) state.inventory = state.inventory.filter((x) => x !== combo.b);
    if (combo.flagSet) state.flags[combo.flagSet] = true;
    if (combo.resultItem) addItem(combo.resultItem);
    if (combo.puzzleId) solvePuzzle(combo.puzzleId);
    if (combo.clueReward) addClue(combo.clueReward);
    ui.say(combo.message || 'Items combined!', 5500);
    syncUI();
  }

  // ------------------------------------------------------------------ Ace-Attorney Cross-Examinations
  function launchCrossExam(suspectId) {
    const pinned = state.clues.map((id) => EVIDENCE_CLUES[id]).filter(Boolean);
    if (!pinned.length) {
      ui.say('You have no Evidence Clues pinned yet! Gather clues around Meme City before cross-examining suspects.', 4500);
      return;
    }
    if (suspectId === 'bingus') {
      puzzles.openCrossExam({
        title: 'Cross-Examination: Bingus’s Alibi',
        charId: 'bingus',
        charName: 'Bingus',
        role: 'Proprietor of The Hairless Lounge',
        getPortraitSVG,
        clues: pinned,
        statements: [
          { text: 'I was right here at The Hairless Lounge all night polishing my velvet chaise.' },
          { text: 'Yes, Floppa and I had a famous internet rivalry—everybody loves good drama for the timeline.' },
          {
            text: 'I have NEVER once set foot inside Apartment #404, and my paparazzi photo proves I was at a gala on FEB 30!',
            weakness: ['clue_hairless_paw', 'clue_doctored_photo'],
            breakText: 'BINGUS: “GASP! Fine—I snuck into #404 to warn Floppa! And I faked the gala photo so the Syndicate wouldn’t trace me! Check my Velvet Diary—the code is our secret Truce date on my photo under UV light!”',
          },
          { text: 'Ask my bouncer Sphynx Steve if you don’t believe me. I demand my lawyer!' },
        ],
        onSolve: () => {
          state.flags.bingus_cracked = true;
          solvePuzzle('p6');
          addClue('clue_bingus_ally');
          unlockScene('cheese_lab');
          ui.say('OBJECTION! Bingus cracked under pressure and admitted he was trying to WARN Floppa! Cheddar Tech Lab unlocked!', 6000);
        },
        onFail: (reason) => loseCredibility(reason),
      });
      return;
    }
    if (suspectId === 'tim_cheese') {
      puzzles.openCrossExam({
        title: 'Cross-Examination: Tim Cheese’s Servers',
        charId: 'tim_cheese',
        charName: 'Tim Cheese',
        role: 'Cheddar Tech Chief Architect',
        getPortraitSVG,
        clues: pinned,
        statements: [
          { text: 'Look, detective, I just run artisanal dairy cloud infrastructure. I’m a mouse of science!' },
          { text: 'Those rumors blaming me for John Pork’s disappearance are total tabloid garbage!' },
          {
            text: 'My Cheddar Tech routers have NEVER routed a single “John Pork Is Calling” signal, and I never delivered anything near #404!',
            weakness: ['clue_spoofed_calls', 'clue_torn_receipt'],
            breakText: 'TIM CHEESE: “EEK! Okay, okay!! The Viral Engagement Syndicate hijacked my routers to spoof John Pork’s calls AND frame me! I shredded a warning memo—reconstruct it and head to Rainy Meme Alley!”',
          },
          { text: 'Wait—did you touch my laser grid?! Do you know how much Swiss-grade optics cost?!' },
        ],
        onSolve: () => {
          state.flags.tim_cracked = true;
          solvePuzzle('p16');
          addClue('clue_syndicate_contract');
          unlockScene('underground_entry');
          ui.say('OBJECTION! Tim Cheese confessed the Viral Engagement Syndicate hijacked his routers! Rainy Meme Alley unlocked!', 6000);
        },
        onFail: (reason) => loseCredibility(reason),
      });
    }
  }

  // ------------------------------------------------------------------ Branching Dialogue Runner
  function startDialogue(charId) {
    const tree = DIALOGUES[charId];
    if (!tree) { ui.say(`${CHARACTERS[charId]?.name || charId} has nothing more to say.`); return; }
    const showNode = (nodeId) => {
      const node = tree.nodes[nodeId];
      if (!node) { ui.showDialogue(null); return; }
      const chInfo = CHARACTERS[node.speaker || charId] || { name: charId, role: '' };
      audio.sfx('voice', { character: node.speaker || charId });
      if (node.giveItem) addItem(node.giveItem);
      if (node.giveClue) addClue(node.giveClue);
      if (node.setFlag) state.flags[node.setFlag] = true;
      if (node.solvePuzzle) solvePuzzle(node.solvePuzzle);
      if (node.unlockScene) unlockScene(node.unlockScene);
      if (node.unlockAchievement) unlockAchievement(node.unlockAchievement);

      const opts = (node.options || []).filter((o) => {
        if (o.reqClue && !state.clues.includes(o.reqClue)) return false;
        if (o.reqItem && !state.inventory.includes(o.reqItem)) return false;
        if (o.reqFlag && !state.flags[o.reqFlag]) return false;
        return true;
      });

      const uiChoices = opts.map((o) => ({
        label: o.label,
        evidence: !!(o.reqClue || o.reqItem),
        primary: !!o.primary,
        onPick: () => {
          if (o.triggerEnding) { ui.showDialogue(null); showEnding(o.triggerEnding); return; }
          if (o.next) showNode(o.next);
          else ui.showDialogue(null);
        },
      }));
      if (nodeId === (tree.startNode || 'root') && (charId === 'bingus' && !state.flags.bingus_cracked || charId === 'tim_cheese' && !state.flags.tim_cracked)) {
        uiChoices.unshift({
          label: `⚖️ CROSS-EXAMINE ${chInfo.name.toUpperCase()} (Expose Lie with Evidence!)`,
          evidence: true,
          onPick: () => { ui.showDialogue(null); launchCrossExam(charId); },
        });
      }
      if (!uiChoices.length) uiChoices.push({ label: 'End Conversation', primary: true, onPick: () => ui.showDialogue(null) });

      ui.showDialogue({
        charId: node.speaker || charId,
        name: chInfo.name,
        role: chInfo.role || '',
        text: node.text,
        choices: uiChoices,
      });
    };
    showNode(tree.startNode || 'root');
  }

  // ------------------------------------------------------------------ Final Accusation & Endings
  function openFinalConfrontation() {
    setChapter(5);
    const hasSecret = ['floppa_manifesto', 'golden_medallion', 'gosha_polaroid'].every((r) => state.inventory.includes(r)) || state.solvedPuzzles.includes('p20');
    ui.showDialogue({
      charId: 'big_floppa',
      name: 'Big Floppa (Gosha) & John Pork',
      role: 'Found Alive in the Underground Sanctum!',
      text: 'Big Floppa blinks slowly with majestic unimpressed calm. John Pork grabs your shoulders: “Detective! The Viral Engagement Syndicate tried to stage our disappearance for infinite clicks—and framed both Bingus AND Tim Cheese! We’ve got the live broadcast feed right here. How do we end this case?”',
      choices: [
        { label: '📺 ENDING A: Expose the Viral Syndicate & Clear Bingus + Tim Cheese! (THE TRUTH)', primary: true, onPick: () => { ui.showDialogue(null); showEnding('ending_a'); } },
        { label: '🚔 ENDING B: Arrest Bingus & Tim Cheese Anyway! (THE WRONG SUSPECT)', onPick: () => { ui.showDialogue(null); showEnding('ending_b'); } },
        ...(hasSecret ? [{ label: '✨ SECRET ENDING C: Activate the 3 Ancient Relics — THE GREAT FLOPPENNING!', evidence: true, onPick: () => { ui.showDialogue(null); showEnding('ending_c'); } }] : []),
        { label: 'Keep Exploring First', onPick: () => ui.showDialogue(null) },
      ],
    });
  }

  function showEnding(code) {
    const E = ENDINGS[code] || ENDINGS.ending_a;
    state.ended = true;
    if (E.achievementId) unlockAchievement(E.achievementId);
    audio.setMusicMode('finale');
    audio.sfx('chapter');
    saveGame(true);
    ui.openModal(`
      <div style="text-align:center">
        <div style="font-size:11px;letter-spacing:.26em;text-transform:uppercase;color:${esc(E.accentColor || '#f5c36c')};font-weight:900">${esc(E.code)} · ${esc(E.subtitle || '')}</div>
        <h2 style="font-family:Georgia,serif;font-size:34px;color:#f5c36c;margin:6px 0 8px">${esc(E.title)}</h2>
        <div style="padding:8px 12px;border-radius:10px;background:rgba(255,255,255,.07);border:1px solid rgba(245,195,108,.4);font-size:12px;font-weight:800;color:#7be8ff;margin-bottom:14px">${esc(E.headline)}</div>
        <div style="display:flex;justify-content:center;gap:14px;margin-bottom:14px">
          <div class="end-port" style="width:76px;height:76px;border-radius:50%;overflow:hidden;border:2px solid #f5c36c">${getPortraitSVG('big_floppa')}</div>
          <div class="end-port" style="width:76px;height:76px;border-radius:50%;overflow:hidden;border:2px solid #ff6ab0">${getPortraitSVG('john_pork')}</div>
        </div>
        ${(E.epilogue || []).map((p) => `<p style="font-size:13.5px;color:#eee6fa;line-height:1.5;margin:8px auto;max-width:580px">${esc(p)}</p>`).join('')}
        <div style="display:inline-block;padding:6px 14px;border-radius:999px;background:rgba(245,195,108,.16);border:1.5px solid #f5c36c;color:#ffd21f;font-size:13px;font-weight:900;margin:6px 0 10px">🏅 DETECTIVE RANK: ${esc(detectiveRank())}</div>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:14px;margin:8px 0 14px;font-size:12.5px;color:#9fc0f5">
          <span>Puzzles: <b style="color:#5ef2a4">${state.solvedPuzzles.length}/20</b></span>
          <span>Clues: <b style="color:#f5c36c">${state.clues.length}/${Object.keys(EVIDENCE_CLUES).length}</b></span>
          <span>Mistakes: <b style="color:#ff80c0">${state.mistakes}</b></span>
          <span>Hints Used: <b style="color:#7be8ff">${state.hintsUsed}</b></span>
          <span>Completion: <b style="color:#fff">${completionPct()}%</b></span>
        </div>
        <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:16px">
          <button class="btn" id="mf-end-keep">🔎 Continue Exploring</button>
          <button class="btn sec" id="mf-end-new">🔄 New Case (Try Another Ending)</button>
          <a class="btn ghost" href="index.html">← Studio</a>
        </div>
      </div>`, (m) => {
      m.querySelector('#mf-end-keep').onclick = () => ui.closeModal();
      m.querySelector('#mf-end-new').onclick = () => { ui.closeModal(); startNewGame(); };
    });
  }

  // ------------------------------------------------------------------ Hotspot Action Handler
  function runHotspotVerb(hs, verb) {
    if (verb === 'Examine') {
      audio.sfx('click');
      // Special Easter Eggs on Examine!
      if (hs.id === 'floppa_bathtub') {
        audio.sfx('splash');
        if (!state.bathtubExamined) {
          state.bathtubExamined = true;
          unlockAchievement('bath_time_gregory');
        }
        state.flags.steam_cipher_seen = true;
        // steam cipher reveals 1221 for the Gosha portrait safe (p4)
        ui.say('Big Floppa’s legendary clawfoot bathtub! Warm steam rises onto the mirror, revealing four misty digits scratched in the glass: 1-2-2-1 (Floppa Friday’s sacred date!).', 6500);
        return;
      }
      if (hs.id === 'floppa_fridge') {
        audio.sfx('fridge');
        const jk = FRIDGE_JOKES[Math.min(state.fridgeClicks, FRIDGE_JOKES.length - 1)]; const joke = typeof jk === 'string' ? jk : (jk?.text || '');
        state.fridgeClicks++;
        if (state.fridgeClicks >= 5) unlockAchievement('fridge_raider');
        if (state.fridgeClicks >= 2 && !state.inventory.includes('mysterious_drink')) addItem('mysterious_drink');
        ui.say(joke, 5200);
        return;
      }
      if (hs.clueReward) addClue(hs.clueReward);
      ui.say(hs.examineText || `Nothing unusual about ${hs.name}.`, 5000);
      return;
    }

    // Use selected inventory item on hotspot
    if (verb.startsWith('Use ')) {
      const itId = state.selectedItem;
      state.selectedItem = null;
      syncUI();
      if (hs.id === 'door_404' && itId === 'floppa_keys') {
        solvePuzzle('p1');
        unlockScene('floppa_living'); unlockScene('floppa_kitchen'); unlockScene('floppa_bath');
        goToScene('floppa_living');
        return;
      }
      if (hs.id === 'office_pc' && (itId === 'encrypted_usb' || itId === 'usb_drive')) {
        solvePuzzle('p3');
        addClue('clue_syndicate_contract');
        ui.say('You plug the Encrypted USB into your Detective PC! Deleted studio blueprints and a Viral Engagement Syndicate contract flood the screen!', 6000);
        return;
      }
      if (hs.id === 'laser_grid' && itId === 'mysterious_drink') {
        audio.sfx('splash');
        state.flags.labLaserOff = true;
        solvePuzzle('p10');
        ui.say('You splash Floppa’s suspiciously cement-like drink onto the laser emitter—it short-circuits in a shower of cheddar-scented sparks! The vault is accessible!', 5800);
        return;
      }
      if (hs.id === 'neon_graffiti' && itId === 'uv_flashlight') {
        solvePuzzle('p12');
        addItem('hidden_number_note');
        ui.say('The UV Blacklight illuminates hidden neon runes on the brick wall: “PASSWORD = GOSHA · DIAL 555-GOSHA FOR TRUTH!”', 5500);
        return;
      }
      if (hs.id === 'bingus_photos' && itId === 'uv_flashlight') {
        addItem('bingus_photo');
        handleCombineItems('uv_flashlight', 'bingus_photo');
        return;
      }
      audio.sfx('error');
      ui.say(`Using ${ITEMS[itId]?.name || 'that'} on ${hs.name} didn’t work—try examining both for a logical clue!`, 3600);
      return;
    }

    // Standard Interactions / Puzzles / Doors / NPCs / Pickups
    if (hs.kind === 'npc' && hs.charId) {
      if (hs.charId === 'big_floppa' || hs.charId === 'john_pork') { openFinalConfrontation(); return; }
      startDialogue(hs.charId);
      return;
    }
    if (hs.kind === 'pickup' && hs.itemReward) {
      addItem(hs.itemReward);
      if (hs.clueReward) addClue(hs.clueReward);
      ui.say(hs.pickupText || `Picked up ${ITEMS[hs.itemReward]?.name}.`, 4200);
      return;
    }

    // Specific Puzzle Hotspots
    switch (hs.id) {
      case 'desk_board': openEvidenceBoard(); return;
      case 'office_phone': openPhoneModal(); return;
      case 'office_door': openMapModal(); return;
      case 'office_pc':
        if (state.inventory.includes('encrypted_usb') || state.inventory.includes('usb_drive')) {
          solvePuzzle('p3');
          addClue('clue_syndicate_contract');
          ui.say('Detective PC decrypted the USB drive: Viral Engagement Syndicate contract pinned to your Evidence Board!', 5500);
        } else {
          puzzles.openDecoder({
            title: 'Decode John Pork’s Distorted Voicemail',
            subtitle: 'Match the green audio filter to the pink interference wave to clean up the 2:14 AM recording.',
            target: { f: 3.6, a: 0.72, p: 1.9 },
            decodedText: '“Find Floppa… check the bathtub steam & behind Gregory’s portrait!”',
            onSolve: () => { solvePuzzle('p2'); addClue('clue_john_call'); },
          });
        }
        return;
      case 'doormat':
        addItem('floppa_keys');
        ui.say('Lifting the “NO BINGUS ALLOWED” doormat reveals Floppa’s brass spare key!', 4200);
        return;
      case 'mailboxes':
        addClue('clue_mail_bill');
        ui.say('Utility bill for Apt #404! Someone scribbled “DOOR KEYPAD: 0404” on the envelope.', 4500);
        return;
      case 'door_404':
        if (state.flags.apt_404_unlocked || state.inventory.includes('floppa_keys')) {
          solvePuzzle('p1');
          unlockScene('floppa_living'); unlockScene('floppa_kitchen'); unlockScene('floppa_bath');
          goToScene('floppa_living');
        } else {
          puzzles.openKeypad({
            title: 'Apartment #404 Keypad',
            subtitle: 'Enter the 4-digit security PIN for Big Floppa’s apartment (or find a spare key in the hallway).',
            hint: 'Inspect the brass mailboxes on the right wall—or check under the "NO BINGUS" doormat.',
            code: '0404',
            onSolve: () => {
              solvePuzzle('p1');
              unlockScene('floppa_living'); unlockScene('floppa_kitchen'); unlockScene('floppa_bath');
              goToScene('floppa_living');
            },
            onFail: (r) => loseCredibility(r),
          });
        }
        return;
      case 'floppa_pc':
        puzzles.openTerminal({
          title: 'Big Floppa’s Desktop PC',
          subtitle: 'Recover deleted photographs from Floppa’s encrypted desktop.',
          promptText: 'FLOPPA_OS v4.04 — LOGIN CHALLENGE: ENTER THE REAL NAME OF THE FAMOUS CARACAL BEHIND BIG FLOPPA',
          hint: 'Examine the framed portrait in this room or recall the real caracal’s famous Russian nickname.',
          answers: ['GOSHA', 'GREGORY'],
          onSolve: () => {
            solvePuzzle('p3');
            addItem('bingus_photo');
            addClue('clue_bingus_rivalry');
            unlockScene('bingus_hideout');
            ui.say('Recovered deleted photos showing Bingus outside #404! Bingus’s Hideout is now on your Map!', 5200);
          },
          onFail: (r) => loseCredibility(r),
        });
        return;
      case 'gosha_portrait':
        if (state.flags.safeOpen) {
          addItem('uv_flashlight'); addItem('usb_drive');
          ui.say('The hidden wall safe behind Gregory’s portrait is open. You grab the UV Blacklight & Encrypted USB!', 4500);
        } else {
          puzzles.openKeypad({
            title: 'Hidden Wall Safe Behind Portrait',
            subtitle: 'Enter the 4-digit combination hidden somewhere inside Floppa’s apartment.',
            hint: 'Run the steam in Floppa’s bathroom and read the glowing condensation on the mirror!',
            code: '1221',
            onSolve: () => {
              state.flags.safeOpen = true;
              state.flags.secretRoomOpen = true;
              solvePuzzle('p4');
              unlockScene('floppa_secret');
              addItem('uv_flashlight');
              addItem('usb_drive');
              ui.say('CLICK! The safe swings open—AND a hidden latch unlocks Floppa’s Secret Storage Room!', 5500);
            },
            onFail: (r) => loseCredibility(r),
          });
        }
        return;
      case 'secret_door':
        if (state.flags.secretRoomOpen) goToScene('floppa_secret');
        else ui.say('A faint seam in the wall… there must be a hidden release latch behind something in this room!', 4500);
        return;
      case 'floppa_fridge':
        runHotspotVerb(hs, 'Examine');
        return;
      case 'floppa_bathtub':
        runHotspotVerb(hs, 'Examine');
        return;
      case 'drain_pawprint':
        addClue('clue_hairless_paw');
        ui.say('A tiny hairless Sphynx pawprint right by the bathtub drain… Bingus was definitely here!', 4500);
        return;
      case 'kitchen_counter':
        addClue('clue_torn_receipt');
        unlockScene('cheese_lab');
        ui.say('Torn Cheddar Tech receipt stamped 1:55 AM! Tim Cheese’s Laboratory is now unlocked on your Map!', 4800);
        return;
      case 'bingus_photos':
        puzzles.openPhotoInspector({
          title: 'Bingus’s Rivalry Photo Wall',
          subtitle: 'Use your forensic magnifying glass to spot all 3 signs of tampering.',
          onSolve: () => {
            solvePuzzle('p9');
            addClue('clue_doctored_photo');
            ui.say('AHA! The photo is a total fake—someone taped cardboard caracal ears on a stand-in and faked “FEB 30”!', 5500);
          },
          onFail: (r) => loseCredibility(r),
        });
        return;
      case 'velvet_diary':
        puzzles.openKeypad({
          title: 'Bingus’s Locked Velvet Diary',
          subtitle: 'Enter the 4-digit secret Truce date.',
          hint: 'Combine your UV Blacklight Flashlight with the Recovered Bingus Photo in your inventory to reveal invisible ink!',
          code: '0707',
          onSolve: () => {
            solvePuzzle('p13');
            addItem('velvet_diary_page');
            addClue('clue_bingus_ally');
            unlockScene('cheese_lab');
            ui.say('SHOCKING TWIST: Bingus and Floppa signed a secret Truce! Bingus was helping Floppa hide from the Syndicate!', 5500);
          },
          onFail: (r) => loseCredibility(r),
        });
        return;
      case 'laser_grid':
        if (state.flags.labLaserOff) {
          ui.say('The security laser grid is already disabled. The Cheddar Vault is wide open!', 3800);
          return;
        }
        puzzles.openLaserBypass({
          title: 'Cheddar Tech Optical Laser Grid',
          subtitle: 'Breach all 3 rotating security rings before the lab alarm sounds (or short-circuit it with a certain cement-like drink).',
          timeLimit: 22,
          onSolve: () => {
            state.flags.labLaserOff = true;
            solvePuzzle('p10');
            ui.say('BZZT—CLICK! All 3 laser rings neutralized! Tim Cheese’s Vault is now open!', 5200);
          },
          onFail: (r) => loseCredibility(r),
        });
        return;
      case 'cheese_terminal':
        puzzles.openTerminal({
          title: 'Tim Cheese’s Cheddar Tech Mainframe',
          subtitle: 'Bypass Tim Cheese’s dairy-grade firewall.',
          promptText: 'CHEDDAR_OS — SECURITY QUESTION: WHICH DAY OF THE WEEK IS SACRED TO CARACALS WORLDWIDE?',
          hint: 'Check the wall calendar inside Floppa’s Secret Room or the neon sign in Rainy Meme Alley!',
          answers: ['FRIDAY', 'CHEDDAR'],
          onSolve: () => {
            state.flags.labLaserOff = true;
            solvePuzzle('p7');
            addItem('spoofer_chip');
            addClue('clue_spoofed_calls');
            unlockScene('underground_entry');
            ui.say('Firewall breached! Lasers disabled, Spoofer Chip extracted, and Underground Alley unlocked on your Map!', 5500);
          },
          onFail: (r) => loseCredibility(r),
        });
        return;
      case 'shredded_bin':
        puzzles.openShredder({
          title: 'Reconstruct Shredded Cheddar Memo',
          subtitle: 'No line numbers! Read Tim Cheese’s shredded warning carefully and restore its true chronological order.',
          strips: [
            'URGENT ENCRYPTED WARNING — TO: JOHN PORK & BIG FLOPPA',
            'Someone from the Viral Engagement Syndicate just breached my Cheddar Tech servers',
            'and installed a hardware Caller-ID spoofer to fake “John Pork Is Calling” alerts.',
            'They also planted a doctored photo to pin your disappearance on Bingus and me!',
            'Do NOT trust the phones—meet Big Sahnr in the Floppa Underground immediately!',
          ],
          onSolve: () => {
            solvePuzzle('p11');
            addItem('reconstructed_memo');
            unlockScene('underground_entry');
            ui.say('Memo reconstructed! Tim Cheese was trying to WARN Floppa & John Pork about the Underground rendezvous!', 5500);
          },
          onFail: (r) => loseCredibility(r),
        });
        return;
      case 'spoofer_rig':
        puzzles.openDecoder({
          title: 'Trace the Caller-ID Spoofer Rig',
          subtitle: 'The Syndicate is actively jamming the routing table! Lock onto the drifting carrier wave to extract the Spoofer Chip.',
          target: { f: 4.5, a: 0.68, p: 3.2 },
          difficulty: 2,
          decodedText: 'SPOOF ORIGIN TRACED: VIRAL ENGAGEMENT SYNDICATE RELAY #09!',
          onSolve: () => {
            solvePuzzle('p17');
            addItem('spoofer_chip');
            addClue('clue_spoofed_calls');
            ui.say('Spoofer Chip extracted! Combine it with John Pork’s Phone in your inventory for a hidden lead!', 5500);
          },
        });
        return;
      case 'cheese_vault':
        if (!state.flags.labLaserOff) {
          ui.say('Red security lasers block the vault! Click the Laser Grid to hack the 3-ring bypass, breach Tim’s Terminal, or splash it with Floppa Fuel!', 5200);
          return;
        }
        addItem('golden_medallion');
        ui.say('Inside Tim’s vault sits the ancient Golden Caracal Medallion (Secret Ending Relic 2/3)!', 4800);
        return;
      case 'underground_hatch':
        if (state.flags.undergroundOpen) {
          goToScene('underground_vault');
        } else {
          puzzles.openTerminal({
            title: 'Floppa Underground Acoustic Vault',
            subtitle: 'Speak the sacred caracal password of the Floppa Underground.',
            promptText: 'VOICE GATE: “NAME THE ORIGINAL CARACAL WHO STARTED THE LEGEND”',
            hint: 'Interrogate the Suspicious Meme Historian in this alley or shine your UV Flashlight on the neon brick graffiti!',
            answers: ['GOSHA', 'GREGORY'],
            onSolve: () => {
              state.flags.undergroundOpen = true;
              solvePuzzle('p8');
              solvePuzzle('p15');
              unlockScene('underground_vault');
              goToScene('underground_vault');
            },
            onFail: (r) => loseCredibility(r),
          });
        }
        return;
      case 'final_console':
        puzzles.openDecoder({
          title: 'Override the Final Broadcast Transmission',
          subtitle: 'HEAVY SYNDICATE JAMMING! Track the fast-drifting pink carrier signal and hold lock to shatter the VIP Chamber seal!',
          target: { f: 5.1, a: 0.84, p: 4.1 },
          difficulty: 3,
          decodedText: '“CHAMBER UNLOCKED — BIG FLOPPA & JOHN PORK ARE FREE!”',
          onSolve: () => {
            state.flags.floppaFound = true;
            solvePuzzle('p19');
            setChapter(5);
            ui.say('The VIP Glass Chamber unlocks! Click Big Floppa & John Pork to make your final accusation!', 5500);
          },
        });
        return;
      case 'vip_chamber':
        if (!state.flags.floppaFound) {
          audio.sfx('error');
          ui.say('Reinforced Syndicate glass seals Big Floppa & John Pork inside! Override the Final Transmission Console below first!', 5200);
          return;
        }
        openFinalConfrontation();
        return;
      default:
        if (hs.targetScene) { goToScene(hs.targetScene); return; }
        if (hs.clueReward) addClue(hs.clueReward);
        ui.say(hs.examineText || `You inspect ${hs.name}.`, 4000);
    }
  }

  // ------------------------------------------------------------------ Modals: Board, Phone, Map, Achievements, Pause/Settings
  function openEvidenceBoard() {
    const renderBoard = () => {
      const pinned = state.clues.map((id) => EVIDENCE_CLUES[id]).filter(Boolean);
      const linkedSet = new Set();
      for (const lid of state.linkedBoards) {
        const L = BOARD_LINKS.find((x) => x.id === lid);
        if (L) { linkedSet.add(L.a); linkedSet.add(L.b); }
      }
      ui.openModal(`
        <div class="mhd"><h2>📌 Detective Evidence Board (${state.linkedBoards.length}/${BOARD_LINKS.length} Deductions)</h2><button class="mx">×</button></div>
        <p style="font-size:13px;color:#d6c8eb;margin:0 0 12px">Read each clue carefully and link two contradicting or connected clues to tie red string! (2 wrong guesses in a row = -1 Credibility)</p>
        ${pinned.length ? `<div class="cork-wrap" id="mf-cork-wrap">
          <svg class="cork-svg" id="mf-cork-svg"></svg>
          <div class="cork">
            ${pinned.map((c) => `
              <button class="clue-pin ${state.boardSel === c.id ? 'sel' : ''} ${linkedSet.has(c.id) ? 'linked' : ''}" data-cid="${esc(c.id)}">
                <b>${esc(c.title)}</b>
                <small>${esc(c.summary || c.text || '')}</small>
              </button>`).join('')}
          </div>
        </div>` : `<div style="padding:20px;text-align:center;color:#9b8eb5">No clues pinned yet. Examine objects &amp; talk to witnesses!</div>`}
        <div style="margin-top:12px">
          ${state.linkedBoards.map((lid) => {
            const L = BOARD_LINKS.find((x) => x.id === lid);
            return L ? `<div style="padding:8px 11px;border-radius:10px;background:rgba(94,242,164,.12);border:1px solid rgba(94,242,164,.4);margin-bottom:6px;font-size:12.5px"><b style="color:#5ef2a4">✓ ${esc(L.title)}:</b> ${esc(L.deduction)}</div>` : '';
          }).join('')}
        </div>`, (m) => {
        // Draw glowing red SVG yarn between linked pins
        requestAnimationFrame(() => {
          const wrap = m.querySelector('#mf-cork-wrap');
          const svg = m.querySelector('#mf-cork-svg');
          if (wrap && svg) {
            const wr = wrap.getBoundingClientRect();
            const lines = [];
            for (const lid of state.linkedBoards) {
              const L = BOARD_LINKS.find((x) => x.id === lid);
              if (!L) continue;
              const elA = wrap.querySelector(`[data-cid="${L.a}"]`);
              const elB = wrap.querySelector(`[data-cid="${L.b}"]`);
              if (!elA || !elB) continue;
              const ra = elA.getBoundingClientRect(), rb = elB.getBoundingClientRect();
              const x1 = ra.left - wr.left + ra.width / 2, y1 = ra.top - wr.top + 10;
              const x2 = rb.left - wr.left + rb.width / 2, y2 = rb.top - wr.top + 10;
              lines.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#ff4b6b" stroke-width="2.6" stroke-linecap="round" opacity="0.88" />`);
            }
            svg.innerHTML = lines.join('');
          }
        });
        m.querySelectorAll('[data-cid]').forEach((b) => {
          b.onclick = () => {
            const id = b.dataset.cid;
            if (!state.boardSel) { state.boardSel = id; audio.sfx('click'); renderBoard(); return; }
            if (state.boardSel === id) { state.boardSel = null; renderBoard(); return; }
            const match = BOARD_LINKS.find((L) => !state.linkedBoards.includes(L.id) && ((L.a === state.boardSel && L.b === id) || (L.b === state.boardSel && L.a === id)));
            state.boardSel = null;
            if (match) {
              state.boardWrongStreak = 0;
              state.linkedBoards.push(match.id);
              audio.sfx('unlock');
              gainCredibility();
              if (match.puzzleId) solvePuzzle(match.puzzleId);
              if (match.unlockFlag) state.flags[match.unlockFlag] = true;
              if (match.unlockFlag === 'bingus_hideout_unlocked') unlockScene('bingus_hideout');
              if (match.unlockFlag === 'cheese_lab_unlocked') unlockScene('cheese_lab');
              if (match.unlockFlag === 'underground_unlocked') unlockScene('underground_entry');
              if (state.linkedBoards.length >= BOARD_LINKS.length) {
                solvePuzzle('p18');
                unlockAchievement('red_string_genius');
              }
              ui.toast(`🧵 DEDUCTION: ${match.title}`, 'ach');
              saveGame(true);
            } else {
              audio.sfx('error');
              state.boardWrongStreak++;
              if (state.boardWrongStreak >= 2) {
                state.boardWrongStreak = 0;
                loseCredibility('Wild conspiracy theory on the Evidence Board!');
              } else {
                ui.toast('Those two clues don’t connect—read carefully! (1 more miss = -1 Credibility)');
              }
            }
            renderBoard();
          };
        });
      });
    };
    renderBoard();
  }

  function openPhoneModal() {
    state.messages.forEach((m) => { m.unread = false; });
    syncUI();
    const renderPhone = () => {
      ui.openModal(`
        <div class="mhd"><h2>📱 John Pork’s Smartphone</h2><button class="mx">×</button></div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px">
          <button class="btn" id="mf-call-john" style="min-height:38px;font-size:12px">📞 Call John Pork (${state.johnCalls})</button>
          <button class="btn sec" id="mf-call-dec" style="min-height:38px;font-size:12px">📡 Decode Signal</button>
        </div>
        <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#f5c36c;font-weight:900;margin-bottom:6px">Voicemails &amp; Call Log</div>
        ${state.voicemails.map((v) => `<div style="padding:9px 12px;border-radius:10px;background:rgba(255,255,255,.06);border:1px solid rgba(255,106,176,.28);margin-bottom:6px;font-size:12.5px"><b style="color:#ff80c0">${esc(v.from)}</b>: ${esc(v.text)}</div>`).join('') || `<div style="color:#9b8eb5;font-size:12px;margin-bottom:8px">No voicemails yet. Try calling John Pork!</div>`}
        <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#7be8ff;font-weight:900;margin:10px 0 6px">Messages</div>
        ${state.messages.map((m) => `<div style="padding:8px 11px;border-radius:10px;background:rgba(255,255,255,.05);margin-bottom:5px;font-size:12.5px"><b style="color:#7be8ff">${esc(m.from)}</b>: ${esc(m.text)}</div>`).join('') || `<div style="color:#9b8eb5;font-size:12px">No text messages yet.</div>`}
      `, (m) => {
        m.querySelector('#mf-call-john').onclick = () => {
          const vm = JOHN_VOICEMAILS[Math.min(state.johnCalls, JOHN_VOICEMAILS.length - 1)];
          state.johnCalls++;
          audio.sfx('phone_accept');
          state.voicemails.unshift({ from: `John Pork (Voicemail #${state.johnCalls})`, text: vm });
          if (state.johnCalls >= 4) unlockAchievement('stop_calling_me');
          renderPhone();
        };
        m.querySelector('#mf-call-dec').onclick = () => {
          ui.closeModal();
          puzzles.openDecoder({
            title: 'John Pork Phone Signal Decoder',
            subtitle: 'Align the waveform to recover the hidden location coordinates.',
            target: { f: 3.6, a: 0.72, p: 1.9 },
            decodedText: '“Find Floppa! The secret code is 1221 behind Gregory’s portrait!”',
            onSolve: () => { solvePuzzle('p2'); addClue('clue_john_call'); },
          });
        };
      });
    };
    renderPhone();
  }

  function openMapModal() {
    ui.openModal(`
      <div class="mhd"><h2>🗺️ Meme City Case Map</h2><button class="mx">×</button></div>
      <p style="font-size:12.5px;color:#cfc2e4;margin:0 0 12px">Travel instantly to any unlocked investigation location.</p>
      <div class="map-grid">
        ${Object.values(SCENES).map((sc) => {
          const unlocked = state.unlockedScenes.includes(sc.id);
          const cur = state.sceneId === sc.id;
          return `<button class="map-btn ${cur ? 'cur' : ''}" data-sc="${esc(sc.id)}" ${unlocked ? '' : 'disabled'}>
            <b>${unlocked ? '📍' : '🔒'} ${esc(sc.name)}</b>
            <small>${esc(unlocked ? (sc.subtitle || '') : 'Unlock by discovering clues')}</small>
          </button>`;
        }).join('')}
      </div>`, (m) => {
      m.querySelectorAll('[data-sc]').forEach((b) => {
        b.onclick = () => { ui.closeModal(); goToScene(b.dataset.sc); };
      });
    });
  }

  function openAchievementsModal() {
    ui.openModal(`
      <div class="mhd"><h2>🏆 Case Progress (${completionPct()}%)</h2><button class="mx">×</button></div>
      <div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:12px;font-size:13px;color:#9fc0f5">
        <span>Puzzles Solved: <b style="color:#5ef2a4">${state.solvedPuzzles.length} / 20</b></span>
        <span>Evidence Clues: <b style="color:#f5c36c">${state.clues.length} / ${Object.keys(EVIDENCE_CLUES).length}</b></span>
        <span>Secret Relics: <b style="color:#ff80c0">${['floppa_manifesto', 'golden_medallion', 'gosha_polaroid'].filter((r) => state.inventory.includes(r)).length} / 3</b></span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px">
        ${ACHIEVEMENTS.map((a) => {
          const got = state.achievements.includes(a.id);
          return `<div style="padding:9px 11px;border-radius:10px;background:rgba(255,255,255,${got ? '.09' : '.03'});border:1px solid ${got ? '#ffd21f' : 'rgba(255,255,255,.12)'};opacity:${got ? 1 : .55}">
            <b style="font-size:12.5px;color:${got ? '#ffd21f' : '#ccc'}">${got ? '🏆' : '🔒'} ${esc(a.title)}</b>
            <div style="font-size:11px;color:#c4b7dc;margin-top:2px">${esc(a.hidden && !got ? 'Hidden secret achievement…' : (a.description || a.desc || ''))}</div>
          </div>`;
        }).join('')}
      </div>`);
  }

  function openPauseModal() {
    ui.openModal(`
      <div class="mhd"><h2>⏸ Case Paused</h2><button class="mx">×</button></div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin:14px 0">
        <button class="btn" id="mf-p-res">▶ Resume</button>
        <button class="btn sec" id="mf-p-save">💾 Save Case</button>
        <button class="btn sec" id="mf-p-set">⚙ Audio</button>
        <button class="btn ghost" id="mf-p-menu">Main Menu</button>
        <a class="btn ghost" href="index.html">← Studio</a>
      </div>`, (m) => {
      m.querySelector('#mf-p-res').onclick = () => ui.closeModal();
      m.querySelector('#mf-p-save').onclick = () => { saveGame(false); ui.closeModal(); };
      m.querySelector('#mf-p-set').onclick = () => openSettingsModal();
      m.querySelector('#mf-p-menu').onclick = () => { ui.closeModal(); state.screen = 'title'; ui.showTitle(true); audio.setMusicMode('menu'); };
    });
  }

  function openSettingsModal() {
    ui.openModal(`
      <div class="mhd"><h2>⚙ Settings</h2><button class="mx">×</button></div>
      <div style="display:flex;flex-direction:column;gap:12px;max-width:420px;margin:12px auto">
        <label style="display:flex;justify-content:space-between;align-items:center"><span>Master Volume</span><input type="range" id="mf-s-vol" min="0" max="1" step="0.05" value="${settings.volume}" style="width:180px;accent-color:#f5c36c"></label>
        <label style="display:flex;justify-content:space-between;align-items:center"><span>Noir Jazz Music</span><input type="range" id="mf-s-mus" min="0" max="1" step="0.05" value="${settings.music}" style="width:180px;accent-color:#f5c36c"></label>
        <label style="display:flex;justify-content:space-between;align-items:center"><span>Mute All Audio</span><input type="checkbox" id="mf-s-mut" ${settings.muted ? 'checked' : ''} style="width:20px;height:20px;accent-color:#f5c36c"></label>
      </div>`, (m) => {
      m.querySelector('#mf-s-vol').oninput = (e) => { settings.volume = +e.target.value; audio.setMasterVolume(settings.volume); };
      m.querySelector('#mf-s-mus').oninput = (e) => { settings.music = +e.target.value; audio.setMusicVolume(settings.music); };
      m.querySelector('#mf-s-mut').onchange = (e) => { settings.muted = e.target.checked; audio.setMuted(settings.muted); };
    });
  }

  // ------------------------------------------------------------------ Save / Load / Start
  function saveGame(silent = false) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        sceneId: state.sceneId, chapterIdx: state.chapterIdx, inventory: state.inventory,
        clues: state.clues, linkedBoards: state.linkedBoards, solvedPuzzles: state.solvedPuzzles,
        flags: state.flags, unlockedScenes: state.unlockedScenes, achievements: state.achievements,
        fridgeClicks: state.fridgeClicks, johnCalls: state.johnCalls, ended: state.ended,
        credibility: state.credibility, mistakes: state.mistakes, hintsUsed: state.hintsUsed, reprimands: state.reprimands,
      }));
      ui.setHasSave(true);
      if (!silent) ui.toast('💾 Case File Saved!');
    } catch {}
  }

  function loadGame() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      Object.assign(state, d, { screen: 'play', selectedItem: null, boardSel: null, boardWrongStreak: 0 });
      return true;
    } catch { return false; }
  }

  function startNewGame() {
    audio.unlock();
    Object.assign(state, {
      screen: 'play', sceneId: 'office', chapterIdx: 0,
      inventory: ['detective_badge'], selectedItem: null,
      clues: [], linkedBoards: [], solvedPuzzles: [], flags: {},
      unlockedScenes: ['office', 'hallway'], achievements: [],
      messages: [], voicemails: [], fridgeClicks: 0, johnCalls: 0,
      bathtubExamined: false, ended: false, boardSel: null,
      credibility: 5, maxCredibility: 5, mistakes: 0, hintsUsed: 0, reprimands: 0, boardWrongStreak: 0,
    });
    ui.showTitle(false);
    audio.setMusicMode('office');
    syncUI();
    ui.showChapterBanner(1, CHAPTERS[0].title);
    setTimeout(() => { if (state.screen === 'play') triggerPhoneCall('opening_call'); }, 1400);
  }

  const ui = createUI(document.body, {
    getPortraitSVG,
    callbacks: {
      onNewGame: startNewGame,
      onContinue: () => {
        audio.unlock();
        if (loadGame()) { ui.showTitle(false); audio.setMusicMode(currentScene().musicMode || 'office'); syncUI(); ui.toast('▶ Case Resumed!'); }
        else startNewGame();
      },
      onOpenSettings: openSettingsModal,
      onOpenMap: openMapModal,
      onOpenBoard: openEvidenceBoard,
      onOpenPhone: openPhoneModal,
      onOpenAchievements: openAchievementsModal,
      onOpenPause: openPauseModal,
      onRingStop: (accepted) => { audio.playRingtone(false); audio.sfx(accepted ? 'phone_accept' : 'phone_decline'); },
    },
  });
  ui.setHasSave(!!localStorage.getItem(SAVE_KEY));

  // ------------------------------------------------------------------ Canvas Pointer Hit-Testing (1280x720 virtual space)
  function canvasCoords(e) {
    const r = canvas.getBoundingClientRect();
    const aspect = 1280 / 720;
    let dw = r.width, dh = r.height, ox = 0, oy = 0;
    if (r.width / r.height > aspect) { dw = r.height * aspect; ox = (r.width - dw) / 2; }
    else { dh = r.width / aspect; oy = (r.height - dh) / 2; }
    return {
      vx: ((e.clientX - r.left - ox) / dw) * 1280,
      vy: ((e.clientY - r.top - oy) / dh) * 720,
    };
  }

  function hitTest(vx, vy) {
    let best = null, bestArea = Infinity;
    for (const h of visibleHotspots()) {
      if (vx >= h.x && vx <= h.x + h.w && vy >= h.y && vy <= h.y + h.h) {
        const a = h.w * h.h;
        if (a < bestArea) { best = h; bestArea = a; }
      }
    }
    return best;
  }

  // Pulsing exit chevrons so doorways/edges are discoverable in every scene
  function drawExitMarkers(t) {
    const exits = visibleHotspots().filter((h) => h.kind === 'door' && /exit|back|^to_|office_door/.test(h.id));
    for (const h of exits) {
      const cx = h.x + h.w / 2, cy = h.y + h.h / 2;
      const left = cx < 400, right = cx > 880;
      const dir = left ? -1 : right ? 1 : 0;
      const pulse = 0.55 + 0.45 * Math.sin(t * 3.2 + cx * 0.01);
      const off = Math.sin(t * 3.2) * 5;
      ctx.save();
      ctx.globalAlpha = 0.5 + 0.4 * pulse;
      ctx.strokeStyle = '#f5c36c'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.shadowColor = '#f5c36c'; ctx.shadowBlur = 12;
      for (let k = 0; k < 2; k++) {
        ctx.beginPath();
        if (dir !== 0) {
          const x = cx + dir * (off + k * 13);
          ctx.moveTo(x - dir * 9, cy - 14); ctx.lineTo(x + dir * 4, cy); ctx.lineTo(x - dir * 9, cy + 14);
        } else {
          const y = cy + off + k * 13;
          ctx.moveTo(cx - 14, y - 6); ctx.lineTo(cx, y + 6); ctx.lineTo(cx + 14, y - 6);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  canvas.addEventListener('mousemove', (e) => {
    if (state.screen !== 'play' || ui.isModalOpen() || ui.isCallOpen() || ui.isDialogueOpen() || puzzles.isOpen()) {
      ui.setHover(null); return;
    }
    const { vx, vy } = canvasCoords(e);
    const hs = hitTest(vx, vy);
    hoverHotspot = hs;
    canvas.style.cursor = hs ? 'pointer' : 'crosshair';
    ui.setHover(hs, e.clientX, e.clientY, state.selectedItem ? ITEMS[state.selectedItem] : null);
  });

  canvas.addEventListener('click', (e) => {
    if (state.screen !== 'play' || ui.isModalOpen() || ui.isCallOpen() || ui.isDialogueOpen() || puzzles.isOpen()) return;
    audio.unlock();
    const { vx, vy } = canvasCoords(e);
    const hs = hitTest(vx, vy);
    if (!hs) { ui.closeVerbMenu(); return; }
    if (state.selectedItem) {
      runHotspotVerb(hs, `Use ${ITEMS[state.selectedItem]?.name}`);
      return;
    }
    ui.openVerbMenu(hs, e.clientX, e.clientY, null, (verb) => runHotspotVerb(hs, verb));
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
      ui.closeVerbMenu();
      if (puzzles.isOpen()) puzzles.close();
      else if (ui.isModalOpen()) ui.closeModal();
      else if (ui.isDialogueOpen()) ui.showDialogue(null);
      else if (state.screen === 'play') openPauseModal();
    }
    if (state.screen === 'play' && !puzzles.isOpen() && !ui.isCallOpen()) {
      if (e.code === 'KeyM') openMapModal();
      if (e.code === 'KeyB') openEvidenceBoard();
      if (e.code === 'KeyP') openPhoneModal();
    }
  });

  // ------------------------------------------------------------------ Render Loop
  let lastT = performance.now();
  function drawOnce(dt) {
    animT += dt;
    const hsList = visibleHotspots();
    renderScene(ctx, state.sceneId, { ...state, hotspots: hsList }, hoverHotspot ? hoverHotspot.id : null, animT);
    if (state.screen === 'play' && !window.MF_CLEAN) drawExitMarkers(animT);
  }
  function loop(now) {
    requestAnimationFrame(loop);
    if (window.MF_HOLD_RAF) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    drawOnce(dt);
  }

  // Test & Debug API
  window.MF = {
    ready: true,
    state,
    SCENES,
    startNewGame,
    goToScene,
    addItem,
    addClue,
    solvePuzzle,
    runHotspotVerb,
    openEvidenceBoard,
    openPhoneModal,
    openMapModal,
    openFinalConfrontation,
    showEnding,
    triggerPhoneCall,
    startDialogue,
    launchCrossExam,
    puzzles,
    frame: (n = 1) => { for (let i = 0; i < n; i++) drawOnce(1 / 60); },
    info: () => ({
      screen: state.screen,
      sceneId: state.sceneId,
      chapter: state.chapterIdx + 1,
      inventory: state.inventory.length,
      clues: state.clues.length,
      puzzles: state.solvedPuzzles.length,
      achievements: state.achievements.length,
      credibility: state.credibility,
      rank: detectiveRank(),
      pct: completionPct(),
    }),
  };

  if (boot) boot.classList.add('hidden');
  ui.showTitle(true);
  drawOnce(0.016);
  requestAnimationFrame(loop);
}

init();
