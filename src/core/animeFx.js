/**
 * LeetRecall Intensive Anime Visual FX & Graphical Easter Egg Engine
 * High-impact animated visual attacks, screen-wide energy beams,
 * reality-bending anime phenomena, and notepad theme takeovers.
 * 
 * All screen effects are strictly non-blocking (pointer-events: none)
 * and self-cleaning to guarantee zero interference with coding on LeetCode.
 */

// 1. Full Screen Attack & Phenomenon Definitions
export const SCREEN_ATTACKS = [
  // Dragon Ball Z
  {
    id: 'kamehameha',
    name: 'Kamehameha',
    anime: 'Dragon Ball Z',
    badgeColor: '#8be9fd',
    duration: 3200,
    render(container) {
      container.className = 'lr-fx-container lr-fx-kamehameha';
      container.innerHTML = `
        <div class="lr-screen-flash blue-flash"></div>
        <div class="lr-charge-orb">
          <div class="lr-charge-ring ring-1"></div>
          <div class="lr-charge-ring ring-2"></div>
          <div class="lr-charge-core"></div>
        </div>
        <div class="lr-energy-beam">
          <div class="lr-beam-core"></div>
          <div class="lr-beam-plasma"></div>
          <div class="lr-beam-sparks"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">★ KAMEHAMEHA! ★</span>
          <span class="lr-attack-sub">DRAGON BALL Z • 100x KAIOKEN</span>
        </div>
      `;
    }
  },
  {
    id: 'spirit-bomb',
    name: 'Spirit Bomb',
    anime: 'Dragon Ball Z',
    badgeColor: '#50fa7b',
    duration: 3500,
    render(container) {
      container.className = 'lr-fx-container lr-fx-spirit-bomb';
      container.innerHTML = `
        <div class="lr-spirit-sphere">
          <div class="lr-spirit-glow"></div>
          <div class="lr-spirit-particles"></div>
        </div>
        <div class="lr-attack-banner bottom-banner">
          <span class="lr-attack-title">★ SUPER SPIRIT BOMB! ★</span>
          <span class="lr-attack-sub">DRAGON BALL Z • CPU ENERGY LENT</span>
        </div>
      `;
    }
  },

  // Naruto
  {
    id: 'chidori',
    name: 'Chidori (1000 Birds)',
    anime: 'Naruto',
    badgeColor: '#8be9fd',
    duration: 3000,
    render(container) {
      container.className = 'lr-fx-container lr-fx-chidori';
      container.innerHTML = `
        <div class="lr-screen-flash lightning-flash"></div>
        <svg class="lr-lightning-svg" viewBox="0 0 1000 600" preserveAspectRatio="none">
          <path class="lightning-bolt bolt-1" d="M0,300 L250,220 L220,330 L500,180 L480,290 L750,150 L720,270 L1000,240" />
          <path class="lightning-bolt bolt-2" d="M0,280 L200,380 L350,260 L450,420 L650,230 L800,390 L1000,310" />
          <path class="lightning-bolt bolt-3" d="M150,0 L280,240 L400,210 L520,380 L700,320 L850,500 L950,450" />
          <path class="lightning-bolt bolt-4" d="M850,0 L700,200 L760,280 L550,390 L400,340 L250,550 L100,500" />
        </svg>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">⚡ CHIDORI (ONE THOUSAND BIRDS) ⚡</span>
          <span class="lr-attack-sub">NARUTO • LIGHTNING BLADE</span>
        </div>
      `;
    }
  },
  {
    id: 'rasengan',
    name: 'Rasengan',
    anime: 'Naruto',
    badgeColor: '#8be9fd',
    duration: 3000,
    render(container) {
      container.className = 'lr-fx-container lr-fx-rasengan';
      container.innerHTML = `
        <div class="lr-rasengan-orb">
          <div class="lr-rasengan-vortex vortex-1"></div>
          <div class="lr-rasengan-vortex vortex-2"></div>
          <div class="lr-rasengan-core"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">🌀 RASENGAN! 🌀</span>
          <span class="lr-attack-sub">NARUTO • SPIRALING CHAKRA SPHERE</span>
        </div>
      `;
    }
  },

  // Black Clover
  {
    id: 'dimension-slash',
    name: 'Dark Magic: Dimension Slash',
    anime: 'Black Clover',
    badgeColor: '#ff79c6',
    duration: 3200,
    render(container) {
      container.className = 'lr-fx-container lr-fx-dimension-slash';
      container.innerHTML = `
        <div class="lr-screen-flash dark-flash"></div>
        <div class="lr-slash-cut">
          <div class="lr-slash-line"></div>
          <div class="lr-slash-dark-energy"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">⚔️ DARK CLOAKED DIMENSION SLASH ⚔️</span>
          <span class="lr-attack-sub">BLACK CLOVER • CAPTAIN YAMI SUKEHIRO</span>
        </div>
      `;
    }
  },
  {
    id: 'anti-magic-blade',
    name: 'Demon-Slayer Black Slash',
    anime: 'Black Clover',
    badgeColor: '#ff5555',
    duration: 3000,
    render(container) {
      container.className = 'lr-fx-container lr-fx-anti-magic';
      container.innerHTML = `
        <div class="lr-black-slash-arc"></div>
        <div class="lr-black-bull-insignia">♣</div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">★ BLACK ASTA: NEVER GIVING UP! ★</span>
          <span class="lr-attack-sub">BLACK CLOVER • 5-LEAF GRIMOIRE</span>
        </div>
      `;
    }
  },

  // Bleach
  {
    id: 'getsuga-tensho',
    name: 'Getsuga Tensho',
    anime: 'Bleach',
    badgeColor: '#ff5555',
    duration: 3200,
    render(container) {
      container.className = 'lr-fx-container lr-fx-getsuga';
      container.innerHTML = `
        <div class="lr-screen-flash crimson-flash"></div>
        <div class="lr-getsuga-crescent">
          <div class="lr-getsuga-blade"></div>
          <div class="lr-getsuga-aura"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">🗡️ BANKAI: KUROI GETSUGA TENSHO! 🗡️</span>
          <span class="lr-attack-sub">BLEACH • TENSA ZANGETSU</span>
        </div>
      `;
    }
  },

  // Tensura (Slime)
  {
    id: 'megiddo',
    name: "Megiddo (God's Wrath)",
    anime: 'Tensura',
    badgeColor: '#f1fa8c',
    duration: 3600,
    render(container) {
      container.className = 'lr-fx-container lr-fx-megiddo';
      let lasers = '';
      for (let i = 0; i < 18; i++) {
        const left = Math.floor(Math.random() * 95) + 2;
        const delay = (Math.random() * 1.5).toFixed(2);
        lasers += `<div class="lr-megiddo-laser" style="left:${left}%; animation-delay:${delay}s;"></div>`;
      }
      container.innerHTML = `
        <div class="lr-screen-flash holy-flash"></div>
        <div class="lr-megiddo-sky">${lasers}</div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">💧 MEGIDDO: GOD'S WRATH 💧</span>
          <span class="lr-attack-sub">TENSURA • DEMON LORD RIMURU TEMPEST</span>
        </div>
      `;
    }
  },
  {
    id: 'hellflare',
    name: 'Hellflare Explosion',
    anime: 'Tensura',
    badgeColor: '#ff5555',
    duration: 3200,
    render(container) {
      container.className = 'lr-fx-container lr-fx-hellflare';
      container.innerHTML = `
        <div class="lr-hellflare-dome">
          <div class="lr-hellflare-fire"></div>
          <div class="lr-hellflare-core"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">🔥 HELLFLARE (OGRE FLAME) 🔥</span>
          <span class="lr-attack-sub">TENSURA • COMMANDER BENIMARU</span>
        </div>
      `;
    }
  },

  // Mushoku Tensei
  {
    id: 'mushoku-stone-cannon',
    name: 'Chantless Magic: Stone Cannon',
    anime: 'Mushoku Tensei',
    badgeColor: '#8be9fd',
    duration: 3200,
    render(container) {
      container.className = 'lr-fx-container lr-fx-mushoku-magic';
      container.innerHTML = `
        <div class="lr-magic-circle-wrapper">
          <div class="lr-magic-circle-outer"></div>
          <div class="lr-magic-circle-runes">✦ ✧ ❂ ✺ ۞ ✦ ✧ ❂</div>
          <div class="lr-magic-circle-inner"></div>
        </div>
        <div class="lr-stone-cannon-projectile">
          <div class="lr-sonic-ring ring-a"></div>
          <div class="lr-sonic-ring ring-b"></div>
          <div class="lr-stone-bullet"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">🪄 CHANTLESS MAGIC: STONE CANNON 🪄</span>
          <span class="lr-attack-sub">MUSHOKU TENSEI • RUDEUS GREYRAT</span>
        </div>
      `;
    }
  },

  // Iruma Demon School
  {
    id: 'iruma-demon-arrow',
    name: 'Babyls Wicked Phase: Demon Bow',
    anime: 'Mairimashita! Iruma-kun',
    badgeColor: '#bd93f9',
    duration: 3200,
    render(container) {
      container.className = 'lr-fx-container lr-fx-iruma-bow';
      container.innerHTML = `
        <div class="lr-demon-wings-overlay"></div>
        <div class="lr-demon-arrow-path">
          <div class="lr-demon-arrow-head"></div>
          <div class="lr-demon-fire-trail"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">😈 WICKED PHASE: DEMON ARROW 😈</span>
          <span class="lr-attack-sub">IRUMA-KUN • ROYAL ONE SUCCESSION</span>
        </div>
      `;
    }
  },

  // JoJo's Bizarre Adventure
  {
    id: 'za-warudo',
    name: 'Za Warudo (Time Stop)',
    anime: "JoJo's Bizarre Adventure",
    badgeColor: '#f1fa8c',
    duration: 3500,
    render(container) {
      container.className = 'lr-fx-container lr-fx-za-warudo';
      let kanji = '';
      for (let i = 0; i < 14; i++) {
        const left = Math.floor(Math.random() * 90) + 5;
        const delay = (Math.random() * 1.2).toFixed(2);
        kanji += `<span class="lr-jojo-kanji" style="left:${left}%; animation-delay:${delay}s;">ゴ</span>`;
      }
      container.innerHTML = `
        <div class="lr-time-inversion-wave"></div>
        <div class="lr-jojo-kanji-container">${kanji}</div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">⏳ ZA WARUDO! TOKI WO TOMARE! ⏳</span>
          <span class="lr-attack-sub">JOJO'S BIZARRE ADVENTURE • TIME STOP</span>
        </div>
      `;
    }
  },

  // Jujutsu Kaisen
  {
    id: 'unlimited-void',
    name: 'Domain Expansion: Unlimited Void',
    anime: 'Jujutsu Kaisen',
    badgeColor: '#8be9fd',
    duration: 3600,
    render(container) {
      container.className = 'lr-fx-container lr-fx-unlimited-void';
      container.innerHTML = `
        <div class="lr-cosmos-blackhole">
          <div class="lr-blackhole-core"></div>
          <div class="lr-blackhole-accretion"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">🤞 DOMAIN EXPANSION: UNLIMITED VOID 🤞</span>
          <span class="lr-attack-sub">JUJUTSU KAISEN • SATORU GOJO</span>
        </div>
      `;
    }
  },
  {
    id: 'sukuna-cleave',
    name: 'Malevolent Shrine: Dismantle',
    anime: 'Jujutsu Kaisen',
    badgeColor: '#ff5555',
    duration: 3000,
    render(container) {
      container.className = 'lr-fx-container lr-fx-sukuna-cleave';
      container.innerHTML = `
        <div class="lr-screen-flash blood-flash"></div>
        <div class="lr-cleave-grid">
          <div class="lr-slash-line slash-h1"></div>
          <div class="lr-slash-line slash-h2"></div>
          <div class="lr-slash-line slash-v1"></div>
          <div class="lr-slash-line slash-d1"></div>
          <div class="lr-slash-line slash-d2"></div>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">🩸 MALEVOLENT SHRINE: CLEAVE & DISMANTLE 🩸</span>
          <span class="lr-attack-sub">JUJUTSU KAISEN • RYOMEN SUKUNA</span>
        </div>
      `;
    }
  },

  // Solo Leveling
  {
    id: 'solo-arise',
    name: 'Shadow Extraction: ARISE',
    anime: 'Solo Leveling',
    badgeColor: '#bd93f9',
    duration: 3500,
    render(container) {
      container.className = 'lr-fx-container lr-fx-arise';
      container.innerHTML = `
        <div class="lr-shadow-mist-bottom"></div>
        <div class="lr-shadow-monarch-eyes">
          <span class="lr-eye eye-left"></span>
          <span class="lr-eye eye-right"></span>
        </div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">🗡️ SHADOW EXTRACTION: "ARISE" 🗡️</span>
          <span class="lr-attack-sub">SOLO LEVELING • SUNG JIN-WOO</span>
        </div>
      `;
    }
  },

  // Attack on Titan
  {
    id: 'titan-lightning',
    name: 'Colossal Titan Strike',
    anime: 'Attack on Titan',
    badgeColor: '#f1fa8c',
    duration: 3400,
    render(container) {
      container.className = 'lr-fx-container lr-fx-titan';
      container.innerHTML = `
        <div class="lr-titan-lightning-bolt"></div>
        <div class="lr-titan-steam-clouds"></div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">⚡ TITAN TRANSFORMATION LIGHTNING ⚡</span>
          <span class="lr-attack-sub">ATTACK ON TITAN • TATAKAE!</span>
        </div>
      `;
    }
  },

  // Demon Slayer
  {
    id: 'hinokami-kagura',
    name: 'Hinokami Kagura',
    anime: 'Demon Slayer',
    badgeColor: '#ff5555',
    duration: 3200,
    render(container) {
      container.className = 'lr-fx-container lr-fx-hinokami';
      container.innerHTML = `
        <div class="lr-sun-flame-arc"></div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">🔥 HINOKAMI KAGURA: DANCE OF THE FIRE GOD 🔥</span>
          <span class="lr-attack-sub">DEMON SLAYER • SUN BREATHING</span>
        </div>
      `;
    }
  },

  // One Piece
  {
    id: 'gear-5',
    name: 'Gear 5: Drums of Liberation',
    anime: 'One Piece',
    badgeColor: '#ffffff',
    duration: 3200,
    render(container) {
      container.className = 'lr-fx-container lr-fx-gear5';
      container.innerHTML = `
        <div class="lr-joyboy-clouds"></div>
        <div class="lr-cartoon-lightning-slam">⚡</div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">🏴‍☠️ GEAR 5: DRUMS OF LIBERATION 🏴‍☠️</span>
          <span class="lr-attack-sub">ONE PIECE • WARRIOR OF LIBERATION</span>
        </div>
      `;
    }
  },

  // Cyberpunk: Edgerunners
  {
    id: 'sandevistan',
    name: 'Military Sandevistan',
    anime: 'Cyberpunk: Edgerunners',
    badgeColor: '#50fa7b',
    duration: 3000,
    render(container) {
      container.className = 'lr-fx-container lr-fx-sandevistan';
      container.innerHTML = `
        <div class="lr-sandevistan-trails"></div>
        <div class="lr-attack-banner">
          <span class="lr-attack-title">⚡ MILITARY SANDEVISTAN OVERDRIVE ⚡</span>
          <span class="lr-attack-sub">CYBERPUNK EDGERUNNERS • DAVID MARTINEZ</span>
        </div>
      `;
    }
  }
];

