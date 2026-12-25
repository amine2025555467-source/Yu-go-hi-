// Duel des Arcanes. Installation : npm install socket.io@4.8.1  |  Lancement : node server.js
'use strict';
const http = require('http'), crypto = require('crypto');

/* ---------- Cartes et decks ---------- */
const THEMES = [ // deck, suffixe, élément, type, icône, capacités, stratégie (force / faiblesse)
 ['Dragon Apocalypse','de l’Apocalypse','Feu','Dragon','🐉',['burn','pierce'],'Gros dégâts. Lent au début.'],
 ['Magiciens Arcaniques','des Arcanes','Lumière','Magicien','🧙',['draw','zap'],'Pioche et dégâts directs. Monstres fragiles.'],
 ['Seigneur des Ténèbres','des Ténèbres','Ténèbres','Démon','👿',['break','burn'],'Contrôle les pièges. Peu de soins.'],
 ['Guerriers Légendaires','de la Légende','Terre','Guerrier','⚔️',['rally','pierce'],'Attaque groupée. Faible seul.'],
 ['Empire des Machines','de l’Empire','Métal','Machine','🤖',['guard','rally'],'Résistant. Peu de dégâts directs.'],
 ['Dragons de Glace','du Givre','Eau','Dragon','❄️',['guard','break'],'Défense solide. Offensive lente.'],
 ['Phénix Éternel','du Phénix','Feu','Oiseau','🔥',['heal','burn'],'Endurance. Attaque moyenne.'],
 ['Armée Démoniaque','de la Horde','Ténèbres','Démon','💀',['rally','burn'],'Agressif. Défense faible.'],
 ['Esprits Élémentaires','des Éléments','Vent','Élémentaire','🌪️',['zap','heal'],'Polyvalent. Peu spécialisé.'],
 ['Titans Ancestraux','des Titans','Terre','Titan','🗿',['guard','pierce'],'Très robuste. Demande des sacrifices.'],
 ['Royaume des Ombres','des Ombres','Ténèbres','Spectre','👻',['draw','break'],'Ruse. ATK modeste.'],
 ['Chevaliers Sacrés','Sacrés','Lumière','Guerrier','🛡️',['heal','guard'],'Très défensif. Gagne lentement.'],
 ['Bêtes Mythologiques','des Mythes','Terre','Bête','🦁',['pierce','draw'],'Perce les défenses. Peu de protection.'],
 ['Invocation Interdite','de l’Interdit','Ténèbres','Divinité','👁️',['zap','break'],'Effets puissants. Corps fragiles.'],
 ['Cybernetic Evolution','du Réseau','Métal','Machine','⚙️',['draw','rally'],'Enchaînements. Démarrage fragile.']
];
const AB = {
 burn:'À l’invocation : inflige 300 dégâts.', heal:'À l’invocation : rend 500 PV.', draw:'À l’invocation : piochez 1 carte.',
 pierce:'Perce la défense (dégâts excédentaires).', rally:'À l’invocation : vos autres monstres gagnent 200 ATK.',
 guard:'Survit à sa première destruction au combat.', zap:'Effet activable, 1 fois par tour : 300 dégâts.', break:'À l’invocation : détruit un piège adverse.'
};
const SPELLS = [['dmg','Déluge','Inflige 800 dégâts.'],['heal','Bénédiction','Rend 1000 PV.'],['draw','Savoir','Piochez 2 cartes.'],
 ['destroy','Jugement','Détruit le monstre adverse le plus fort.'],['buff','Puissance','Vos monstres gagnent 500 ATK.'],
 ['revive','Retour','Ramène votre meilleur monstre du cimetière.'],['banish','Exil','Bannit le monstre adverse le plus fort.']];
const TRAPS = [['kill','Piège fatal','Quand on vous attaque : détruit l’attaquant.'],['negate','Barrière','Quand on vous attaque : annule l’attaque.'],
 ['mirror','Miroir','Quand on vous attaque : annule et inflige la moitié de l’ATK.'],['weaken','Entrave','Quand on vous attaque : l’attaquant perd 800 ATK.']];
