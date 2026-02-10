// HiLo Cards (vanilla) + SVG deck via MattCain/svg-playing-cards (MIT)
// Card classes: pcard-as, pcard-10h, pcard-qc, pcard-back, etc.

const $ = (sel) => document.querySelector(sel);

// Splash / UI
const splash = $("#splash");
const btnPlay = $("#btnPlay");
const gameUI = $("#gameUI");

// HUD
const elScore = $("#score");
const elBest  = $("#best");
const elLeft  = $("#left");
const elPHigh = $("#pHigh");
const elPLow  = $("#pLow");

// Cards / Panel
const elCurrent   = $("#currentCard");
const elNextFront = $("#nextFront");
const elFlip      = $("#flipCard");
const scene       = $("#scene");
const panel       = $("#panel");

// Labels (micro-interactions)
const labelCurrent = $("#labelCurrent");
const labelNext    = $("#labelNext");

// Misc
const elMsg  = $("#message");
const elHist = $("#history");

// Controls
const btnHigher = $("#btnHigher");
const btnLower  = $("#btnLower");

// Deck config
const RANKS = ["a","2","3","4","5","6","7","8","9","10","j","q","k"];
const SUITS = ["s","h","d","c"]; // spades, hearts, diamonds, clubs

const RANK_VALUE = {
  a: 14, j: 11, q: 12, k: 13,
  "2":2,"3":3,"4":4,"5":5,"6":6,"7":7,"8":8,"9":9,"10":10
};

function wait(ms){ return new Promise(res => setTimeout(res, ms)); }

function cardClass(rank, suit){
  return `pcard-${rank}${suit}`;
}

function cardLabel(rank, suit){
  const rankPretty = rank.toUpperCase();
  const suitPretty = ({s:"♠", h:"♥", d:"♦", c:"♣"})[suit];
  return `${rankPretty}${suitPretty}`;
}

function makeDeck(){
  const deck = [];
  for (const s of SUITS){
    for (const r of RANKS){
      deck.push({
        r, s,
        v: RANK_VALUE[r],
        cls: cardClass(r,s),
        label: cardLabel(r,s)
      });
    }
  }
  return deck;
}