// 2. Notepad Thematic Takeover Definitions
export const NOTEPAD_THEMES = [
  {
    id: 'theme-ichigo-bankai',
    name: 'Ichigo Hollow / Bankai',
    anime: 'Bleach',
    title: '★ BANKAI: TENSA ZANGETSU ★',
    badge: 'HOLLOW ICHIGO 🗡️',
    duration: 22000
  },
  {
    id: 'theme-super-saiyan',
    name: 'Super Saiyan Awakening',
    anime: 'Dragon Ball Z',
    title: '★ SUPER SAIYAN OVERDRIVE ★',
    badge: 'POWER LEVEL > 9000 💥',
    duration: 22000
  },
  {
    id: 'theme-nine-tails',
    name: 'Nine-Tails Kurama Chakra',
    anime: 'Naruto',
    title: '★ NINE-TAILS CHAKRA MODE ★',
    badge: 'KURAMA JINCHURIKI 🦊',
    duration: 22000
  },
  {
    id: 'theme-black-asta',
    name: 'Black Asta Anti-Magic',
    anime: 'Black Clover',
    title: '★ 5-LEAF ANTI-MAGIC GRIMOIRE ★',
    badge: 'BLACK BULL ♣',
    duration: 22000
  },
  {
    id: 'theme-rimuru-slime',
    name: 'Tempest Slime Matrix',
    anime: 'Tensura',
    title: '★ GREAT SAGE / RAPHAEL ★',
    badge: 'RIMURU SLIME (・ω・)',
    duration: 22000
  },
  {
    id: 'theme-iruma-wicked',
    name: 'Babyls Wicked Phase',
    anime: 'Mairimashita! Iruma-kun',
    title: '★ BABYLS WICKED PHASE ★',
    badge: 'ROYAL ONE 😈',
    duration: 22000
  },
  {
    id: 'theme-mushoku-magic',
    name: 'Water Saint Magic',
    anime: 'Mushoku Tensei',
    title: '★ CHANTLESS MAGIC RUNES ★',
    badge: 'WATER SAINT 🪄',
    duration: 22000
  },
  {
    id: 'theme-black-flash',
    name: 'Cursed Energy: Black Flash',
    anime: 'Jujutsu Kaisen',
    title: '★ BLACK FLASH DISTORTION ★',
    badge: 'SPARKS OF BLACK ⚡',
    duration: 22000
  },
  {
    id: 'theme-jojo-stand',
    name: 'Stand Aura Menacing',
    anime: "JoJo's Bizarre Adventure",
    title: '★ STAND POWER AWAKENED ★',
    badge: 'MENACING ゴゴ',
    duration: 22000
  },
  {
    id: 'theme-edgerunners-glitch',
    name: 'Sandevistan Neural Glitch',
    anime: 'Cyberpunk: Edgerunners',
    title: '★ SANDEVISTAN NEURAL LINK ★',
    badge: 'CYBERPSYCHOSIS 0% ⚡',
    duration: 22000
  }
];