const ROLES = ['Éclaireur','Gardien','Adepte','Lame','Chasseur','Champion','Seigneur','Colosse','Avatar'];
const LEVELS = [2,3,3,4,4,4,5,6,8];
const RAR = ['Commune','Commune','Commune','Rare','Rare','Super Rare','Super Rare','Ultra Rare','Légendaire'];
const CARDS = [], DECKS = [];
const add = c => (CARDS.push({ id: CARDS.length, ...c }), CARDS.length - 1);
THEMES.forEach(([name, suf, el, type, icon, abs, strat], t) => {
  const m = ROLES.map((r, i) => {
    const l = LEVELS[i], v = ((t * 7 + i * 3) % 5 - 2) * 100, ab = i === 0 ? null : abs[i % 2];
    return add({ k:'m', name: r + ' ' + suf, el, type, icon, level: l, atk: 500 + l * 300 + v, def: 500 + l * 250 - v, ab, rar: RAR[i],
      desc: ab ? AB[ab] : 'Un combattant sans pouvoir, mais loyal.' });
  });
  const s = SPELLS[t % 7], p = TRAPS[t % 4];
  const sp = add({ k:'s', name: s[1] + ' ' + suf, el, type:'Magie', icon:'✨', fx: s[0], rar:'Rare', desc: s[2] });
  const tr = add({ k:'t', name: p[1] + ' ' + suf, el, type:'Piège', icon:'🕸️', fx: p[0], rar:'Super Rare', desc: p[2] });
  DECKS.push({ id: t, name, icon, el, strat, art: m[8], m, sp, tr });
});
DECKS.forEach((d, t) => {
  const n = i => DECKS[(t + i) % 15];
  d.cards = [...d.m.slice(0, 6).flatMap(c => [c, c, c]), d.m[6], d.m[6], d.m[7], d.m[7], d.m[8],
    d.sp, d.sp, n(1).sp, n(3).sp, d.tr, d.tr, n(1).tr];
});