function shuffle(a){
  for (let i = a.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function setFace(containerEl, cls){
  containerEl.innerHTML = `<span class="${cls}"></span>`;
}

function setMessage(text){
  elMsg.textContent = text;
}

function disableControls(disabled){
  btnHigher.disabled = disabled;
  btnLower.disabled  = disabled;
}

function readBest(){
  const v = Number(localStorage.getItem("hilo_best") || "0");
  return Number.isFinite(v) ? v : 0;
}

function writeBest(v){
  localStorage.setItem("hilo_best", String(v));
}

function addHistoryChip(text){
  const chip = document.createElement("span");
  chip.className = "chip";
  chip.textContent = text;
  elHist.prepend(chip);

  const chips = elHist.querySelectorAll(".chip");
  if (chips.length > 20) chips[chips.length - 1].remove();
}

// Probabilities given remaining deck and current value
function computeChances(deck, currentValue){
  if (!deck.length) return { high: null, low: null };
  let higher = 0, lower = 0;
  for (const c of deck){
    if (c.v > currentValue) higher++;
    else if (c.v < currentValue) lower++;
  }
  return { high: higher / deck.length, low: lower / deck.length };
}

function renderHUD(){
  elScore.textContent = String(score);
  elBest.textContent  = String(best);
  elLeft.textContent  = String(deck.length);

  const { high, low } = computeChances(deck, current?.v ?? 0);
  elPHigh.textContent = (high == null) ? "–" : `${Math.round(high*100)}%`;
  elPLow.textContent  = (low  == null) ? "–" : `${Math.round(low*100)}%`;
}

// ===== Feedback effects =====
function flashPanel(type){
  if (!panel) return;
  panel.classList.remove("is-success","is-fail");
  panel.classList.add(type === "success" ? "is-success" : "is-fail");
  setTimeout(() => panel.classList.remove("is-success","is-fail"), 420);
}

function shakePanel(){
  if (!panel) return;
  panel.classList.remove("shake");
  void panel.offsetWidth; // restart animation
  panel.classList.add("shake");
  setTimeout(() => panel.classList.remove("shake"), 450);
}

// ===== Next card flip =====
function resetNextToBack(){
  elFlip.classList.remove("isRevealed");
}

async function revealNextCard(nextCard){
  setFace(elNextFront, nextCard.cls);

  elFlip.classList.remove("isRevealed");
  void elFlip.offsetWidth; // force reflow so transition triggers
  elFlip.classList.add("isRevealed");

  await wait(650);
}

// ===== Slide Next -> Current (+ label micro-interaction) =====
async function slideNextToCurrent(){
  if (!scene || !elCurrent) return;

  // Micro interaction: highlight Next, dim Current during slide
  if (panel) panel.classList.add("labels-shift");

  const curRect  = elCurrent.getBoundingClientRect();
  const nextRect = scene.getBoundingClientRect();
  const dx = curRect.left - nextRect.left;

  scene.style.transition = "transform 360ms cubic-bezier(.2,.8,.2,1)";
  elCurrent.style.transition = "transform 240ms ease, opacity 240ms ease";
  scene.style.zIndex = "5";

  elCurrent.style.opacity = "0";
  elCurrent.style.transform = "translateX(-16px) scale(0.98)";

  scene.style.transform = `translateX(${dx}px)`;

  await wait(380);

  scene.style.transition = "";
  scene.style.transform = "";
  scene.style.zIndex = "";

  elCurrent.style.transition = "";
  elCurrent.style.opacity = "1";
  elCurrent.style.transform = "";

  // turn it off after a tiny delay (feels nicer)
  await wait(120);
  if (panel) panel.classList.remove("labels-shift");
}

// ===== Game state =====
let deck = [];
let current = null;
let score = 0;
let best = readBest();

function startGame(){
  deck = shuffle(makeDeck());
  score = 0;
  best = readBest();
  elHist.innerHTML = "";

  current = deck.pop();
  setFace(elCurrent, current.cls);

  setFace(elNextFront, "pcard-as"); // placeholder (hidden until reveal)
  resetNextToBack();

  setMessage("Make a guess.");
  disableControls(false);
  renderHUD();
}

// Returns { ok: boolean, push: boolean, msg: string }
function evaluateGuess(nextCard, guess){
  const diff = nextCard.v - current.v;

  if (diff === 0){
    return { ok: true, push: true, msg: `Push: ${current.label} → ${nextCard.label}` };
  }

  const isHigher = diff > 0;
  const correct = (guess === "higher" && isHigher) || (guess === "lower" && !isHigher);

  if (correct){
    return { ok: true, push: false, msg: `Correct: ${current.label} → ${nextCard.label}` };
  }

  return { ok: false, push: false, msg: `Wrong: ${current.label} → ${nextCard.label} — Game over` };
}

async function handleGuess(guess){
  if (!deck.length){
    setMessage("No cards left. Restarting…");
    disableControls(true);
    await wait(1200);
    startGame();
    return;
  }

  disableControls(true);

  const nextCard = deck.pop();

  await revealNextCard(nextCard);

  const result = evaluateGuess(nextCard, guess);
  setMessage(result.msg);

  if (result.ok){
    flashPanel("success");
    addHistoryChip((result.push ? "= " : "✓ ") + `${current.label} → ${nextCard.label}`);

    await slideNextToCurrent();

    current = nextCard;
    setFace(elCurrent, current.cls);

    resetNextToBack();

    if (!result.push){
      score += 1;
      if (score > best){
        best = score;
        writeBest(best);
      }
    }

    renderHUD();

    if (!deck.length){
      setMessage("You cleared the deck! Restarting…");
      disableControls(true);
      await wait(1200);
      startGame();
      return;
    }

    disableControls(false);
    return;
  }

  flashPanel("fail");
  shakePanel();
  addHistoryChip(`✗ ${current.label} → ${nextCard.label}`);
  renderHUD();

  await wait(1200);
  startGame();
}

// ===== Splash behavior =====
function startFromSplash(){
  // show game UI
  if (gameUI) gameUI.style.display = "";

  // hide splash with fade
  if (splash) splash.classList.add("isHidden");

  // start game
  startGame();

  // remove splash after fade
  setTimeout(() => {
    if (splash) splash.style.display = "none";
  }, 280);
}

// Hide game initially
if (gameUI) gameUI.style.display = "none";

// Play button
if (btnPlay){
  btnPlay.addEventListener("click", startFromSplash);
}

// Enter / Space to play
document.addEventListener("keydown", (e) => {
  if (!splash || splash.style.display === "none") return;
  if (e.key === "Enter" || e.key === " "){
    e.preventDefault();
    startFromSplash();
  }
});

// events
btnHigher.addEventListener("click", () => handleGuess("higher"));
btnLower.addEventListener("click", () => handleGuess("lower"));