let activeTakeoverTimeout = null;
let activeTakeoverTheme = null;

/**
 * Triggers a screen-wide graphical anime attack animation.
 * Completely non-blocking and automatically cleans itself up.
 */
export function executeScreenAttack(attackId = null) {
  const attack = attackId
    ? SCREEN_ATTACKS.find(a => a.id === attackId) || SCREEN_ATTACKS[0]
    : SCREEN_ATTACKS[Math.floor(Math.random() * SCREEN_ATTACKS.length)];

  if (!attack) return null;

  // Remove existing attack container if any
  const existing = document.getElementById('lr-screen-attack-root');
  if (existing) existing.remove();

  const container = document.createElement('div');
  container.id = 'lr-screen-attack-root';
  attack.render(container);

  const target = document.body || document.documentElement;
  if (target) {
    target.appendChild(container);
  }

  // Self cleanup after duration
  setTimeout(() => {
    if (container.parentElement) {
      container.style.opacity = '0';
      container.style.transition = 'opacity 0.4s ease';
      setTimeout(() => container.remove(), 400);
    }
  }, attack.duration || 3200);

  return attack;
}

/**
 * Applies an intensive visual anime takeover theme to the Notepad window.
 * Temporarily alters colors, borders, glows, titles, and headers, then gracefully restores.
 */