/* ---------- Moteur (autoritaire) ---------- */
let UID = 1;
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const mon = c => ({ uid: UID++, c, atk: CARDS[c].atk, def: CARDS[c].def, pos:'a', attacked:false, changed:true, zapped:false, shield: CARDS[c].ab === 'guard' });
const side = o => ({ ...o, hand: [], deck: shuffle([...DECKS[o.d].cards]), field: [null,null,null,null,null], traps: [], grave: [], ban: [], lp: 8000, summoned: false });
function log(g, text, fx) { g.log.push(text); if (g.log.length > 8) g.log.shift(); g.fx = { n: ++g.fxn, k: fx || '' }; }
function end(g, w, why) {
  if (g.winner !== null) return;
  g.winner = w; log(g, g.p[w].name + ' gagne : ' + why, 'win');
  if (g.onEnd) g.onEnd(g);
}
function hurt(g, i, n) { const p = g.p[i]; p.lp = Math.max(0, p.lp - n); if (!p.lp) end(g, 1 - i, 'PV à zéro'); }
function draw(g, i, n = 1) { while (n-- && g.winner === null) { const p = g.p[i]; if (!p.deck.length) return end(g, 1 - i, 'deck vide'); p.hand.push(p.deck.pop()); } }
function newGame(a, b) {
  const g = { p: [side(a), side(b)], turn: crypto.randomInt(2), phase: 1, n: 1, winner: null, log: [], fxn: 0, fx: null };
  draw(g, 0, 5); draw(g, 1, 5); draw(g, g.turn); log(g, 'Le duel commence !');
  return g;
}
function kill(g, i, s, ban) { const p = g.p[i], m = p.field[s]; if (m) { (ban ? p.ban : p.grave).push(m.c); p.field[s] = null; } }
const best = p => p.field.reduce((b, m, s) => m && (b < 0 || m.atk > p.field[b].atk) ? s : b, -1);
function arrive(g, i, s) {
  const p = g.p[i], o = g.p[1 - i], m = p.field[s], ab = CARDS[m.c].ab;
  if (ab === 'burn') hurt(g, 1 - i, 300);
  if (ab === 'heal') p.lp += 500;
  if (ab === 'draw') draw(g, i);
  if (ab === 'rally') p.field.forEach(x => { if (x && x !== m) x.atk += 200; });
  if (ab === 'break' && o.traps.length) o.grave.push(o.traps.shift());
}
function nextTurn(g) {
  g.turn = 1 - g.turn; g.phase = 1; g.n++;
  const p = g.p[g.turn]; p.summoned = false;
  p.field.forEach(m => { if (m) m.attacked = m.changed = m.zapped = false; });
  draw(g, g.turn); log(g, 'Tour de ' + p.name);
}
// Renvoie un message d'erreur si l'action est interdite, sinon rien.
function act(g, i, a) {
  if (g.winner !== null) return 'Duel terminé';
  if (!a || typeof a !== 'object') return 'Commande invalide';
  if (a.t === 'surrender') return end(g, 1 - i, 'abandon');
  if (g.turn !== i) return 'Ce n’est pas votre tour';
  const p = g.p[i], o = g.p[1 - i], main = g.phase === 1 || g.phase === 3;
  const at = (arr, x) => Number.isInteger(x) && x >= 0 && x < arr.length ? arr[x] : null;
  if (a.t === 'next') {
    if (g.phase === 4) return nextTurn(g);
    g.phase = g.phase === 1 && g.n === 1 ? 4 : g.phase + 1; return;
  }
  if (['summon','spell','set'].includes(a.t)) {
    const id = at(p.hand, a.h); if (id === null) return 'Carte absente';
    const c = CARDS[id]; if (!main) return 'Seulement en phase principale';
    if (a.t === 'summon') {
      if (c.k !== 'm' || !['a','d'].includes(a.pos)) return 'Invocation impossible';
      if (p.summoned) return 'Une seule invocation par tour';
      const need = c.level >= 7 ? 2 : c.level >= 5 ? 1 : 0;
      const own = p.field.map((m, s) => m ? s : -1).filter(s => s >= 0).sort((x, y) => p.field[x].atk - p.field[y].atk);
      if (own.length < need) return 'Il faut ' + need + ' monstre(s) à sacrifier';
      if (!need && own.length === 5) return 'Zone monstres pleine';
      p.hand.splice(a.h, 1); own.slice(0, need).forEach(s => kill(g, i, s));
      const s = p.field.indexOf(null); p.field[s] = mon(id); p.field[s].pos = a.pos; p.summoned = true;
      log(g, p.name + ' invoque ' + c.name, c.rar === 'Légendaire' ? 'legend' : 'summon'); arrive(g, i, s);
    } else if (a.t === 'set') {
      if (c.k !== 't') return 'Ce n’est pas un piège';
      if (p.traps.length >= 5) return 'Zone pièges pleine';
      p.hand.splice(a.h, 1); p.traps.push(id); log(g, p.name + ' pose une carte', 'set');
    } else {
      if (c.k !== 's') return 'Ce n’est pas une magie';
      const target = best(o), dead = p.grave.filter(x => CARDS[x].k === 'm').sort((x, y) => CARDS[y].atk - CARDS[x].atk)[0];
      if ((c.fx === 'destroy' || c.fx === 'banish') && target < 0) return 'Aucune cible';
      if (c.fx === 'buff' && best(p) < 0) return 'Aucun monstre allié';
      if (c.fx === 'revive' && (dead === undefined || !p.field.includes(null))) return 'Rien à ramener';
      p.hand.splice(a.h, 1); p.grave.push(id); log(g, p.name + ' active ' + c.name, 'magic');
      if (c.fx === 'dmg') hurt(g, 1 - i, 800);
      if (c.fx === 'heal') p.lp += 1000;
      if (c.fx === 'draw') draw(g, i, 2);
      if (c.fx === 'destroy') kill(g, 1 - i, target);
      if (c.fx === 'banish') kill(g, 1 - i, target, true);
      if (c.fx === 'buff') p.field.forEach(m => { if (m) m.atk += 500; });
      if (c.fx === 'revive') { p.grave.splice(p.grave.indexOf(dead), 1); p.field[p.field.indexOf(null)] = mon(dead); }
    }
    return;
  }
  const m = at(p.field, a.s); if (!m) return 'Aucun monstre ici';
  if (a.t === 'pos') {
    if (!main || m.changed || m.attacked) return 'Changement de position impossible';
    m.pos = m.pos === 'a' ? 'd' : 'a'; m.changed = true; return;
  }
  if (a.t === 'zap') {
    if (!main || CARDS[m.c].ab !== 'zap' || m.zapped) return 'Effet indisponible';
    m.zapped = true; log(g, CARDS[m.c].name + ' lance un éclair', 'magic'); return hurt(g, 1 - i, 300);
  }
  if (a.t !== 'attack') return 'Commande inconnue';
  if (g.phase !== 2 || m.pos !== 'a' || m.attacked) return 'Attaque impossible';
  const d = at(o.field, a.to);
  if (a.to === -1 ? o.field.some(Boolean) : !d) return 'Cible invalide';
  m.attacked = true; log(g, CARDS[m.c].name + ' attaque', 'attack');
  if (o.traps.length) {
    const id = o.traps.shift(), c = CARDS[id]; o.grave.push(id); log(g, 'Piège : ' + c.name, 'trap');
    if (c.fx === 'kill') return kill(g, i, a.s);
    if (c.fx === 'negate') return;
    if (c.fx === 'mirror') return hurt(g, i, Math.floor(m.atk / 2));
    m.atk = Math.max(0, m.atk - 800);
  }
  if (!d) return hurt(g, 1 - i, m.atk);
  const destroy = (who, s) => { const x = g.p[who].field[s]; if (x.shield) x.shield = false; else kill(g, who, s); };
  const diff = m.atk - (d.pos === 'a' ? d.atk : d.def);
  if (diff > 0) {
    const pierce = d.pos === 'a' || CARDS[m.c].ab === 'pierce';
    destroy(1 - i, a.to); if (pierce) hurt(g, 1 - i, diff);
  } else if (diff < 0) { if (d.pos === 'a') destroy(i, a.s); hurt(g, i, -diff); }
  else if (d.pos === 'a') { destroy(i, a.s); destroy(1 - i, a.to); }
}

/* ---------- IA : une action par appel. niveau 0 facile, 1 normal, 2 expert ---------- */
function ai(g, i, lvl) {
  const p = g.p[i], o = g.p[1 - i], go = a => !act(g, i, a);
  if (g.phase === 1 || g.phase === 3) {
    const hand = p.hand.map((c, h) => ({ c: CARDS[c], h })).sort((a, b) => lvl ? (b.c.atk || 0) - (a.c.atk || 0) : Math.random() - .5);
    for (const { c, h } of hand) {
      if (c.k === 'm' && !p.summoned) {
        const mine = p.field.filter(Boolean).map(m => m.atk).sort((a, b) => a - b), need = c.level >= 7 ? 2 : c.level >= 5 ? 1 : 0;
        if (lvl === 2 && need && mine.slice(0, need).reduce((s, x) => s + x, 0) > c.atk + 800) continue;
        const threat = Math.max(0, ...o.field.filter(Boolean).map(m => m.atk));
        if (go({ t:'summon', h, pos: lvl === 2 && threat > c.atk && c.def > c.atk ? 'd' : 'a' })) return;
      }
      if (c.k === 't' && (lvl || Math.random() < .5) && go({ t:'set', h })) return;
      if (c.k === 's' && !(lvl === 2 && c.fx === 'heal' && p.lp > 7000) && (lvl || Math.random() < .4) && go({ t:'spell', h })) return;
    }
    for (let s = 0; s < 5; s++) if (p.field[s] && lvl && go({ t:'zap', s })) return;
  }
  if (g.phase === 2) for (let s = 0; s < 5; s++) {
    const m = p.field[s]; if (!m || m.attacked || m.pos !== 'a') continue;
    if (go({ t:'attack', s, to:-1 })) return;
    const targets = o.field.map((d, to) => ({ d, to })).filter(x => x.d)
      .filter(x => !lvl || m.atk > (x.d.pos === 'a' ? x.d.atk : x.d.def))
      .sort((a, b) => lvl === 2 ? b.d.atk - a.d.atk : Math.random() - .5);
    if (targets[0] && go({ t:'attack', s, to: targets[0].to })) return;
  }
  act(g, i, { t:'next' });
}