export function applyNotepadTheme(modalElement, themeId = null, customDuration = null) {
  if (!modalElement) return null;

  const theme = themeId
    ? NOTEPAD_THEMES.find(t => t.id === themeId) || NOTEPAD_THEMES[0]
    : NOTEPAD_THEMES[Math.floor(Math.random() * NOTEPAD_THEMES.length)];

  if (!theme) return null;

  // Clear any existing takeover classes
  for (const t of NOTEPAD_THEMES) {
    modalElement.classList.remove(t.id);
  }
  if (activeTakeoverTimeout) {
    clearTimeout(activeTakeoverTimeout);
    activeTakeoverTimeout = null;
  }

  modalElement.classList.add(theme.id);
  activeTakeoverTheme = theme;

  const titleEl = modalElement.querySelector('.lr-notepad-title');
  const originalTitle = titleEl ? titleEl.getAttribute('data-original-title') || titleEl.textContent : '8-BIT NOTEPAD';
  if (titleEl && !titleEl.getAttribute('data-original-title')) {
    titleEl.setAttribute('data-original-title', originalTitle);
  }

  if (titleEl) {
    titleEl.textContent = theme.title;
  }

  // Update status badge temporarily
  const statusBadge = modalElement.querySelector('.lr-notepad-status');
  const originalStatus = statusBadge ? statusBadge.textContent : 'SAVED 💾';
  if (statusBadge) {
    statusBadge.textContent = theme.badge;
  }

  // Smooth restoration timer
  const duration = customDuration || theme.duration || 20000;
  activeTakeoverTimeout = setTimeout(() => {
    modalElement.classList.remove(theme.id);
    activeTakeoverTheme = null;
    if (titleEl) {
      titleEl.textContent = originalTitle;
    }
    if (statusBadge) {
      statusBadge.textContent = originalStatus;
    }
  }, duration);

  return theme;
}

/**
 * Spontaneously rolls a random graphical easter egg event:
 * Either a full-screen attack blast across the code editor
 * or an intensive notepad theme takeover.
 */
export function triggerRandomVisualEasterEgg(modalElement = null) {
  // If notepad modal is currently open and visible on screen, 50% chance of theme takeover
  if (modalElement && Math.random() < 0.5) {
    return applyNotepadTheme(modalElement);
  }
  return executeScreenAttack();
}