/* ---------- Page web (cette fonction est envoyée au navigateur) ---------- */
function client() {
  const $ = id => document.getElementById(id), socket = io();
  let C = [], D = [], me = {}, board = [], G = null, screen = 'menu', sel = null, deck = 0, lastFx = 0, mute = false, calm = false, audio;
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
  let name = store('name') || 'Duelliste', av = store('av') || '🧙';
  const HUE = { Feu:10, Eau:200, Terre:35, Vent:150, Lumière:48, Ténèbres:275, Métal:215 };
  const RC = { Commune:'#8a8f9c', Rare:'#4aa3ff', 'Super Rare':'#b06bff', 'Ultra Rare':'#ff5fa2', Légendaire:'#ffc93c' };
  function art(c) {
    const h = HUE[c.el]; let s = `<svg viewBox="0 0 100 80"><rect width="100" height="80" fill="hsl(${h},60%,18%)"/>`;
    for (let i = 0; i < 9; i++) s += `<polygon points="50,40 ${(c.id * 37 + i * 41) % 130 - 15},${i % 2 ? -5 : 85} ${(c.id * 53 + i * 29) % 130 - 15},${i % 3 ? -5 : 85}" fill="hsl(${h + i * 9},80%,${35 + i * 4}%)" opacity=".28"/>`;
    return s + `<circle cx="50" cy="40" r="${18 + c.id % 9}" fill="none" stroke="hsl(${h},90%,75%)" stroke-dasharray="${2 + c.id % 11} ${2 + c.id % 5}"/><text x="50" y="52" font-size="34" text-anchor="middle">${c.icon}</text></svg>`;
  }
  const card = (id, attr = '', m) => { const c = C[id]; return `<div class="card ${c.rar === 'Légendaire' ? 'leg' : ''} ${m && m.pos === 'd' ? 'def' : ''}" style="border-color:${RC[c.rar]}" ${attr}>${art(c)}<b>${c.name}</b>${c.k === 'm' ? `<small>★${c.level}</small><em>${m ? m.atk : c.atk}/${m ? m.def : c.def}</em>` : `<small>${c.type}</small>`}</div>`; };
  const info = c => `<h3>${c.name}</h3><p>${c.type}, ${c.el}, ${c.rar}${c.k === 'm' ? ', niveau ' + c.level : ''}</p><p>${c.desc}</p>`;
  const btn = (a, t) => `<button data-a="${a}">${t}</button>`;
  function beep(f, d = .15, type = 'square', vol = .05) {
    if (mute || !audio) return;
    const o = audio.createOscillator(), g = audio.createGain(); o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(vol, audio.currentTime); g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + d);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + d);
  }
  setInterval(() => beep([110, 131, 165, 147][Date.now() / 2000 & 3], 1.9, 'sine', .025), 2000);
  function effects(k) {
    beep({ summon:440, legend:660, magic:880, attack:120, trap:200, set:300, win:523 }[k] || 350, k === 'win' ? .8 : .2);
    const icon = { summon:'✨', legend:'🌟', magic:'⚡', attack:'💥', trap:'🕸️', win:'🏆' }[k];
    if (calm || !icon) return;
    for (let i = 0; i < (k === 'legend' || k === 'win' ? 30 : 12); i++) {
      const e = document.createElement('i'); e.className = 'fx'; e.textContent = icon;
      e.style.setProperty('--x', (Math.random() * 90 - 45) + 'vw'); e.style.setProperty('--y', (Math.random() * 80 - 40) + 'vh');
      document.body.appendChild(e); setTimeout(() => e.remove(), 900);
    }
    if (k === 'attack') { $('app').classList.add('shake'); setTimeout(() => $('app').classList.remove('shake'), 350); }
  }
  function duel() {
    const y = G.me, o = G.op, mine = G.turn && G.winner === null;
    const who = x => `<div class="who"><span>${x.av} ${x.name}</span><strong>${x.lp} PV</strong></div><div class="count">Deck ${x.deck}, main ${x.handN}, cimetière ${x.grave}, bannies ${x.ban}</div>`;
    const zone = (x, k) => `<div class="zone">${x.field.map((m, s) => m ? card(m.c, `data-a="${k}:${s}"`, m) : '<div class="slot"></div>').join('')}</div>`;
    const back = n => `<div class="traps">${'🂠 '.repeat(n) || 'aucun piège'}</div>`;
    let panel = '';
    if (sel) {
      const [k, i] = sel, m = k === 'h' ? null : (k === 'y' ? y : o).field[i], id = k === 'h' ? y.hand[i] : m && m.c;
      if (id !== undefined && id !== null) {
        const c = C[id]; let b = '';
        if (mine && k === 'h') b = c.k === 'm' ? btn('summon:a', 'Invoquer en attaque') + btn('summon:d', 'Invoquer en défense') : c.k === 's' ? btn('spell', 'Activer') : btn('set', 'Poser');
        if (mine && k === 'y') {
          if (G.phase === 2) b = o.field.map((d, t) => d ? btn('atk:' + t, 'Attaquer ' + C[d.c].name) : '').join('') || btn('atk:-1', 'Attaque directe');
          else b = btn('pos', 'Changer de position') + (c.ab === 'zap' ? btn('zap', 'Activer l’effet') : '');
        }
        panel = `<div class="panel">${info(c)}${b}${btn('close', 'Fermer')}</div>`;
      }
    }
    if (G.winner !== null) panel = `<div class="panel"><h2>${G.winner ? 'Victoire' : 'Défaite'}</h2><p>${G.log.slice(-1)[0]}</p>${btn('again', 'Rejouer')}${btn('go:menu', 'Menu')}</div>`;
    return who(o) + back(o.traps) + zone(o, 'o') + `<div class="bar ${mine ? 'on' : ''}">${mine ? 'Votre tour' : 'Tour adverse'}, phase : ${['Pioche','Principale 1','Combat','Principale 2','Fin'][G.phase]}</div>` + zone(y, 'y') + back(y.traps.length) + who(y)
      + `<div class="hand">${y.hand.map((c, h) => card(c, `data-a="h:${h}"`)).join('')}</div><div class="log">${G.log.slice(-3).join('<br>')}</div>`
      + (mine ? btn('next', G.phase === 4 ? 'Terminer le tour' : 'Phase suivante') : '') + btn('surrender', 'Abandonner') + panel;
  }
  function render() {
    const back = btn('go:menu', 'Retour'); let h = '';
    if (screen === 'duel' && G) h = duel();
    else if (screen === 'menu') h = `<h1>Duel des Arcanes</h1><div class="hero">🐉</div><input id="name" maxlength="16" value="${name}" aria-label="Pseudo"><div class="row">${['🧙','🐲','🦊','👹','🤖','👸'].map(a => `<button class="${a === av ? 'on' : ''}" data-a="av:${a}">${a}</button>`).join('')}</div>`
      + btn('go:pick', 'Jouer en ligne') + btn('go:train', 'Entraînement') + btn('go:lib', 'Cartes') + btn('go:decks', 'Decks') + btn('go:profile', 'Profil et historique') + btn('go:rank', 'Classement') + btn('mute', mute ? 'Son : non' : 'Son : oui') + btn('calm', calm ? 'Animations : non' : 'Animations : oui');
    else if (['pick','train','decks'].includes(screen)) h = `<h2>Decks</h2>${back}` + D.map(d => `<div class="deck ${d.id === deck ? 'on' : ''}" data-a="deck:${d.id}">${card(d.art)}<div><h3>${d.icon} ${d.name}</h3><p>${d.strat}</p></div></div>`).join('')
      + `<div class="dock">${screen === 'pick' ? btn('queue', 'Chercher un adversaire') : screen === 'train' ? btn('solo:0', 'Facile') + btn('solo:1', 'Normal') + btn('solo:2', 'Expert') : ''}</div>`;
    else if (screen === 'wait') h = `<h2>Recherche d’un adversaire…</h2><div class="hero">⏳</div>` + btn('cancel', 'Annuler');
    else if (screen === 'lib') h = `<h2>${C.length} cartes</h2>${back}<div class="grid">${C.map(c => card(c.id, `data-a="see:${c.id}"`)).join('')}</div>` + (sel ? `<div class="panel">${info(C[sel[1]])}${btn('close', 'Fermer')}</div>` : '');
    else if (screen === 'rank') h = `<h2>Classement</h2>${back}` + (board.map((p, i) => `<p>${i + 1}. ${p.av} ${p.name} : ${p.w} V, ${p.l} D</p>`).join('') || '<p>Gagnez un duel en ligne pour y entrer.</p>');
    else if (screen === 'profile') {
      const w = me.w || 0, l = me.l || 0, xp = w * 100 + l * 30; let hist = [];
      try { hist = JSON.parse(store('hist') || '[]'); } catch (e) {}
      const ach = [[w >= 1,'Première victoire'],[w >= 5,'Cinq victoires'],[w >= 20,'Maître duelliste'],[w + l >= 10,'Vétéran']];
      h = `<h2>${av} ${name}</h2>${back}<p>Niveau ${1 + Math.floor(xp / 300)} (${xp} XP)</p><p>${w} victoires, ${l} défaites, ${w + l ? Math.round(w * 100 / (w + l)) : 0} %</p><h3>Succès et titres</h3>${ach.map(a => `<p>${a[0] ? '🏅' : '🔒'} ${a[1]}</p>`).join('')}<h3>Historique</h3>${hist.map(x => `<p>${x}</p>`).join('') || '<p>Aucun duel.</p>'}`;
    }
    $('app').innerHTML = h;
  }
  let solo = null;
  document.addEventListener('input', e => { if (e.target.id === 'name') { name = e.target.value.replace(/[<>&"']/g, ''); store('name', name); } });
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-a]'); if (!el) return;
    if (!audio) try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (x) {}
    const [a, v] = el.dataset.a.split(':'), send = o => { socket.emit('act', o); sel = null; }, hello = () => socket.emit('hello', { token: store('token'), name, av });
    if (a === 'go') { screen = v; sel = null; if (v !== 'duel') G = null; hello(); if (v === 'rank') socket.emit('board'); }
    else if (a === 'av') { av = v; store('av', v); }
    else if (a === 'mute') mute = !mute;
    else if (a === 'calm') { calm = !calm; document.body.classList.toggle('calm', calm); }
    else if (a === 'deck') deck = +v;
    else if (a === 'queue') { solo = null; hello(); socket.emit('queue', { deck }); screen = 'wait'; }
    else if (a === 'solo') { solo = +v; hello(); socket.emit('solo', { deck, level: solo }); }
    else if (a === 'again') { G = null; screen = solo === null ? 'pick' : 'train'; }
    else if (a === 'cancel') { socket.emit('cancel'); screen = 'menu'; }
    else if (a === 'see') sel = ['l', +v];
    else if (a === 'close') sel = null;
    else if (a === 'h' || a === 'y' || a === 'o') sel = [a, +v];
    else if (a === 'summon') send({ t:'summon', h: sel[1], pos: v });
    else if (a === 'spell' || a === 'set') send({ t: a, h: sel[1] });
    else if (a === 'atk') send({ t:'attack', s: sel[1], to: +v });
    else if (a === 'pos' || a === 'zap') send({ t: a, s: sel[1] });
    else if (a === 'next') send({ t:'next' });
    else if (a === 'surrender') { if (el.dataset.sure) send({ t:'surrender' }); else { el.dataset.sure = 1; el.textContent = 'Confirmer l’abandon'; return; } }
    render();
  });
  socket.on('connect', () => socket.emit('hello', { token: store('token'), name, av }));
  socket.on('init', d => { C = d.cards; D = d.decks; render(); });
  socket.on('profile', p => { me = p; store('token', p.token); if (screen === 'profile') render(); });
  socket.on('board', b => { board = b; if (screen === 'rank') render(); });
  socket.on('err', m => { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 2500); });
  socket.on('state', s => {
    const ended = s.winner !== null && (!G || G.winner === null);
    if (!G || G.turn !== s.turn || s.winner !== null) sel = null;
    G = s; screen = 'duel';
    if (ended) { let h = []; try { h = JSON.parse(store('hist') || '[]'); } catch (e) {} h.unshift((s.winner ? 'Victoire' : 'Défaite') + ' contre ' + s.op.name + ', ' + new Date().toLocaleDateString('fr-FR')); store('hist', JSON.stringify(h.slice(0, 20))); }
    render();
    if (s.fx && s.fx.n !== lastFx) { lastFx = s.fx.n; effects(s.fx.k); }
  });
}
const CSS = `*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at top,#38206b,#0d0a24 70%) fixed;color:#f4edd8;font:15px Georgia,serif;text-align:center}
#app{max-width:520px;margin:auto;padding:10px}h1{color:#ffd66b;font-size:34px;text-shadow:0 0 18px #a66bff}.hero{font-size:90px;filter:drop-shadow(0 0 25px #6bb4ff)}
button,input{font:inherit;padding:11px 14px;margin:4px;border-radius:8px;border:1px solid #d9ad4e;background:#241b52;color:#fff}button.on,.deck.on{background:#6a3db8;box-shadow:0 0 12px #ffd66b}
#app>button{min-width:46%}.card{width:100%;border:3px solid;border-radius:8px;background:#171232;font-size:10px;overflow:hidden;animation:pop .35s;position:relative}
.card svg{width:100%;display:block}.card b{display:block;line-height:1.1;min-height:22px}.card small{color:#ffd66b}.card em{display:block;font-style:normal;font-weight:bold}
.leg{box-shadow:0 0 12px #ffc93c}.def{transform:rotate(-8deg) scale(.9);filter:hue-rotate(40deg) brightness(.75)}.def:after{content:'🛡️';position:absolute;top:0;left:0;font-size:18px}
.zone{display:grid;grid-template-columns:repeat(5,1fr);gap:4px;margin:4px 0}.slot{min-height:90px;border:1px dashed #6f62a8;border-radius:8px}
.hand{display:flex;gap:6px;overflow-x:auto;padding:8px 0}.hand .card{flex:0 0 104px;font-size:12px}.who{display:flex;justify-content:space-between;font-size:19px;color:#ffd66b}
.count,.traps,.log{font-size:12px;color:#b9b0e0}.bar{padding:7px;border-block:2px solid #555}.bar.on{border-color:#ffd66b;background:#4a2d8a}
.panel{position:fixed;inset:auto 8px 8px;max-height:65vh;overflow:auto;background:#1b1440;border:2px solid #ffd66b;border-radius:14px;padding:10px;z-index:3}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.grid .card{content-visibility:auto;contain-intrinsic-size:160px;font-size:12px}
.deck{display:grid;grid-template-columns:90px 1fr;gap:8px;text-align:left;border:1px solid #6f62a8;border-radius:10px;padding:6px;margin:6px 0}
.dock{position:sticky;bottom:0;background:#0d0a24}.toast{position:fixed;top:12px;left:10%;right:10%;background:#8d2942;padding:10px;border-radius:8px;z-index:9}
.fx{position:fixed;left:50%;top:45%;font-size:28px;pointer-events:none;animation:burst .9s forwards;z-index:8}.shake{animation:shake .35s}
@keyframes pop{from{transform:rotateY(90deg) scale(1.3)}}@keyframes burst{to{transform:translate(var(--x),var(--y)) rotate(200deg);opacity:0}}@keyframes shake{25%{transform:translateX(-9px)}75%{transform:translateX(9px)}}
.calm *{animation:none!important}`;
const PAGE = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Duel des Arcanes</title><style>${CSS}</style></head><body><main id="app">Connexion…</main><script src="/socket.io/socket.io.js"></script><script>(${client})()</script></body></html>`;

/* ---------- Réseau ---------- */
function start() {
  const { Server } = require('socket.io');
  const server = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type':'text/html; charset=utf-8' }); r.end(PAGE); });
  const io = new Server(server, { maxHttpBufferSize: 4000 });
  const users = new Map(); // token -> profil (en mémoire)
  let waiting = null;
  const emit = (u, ev, data) => u.sock && u.sock.emit(ev, data);
  const view = (g, i) => {
    const pub = p => ({ name: p.name, av: p.av, lp: p.lp, field: p.field, deck: p.deck.length, handN: p.hand.length, grave: p.grave.length, ban: p.ban.length });
    const me = g.p[i], op = g.p[1 - i];
    return { me: { ...pub(me), hand: me.hand, traps: me.traps }, op: { ...pub(op), traps: op.traps.length },
      turn: g.turn === i, phase: g.phase, winner: g.winner === null ? null : +(g.winner === i), log: g.log, fx: g.fx };
  };
  const push = g => g.p.forEach((p, i) => { if (p.u) emit(p.u, 'state', view(g, i)); });
  function watch(g) { // limite de temps par tour et jeu de l'IA
    clearTimeout(g.timer); if (g.winner !== null) return;
    const i = g.turn, n = g.n;
    if (g.p[i].u) g.timer = setTimeout(() => { if (g.turn === i && g.n === n) { nextTurn(g); push(g); watch(g); } }, 120000);
    else g.timer = setTimeout(() => { ai(g, i, g.level); push(g); watch(g); }, 900);
  }
  function launch(a, b, level) {
    const g = newGame(a, b); g.level = level;
    g.onEnd = () => {
      clearTimeout(g.timer);
      g.p.forEach((p, i) => { if (!p.u) return; clearTimeout(p.u.drop); p.u.game = null; if (level === undefined) { p.u[g.winner === i ? 'w' : 'l']++; emit(p.u, 'profile', prof(p.u)); } });
    };
    g.p.forEach((p, i) => { if (p.u) { p.u.game = g; p.u.seat = i; } });
    push(g); watch(g);
  }
  const prof = u => ({ token: u.token, w: u.w, l: u.l });
  const seat = (u, d) => ({ u, name: u.name, av: u.av, d });
  const validDeck = d => d && Number.isInteger(d.deck) && DECKS[d.deck];
  io.on('connection', sock => {
    let u = null, count = 0, since = Date.now();
    sock.use((packet, next) => { if (Date.now() - since > 1000) { since = Date.now(); count = 0; } if (++count <= 10) next(); });
    sock.emit('init', { cards: CARDS, decks: DECKS });
    sock.on('hello', d => {
      d = d || {};
      const token = /^[a-f0-9]{32}$/.test(d.token) ? d.token : u ? u.token : crypto.randomBytes(16).toString('hex');
      const first = !u;
      u = users.get(token) || { token, w: 0, l: 0 }; users.set(token, u);
      u.sock = sock; u.name = String(d.name || 'Duelliste').replace(/[<>&"']/g, '').slice(0, 16); u.av = ['🧙','🐲','🦊','👹','🤖','👸'].includes(d.av) ? d.av : '🧙';
      clearTimeout(u.drop); emit(u, 'profile', prof(u));
      if (first && u.game) emit(u, 'state', view(u.game, u.seat));
    });
    sock.on('queue', d => {
      if (!u || u.game || !validDeck(d)) return;
      if (waiting && waiting.u !== u && waiting.u.sock.connected) { const a = waiting; waiting = null; launch(seat(a.u, a.d), seat(u, d.deck)); }
      else { if (waiting && waiting.u === u && waiting.u.sock !== sock) sock.emit('err', 'Même profil : utilisez un autre navigateur ou la navigation privée.'); waiting = { u, d: d.deck }; }
    });
    sock.on('cancel', () => { if (waiting && waiting.u === u) waiting = null; });
    sock.on('solo', d => {
      if (!u || u.game || !validDeck(d) || ![0,1,2].includes(d.level)) return;
      if (waiting && waiting.u === u) waiting = null;
      launch(seat(u, d.deck), { name: 'IA ' + ['facile','normale','experte'][d.level], av: '🤖', d: crypto.randomInt(15) }, d.level);
    });
    sock.on('act', a => {
      const g = u && u.game; if (!g) return;
      const turn = g.turn, err = act(g, u.seat, a);
      if (err) return sock.emit('err', err);
      push(g); if (g.turn !== turn) watch(g);
    });
    sock.on('board', () => sock.emit('board', [...users.values()].filter(x => x.w).sort((a, b) => b.w - a.w || a.l - b.l).slice(0, 20).map(x => ({ name: x.name, av: x.av, w: x.w, l: x.l }))));
    sock.on('disconnect', () => {
      if (!u || u.sock !== sock) return;
      if (waiting && waiting.u === u) waiting = null;
      const me = u, g = u.game;
      if (g) me.drop = setTimeout(() => { if (me.game === g) { end(g, 1 - me.seat, 'déconnexion'); push(g); } }, 60000);
    });
  });
  server.listen(process.env.PORT || 3000, '0.0.0.0', () => console.log('Duel des Arcanes prêt'));
}
module.exports = { CARDS, DECKS, newGame, act, ai, PAGE };
if (require.main === module) start();
